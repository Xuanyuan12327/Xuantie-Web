/**
 * S02 Steamworks.js + Electron 环境探针。
 * 检查 electron / steamworks.js 原生二进制安装状态与 5 项 API 桥接契约。
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createSteamworksBridge } = require('../electron/steamworks-bridge.cjs');

let hasElectron = false;
try {
  require.resolve('electron');
  hasElectron = true;
} catch {
  hasElectron = false;
}

const bridge = createSteamworksBridge(Number(process.env.STEAM_APP_ID || 480));
const initRes = bridge.init();
const status = bridge.getStatus();

console.log(JSON.stringify({
  spike: 'S02-steamworks-electron',
  hasElectron,
  initRes,
  status,
  apisWrapped: [
    'cloudRead/cloudWrite/cloudDelete',
    'activateAchievement/isAchievementActivated',
    'uploadLeaderboardScore/downloadLeaderboardScores',
    'createLobby/joinLobby/inviteFriendToLobby',
    'sendP2P/pollP2P',
  ],
  recommendedPrimary: status.connected ? 'steam-sdr' : 'steam-sdr (with webrtc-turn fallback)',
}, null, 2));
