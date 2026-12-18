# M0 `S04` 架构定案单（`m0-lock` 基线）

> 日期：2026-12-18 · 依据：[M0_CAMERA_EVALUATION.md](file:///d:/trae-work/steel_arena/web/docs/M0_CAMERA_EVALUATION.md)、[M0_STEAMWORKS_SPIKE.md](file:///d:/trae-work/steel_arena/web/docs/M0_STEAMWORKS_SPIKE.md)、[artifacts/balance-baseline.json](file:///d:/trae-work/steel_arena/web/artifacts/balance-baseline.json)

## 1. 视角体系定案
- **1.0 主力视角**：第三人称越肩动作视角（[ThirdPersonActionController.ts](file:///d:/trae-work/steel_arena/web/src/camera/ThirdPersonActionController.ts)）作为 PvE / 双人共斗 / Boss 战推荐视角；弹簧臂最短回弹 `1.2m`、标准臂长 `4.8m`、右偏 `+0.95m`、FOV `64°`。
- **三档切换**：保留 `KeyV` 在 `fp` ↔ `tps` ↔ `arena` 之间切换（当前在 `S10` 前维持既有默认以兼容基线测试，`S10` 固化模式感知默认视角）。
- **人工盲测标记**：`[MARKED: S01 真人 3–5 人盲测录屏统计待实机补充]`。

## 2. Steamworks 与联机通道定案
- **主方案**：Electron + `steamworks.js`（Cloud / Achievements / Leaderboards / Steam Lobby + Networking Sockets SDR P2P）。
- **永久保留备选 B**：Steam Lobby 换信令 + 既有 WebRTC DataChannel + 商用 TURN 中继（桥接层 [electron/steamworks-bridge.cjs](file:///d:/trae-work/steel_arena/web/electron/steamworks-bridge.cjs) 已内置降级路由）。
- **实网验证标记**：`[MARKED: S02 AppID 480 真 Steam 客户端 5 项 API 实测待安装原生包与登录 Steam 后补跑]`。

## 3. 平衡跑批基线（S03）
- 已接通 `npm run sim:balance`（21 场 7 机轮转，耗时 `2774.7ms`，基线哈希 `35c8a065`）。
- 7 机初始胜率区间：`dash 16.7%` ~ `anvil 83.3%`，作为 M1–M3 平衡调优锚点。

## 4. M1 拆解与版本边界锁定
- **版本号**：`S07` 统一切至 `SIM_VERSION = 4`、`NET_PROTOCOL_VERSION = 4`、`REPLAY_PROTOCOL_VERSION = 3`；旧 v2 回放通过 `LegacyReplayV2` 友好拦截。
- **`battle.ts` 拆解**：`S05` 剥离 `TrainingRunner.ts`、`PvERunner.ts`、`SnapshotCodec.ts`；`S06` 泛化为 `actors[] + team + role`，并保留 `get fighters(): [Fighter, Fighter]` 兼容层确保 349 项单测零回退。
- **Git Tag 标记**：`[MARKED: 待用户确认工作区未提交基线后手动执行 git tag m0-lock]`。
