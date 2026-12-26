import json
from playwright.sync_api import sync_playwright
from pathlib import Path
URL=(Path(__file__).resolve().parents[1] / 'dist-single' / 'index.html').as_uri()
ARGS=['--no-sandbox','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
def pstate(page):
    return page.evaluate("""() => { const app=document.querySelector('#app').__vue_app__; return JSON.parse(JSON.stringify(app.config.globalProperties.$pinia.state.value)); }""")
with sync_playwright() as p:
    b=p.chromium.launch(headless=False,args=ARGS)
    page=b.new_context(viewport={'width':1280,'height':800}).new_page()
    logs=[]
    page.on('pageerror', lambda e: logs.append('ERR '+str(e)))
    page.on('console', lambda m: logs.append('C-ERR '+m.text) if m.type=='error' else None)
    page.goto(URL); page.wait_for_timeout(2200)
    page.locator('.name-row input').fill('阿禾')
    page.get_by_role('button', name='进岛').click(); page.wait_for_timeout(900)
    page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game'); const ui = pinia._s.get('ui');
      game.money = 5e7; game.knowledge = 5e7;
      game.tutorial.mode = 'task'; game.tutorial.tasks.T1 = 'active';
      ui.queue = []; ui.current = null; ui.selected = null; ui.toasts = []; ui.camX=0; ui.camZ=0; ui.zoom=1; ui.camTarget=null;
      const lot = Object.values(game.lots)[0];
      game.plantSeed(0,0, lot.id);
      game.settings.autoHarvest = false;
    }""")
    page.wait_for_timeout(1000)
    page.mouse.click(640, 400); page.wait_for_timeout(500)
    print('sel:', pstate(page)['ui']['selected'])
    print('btns before mature:', [x.strip() for x in page.locator('.action-wrap button').all_inner_texts()])
    # 快进（autoHarvest 关）
    ff=page.locator('.action-wrap button', has_text='快进')
    print('ff btn:', ff.count(), ff.first.inner_text() if ff.count() else '')
    m0=pstate(page)['game']['money']
    ff.first.click(); page.wait_for_timeout(700)
    st=pstate(page)
    print('after ff manual:', 'money delta', round(st['game']['money']-m0), 'plants', len(st['game']['plants']), 'stage', [v['stage'] for v in st['game']['plants'].values()], 'harvested', st['game'].get('harvestCount',0))
    print('btns after mature:', [x.strip() for x in page.locator('.action-wrap button').all_inner_texts()])
    print('action text:', page.locator('.action-wrap').inner_text().replace('\n',' | ')[:220])
    page.screenshot(path='/tmp/h-play-manual.png')
    hb=page.locator('.action-wrap button', has_text='收割')
    print('harvest btn:', hb.count())
    m1=pstate(page)['game']['money']; hc1=pstate(page)['game'].get('harvestCount',0)
    hb.first.click(); page.wait_for_timeout(700)
    st=pstate(page)
    print('after manual harvest: money +', round(st['game']['money']-m1), 'harvestCount', st['game'].get('harvestCount'), 'plants', len(st['game']['plants']), 'toast', [t['text'] for t in st['ui']['toasts']][-2:])
    # 打开自动收割，再种一格并快进
    page.locator('button[aria-label="设置"]').click(); page.wait_for_timeout(300)
    page.locator('.settings input[type="checkbox"]').check(); page.wait_for_timeout(300)
    page.locator('.settings .farm-close').click(); page.wait_for_timeout(300)
    print('autoHarvest:', pstate(page)['game']['settings']['autoHarvest'])
    page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game'); const ui = pinia._s.get('ui');
      const lot = Object.values(game.lots)[0];
      game.plantSeed(0,0, lot.id);
      ui.toasts = [];
    }""")
    page.wait_for_timeout(500)
    page.mouse.click(640, 400); page.wait_for_timeout(400)
    print('btns auto before ff:', [x.strip() for x in page.locator('.action-wrap button').all_inner_texts()])
    m2=pstate(page)['game']['money']
    page.locator('.action-wrap button', has_text='快进').first.click(); page.wait_for_timeout(800)
    st=pstate(page)
    print('after ff auto: money +', round(st['game']['money']-m2), 'plants', len(st['game']['plants']), 'field00', st['game']['fields']['0,0']['use'], 'harvestCount', st['game'].get('harvestCount'), 'toast', [t['text'] for t in st['ui']['toasts']][-2:])
    # 自动收割开时手动种一株并等待成熟（直接快进已收）——改为注入 growth 后 tick 验证？
    # 简单验证：种一株，设 growth=0.999 等 tick 自动收
    page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game');
      const lot = Object.values(game.lots)[0];
      game.plantSeed(0,0, lot.id);
      const pl = Object.values(game.plants).find(p=>p.x===0&&p.y===0&&p.slotInField!==undefined);
      if (pl) { pl.growth = 0.999; }
    }""")
    page.wait_for_timeout(2500)
    st=pstate(page)
    print('after tick auto: plants', len(st['game']['plants']), 'harvestCount', st['game'].get('harvestCount'))
    print('logs:', logs[:5]); b.close()
