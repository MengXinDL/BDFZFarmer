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
    page.goto(URL); page.wait_for_timeout(2000)
    # 制造旧 bug 卡死档：引导 view-card，初始岛被收空
    state=page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game');
      const s = JSON.parse(JSON.stringify(game.$state));
      s.tutorial.mode='guided'; s.tutorial.introDone=true; s.tutorial.guideStep='view-card';
      s.tutorial.guideRewarded=['pan','zoom','select-origin','plant-seed'];
      s.fields['0,0'].use='empty'; delete s.fields['0,0'].plantIds; delete s.fields['0,0'].plantId;
      s.plants={};
      return s;
    }""")
    page.evaluate("""(s) => { localStorage.setItem('bdfzfarmer2.save.v2', JSON.stringify(s)); Storage.prototype.setItem = function(){}; }""", state)
    page.reload(); page.wait_for_timeout(2500)
    st=pstate(page)
    print('loaded step:', st['game']['tutorial']['guideStep'], 'mode:', st['game']['tutorial']['mode'])
    # 关掉对话后点中心选田，看是否允许种植
    for _ in range(6):
        if page.locator('.dialogue .bubble').count():
            page.locator('.dialogue .bubble').click(); page.wait_for_timeout(120)
        else: break
    page.mouse.click(640,400); page.wait_for_timeout(500)
    print('sel:', pstate(page)['ui']['selected'])
    print('action:', page.locator('.action-wrap').inner_text().replace('\n',' | ')[:200])
    btn=page.locator('.action-wrap button', has_text='种植')
    print('plant btn count:', btn.count(), 'disabled:', btn.first.is_disabled() if btn.count() else None)
    print('logs done')
    b.close()
