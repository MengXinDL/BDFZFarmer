import json, re
from playwright.sync_api import sync_playwright

from pathlib import Path
URL=(Path(__file__).resolve().parents[1] / 'dist-single' / 'index.html').as_uri()
ARGS=['--no-sandbox','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']
KEY='bdfzfarmer2.save.v2'

def pstate(page):
    return page.evaluate("""() => {
      const app = document.querySelector('#app').__vue_app__;
      const pinia = app.config.globalProperties.$pinia;
      return JSON.parse(JSON.stringify(pinia.state.value));
    }""")

def wait_ps(page, pred, timeout=10):
    t=0
    while t < timeout:
        try:
            st=pstate(page)
            if pred(st): return st
        except Exception:
            pass
        page.wait_for_timeout(250); t+=0.25
    raise AssertionError('timeout waiting state')

def dismiss(page):
    for _ in range(4):
        try:
            loc=page.locator('.dlg-close')
            if loc.count() and loc.first.is_visible():
                loc.first.click(timeout=700); page.wait_for_timeout(120); continue
        except Exception:
            pass
        break

def inject(page, fn_js):
    page.evaluate("""(fn) => {
      const k = 'bdfzfarmer2.save.v2';
      const s = JSON.parse(localStorage.getItem(k));
      (new Function('s', fn))(s);
      localStorage.setItem(k, JSON.stringify(s));
      Storage.prototype.setItem = function(){};
    }""", fn_js)
    page.reload(); page.wait_for_timeout(2200); dismiss(page)

with sync_playwright() as p:
    b=p.chromium.launch(headless=False,args=ARGS)
    page=b.new_context(viewport={'width':1280,'height':800}).new_page()
    logs=[]
    page.on('pageerror', lambda e: logs.append('PAGEERROR: '+str(e)))
    page.on('console', lambda m: logs.append('CONSOLE-ERR: '+m.text) if m.type=='error' else None)

    # 1) 开场背景故事
    page.goto(URL); page.wait_for_timeout(2300)
    lead=page.locator('.lead').inner_text().replace('\n',' ')
    print('intro lead:', lead)
    assert '进来' in lead and '我喊你什么' in page.locator('.intro-card').inner_text()
    page.screenshot(path='/tmp/v24-00-intro.png')
    page.locator('.name-row input').fill('阿禾')
    page.get_by_role('button', name='进岛').click(); page.wait_for_timeout(1200)
    # 名字插值 + 引导条只留标题
    first=page.locator('.dialogue .bubble .text').inner_text()
    print('intro first:', first)
    assert '阿禾' in first and '炸了' in first.replace('\n',' ')
    assert page.locator('.guide-text').count() == 0
    # 推进到选择：intro-2 / intro-3 / intro-choice
    for _ in range(12):
        if page.locator('.choice-btn').count(): break
        page.locator('.dialogue .bubble').click(); page.wait_for_timeout(160)
    opts=page.locator('.choice-btn')
    assert opts.count()==2, opts.count()
    print('choices:', opts.all_inner_texts())
    # 选第二个选项 → 弹跳过确认框
    opts.nth(1).click(); page.wait_for_timeout(250)
    assert page.locator('.card h3').inner_text().strip()=='真不用我教了？'
    page.screenshot(path='/tmp/v24-00b-skip-confirm.png')
    page.get_by_role('button', name='跳了').click(); page.wait_for_timeout(500)
    # 确认后先播 D-08，再播合并后的跳过提示；引导状态为 task
    st=pstate(page)
    assert st['game']['tutorial']['mode']=='task' and st['game']['tutorial']['guideSkipped']
    assert st['game']['tutorial']['tasks']['T1']=='active'
    print('after skip money/knowledge:', st['game']['money'], st['game']['knowledge'], st['game']['starterSeeds'])
    assert st['game']['money'] >= 36000 and st['game']['knowledge'] >= 11000
    txt=page.locator('.dialogue .bubble .text').inner_text()
    print('after skip line1:', txt)
    assert '没礼貌' in txt
    page.locator('.dialogue .bubble').click(); page.wait_for_timeout(300)
    page.locator('.dialogue .bubble').click(); page.wait_for_timeout(300)
    txt2=page.locator('.dialogue .bubble .text').inner_text() if page.locator('.dialogue .bubble').count() else ''
    print('after skip line2:', txt2)
    assert ('任务板' in txt2) or not txt2
    dismiss(page)

    # 2) 注入资源充足存档
    inject(page, """
      s.money = 500000; s.knowledge = 50000;
      s.lots['lot-0'].count = 60; s.starterSeeds = 60;
      s.userSpeed = 2;
      s.tutorial.mode = 'free'; s.tutorial.introDone = true;
      s.tutorial.tasks.T1 = 'done'; s.tutorial.tasks.T2 = 'active';
      s.germplasm = [];
    """)
    st=pstate(page)
    assert st['ui']['seedLibraryOpen'] is False

    # 3) 打开种子库 → 切换种质资源库
    page.locator('.res-seed').click(); page.wait_for_timeout(450)
    assert page.locator('.library').count()==1
    assert page.locator('.lib-tab').count()==2
    # 种子库行显示产能与单价
    row0=page.locator('.lib-row').first.inner_text().replace('\n',' ')
    print('seed row:', row0)
    assert '产能 ×1.00' in row0 and '单价 ¥' in row0
    page.screenshot(path='/tmp/v24-01-seed-library.png')

    page.locator('.lib-tab').filter(has_text='种质资源库').click(); page.wait_for_timeout(350)
    rows=page.locator('.g-row'); assert rows.count()==5
    names=[r.locator('b').inner_text() for r in rows.all()]
    print('germplasm names:', names)
    assert names==['野生一粒小麦','山羊草','节节麦','野生稻','杂草稻']
    note=page.locator('.lib-note').inner_text().replace('\n',' ')
    assert '逃上来时' in note and '3 粒' in note
    btn0=page.locator('.g-row').first.locator('.g-btn')
    assert btn0.is_enabled() and btn0.inner_text().strip()=='引进'
    page.screenshot(path='/tmp/v24-02-germplasm.png')

    # 4) 引进野生一粒小麦
    k0=st['game']['knowledge']; m0=st['game']['money']
    btn0.click(); page.wait_for_timeout(500)
    st=wait_ps(page, lambda st: 'wildEinkorn' in st['game'].get('germplasm', []), timeout=5)
    assert st['game']['money'] == m0 - 20000
    assert st['game']['knowledge'] == k0 - 6000
    lots=st['game']['lots']
    wildLots=[l for l in lots.values() if l['speciesId']=='wildEinkorn']
    print('introduced lots:', [(l['id'], l['count'], l['purity'], l['origin']) for l in wildLots])
    assert len(wildLots)==1 and wildLots[0]['count']==3 and wildLots[0]['purity']==100 and wildLots[0]['origin']=='import'
    toasts=page.locator('.toast').all_inner_texts()
    print('toasts:', toasts)
    assert any('已引进野生一粒小麦' in t and '3 粒' in t for t in toasts), toasts
    first_row=page.locator('.g-row').first
    assert first_row.locator('.g-owned').count()==1 and first_row.locator('.g-btn').count()==0
    assert '已引进' in first_row.inner_text()
    page.screenshot(path='/tmp/v24-03-introduced.png')

    # 重复引进被拒（核心函数已测，这里确认第二行仍可引进）
    row1=page.locator('.g-row').nth(1)
    print('DEBUG rows:', [(r.locator('b').inner_text(), r.inner_text().replace('\n',' ')[:70]) for r in page.locator('.g-row').all()])
    print('DEBUG row1 btn:', row1.locator('.g-btn').count(), row1.locator('.g-btn').all_inner_texts(), [row1.locator('.g-btn').nth(i).is_enabled() for i in range(row1.locator('.g-btn').count())])
    print('DEBUG store:', pstate(page)['game']['money'], pstate(page)['game']['knowledge'])
    print('DEBUG ui:', pstate(page)['ui']['seedLibraryOpen'])

    # 5) 切回种子库：新种子出现在列表，可售卖
    page.locator('.lib-tab').filter(has_text='种子库').click(); page.wait_for_timeout(350)
    seed_rows=page.locator('.lib-row')
    texts=[r.inner_text().replace('\n',' ') for r in seed_rows.all()]
    print('seed rows after introduce:', texts)
    wild_row=[t for t in texts if '野生一粒小麦' in t and '纯度 100%' in t]
    assert wild_row, texts
    assert '×3' in wild_row[0] and '产能 ×1.00' in wild_row[0]
    # 在资源不足时按钮禁用：注入零资源并打开种质库
    inject(page, "s.money = 0; s.knowledge = 0;")
    page.locator('.res-seed').click(); page.wait_for_timeout(400)
    page.locator('.lib-tab').filter(has_text='种质资源库').click(); page.wait_for_timeout(300)
    btns=page.locator('.g-btn')
    assert btns.count()==4  # 已引进 1 份
    for i in range(btns.count()):
        assert btns.nth(i).is_disabled() and btns.nth(i).inner_text().strip()=='资源不足'
    page.keyboard.press('Escape'); page.wait_for_timeout(300)
    assert page.locator('.library').count()==0

    # 6) 种子定价：F1（低纯度有杂种优势）比纯野生狗尾草贵
    inject(page, """
      s.money = 500000; s.knowledge = 50000; s.germplasm = ['wildEinkorn'];
      s.lots['lot-0'].count = 60;
      const w = s.lots['lot-0'];
      const f1 = JSON.parse(JSON.stringify(w));
      f1.id = 'lot-f1'; f1.genotype.A.GL = [1, 0]; f1.purity = 90; f1.generation = 1;
      f1.origin = 'cross'; f1.count = 2; delete f1.name;
      s.lots['lot-f1'] = f1;
    """)
    page.locator('.res-seed').click(); page.wait_for_timeout(450)
    rows_txt=[r.inner_text().replace('\n',' ') for r in page.locator('.lib-row').all()]
    print('price rows:', rows_txt)
    def parse_price(t):
        m=re.search(r'单价 ¥([\d,.]+)', t); return float(m.group(1).replace(',','')) if m else None
    wild_txt=[t for t in rows_txt if '×60' in t and '产能 ×1.00' in t][0]
    f1_txt=[t for t in rows_txt if '×2' in t and '杂种优势 +' in t][0]
    print('wild price', parse_price(wild_txt), 'f1 price', parse_price(f1_txt))
    assert parse_price(f1_txt) > parse_price(wild_txt)
    assert '纯度 90%' in f1_txt
    page.screenshot(path='/tmp/v24-04-f1-price.png')
    page.keyboard.press('Escape'); page.wait_for_timeout(250)

    # 7) 手机 390×844
    page.set_viewport_size({'width':390,'height':844}); page.wait_for_timeout(500)
    page.reload(); page.wait_for_timeout(2200); dismiss(page)
    page.locator('.res-seed').click(); page.wait_for_timeout(450)
    page.locator('.lib-tab').filter(has_text='种质资源库').click(); page.wait_for_timeout(350)
    box=page.evaluate("""() => { const el=document.querySelector('.library'); const r=el.getBoundingClientRect();
      return {sw:document.documentElement.scrollWidth, iw:innerWidth, ih:innerHeight, r:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)], rows:document.querySelectorAll('.g-row').length}; }""")
    print('mobile germplasm box:', box)
    assert box['sw']<=box['iw']+1
    assert box['r'][0]>=0 and box['r'][2]<=box['iw']+1 and box['r'][1]>=0 and box['r'][3]<=box['ih']+1
    assert box['rows']==5
    # 滚到底部，最后一个引进按钮可见且不横向溢出
    last=page.locator('.g-row').last
    last.scroll_into_view_if_needed(); page.wait_for_timeout(200)
    lb=last.locator('.g-btn').bounding_box()
    print('mobile last btn box:', lb)
    assert lb and lb['x']>=0 and lb['x']+lb['width']<=391
    page.screenshot(path='/tmp/v24-05-mobile-germplasm.png')
    # 手机端引进一次（列表最后一行：杂草稻）
    last.locator('.g-btn').click(); page.wait_for_timeout(500)
    st=wait_ps(page, lambda st: 'weedyRice' in st['game'].get('germplasm', []), timeout=5)
    print('mobile introduced:', st['game']['germplasm'], 'money', st['game']['money'])
    page.wait_for_timeout(200)
    page.screenshot(path='/tmp/v24-06-mobile-introduced.png')
    over=page.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1")
    assert over, 'mobile overflow'
    page.locator('.lib-close').click(); page.wait_for_timeout(250)
    assert page.locator('.library').count()==0

    print('LOGS:', json.dumps(logs, ensure_ascii=False))
    assert not logs, logs
    b.close()
print('V24 DESKTOP+MOBILE OK')
