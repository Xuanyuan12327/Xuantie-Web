/**
 * Steamworks.js 统一封装、Electron Overlay 启用、回调泵与原子写盘（M4-02）。
 * 当未安装 steamworks.js 原生二进制或未登录 Steam 客户端时，优雅降级并输出结构化诊断。
 */
const fs = require('node:fs');
const path = require('node:path');

function atomicWriteFile(filePath, content) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, String(content), 'utf8');
  fs.renameSync(tmpPath, filePath);
  return true;
}

function readFileSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return null;
  }
}

function createSteamworksBridge(appId = 480) {
  let sw = null;
  let client = null;
  let initError = null;
  let moduleAvailable = false;

  function enableElectronOverlay() {
    try {
      sw = sw || require('steamworks.js');
      moduleAvailable = true;
      if (typeof sw.electronEnableSteamOverlay === 'function') {
        sw.electronEnableSteamOverlay();
        return { ok: true };
      }
      return { ok: false, reason: 'electronEnableSteamOverlay_not_exposed' };
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
  }

  function init() {
    try {
      sw = sw || require('steamworks.js');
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

  function runCallbacks() {
    try {
      if (typeof client?.runCallbacks === 'function') {
        client.runCallbacks();
        return true;
      }
      if (typeof sw?.runCallbacks === 'function') {
        sw.runCallbacks();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  function isSteamRunningOnSteamDeck() {
    try {
      return Boolean(client?.utils?.isSteamRunningOnSteamDeck?.());
    } catch {
      return false;
    }
  }

  function showGamepadTextInput(description = 'Input', existingText = '') {
    if (!client?.utils?.showGamepadTextInput) {
      return { available: false, submitted: false, text: String(existingText ?? '') };
    }
    try {
      const res = client.utils.showGamepadTextInput(0, 0, String(description), 128, String(existingText ?? ''));
      if (typeof res === 'string') return { available: true, submitted: true, text: res };
      return {
        available: true,
        submitted: Boolean(res?.submitted),
        text: typeof res?.text === 'string' ? res.text : String(existingText ?? ''),
      };
    } catch (err) {
      return { available: false, submitted: false, text: String(existingText ?? ''), reason: String(err) };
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
    enableElectronOverlay,
    init,
    runCallbacks,
    isSteamRunningOnSteamDeck,
    showGamepadTextInput,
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

module.exports = { createSteamworksBridge, atomicWriteFile, readFileSafe };
