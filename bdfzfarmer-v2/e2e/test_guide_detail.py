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
    page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game'); const ui = pinia._s.get('ui');
      game.money = 5e6; game.knowledge = 5e6;
      game.tutorial.mode = 'guided'; game.tutorial.guideStep = 'plant-seed';
      ui.queue = []; ui.current = null; ui.selected = null; ui.camTarget=null; ui.camX=0; ui.camZ=0; ui.zoom=1;
    }""")
    page.wait_for_timeout(1200)
    page.mouse.click(640, 400); page.wait_for_timeout(600)
    page.locator('.action-wrap button', has_text='种植').first.click(); page.wait_for_timeout(600)
    page.locator('button', has_text='野生引种').first.click(); page.wait_for_timeout(700)
    print('after sow:', tut(page), 'detail btn:', page.locator('.action-wrap button', has_text='详情').count())
    page.locator('.action-wrap button', has_text='详情').click(); page.wait_for_timeout(500)
    st=pstate(page)
    print('card:', st['ui']['plantCardId'], 'step:', st['game']['tutorial']['guideStep'], 'card visible:', page.locator('.plant-card').count())
    page.screenshot(path='/tmp/guided-real5-card.png')
    page.locator('.pc-close').click(); page.wait_for_timeout(400)
    print('after close card step:', tut(page))
    page.wait_for_timeout(2500)
    st=pstate(page); print('still planted in guided:', st['game']['fields']['0,0']['use'], len(st['game']['plants']))
    page.evaluate("""() => { const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia; pinia._s.get('game').tutorial.mode='task' }""")
    page.wait_for_timeout(900)
    st=pstate(page); print('after task:', st['game']['fields']['0,0']['use'], len(st['game']['plants']), 'money', round(st['game']['money']))
    print('logs:', logs[:5]); b.close()
