# 《玄铁》Steam 上架差距审计（2026-12-18）

> 依据：`artifacts/e2e-roguelike/screens/` 15 张实机截图 + `src/` 源码与 `public/` 资源盘点。
> 分级：**P0** 玩家一眼判"半成品" · **P1** 影响留存与评价 · **P2** 发行工程与口径。
> 本文件是缺点台账，持续追加；修完一项请在此勾掉并注明验证方式。

---

## 一、地图与肉鸽结构（P0 / P1）

### 1.1 竞技场实测尺寸偏小且与机动性不匹配（P0）

| 场地 | 基础边界 | 乘 `ARENA_SCALE` 后有效半幅 | 实际战斗区域 |
| --- | --- | --- | --- |
| 武道场 dojo | 12.5 × 8 | 20.0 × 12.8 | **40.0 × 25.6** |
| 深海舱室 deepsea | 13 × 8 | 20.8 × 12.8 | **41.6 × 25.6** |
| 赛博中枢 cyber | 13 × 8 | 20.8 × 12.8 | **41.6 × 25.6** |
| 熔岩炼场 lava | r = 12（圆） | r = 20.04 | **Ø 40.1** |

（来源：`src/maps/shared/VerticalKit.ts` `ARENA_SCALE`、`src/maps/*/…Arena.ts` `bounds`）

- 机甲移速 6.0–9.3 u/s、半径 0.72–0.95；横穿长边只需 **4.3–6.9 秒**；
- 近战普攻射程 3.15–3.45，远程普攻射程 18–22（猎隼 22、雷炮 18），场地半对角线约 23.7 → **远程机体站中场即可覆盖几乎整个战场**，走位、掩体、风筝空间被压缩；
- 全游戏只有 **4 张固定场地**（每幕 1 张），没有随机布局、没有子区域/房间、没有 Boss 专用战场、没有战斗中途地形变化；单幕内所有杂兵战、精英战、Boss 战全部复用同一张图；
- 垂直结构来自 `VerticalKit.ts` 的 `layoutLava/layoutDeepsea/layoutCyber/layoutDojo` 固定摆位，不随种子/遭遇变化；
- 对比同类 3D 动作肉鸽（Hades / Roboquest / Gunfire Reborn）：常见单房面积为当前 2–3 倍，且每区有多套房间布局。当前场地可视为**"一屏擂台"**，而不是可周旋的肉鸽战场。

### 1.2 单局流程过短、分支图太浅（P0）

- `src/pve/RunMapGraph.ts`：每幕只有 **3 层分支**（每层 2–3 节点，玩家每层只走 1 个）+ Boss + 整备站；4 幕合计 **16 个节点/局**，其中含 4 个 Boss，实际战斗约 8–12 场；
- 对比：杀戮尖塔单幕 15 层 × 3 幕 ≈ 45 房；哈迪斯 4 区 × 5–7 房 ≈ 25+ 房。当前单局流程与遭遇密度约为主流的一半以下；
- 分支被写死保证 `lane0=combat`、`layer1 lane0=elite`，且只有 3 层，路线选择几乎没有策略纵深（`05_run_map.png` 一眼望穿）；
- 没有隐藏房/宝箱房/挑战房；24 件遗物每幕商店只上架 1 件，主要靠商店购买，构筑成长线窄。

### 1.3 遭遇设计单薄、敌人是"换皮"（P0 / P1）

- **杂兵战固定单波 3 只**：`CampaignController` 每场只调一次 `spawnAct1MinionWave(battle, pack)`，无第二波、无增援、无溃散；生成坐标写死 `x = 4 + i*2.2, z = (i-1)*2.5`（`src/pve/boss/Act1Encounter.ts`）；
- **词缀固定分配**：0 号`shield_link`、1 号`suppressing_focus`、2 号`blink_support + death_detonate`，每场一致（`CampaignController.ts`）；
- **杂兵行为复用英雄套件**：`drone→dash`、`turret→cannon`、其余（`trooper`/`shield_heavy`/`caster`）全部→`blade` → `caster` 不会施法、`shield_heavy` 没有盾牌行为（`Act1Encounter.spawnAct1MinionWave` 的 `const mech = k === 'drone' ? 'dash' : k === 'turret' ? 'cannon' : 'blade'`）；
- **残影精英 7 个是程序生成通用模板**：`makeCorruptedElite` → 单阶段 + 通用两招（近战可弹反 m1 + 不可格挡 m2）+ 英雄骨架叠紫色自发光 + 一个 Torus 光环；`CORRUPTED_BLADE_DEF` 同理。无专属模型、专属招式、阶段演出；
- **Boss 外观靠小道具拼装**：镇岳 = `ConeGeometry` 斗笠 + `PlaneGeometry` 披风 + `BoxGeometry` 太刀（`attachZhenyueBossProps`）；其余 Boss = Torus 光环 + 放大英雄骨架（`attachBossVisualVariant`）。缺阶段转场、出场、处决演出。

---

## 二、UI / UX 缺陷（P0，均有截图实证）

| # | 问题 | 证据 | 直接原因 |
| --- | --- | --- | --- |
| 1 | [已修复 M1-01] 新手引导卡片常驻在军械库 / 天劫仪 / 分支图 / 战斗界面背后 | `03_armory.png` `04_heat_pact.png` `05_run_map.png` 右侧仍露出"首次登临玄铁演武场?" | `MountRoot` 增加 `blocking` 模态管理与 `body.sa-modal-open` 隐藏 `#title-onboard`（已由 `e2e-roguelike` 与截图 `03`/`04`/`05` 核验） |
| 2 | [已修复 M1-02/M1-01] 标题页「赤刃」被裁切，竖排「天枢机库·壹号演武场」与大标题「玄铁」叠压，且引导层可见时挤压左侧列 | `01_title_consent.png` `02_title_bar.png` `03_armory.png` | `.title-brand` flex 列排版 + `.title-shell::before/after` 安全区隐藏 + 修复 `.screen > :not(.title-onboard)` 防止挤压（`e2e-roguelike` 63/63 + `02_title_bar.png` + `test:e2e` 7 分辨率核验） |
| 3 | [已修复 M1-04] 整备站裸露内部卡牌 ID：`a1_g_sky_fuel Mk.1`、`u_overheat_safe`、`u_guard_break_od` | `11_intermission.png` | `IntermissionScreen.ts` 改由 `findCatalogCard()` 渲染本地化卡名与升阶效果摘要（`e2e-roguelike` + `11_intermission.png` 核验） |
| 4 | [已修复 M1-04] 选卡显示原始 archetype 键 `[universal_aerial]` `[iai_parry]` 与 "Rule Card" 中英混排 | `09_card_reward.png`、`CardRewardScreen.ts` | `BuildCatalog.ts` 新增全量 `ARCHETYPE_LABELS` 与 18 钩子×28 原语 `describeRuleCard()`（427 单测 + `09_card_reward.png` 核验） |
| 5 | [已修复 M1-03] PvE 战斗右上常驻 1v1 占位对手「铁壁 122/122」；Boss 战同时出现 BossHud 和右上「铁壁 122/122」 | `06_campaign_battle.png` `08_boss_battle.png` `14_act4_boss_battle.png` | `HudData.campaignMode` 在战役模式隐藏 `#hud-p2`（`06_campaign_battle.png` / `08_boss_battle.png` / `14_act4_boss_battle.png` 核验） |
| 6 | [已修复 M1-03] 战役战斗仍显示冻结的「TIME 99」 | `06` `08` `14` 截图顶部 | `HudData.hideTimer` 在无计时战役战斗隐藏 `.timer-col`（`e2e-roguelike` + 截图核验） |
| 7 | [已修复 M1-03] Boss 出场大字与 Boss 血条横幅重叠 | `14_act4_boss_battle.png`「太虚·熔核巨像」压在 Boss 条下 | `BossHud` 重构为居中双轨视觉进度条 + `body.sa-boss-active #announcer` 下移至 40%（`hudBottom: 97, annTop: 234` 核验通过） |
| 8 | [已修复 M1-04] 按钮/标签语言混用：对话层 `Next / Skip`、军械库 `OWNED / EQUIPPED / Coins`、结局页 `BLADE / core_striker` | `07_boss_dialogue.png` `03_armory.png` `09_card_reward.png` `15_ending.png` | 全量接入 `t()` 与本地化机体/玄核名称，补齐 96 个三语键（`i18n:check` + `e2e-roguelike` + 截图核验；全量旧 HTML 国际化属 M4-01） |
| 9 | [已修复 M1-01] 选卡/整备站/结局页背景残留放射速度线与未退场的战斗场景 | `09_card_reward.png` `11_intermission.png` `15_ending.png` | `frame()` 阻塞弹窗状态与 `goTitle()` 强制调用 `impactDir.reset()` & `impactHud.setVisible(false)`（`09`/`11`/`15` 截图核验） |
| 10 | 整备站/天劫仪/军械库全是纯文字按钮网格，无图标、无卡面、无悬浮说明 | `03` `04` `11` 截图 | v3 动态 UI 只有骨架样式 |

---

## 三、本地化（P0）

- i18n 词条仅 **80 条**（`scripts/check-i18n.mjs` 输出），`src/i18n/locales/{zh,en,ja}.json` 只覆盖 v3 新增动态界面；
- `index.html` 中 `data-i18n` 属性 **0 个**、含中文行 **364 行**；`src/**/*.ts` 含中文行 **2095 行**；`main.ts` 含中文行 202 行（如 `ui.announcer('首领波次' / '第 N 波')`）；
- 结果：切到 EN/JA 后，标题页、设置、操作说明、训练场、战斗播报、Boss 名/招名仍为中文——`EXECUTION_PROGRESS.md` 里 "S42 三语全量本地化 DONE" 的口径与事实不符，需改为「v3 动态界面三语完成，全量未开始」。

---

## 四、视听表现（P0）

- **音频**：`public/art/audio/sfx/` 只有 7 个 WAV（3–8KB，合计约 36KB），**0 个 BGM 文件**（`public/` 下无 ogg/mp3）；`src/audio.ts` 的 BGM 用 `createOscillator()` 现场合成；无语音。
- **美术**：`public/` 共 22 张 PNG（7 头像、4 地图缩略、4 环境贴图、3 贴花、4 特效）+ 7 台 GLB；无 PBR 贴图/法线/粗糙度/磨损图；环境以未贴图几何体为主；机甲为纯色低模 + 发光描边。
- **一致性**：标题页是手绘立绘 CG 风格，战斗内是低模方块，两种画风断层明显。

---

## 五、手感与验证缺口（P0 / P1）

- E2E 60 项中，真实输入只覆盖「WASD 位移 4.43 单位 + T 锁定 + 鼠标左键命中一次」；**清场全部是置 0 血 + `kill()` 的测试捷径**，没有任何一场真实打死的战斗；
- `S22` 5 人盲测 `BLOCKED`、`S47` Steam Deck 真机 `BLOCKED`；无真人手感/卡点/重开率数据；
- 无手柄/Steam Deck 布局的 E2E；无真结局 / Boss Rush 9 连战 / 事件节点的 E2E；
- E2E 跑在 Vite dev server 上，**生产 `dist/` 没有被真实浏览器验证**（`audit:bundle` 只是静态字符串检查）。

---

## 六、发行与工程（P1 / P2）

- **Electron 封装只有脚本骨架**：`package.json` 无 `electron` / `steamworks.js` 依赖、无 electron 启动/打包/签名脚本，桌面版目前无法启动；
- **Steamworks** 成就/云存档/榜单/好友邀请只有客户端封装与单测，未实机联调；
- **双人共斗**：`docs/V3_ITERATION_PLAN.md` P1-4 网络同步模型未开始，但 `STEAM_COMMERCIALIZATION_MASTER_PLAN.md` 与商店文案已把「2 人全流程联机共斗 Boss」写成卖点 → 宣传与实现不符风险；
- **CI 门禁不完整**：`.github/workflows/ci.yml` 只跑 `test` + `test:e2e`，**不跑** `test:e2e:roguelike` / `audit:bundle` / `i18n:check`；
- **版本口径不一致**：`package.json` 为 `3.0.0-alpha.1`，`src/sim/Version.ts` 的 `APP_VERSION` 仍是 `2.3.0`（`BUILD_TAG`/回放元数据仍写 2.3.0）；
- **单体文件**：`src/main.ts` 2998 行、`src/battle.ts` 5764 行，继续加功能维护成本高；
- **台账口径**：`EXECUTION_PROGRESS.md` 多处 `DONE` / `DONE_WITH_MARK` 实为"接口/单测完成，实机未验"（S35 音频、S41 Electron、S42 三语、S43 Steamworks），应统一改成「已接线 / 待实机」。

---

## 七、建议修复顺序

**阶段 A｜止血：先让截图能看（P0）**
1. 修 UI 叠层与文案：引导卡穿透、标题裁切、整备站/选卡裸 ID、占位「铁壁」与冻结 TIME 99、Boss 横幅重叠、中英混排、结算背景残留特效；
2. 换真实音频素材：至少 12 首 BGM + 20–30 个采样级 SFX（打击/弹反/受击/技能/UI/环境）；
3. 放大并多样化战场：每幕 ≥ 2–3 套布局（或种子随机化掩体/平台位），并把面积至少提到当前 1.5–2 倍；Boss 战使用专属场地。

**阶段 B｜内容密度：从"能通"到"值得重开"（P0/P1）**
4. 遭遇多波次 + 随机刷点 + 精英混编；杂兵拆出独立行为套件（caster 真远程、shield_heavy 真举盾）；
5. 残影精英做专属招式/阶段；Boss 补阶段转场与出场演出；
6. 单幕分支扩到 5–6 层、单局 25–35 场遭遇；补隐藏房/宝箱房/事件权重；遗物进战斗奖励池；
7. 卡面 UI 化：卡图、关键词高亮、稀有度、数值变化与构筑联动提示。

**阶段 C｜验证与发行（P1/P2）**
8. 5 人盲测 + 真手打通关录像（至少 1 个完整 Act 1、1 个 Boss Rush、1 个真结局路径进 E2E）；
9. Electron 依赖与打包链路补齐 + Steamworks 实机联调 + Steam Deck 真机；
10. CI 加 `e2e:roguelike` / `audit:bundle` / `i18n:check`；统一版本号；修正文档口径；补齐双人共斗同步后再对外宣传。

---

## 八、第二轮全量深挖（2026-12-18晚）：为什么整体像"劣质小游戏"

> 说明：E2E 截图为 `E2E_QUALITY=low`（跳过 post/composer），但下列资产问题与画质无关——零贴图、零动画、零音频素材、UI 无内容，开 high 画质一样存在。

### 8.1 资产层：几乎没有"成品资产"

- **~~机甲 GLB 零贴图、零 UV、零动画~~ [M2-01 已补齐 UV + 烘焙顶点色 AO + 共享 Trim Sheet]**：Blender 5.3 重导出全 7 台 `mech_*.glb` 100% 携带 `TEXCOORD_0` 与 `BVHTree` `COLOR_0`（[glb-mech.test.ts](file:///d:/trae-work/steel_arena/web/tests/glb-mech.test.ts) 验证均值 0.65–1.0、最小值 >= 0.45），运行时接入 `1024×1024` 硬表面 `mech_trim_normal_01.png` / `mech_trim_orm_01.png`（`asset-audit` 41 项全过，`02_title_bar.png` 核验过关；其余场景贴图补强归入 M3）。
- **~~"涂装"是粗暴全刷色~~ [已修复 M1-06]**：`applyMechSkinPreset` 已改为按 `matSlot` 仅刷新装甲主/副/角部贴图并保留 `std.color = 0xffffff`、`armor_dark`、`mechanical_joint`、`edge_wear`、`weapon_metal` 与描边材质，同步调亮过暗涂装（已由 `tests/skydome-skins.test.ts` 与实机战斗截图核验）。
- **~~动画覆盖极低~~ [M2-02 已扩充至 7 机 × 10 态完整 PoseTrack]**：`PoseTrack.ts` 已为全部 7 台机体补齐 `attack / skill_q / skill_e / skill_r / parry / staggered / hurt / jump / landing / dash` 关键帧轨道并在 `models.ts` 接入 `applyPoseSample()`（`glb-mech.test.ts` 全量无 NaN 验证通过）。
- **~~Boss / 精英是几何体拼装~~ [M2-02 已升级多部件硬表面挂件 + 差异化腐化表冠]**：`Act1Encounter.ts` 与 `CampaignEncounters.ts` 已将镇岳斗笠/五片披风/太刀、渊瞳水压舱、灵枢棱镜翼、太虚炉心炮、原初玄铁三环浑仪及 7 机残影精英改造成带 `armorMaps`/`metalMaps` + Trim Sheet + `createOutlineMesh` 描边的多部件装备（由 `campaign-bosses.test.ts`、`08`/`14` 截图与 `m4-perf-stress` 118.5k tris 核验）。
- **~~杂兵与英雄两个精度层级~~ [M2-02 已对齐同源 PBR + 轮廓描边]**：`Minions.ts` 全 5 类杂兵（`drone`/`turret`/`trooper`/`shield_heavy`/`caster`）已接入 `armorMaps`/`metalMaps`/Trim Sheet + `applyFresnel` + 猩红 `createOutlineMesh(..., 1)`（严格控制在 1,000–6,000 tris，已由 `minion-affixes.test.ts` 与 `06b_campaign_attack.png` 核验）。
- **场景资产极薄**：4 张地图的静态贴图只有 4 张环境纹理 + 3 张贴花 + 4 张特效图，其余靠 canvas 生成纯色和盒体；柱、箱子、火盆、平台全是无贴图几何体。
- **~~无立绘、无 CG、无插图~~ [M2-03 已补齐 5 位 Boss 对话立绘 + 普通/真结局插画 + 22 流派/24 遗物/天劫 SVG 徽章]**：已在 `public/art/ui/bosses/` 与 `public/art/ui/endings/` 生成并打包 `ui_boss_{zhenyue,yuantong,lingshu,taixu,primordial}_01.webp`（640×640，47–84 KB）及 `ui_ending_{normal,true}_01.webp`（960×540，76–103 KB）；接入 `BossDialogueOverlay.ts`、`EndingScreen.ts`、`CardRewardScreen.ts`、`IntermissionScreen.ts`、`HeatPactModal.ts`（`asset-audit` 106 项 0 警告、`07/13/15` 实机截图核验通过）。
- **字体体系依赖本机 [M1-07 已打包 SIL OFL 中文字体子集]**：已将 SIL OFL 1.1 免费商用 `NotoSansSC-Medium.woff2`（1074KB）与 `NotoSerifSC-Bold.woff2`（1441KB）及 `fusion-pixel-12px-monospaced-zh_hans.woff2` 子集打包进 `public/art/fonts/` 并接入 `tokens.css`（附 `THIRD_PARTY_LICENSES.md`），消除跨平台中文缺字/换脸（已通过 `asset-audit` 与 Chrome E2E 核验）。
- **三套视觉语言并存 [M2-03 已收口至玄铁黑金切角风]**：科幻 HMI 启动屏 → 书法竖排 + 3D 立绘的国风标题页 → 通用深蓝圆角矩形 + 细青边的 v3 弹层已统一至 `roguelike-ui.css` 黑金切角框 + `UiBadges.ts` 徽章体系（`04/09/11/15` 截图核验通过）。
- **标题页排版事故 [排版部分已修复 M1-01/M1-02]**：竖排装饰字与大字叠压、「赤刃 BLADE」裁切与引导卡遮挡已修复（`02_title_bar.png` 核验通过）；新旧两套导航收敛与赛季入口隐藏已清理「第一赛季/任务赛季/Lv.1」，剩余演武次级折叠将于 M4 进一步精简。

### 8.2 ~~音频：整套是"占位音效"~~ [M2-04 & M2-05 已升级全采样 SFX + 自适应双轨 Vertical Remixing BGM]

- **~~0 个 BGM 文件、`setBgmTrack` 只记录字符串~~ [M2-05 已补齐 14 条无缝循环 BGM + 4 条环境音床 + 6 条战吼 Stinger]**：由 `scripts/generate-audio-assets.py` 生成 14 条 `public/art/audio/bgm/*.wav`（机库/四幕双层 Base+Combat/Boss/原初玄铁/结局）、4 条 `public/art/audio/ambience/amb_*.wav`、6 条 `public/art/audio/voice/*.wav`；`AudioEngine` 实现同起跳双轨同步垂直混音 `setBgmIntensity('calm' | 'combat' | 'boss_p2')`、`linearRampToValueAtTime` 平滑淡入淡出、真采样 `playVoiceCue` 与真采样 `startAmbient`，并在 `CampaignController.ts`/`main.ts` 接入（由 `tests/audio-pipeline.test.ts` 与 `asset-audit` 106 项 0 警告核验）。
- **~~41 种 SFX 中仅 7 种 WAV + 大量振荡器蜂鸣~~ [M2-04 已全量替换为 41 条 44.1kHz 采样]**：全部 41 个 `SfxName` 均生成 44.1kHz 金属共振/瞬态冲击/光束采样（`public/art/audio/sfx/*.wav`），首手势交互触发 `preloadAllSamples` 自动预加载，播放叠加 ±6% 音高与 peaking 滤波微扰（`tests/audio-pipeline.test.ts` 与实机零 404/控制台零报错核验）。

### 8.3 卡牌与构筑：玩家"看不见效果"

- `RuleCardDef` 只有 id/name/mech/archetype/triggers，**没有任何描述字段**；`CardRewardScreen` 只渲染 `名字 [archetype] · tierNotes[0]`；`makeCard` 默认所有卡共用 `['Mk.I 基础触发', 'Mk.II 强化倍率 +35%', 'Mk.III 终极阈值 +75%']` → 玩家在游戏内看不到任何一张卡的触发条件、数值与效果。
- **选卡界面 [M2-03 已升级结构化卡框 + 流派 SVG 徽章 + `Mk.I → Mk.II` 绿色增量]**：已接入 `UiBadges.ts` 流派徽章、稀有度金边卡框与 `describeRuleCard` 实时数值增量；剩余重掷/流派筛选将在 M3/M4 视需求追加。
- 170 张卡由 `7×18 + 44` 规则化拼装（21 个 archetype + 18 个钩子 + 28 个 EffectPrimitives），~~流派键名（`[universal_aerial]`、`[iai_parry]`）直接裸露在 UI~~ [已修复 M1-04：三语 `ARCHETYPE_LABELS`]。
- **~~遗物 24 件、事件 16 个：整备站永远只上架 1 件遗物、事件无后果反馈~~ [M3-02 已扩至 5 层分支图 + 4 新房型 + 商店 2–3 件遗物 + 事件代价/收益标签]**：`RunMapGraph.ts` 已扩为每幕 5 分支层 + Boss + 整备站（4 幕共 28 步，通过 1,000 种子 100% 连通性与路线多样性测试）；新增 `treasure`（秘藏遗物）、`forge`（免费升阶）、`challenge`（4 怪限时试炼掉遗物）、`hidden_elite`（双护卫异化残影掉遗物），精英击杀同步掉落遗物，`IntermissionScreen` 同时上架 2–3 件未拥有遗物，`EventChoiceScreen` 清晰展示碎片/装甲/卡/遗物/诅咒后果标签（由 `run-map-graph.test.ts` 与 `e2e-roguelike.mjs` `05/11` 截图核验）。
- ~~天劫仪 12 条修饰器全是纯百分比增减文本行（+1/+2 点），无图标、无分类~~ [M2-03 已接入按类别着色的 SVG 天劫印记与 `+N` 徽标]。
- ~~军械库皮肤网格不做 owned 校验；revive_charge 在单人无效~~ [已修复 M1-04：`isSkinUnlocked` 鉴权、全 7 机涂装上架、`posture_focus` 替换]。
- 军械库档案只有一行拼接字符串：`codeName · origin — combatPhilosophy (loreNote) | Milestones: 7 · Honors: 0/3`，中英混杂（留待 M4-01 三语化）。
- **~~无局内卡组/遗物查看界面；无局内存档~~ [M2-03 已上线 `BuildInspectModal.ts`；M3-05 已上线 `RunSnapshot` 自动存档与断点续玩]**：`xuantie_active_run_v1`（Schema v1 + FNV-1a 校验和）在每步地图/选卡/战斗/整备自动落盘，标题栏支持「继续征程」无损恢复构筑与进度，结局或战败自动清理，损坏自动降级（由 `tests/run-snapshot.test.ts` 与 `e2e-roguelike.mjs` 核验）。

### 8.4 战斗与 AI

- **~~杂兵固定单波 3 只、固定刷点、固定词缀；`caster` / `shield_heavy` 复用 `blade` 套件~~ [M3-03 已落地多波增援 + 角色化骨骼/行为 + 公平攻击令牌 + 屏幕边缘威胁弧]**：`CampaignController.ts` 在普通战/试炼房第 1 波剩 ≤1 敌时触发第 2 波多词缀增援；`battle.ts` 接入 `AttackTokenPool(maxTokens=2)`、`caster`（炮手风筝 <7.5m）、`shield_heavy`（正前 70% 盾挡减伤，绕背/超载可破）、外围环形走位与 `ImpactHud` 4 槽位非视线内威胁弧（`tests/attack-token-pool.test.ts` 与 `e2e-roguelike` 67/67 核验）。
- **~~残影精英由 `makeCorruptedElite` 批量生成：单阶段 + 通用两招（可弹反近战 m1 + 不可格挡 m2），无专属动作~~ [M3-04 已升级全 7 位残影精英独立 3 招表]**：`BossDefs.ts` 中 7 位腐化残影已全部替换为包含专属可弹反/不可格挡/区域招式的 3 招构型，远程系精英（雷炮/猎隼）具备 15–16.5m 远距磁轨狙击（`tests/campaign-bosses.test.ts` 核验）。
- **~~Boss 选招 `pickNextMove()` 为当前阶段招式池均匀随机，不看距离/玩家状态、全程自瞄锁死、转阶段静默~~ [M3-04 已实装 Utility Scoring + Aim Lock Cutoff 追踪截断 + 转阶段非交互运镜切入]**：`BossBrain.ts` 结合玩家距离、空中、防御状态与软冷却计算 `scoreMoveUtility`，读招后段进入 `aimLockCutoffSec` 冻结 `lockedYaw` 奖励绕背闪避（`battle.ts` `applyBossStrike`）；二/三阶段切换触发 1.05s 非交互 CG 运镜与 `ImpactHud.cutIn` 宣言（保留战斗 `KeyV` 严格两档视角）（`tests/boss-brain.test.ts` 与 `tests/attack-token-pool.test.ts` 核验）。
- 战役模式不使用计时，但 HUD 仍显示冻结的 `TIME 99`；右上常驻 1v1 占位对手「铁壁 122/122」，Boss 战时与 BossHud 双血条冲突。
- **~~每场战斗均为同一张固定场地，无 Boss 专用场、无随机布局、占地偏小~~ [M3-01 已完成 1.55× 横向扩容 + 3 套模块化布局 + 4 幕 Boss 专属场]** + **~~战间与换图内存释放不完整~~ [M3-01 已修复]**：`VerticalKit.ts` 在保留平台高度与跳跃物理前提下将战役战场横向拓宽 `1.55×`（约 `62×40m` / `Ø62m`），新增按种子轮换的 `atrium` / `highways` / `pillars` 模块化布局与 4 幕 Boss 专属场体（火盆/深海压力塔/霓虹门柱/熔岩砧台）；`Act1Encounter.ts` 与 `destroyBattle()` 同步补齐替身杂兵旧网格与 `SkyDome` 即时释放（由 `tests/arena-variants.test.ts`、`sim:stress` `maxTris=121962 Clean`、`e2e-smoke` leak probe `{g:0,p:0}` 与 `06/08/14` 截图核验）。
- E2E 真实输入仅覆盖"走 4.43 单位 + 锁定 + 左键命中一次"；清场全为置 0 血捷径；人手手感/连段/弹反节奏无验证（留待 M5-01）。

### 8.5 模式堆叠与旧系统残留

- 同时挂着：标准对战（BO3）、联机对战（WebRTC 邀请码）、训练实验室、规则工坊（UGC）、四幕战役、Boss Rush、每日种子、军械库、档案、荣誉、赛季等级、每日/每周任务、排行榜——每一项都是最小实现。
- 旧 `index.html` 1367 行 + 内联 CSS 的 1v1 时代 UI 仍在生产环境，与 v3 动态 UI 两套导航、两套样式、两套 HUD 并行。
- 段位/赛季/任务（"角斗士 初入角斗场 Lv.1 · 赛季 Lv.1"）与买断制肉鸽定位混杂，界面语义冲突。

### 8.6 本地化

- **~~i18n 仅 80 条词条；`index.html` 0 个 `data-i18n`、364 行中文；`src/**/*.ts` 2095 行含中文；卡名/遗物名/事件/Boss 名/招名/技能名/播报全是中文硬编码；按钮 `OWNED / EQUIPPED / Coins / Next / Skip / Rule Card` 英文硬编码 → EN/JA 形同虚设且同屏混语~~ [2026-12-19 M4-01 已修复]**：已补齐 `zh/en/ja.json`（491 键）、`domI18n.ts` 静态 DOM/SVG 水合、`contentLocales.ts` 全量内容本地化（7 机/4 地图/12 首领/8 玄核/170 卡/24 遗物/16 事件/5 对话/3 天赋/14 军械/8 涂装/7 档案），并升级 `scripts/check-i18n.mjs` 硬拦截 `en.json`/`.en`/剥离后 `index.html`/UI 文件裸露中文；`vite.config.ts` 已拆分独立 `locales` chunk（`main` 333.6 kB + `locales` 40.9 kB，总 gzip 574.6 kB），`e2e-roguelike` 71/71（含 EN 标题/档案/军械库/天劫仪/路线图 0 中文校验与 `02b_title_en.png`、`03b_armory_en.png` 视觉复核通过）。
- **~~HUD 布局基线只在 Windows（Bahnschrift 存在）下校准，其他平台字体回退即破版~~ [2026-12-19 已修复]**：`tokens.css` 已将打包内置字体 `NotoSansSCBundled` 与 `FusionPixel` 设为 `--font-tech` / `--font-pixel` 首选，消除 Linux/Windows 字体度量偏差；`e2e-smoke.mjs` 已将动态 `hud-timer-label` 移出结构基线并重算 `layout-baseline.json`（Ubuntu CI 与本地 35/35 `diffs: 0`）。

### 8.7 工程与发布口径

- **~~Electron 无依赖、无脚本，桌面版不可运行；Steamworks 只接口未实机~~ [M4-02 代码/脚本/桥接已就绪，待 Steam 客户端真机手测]**：已完成 `electron/main.cjs` `in-process-gpu` + `electronEnableSteamOverlay()` 顶层注入、1s `runCallbacks()` 泵、移除 `webContents.setFrameRate()` 改用渲染端 `RenderPipeline` 限帧、`atomicWriteFile` `.tmp` 原子写盘、Scoped Steam Cloud 排除 `xuantie_active_run_v1`、`electron-builder.yml` 与 `desktop:verify` 23/23 通过；P1-4 双人共斗同步保持在 1.0 首发文案外。
- CI 已接入 `i18n:check`、`desktop:verify`、`audit:bundle` 硬门禁；`e2e:roguelike` 与 `dist/` 无 `kill()` 捷径升级留待 M5-01。
- **~~`APP_VERSION` 仍为 2.3.0 而 `package.json` 是 3.0.0-alpha.1；MIT/商业发行混用~~ [M4-04 已修复]**：`Version.ts` 已同步为 `3.0.0-alpha.1` 并加单测门禁（`tests/version-sync.test.ts`）；`package.json` 设为 `"UNLICENSED"` 并更新 `THIRD_PARTY_LICENSES.md`；商店页物料与可分发 demo 构建留待 M5。
- 台账虚高：S36「全涂装」、S42「三语全量本地化」、S43「Steamworks 全量接入」等已在本执行方案中严格按真实可玩闭环重新核销。
- **~~资源泄漏：`spawnAct1MinionWave` 替换 rig 网格不释放旧几何体；`skyDome` 延迟到下一次 `setupBattleEnv()` 才释放~~ [M3-01 已修复]**。
- **~~单体文件：`src/main.ts` 2998 行、`src/battle.ts` 5764 行~~ [M4-04 已核心解耦]**：已抽离 `src/combat/BossStrikeResolver.ts`、`src/app/DesktopBridge.ts`、`src/app/RenderPipeline.ts`、`src/app/CameraModeManager.ts` 与 `src/ui/core/GamepadNav.ts`（`M4-03` 全手柄焦点导航、Steam Deck 键帽切换、FOV/缩放/帧率/Y轴反转及实时色盲预设同步均由 `tests/gamepad-nav.test.ts` 等 71 文件 447 项单测验证通过）。

### 8.8 对战视角（2026-12-18 追加）

**需求口径：对战只要求「第一人称」与「第三人称」两种视角。**

现状与偏差：

- 当前战斗实际有 **3 种视角**，按 `KeyV` 循环：`ThirdPersonActionController`（越肩动作视角，**从机甲右后上方观察**）→ `FirstPersonController`（第一人称）→ 战术俯视 Arena（无控制器，纯俯视相机）；`?fp=1`、`?arena=1` 可指定初始视角。
- 越肩相机参数（`src/camera/ThirdPersonActionController.ts`）：`TPS_FOV=64`、`TPS_PIVOT_HEIGHT=1.65`、`TPS_RIGHT_OFFSET=0.95`、`TPS_ARM_LENGTH=4.8`（最短 1.2）、pitch 限制 -0.85..0.95、带 Collider3D 弹簧臂防穿墙；相机始终挂在机甲右后方，机体常驻画面中下部/偏左，遮挡准星与前方弹道，且复用第一人称的软锁敌。
- `docs/V3_ITERATION_PLAN.md` P0-2 把该越肩视角定为**主力默认视角**（"除非显式 `?fp=1` 或 `?arena=1`，`KeyV` 仍可 3 档切换"），验收表 P0-2 也按"TPS 默认视角 ✅ 完成"计入——**与"只要求第一人称和第三人称"的需求不符**。
- 视角切换提示文案也在强化越肩视角：`ui.toast('越肩动作视角（TPS）：V 切换第一人称 / 俯视')`。
- 附加问题：越肩视角下机甲自身是零贴图素模，镜头拉近到 4.8 米后贴图缺失/动画缺失（见 8.1）被直接放大，进一步放大"劣质小游戏感"。

要求：**对战视角只保留「第一人称」与「第三人称」两种**；从机甲后方观察的越肩镜头**可以保留，但不得用于对战**，只能作为**播放 CG/剧情演出时的运镜**使用，不作为战斗默认视角/卖点视角。

---

## 九、视角项追加记录

- [x] P0-2 视角口径修正（2026-12-18 M1-05 已修复并核验）：对战仅保留「第三人称（默认 `BattleCameraRig`，已加强 1vN 虚拟聚焦钳制）」与「第一人称（`FirstPersonController`）」两种视角；越肩后方观察视角（`ThirdPersonActionController`）已关闭默认启用并移出 `KeyV` 战斗切换循环，仅保留供 CG/剧情演出复用。已由 `tests/i18n.test.ts` 与 `e2e-roguelike.mjs` 连按两次 `KeyV` 实机验证通过。
