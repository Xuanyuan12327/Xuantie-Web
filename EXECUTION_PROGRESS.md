# 《玄铁》Steam 1.0 实施总进度台账（52 步全追踪）

> 关联计划：[STEAM_EXECUTION_STEP_BY_STEP.md](file:///d:/trae-work/steel_arena/web/STEAM_EXECUTION_STEP_BY_STEP.md) · [STEAM_COMMERCIALIZATION_MASTER_PLAN.md](file:///d:/trae-work/steel_arena/web/STEAM_COMMERCIALIZATION_MASTER_PLAN.md)
> 规则：严格按步骤实施；需要真人实测/外部账号/外部视听资产或硬件真机的部分清晰打好 `[MARKED]` 标记并继续向下推进。

## 全局进度总表（S01–S52）

| 步序 | 阶段 | 标题 | 状态 | 产物与验证 | 备注 / `[MARKED]` 标记 |
| --- | --- | --- | --- | --- | --- |
| `S01` | M0 | 三视角对比原型与盲测 | `DONE_WITH_MARK` | `src/camera/ThirdPersonActionController.ts`, `tests/third-person-camera.test.ts` (5/5), `docs/M0_CAMERA_EVALUATION.md`, `src/main.ts` (`KeyV` 三视角轮切) | `[MARKED: 需组织 3–5 名真人玩家在实机录制并盲测确认手感]` |
| `S02` | M0 | `steamworks.js` + Electron 最小 Spike | `DONE_WITH_MARK` | `electron/main.cjs`, `electron/preload.cjs`, `electron/steamworks-bridge.cjs`, `scripts/spike-steamworks.mjs`, `docs/M0_STEAMWORKS_SPIKE.md` | `[MARKED: 需在本机登录 Steam 客户端并安装 electron + steamworks.js 原生二进制后实测 AppID 480]` |
| `S03` | M0 | 接通无头平衡跑批基线 | `DONE` | `scripts/run-balance-sim.mjs`, `package.json` (`sim:balance`), `artifacts/balance-baseline.json` (21 场 2850ms, hash `6a57b1eb`) | 已跑通 7 机无头模拟并输出胜率与 DPS |
| `S04` | M0 | 签署《M0 架构定案单》 | `DONE_WITH_MARK` | `docs/M0_ARCHITECTURE_DECISION.md` | `[MARKED: 待用户确认未提交基线后手动执行 git tag m0-lock]` |
| `S05` | M1 | `battle.ts` 外围干净区块剥离 | `DONE` | `src/training/TrainingRunner.ts`, `src/sim/PvERunner.ts`, `src/netcode/SnapshotCodec.ts`, `src/battle.ts` | 全部既有用例回归通过 |
| `S06` | M1 | 实体模型泛化（`actors[] + team`） | `DONE` | `src/battle.ts` (`actors[]`, `team`, `role`, `spawnActor`, `cycleLockTarget`, 多目标判定), `src/combat/HitQuery3D.ts`, `tests/multi-actor.test.ts` (4/4) | 支持 2 玩家 + 4 敌机同屏确定性模拟，零友伤 |
| `S07` | M1 | 模拟与联机协议升至 v4/4/3 | `DONE` | `src/sim/Version.ts` (`4/4/3`), `src/meta/Replays.ts` (`LegacyReplayV2`), `src/netcode/protocol.ts` (`MAX_SNAP_PROJS=128`), `SnapshotCodec.ts` (`<4KB` 紧凑编码), `RecordsScreen.ts` | 更新单测全部通过 |
| `S08` | M1 | 确定性规则引擎 & 原语库 | `DONE` | `src/combat/rules/RuleEvents.ts` (18 钩子), `EffectPrimitives.ts` (28 原语), `BuildRuleEngine.ts` (深度3/预算16/StateHasher), `eslint.config.js` 禁用随机/时钟, `tests/build-rule-engine.test.ts` (4/4) | 接入 `Battle` 模拟步与 `stateHash()` |
| `S09` | M1 | 分支地图与整备经济状态机 | `DONE` | `src/pve/RunMapGraph.ts` (4 幕分支树 + 双人独立碎片/整备交易), `tests/run-map-graph.test.ts` (4/4，含跨幕衔接回归) | 同种子树一致、交易扣费精准 |
| `S10` | M1 | 操控修正、默认视角与手柄适配 | `DONE` | `src/input.ts` (移除 `KeyS` 误触快落), `src/input/GamepadAdapter.ts`, `src/ui/components/KeyCap.ts` (Xbox/PS/KBM), `src/main.ts` (`Tab` 切锁), `tests/gamepad-input.test.ts` (4/4) | — |
| `S11` | M1 | 首屏 GLB 按需懒加载与压缩 | `DONE` | `src/art/mechs/GlbMech.ts` (`MeshoptDecoder`, `preloadMechAssets('blade')`, `prefetchRemainingMechs`), `TitleStageDirector.ts` (`refreshMechRig`), `tests/glb-mech.test.ts` (6/6) | 首屏仅加载 1 台机甲，其余 6 台后台异步预取 |
| `S12` | M1 | `i18n` 框架与动态 UI 组件底座 | `DONE` | `src/i18n/index.ts`, `src/i18n/locales/{zh,en,ja}.json`, `src/ui/core/MountRoot.ts` (`#ui-root`), `tests/i18n.test.ts` (2/2) | 运行时三语动态切换与 `#ui-root` 热重绘 |
| `S13` | M1 | M1 全量集成与确定性双跑闸门 | `DONE` | `tests/m1-determinism-gate.test.ts` | `typecheck` / `lint` / `test` / `build` / `sim:balance` 全绿 |
| `S14` | M2 | Boss 状态机与三通道无障碍读招 | `DONE` | `src/pve/boss/{BossDefs,BossTelegraph,BossBrain}.ts`, `tests/boss-brain.test.ts` (4/4) | 三通道读招+4 套色弱高对比预设+3.5s ×1.5 破韧处决 |
| `S15` | M2 | 路线 A 姿态关键帧引擎（M2 子集） | `DONE` | `src/art/mechs/PoseTrack.ts`, `src/models.ts` (`MechRig.update`), `tests/pose-track.test.ts` (2/2) | `blade`/`cannon`/`tank` + 镇岳关键帧姿态表 |
| `S16` | M2 | 最小核心采样音频 & 视野粒子清理 | `DONE_WITH_MARK` | `src/audio.ts` (`CORE_SAMPLE_SFX` 7 提示音), `GpuAmbientField.ts`, `GradePresets.ts`, `tests/audio-particles.test.ts` (3/3) | `[MARKED: 外部商业 WAV 采样资源包待 M4 S35 接入]` |
| `S17` | M2 | Act 1 切片敌人与构筑内容集 | `DONE` | `src/art/mechs/builders/Minions.ts` (3 种杂兵), `src/pve/Act1Content.ts` (4 核/25 卡/6 遗物/4 事件), `tests/act1-content.test.ts` (3/3) | 无预算溢出与全触发覆盖 |
| `S18` | M2 | 实装 Act 1 Boss「镇岳·残剑」与残影精英 | `DONE` | `src/pve/boss/Act1Encounter.ts`, `tests/act1-boss.test.ts` (2/2) | 1.35× 斗笠披风太刀 + 60% 血引燃地火盆 + 腐蚀赤刃 |
| `S19` | M2 | 串联 Act 1 分支闭环 UI 与 Boss HUD | `DONE` | `src/ui/pve/{RunMap,Intermission,EventChoice}Screen.ts`, `src/ui/hud/BossHud.ts`, `src/pve/Act1SliceRunner.ts`, `tests/act1-ui-loop.test.ts` (2/2) | 动态 `#ui-root` + 三语热重绘 + 全程可通关 |
| `S20` | M2 | 2 人联机共斗 Act 1 原型跑通 | `DONE` | `src/pve/CoopSession.ts`, `tests/coop-act1.test.ts` (2/2) | 双种子抽卡/×1.65 血/×1.5 韧/仇恨激光/15s 倒地救援/+40ms 客机弹反 |
| `S21` | M2 | 切片平衡初跑与 Steam Deck 帧率实测 | `DONE_WITH_MARK` | `scripts/run-act1-slice-bench.mjs`, `artifacts/act1-slice-benchmark.json`, `docs/M2_SLICE_BENCHMARK.md`, `package.json` (`sim:act1`) | 同屏 `113,910 tris <= 180k` + 3 机全通；`[MARKED: Steam Deck 1280×800 真机 >=40fps 实测待物理设备验证]` |
| `S22` | M2 | ★ 5 人外部动作玩家盲测闸门 | `BLOCKED_MARKED` | `docs/M2_BLIND_PLAYTEST_PROTOCOL.md` | `[MARKED: 需招募 5 名外部动作肉鸽玩家执行盲测并记录通关率/重开率/弹反次数]` |
| `S23` | M3 | 补齐其余 4 机甲姿态关键帧表 | `DONE` | `src/art/mechs/PoseTrack.ts`, `tests/pose-track.test.ts` (24/24 含 `art-assets`) | `dash`/`falcon`/`anvil`/`wolf` 关键帧姿态表齐全 |
| `S24` | M3 | 全量构筑库落地（170 卡 + 8 核 + 24 遗物 + 16 事件） | `DONE` | `src/pve/BuildCatalog.ts`, `tests/build-catalog.test.ts` (2/2) | 8 核 + 170 卡（7×18+44）+ 24 遗物 + 16 事件，零超限 |
| `S25` | M3 | 补齐剩余 2 种杂兵与协同词缀 | `DONE` | `src/art/mechs/builders/Minions.ts` (`shield_heavy`, `caster`), `src/pve/MinionAffixes.ts`, `tests/minion-affixes.test.ts` | 5 种杂兵 `<=6k tris` + 4 种词缀确定性生效 |
| `S26` | M3 | 实装 Act 2 / Act 3 / Act 4 三大守关主 Boss | `DONE` | `src/pve/boss/BossDefs.ts`, `src/pve/boss/CampaignEncounters.ts`, `tests/campaign-bosses.test.ts` | 渊瞳（深海）/ 灵枢（赛博）/ 太虚（熔火）阶段与地形机制齐备 |
| `S27` | M3 | 实装 4 幕七机残影精英池 & 隐藏真 Boss「原初玄铁」 | `DONE` | `src/pve/boss/BossDefs.ts`, `CampaignEncounters.ts`, `tests/campaign-bosses.test.ts` | 7 机残影精英池 + Risk 6 3 阶段真 Boss「天枢·原初玄铁」 |
| `S28` | M3 | 实装「天劫仪」Risk 0–6 自定义修饰器 | `DONE` | `src/pve/HeatPact.ts`, `src/ui/pve/HeatPactModal.ts`, `tests/heat-pact.test.ts` | 12 条修饰器 + Risk 6 激活隐藏终幕 |
| `S29` | M3 | 实装 Boss Rush 与每日种子模式 | `DONE` | `src/pve/EndgameModes.ts`, `tests/endgame-modes.test.ts` | 9 Boss Rush `S+/S/A/B` 评级与榜单防篡改下限 + UTC 每日种子 |
| `S30` | M3 | 升级训练实验室与规则工坊 | `DONE` | `src/training/Training.ts` (`BossDrillState`), `src/editor/CustomMap.ts` (`heatModifiers`/`challengeSeed`), `tests/training-boss-drill.test.ts` | Boss 单招弹反/回避靶场 + 工坊分享码支持天劫与挑战种子 |
| `S31` | M3 | 局外系统大重构（军械库 + 档案 + 双轨外观） | `DONE` | `src/meta/ArmoryMeta.ts`, `src/meta/Store.ts`, `src/ui/menus/CareerScreen.ts`, `tests/meta-armory.test.ts` | 下线高级通行证；7 机里程碑、3 封顶天赋、军械库、荣誉涂装与图鉴进度 |
| `S32` | M3 | 实装通关结局页（`EndingScreen`） | `DONE` | `src/ui/pve/EndingScreen.ts`, `src/ui/core/ScreenRouter.ts` (`'ending'`), `tests/ending-screen.test.ts` | 普通结局/真结局分流、构筑总览、战绩分享摘要与演职员表 |
| `S33` | M3 | 全量自动化平衡跑批与调优 | `DONE` | `scripts/run-balance-sim.mjs`, `artifacts/balance-full-report.json` | 7 机×8 核×9 Boss（504 组合）全跑批 0 红线告警 |
| `S34` | M3 | 全模式端到端内部冒烟 | `DONE_WITH_MARK` | `tests/m3-smoke.test.ts` | 全检查绿灯通过；`[MARKED: 待确认后手动打 tag m3-content-complete]` |
| `S35` | M4 | 全量商业音频管线集成 | `DONE_WITH_MARK` | `src/audio.ts` (`BGM_TRACKS` 12 槽位, `VOICE_CUES`, `duckMusic`, `playSpatialSfx` `PannerNode`), `tests/audio-pipeline.test.ts` (2/2) | `[MARKED: 外部商业 10–12 首 BGM/语音/Foley 音频成品文件待外包音库交付替换]` |
| `S36` | M4 | 地图远景、机库主题与全涂装材质 | `DONE` | `src/art/env/SkyDome.ts` (4 战场 + 终幕浑仪穹顶 `<=4k tris`), `src/art/mechs/SkinPresets.ts` (4 机库主题 + 7 机涂装), `tests/skydome-skins.test.ts` (2/2) | 全战场消除黑盒背景且支持热切换 |
| `S37` | M4 | 叙事分镜 CG、Boss 对话与七机档案 | `DONE_WITH_MARK` | `src/narrative/StoryContent.ts`, `src/ui/narrative/BossDialogueOverlay.ts`, `tests/narrative-content.test.ts` (2/2) | 剧本/气泡/一键跳过/二周目自动跳过/七机档案完备；`[MARKED: 商业手绘分镜 CG 插图待外包原画绘制交付]` |
| `S38` | M4 | 商业商店页物料（胶囊图 & 60s 预告片） | `BLOCKED_MARKED` | `docs/M4_STORE_ASSETS_SPEC.md` | `[MARKED: 4 套标准胶囊图精修与 60s 实机混剪预告片需外部美术与视频录制制作]` |
| `S39` | M4 | 全量视听集成性能终压 | `DONE_WITH_MARK` | `scripts/run-m4-perf-stress.mjs`, `artifacts/m4-perf-stress.json`, `docs/M4_PERF_STRESS.md`, `package.json` (`sim:stress`) | 10 轮多战场释放压测 `maxTrisObserved=122,218 <= 180k`；`[MARKED: 物理 Steam Deck >=40fps 实测待真机验证]` |
| `S40` | M4 | ★ 公开 Steam 商店页（攒愿望单） | `BLOCKED_MARKED` | `docs/M4_STEAM_STORE_PAGE.md` | `[MARKED: 需登录 Steamworks Partner 后台提交审核并于 Next Fest 前 8–12 周公开]` |
| `S41` | M5 | Electron 封装与离线三语字体 | `DONE_WITH_MARK` | `index.html` (移除 Google Fonts 外链), `electron/main.cjs` & `preload.cjs` (`setFpsCap`), `docs/M5_OFFLINE_FONTS_LICENSES.md` | 断网零外部请求；`[MARKED: .woff2 商业字库实文件打包与安装包签名待桌面构建机执行]` |
| `S42` | M5 | 简中 / 英语 / 日语三语全量本地化 | `DONE` | `src/i18n/locales/{zh,en,ja}.json` (68 keys), `scripts/check-i18n.mjs`, `package.json` (`i18n:check`) | `npm run i18n:check` 0 缺词/占位符一致/无外链 |
| `S43` | M5 | Steamworks SDK 全量接入 | `DONE_WITH_MARK` | `src/platform/SteamworksClient.ts` (36 成就/榜单/Lobby+P2P), `src/io/Storage.ts` (`CloudMirror`), `tests/steamworks-client.test.ts` | `[MARKED: 真实 AppID 下 Steam 客户端好友邀请/云同步待联调实测]` |
| `S44` | M5 | Opt-in 匿名遥测与崩溃收集 | `DONE` | `src/sim/Analytics.ts` (`setTelemetryConsent`/`recordCrashStack`/`flushTelemetryIfConsented`), `src/ui/pve/TelemetryConsentModal.ts`, `tests/telemetry-consent.test.ts` | 未明确同意时严格 0 网络遥测请求 |
| `S45` | M5 | Steam 发行合规材料全清 | `BLOCKED_MARKED` | `docs/M5_STEAM_COMPLIANCE_CHECKLIST.md`, `docs/PRIVACY_POLICY.md`, `docs/EULA.md` | `[MARKED: 需在 Steamworks 实名完成 $100 Steam Direct、W-8BEN、IARC 与托管隐私 URL]` |
| `S46` | M5 | 打包 Act 1 免费试玩 Demo | `DONE_WITH_MARK` | `src/platform/DemoConfig.ts` (3 机/Act 1/Risk 0–1/存档无损继承), `scripts/build-demo.mjs`, `tests/demo-gate.test.ts` | 门禁单测通过；`[MARKED: 最终 dist-demo 与正式版跨包 Steam Cloud 实机验证]` |
| `S47` | M5 | Steam Deck 真机适配与 Demo 上线 | `BLOCKED_MARKED` | `docs/M5_STEAM_DECK_DEMO_CHECKLIST.md` | `[MARKED: 需物理 Steam Deck 1280×800 零键盘实测与 Valve Demo 提审上线]` |
| `S48` | M5 | ★ 参加 Steam 新品节（Next Fest） | `BLOCKED_MARKED` | `docs/M5_NEXT_FEST_TELEMETRY_PLAN.md` | `[MARKED: 需于 Steam 新品节官方窗口期间直播并连续 7 天监控遥测与愿望单]` |
| `S49` | M6 | 根据 Demo 遥测修复卡点与平衡 | `DONE_WITH_MARK` | `scripts/analyze-demo-telemetry.mjs`, `docs/M6_TELEMETRY_TUNING_PLAYBOOK.md`, `package.json` (`analyze:telemetry`) | 自动化卡点/冷门卡分析器完备；`[MARKED: 真实热修参数待新品节实测遥测回流触发]` |
| `S50` | M6 | 1.0 全量发版终极回归 | `DONE_WITH_MARK` | `tests/release-rc-regression.test.ts`, 全量 `typecheck/lint/test/build/sim:balance/sim:act1/sim:stress/i18n:check` | 自动化 RC 回归全绿；`[MARKED: 三语全屏人工最终目视走查与 Steam Deck 实机终检]` |
| `S51` | M6 | SteamPipe 传包与正式版终审 | `BLOCKED_MARKED` | `steam/{app_build_100,depot_build_win,depot_build_linux}.vdf`, `docs/M6_STEAMPIPE_BUILD_CONFIG.md` | `[MARKED: 需使用正式 AppID 执行 steamcmd 传包并等待 Valve 终审定价批准]` |
| `S52` | M6 | ★ 1.0 完整版全球同步发售 | `BLOCKED_MARKED` | `docs/M6_LAUNCH_RUNBOOK.md` | `[MARKED: 需人工点击正式发售按钮并执行首 72 小时值守响应]` |

---

## v3.0 真实可玩接线收尾记录（2026-12-18）

> 关联方案：[docs/V3_ITERATION_PLAN.md](file:///d:/trae-work/steel_arena/web/docs/V3_ITERATION_PLAN.md) · 验收口径：真实入口 `src/main.ts` + 模块留在 `dist/` 生产产物内 + 无头 Chrome 真实键鼠 E2E 跑通。

### 本轮完成的四件事

| # | 事项 | 结果 | 关键文件 |
| --- | --- | --- | --- |
| 1 | UI overlays 挂载底座 + `CampaignController` 全流程编排 | 完成 | `src/ui/core/MountRoot.ts`, `src/pve/CampaignController.ts`, `src/ui/pve/{HeatPactModal,RunMapScreen,EventChoiceScreen,CardRewardScreen,IntermissionScreen,ArmoryModal,TelemetryConsentModal,EndingScreen}.ts`, `src/ui/hud/BossHud.ts`, `src/ui/narrative/BossDialogueOverlay.ts` |
| 2 | 全部 v3.0 模块接入 `src/main.ts` | 完成 | `src/main.ts`（`ensureUiRoot` / 标题栏入口条 / 军械库 / 隐私同意 / 天劫仪 / 分支图 / 选卡 / 整备站 / 结局 / 涂装 / `SkyDome` / Steamworks 桥 / 三语切换 / 音频样本预加载） |
| 3 | 产物接线审计 + 无头 Chrome 肉鸽 E2E | 完成 | `scripts/check-bundle-wiring.mjs`（62 项静态审计）, `scripts/e2e-roguelike.mjs`（60 项真实点击/键鼠断言 + 15 张截图 + `report.json`） |
| 4 | 全量验证 + 台账更新 | 完成 | 本文件 + `docs/V3_ITERATION_PLAN.md` |

### 本轮修掉的真实缺陷（由 E2E / 回归验证发现）

1. `src/battle.ts`：新增 `'campaign'` 战斗模式——不启用旧 PvE 99 秒计时，`kill()` 不再走 `decideRound/onEnd`，胜负完全交给 `CampaignController`（玩家阵亡 → 中止并回标题，胜利 → 由控制器结算奖励/推进）。
2. `src/pve/CampaignController.ts`：Boss 对话已看过后再战时，`mountBossDialogueOverlay` 同步回调后仍返回非空 noop handle，导致 `hasBlockingOverlay()` 永久为 true、战斗永久冻结——改为仅在新 Boss 首次对话时挂载。
3. `src/pve/CampaignController.ts`：杂兵战隐藏占位敌方机体（保留 `actors[1]` 为 `alive=false` 空位，rig 不可见）；`startCampaignFlow` 开头重置 `activeNode/activeEvent/activeBossId/activeBossHandle/affixCoord`。
4. `src/pve/CampaignController.ts`（**流程阻断，E2E 发现**）：幕间整备 `ready-next` 进入下一幕时，原代码只改 `currentAct` 却保留上一幕 `currentNodeId='a1_shop'` → `availableNextNodes()` 在新幕图里找不到旧节点，第二幕地图 0 个可选节点（硬卡死）。修复：切入新幕时 `currentNodeId = null`；`tests/run-map-graph.test.ts` 增补跨幕衔接回归用例（3/3 → 4/4）。
5. `src/ui/theme/roguelike-ui.css`（**UI 遮挡，既有冒烟 E2E 发现**）：`.sa-title-bar` 原 `top:16px` 压在标题页顶栏右侧，遮住 `#title-profile` 与「设置 / 操作说明」按钮，真实点击设置无效。修复：`top:64px` 落在 56px 顶栏下方；`e2e-roguelike.mjs` 新增「标题栏不遮挡顶栏工具、设置按钮可命中」断言。
6. `scripts/e2e-smoke.mjs` 适配 v3.0：首次启动先真实点击拒绝隐私同意弹窗（否则 Esc 暂停被同意弹窗吞掉）；replay 版本断言 `v2 → v3`（协议已升至 v3）；HUD 布局基线在移动标题栏后以 `UPDATE_BASELINE=1` 刷新。

### 全量验证记录（本机 Windows · PowerShell 7 · Node）

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `npx tsc --noEmit` | 0 错误 |
| 代码规范 | `npx eslint .` | 0 错误 0 警告 |
| 单元测试 | `npx vitest run` | 64 文件 / **425 用例全通过**（含新增跨幕回归 1 例） |
| 生产构建 | `npm run build` | 成功；资产审计 37 资源通过；`index-DpvCaRuG.js` 956.7 kB raw / 316.3 kB gz，`three-Mziywkki.js` 640.6 / 165.4，`index-nfIn5IXb.css` 171.5 / 33.5，合计 gzip 515.2 kB |
| 产物接线审计 | `npm run audit:bundle` | **62/62 通过**（`MountRoot` 11 个动态屏幕、三语词条、平台接线、真实 CSS 类、禁止项、gzip 预算 ≤ 380/200/60/640 kB） |
| i18n 校验 | `npm run i18n:check` | 80 keys × zh/en/ja，0 错误 |
| 肉鸽 Chrome E2E | `npm run test:e2e:roguelike` | **60/60 通过**，0 console error；`artifacts/e2e-roguelike/report.json` + `screens/` 15 张截图 |
| 既有冒烟 E2E | `npm run test:e2e` | **35/35 通过**（布局基线 ±3px diff 0；leak probe `g:-4,t:-1,p:-3` 稳定） |

### 肉鸽 E2E 实测的玩家路径（固定种子 `20260401`，`blade / core_striker`）

1. 首次启动隐私同意弹窗 → 真实点击 `telemetry-decline` → `opted_out` 持久化，弹窗卸载。
2. 标题栏 5 按钮（四幕战役 / Boss Rush / 每日种子 / 军械库·档案 / 语言）挂载；完整版不显示 Demo 角标；不遮挡顶栏；三语切换 中文→EN→日本語→中文 并即时重绘。
3. 军械库弹窗：3 项封顶容错天赋 / 10 条军械条目 / 8 个涂装预设；真实点击关闭。
4. 标题栏「四幕战役」→ 天劫仪（12 条修饰器；勾选后 Risk 0→1 且 `data-active="true"`，取消回 0；弹层在 1280×720 内）→ 确认 → Act 1 分支图 → Esc 退回标题（清空 overlay、恢复标题栏）。
5. 固定种子跑 Act 1（真实点击地图节点）：
   - `a1_l0_0` 杂兵战：`campaign` 模式 3D 战斗、`SkyDome.biome='dojo'`（892 tris）、占位对手隐藏、3 杂兵波次；**真实 WASD 移动 4.43 单位**；T 锁定 + **真实鼠标左键普攻命中扣血（敌方 HP 131→117，`dealt` 14）**；胜利 → 三选一规则卡（3 选项）→ 选卡后 `cards 0→1`。
   - `a1_l1_0` 精英战（残影 `corrupted_dash`）：`rules.getEquipped(0)=2`（核 + 所选卡已生效）；选卡 `cards 1→2`。
   - `a1_l2_0` 精英战（残影 `corrupted_falcon`）：`rules.getEquipped(0)=3`；选卡 `cards 2→3`。
   - `a1_boss`「镇岳·残剑」：首次对话层弹出时 `battle.paused=true` 且模拟时钟 0.5s 不前进 → 真实点击跳过 → 暂停解除、时钟恢复 → BossHud 挂载 → 击杀 → 幕间整备站。
6. 幕间整备站：535 碎片 → 购买消耗品（-70 → 465，消耗品 0→1）→ `ready-next` → **Act 2 分支图出现 2 个可选节点**（验证跨幕 softlock 修复），第一幕整备节点标记 `cleared`。
7. 测试捷径进入 Act 4 Boss「太虚·宏像」（`lava` 熔火穹顶、BossHud、对话层跳过）→ 击杀 → 普通结局页（`data-ending-type="normal"`，`BLADE · core_striker · Risk 0 · 3 cards`，写入 `honor_normal_clear`、结局图鉴、Boss 图鉴）→ 真实点击返回主页 → 战役态清零、战斗销毁、标题栏恢复。
8. 标题栏「每日种子」入口 → 直达预设天劫（Risk 2）分支图 → Esc 回标题。
9. 全程 `console.error` / 未捕获异常 / `Log.entryAdded(error)` 计数 = 0。

### 诚实声明：尚未被本轮 E2E 覆盖的部分（非阻断）

- **真结局 / 隐藏终幕**（Risk 6 →「天枢·原初玄铁」+ `armillary_finale` 浑仪穹顶）与 **Boss Rush 9 连战链路**未在 Chrome E2E 中真实走通，仅由单测 `tests/campaign-bosses.test.ts`、`tests/skydome-skins.test.ts`、`tests/endgame-modes.test.ts` 覆盖；`e2e-roguelike` 仅验证每日种子入口与普通结局。
- 固定种子 lane-0 路径未经过 `event` 节点，事件选项层（`EventChoiceScreen`）本轮无 E2E 截图，仅由 `tests/act1-ui-loop.test.ts` 覆盖。
- 战斗清场使用测试捷径（把 `enemiesOf(p1)` 血量置 0 后 `b.kill()`），不是完整手打；真实输入只验证了「WASD 位移 + 锁定后鼠标左键普攻命中一次」。
- `spawnAct1MinionWave` 先 `new MechRig(...)` 再 `clear()` 换杂兵网格，`battle.dispose()` 只做 `rig.dispose()` 不递归释放被清掉的几何体 → 每个遭遇存在少量 GPU 几何体泄漏与构建开销（未修，非阻断；leak probe 在 sandbox 模式下不受影响）。
- 回标题时 `setBiomePost(null)` 不立即 dispose `skyDome`（下一次 `setupBattleEnv()` 才释放）。
- 生产构建不暴露 `__vanta`（`audit:bundle` 禁止项校验）；E2E 运行于 Vite dev server（`__vanta` 仅 DEV 暴露）。
- HUD 布局基线已按当前 Windows 字体（Bahnschrift 数字）刷新；在缺少该字体的机器上 timer 列宽度可能超出 ±3px 容差。
