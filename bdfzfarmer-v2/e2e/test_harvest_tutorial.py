import json
from playwright.sync_api import sync_playwright
from pathlib import Path
URL=(Path(__file__).resolve().parents[1] / 'dist-single' / 'index.html').as_uri()
ARGS=['--no-sandbox','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
def pstate(page):
    return page.evaluate("""() => { const app=document.querySelector('#app').__vue_app__; return JSON.parse(JSON.stringify(app.config.globalProperties.$pinia.state.value)); }""")
def tut(page):
    st=pstate(page)['game']['tutorial']; return (st['mode'], st['guideStep'])
with sync_playwright() as p:
    b=p.chromium.launch(headless=False,args=ARGS)
    page=b.new_context(viewport={'width':1280,'height':800}).new_page()
    logs=[]
    page.on('pageerror', lambda e: logs.append('ERR '+str(e)))
    page.on('console', lambda m: logs.append('C-ERR '+m.text) if m.type=='error' else None)
    page.goto(URL); page.wait_for_timeout(2200)
    page.locator('.name-row input').fill('阿禾')
    page.get_by_role('button', name='进岛').click(); page.wait_for_timeout(900)
    # 走真实引导：pan/zoom/select/plant
    page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game'); const ui = pinia._s.get('ui');
      game.money = 5e6; game.knowledge = 5e6;
      game.tutorial.mode = 'guided'; game.tutorial.guideStep = 'plant-seed';
      game.tutorial.guideRewarded = ['pan','zoom','select-origin'];
      ui.queue = []; ui.current = null; ui.selected = null; ui.toasts = []; ui.camX=0; ui.camZ=0; ui.zoom=1; ui.camTarget=null;
      const lot = Object.values(game.lots)[0];
      game.plantSeed(0,0, lot.id);
      ui.queue = []; ui.current = null;
    }""")
    page.wait_for_timeout(1200)
    page.mouse.click(640, 400); page.wait_for_timeout(500)
    print('sel:', pstate(page)['ui']['selected'], tut(page))
    print('action:', page.locator('.action-wrap').inner_text().replace('\n',' | ')[:260])
    # 引导「翻翻底细」步骤里不应能收割（按钮即使有也应 disabled）
    hb=page.locator('.action-wrap button', has_text='收割')
    print('harvest btn in view-card:', hb.count(), hb.first.is_disabled() if hb.count() else None)
    # 打开详情 → 完成 view-card → 进入 harvest-crop
    page.locator('.action-wrap button', has_text='详情').click(); page.wait_for_timeout(600)
    print('after card:', tut(page), 'card:', page.locator('.plant-card').count())
    print('dialogue text:', page.locator('.dialogue').inner_text().replace('\n',' | ')[:200] if page.locator('.dialogue').count() else 'NONE')
    page.screenshot(path='/tmp/h-tut-dialogue.png')
    page.locator('.pc-close').click(); page.wait_for_timeout(500)
    print('after close card:', tut(page))
    hb=page.locator('.action-wrap button', has_text='收割')
    print('harvest btn in harvest-crop:', hb.count(), 'disabled:', hb.first.is_disabled() if hb.count() else None, 'text:', page.locator('.action-wrap').inner_text().replace('\n',' | ')[:220])
    page.screenshot(path='/tmp/h-tut-harvest.png')
    m0=pstate(page)['game']['money']; hc0=pstate(page)['game'].get('harvestCount',0)
    hb.first.click(); page.wait_for_timeout(800)
    st=pstate(page)
    print('after harvest:', tut(page), 'money +', round(st['game']['money']-m0), 'harvestCount', st['game'].get('harvestCount'), 'plants', len(st['game']['plants']), 'field00', st['game']['fields']['0,0']['use'])
    print('toast:', [t['text'] for t in st['ui']['toasts']][-3:])
    print('dialogue now:', page.locator('.dialogue').inner_text().replace('\n',' | ')[:200] if page.locator('.dialogue').count() else 'NONE')
    # 设置面板
    page.locator('button[aria-label="设置"]').click(); page.wait_for_timeout(400)
    print('settings text:', page.locator('.settings').inner_text().replace('\n',' | ')[:300])
    cb=page.locator('.settings input[type="checkbox"]')
    print('autoHarvest checkbox:', cb.count(), cb.is_checked() if cb.count() else None)
    page.screenshot(path='/tmp/h-settings.png')
    cb.check(); page.wait_for_timeout(500)
    print('autoHarvest after check:', pstate(page)['game']['settings']['autoHarvest'])
    # 关设置继续看 buy-neighbor
    page.locator('.settings .farm-close').click(); page.wait_for_timeout(300)
    print('logs:', logs[:6]); b.close()
