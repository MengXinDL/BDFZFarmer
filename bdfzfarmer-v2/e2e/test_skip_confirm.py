from playwright.sync_api import sync_playwright
from pathlib import Path
URL=(Path(__file__).resolve().parents[1] / 'dist-single' / 'index.html').as_uri()
ARGS=['--no-sandbox','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
def pstate(page):
    return page.evaluate("""() => { const app=document.querySelector('#app').__vue_app__; return JSON.parse(JSON.stringify(app.config.globalProperties.$pinia.state.value)); }""")
with sync_playwright() as p:
    b=p.chromium.launch(headless=False,args=ARGS)
    page=b.new_context(viewport={'width':1280,'height':800}).new_page()
    page.goto(URL); page.wait_for_timeout(2200)
    page.locator('.name-row input').fill('阿禾')
    page.get_by_role('button', name='进岛').click(); page.wait_for_timeout(900)
    for _ in range(12):
        if page.locator('.choice-btn').count(): break
        page.locator('.dialogue .bubble').click(); page.wait_for_timeout(150)
    page.locator('.choice-btn').nth(1).click(); page.wait_for_timeout(250)
    assert page.locator('.card h3').inner_text().strip()=='真不用我教了？'
    page.get_by_role('button', name='取消').click(); page.wait_for_timeout(300)
    st=pstate(page)
    print('after cancel mode:', st['game']['tutorial']['mode'], 'skipped:', st['game']['tutorial']['guideSkipped'], 'guideStep:', st['game']['tutorial']['guideStep'])
    assert st['game']['tutorial']['mode']=='guided' and not st['game']['tutorial']['guideSkipped']
    t=page.locator('.dialogue .bubble .text').inner_text()
    print('after cancel text:', t)
    assert '没礼貌' in t
    seq=[]
    for _ in range(6):
        if not page.locator('.dialogue .bubble').count(): break
        page.locator('.dialogue .bubble').click(); page.wait_for_timeout(150)
        page.locator('.dialogue .bubble').click(); page.wait_for_timeout(150)
        if page.locator('.dialogue .bubble .text').count(): seq.append(page.locator('.dialogue .bubble .text').inner_text()[:12])
    print('seq:', seq, 'guide visible:', page.locator('.guide').count())
    assert page.locator('.guide').count()==1
    b.close()
print('CANCEL OK')
