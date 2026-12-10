const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getProviders: () => ipcRenderer.invoke('get-providers'),
  setProvider: (providerId) => ipcRenderer.invoke('set-provider', providerId),
  fetchCatalog: (category, page, providerId) => ipcRenderer.invoke('fetch-catalog', category, page, providerId),
  fetchDetails: (url, providerId) => ipcRenderer.invoke('fetch-details', url, providerId),
  fetchStream: (episodePayload, providerId) => ipcRenderer.invoke('fetch-stream', episodePayload, providerId),
  searchDramas: (query, providerId) => ipcRenderer.invoke('search-dramas', query, providerId),
  fetchActorDramas: (url, providerId) => ipcRenderer.invoke('fetch-actor-dramas', url, providerId),
  clearCache: () => ipcRenderer.invoke('clear-cache'),
  getUserData: () => ipcRenderer.invoke('get-user-data'),
  saveUserData: (data) => ipcRenderer.invoke('save-user-data', data),
  startMp4Proxy: (opts) => ipcRenderer.invoke('start-mp4-proxy', opts),
  getMp4ProxyProgress: (sessionId) => ipcRenderer.invoke('get-mp4-proxy-progress', sessionId),
  stopMp4Proxy: (sessionId) => ipcRenderer.invoke('stop-mp4-proxy', sessionId),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  solveDoramyCaptcha: () => ipcRenderer.invoke('doramyclub-solve-captcha'),
  importDoramyCookie: (cookieValue) => ipcRenderer.invoke('doramyclub-import-cookie', cookieValue),
  openExternalBrowser: () => ipcRenderer.invoke('doramyclub-open-external'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('quit-and-install-update'),
  getUpdateStatus: () => ipcRenderer.invoke('get-update-status'),
  onUpdateStatus: (callback) => {
    const listener = (_event, status) => callback(status);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  },
});
