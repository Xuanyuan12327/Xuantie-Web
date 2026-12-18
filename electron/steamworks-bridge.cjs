/**
 * Steamworks.js 统一封装与 Fallback B（WebRTC + TURN）探针桥接。
 * 当未安装 steamworks.js 原生二进制或未登录 Steam 客户端时，优雅降级并输出结构化诊断。
 */
function createSteamworksBridge(appId = 480) {
  let client = null;
  let initError = null;
  let moduleAvailable = false;

  function init() {
    try {
      const sw = require('steamworks.js');
      moduleAvailable = true;
      client = sw.init(appId);
      initError = null;
      return { ok: true, appId, steamId: client?.localplayer?.getSteamId?.()?.steamId64 ?? null };
    } catch (err) {
      initError = err instanceof Error ? err.message : String(err);
      client = null;
      return { ok: false, appId, error: initError, fallback: 'webrtc-turn' };
    }
  }

  function unavailable(api) {
    return {
      available: false,
      api,
      appId,
      moduleAvailable,
      fallback: 'webrtc-turn',
      reason: initError || 'steamworks_not_initialized',
    };
  }

  function getStatus() {
    return {
      appId,
      moduleAvailable,
      connected: Boolean(client),
      transport: client?.networking ? 'steam-sdr' : 'webrtc-turn',
      initError,
    };
  }

  function cloudRead(name) {
    if (!client?.cloud) return unavailable('cloudRead');
    try {
      const exists = client.cloud.fileExists(name);
      return { available: true, exists, data: exists ? client.cloud.readFile(name) : null };
    } catch (err) {
      return { available: false, api: 'cloudRead', reason: String(err) };
    }
  }

  function cloudWrite(name, content) {
    if (!client?.cloud) return unavailable('cloudWrite');
    try {
      const ok = client.cloud.writeFile(name, String(content));
      return { available: true, ok: Boolean(ok) };
    } catch (err) {
      return { available: false, api: 'cloudWrite', reason: String(err) };
    }
  }

  function cloudDelete(name) {
    if (!client?.cloud) return unavailable('cloudDelete');
    try {
      return { available: true, ok: Boolean(client.cloud.deleteFile(name)) };
    } catch (err) {
      return { available: false, api: 'cloudDelete', reason: String(err) };
    }
  }

  function activateAchievement(id) {
    if (!client?.achievement) return unavailable('activateAchievement');
    try {
      return { available: true, ok: Boolean(client.achievement.activate(id)) };
    } catch (err) {
      return { available: false, api: 'activateAchievement', reason: String(err) };
    }
  }

  function isAchievementActivated(id) {
    if (!client?.achievement) return unavailable('isAchievementActivated');
    try {
      return { available: true, unlocked: Boolean(client.achievement.isActivated(id)) };
    } catch (err) {
      return { available: false, api: 'isAchievementActivated', reason: String(err) };
    }
  }

  async function uploadLeaderboardScore(board, score, details = []) {
    if (!client?.leaderboard) return unavailable('uploadLeaderboardScore');
    try {
      const lb = await client.leaderboard.findOrCreateLeaderboard(board);
      const res = await lb.uploadScore(score, details);
      return { available: true, result: res };
    } catch (err) {
      return { available: false, api: 'uploadLeaderboardScore', reason: String(err) };
    }
  }

  async function downloadLeaderboardScores(board, count = 20) {
    if (!client?.leaderboard) return unavailable('downloadLeaderboardScores');
    try {
      const lb = await client.leaderboard.findLeaderboard(board);
      const entries = lb ? await lb.downloadScores('Global', 1, count) : [];
      return { available: true, entries };
    } catch (err) {
      return { available: false, api: 'downloadLeaderboardScores', reason: String(err) };
    }
  }

  async function createLobby(maxMembers = 2) {
    if (!client?.matchmaking) return unavailable('createLobby');
    try {
      const lobby = await client.matchmaking.createLobby(1, maxMembers);
      return { available: true, lobbyId: lobby.id };
    } catch (err) {
      return { available: false, api: 'createLobby', reason: String(err) };
    }
  }

  async function joinLobby(lobbyId) {
    if (!client?.matchmaking) return unavailable('joinLobby');
    try {
      const lobby = await client.matchmaking.joinLobby(lobbyId);
      return { available: true, lobbyId: lobby.id };
    } catch (err) {
      return { available: false, api: 'joinLobby', reason: String(err) };
    }
  }

  function inviteFriendToLobby(lobbyId) {
    if (!client?.overlay) return unavailable('inviteFriendToLobby');
    try {
      client.overlay.activateInviteDialog(lobbyId);
      return { available: true, ok: true };
    } catch (err) {
      return { available: false, api: 'inviteFriendToLobby', reason: String(err) };
    }
  }

  function sendP2P(steamId, payload) {
    if (!client?.networking) return unavailable('sendP2P');
    try {
      const buf = Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload), 'utf8');
      const ok = client.networking.sendP2PPacket(steamId, buf, 2, 0);
      return { available: true, ok: Boolean(ok) };
    } catch (err) {
      return { available: false, api: 'sendP2P', reason: String(err) };
    }
  }

  function pollP2P() {
    if (!client?.networking) return unavailable('pollP2P');
    try {
      const packets = [];
      while (client.networking.isP2PPacketAvailable(0)) {
        const pkt = client.networking.readP2PPacket(0);
        if (pkt) packets.push({ from: pkt.steamId, data: pkt.data.toString('utf8') });
      }
      return { available: true, packets };
    } catch (err) {
      return { available: false, api: 'pollP2P', reason: String(err) };
    }
  }

  return {
    init,
    getStatus,
    cloudRead,
    cloudWrite,
    cloudDelete,
    activateAchievement,
    isAchievementActivated,
    uploadLeaderboardScore,
    downloadLeaderboardScores,
    createLobby,
    joinLobby,
    inviteFriendToLobby,
    sendP2P,
    pollP2P,
  };
}

module.exports = { createSteamworksBridge };
