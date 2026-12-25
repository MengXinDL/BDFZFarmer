# BDFZFarmer 2.0 · E2E 冒烟脚本

这里放的是开发轮次里用来验收的 Playwright 脚本，直接打开构建产物
`dist-single/index.html`（`file://`），不启动 dev server。

## 前置

```bash
# 1) 先出单文件产物（dist-single/ 被 .gitignore，clone 后必须自己构建）
cd .. && pnpm build:all

# 2) 依赖
python3 -c "import playwright" || pip3 install playwright
python3 -m playwright install chromium     # 如沙箱已装 chromium 可跳过
# Linux 无显示环境需要 xvfb
command -v xvfb-run
```

## 运行

```bash
cd e2e
xvfb-run -a python3 test_trial_scene.py
```

脚本会 `print` 关键断言结果，部分脚本会截图到 `/tmp/*.png`；看到末尾的
`... OK` 即通过。脚本内已写好 WebGL / SwiftShader 启动参数，桌面视口
1280×800、手机视口 390×844 按脚本自选。

## 脚本清单

| 脚本 | 覆盖内容 |
| :--- | :--- |
| `test_ui_flow.py` | 主流程回归：进岛开场、引导条与跳过、种植/选种/地块详情、种子库、试验田面板等大段流程 |
| `test_trial_scene.py` | 试验田近景：相机推近、3D 点选小区设母本/父本、杂交留种、种子池抽屉、详情开单株卡并回近景、返回浮岛 |
| `test_harvest_tutorial.py` | 引导「翻翻底细 → 收第一茬 → 再买一块岛」：收割按钮门禁与完成、设置面板「成熟自动收割」勾选 |
| `test_harvest_manual_auto.py` | 正常游玩：自动收割关时快进只催熟、操作条「收割」手动收割入账；打开自动收割后成熟自动结算 |
| `test_field_card.py` | 桌面端普通农田：操作条「详情」按钮与右侧「作物」折叠各单元列表打开单株卡 |
| `test_field_mobile.py` | 手机端普通农田：操作条「详情」与折叠面板展开、单元点选 |
| `test_guided_detail.py` | 引导「种下狗尾草 → 翻翻底细」：引导期熟株不被自动收割、详情打开单株卡推进步骤、切任务模式后正常收割 |
| `test_stuck_save.py` | 旧档兼容：卡在「翻翻底细」但田已空的存档载入后回退到「种下狗尾草」且「种植」可用 |
| `test_skip_confirm.py` | 开场选项 2「拜拜了您呐」跳过教程的确认框：取消留在引导、确认静默跳过并播后续台词 |

## 写法约定（新增脚本时照抄）

- 入口：`page.goto(URL)`，`URL` 用相对脚本位置拼：
  `URL=(Path(__file__).resolve().parents[1] / 'dist-single' / 'index.html').as_uri()`
- 需要快速造状态时直接操作 Pinia：

  ```python
  page.evaluate("""() => {
    const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia;
    const game = pinia._s.get('game'); const ui = pinia._s.get('ui');
    game.money = 5e6; game.tutorial.mode = 'task';
    ui.queue = []; ui.current = null; ui.toasts = [];
  }""")
  ```

- 需要写 localStorage 造旧档时，务必同时覆盖写盘防止状态被刷新覆盖：
  `Storage.prototype.setItem = function(){}`（见 `test_stuck_save.py`）。
- 读状态统一用 `JSON.parse(JSON.stringify(pinia.state.value))` 并断言 `tutorial.guideStep`、`ui.selected` 等。
- 断言用 `print` + 末尾 `XXX OK`，失败直接 `assert` 抛错即可，未引入 pytest。
