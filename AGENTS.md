# BDFZFarmer 2.0 · 开发交接（给下一个 Agent）

> 交接时间：2026-12-25 ｜ 当前版本 **v0.29**（v0.29 提交 `83e679f`，分支 `main`）
> 读完这份文件就能直接接手开发；产品规则以设计文档为准，玩家文案以文案总表为准。

## 1. 仓库布局与先读材料

```
/workspace                          ← git 仓库根（分支 main）
├─ AGENTS.md                        ← 本交接文件
├─ BDFZFarmer-2.0-设计文档.md        ← 产品/机制圣经（约 1050 行）
├─ BDFZFarmer-2.0-指引文案总表.md    ← 所有玩家可见文案的唯一账本（A~S 区）
└─ bdfzfarmer-v2/                   ← 工程（Vue 3 + Vite + TS + TresJS + Pinia）
   ├─ src/  e2e/  package.json
   └─ dist/  dist-single/           ← 构建产物（gitignore）
```

- **设计文档**：`§1 定位 / §3 核心循环 / §6 遗传育种 / §7 数据结构草案 / §8 技术架构 / §9 里程碑 / §10 确认结果`。
  最新迭代都追加在文件顶部第 30~36 行的引用修订段（`> v0.26 修订…` 到 `> v0.29 修订…`，每条自带一行、较长）；在段末追加新版本即可，**不要重排/合并已有修订行**。
- **指引文案总表**：从 `A. 开场卡片` 到 `S. 地形`，每条带 `编号 | 位置(文件:行号) | 文案`；删改 UI 文案时编号不回收、只更新条目。

## 2. 项目一句话 & 当前进度

半 3D 浮岛上的育种经营模拟：买地 → 种植/收割 → 杂交、自交、回交、试验田 → 实验室组培 → 任务/引导。全部逻辑在浏览器本地跑，产物分两种：

- `pnpm build` → `dist/`（部署版，多文件）
- `pnpm build:single` → `dist-single/index.html`（**单文件**，file:// 双击可玩，交付/测试都用它；**不要引用 public/ 或外部 CDN**，资源一律 `src/` import）
- `pnpm build:all` = 两个都出 + type-check。

**里程碑**：M0 内核、M1 浮岛、M2 种植、M3 育种+试验田、M4 实验室 I（Lv1/2）✅；**下一步是 M5 实验室 II**（设计文档 §9：Lv3 诱变、Lv4 电泳检测+转化间 Bt/EPSPS/DREB/R、融合槽原生质体融合纯度 0%、温室加代、三系与试验田分格制种）。

## 3. 快速开始

```bash
cd /workspace/bdfzfarmer-v2
pnpm install
pnpm dev             # 本地开发
pnpm test            # Vitest 单测：15 文件 146 条
pnpm type-check      # vue-tsc --build
pnpm build:all       # 类型检查 + dist + dist-single
```

环境：Node 22 + pnpm；沙箱/CI 里跑 E2E 额外要 python3 + playwright（chromium）+ `xvfb-run`。

## 4. 铁律（先看，违反会被用户点名）

1. **玩家可见文案不能暴露内部机制**。不许解释「系统/报到/读取存档/步骤判定/数值公式/引导状态」这类东西；玩家只跟**博导**交流，游戏里不存在「系统」。
2. **口吻统一毒舌博导**：具体场景、短句、带刺、有生活气（「别光杵着看」「嫌一茬一茬点着烦」）。按钮/空态/错误提示/折叠面板/设置说明都要像人话，不写说明书腔。
3. **改任何玩家可见文案 → 同步更新 `/workspace/BDFZFarmer-2.0-指引文案总表.md`** 对应条目（位置行号变了顺手改）。新增文案分配新编号。
4. **技术栈锁定**：Vue 3 `<script setup lang="ts">` + Pinia + TresJS + Vite + Vitest。不引 React、不引 UI 组件库、**不用毛玻璃/backdrop-filter**（视觉是 QQ 农场风：奶油纸面、木框、厚描边立体按钮），图标用 `src/ui/AppIcon.vue` 内联 SVG。不链外部字体/CDN。
5. **移动端是硬要求**：改完 UI 要看桌面 1280×800 与手机 390×844（操作条换行、折叠面板避让、安全区不能互相挡）。
6. **每次交付必须**：`pnpm test` 全绿 → `pnpm build:all` 通过（type-check 含在内）→ 改了 UI 就截图验收 → 设计文档/总表同步 → git commit。
7. **存档兼容**：`core/save.ts` 的 `parseSave()` 负责补字段与旧档迁移（`SAVE_KEY='bdfzfarmer2.save.v2'`，localStorage；file:// 下也走 localStorage）。改 `GameState`/`TutorialState` 结构时：`state.ts` 加默认值 + `parseSave` 兼容 + `save.test.ts` 加旧档用例。

## 5. 代码地图

| 路径 | 职责 |
| :--- | :--- |
| `src/game/config/` | 纯数据/文案：`species`（物种与 plantsPerUnit）、`loci`（基因位点）、`landInfo`、`mentor`（博导台词 + 规则提示轮播 + `fillMentorLine`）、`guide`（引导步骤标题/奖励）、`labels`（批次来源/纯度/阶段统一映射）、`format`、`cropIcons` |
| `src/game/core/` | 纯函数内核（无 Vue，单测对象）：`state`（初始状态、引导奖励、步骤推进）、`plants`（生长/收割/留种/自动播种/病虫害/快进）、`breed`（自交/杂交/回交/试验田小区/代表株）、`genetics`、`phenotype`、`individual`、`purity`、`lab`（实验室与培养）、`germplasm`（种质资源库）、`land`/`landTypes`/`price`/`noise`、`time`（游戏日/离线）、`tasks`、`save`、`aggregate` |
| `src/stores/game.ts`（~850 行） | Pinia 主状态 + 全部玩家动作：`plantSeed/sowMany/thinField/removePlant/harvestField/fastForwardField`、`selfHarvest/crossHarvest/backcrossHarvest`、`buildTrial/upgradeTrial/plantInPlot/moveTrialPlant`、`buildLab/upgradeLab/setLabRecipe/setLabSettings/inoculate/colchicine/transplantCulture/discardCulture/...`、`sellSeeds/introduceSpecies/promoteTrialLot`、`tick/settleOffline/resetAll`、`completeGuideStep/skipGuide/setAutoHarvest`。动作成功后再 `persist()` |
| `src/stores/ui.ts`（~570 行） | 纯 UI 状态：选中/悬停、toast、对话队列、确认框、单株卡返回栈、各种面板开关开关、试验田近景选亲本（`trialMotherPlot/trialFatherPlot/trialHoverPlot`）、`openTrialScene/trialPickPlot/executeTrialBreed`、`closeSheets()`。不直接改游戏数值，调 game action |
| `src/game/render/` | TresJS 3D：`GameCanvas`（装配/挂 TrialFocus）、`CameraRig`（相机/手势/近景 raycast 点选）、`TrialFocus`（近景 3D 描框）、`TrialMesh`、`CropMesh`、`GhostTile`、`IslandTile`（LOD 圆角/碎石）、`LabMesh`/`StationMesh`、`MentorNpc`、`CloudSea`、`AggregateLayer`（缩略聚合）、`cameraRef`（共享相机与 DOM） |
| `src/ui/` | HUD：`ActionBar`（浮岛操作条）、`CellFolds`（地块折叠详情）、`PlantCard`（单株卡）、`TrialPanel`/`TrialScene`（试验田近景现场操作层）、`LabScene`/`LabStation`、`SeedLibrary`/`SeedPicker`、`BreedingPanel`、`HudBar`（顶栏/设置/任务板入口）、`GuideBar`、`IntroOverlay`、`MentorDialogue`、`TaskPanel`、`Toasts`、`ConfirmDialog`、`AppIcon` |
| `e2e/` | Playwright 冒烟脚本 + `README.md`（用法与写法约定） |

### 几条已踩过的实现要点

- **引导**：`GUIDE_STEPS` 七步 = `pan 四处走走 → zoom 看仔细点 → select-origin 认下这块地 → plant-seed 种下狗尾草 → view-card 翻翻底细 → harvest-crop 收第一茬 → buy-neighbor 再买一块岛`；总奖励 ¥4.2 万 + 知识 1.1 万 + 27 粒种子（`GUIDE_TOTAL_REWARD`）。`completeGuideStep(id)` 发奖+推进；`mode: guided → task`。
- **跳过教程**：开场第二个选项（「拜拜了您呐」）走确认框 → `skipGuide({silent:true})` + 手工排 `[D-08, guide-skip-follow]` 队列。**坑**：`skipGuide` 非静默路径会 `playDialogue` 覆盖对话队列，所以静默分支要自己接队列。
- **引导期禁收割**：`guided` 时普通农田熟株不被自动收割（`plants.ts` 的 `advanceGame` 分支），否则「翻翻底细」看不到作物、`harvestField` 也只在 `harvest-crop` 步骤放行。
- **普通农田**：每格 16 个单元（4×4，`FIELD_SLOTS`），大田作物 1 对象=1 万株当量；成熟后 `settings.autoHarvest`（**默认 false**）为 false 时留在田里，操作条出现绿色「收割」按钮（`game.harvestField` → `harvestOrdinaryPlant` 卖粮+按留种率留种+可能自动回播）；快进（`fastForwardField`）在自动收割关时只催熟。设置面板 `HudBar` 里可开「成熟自动收割」。
- **试验田近景**：`ui.openTrialScene` 把相机推近（zoom 1.8~8.5）；`CameraRig` 的 `handleTap` 射线打 `y=0.47` → `ui.trialPickPlot`（空格开种子池；已种依次设母本/父本；再点自己取消；第三块替换父本）；`TrialScene.vue` 是现场操作层（投影牌子、底部操作条：母本/父本筹码、留种、种子池抽屉、详情、返回）；`TrialFocus.vue` 3D 描框。点「详情」用 `trialPlotRepresentative` 取代表株打开 `PlantCard`，关闭回到近景并保留亲本。
- **返回栈**：`ui.openPlantCard(id, from)` 记 `plantCardReturn`，`closePlantCard()` 恢复来源（从近景打开回近景；`PlantCard` z-index 58 盖过近景 56）。
- **时间**：`gameDaySeconds=600`（设置可调）；`tick` 250ms；实验室室内 `0.2×`；`settleOffline` 前 4h 全速、之后指数衰减（等效约 12h）、不乘倍速、不产知识。
- **实验室**：M4 为 Lv1/2（`LAB_LEVEL_CAP=2`，升级提示「后续里程碑 M5 开放」）；Lv3/4 待 M5。
- **文案映射**：展示层不要再自写映射——`labels.ts` 统一批次来源、纯度色/文字档、生长阶段；数值/单位格式化用 `format.ts`。
- **选种/地块面板状态**：统一从 `ui.ts` 的 store 取，组件间不 via props 传大对象。

## 6. 测试与验收

### 单测（必跑）

```bash
cd /workspace/bdfzfarmer-v2 && pnpm test     # 15 文件 146 条，~1.5s
```

纯函数测试都在 `src/game/core/__tests__/`；改动 `core/` 必须补用例；`state.test.ts` 校验引导步骤顺序/奖励，`save.test.ts` 校验旧档迁移与回退，`plants.test.ts` 校验种植/收割/留种/快进，`breed.test.ts` 校验近景点选与杂交。

### E2E（交付前建议跑相关脚本）

见 `bdfzfarmer-v2/e2e/README.md`。要点：先 `pnpm build:all` 出 `dist-single/index.html`，再 `cd e2e && xvfb-run -a python3 test_xxx.py`，看末尾 `OK` 与 print 输出；脚本通过 Pinia 直接注入状态、截 `file://` 单文件包。当前可用脚本覆盖：主流程、试验田近景、引导收割/教程、手动与自动收割、桌面/手机普通农田详情、引导期详情、旧档回退、跳过确认。

### 视觉验收

改 UI 后截桌面 1280×800 与手机 390×844 两张图用 `ViewImage` 看（是否遮挡/溢出/错位），不要只看 DOM 断言。

## 7. 待办 / 交接备注

- **主线**：M5 实验室 II（设计文档 §9）。当前 `LAB_LEVEL_CAP=2`；`core/lab.ts` 已有 Lv1/2 培养、加倍槽、移栽；M5 要加 Lv3 诱变、Lv4 检测与转化间、融合槽（纯度 0% 锚点）、温室加代、三系/制种区分格。
- **文案待办（用户提过、未定案）**：报错/操作提示 toast 约 60 条是否单独成表；纯按钮标签是否要统一毒舌化——动前先问用户。
- **待用户在近几轮验收**：v0.26 近景 3D 点选、v0.27 近景详情、v0.28 引导详情修复、v0.29 自动收割默认关 + 引导「收第一茬」。
- **可继续瘦身**：`game.ts`（~850 行）/`ui.ts`（~570 行）体积偏大，可按领域拆 store 或抽 helper；此前已清过一批死导出（保持 `noUnusedLocals/noUnusedParameters` 友好、别留未用 import）。
- **不要做**：不要把 `dist-single` 提交进 git（已 ignore）；不要改设计文档的超长修订行结构；不要为了「好看」加毛玻璃/重阴影，也不要引入新的第三方依赖而不先问。

## 8. 提交与协作约定

- 分支 `main`；commit 标题风格：`feat(v0.XX): 中文摘要` / `fix(v0.XX): …` / `refactor(v0.XX): …`（一版一提交，正文写清改了什么与验证）。
- 每版完成顺序：改代码 → `pnpm test` → `pnpm type-check` → `pnpm build:all` → E2E/截图（如涉及）→ 设计文档追加 `> v0.XX 修订：…` 到顶部引用修订段（v0.29 之后）→ 总表若涉文案同步 → `git add -A && git commit`。
- 历史版本记录：`git log --oneline`（v0.14→v0.29 的 22 个提交 + 交接文档/e2e 收编与文档提交）与设计文档顶部修订段。
- 交付物：`dist-single/index.html` 单文件包 + 更新后的设计文档/文案总表（过往经资料库上传并 present_files 交付）。

## 9. 当前状态速查

- 版本基线：v0.29 `83e679f`；其上为交接文档 / e2e 收编与文档提交（PR 分支 `feat/bdfzfarmer-2.0` 的 HEAD），工作区干净。
- 测试 15 文件 146 条全绿；`pnpm build:all` 通过；`dist-single/index.html` 约 1.2 MB。
- 远端：`origin` = `https://github.com/MengXinDL/BDFZFarmer.git`；已开 PR #2：`feat/bdfzfarmer-2.0` → `main`（OPEN，107 个新增文件，不改远端原 `v/`、`v2/`、`index.html`）。合并前 2.0 代码在 PR 分支上，合并后 `main` 才含 `bdfzfarmer-v2/`。
