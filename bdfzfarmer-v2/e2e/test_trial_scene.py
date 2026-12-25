from playwright.sync_api import sync_playwright
from pathlib import Path
URL=(Path(__file__).resolve().parents[1] / 'dist-single' / 'index.html').as_uri()
ARGS=['--no-sandbox','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
def pstate(page):
    return page.evaluate("""() => {
      const app = document.querySelector('#app').__vue_app__;
      return JSON.parse(JSON.stringify(app.config.globalProperties.$pinia.state.value));
    }""")
with sync_playwright() as p:
    b=p.chromium.launch(headless=False,args=ARGS)
    page=b.new_context(viewport={'width':1280,'height':800}).new_page()
    logs=[]
    page.on('pageerror', lambda e: logs.append('ERR '+str(e)))
    page.on('console', lambda m: logs.append('C-ERR '+m.text) if m.type=='error' else None)
    page.goto(URL); page.wait_for_timeout(2200)
    page.locator('.name-row input').fill('阿禾')
    page.get_by_role('button', name='进岛').click(); page.wait_for_timeout(700)
    res=page.evaluate("""() => {
      const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
      const game = pinia._s.get('game'); const ui = pinia._s.get('ui');
      game.money = 5e6; game.knowledge = 5e6;
      game.skipGuide({silent:true});
      game.buyCell(1,0);
      game.buildLab(0,0);
      game.buildTrial(1,0);
      const lot = Object.values(game.lots)[0];
      game.plantInPlot(1,0,0,lot.id); game.plantInPlot(1,0,1,lot.id);
      // 让两株成熟
      for (const pl of Object.values(game.plants)) { for(let i=0;i<6;i++) game.fastForwardPlant(pl.id); }
      const f = game.fields['1,0'];
      const stages = f.trial.plots.map(p => p.plantIds.map(id => game.plants[id].stage));
      ui.queue = []; ui.current = null; ui.toasts = [];
      ui.openTrialScene(1,0);
      return { stages, money: game.money };
    }""")
    print('setup:', res)
    page.wait_for_timeout(2000)
    # 1) 直接点画布上的空地小区（A3 牌子下方约 70px 处的田面）
    box3=page.locator('.plot-tag').nth(2).bounding_box()
    bx=box3['x']+box3['width']/2; by=box3['y']+box3['height']+58
    page.mouse.click(bx, by); page.wait_for_timeout(500)
    picker=page.locator('.seed-picker, [aria-label="选种"]').count()
    txt=page.locator('body').inner_text()
    print('empty plot picker visible:', '试验田 A3 小区' in txt, '| picker els', picker)
    page.screenshot(path='/tmp/tf-picker.png')
    # 关掉选种面板
    if '试验田 A3 小区' in txt:
        page.locator('button[aria-label="关闭选种"]').click(); page.wait_for_timeout(300)
    # 2) 直接点画布上已种的 A1、A2（牌子下方）
    for i,name in [(0,'A1'),(1,'A2')]:
        box=page.locator('.plot-tag').nth(i).bounding_box()
        page.mouse.click(box['x']+box['width']/2, box['y']+box['height']+62)
        page.wait_for_timeout(350)
        st=pstate(page)
        print(name, 'mother/father plots:', st['ui']['trialMotherPlot'], st['ui']['trialFatherPlot'])
    page.screenshot(path='/tmp/tf-mother-father.png')
    # 2b) 底部「详情」按钮：打开母本小区的植株详情，关闭后回到近景且母本仍在
    detail=page.locator('.info-btn')
    assert detail.is_enabled(), 'detail button should be enabled after picking plot'
    detail.click(); page.wait_for_timeout(500)
    assert page.locator('.plant-card').count()==1, 'plant card should open from trial focus'
    print('card purity/name:', page.locator('.plant-card').inner_text().replace('\n',' | ')[:90])
    page.screenshot(path='/tmp/tf-detail.png')
    page.locator('button[aria-label="关闭单株卡"]').click(); page.wait_for_timeout(400)
    st=pstate(page)
    assert page.locator('.plant-card').count()==0
    assert st['ui']['trialScene'] is not None and st['ui']['trialMotherPlot']==0 and st['ui']['trialFatherPlot']==1, 'should return to trial focus with picks kept'
    print('back to focus ok, scene:', st['ui']['trialScene'])
    # 3) 点杂交留种
    btn=page.locator('.exec-btn')
    print('exec label:', btn.inner_text())
    btn.click(); page.wait_for_timeout(600)
    st=pstate(page)
    pool=st['game']['fields']['1,0']['trial'].get('pool') or []
    print('pool after cross:', len(pool), [ (x['defaultName'], x['count']) for x in pool ])
    assert len(pool)==1
    # 4) 打开种子池抽屉 → 投入生产 → 使用默认名
    page.locator('.pool-btn').click(); page.wait_for_timeout(350)
    page.screenshot(path='/tmp/tf-pool.png')
    page.locator('.promote-btn').first.click(); page.wait_for_timeout(350)
    page.screenshot(path='/tmp/tf-rename.png')
    page.get_by_role('button', name='使用默认名称').click(); page.wait_for_timeout(400)
    st=pstate(page)
    pool2=st['game']['fields']['1,0']['trial'].get('pool') or []
    print('pool after promote:', len(pool2), 'lots:', len(st['game']['lots']))
    assert len(pool2)==0 and len(st['game']['lots'])>1
    # 5) 返回浮岛
    page.locator('.back-btn').click(); page.wait_for_timeout(1300)
    st=pstate(page)
    print('after back scene:', st['ui']['trialScene'], 'actionbar back:', page.locator('.action-wrap').count(), 'camTarget:', st['ui']['camTarget'] is not None)
    assert st['ui']['trialScene'] is None and page.locator('.action-wrap').count() == 1
    print('logs:', logs[:5])
    b.close()
print('TRIAL FOCUS OK')
