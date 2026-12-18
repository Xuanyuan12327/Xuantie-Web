/**
 * Electron 主进程入口（S02 Spike / S41 桌面封装基础）。
 * 启用独立显卡优先、无边框/全屏切换与 Steamworks Bridge IPC。
 */
const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, ipcMain } = require('electron');
const { createSteamworksBridge, atomicWriteFile, readFileSafe } = require('./steamworks-bridge.cjs');

// Pitfall #1 fix: in-process GPU + electronEnableSteamOverlay MUST execute at top-level before app.whenReady()
// so Steam's Shift+Tab Overlay hooks Chromium's GPU process reliably.
app.commandLine.appendSwitch('in-process-gpu');
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('enable-webgl2-compute-context');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

const steamBridge = createSteamworksBridge(Number(process.env.STEAM_APP_ID || 480));
steamBridge.enableElectronOverlay();
// Pitfall #2 fix: initialize Steamworks before BrowserWindow creation and pump runCallbacks() periodically.
steamBridge.init();
const callbackPumpTimer = setInterval(() => {
  steamBridge.runCallbacks();
}, 1000);
if (typeof callbackPumpTimer.unref === 'function') callbackPumpTimer.unref();

let mainWindow = null;

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#090b10',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  const devUrl = process.env.XUANTIE_DEV_URL;
  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else if (fs.existsSync(distIndex)) {
    mainWindow.loadFile(distIndex);
  } else {
    mainWindow.loadURL('data:text/html,<h2>dist/index.html not found. Run npm run build first.</h2>');
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('desktop:toggleFullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

ipcMain.handle('desktop:setBorderless', (_ev, borderless) => {
  if (!mainWindow) return false;
  mainWindow.setFullScreen(Boolean(borderless));
  return mainWindow.isFullScreen();
});

let currentFpsCap = 60;
ipcMain.handle('desktop:setFpsCap', (_ev, fps) => {
  // Pitfall #3 fix: never rely on non-functional webContents.setFrameRate() on visible windows;
  // store normalized cap and let renderer RenderPipeline pace rAF frames precisely.
  const clean = Math.max(0, Math.min(240, Math.round(Number(fps) || 0)));
  currentFpsCap = clean;
  return currentFpsCap;
});

ipcMain.handle('desktop:atomicSaveProfile', (_ev, json) => {
  try {
    const profilePath = path.join(app.getPath('userData'), 'profile.json');
    return atomicWriteFile(profilePath, String(json));
  } catch {
    return false;
  }
});

ipcMain.handle('desktop:readProfile', () => {
  try {
    const profilePath = path.join(app.getPath('userData'), 'profile.json');
    return readFileSafe(profilePath);
  } catch {
    return null;
  }
});

ipcMain.handle('steam:status', () => steamBridge.getStatus());
ipcMain.handle('steam:showGamepadTextInput', (_ev, desc, existing) => steamBridge.showGamepadTextInput(desc, existing));
ipcMain.handle('steam:isSteamRunningOnSteamDeck', () => steamBridge.isSteamRunningOnSteamDeck());
ipcMain.handle('steam:cloudRead', (_ev, name) => steamBridge.cloudRead(name));
ipcMain.handle('steam:cloudWrite', (_ev, name, content) => steamBridge.cloudWrite(name, content));
ipcMain.handle('steam:cloudDelete', (_ev, name) => steamBridge.cloudDelete(name));
ipcMain.handle('steam:activateAchievement', (_ev, id) => steamBridge.activateAchievement(id));
ipcMain.handle('steam:isAchievementActivated', (_ev, id) => steamBridge.isAchievementActivated(id));
ipcMain.handle('steam:uploadLeaderboardScore', (_ev, board, score, details) =>
  steamBridge.uploadLeaderboardScore(board, score, details),
);
ipcMain.handle('steam:downloadLeaderboardScores', (_ev, board, count) =>
  steamBridge.downloadLeaderboardScores(board, count),
);
ipcMain.handle('steam:createLobby', (_ev, maxMembers) => steamBridge.createLobby(maxMembers));
ipcMain.handle('steam:joinLobby', (_ev, lobbyId) => steamBridge.joinLobby(lobbyId));
ipcMain.handle('steam:inviteFriendToLobby', (_ev, lobbyId) => steamBridge.inviteFriendToLobby(lobbyId));
ipcMain.handle('steam:sendP2P', (_ev, steamId, payload) => steamBridge.sendP2P(steamId, payload));
ipcMain.handle('steam:pollP2P', () => steamBridge.pollP2P());

app.whenReady().then(() => {
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('before-quit', () => {
  clearInterval(callbackPumpTimer);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
