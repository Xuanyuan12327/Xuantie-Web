const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('xuantieDesktop', {
  isDesktop: true,
  toggleFullscreen: () => ipcRenderer.invoke('desktop:toggleFullscreen'),
  setBorderless: (enabled) => ipcRenderer.invoke('desktop:setBorderless', enabled),
  setFpsCap: (fps) => ipcRenderer.invoke('desktop:setFpsCap', fps),
  atomicSaveProfile: (json) => ipcRenderer.invoke('desktop:atomicSaveProfile', json),
  readProfile: () => ipcRenderer.invoke('desktop:readProfile'),
  steam: {
    status: () => ipcRenderer.invoke('steam:status'),
    showGamepadTextInput: (desc, existing) => ipcRenderer.invoke('steam:showGamepadTextInput', desc, existing),
    isSteamRunningOnSteamDeck: () => ipcRenderer.invoke('steam:isSteamRunningOnSteamDeck'),
    cloudRead: (name) => ipcRenderer.invoke('steam:cloudRead', name),
    cloudWrite: (name, content) => ipcRenderer.invoke('steam:cloudWrite', name, content),
    cloudDelete: (name) => ipcRenderer.invoke('steam:cloudDelete', name),
    activateAchievement: (id) => ipcRenderer.invoke('steam:activateAchievement', id),
    isAchievementActivated: (id) => ipcRenderer.invoke('steam:isAchievementActivated', id),
    uploadLeaderboardScore: (board, score, details) =>
      ipcRenderer.invoke('steam:uploadLeaderboardScore', board, score, details),
    downloadLeaderboardScores: (board, count) =>
      ipcRenderer.invoke('steam:downloadLeaderboardScores', board, count),
    createLobby: (maxMembers) => ipcRenderer.invoke('steam:createLobby', maxMembers),
    joinLobby: (lobbyId) => ipcRenderer.invoke('steam:joinLobby', lobbyId),
    inviteFriendToLobby: (lobbyId) => ipcRenderer.invoke('steam:inviteFriendToLobby', lobbyId),
    sendP2P: (steamId, payload) => ipcRenderer.invoke('steam:sendP2P', steamId, payload),
    pollP2P: () => ipcRenderer.invoke('steam:pollP2P'),
  },
});
