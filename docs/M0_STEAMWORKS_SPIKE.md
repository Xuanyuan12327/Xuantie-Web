# M0 `S02` `steamworks.js` + Electron 最小 Spike 评估单

> 生成日期：2026-12-18 · 关联代码：[electron/main.cjs](file:///d:/trae-work/steel_arena/web/electron/main.cjs) / [electron/preload.cjs](file:///d:/trae-work/steel_arena/web/electron/preload.cjs) / [electron/steamworks-bridge.cjs](file:///d:/trae-work/steel_arena/web/electron/steamworks-bridge.cjs) / [scripts/spike-steamworks.mjs](file:///d:/trae-work/steel_arena/web/scripts/spike-steamworks.mjs)

## 1. 探针结构与已验证项

1. **Electron 主进程与安全预加载桥**：已建立 `electron/main.cjs` 与 `electron/preload.cjs`，挂载独立显卡优先开关（`force_high_performance_gpu`）、全屏/无边框切换与 `window.xuantieDesktop.steam` IPC。
2. **5 项 Steamworks API 桥接封装完成**：
   - **Cloud 读写删**：`cloudRead` / `cloudWrite` / `cloudDelete`
   - **成就解锁与查询**：`activateAchievement` / `isAchievementActivated`
   - **Leaderboards 上传/读取**：`uploadLeaderboardScore` / `downloadLeaderboardScores`
   - **Steam Lobby 创建/加入/好友邀请**：`createLobby` / `joinLobby` / `inviteFriendToLobby`
   - **Networking Sockets (SDR) P2P 收发**：`sendP2P` / `pollP2P`
3. **优雅降级通道（Fallback B）**：当本机无 `steamworks.js` 原生二进制或未运行 Steam 客户端时，桥接层自动输出 `{ available: false, fallback: 'webrtc-turn' }`，与现有 WebRTC DataChannel 零冲突。

## 2. 架构选型结论

- **主通道**：采用 `steamworks.js` 驱动 Cloud / Achievements / Leaderboards / Lobby + Networking Sockets (SDR) P2P。
- **永久保留备选 B**：Steam Lobby 换房间元数据/信令 + WebRTC DataChannel + 商用 TURN 中继（当某地区 SDR 握手受限时即时回落，不阻塞国内/海外联机）。

## 3. 外部环境实测标记

- `[MARKED: 需在本机登录 Steam 客户端并安装 electron + steamworks.js 原生二进制后实测 5 项 API]`：当前工作区 `package.json` 尚未安装 `electron` 与 `steamworks.js` 原生依赖（按规划在 `S41`/`S43` 桌面封装阶段引入正式依赖），故 AppID `480` 实网调用结果待有 Steam 客户端环境时补跑 `node scripts/spike-steamworks.mjs` 验证。
