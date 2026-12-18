# 《玄铁》Steam 1.0 完整版直接实施步骤手册（52 步可执行清单）

> **关联总纲**：[STEAM_COMMERCIALIZATION_MASTER_PLAN.md](file:///d:/trae-work/steel_arena/web/STEAM_COMMERCIALIZATION_MASTER_PLAN.md)（v3.0 1.0 完整首发版）
> **基线状态**：当前仓库 `npm test` 实测 **34 个测试文件 / 349 个单元测试全绿**。
> **文档用途**：将 1.0 完整方案拆解为 **52 个原子可执行步骤（`S01`–`S52`）**，逐项写明 **串行/并行属性、前置依赖、涉及文件与数据结构、验收命令、以及一边写一边对照代码库核查出的可落地性解法**。

---

## 一、全局拓扑：52 步串并行关系与关键路径

### 1.1 图例说明
- **🔴 串行主干（Critical Path）**：存在强代码/数据/商业门禁依赖，必须等前置步骤完成才能动工，直接决定最短总工期。
- **🟢 阶段内可并行（Intra-Phase Parallel）**：前置条件满足后，模块文件与资产互不抢锁，可多人同时开工或由单人按任意顺序穿插推进。
- **🔵 跨阶段提前并行（Cross-Phase Parallel）**：在 **M2 垂直切片盲测（`S22`）** 过关后，M4 的音频、场景远景、叙事文案/CG 绘画及部分三语抽取即可与 M3 逻辑量产同步推进。

### 1.2 里程碑依赖拓扑图

```mermaid
flowchart LR
    M0["M0 技术探针与定型 (S01-S04)"] --> M1["M1 多敌共斗与确定性底座 (S05-S13)"]
    M1 --> M2["M2 Act1 垂直切片与5人盲测闸门 (S14-S22)"]
    M2 -->|过闸门后双线并行| M3["M3 核心内容量产: 7机 9Boss 170卡 (S23-S34)"]
    M2 -->|过闸门后提前启动| M4A["M4A 音画/远景/叙事资产制作 (S35-S37)"]
    M3 --> M4B["M4B 胶囊图/预告片/压测/公开商店页 (S38-S40)"]
    M4A --> M4B
    M3 --> M5["M5 Electron/三语/Steamworks/Demo新品节 (S41-S48)"]
    M4B --> M5
    M5 --> M6["M6 遥测调优/终检/1.0全球发售 (S49-S52)"]
```

### 1.3 五条并行泳道分工速查
| 泳道 | 负责范围 | 对应步骤 |
| --- | --- | --- |
| **Track A · 核心模拟与规则** | `battle.ts` 拆解、多敌/共斗、`BuildRuleEngine`、平衡跑批 | `S03, S05–S09, S13, S21, S24, S33` |
| **Track B · Boss/关卡/模式** | Boss 状态机、Act 1–4 机制、残影精英、天劫、Boss Rush、每日种子 | `S14, S17–S20, S25–S30, S34` |
| **Track C · 视角/动作/视听** | 越肩原型、`PoseTrack`、音频管线、天空盒、涂装、CG/胶囊图/预告片 | `S01, S10, S11, S15, S16, S23, S35–S39` |
| **Track D · UI 与局外系统** | 分支图/整备站/结局页 HUD、局外双轨军械库与七机档案 | `S12, S19, S31, S32` |
| **Track E · Steam 基建与全球化** | `steamworks.js`、Electron、离线字体、三语 i18n、遥测、合规、Demo | `S02, S40–S52` |

> **并行提速测算**：总工作量约 **44–58 有效人周**。纯串行关键路径约 **26–32 有效人周**；若由 **2 名全职开发 + 视听外包** 沿 5 条泳道并行，可将总日历周期压缩至 **5–6.5 个月**；若 **1 人全职** 推进，合理穿插并避免踩坑约需 **11–14.5 个月**。

---

## 二、代码库实测可落地性审计（7 个坑点与预置解法）

在细化以下步骤时，对照当前代码库实测发现了 7 个必须提前预置解法的真实工程风险：

1. **[battle.ts](file:///d:/trae-work/steel_arena/web/src/battle.ts) 5,928 行 & ~155 处双人耦合的防炸拆解法**
   - **现状实测**：`battle.ts` 中 `L2234–2567`（Training Lab）、`L2568–2695`（旧 PvE 波次）、`L5628–5928`（快照编解码）是边界清晰的可直切区块；但 `L3017–5473`（2,456 行）混杂了移动、碰撞、判定与技能逻辑，且全文件存在约 155 处 `fighters[1]` / `idx === 1` / `foe` / `other` 写法。
   - **落地解法**：`S05` 先切外围 3 个干净块；`S06` 将存储层改为 `actors: Fighter[]`（含 `team: 0 | 1`）时，**在 `Battle` 上保留兼容只读访问器 `get fighters(): [Fighter, Fighter]`**，分批逐段把 155 处改为多敌遍历，每改完一组即跑 `npm test`，确保 349 个既有单元测试全程绿灯不回退。
2. **170 张规则卡 + Mk.I/II/III + 24 遗物的防代码爆炸解法**
   - **现状风险**：如果给 170 张卡手写 170 个 `if/else` 回调，后期修 Bug 与做平衡必然失控。
   - **落地解法**：在 `S08` 建造 **25–30 个触发器 × 25–30 个原子动作原语（Effect Primitives，如 `spawnShockwave`、`refundSkillCd`、`applyStack`、`detonateStacks`、`grantHoverThrust`、`restoreHp`）**。约 75% 卡片与 Mk.II/III 升级仅是声明式配置表，仅约 25% 核心流派锚点卡编写定制钩子。
3. **[protocol.ts](file:///d:/trae-work/steel_arena/web/src/netcode/protocol.ts) 快照包大小与投射物上限**
   - **现状实测**：当前 `MAX_MSG_BYTES = 48 * 1024`，但 `MAX_SNAP_PROJS = 64`。双人共斗 Boss + 杂兵发射弹幕时，64 个投射物上限极易被击穿。
   - **落地解法**：`S07` 升至协议 v4 时，将 `MAX_SNAP_PROJS` 提升至 `128`，且对多实体快照采用短数组定点量化编码（单帧压至 `< 4KB`）。
4. **[Replays.ts](file:///d:/trae-work/steel_arena/web/src/meta/Replays.ts) 的旧版拦截范式可直接复用**
   - **现状实测**：`Replays.ts` 已有 `LegacyReplayV1` 联合类型与拦截逻辑。
   - **落地解法**：升级 `REPLAY_PROTOCOL_VERSION: 2 → 3` 时直接新增 `LegacyReplayV2` 处理分支，零风险。
5. **[index.html](file:///d:/trae-work/steel_arena/web/index.html)（80KB）与 [main.ts](file:///d:/trae-work/steel_arena/web/src/main.ts)（111KB）禁止继续堆砌**
   - **现状风险**：`index.html` 已有 80KB 硬编码中文 DOM，`main.ts` 已超 111KB。如果新模式继续往这两个文件塞 HTML 和回调，三语抽取与维护将灾难化。
   - **落地解法**：`S12` 起硬性规定——**所有新增页面（分支图、整备站、天劫仪、结局页、Boss Rush、每日种子、图鉴）一律采用 TS 模块动态挂载至 `#ui-root`，且从写第一行起全部走 `t('key')`**，绝不手写硬编码中文到 DOM。
6. **无独立权威服务器下的 Steam Leaderboards 校验边界**
   - **现实约束**：客户端自算的 Boss Rush / 每日种子分数无法 100% 防本地内存篡改。
   - **落地解法**：提交 Steam Leaderboard 分数时随附 `details[]`（机甲 ID、天劫等级、通关用时、弹反数、模拟状态哈希摘要），客户端做物理下限合理性校验（如最短理论击杀耗时下限），既满足社区榜单乐趣又不浪费资源架设反作弊重服。
7. **路线 A 姿态动画可立即落地**
   - **现状实测**：[models.ts](file:///d:/trae-work/steel_arena/web/src/models.ts) 已统一封装 `MechKit` 关节名（`J_Hip`、`J_Torso`、`J_ArmL/R`、`J_LegL/R`、`D_*`），且 7 个 GLB 均已通过 `tests/glb-mech.test.ts` 挂点校验，无任何外部 `.blend` 阻断。

---

## 三、M0–M6 全量 52 步可执行实施清单

### 阶段 M0：技术探针与架构定型（`S01`–`S04` · 1.5–2 有效人周）

| 步序 | 标题 & 串并行 | 前置 | 具体执行动作（文件 / 模块 / 方法） | 验收标准 |
| --- | --- | --- | --- | --- |
| **`S01`** | **三视角对比原型与盲测**<br>🟢 `[M0-A 可并行]` | 无 | 1. 新建 `src/camera/ThirdPersonActionController.ts`（复用 [FirstPersonController.ts](file:///d:/trae-work/steel_arena/web/src/camera/FirstPersonController.ts) 的指针锁定 `yaw/pitch` 与软锁敌公式，偏移右后上方 + 基于 `Collider3D` 的弹簧臂防穿墙）。<br>2. 在测试关卡加入“高台跳跃 + 周期激光/喷泉 + 2 台敌机”，录制并组织 3–5 人横向对比「越肩 / 现有 [BattleCameraRig.ts](file:///d:/trae-work/steel_arena/web/src/camera/BattleCameraRig.ts) 俯视 / 第一人称」。 | 统计跳台落点失误率、背后机关误触率、敌方抬手可见率，输出明确书面选择结论。 |
| **`S02`** | **`steamworks.js` + Electron 最小 Spike**<br>🟢 `[M0-A 可并行]` | 无 | 1. 建临时 `electron/` 验证分支，打包 Vite `dist/` 并加载 `steamworks.js`（使用测试 AppID `480`）。<br>2. 实测 5 项 API：Cloud 读写、成就解锁、Leaderboard 上传/读取、Steam Lobby 创建/邀请、Networking Sockets (SDR) P2P 收发。 | 3 天内得出书面结论：SDR 可直接用（主方案），或立刻切备选 B（Steam Lobby 换信令 + WebRTC + 商用 TURN）。 |
| **`S03`** | **接通无头平衡跑批基线**<br>🟢 `[M0-A 可并行]` | 无 | 1. 新增 `scripts/run-balance-sim.mjs`，调用现有 [BalanceReport.ts](file:///d:/trae-work/steel_arena/web/src/sim/BalanceReport.ts) 批量跑通 7 机模拟。<br>2. 在 `package.json` 新增 `"sim:balance": "node scripts/run-balance-sim.mjs"`。 | 执行 `npm run sim:balance` 可在 10 秒内输出 JSON/控制台各机胜率、DPS 与哈希校验基线。 |
| **`S04`** | **签署《M0 架构定案单》**<br>🔴 `[串行闸门]` | `S01, S02, S03` | 汇总前 3 步实测结果，锁死：① 1.0 默认视角（其余两档 `V` 键保留）；② Steam 联机通道最终方案；③ M1 `battle.ts` 拆解与版本号升级边界。 | 形成书面定案并提交 Git Tag `m0-lock`，解禁 M1 并行开发。 |

---

### 阶段 M1：多敌、双人共斗与确定性规则底座（`S05`–`S13` · 3.5–4.5 有效人周）

| 步序 | 标题 & 串并行 | 前置 | 具体执行动作（文件 / 模块 / 方法） | 验收标准 |
| --- | --- | --- | --- | --- |
| **`S05`** | **`battle.ts` 外围干净区块剥离**<br>🔴 `[串行]` | `S04` | 1. 将 `battle.ts` `L2234–2567` 抽离为 `src/training/TrainingRunner.ts`。<br>2. 将 `L2568–2695` 抽离为 `src/sim/PvERunner.ts` 骨架。<br>3. 将 `L5628–5928` 抽离为 `src/netcode/SnapshotCodec.ts`。 | `npm run typecheck; npm test`（349 项单测）100% 通过，`battle.ts` 体积显著瘦身。 |
| **`S06`** | **实体模型泛化（`actors[] + team`）**<br>🔴 `[串行]` | `S05` | 1. 在 `Battle` 中将底层存储改为 `actors: Fighter[]`（每实体含 `id`、`team: 0\|1`、`role: 'player'\|'ally'\|'minion'\|'boss'`），暂保留兼容 `get fighters(): [Fighter, Fighter]`。<br>2. 分批把 `L3017–5473` 约 155 处双人下标改为按阵营/目标查询。<br>3. 同步更新 [HitQuery3D.ts](file:///d:/trae-work/steel_arena/web/src/combat/HitQuery3D.ts) 多目标命中与 `Tab`/中键多敌切锁。 | 支持场内同时存在 `2 玩家 + 4 敌机` 模拟；1v1 既有全部测试保持全绿。 |
| **`S07`** | **模拟与联机协议升至 v4/4/3**<br>🔴 `[串行]` | `S06` | 1. 更新 [Version.ts](file:///d:/trae-work/steel_arena/web/src/sim/Version.ts)：`SIM_VERSION=4`、`NET_PROTOCOL_VERSION=4`、`REPLAY_PROTOCOL_VERSION=3`。<br>2. 在 [Replays.ts](file:///d:/trae-work/steel_arena/web/src/meta/Replays.ts) 新增 `LegacyReplayV2` 类型及友好“历史归档不可播放”提示。<br>3. 在 [protocol.ts](file:///d:/trae-work/steel_arena/web/src/netcode/protocol.ts) 将 `MAX_SNAP_PROJS` 扩至 `128`，实现紧凑多实体数组快照编解码（单帧 `< 4KB`）。 | 更新协议与回放测试通过；加载旧 v2 回放不崩溃并正确提示。 |
| **`S08`** | **确定性规则引擎 & 原语库**<br>🟢 `[M1-B 可并行]` | `S06` | 1. 新建 `src/combat/rules/RuleEvents.ts`（18 个完整钩子：`onBasicHit`、`onSkillCast`、`onSkillHit`、`onProjectileHit`、`onParry`、`onGuardBreak`、`onStatusApply`、`onHeal`、`onDash`、`onAirHit`、`onHoverTick`、`onOverheat`、`onTakeDamage`、`onEnemyDown`、`onWaveCleared`、`onKill`、`onCooldownQuery`、`onMoveModifier`）。<br>2. 新建 `src/combat/rules/EffectPrimitives.ts`（25–30 个原子动作原语）与 `BuildRuleEngine.ts`（强制 `Rng`、防死循环 `MAX_CHAIN_DEPTH=3`、帧预算 `MAX_EVENTS_PER_TICK=16`、`RuleRuntimeState` 进 `StateHasher`）。<br>3. 在 `eslint.config.js` 对 `src/combat/rules/` 禁用 `Math.random` / `Date.now` / `performance.now`。 | 新增单测验证：① 触发链超深/超帧预算必截断；② 相同种子双跑规则叠加后 `StateHasher` 一致。 |
| **`S09`** | **分支地图与整备经济状态机**<br>🟢 `[M1-B 可并行]` | `S06` | 1. 新建 `src/pve/RunMapGraph.ts`：按种子生成每幕 3 层自选分支图（战斗/残影精英/事件/补给/黑市 → 幕主 Boss → 整备站）。<br>2. 实现「星骸碎片」与「超频核心」账本及整备站交易（维修`50`、重随`25+15n`、升阶`85/130`、买卡`80`、遗物`140`、净化`75`、消耗件`70`）。 | 单测验证同种子生成完全一致的 4 幕分支树，且双人共斗时碎片独立结算。 |
| **`S10`** | **操控修正、默认视角与手柄适配**<br>🟢 `[M1-B 可并行]` | `S04` | 1. 固化 `S04` 选定的默认视角控制器并保持 `V` 键三档切换。<br>2. 修复 [input.ts](file:///d:/trae-work/steel_arena/web/src/input.ts#L237-L238) `KeyS` 误触 `quickFall` 冲突。<br>3. 在 `input.ts` 新增 `GamepadAdapter`（摇杆死区、右摇杆镜头、R3 切锁、`vibrationActuator` 震动）及 [KeyCap.ts](file:///d:/trae-work/steel_arena/web/src/ui/components/KeyCap.ts) 自动切换 Xbox/PS 图标。 | 手柄实机测试可控制主页、选人、战斗移动/锁敌/技能/弹反并触发震动。 |
| **`S11`** | **首屏 GLB 按需懒加载与压缩**<br>🟢 `[M1-B 可并行]` | `S04` | 重构 [GlbMech.ts](file:///d:/trae-work/steel_arena/web/src/art/mechs/GlbMech.ts) `preloadMechAssets()`：首屏仅加载当前展示的 1 台机甲（从 `6.9MB` 降至 `~1.0MB`），其余 6 机在后台空闲或进入选机界面时异步预取；接入 Meshopt 压缩管线（或预压缩 GLB）。 | 浏览器 Network 面板确认首屏初始下载 GLB 总量 `≤ 1.5MB`，切换机甲无卡死。 |
| **`S12`** | **`i18n` 框架与动态 UI 组件底座**<br>🟢 `[M1-B 可并行]` | `S04` | 新建 `src/i18n/index.ts`（`t(key, vars)` + 语言切换钩子）与 `src/i18n/locales/{zh,en,ja}.json` 骨架；确立 `#ui-root` 动态组件挂载规范，**禁止新功能往 `index.html` 塞硬编码中文**。 | 支持运行时动态切换语言热刷新测试标签。 |
| **`S13`** | **M1 全量集成与确定性双跑闸门**<br>🔴 `[串行闸门]` | `S07–S12` | 运行 `npm run typecheck; npm run lint; npm test; npm run build`，并跑多敌+双输入同帧确定性双跑回归脚本。 | 全检查 0 报错、双跑终局 `stateHash()` 100% 一致，打 Tag `m1-ready`。 |

---

### 阶段 M2：Act 1 垂直切片 —— 最小视听验证“好不好玩”（`S14`–`S22` · 4–5 有效人周）

| 步序 | 标题 & 串并行 | 前置 | 具体执行动作（文件 / 模块 / 方法） | 验收标准 |
| --- | --- | --- | --- | --- |
| **`S14`** | **Boss 状态机与三通道无障碍读招**<br>🟢 `[M2-A 可并行]` | `S13` | 1. 新建 `src/pve/boss/BossDefs.ts`、`BossTelegraph.ts`、`BossBrain.ts`（招式轮盘 + `0.8–1.5s` 明确破绽窗口 + 韧性条与 3.5s `×1.5` 跪地处决）。<br>2. 实现三通道读招：白金+**四角星芒**（可弹反）、警示红+**三角危字/锯齿环**（须闪避/跳躲）、紫黄区投影，并在设置页加红绿色弱高对比色板。 | 单元测试覆盖 Boss 阶段切换、韧性清空倒地与窗口计时；色弱预设可正常切换。 |
| **`S15`** | **路线 A 姿态关键帧引擎（M2 子集）**<br>🟢 `[M2-A 可并行]` | `S13` | 在 [models.ts](file:///d:/trae-work/steel_arena/web/src/models.ts) 将硬编码欧拉角升级为数据驱动 `PoseTrack`（4–6 姿态关键帧：蓄力→爆发→顿帧→回弹 + 缓动 + 次级摆动），先完成 **赤刃 / 雷炮 / 铁壁 + 镇岳·残剑** 姿态表。 | 实机肉眼可见清晰的攻击蓄力预备与击中顿挫感，非均匀漂浮摆动。 |
| **`S16`** | **最小核心采样音频 & 视野粒子清理**<br>🟢 `[M2-A 可并行]` | `S13` | 1. 改造 [audio.ts](file:///d:/trae-work/steel_arena/web/src/audio.ts) 支持加载 `AudioBuffer`（缺失回退合成音），先接入 **7 个核心切片采样**（白金提示、红危警报、弹反打铁、破韧轰鸣、重斩、开火、受击）。<br>2. 调整 [GradePresets.ts](file:///d:/trae-work/steel_arena/web/src/art/post/GradePresets.ts) Bloom 阈值并给 `src/art/particles/` 加近相机透明裁切。 | 实战中 Boss 蓄力与抬手不会被光球或粒子糊住视线，听觉能清晰分辨白金与红危。 |
| **`S17`** | **Act 1 切片敌人与构筑内容集**<br>🟢 `[M2-A 可并行]` | `S13` | 1. 在 `src/art/mechs/builders/` 新增 3 种低模杂兵（无人机、哨兵炮台、量产轻甲，每体 `3k–6k tris`）。<br>2. 在 `BuildRuleEngine` 实装 **4 个规则玄核 + 25 张核心规则卡（含 Mk.II 示例）+ 6 件遗物 + 4 个抉择事件**。 | 跑通 `npm test`，确认任意卡+玄核组合触发不触及预算上限。 |
| **`S18`** | **实装 Act 1 Boss「镇岳·残剑」与残影精英**<br>🔴 `[串行]` | `S14, S15, S16` | 1. 基于重装/近战分件骨架做 `1.35×` 缩放 + 斗笠/披风/太刀挂件，实现「镇岳·残剑」2 阶段（二连斩接慢刀三段 + 红危居合 + 60% 血引燃 [DojoArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/dojo/DojoArena.ts) 地火盆逼上高台）。<br>2. 实装 1 个幕中精英「腐蚀赤刃残影」。 | 独立测试关中镇岳招式循环流畅，二阶段地火机关正常联动高台立体战。 |
| **`S19`** | **串联 Act 1 分支闭环 UI 与 Boss HUD**<br>🔴 `[串行]` | `S14, S17, S18` | 1. 动态挂载 `RunMapScreen`（3 层分支节点选择）、`IntermissionScreen`（整备站交易）、事件/选卡三选一界面。<br>2. 在 HUD 接入杂兵头顶血条、Boss 底部巨型血条+韧性条+阶段标识。 | 单人从选人开始可完整打通 Act 1（3 节点→镇岳→整备结束页）。 |
| **`S20`** | **2 人联机共斗 Act 1 原型跑通**<br>🟢 `[可与 S19 后期并行]` | `S13, S18` | 1. 实现双人共斗 `seed ^ playerIdx` 独立抽卡、整备站双人就绪同步。<br>2. 实装 Boss 动态仇恨激光指示线、15s 跪地队友读条救援、Boss 血 `×1.65`/韧 `×1.5` 缩放、客机 `+40ms` 弹反网络宽容、队友紧凑 HUD。 | 两台客户端通过房间码/本地信令可零失同步合作打通 Act 1。 |
| **`S21`** | **切片平衡初跑与 Steam Deck 帧率实测**<br>🔴 `[串行]` | `S19, S20` | 跑通 Act 1 矩阵 `npm run sim:balance`；在 Steam Deck 或同等核显以 `1280×800` 中画质实测多敌+Boss 同屏帧率与面数。 | 同屏三角面 `≤ 180k tris`、实测帧率 `≥ 40fps`、无严重数值卡死。 |
| **`S22`** | **★ 5 人外部动作玩家盲测闸门**<br>🔴 `[生死闸门]` | `S21` | 招募 5 名动作肉鸽玩家不加口头提示试玩 Act 1 切片，记录录屏与通关数据。 | **硬性过关门禁**：① ≥4 人 3 局内通 Act 1；② ≥3 人主动开第 2 局；③ 单局凭视听弹反 ≥3 次。<br>**不过闸门严禁进 M3/M4 量产！** 留在 M2 根据录像修读招/镜头/卡池，最多迭代 2 轮。 |

---

### 阶段 M3：核心内容量产 —— 7 机、9 Boss、170 卡与七大模式（`S23`–`S34` · 12–16 有效人周）

> **并行提示**：一旦 `S22` 盲测通过，**M3-A（`S23`–`S27`）** 可同时与 **M4-A（`S35`–`S37` 音画外包与叙事制作）** 并行启动！

| 步序 | 标题 & 串并行 | 前置 | 具体执行动作（文件 / 模块 / 方法） | 验收标准 |
| --- | --- | --- | --- | --- |
| **`S23`** | **补齐其余 4 机甲姿态关键帧表**<br>🟢 `[M3-A 可并行]` | `S22` | 为 `dash`（疾影）、`falcon`（猎隼）、`anvil`（炽砧）、`wolf`（荒狼）补齐全套 `PoseTrack` 姿态帧表（含过热、隼眼狙击、残像闪避、狼爪连扑专属姿势）。 | 7 台机甲在训练场与实战全部动作表现统一且无穿模/僵硬跳帧。 |
| **`S24`** | **全量构筑库落地（170 卡 + 8 核 + 24 遗物 + 16 事件）**<br>🟢 `[M3-A 可并行]` | `S22` | 基于原语表与定制钩子补齐：**8 个规则玄核 + 126 张专属卡（7 机 × 18 张，每机 ≥2 条流派线）+ 44 张通用卡 + Mk.I/II/III 升级数据 + 24 遗物 + 16 个叙事抉择事件（含正负诅咒）**。 | 编写数据一致性单测：校验全部 ID 唯一、每机专属卡=18、全部引用原语合法、无纯白板百分比垃圾卡。 |
| **`S25`** | **补齐剩余 2 种杂兵与协同词缀**<br>🟢 `[M3-A 可并行]` | `S22` | 新增盾装重甲、远程术式机（`3k–6k tris`），实装护盾链接、掩护集火、瞬步支援、自爆遗言 4 种机制词缀。 | 5 种原型与词缀在遭遇战可正确组合触发且不超同屏面数预算。 |
| **`S26`** | **实装 Act 2 / Act 3 / Act 4 三大守关主 Boss**<br>🟢 `[M3-A 可并行]` | `S22` | 1. Act 2 [DeepseaArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/deepsea/DeepseaArena.ts)「**渊瞳·重潜**」（水雷+声呐波+涡轮滞空躲避+二阶段低压区）。<br>2. Act 3 [CyberArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/cyber/CyberArena.ts)「**灵枢·幻影**」（瞬步背刺弹反+激光栅栏+镜像分身）。<br>3. Act 4 [LavaArena.ts](file:///d:/trae-work/steel_arena/web/src/maps/lava/LavaArena.ts)「**太虚·熔核巨像**」（双锤环形波+可碎岩柱+二阶段熔炉过载）。 | 三个 Boss 各自独立招式轮盘、地形互动与 2–3 阶段转换可玩且可无伤通。 |
| **`S27`** | **实装 4 幕七机残影精英池 & 隐藏真 Boss「原初玄铁」**<br>🟢 `[M3-A 可并行]` | `S22` | 1. 完成其余 6 台机甲的腐蚀残影精英配置（复用 7 个 GLB + 腐蚀紫金裂纹材质）。<br>2. 构建 Risk 6 专属隐藏终幕场景变体（熔炉×星穹浑仪祭坛），实装 3 阶段真 Boss「**天枢·原初玄铁**」。 | 全 9 场 Boss 战全部可在测试入口直达并完整打通。 |
| **`S28`** | **实装「天劫仪」Risk 0–6 自定义修饰器**<br>🟢 `[M3-B 可并行]` | `S26, S27` | 新建 `HeatPactModal.ts`，实装 12 条机制修饰器（机关加速、Boss 慢刀派生、双残影、整备限疗、开局诅咒、限时等）及天劫值计算，首通 Risk 0 解锁，Risk 6 激活隐藏终幕。 | 勾选任意天劫组合均可准确生效于模拟层并记录最高达成 Risk。 |
| **`S29`** | **实装 Boss Rush 与每日种子模式**<br>🟢 `[M3-B 可并行]` | `S26, S27` | 1. **Boss Rush**：连战 4 主 + 4 精英 + 原初玄铁，按耗时/受击/弹反评 `S+/S/A/B` 并生成榜单结构。<br>2. **每日种子**：UTC 日期哈希锁死 4 幕分支、事件、天劫预设，标记每日首次有效成绩。 | 两模式本地排行榜与成绩摘要校验完整可用。 |
| **`S30`** | **升级训练实验室与规则工坊**<br>🟢 `[M3-B 可并行]` | `S26` | 1. 训练场（[Training.ts](file:///d:/trae-work/steel_arena/web/src/training/Training.ts)）新增 **Boss 招式表与单招弹反/红危靶场模式**。<br>2. [CustomMap.ts](file:///d:/trae-work/steel_arena/web/src/editor/CustomMap.ts) 支持注入天劫修饰器与挑战 Seed 码分享。 | 训练场可直接挑选任意 Boss 的单个招式循环练习弹反与闪避。 |
| **`S31`** | **局外系统大重构（军械库 + 档案 + 双轨外观）**<br>🟢 `[M3-B 可并行]` | `S24, S27` | 重构 [Store.ts](file:///d:/trae-work/steel_arena/web/src/meta/Store.ts) 与 [CareerScreen.ts](file:///d:/trae-work/steel_arena/web/src/ui/menus/CareerScreen.ts)：砍掉 `premium` 通行证与日常/周常；实装 7 机里程碑解锁、3 项封顶容错天赋、合金币军械库消费（涂装/特效/铭牌/4 机库主题）、独立荣誉里程碑涂装与「七机档案」图鉴（含 100% 毕业进度条）。 | 存档读写单测更新通过，100% 毕业所有条目均有明确且可达成路径。 |
| **`S32`** | **实装通关结局页（`EndingScreen`）**<br>🟢 `[M3-B 可并行]` | `S27` | 在 [ScreenRouter.ts](file:///d:/trae-work/steel_arena/web/src/ui/core/ScreenRouter.ts) 新增 `'ending'` 路由与 `EndingScreen.ts`：分流普通结局与真结局，展示本局构筑总览卡、战绩分享图导出与演职员表。 | 打通 Act 4 与 Risk 6 终幕均正确跳转对应结局页并正常结算返回主页。 |
| **`S33`** | **全量自动化平衡跑批与调优**<br>🔴 `[串行]` | `S23–S32` | 扩充 `scripts/run-balance-sim.mjs` 覆盖 `7 机 × 8 玄核 × 典型流派 × 9 Boss`，识别并削弱/重做 `> 2.2×` 超模组合或 `< 0.5×` 刮痧组合。 | `npm run sim:balance` 全量 0 红线告警，主 Boss 模拟耗时稳定落在 `75s–180s`。 |
| **`S34`** | **全模式端到端内部冒烟**<br>🔴 `[串行闸门]` | `S33` | 完成单人主线（Risk 0 与 Risk 6）、2 人共斗全 4 幕、Boss Rush、每日种子、1v1、训练场全链路人工+自动化冒烟。 | 全模式全程 0 控制台报错、0 卡死/软锁，打 Tag `m3-content-complete`。 |

---

### 阶段 M4：视听商业化、叙事演出与商店页预热（`S35`–`S40` · 10–13 有效人周）

> **并行提示**：`S35`–`S37` 的音频制作、远景建模与 CG/对话文案可在 `S22` 通过后即启动，无需干等 M3 写完。

| 步序 | 标题 & 串并行 | 前置 | 具体执行动作（文件 / 模块 / 方法） | 验收标准 |
| --- | --- | --- | --- | --- |
| **`S35`** | **全量商业音频管线集成**<br>🔵 `[M4-A 跨阶段并行]` | `S22`（集成需 `S26/S27`） | 1. 在 [audio.ts](file:///d:/trae-work/steel_arena/web/src/audio.ts) 接入 `PannerNode` 3D 空间方位衰减、±8% 随机音高微调、弹反/红危 BGM Ducking。<br>2. 集成 **10–12 首东方赛博 BGM**（机库、4 幕地图、4 主 Boss、原初玄铁、Boss Rush）+ 完整机甲 Foley + **系统报幕与大招呼号语音** + 全套 Boss 读招音。 | 全游戏无廉价电子合成占位感；连续播放多音效无爆音/削波。 |
| **`S36`** | **地图远景、机库主题与全涂装材质**<br>🔵 `[M4-A 跨阶段并行]` | `S22`（集成需 `S31`） | 1. 为 4 张地图补齐 SkyDome 天空穹顶与远景巨构轮廓（山门/海沟潜坞/赛博霓虹楼群/熔岩铸环）+ 终幕专属变体。<br>2. 制作 4 套可切换天枢机库场景主题 + 7 机全套涂装/武器特效材质。 | 全地图告别黑盒死空；军械库切换机库主题与机甲涂装即时生效。 |
| **`S37`** | **叙事分镜 CG、Boss 对话与七机档案**<br>🔵 `[M4-A 跨阶段并行]` | `S22`（集成需 `S27/S32`） | 1. 绘制并接入开场 CG、普通结局 CG、真结局 CG（静态分镜+文字演出）。<br>2. 实装每个 Boss 战前 4–5 句短对话气泡系统（支持一键跳过，不拖节奏）与「七机档案」完整文本。 | 首通演出仪式感完整；二周目开启“自动跳过已读 Boss 对话”顺滑无阻。 |
| **`S38`** | **商业商店页物料（胶囊图 & 60s 预告片）**<br>🟢 `[M4-B]` | `S35, S36, S37` | 制作 4 套标准尺寸 Steam 胶囊图、精选实机 GIF/截图，以及 60 秒高燃实机混剪预告片（前 5 秒必出弹反/空战/双人共斗高光，展现七机残影叙事）。 | 物料符合 Steamworks 规范尺寸与视觉卖相标准。 |
| **`S39`** | **全量视听集成性能终压**<br>🔴 `[串行]` | `S35, S36, S37, S38` | 全高画质与 Deck 中画质跑完整 4 幕（含最重粒子与天空盒场景），检查内存泄漏（切换 10 局释放情况）、同屏 `≤ 180k tris` 与帧率底线。 | `dispose()` 后 WebGL 几何/纹理无明显泄漏；Deck 等效维持 `≥ 40fps`。 |
| **`S40`** | **★ 公开 Steam 商店页（攒愿望单）**<br>🔴 `[串行商业节点]` | `S38, S39` | 配置 Steam 商店页文案、标签（`Action Roguelike` / `Mecha` / `Online Co-Op` / `Boss Rush`）、预告片与截图，提交审核并**在 Next Fest 前 8–12 周正式公开**。 | 商店页公开可访问，启动愿望单日常宣发收集。 |

---

### 阶段 M5：Electron 封装、三语本地化、合规与新品节 Demo（`S41`–`S48` · 8–10 有效人周）

| 步序 | 标题 & 串并行 | 前置 | 具体执行动作（文件 / 模块 / 方法） | 验收标准 |
| --- | --- | --- | --- | --- |
| **`S41`** | **Electron 封装与离线三语字体**<br>🟢 `[M5-A 可并行]` | `S04, S34` | 1. 建立 `electron/` 主进程封装固定版本 Chromium，启用独立显卡优先、无边框/全屏切换与帧率上限控制。<br>2. **彻底删除 [index.html](file:///d:/trae-work/steel_arena/web/index.html#L8-L10) 中 Google Fonts 外链**，本地打包简中/英/日 `.woff2` 字体至 `public/art/fonts/` 并核对授权。 | 断网环境下启动桌面端，界面字体、WebGL2 与手柄 100% 正常无外部请求。 |
| **`S42`** | **简中 / 英语 / 日语三语全量本地化**<br>🔵 `[文本冻结后可与 M4 后期并行]` | `S12, S37` | 1. 抽取 `index.html`（80KB）及全仓剩余硬编码文本至 `zh.json`。<br>2. 完成英语与日语专业翻译与母语润色，跑自动化脚本校验三语 key 100% 覆盖、无缺失占位符、英文/日文长文本不撑爆 HUD 与卡牌框。 | `npm run i18n:check` 0 缺词；三语切换遍历全界面零“豆腐块”与文本溢出。 |
| **`S43`** | **Steamworks SDK 全量接入**<br>🟢 `[M5-A 可并行]` | `S02, S41` | 按 M0 Spike 结论接入 `steamworks.js`：① Steam Cloud 替换/双写 `localStorage`（[Storage.ts](file:///d:/trae-work/steel_arena/web/src/io/Storage.ts)）；② 30–40 个 Steam 成就；③ Boss Rush 与每日种子接入 **Steam Leaderboards**；④ 接入 Steam Lobby 好友邀请 + SDR（或备选 WebRTC+TURN），屏蔽测试 MQTT。 | 测试 AppID/正式 AppID 下成就弹窗、云存档跨机同步、榜单读写与好友邀请联机全部实测通过。 |
| **`S44`** | **Opt-in 匿名遥测与崩溃收集**<br>🟢 `[M5-A 可并行]` | `S41` | 改造 [Analytics.ts](file:///d:/trae-work/steel_arena/web/src/sim/Analytics.ts)：首次启动弹出隐私同意框（可拒、设置页可随时关）；仅在同意后上报匿名汇总事件（Act 1 首通、第 2 局重开、Boss 击杀/致死、规则卡选取、JS 异常堆栈）。 | 后台测试端可稳定接收脱敏汇总指标；拒绝授权时 0 网络遥测请求。 |
| **`S45`** | **Steam 发行合规材料全清**<br>🟢 `[M5-A 可并行]` | `S40` | 完成 Steam Direct $100 注册费、W-8BEN 税务与银行收款审核、年龄分级内容调查表、独立托管隐私政策 URL、EULA 协议，以及全部商用音频/字体授权文件归档。 | Steamworks 后台全部合规审核项显示绿色通过。 |
| **`S46`** | **打包 Act 1 免费试玩 Demo**<br>🔴 `[串行]` | `S41–S45` | 构建独立 Demo 包：开放 **3 台初始机甲 + Act 1 完整分支图（含残影精英与镇岳·残剑）+ Risk 0–1 + 2 人联机共斗 + Act 1 Boss Rush + 三语**，锁死 Act 2–4 内容并保留完整存档继承至正式版。 | Demo 无法通过任何路径进入 Act 2，且测试存档可被 1.0 包体无损读取。 |
| **`S47`** | **Steam Deck 真机适配与 Demo 上线**<br>🔴 `[串行]` | `S46` | 在 Steam Deck `1280×800` 真机走查全流程（零键盘、无 UI 裁切、字号清晰、稳定 `≥ 40fps`），提审 Valve 并在 Next Fest 前预热上线 Demo。 | 通过 Steam Demo 审核并正式开放下载。 |
| **`S48`** | **★ 参加 Steam 新品节（Next Fest）**<br>🔴 `[商业闸门]` | `S47` | 参展新品节并开启直播/社区反馈收集，连续 7 天监控 `S44` 遥测与愿望单增长。 | **Demo 量化验证**：中位时长 `≥ 25 分钟`、第 2 局开启率 `≥ 45%`、首通率 `35%–65%`、崩溃率 `< 1%`。 |

---

### 阶段 M6：1.0 终局调优与全球同步发售（`S49`–`S52` · 5–7.5 有效人周）

| 步序 | 标题 & 串并行 | 前置 | 具体执行动作（文件 / 模块 / 方法） | 验收标准 |
| --- | --- | --- | --- | --- |
| **`S49`** | **根据 Demo 遥测修复卡点与平衡**<br>🔴 `[串行]` | `S48` | 分析新品节遥测：修复前 15 分钟异常流失点、调整玩家普遍卡死 Boss 的前摇宽容度或某条弱势流派触发数值。 | 重点卡点指标在热修小包中出现明显改善。 |
| **`S50`** | **1.0 全量发版终极回归**<br>🟢 `[可与 S49 后期并行]` | `S48` | 运行全套自动化测试 + `npm run sim:balance` 终检；三语人工全屏走查（含 16 个事件与结局页）；测试 **Demo 存档无缝继承至 1.0 正式版**；Steam Deck 40fps 终检。 | 全检查 0 阻塞缺陷，RC 候选版冻结。 |
| **`S51`** | **SteamPipe 传包与正式版终审**<br>🔴 `[串行]` | `S49, S50` | 通过 SteamPipe 上传 1.0 Release Candidate（Windows + Linux/Proton 验证包），提交 Valve 审核，配置国区 ¥48–58 / 海外 $12.99–$14.99 定价与首发 10% 折扣。 | Valve 构建审核通过，准备发售按钮就绪。 |
| **`S52`** | **★ 1.0 完整版全球同步发售**<br>🔴 `[里程碑]` | `S51` | 点击发售！前 72 小时值守崩溃遥测与 Steam 讨论区，快速响应 Day-1/Week-1 极小概率兼容或平衡热修。 | 首发崩溃率 `< 0.5%`，首周好评率冲刺 `≥ 85%`。 |

---

## 四、关键路径（Critical Path）与执行建议

- **绝对不可压缩的串行关键路径（共 19 步）**：
  `S04 → S05 → S06 → S07 → S13 → S18 → S19 → S21 → S22(切片盲测) → S26/S27 → S33 → S34 → S41 → S46 → S47 → S48(新品节) → S49 → S51 → S52`
- **最关键的执行节奏**：
  1. **M0–M2（`S01`–`S22`，共 22 步，约 9–11.5 有效人周）** 是整个项目的“试金石”。只要把前 22 步扎扎实实跑通并过 5 人盲测，后面 30 步（M3–M6）全是确定性很强的工业化量产与集成，几乎没有架构推翻风险。
  2. 如果目前是单人或小团队起步，**第一步只需盯着 `S01`、`S02`、`S03` 这三个互相完全独立的 M0 探针**（完全可并行开干，3–5 天就能给出全部书面答案）。
