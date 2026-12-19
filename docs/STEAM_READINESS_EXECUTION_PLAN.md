# 《玄铁》Steam 商业化上架完整改进方案（逐步骤可执行版）

> **编制依据**：已对照 [docs/STEAM_GAP_AUDIT.md](file:///d:/trae-work/steel_arena/web/docs/STEAM_GAP_AUDIT.md) 全部条款、最新代码树（commit `035b898`）、[package.json](file:///d:/trae-work/steel_arena/web/package.json)、[electron/main.cjs](file:///d:/trae-work/steel_arena/web/electron/main.cjs)、[public/](file:///d:/trae-work/steel_arena/web/public) 资产清单、[.github/workflows/ci.yml](file:///d:/trae-work/steel_arena/web/.github/workflows/ci.yml) 与 [artifacts/e2e-roguelike/screens/](file:///d:/trae-work/steel_arena/web/artifacts/e2e-roguelike/screens) 实机截图完成全量核实与查缺补漏。  
> **版本范围**：M1–M5（共 24 个原子步骤，`M1-01` 至 `M5-03`）。

---

## 0. 总纲与战略减法（Scope & Guardrails）

### 0.1 唯一完成定义（Definition of Done）
彻底废弃“写完模块 + Node 单测通过即标 `DONE`”的假完成标准。从本方案起，任何一步标为完成必须**同时满足**以下四条：
1. **真实入口接线**：代码挂在 [src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts) 或 [electron/main.cjs](file:///d:/trae-work/steel_arena/web/electron/main.cjs) 的真实运行链路上；
2. **生产产物验证**：在 `vite build` 后的 `dist/`（M4 起在 Electron 桌面包）中真实存在并运行，不被 Vite tree-shake；
3. **无捷径端到端实测**：通过真实浏览器/桌面输入（键鼠/手柄）驱动完整流程，禁止用“置 0 血 + `kill()`”冒充玩家通关；
4. **视觉与日志无回归**：产出最新截图逐张核验，`console.error` / 未捕获异常为 0，且对照 [docs/STEAM_GAP_AUDIT.md](file:///d:/trae-work/steel_arena/web/docs/STEAM_GAP_AUDIT.md) 与本文看板逐项勾销。

### 0.2 1.0 首发三大战略减法（必做，立省 40% 研发风险）
1. **彻底剥离旧网游赛季壳**：
   - 隐藏/移除主界面顶栏的“第一赛季 熔火觉醒 · 角斗士 Lv.1 · 赛季 Lv.1”以及“每日/每周任务”外露入口，定位收束为纯粹的**买断制东方赛博神话机甲动作肉鸽**；
   - 旧 1v1 对战与训练实验室收拢进二级菜单「演武模式」，不再与肉鸽主菜单平级堆叠。
2. **1.0 首发下线“双人联机共斗”卖点**：
   - 立即从商店预设文案、[STEAM_COMMERCIALIZATION_MASTER_PLAN.md](file:///d:/trae-work/steel_arena/web/STEAM_COMMERCIALIZATION_MASTER_PLAN.md) 与 1.0 宣传口径中撤下“双人全流程联机共斗 Boss”，避免虚假宣传导致 Steam 大量退款与差评；
   - 从 [src/meta/ArmoryMeta.ts](file:///d:/trae-work/steel_arena/web/src/meta/ArmoryMeta.ts) 与军械库移除单人完全无效的 `revive_charge` 天赋，替换为单人可用容错天赋；
   - 将双人共斗明确排为 **1.0 发售后的大型免费更新**，并提前锁定技术路线：**主机权威（Host-Authoritative）低频状态快照插值 + Steamworks SDR P2P**，不做高危全回滚锁步。
3. **严格锁定战斗视角口径（落实 [docs/STEAM_GAP_AUDIT.md](file:///d:/trae-work/steel_arena/web/docs/STEAM_GAP_AUDIT.md) §8.8 / §9）**：
   - **对战视角仅保留「第三人称」与「第一人称」2 种**，`KeyV` 仅在此 2 档之间切换（删除战术俯视入战斗循环，废除越肩视角作为战斗主视角）；
   - [src/camera/ThirdPersonActionController.ts](file:///d:/trae-work/steel_arena/web/src/camera/ThirdPersonActionController.ts)（机甲右后上方越肩镜头）保留但**仅限过场 CG / Boss 登场特写 / 二阶段演出 / 处决与结局运镜使用**，禁止作为战斗默认视角与切换选项。

---

## 1. 审计项 + 查缺补漏 100% 映射矩阵（Traceability Matrix）

下表将 [docs/STEAM_GAP_AUDIT.md](file:///d:/trae-work/steel_arena/web/docs/STEAM_GAP_AUDIT.md) 的**全部条款**与本轮核查补漏的 **9 项新增缺口（Gap A–I）**，100% 映射到可执行步骤 `M1-01` .. `M5-03`，不留任何死角。

| 来源编号 | 问题 / 缺口摘要 | 严重度 | 责任步骤 |
| --- | --- | --- | --- |
| Audit §1.1 | 4 张场地有效面积仅 `40×25.6` / `Ø40.1`，偏小且无随机布局与 Boss 专属场 | P0 | `M3-01` |
| Audit §1.2 | [src/pve/RunMapGraph.ts](file:///d:/trae-work/steel_arena/web/src/pve/RunMapGraph.ts) 仅 3 层分支（16 节点/局），缺隐藏房/宝箱房/遗物掉落池 | P0 | `M3-02` |
| Audit §1.3 | 单波 3 杂兵固定坐标与词缀、`caster`/`shield_heavy` 复用 `blade`、精英换皮、Boss 道具拼装 | P0/P1 | `M2-02`, `M3-03`, `M3-04` |
| Audit §2 #1 | 新手引导卡穿透军械库/天劫仪/分支图（z-index 失控） | P0 | `M1-01` |
| Audit §2 #2 | 标题页「赤刃」左裁切，竖排「天枢机库·壹号演武场」与「玄铁」叠压 | P0 | `M1-02` |
| Audit §2 #3 | 整备站裸露内部 ID（`a1_g_sky_fuel Mk.1`、`u_overheat_safe`） | P0 | `M1-04` |
| Audit §2 #4 | 选卡显示原始 `[universal_aerial]` 与 `"Rule Card"` 中英混排 | P0 | `M1-04` |
| Audit §2 #5 | PvE/Boss 战右上角常驻 1v1 占位「铁壁 122/122」造成双血条冲突 | P0 | `M1-03` |
| Audit §2 #6 | 战役战斗顶部仍显示冻结的 `TIME 99` | P0 | `M1-03` |
| Audit §2 #7 | Boss 出场大字与 `BossHud` 横幅位置重叠 | P0 | `M1-03` |
| Audit §2 #8 | 按钮/标签中英混用（`Next / Skip`、`OWNED / EQUIPPED / Coins`、`Mk.I`） | P0 | `M1-04`, `M4-01` |
| Audit §2 #9 | 选卡/整备站/结局页背景残留放射速度线与战斗叠层 | P0 | `M1-01` |
| Audit §2 #10 | 整备站/天劫仪/军械库纯文字按钮网格，无卡图/图标/悬浮对比说明 | P0 | `M2-03` |
| Audit §3 & §8.6 | i18n 仅 80 词条；`index.html` 364 行中文、`src/**/*.ts` 2095 行中文硬编码 | P0 | `M4-01` |
| Audit §4 & §8.1 | 7 台 GLB `imgs=0/texCoord=0/anims=0`、涂装全刷黑、PoseTrack 覆盖低、缺立绘/CG、未打包正文与标题字体、三套视觉割裂 | P0 | `M1-06`, `M1-07`, `M2-01`, `M2-02`, `M2-03` |
| Audit §4 & §8.2 | `public/` 仅 7 个 3–8KB WAV、0 个 BGM 文件、`setBgmTrack()` 空壳、`playVoiceCue()` 播 `'go'` | P0 | `M2-04`, `M2-05` |
| Audit §8.3 | 卡牌无效果说明、事件无分支文本、军械库涂装无 `owned` 鉴权、`revive_charge` 单人无效、无局内卡组查看、无局内存档 | P0/P1 | `M1-04`, `M2-03`, `M3-02`, `M3-05` |
| Audit §8.4 | Boss `pickNextMove` 均匀随机、阶段静默 0.9s、E2E 依赖 `kill()` 捷径 | P0/P1 | `M3-04`, `M5-01` |
| Audit §8.5 | 旧 1v1/赛季/每日每周任务/WebRTC/UGC 与肉鸽混杂，两套导航与样式并行 | P1 | `M1-02` |
| Audit §5 & §6 & §8.7 | E2E 跑在 dev server、缺真实手打通关与手柄 E2E、CI 门禁不全、Electron 无依赖、[Version.ts](file:///d:/trae-work/steel_arena/web/src/sim/Version.ts) 停在 `2.3.0`、共斗宣传与实现不符、单体文件过长、台账虚高 | P0–P2 | `M4-02`, `M4-03`, `M4-04`, `M5-01`, `M5-02`, `M5-03` |
| Audit §8.8 & §9 | 战斗存在越肩+第一人称+俯视 3 档且越肩为默认；需求要求对战仅保留第一/第三人称，越肩仅作 CG 运镜 | P0 | `M1-05`, `M3-04` |
| **补漏 Gap A** | [electron/main.cjs](file:///d:/trae-work/steel_arena/web/electron/main.cjs) 缺 `--in-process-gpu` 与 `electronEnableSteamOverlay()`、缺 `runCallbacks()` 定时器、`webContents.setFrameRate` 对普通窗口无效、`steamworks.init` 时机不当 | P0(桌面) | `M4-02` |
| **补漏 Gap B** | 所有 v3 动态 UI 与菜单无手柄十字键/摇杆焦点导航、HUD 键帽不随手柄切图标、Steam Deck 文本输入未接 `showGamepadTextInput` | P0(Deck) | `M4-03` |
| **补漏 Gap C** | 缺节点间中断自动存档与桌面端原子写（`.tmp` + `rename`），且 Steam Cloud 未隔离局外永久档 vs 局内断点导致跨端覆写风险 | P1 | `M3-05`, `M4-02` |
| **补漏 Gap D** | Boss 重招缺 Aim Lock Cutoff（追踪截断）、1vN 扩波缺 Attack Token 防围殴令牌池与屏幕边缘来袭方向指示 | P1 | `M3-03`, `M3-04` |
| **补漏 Gap E** | 取消越肩后，原 [BattleCameraRig.ts](file:///d:/trae-work/steel_arena/web/src/camera/BattleCameraRig.ts) 按 1v1 双人构图，需适配大地图与 1vN 多目标第三人称跟随 | P0 | `M1-05` |
| **补漏 Gap F** | 运行时动态生成杂兵/Boss/穹顶可能触发首帧着色器卡顿，且换图/换网格缺完整 `dispose()` 易导致连战显存泄漏 | P1 | `M3-01`, `M3-05` |
| **补漏 Gap G** | 设置页缺 PC 玩家必需项：Render Scale、显式帧率上限、FOV、灵敏度/反转、震动/顿帧强度、色盲联动 `BossBrain` | P1 | `M4-03` |
| **补漏 Gap H** | [package.json](file:///d:/trae-work/steel_arena/web/package.json) 标 `MIT` 协议且缺第三方音效/字体版权清单，商业发行前需规范合规档案 | P2 | `M1-07`, `M4-04`, `M5-03` |
| **补漏 Gap I** | Next Fest 试玩版缺“Act 1 通关引导加愿望单 Wishlist + Steam Overlay 跳转商店页”商业转化闭环 | P1 | `M5-02` |

---

## 2. 五阶段详细执行步骤（M1–M5）

---

### 阶段 M1｜止血与口径收束（预计 1–2 周：先让截图、视角、UI、材质分色达到可看基准）

#### `M1-01` 模态栈管理、引导卡穿透与战斗残留特效清零
- **目标与对应缺陷**：消除弹窗背后露出新手引导卡、消除结算/选卡/整备站背景残留的放射速度线（Audit §2 #1, #9）。
- **涉及文件与关键符号**：
  - [src/ui/core/MountRoot.ts](file:///d:/trae-work/steel_arena/web/src/ui/core/MountRoot.ts)（`mountDynamicScreen`、`ensureUiRoot`）
  - [src/art/impact/ImpactDirector.ts](file:///d:/trae-work/steel_arena/web/src/art/impact/ImpactDirector.ts)（`ImpactShader` uniforms：`uZoom`、`uLines`、`uInk`、`uFlash`）
  - [src/pve/CampaignController.ts](file:///d:/trae-work/steel_arena/web/src/pve/CampaignController.ts)、[src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts)、[index.html](file:///d:/trae-work/steel_arena/web/index.html)（`#title-onboard`）、[src/ui/theme/roguelike-ui.css](file:///d:/trae-work/steel_arena/web/src/ui/theme/roguelike-ui.css)
- **具体实施动作**：
  1. 在 `MountRoot.ts` 增加 `blocking` 模态计数与 `onBlockingChange(active: boolean)` 监听，全屏/模态界面（`heat-pact-modal`、`run-map-screen`、`event-choice-screen`、`card-reward-screen`、`intermission-screen`、`ending-screen`、`armory-modal`、`telemetry-consent-modal`）挂载时显式声明模态状态；
  2. 任意模态开启时，自动给 `#title-onboard`（以及旧标题导航区）加隐藏类并同步关闭 `document.exitPointerLock()`，防止底层按钮/引导卡穿透或抢焦点；
  3. 为 `ImpactDirector` 增加 `reset()` 方法（瞬时清零 `uZoom / uSplit / uLines / uInk / uFlash / uDesat` 及内部计时器），在 `CampaignController` 弹出 `CardRewardScreen` / `IntermissionScreen` / `EndingScreen` / `EventChoiceScreen` 前及战斗结束时强制调用，彻底消除凝固在屏幕上的放射集中线。
- **验证方式**：跑 [scripts/e2e-roguelike.mjs](file:///d:/trae-work/steel_arena/web/scripts/e2e-roguelike.mjs)，核验 `03_armory.png`、`04_heat_pact.png`、`05_run_map.png`、`09_card_reward.png`、`11_intermission.png`、`15_ending.png`：引导卡 0 露出、背景 0 放射集中线残留。
- **避坑提示**：注意 `boss-hud` 与 `title-bar` 属于常驻非阻塞挂载，不要计入 `blocking` 模态计数，否则会把战斗 HUD 误判为阻塞弹窗。

#### `M1-02` 标题页排版安全区重构与去网游赛季壳
- **目标与对应缺陷**：解决标题页左边界裁切与文字叠压、清理两套导航并存与网游赛季壳语义冲突（Audit §2 #2, §8.5；战略减法 #1）。
- **涉及文件与关键符号**：
  - [index.html](file:///d:/trae-work/steel_arena/web/index.html)（`#screen-title`、`#title-mech`、`#title-profile`）、[src/ui/menus/TitleScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/menus/TitleScreen.ts)
  - [src/ui/theme/screens.css](file:///d:/trae-work/steel_arena/web/src/ui/theme/screens.css)、[src/ui/theme/roguelike-ui.css](file:///d:/trae-work/steel_arena/web/src/ui/theme/roguelike-ui.css)、[src/meta/Store.ts](file:///d:/trae-work/steel_arena/web/src/meta/Store.ts)
- **具体实施动作**：
  1. 用 CSS `clamp()` 与安全区边距重构 `#screen-title` 左侧标题与机体名牌（`#title-mech`），移除或移位与主标题「玄铁」冲突的竖排装饰文字「天枢机库·壹号演武场」，保证在 `1920×1080`、`1280×800`（Steam Deck）、`1280×720` 下「赤刃 / BLADE」完整无裁切；
  2. 将右上 `#title-profile` 的「第一赛季 熔火觉醒 · 角斗士 Lv.1 · 赛季 Lv.1」隐藏/替换为单机肉鸽核心信息（如「已解锁最高天劫风险 / 合金币 / 图鉴完成度」），并折叠旧 1v1 快速对战、联机对战、训练实验室、规则工坊至二级菜单「演武模式」弹窗，主导航收束为统一视觉样式的四项主入口（开始四幕征程 / 挑战模式[Boss Rush & 每日种子] / 天枢军械库 / 设置）。
- **验证方式**：[scripts/e2e-smoke.mjs](file:///d:/trae-work/steel_arena/web/scripts/e2e-smoke.mjs) 多分辨率布局探测 + `1280×800` 标题页截图人工核验零裁切、零文本重叠、无“赛季 Lv.1”露出。
- **避坑提示**：[scripts/e2e-smoke.mjs](file:///d:/trae-work/steel_arena/web/scripts/e2e-smoke.mjs) 依赖若干旧按钮 ID，收拢进“演武模式”时保留对应 DOM 回调或同步升级 `e2e-smoke.mjs`，避免冒烟测试误报找不到按钮。

#### `M1-03` 战役 HUD 专职化与 Boss 血条去重叠
- **目标与对应缺陷**：消灭战役/Boss 战右上占位「铁壁 122/122」、消灭冻结 `TIME 99`、解决 Boss 血条与入场大字重叠（Audit §2 #5, #6, #7, §8.4）。
- **涉及文件与关键符号**：
  - [src/ui/hud/PlayerHud.ts](file:///d:/trae-work/steel_arena/web/src/ui/hud/PlayerHud.ts)（`#hud-p2`、`#hud-timer`、`#hud-timer-label`）
  - [src/ui/hud/HudController.ts](file:///d:/trae-work/steel_arena/web/src/ui/hud/HudController.ts)、[src/ui/hud/BossHud.ts](file:///d:/trae-work/steel_arena/web/src/ui/hud/BossHud.ts)
  - [src/ui/theme/hud.css](file:///d:/trae-work/steel_arena/web/src/ui/theme/hud.css)、[src/ui/theme/roguelike-ui.css](file:///d:/trae-work/steel_arena/web/src/ui/theme/roguelike-ui.css)、[src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts)
- **具体实施动作**：
  1. 在 `HudData` 与 `PlayerHud` 增加 `mode: 'duel' | 'campaign'` 标志：处于 `campaign` 时自动隐藏 `#hud-p2`（右侧 1v1 对手面板）和 `#hud-timer`（除非进入“限时挑战房”再切为真实倒计时）；
  2. 将 `BossHud.ts` 从纯文本盒重构为标准顶部居中双轨进度条（红/金主血条 + 下方黄色韧性槽 + 阶段标记 + 弹反/破防高亮徽章）；
  3. 调整 `.announcer`（遭遇战 / Boss 名入场大字）纵向定位至视口 `top: 28%` 区域，确保与顶部 `BossHud` 保留 ≥ 48px 安全间距，绝不压叠。
- **验证方式**：核验 `06_campaign_battle.png`、`08_boss_battle.png`、`14_act4_boss_battle.png` 同类新截图：右上无占位敌方血条、顶部无冻结 `TIME 99`、Boss 血条与播报大字完全分离。
- **避坑提示**：不要在非战役 1v1 演武模式误隐藏 `#hud-p2` 和 `#hud-timer`。

#### `M1-04` 卡牌结构化效果生成器、裸 ID 清零与军械库鉴权修复
- **目标与对应缺陷**：消除整备站裸露 ID `a1_g_sky_fuel`、选卡裸露 `[universal_aerial]`、卡牌无效果描述、军械库涂装白嫖与中英混排（Audit §2 #3, #4, #8, §8.3）。
- **涉及文件与关键符号**：
  - [src/pve/BuildCatalog.ts](file:///d:/trae-work/steel_arena/web/src/pve/BuildCatalog.ts)、[src/combat/rules/RuleEvents.ts](file:///d:/trae-work/steel_arena/web/src/combat/rules/RuleEvents.ts)、[src/combat/rules/EffectPrimitives.ts](file:///d:/trae-work/steel_arena/web/src/combat/rules/EffectPrimitives.ts)
  - [src/ui/pve/CardRewardScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/CardRewardScreen.ts)、[src/ui/pve/IntermissionScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/IntermissionScreen.ts)、[src/ui/pve/ArmoryModal.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/ArmoryModal.ts)、[src/ui/narrative/BossDialogueOverlay.ts](file:///d:/trae-work/steel_arena/web/src/ui/narrative/BossDialogueOverlay.ts)
  - [src/meta/ArmoryMeta.ts](file:///d:/trae-work/steel_arena/web/src/meta/ArmoryMeta.ts)、[src/i18n/locales/zh.json](file:///d:/trae-work/steel_arena/web/src/i18n/locales/zh.json)（同步 `en.json`、`ja.json`）
- **具体实施动作**：
  1. 在 `BuildCatalog.ts` 新增 `describeCardEffect(card, tier, locale)` 映射表：为全部 18 个 `RuleHook`（触发时机）与 28 个 `EffectPrimitive`（效果原语+阶数倍率）生成精确的三语效果描述文案，并给 21 个 `archetype` 补齐人类可读标签（彻底移除 `[universal_aerial]` 原生 key）；
  2. `IntermissionScreen.ts` 升级/净化列表通过 `findCardById(owned.id)` 读取本地化卡名与效果摘要，严禁直接渲染 `owned.id`；
  3. `ArmoryMeta.ts` 补齐全部 7 机商业涂装上架条目，删除单人无效的 `revive_charge` 天赋并替换为单人实用天赋（如 `posture_focus` 破韧回能/微额护盾）；`ArmoryModal.ts` 涂装网格严格校验 `armory.ownedArmoryIds.includes(sp.id)`（未购买标价锁定，点击不直接白嫖装备），替换所有硬编码 `OWNED / EQUIPPED / Coins` 为 `t()`；
  4. `BossDialogueOverlay.ts` 替换 `Next / Start Fight / Skip` 为 `t()`；`CardRewardScreen.ts` 移除 `(Rule Card)` 后缀，按卡片结构渲染名称、流派标签、阶数与完整效果说明。
- **验证方式**：单测覆盖 170 张卡均能产出非空无 raw-key 描述（0 个下划线英文原语泄漏）；E2E 实机截图校验军械库未购涂装禁用/提示购买、选卡显示完整效果、整备站无 `a1_g_*` 字符串。
- **避坑提示**：当前初始赠送或默认装备的 1 套基础涂装需要在新档默认 `ownedArmoryIds` 内，否则玩家开局连默认配色都无法切回。

#### `M1-05` 视角口径彻底修正（仅保留第一人称 + 第三人称，越肩降级为 CG 运镜）
- **目标与对应缺陷**：落实 [docs/STEAM_GAP_AUDIT.md](file:///d:/trae-work/steel_arena/web/docs/STEAM_GAP_AUDIT.md) §8.8 / §9，并解决取消越肩后 1vN 第三人称跟随缺口（补漏 Gap E）。
- **涉及文件与关键符号**：
  - [src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts)（`cycleBattleCameraMode`、`updateBattleCamera`）、[src/camera/BattleCameraRig.ts](file:///d:/trae-work/steel_arena/web/src/camera/BattleCameraRig.ts)
  - [src/camera/FirstPersonController.ts](file:///d:/trae-work/steel_arena/web/src/camera/FirstPersonController.ts)、[src/camera/ThirdPersonActionController.ts](file:///d:/trae-work/steel_arena/web/src/camera/ThirdPersonActionController.ts)、[docs/V3_ITERATION_PLAN.md](file:///d:/trae-work/steel_arena/web/docs/V3_ITERATION_PLAN.md)
- **具体实施动作**：
  1. 重构 `src/main.ts` 的 `cycleBattleCameraMode()`：战斗中 `KeyV` **仅在「第三人称战斗视角（BattleCameraRig）」与「第一人称视角（FirstPersonController）」2 档之间切换**，默认使用第三人称战斗视角（支持 `?fp=1` 进第一人称）；
  2. 升级 `BattleCameraRig.ts` 支持 **1vN 战斗构图**：主锚点跟踪玩家机甲，副权重聚焦当前锁定目标 `battle.primaryTargetOf(own)` 并兼顾附近激活敌人质心（限制最大拉远距离与俯仰防大地图视野失焦，也不像越肩镜头那样怼在机甲后背放大素模）；
  3. 明确将 `ThirdPersonActionController.ts` 降级为 **CG / 剧情运镜专用控制器**（仅用于 Boss 战前对峙、阶段转场、破韧处决或结局过场），从战斗视角循环、战斗 toast 提示与设置项中彻底移除“越肩动作视角（TPS）”口径，并同步更新 `docs/V3_ITERATION_PLAN.md` 的验收口径。
- **验证方式**：E2E 连续按 `KeyV` 2 次验证只存在「第三人称 ↔ 第一人称」2 种战斗视角（无越肩与纯俯视档位），且 1vN 多怪战时相机平滑锁定不飞出场地。
- **避坑提示**：切勿删掉 `ThirdPersonActionController.ts` 文件，因现有单测与 M3 Boss 转阶段过场演出可直接复用其弹簧臂碰撞检测能力。

#### `M1-06` 立即修复涂装覆盖 bug（恢复 10 槽 `MechMatSet` 层次感）
- **目标与对应缺陷**：消除 [SkinPresets.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/SkinPresets.ts) 粗暴把全机刷成单一暗色导致的“黑乎乎一团”，恢复原本 `MechMaterials` 10 材质槽结构层次（Audit §8.1 补充根因）。
- **涉及文件与关键符号**：
  - [src/art/mechs/SkinPresets.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/SkinPresets.ts)（`applyMechSkinPreset`）、[src/art/mechs/MechMaterials.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/MechMaterials.ts)（`PALETTES`、`MechMatSet`）、[src/art/mechs/GlbMech.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/GlbMech.ts)（`MATERIAL_SLOT`）
- **具体实施动作**：
  1. 在 `GlbMech.ts` 与 procedural builder 组装网格时，将 `userData.matSlot`（`armorPrimary` / `armorSecondary` / `armorDark` / `horn` / `joint` / `edgeWear` / `weapon` / `hazard` / `energy` / `energyCore`）写入网格或材质 `name`；
  2. 重构 `applyMechSkinPreset()` 按 `matSlot` 精准换色：仅对 `armorPrimary` 赋主色、对 `armorSecondary`/`horn` 赋副强调色、对 `energy`/`energyCore` 赋荧光自发光色；**严禁改写 `joint`（机械关节）、`armorDark`（内构深灰）、`edgeWear`（金属磨损高光）、`weapon`（武器金属）与轮廓描边材质的颜色和粗糙度**；
  3. 同步调亮默认涂装 `skin_blade_obsidian` 等过暗色值（提升暗部亮度与金属反射度对比），确保背光面轮廓清晰。
- **验证方式**：截屏对比修复前后战斗中 7 台机甲，能清晰分辨装甲分色、关节内构、武器金属与能量槽发光。
- **避坑提示**：换肤时不得破坏每台机 Rig 各自持有的受击闪白（hit-flash）与团队边缘光 uniform 引用。

#### `M1-07` SIL OFL 免费商用多字重中文/CJK 字体子集化打包
- **目标与对应缺陷**：消除系统字体依赖导致的 Steam Deck / Linux / macOS 跨端“换脸与破版”（Audit §8.1, §8.6），建立合规字体声明（补漏 Gap H）。
- **涉及文件与关键符号**：
  - [scripts/subset-font.py](file:///d:/trae-work/steel_arena/web/scripts/subset-font.py)、[public/art/fonts/](file:///d:/trae-work/steel_arena/web/public/art/fonts)（新建正文/碑铭/标题子集 `.woff2`）
  - [src/ui/theme/tokens.css](file:///d:/trae-work/steel_arena/web/src/ui/theme/tokens.css)、[src/ui/theme/base.css](file:///d:/trae-work/steel_arena/web/src/ui/theme/base.css)、`[新建]` `THIRD_PARTY_LICENSES.md`
- **具体实施动作**：
  1. 联网调研确认 **Noto Sans SC（思源黑体，正文/HUD）**、**Source Han Serif（思源宋体，标题与碑铭叙事）**、**Smiley Sans（得意黑，Logo/大播报横幅）** 均为 **SIL OFL 1.1 免费可商用字体**；
  2. 扩展 `scripts/subset-font.py`（使用 `fonttools` + `brotli` 的 `pyftsubset`）：抽取项目全部中英日文本 + GB2312 一级常用字（~3500–6763 字）+ ASCII/日文假名，导出 3 套紧凑 `.woff2`（单文件约 500–900KB），纳入 [scripts/asset-audit.mjs](file:///d:/trae-work/steel_arena/web/scripts/asset-audit.mjs) 校验；
  3. 在 `tokens.css` / `base.css` 注册 `@font-face` 并以打包字体替代 `Bahnschrift / Microsoft YaHei / PingFang SC` 等本机 fallback；创建 `THIRD_PARTY_LICENSES.md` 记录字体来源与 SIL OFL 1.1 全文。
- **验证方式**：在 Linux 无中文字体环境（CI Ubuntu Chrome）运行 `npm run test:e2e:roguelike` 检查计算后 `document.fonts` 全部加载打包 `.woff2` 且无排版溢出。
- **避坑提示**：切勿把未子集化的 18MB 完整字体打进包，务必保留 `pyftsubset` 构建脚本以防后期新增生僻字缺字（出现豆腐块 `□`）。

---

### 阶段 M2｜视听质感跃迁（预计 2–4 周：撕掉“塑料素模 + 振荡器占位”标签）

#### `M2-01` Blender 导出管线升级：顶点色 AO 烘焙 + 共享 Trim Sheet 装饰条贴图
- **目标与对应缺陷**：解决 7 台 GLB 零贴图、零 UV、塑料素模感（Audit §4, §8.1）。
- **涉及文件与关键符号**：
  - [scripts/blender-mech-export.py](file:///d:/trae-work/steel_arena/web/scripts/blender-mech-export.py)、[src/art/mechs/GlbMech.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/GlbMech.ts)、[src/art/mechs/MechMaterials.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/MechMaterials.ts)、[src/art/mechs/MechTextures.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/MechTextures.ts)
  - [public/art/mechs/](file:///d:/trae-work/steel_arena/web/public/art/mechs)（更新 7 台 `mech_<id>.glb`）、`[新建]` `public/art/textures/`（共享硬表面 Trim Sheet：Albedo/Normal/ORM）
- **具体实施动作**：
  1. **业界高性价比方案（Trim Sheet + 烘焙 AO + 风格化 MatCap/PBR 混合）**：制作 1–2 张 `2048×2048` 共享硬表面 **Trim Sheet**（面板接缝、铆钉、散热格栅、警戒斜纹、拉丝划痕法线与粗糙度通道），避免为 7 台机甲做高成本独立 4K 贴图；
  2. 在 `scripts/blender-mech-export.py` 导出前增加自动 **Smart UV / Trim 区域投影** 与 **Cycles/Vertex Color Ambient Occlusion（顶点色环境光遮蔽）烘焙**，让机械关节缝隙与装甲折角带自然阴影闭合；
  3. 在 `MechMaterials.ts` 启用 `vertexColors: true`（或定制 `onBeforeCompile` 三阶风格化高光+AO 乘算）与现有 `GlbMech.ts` 的 `OUTLINE_SLOTS` 反面外扩轮廓线、菲涅尔边缘光配合，实现近似 *Hi-Fi RUSH / 风来之国* 级硬表面风格化质感。
- **验证方式**：检查新导出 `mech_*.glb` 的 `texCoordPrims > 0` 且含顶点色 `COLOR_0` 属性；在 `E2E_QUALITY=high` 下录制 7 台机甲转盘与实战对比图，draw calls 不超过现基线 20%。
- **避坑提示**：Blender 烘焙 Vertex Color AO 时需合并缩放因子再烘焙并确保 sRGB/Linear 空间一致，防止关节连接处发灰过暗。

#### `M2-02` Boss/精英专属外观部件、杂兵精度对齐与关键动作覆盖
- **目标与对应缺陷**：消除 Boss 圆锥斗笠/Box 太刀几何拼装感、消除 7 残影精英“紫皮换色”、对齐杂兵精度与补齐动作关键帧（Audit §1.3, §8.1）。
- **涉及文件与关键符号**：
  - [src/pve/boss/Act1Encounter.ts](file:///d:/trae-work/steel_arena/web/src/pve/boss/Act1Encounter.ts)（`attachZhenyueBossProps`、`applyCorruptedEliteMaterial`）、[src/pve/boss/CampaignEncounters.ts](file:///d:/trae-work/steel_arena/web/src/pve/boss/CampaignEncounters.ts)
  - [src/art/mechs/builders/Minions.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/builders/Minions.ts)、[src/art/mechs/PoseTrack.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/PoseTrack.ts)、[src/models.ts](file:///d:/trae-work/steel_arena/web/src/models.ts)
- **具体实施动作**：
  1. 在 Blender 中为 4 位幕主 Boss 制作专属识别件 GLB 挂件（如镇岳的多片式重铠斗笠、流苏披风、铭文太刀，熔核巨像的双肩炉心炮塔，替换原有 `ConeGeometry`/`PlaneGeometry`/`BoxGeometry` 占位拼装）；
  2. 为 7 个残影精英设计差异化腐蚀头冠/断刃挂件与独立双色发光材质方案（非单色全紫）；
  3. 给 `Minions.ts` 的 5 类杂兵（`trooper`/`drone`/`turret`/`shield_heavy`/`caster`）全部挂接与主角一致的 Trim Sheet 材质 + 轮廓描边，消除同屏“两个画风”；
  4. 扩充 `PoseTrack.ts` 关键帧表，补齐 7 机 `E 技能 / R 技能 / 受击后仰 / 破韧跪地 / 处决 / 登场定帧 / 空中跳跃与重落地` 全动作关键帧，并在 `models.ts` 接通插值过渡。
- **验证方式**：[scripts/run-act1-slice-bench.mjs](file:///d:/trae-work/steel_arena/web/scripts/run-act1-slice-bench.mjs) 校验全场景三角面峰值 ≤ 180,000（Steam Deck 安全预算内）；截屏验证 Boss 特写、精英外观差异与破韧跪地姿势。
- **避坑提示**：切忌给杂兵也加载 1MB 高模，应保持 `Minions.ts` 低多边形预算（≤ 5k tris/只），仅通过统一材质管线和描边对齐视觉精度。

#### `M2-03` 2D 立绘/卡面/图标视觉统一（告别纯文字网格）
- **目标与对应缺陷**：解决整备站/天劫仪/军械库/选卡/对话/结局全为纯文字按钮网格、立绘风格断层及缺局内查看面板（Audit §4, §2 #10, §8.1, §8.3）。
- **涉及文件与关键符号**：
  - [public/art/ui/](file:///d:/trae-work/steel_arena/web/public/art/ui)（`[新建]` 21 枚流派 SVG 徽章、24 枚遗物图标、12 枚天劫印记、4 幕 Boss 对话立绘、普通/真结局插画）
  - [src/ui/pve/CardRewardScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/CardRewardScreen.ts)、[src/ui/pve/IntermissionScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/IntermissionScreen.ts)、[src/ui/pve/HeatPactModal.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/HeatPactModal.ts)、[src/ui/pve/ArmoryModal.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/ArmoryModal.ts)、[src/ui/narrative/BossDialogueOverlay.ts](file:///d:/trae-work/steel_arena/web/src/ui/narrative/BossDialogueOverlay.ts)、[src/ui/pve/EndingScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/EndingScreen.ts)
  - `[新建]` `src/ui/pve/BuildInspectModal.ts`（局内 `Tab` 键随时唤出当前卡组/遗物/玄核/天劫总览）
- **具体实施动作**：
  1. 统一三套视觉语言为“深曜黑 + 鎏金雕纹 + 青紫能量霓虹”的东方赛博美术规范，将 CSS token 收拢进 [src/ui/theme/tokens.css](file:///d:/trae-work/steel_arena/web/src/ui/theme/tokens.css)；
  2. 为 `CardRewardScreen` 与 `IntermissionScreen` 升级卡牌卡片组件：顶部显示流派 SVG 徽章 + 稀有度流光边框 + 名称，中部显示数值与触发关键词高亮，升级卡片时并排对比 `Mk.I → Mk.II` 绿色增量；
  3. 为 `BossDialogueOverlay` 左侧挂载对应 Boss 2D 立绘头像，为 `EndingScreen` 嵌入结局关键视觉图与构筑快照卡，为 `BuildInspectModal.ts` 接通局内 `Tab` 热键随时查看自身流派羁绊。
- **验证方式**：[scripts/asset-audit.mjs](file:///d:/trae-work/steel_arena/web/scripts/asset-audit.mjs) 全量资产无缺失；重跑 `e2e-roguelike` 检查选卡、整备站、天劫仪、对话与结局新截图质感。
- **避坑提示**：流派/遗物矢量图标优先用内联轻量 SVG 或单张精灵图（Sprite Atlas），减少 HTTP 请求与显存占用。

#### `M2-04` 真实商用音效库替换（Sonniss GDC 免署名商用包）
- **目标与对应缺陷**：替换仅有的 7 个 3–8KB 电子采样与 34 种 `createOscillator` 蜂鸣占位音效（Audit §4, §8.2）。
- **涉及文件与关键符号**：
  - [public/art/audio/sfx/](file:///d:/trae-work/steel_arena/web/public/art/audio/sfx)（扩充至 40+ 条专业采样 `.ogg` / `.opus`）、[src/audio.ts](file:///d:/trae-work/steel_arena/web/src/audio.ts)、[scripts/asset-audit.mjs](file:///d:/trae-work/steel_arena/web/scripts/asset-audit.mjs)、`THIRD_PARTY_LICENSES.md`
- **具体实施动作**：
  1. 从 **Sonniss GDC Game Audio Bundles（100% 免版税、免署名、可商用）** 或同级 CC0 库筛选 40+ 条硬表面机甲专属采样（轻重挥刃、金铁格挡/精准弹反清鸣、炮击/导弹发射、液压脚步、受击碎甲、破韧震爆、UI 确认/翻页）；
  2. 使用 `ffmpeg` 统一重采样为 **44.1kHz（与浏览器 `AudioContext` 对齐防止运行时转码延迟与爆音）** `.ogg`（Vorbis/Opus）压缩格式，单条 15–60KB；
  3. 重构 `src/audio.ts`：预解码进 `AudioBuffer` 缓存池，每次播放叠加 ±6% `playbackRate` 随机扰动与 BiquadFilter 层次；彻底删除 `play()` 内主战斗逻辑的 `createOscillator` 蜂鸣分支，在 `THIRD_PARTY_LICENSES.md` 登记 Sonniss GDC 许可依据。
- **验证方式**：[scripts/asset-audit.mjs](file:///d:/trae-work/steel_arena/web/scripts/asset-audit.mjs) 校验 ≥ 40 条音效存在并正确引用；真实浏览器 E2E 校验音频解码成功率 100%、0 解码异常。
- **避坑提示**：切忌直接加载 Sonniss 原包 24-bit/96kHz 巨型 WAV（会导致浏览器解码卡顿与包体爆炸）。

#### `M2-05` 自适应分层 BGM（Web Audio Vertical Remixing）与环境音床
- **目标与对应缺陷**：消除“0 个 BGM 文件、3 个振荡器循环 430ms 琶音、`setBgmTrack` 只记录字符串、`playVoiceCue` 播 `'go'`”（Audit §4, §8.2）。
- **涉及文件与关键符号**：
  - `[新建]` `public/art/audio/bgm/`（6–8 套双轨 `.ogg`/`.opus`）与 `[新建]` `public/art/audio/ambience/`（4 幕环境音床）
  - [src/audio.ts](file:///d:/trae-work/steel_arena/web/src/audio.ts)（`BGM_TRACKS`、`VOICE_CUES`、`setBgmTrack`、`playVoiceCue`、`startAmbient`、`duckMusic`）
  - [src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts)、[src/pve/CampaignController.ts](file:///d:/trae-work/steel_arena/web/src/pve/CampaignController.ts)
- **具体实施动作**：
  1. 准备 6–8 套东亚赛博风格曲目（机库、1–4 幕各 1 套探索/战斗双轨、Boss 战主题、终幕天劫主题），每套同步导出力度对称的 **Base（低烈度氛围轨）** 与 **Combat（高烈度打击乐/民乐器主旋律轨）**；
  2. 在 `src/audio.ts` 实现 **Web Audio Vertical Remixing（垂直动态混音）**：双轨于同一 `ctx.currentTime` 严格同步循环，切换平静/激战/Boss 二阶段时，使用 **`setValueAtTime(gain.value, now)` + `linearRampToValueAtTime(target, now + fade)`**（规避 Web Audio 突变点击爆音，并在停止旧 `AudioBufferSourceNode` 后解除引用防 GC 泄漏）；
  3. 同步挂载 4 幕环境音床（竹林风声/深海声呐水压/霓虹电流嗡鸣/熔炉低吼）；将 `VOICE_CUES` 实现为专属金属共鸣/战吼 Stinger 音频文件（配合 `duckMusic` 避让），彻底废弃播 `'go'` 占位音。
- **验证方式**：在浏览器实机验证“标题机库 → 进战斗淡入 Combat 轨 → Boss 对话闪避压低音量（duckMusic）→ 开打二阶段拉满打击乐 → 退回标题淡出”平滑无咔哒声。
- **避坑提示**：桌面与浏览器端首次未点击解锁 `AudioContext` 前必须把待播 `setBgmTrack` 入队，待首次指针/按键事件统一唤醒并对齐双轨起点。

---

### 阶段 M3｜肉鸽内容密度、大地图与动作手感重构（预计 3–4 周：从“能通”到“值得重开”）

#### `M3-01` 战场面积 1.6×–2.0× 扩容 + 每幕 3 套模块化布局 + 4 个 Boss 专属场
- **目标与对应缺陷**：解决“一屏擂台”、远程中场覆全场、4 张固定图复用、换图场景内存泄漏（Audit §1.1, §8.4, §8.7；补漏 Gap F）。
- **涉及文件与关键符号**：
  - [src/maps/shared/VerticalKit.ts](file:///d:/trae-work/steel_arena/web/src/maps/shared/VerticalKit.ts)（`ARENA_SCALE`）、[src/maps/shared/ArenaBuilder.ts](file:///d:/trae-work/steel_arena/web/src/maps/shared/ArenaBuilder.ts)
  - [src/maps/dojo/DojoArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/dojo/DojoArena.ts)、[src/maps/deepsea/DeepseaArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/deepsea/DeepseaArena.ts)、[src/maps/cyber/CyberArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/cyber/CyberArena.ts)、[src/maps/lava/LavaArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/lava/LavaArena.ts)
  - [src/maps/createArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/createArena.ts)、[src/config.ts](file:///d:/trae-work/steel_arena/web/src/config.ts)、[src/art/env/SkyDome.ts](file:///d:/trae-work/steel_arena/web/src/art/env/SkyDome.ts)
- **具体实施动作**：
  1. 将 `ARENA_SCALE` 与底图边界同步放大，使有效战斗区达约 `65×45`（圆形熔岩池 `r ≈ 32`），并在 `src/config.ts` 中调整远程机体有效射程与远距衰减曲线，避免“站桩覆盖全图”；
  2. 为每幕制作 **3 套可按种子切换的模块化布局**（开阔中庭、双层高台走廊、立柱掩体阵），为 4 个幕主 Boss 提供 **专属 Boss 战场变体**（带二阶段动态地形机制：如燃起地火盆、深海边缘收缩、电网封锁区、熔岩升降台）；
  3. 严格补齐 `disposeArenaGroup()` 与 `SkyDome.dispose()` 显存回收（递归释放所有克隆出的 `geometry / material / texture`），杜绝连续 4 幕或 Boss Rush 9 连战显存暴涨。
- **验证方式**：[scripts/run-m4-perf-stress.mjs](file:///d:/trae-work/steel_arena/web/scripts/run-m4-perf-stress.mjs) 连续切换 10 场以上多变体场景，`renderer.info.memory.geometries / textures` 在稳态下无持续递增，三角面峰值不破预算。
- **避坑提示**：切忌用简单 `scale` 暴力拉伸整个 `Arena`（会把台阶拉高到跳不上去、把跳台间距拉到无法跨跃），必须保持平台高度与跳跃物理量匹配，只扩展横向通道、房间区域与掩体间距。

#### `M3-02` 肉鸽路线扩容（5–6 层分支）+ 新房型 + 遗物/事件深度
- **目标与对应缺陷**：解决“16 节点一眼望穿”、“遗物仅商店上架 1 件”、“事件无分支检定”（Audit §1.2, §8.3）。
- **涉及文件与关键符号**：
  - [src/pve/RunMapGraph.ts](file:///d:/trae-work/steel_arena/web/src/pve/RunMapGraph.ts)、[src/pve/BuildCatalog.ts](file:///d:/trae-work/steel_arena/web/src/pve/BuildCatalog.ts)、[src/pve/CampaignController.ts](file:///d:/trae-work/steel_arena/web/src/pve/CampaignController.ts)
  - [src/ui/pve/RunMapScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/RunMapScreen.ts)、[src/ui/pve/EventChoiceScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/EventChoiceScreen.ts)
- **具体实施动作**：
  1. 将 `RunMapGraph.ts` 每幕分支从 3 层扩充至 **5–6 层随机连通图**（单局 4 幕共 **26–32 个节点**），移除 `lane0=combat` / `layer1 lane0=elite` 硬编码死板保底；
  2. 新增房型节点：`treasure`（圣物/规则卡宝箱房）、`challenge`（限时清波/无伤奖励遗物挑战房）、`forge`（战中升阶/洗卡锻造炉）、`hidden_elite`（高风险高回报隐藏残影）；
  3. 遗物全面进入精英战、宝箱房与挑战房掉落池（商店同步上架 2–3 件并支持刷新）；为 16 个随机事件补全分支叙事、属性/血量代价检定与真实战斗后果弹层反馈。
- **验证方式**：单测校验 1000 个随机种子下 5–6 层节点图 DAG 100% 连通且至少产生 3 条差异路线；重跑 [scripts/run-balance-sim.mjs](file:///d:/trae-work/steel_arena/web/scripts/run-balance-sim.mjs) 校准 26–32 节点下的单局成长曲线无数值崩坏。
- **避坑提示**：同步评估单局总时长控制在 25–40 分钟，避免节点过密导致战斗疲惫。

#### `M3-03` 多波次杂兵生态 + 独立行为套件 + Attack Token 防围殴
- **目标与对应缺陷**：解决“单波 3 只固定坐标与词缀”、“caster/shield_heavy 换皮复用 blade”、补齐 1vN 防围殴与屏幕外预警（Audit §1.3, §8.4；补漏 Gap D）。
- **涉及文件与关键符号**：
  - [src/pve/boss/Act1Encounter.ts](file:///d:/trae-work/steel_arena/web/src/pve/boss/Act1Encounter.ts)（`spawnAct1MinionWave`）、[src/pve/CampaignController.ts](file:///d:/trae-work/steel_arena/web/src/pve/CampaignController.ts)、[src/pve/MinionAffixes.ts](file:///d:/trae-work/steel_arena/web/src/pve/MinionAffixes.ts)
  - [src/ai.ts](file:///d:/trae-work/steel_arena/web/src/ai.ts)、[src/battle.ts](file:///d:/trae-work/steel_arena/web/src/battle.ts)、[src/ui/hud/ImpactHud.ts](file:///d:/trae-work/steel_arena/web/src/ui/hud/ImpactHud.ts)
- **具体实施动作**：
  1. 重构杂兵生成为 **2–3 波动态援军机制**：随场地刷怪点与传送光柱前摇生成，词缀基于幕数与种子随机抽取组合；
  2. 为 `caster`（远程弹幕/延迟地面法阵+拉开距离风筝）与 `shield_heavy`（举盾正面霸体减伤 70%，需绕背或用重击/超载破盾）编写独立动作套件与 AI 行为树，不再统一切入 `blade` 逻辑；
  3. 引入动作游戏通用的 **Attack Token Pool（攻击令牌池）**：每波最多允许 2 名杂兵同时申请主动攻击令牌，其余敌人保持游走牵制与压迫站位；配合 `ImpactHud` 实现 **屏幕边缘红/黄攻击方向预警弧**，彻底解决 1vN “背后莫名挨打”挫败感。
- **验证方式**：在真实战斗 E2E 中验证多波次刷怪、`shield_heavy` 正面举盾格挡与绕背破盾判定、同屏并发主动出招数 ≤ Token 上限。
- **避坑提示**：替换杂兵网格时（`spawnAct1MinionWave`）必须先调用旧 `actor.rig.group` 内部 Geometry/Material 清理或直接从对象池生成轻量级 `MinionActor`。

#### `M3-04` Boss AI 效用评分（Utility Scoring）+ 公平三段式读招 + 阶段演出
- **目标与对应缺陷**：解决 Boss 选招无脑随机、阶段切换静默 0.9s、残影精英换皮、读招末端“霸王锁定追踪”（Audit §1.3, §8.4, §8.8；补漏 Gap D）。
- **涉及文件与关键符号**：
  - [src/pve/boss/BossBrain.ts](file:///d:/trae-work/steel_arena/web/src/pve/boss/BossBrain.ts)（`pickNextMove`、`step`）、[src/pve/boss/BossDefs.ts](file:///d:/trae-work/steel_arena/web/src/pve/boss/BossDefs.ts)、[src/pve/boss/BossTelegraph.ts](file:///d:/trae-work/steel_arena/web/src/pve/boss/BossTelegraph.ts)
  - [src/pve/boss/CampaignEncounters.ts](file:///d:/trae-work/steel_arena/web/src/pve/boss/CampaignEncounters.ts)、[src/battle.ts](file:///d:/trae-work/steel_arena/web/src/battle.ts)、[src/camera/ThirdPersonActionController.ts](file:///d:/trae-work/steel_arena/web/src/camera/ThirdPersonActionController.ts)
- **具体实施动作**：
  1. 借鉴 *Hades / Roboquest* 动作肉鸽成熟方案，将 `BossBrain.pickNextMove(ctx)` 从均匀随机改为 **Utility Scoring（效用评分）**：综合距离权重曲线（近战 `0–4m` / 中程冲锋 `4–10m` / 远程炮击 `10m+`）× 视线 LoS × 冷却与最近使用惩罚 × 玩家状态（浮空/低血/格挡中）× 阶段倍率动态择优；
  2. 为每招落地 **三段式公平读招**：`起手前摇（地面投影 + 预警音 + 机身发光）→ Aim Lock Cutoff（出手前 ~0.18s 截断转向追踪，确保玩家冲刺/闪避能稳定躲开）→ 有效判定与明确收招硬直破绽`；
  3. 7 残影精英拆出专属特色招式组（如残影·猎隼的空中滑翔狙击、残影·炽砧的重锤震荡波）；4 大 Boss 二阶段切换触发短时演出运镜（此处显式调用降级为 CG 运镜的越肩/特写控制器）、怒吼台词气泡与场地机关改造。
- **验证方式**：单测覆盖近/中/远距离下 Utility Scoring 期望招式分布；实机录像验证冲刺躲避 Boss 劈砍不会出现 180° 瞬移自瞄追踪。
- **避坑提示**：Aim Lock Cutoff 截断窗口要按招式前摇总时长比例精细调整，防止过早截断导致 Boss 像打空气。

#### `M3-05` 局内中断自动存档（Mid-Run Autosave）+ 显存/着色器防泄漏与预热
- **目标与对应缺陷**：解决刷新/闪退丢失 30 分钟整局进度（Audit §8.3；补漏 Gap C）、解决战中初次生成模型 Shader 卡顿与连战内存泄漏（补漏 Gap F）。
- **涉及文件与关键符号**：
  - [src/pve/CampaignController.ts](file:///d:/trae-work/steel_arena/web/src/pve/CampaignController.ts)、[src/io/Storage.ts](file:///d:/trae-work/steel_arena/web/src/io/Storage.ts)、[src/meta/Store.ts](file:///d:/trae-work/steel_arena/web/src/meta/Store.ts)
  - [src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts)（`compileAsync`）、[src/art/env/SkyDome.ts](file:///d:/trae-work/steel_arena/web/src/art/env/SkyDome.ts)、[src/maps/shared/ArenaBuilder.ts](file:///d:/trae-work/steel_arena/web/src/maps/shared/ArenaBuilder.ts)
- **具体实施动作**：
  1. 定义版本化 `RunSnapshot` 结构（版本号、种子、当前幕/节点、已访问路径、玩家血量/护盾/星骸碎片、所选玄核、已获卡牌与阶数、遗物、消耗品、天劫修饰器），在每次进入路线图/选卡/整备站节点时自动写入独立存储键 `xuantie_active_run_v1`（防 SL 刷选卡可在进战斗即写节点锁定态），通关或战败即刻清理；主界面检测到有效未完征程时显示「继续当前征程」；
  2. 在主入口切换新战役或进新幕前，使用 `renderer.compileAsync()` 预编译即将登场的 Boss/杂兵/穹顶/粒子材质；完善所有动态 mesh 的 `dispose()` 资源回收链。
- **验证方式**：E2E 验证打通第 1 节点选卡后刷新浏览器，点击「继续征程」后碎片、血量、卡组、节点坐标 100% 恢复。
- **避坑提示**：保存至 `localStorage` 前用校验和/版本号封装 `StorageService.readJson`，损坏格式安全降级为提示废弃而非崩溃黑屏。

---

### 阶段 M4｜全量本地化、Steamworks/Electron 真机封装、Steam Deck 与代码解耦（预计 2–3 周）

#### `M4-01` 三语全量本地化与 CI 硬拦截
- **目标与对应缺陷**：消除 EN/JA 模式下大量残留中文（`index.html` 364 行、`src/**/*.ts` 2095 行、Boss 名/卡名/招式/播报硬编码）以及“i18n 只验键对齐不验覆盖率”（Audit §3, §8.6）。
- **涉及文件与关键符号**：
  - [index.html](file:///d:/trae-work/steel_arena/web/index.html)、[src/i18n/index.ts](file:///d:/trae-work/steel_arena/web/src/i18n/index.ts)、[src/i18n/locales/zh.json](file:///d:/trae-work/steel_arena/web/src/i18n/locales/zh.json)（同步 `en.json` / `ja.json`，并按需要拆出 `[新建]` `src/i18n/locales/{zh,en,ja}/cards.json` 与 `narrative.json`）
  - [src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts)、[src/pve/BuildCatalog.ts](file:///d:/trae-work/steel_arena/web/src/pve/BuildCatalog.ts)、[src/pve/boss/BossDefs.ts](file:///d:/trae-work/steel_arena/web/src/pve/boss/BossDefs.ts)、[src/narrative/StoryContent.ts](file:///d:/trae-work/steel_arena/web/src/narrative/StoryContent.ts)、[scripts/check-i18n.mjs](file:///d:/trae-work/steel_arena/web/scripts/check-i18n.mjs)
- **具体实施动作**：
  1. 为 `index.html` 全部可见 DOM 文本补充 `data-i18n` 属性（及 `aria-label` 属性翻译），并在切换语言时遍历重绘；
  2. 将 `src/main.ts`（战斗播报/结算/提示）、`BuildCatalog.ts`（170 卡/24 遗物/16 事件/8 玄核）、`BossDefs.ts`（12 Boss 名与招式）、`StoryContent.ts`（开场/对话/结局/七机档案）全部抽取至多语言词典并完成专业英文与日文翻译；
  3. 升级 `scripts/check-i18n.mjs`：除了三语键 100% 对齐，**新增 AST/正则扫描硬拦截**——除了注释、调试文本及 `src/i18n/` 目录外，禁止 `index.html` 与 UI/玩法源码中存在未包进 `t()` 的裸露中文字符串。
- **验证方式**：`npm run i18n:check` 0 漏网通过；在浏览器切至 `EN` 与 `日本語` 跑完整标题页、军械库、分支图、Boss 战、选卡与结局，人工核验截图 0 中文残留。
- **避坑提示**：切忌用机翻生硬直译“玄铁 / 居合 / 震岳 / 太虚”等专有名词，提前建一张三语术语表（Glossary）统一机甲代号、招式与机械词汇。

#### `M4-02` Electron + `steamworks.js` 真机打包（修复全部 4 处暗坑）
- **目标与对应缺陷**：补齐 Electron 实机运行依赖、修复 Overlay/Callbacks/FPS 上限/原子存盘暗坑、真正打通 Steam 成就与云存档（Audit §6, §8.7；补漏 Gap A, C）。
- **涉及文件与关键符号**：
  - [package.json](file:///d:/trae-work/steel_arena/web/package.json)（加入 `electron`、`electron-builder`、`steamworks.js` 及 `desktop:*` 脚本）
  - [electron/main.cjs](file:///d:/trae-work/steel_arena/web/electron/main.cjs)、[electron/preload.cjs](file:///d:/trae-work/steel_arena/web/electron/preload.cjs)、[electron/steamworks-bridge.cjs](file:///d:/trae-work/steel_arena/web/electron/steamworks-bridge.cjs)
  - [src/io/Storage.ts](file:///d:/trae-work/steel_arena/web/src/io/Storage.ts)、[src/platform/SteamworksClient.ts](file:///d:/trae-work/steel_arena/web/src/platform/SteamworksClient.ts)
- **具体实施动作**：
  1. 在 `package.json` 安装现代适配 Electron 的 `steamworks.js`、`electron` 与 `electron-builder`，避开已废弃的 Greenworks；
  2. 严格按联网核实的官方正确顺序改造 `electron/main.cjs`：
     - 顶层首行执行 `app.commandLine.appendSwitch('in-process-gpu')` 并调用 `steamworks.electronEnableSteamOverlay()`，解决 Electron 多进程导致 **Shift+Tab Steam 覆盖层无法注入** 的经典难题；
     - 在 `app.whenReady()` 之前执行 `steamworks.init(APP_ID)`，并挂载 `setInterval(() => steamworks.runCallbacks(), 1000)` 驱动成就、排行榜与大厅回调；
     - 移除对普通窗口无效的 `mainWindow.webContents.setFrameRate(...)`，改为在渲染进程主循环实现精确 `rAF` 帧率节流器（默认 60 FPS，支持设置调 30/60/120/不限）并封顶 `Math.min(window.devicePixelRatio, 2)`（防止烧坏 Steam Deck 风扇）；
     - 窗口默认尺寸设为 **`1280×800`**（原生契合 Steam Deck 16:10 比例）；
  3. 在桌面端实现主进程 `.tmp` 写盘 + `fs.renameSync` **原子保存**；**将 Steam Cloud 同步范围严格限定于局外永久档（`profile.json`）**，局内临时断点 `active_run` 保留于本地以防止 Steam Deck 离线游玩 ↔ PC 切机触发 Steam Cloud 时间戳覆盖事故；
  4. 配置 `electron-builder` 打包脚本输出 Windows (`win-unpacked` / portable) 与 Linux/Steam Deck (`tar.gz`，在 Linux/Docker 环境交叉编译原生 `.node` 模块并确保随包附带 `steam_api64.dll` / `libsteam_api.so` 与发包前校验 `steam_appid.txt`）。
- **验证方式**：Windows 实机打包后作为“非 Steam 游戏”添加进真实 Steam 客户端启动，实测触发 **Shift+Tab 呼出 Steam Overlay**、游戏内解锁 1 项 Spacewar(`480`) 测试成就弹窗、Steam Cloud 文件成功读写。
- **避坑提示**：直接双击本地 `.exe` 不带 `steam_appid.txt`（或未通过 Steam 启动）时，必须确保单机游玩优雅降级不闪退。

#### `M4-03` Steam Deck Verified 级全手柄交互与 PC 级设置页
- **目标与对应缺陷**：消除全部 UI 无法用手柄操作的问题、补齐按键图标自适应与 Steam Deck 软键盘唤起、补齐 PC 常规设置项（Audit §5；补漏 Gap B, G）。
- **涉及文件与关键符号**：
  - `[新建]` `src/ui/core/GamepadNav.ts`、[src/ui/core/MountRoot.ts](file:///d:/trae-work/steel_arena/web/src/ui/core/MountRoot.ts)、[src/input/GamepadAdapter.ts](file:///d:/trae-work/steel_arena/web/src/input/GamepadAdapter.ts)
  - [src/ui/components/KeyCap.ts](file:///d:/trae-work/steel_arena/web/src/ui/components/KeyCap.ts)、[index.html](file:///d:/trae-work/steel_arena/web/index.html)、[src/ui.ts](file:///d:/trae-work/steel_arena/web/src/ui.ts)、[src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts)
- **具体实施动作**：
  1. 新建 `GamepadNav.ts` 空间焦点导航器并挂载至 `MountRoot` 与旧菜单：支持 D-Pad / 左摇杆在按钮网格中上下左右移动焦点（带清晰金边高亮框），`A` 确认、`B` 返回/关闭、`LB/RB` 切换页签，`Tab/Select` 呼出构筑面板，全程 **100% 脱离鼠标** 可完整通关；
  2. `KeyCap.ts` 与战斗 HUD 技能槽监听 `InputDeviceMode`，自动切换显示「键鼠键帽 / Xbox / PlayStation / Steam Deck」对应按键图示；
  3. 任意 `<input>`（联机码/自定义种子）获焦时，若检测到 Steam Deck / 大屏幕模式，通过 Electron IPC 唤起 `steamworks.utils.showGamepadTextInput(...)`；
  4. 完善设置面板 PC 选项并持久化：渲染缩放（`0.65 / 0.85 / 1.0`）、帧率上限（`30 / 60 / 120 / 无上限`）、FOV 滑条、镜头灵敏度与 Y 轴反转、屏幕震动/顿帧开关、色盲模式实际联动 `BossBrain.setColorblindPreset()` 变更攻击预警色相，以及手柄+键鼠改键保存。
- **验证方式**：连接真实 Xbox/Deck 手柄（并补一条全手柄虚拟输入的 E2E 用例），全程不碰鼠标与键盘完成“开机选机 → 开局打通 Act 1 → 改设置 → 返回标题”。
- **避坑提示**：切回战斗瞬间的 `A/B` 按键抬起边缘要做防连按屏蔽（debounce ~150ms），避免“点击开始战斗同时第一帧误触发跳跃或翻滚”。

#### `M4-04` 核心单体文件拆分与版本号/协议卫生
- **目标与对应缺陷**：拆解 `src/main.ts`（3144 行）与 `src/battle.ts`（6020 行）巨型单体文件、统一版本号并修正商业发行协议边界（Audit §6, §8.7；补漏 Gap H）。
- **涉及文件与关键符号**：
  - [src/main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts) 拆出 `[新建]` `src/app/RenderPipeline.ts`、`[新建]` `src/app/CameraModeManager.ts`、`[新建]` `src/app/HudSync.ts`、`[新建]` `src/app/DesktopBridge.ts`
  - [src/battle.ts](file:///d:/trae-work/steel_arena/web/src/battle.ts) 拆出 `[新建]` `src/combat/BossStrikeResolver.ts`
  - [src/sim/Version.ts](file:///d:/trae-work/steel_arena/web/src/sim/Version.ts)（`APP_VERSION`、`BUILD_TAG`）、[package.json](file:///d:/trae-work/steel_arena/web/package.json)
- **具体实施动作**：
  1. 按职责稳定接口抽离上述 5 个子模块，保证 `src/main.ts` 回落至 ≤ 1200 行编排入口、`src/battle.ts` 职责清晰；
  2. 将 `Version.ts` 的 `APP_VERSION` 统一升级并与 `package.json` 完全一致（由单测断言两者相等，防止再度漂移）；
  3. 明确商业发行许可条款：修正 `package.json` 私有商业包定位，区分公开 MIT 工具部分与受版权保护的商业资产/完整发行包，更新 `THIRD_PARTY_LICENSES.md`。
- **验证方式**：`npm run typecheck && lint && test && build && audit:bundle` 全部零报错通过，增加一条 `Version.ts === package.json.version` 单元测试。
- **避坑提示**：分批小步提取并每次跑全量测试，切忌一次性大规模重命名函数签名导致联调中断。

---

### 阶段 M5｜真实生产包验证、CI 硬门禁、外部盲测与 Steam 上架（预计 2 周）

#### `M5-01` 升级 E2E 为“生产 `dist/` + 禁用 `kill()` 真实手打通关”并接入 CI
- **目标与对应缺陷**：消除“E2E 只跑 dev server、清场靠置 0 血捷径、CI 不跑关键门禁、台账虚假 DONE”（Audit §5, §6, §8.4, §8.7）。
- **涉及文件与关键符号**：
  - [scripts/e2e-roguelike.mjs](file:///d:/trae-work/steel_arena/web/scripts/e2e-roguelike.mjs)、[.github/workflows/ci.yml](file:///d:/trae-work/steel_arena/web/.github/workflows/ci.yml)、[scripts/check-bundle-wiring.mjs](file:///d:/trae-work/steel_arena/web/scripts/check-bundle-wiring.mjs)、[EXECUTION_PROGRESS.md](file:///d:/trae-work/steel_arena/web/EXECUTION_PROGRESS.md)
- **具体实施动作**：
  1. 改造 `scripts/e2e-roguelike.mjs` 默认启动 `vite preview` 加载真实 **`dist/` 生产构建产物**（移除对 `window.__vanta` DEV 捷径的依赖）；
  2. 新增硬核 E2E 闭环用例：**禁止注入 `kill()` / 强制扣血**，由脚本模拟真人走位、锁定、连斩、按信号格挡/弹反、规避攻击真实打死至少 1 场多波杂兵战与 1 场镇岳 Boss 战（并覆盖事件房、Boss Rush 入口、EN/JA 切换 0 中文正则检查、刷新断点续玩与手柄虚拟导航）；
  3. 更新 `.github/workflows/ci.yml`：将 `npm run i18n:check`、`npm run audit:bundle`、`npm run test:e2e:roguelike`（含最新截图 artifact 上传）全部列为 PR 必过门禁；
  4. 按 0.1 节最新完成定义诚实重写 `EXECUTION_PROGRESS.md`。
- **验证方式**：GitHub Actions / 本地 CI 流水线全绿通过，`dist/` 下无任何 `__vanta` 测试后门残留。
- **避坑提示**：软件渲染（CI headless SwiftShader）下帧率较低，模拟真人手打脚本应基于物理帧时间或步进节拍配合读招信号，避免固定 `setTimeout` 导致 CI 偶发超时。

#### `M5-02` Steam Next Fest 商业试玩版门禁与 5–10 人外部盲测
- **目标与对应缺陷**：消除零外部玩家接触史，建立 Steam 新品节愿望单转化闭环（Audit §5；补漏 Gap I）。
- **涉及文件与关键符号**：
  - [src/platform/DemoConfig.ts](file:///d:/trae-work/steel_arena/web/src/platform/DemoConfig.ts)、[scripts/build-demo.mjs](file:///d:/trae-work/steel_arena/web/scripts/build-demo.mjs)、[src/ui/pve/EndingScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/pve/EndingScreen.ts)
- **具体实施动作**：
  1. 完善 `build-demo` 产物体验：试玩版允许免费反复游玩第 1 幕完整分支+镇岳 Boss+高天劫难度+3 台首发机体；通关第 1 幕后在 `EndingScreen` 弹出正式版亮点预告与 **一键跳转 Steam 商店页加愿望单（Wishlist CTA）**；
  2. 招募 **5–10 名外部动作/肉鸽玩家** 进行无指导盲测（全程录屏 + 自愿开启匿名遥测），重点收集：前 10 分钟迷失点、弹反时机体感、第一/第三人称切换率、Boss 死亡节点分布与重开意愿；
  3. 根据盲测数据集中用 3–5 天闭环打磨 Top 5 痛点。
- **验证方式**：整理盲测报告（含真实通关率、平均单局时长、前 5 痛点修复对比清单），确认零闪退与零不可解卡关。
- **避坑提示**：盲测期间严禁开发者在旁边口头提示玩法，玩家看不懂的 UI/机制必须直接通过游戏内视觉引导重做。

#### `M5-03` Steam 商店页五件套、Steamworks 合规与 SteamPipe 灰度发包
- **目标与对应缺陷**：完成最终商用资产、合规与 SteamPipe 打包推送（Audit §6, §8.7）。
- **涉及文件与关键符号**：
  - [steam/app_build_100.vdf](file:///d:/trae-work/steel_arena/web/steam/app_build_100.vdf)、[steam/depot_build_win.vdf](file:///d:/trae-work/steel_arena/web/steam/depot_build_win.vdf)、[steam/depot_build_linux.vdf](file:///d:/trae-work/steel_arena/web/steam/depot_build_linux.vdf)
  - `THIRD_PARTY_LICENSES.md`、[docs/STEAM_GAP_AUDIT.md](file:///d:/trae-work/steel_arena/web/docs/STEAM_GAP_AUDIT.md)
- **具体实施动作**：
  1. 制作商业级 Steam 商店页五件套：主/小/竖/库胶囊图（高辨识度机甲主视觉 + Logo 排版，避免文字糊墙）、**60 秒高密度纯实机预告片（前 5 秒直接进战斗刀光弹反与破韧处决）**、6+ 张高画质 `1920×1080` 无穿帮实机截图、三语商店简介（明确标注买断制单人肉鸽，严禁包含未实装共斗承诺）；
  2. 提交 Steamworks Partner 后台商店与包体审核，先上线 Demo 参与 Steam Next Fest 积累愿望单，正式版通过 `.vdf` 脚本由 `steamcmd` 推送至 `beta` 灰度分支完成最终真机（Windows + 物理 Steam Deck）下载安装验证；
  3. 逐条勾选并完结 [docs/STEAM_GAP_AUDIT.md](file:///d:/trae-work/steel_arena/web/docs/STEAM_GAP_AUDIT.md) 所有条目。
- **验证方式**：从真实 Steam 客户端 `beta` 分支一键下载启动，完成 1 次安装-游玩-成就-云同步闭环。
- **避坑提示**：Steam 审核对未完整翻译语言的标记、试玩版独立 AppID 配置以及第三方版权字体/音效审查极其严格，提审前对照清单逐一复核。

---

## 3. 进度跟踪看板与风险止损红线

### 3.1 执行进度看板
- **阶段 M1｜止血与口径收束**（已完成 · 2026-12-18 核验通过：`i18n:check` 96 keys / `typecheck` / `lint` / `vitest` 64 files 427 tests / `audit:bundle` 62/62 / `test:e2e` 35/35 / `test:e2e:roguelike` 63/63 + 实机截图人工复查）：
  `[x] M1-01` `[x] M1-02` `[x] M1-03` `[x] M1-04` `[x] M1-05` `[x] M1-06` `[x] M1-07`
- **阶段 M2｜视听质感跃迁**（已完成 · 2026-12-18 核验通过：`i18n:check` 106 keys / `typecheck` / `lint` / `vitest` 65 files 431 tests / `asset-audit` 106 files 0 warnings / `audit:bundle` 62/62 (`530.5 kB` gzip) / `test:e2e` 35/35 / `test:e2e:roguelike` 65/65 + 实机截图目视核验过关）：
  `[x] M2-01` `[x] M2-02` `[x] M2-03` `[x] M2-04` `[x] M2-05`
- **阶段 M3｜肉鸽内容与手感**（已完成 · 2026-12-18 核验通过：`i18n:check` 118 keys / `typecheck` / `lint` / `vitest` 68 files 440 tests / `asset-audit` 106 files 0 warnings / `audit:bundle` 62/62 (`536.6 kB` gzip) / `sim:stress` maxTris 121962 Clean / `sim:balance` 504 combos 0 red-lines / `test:e2e` 35/35 0 leaks / `test:e2e:roguelike` 67/67 + 实机截图核验）：
  `[x] M3-01` `[x] M3-02` `[x] M3-03` `[x] M3-04` `[x] M3-05`
- **阶段 M4｜本地化与桌面发行**（`M4-01`/`M4-03`/`M4-04` 已完成 · `M4-02` 代码/桥接/构建脚本与 `desktop:verify` 已完成，待在装有真实 Steam 客户端的本机/测试机执行 Shift+Tab Overlay 与 Spacewar 480 实机手测；2026-12-19 核验：`i18n:check` 491 keys / `typecheck` / `lint` / `vitest` 71 files 449 tests / `desktop:verify` 23/23 / `audit:bundle` 63/63 (`main` 333.6 kB + `locales` 40.9 kB, total 574.6 kB gzip) / `sim:stress` maxTris 121962 Clean / `test:e2e` 35/35 (`diffs:0`) / `test:e2e:roguelike` 71/71 + `02b_title_en.png` / `03b_armory_en.png` 视觉复核零中文残留）：
  `[x] M4-01` `[ ] M4-02`（代码与 `desktop:verify` 就绪，待 Steam 真机验 Overlay/成就） `[x] M4-03` `[x] M4-04`
- **阶段 M5｜真机门禁与上架**：
  `[ ] M5-01` `[ ] M5-02` `[ ] M5-03`

### 3.2 四条不可逾越的止损红线
1. **禁止“单测/接口即 DONE”**：任何步未经 `dist/` 或桌面真机运行验证，不得勾选完成。
2. **禁止对外虚标未实现特性**：1.0 首发文案绝不允许提前写入“双人联机共斗”，先做单机后做更新。
3. **禁止无预算资产暴涨**：任何新增贴图/BGM/GLB 必须同步过 `asset-audit` 与场景三角面/显存监控，守住 Steam Deck 60 FPS 底线。
4. **凭实测证据销账**：仅当最新截图、E2E 日志或真机录屏确认修复后，才允许去 [docs/STEAM_GAP_AUDIT.md](file:///d:/trae-work/steel_arena/web/docs/STEAM_GAP_AUDIT.md) 勾选对应缺陷项并标注验证方法。
