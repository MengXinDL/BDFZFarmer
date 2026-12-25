from playwright.sync_api import sync_playwright
from pathlib import Path
URL=(Path(__file__).resolve().parents[1] / 'dist-single' / 'index.html').as_uri()
ARGS=['--no-sandbox','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
def pstate(page):
    return page.evaluate("""() => { const app=document.querySelector('#app').__vue_app__; return JSON.parse(JSON.stringify(app.config.globalProperties.$pinia.state.value)); }""")
with sync_playwright() as p:
    b=p.chromium.launch(headless=False,args=ARGS)
    page=b.new_context(viewport={'width':390,'height':844}, has_touch=True).new_page()
    logs=[]
    page.on('pageerror', lambda e: logs.append('ERR '+str(e)))
    page.on('console', lambda m: logs.append('C-ERR '+m.text) if m.type=='error' else None)
    page.goto(URL); page.wait_for_timeout(2200)
    page.locator('.name-row input').fill('阿禾')
    page.get_by_role('button', name='进岛').click(); page.wait_for_timeout(700)
    page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game'); const ui = pinia._s.get('ui');
      game.money = 5e6; game.knowledge = 5e6;
      game.skipGuide({silent:true});
      const lot = Object.values(game.lots)[0];
      game.plantSeed(0,0, lot.id);
      game.plantSeed(0,0, lot.id);
      game.tick();
      ui.queue = []; ui.current = null; ui.toasts = [];
    }""")
    page.wait_for_timeout(1000)
    page.mouse.click(180, 340); page.wait_for_timeout(500)
    st=pstate(page); print('selected:', st['ui']['selected'])
    # 1) 点「详情」按钮
    btn=page.locator('.action-wrap button', has_text='详情')
    print('detail btn:', btn.count())
    btn.first.click(); page.wait_for_timeout(500)
    st=pstate(page); print('after 详情 plantCardId:', st['ui']['plantCardId'], 'card count:', page.locator('.plant-card').count())
    page.screenshot(path='/tmp/m3-detail.png')
    # 关闭
    page.locator('.pc-close').click(); page.wait_for_timeout(300)
    # 2) 展开「作物」折叠（第2个fold-head）并点单元
    heads=page.locator('.fold-head')
    print('heads:', heads.all_inner_texts())
    heads.nth(1).click(); page.wait_for_timeout(350)
    print('cell-plant count:', page.locator('.cell-plant').count())
    if page.locator('.cell-plant').count():
        print('cell-plant text:', page.locator('.cell-plant').first.inner_text().replace('\n',' | '))
        page.locator('.cell-plant').first.click(); page.wait_for_timeout(500)
        st=pstate(page); print('after unit click plantCardId:', st['ui']['plantCardId'], 'card:', page.locator('.plant-card').count())
        page.screenshot(path='/tmp/m3-unit.png')
    print('logs:', logs[:5]); b.close()
