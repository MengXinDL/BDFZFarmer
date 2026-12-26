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
    page.get_by_role('button', name='进岛').click(); page.wait_for_timeout(700)
    page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game'); const ui = pinia._s.get('ui');
      game.money = 5e6; game.knowledge = 5e6;
      game.skipGuide({silent:true});
      const seed = Object.values(game.lots)[0];
      game.plantSeed(0,0, seed.id);
      game.tick();
      ui.queue = []; ui.current = null; ui.toasts = [];
    }""")
    page.wait_for_timeout(1000)
    page.mouse.click(640, 400); page.wait_for_timeout(600)
    print('actionbar text:', page.locator('.action-wrap').inner_text().replace('\n',' | ')[:200])
    print('fold-zone count:', page.locator('.fold-zone').count(), 'visible:', page.locator('.fold-zone').is_visible() if page.locator('.fold-zone').count() else None)
    if page.locator('.fold-zone').count():
        print('fold text:', page.locator('.fold-zone').inner_text().replace('\n',' | ')[:400])
        print('cell-plant count:', page.locator('.cell-plant').count())
        if page.locator('.cell-plant').count():
            page.locator('.cell-plant').first.click(); page.wait_for_timeout(500)
            st=pstate(page)
            print('after cell-plant click plantCardId:', st['ui']['plantCardId'], 'plant-card count:', page.locator('.plant-card').count())
    page.screenshot(path='/tmp/field-card2.png')
    print('logs:', logs[:5])
    b.close()
