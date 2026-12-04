// Модуль IPC обработчиков для главного процесса Electron
const { ipcMain, app } = require('electron');
const providerManager = require('../providers/index');
const { getValidCached, getStaleCached, setCache, clearCache } = require('./cache');
const { loadUserData, saveUserData } = require('./user-storage');
const mp4Proxy = require('./mp4-proxy');

function registerIpcHandlers() {
  // Управление провайдерами
  ipcMain.handle('get-providers', async () => {
    return { success: true, providers: providerManager.getAvailableProviders() };
  });

  ipcMain.handle('set-provider', async (event, providerId) => {
    try {
      providerManager.setProvider(providerId);
      return { success: true, current: providerId };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Очистка кэша
  ipcMain.handle('clear-cache', async () => {
    try {
      clearCache();
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Пользовательские данные (Избранное, История, Прогресс)
  ipcMain.handle('get-user-data', async () => {
    try {
      const data = loadUserData();
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('save-user-data', async (event, data) => {
    try {
      const success = saveUserData(data);
      return { success };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Каталог
  ipcMain.handle('fetch-catalog', async (event, category = 'all', page = 1, providerId = null) => {
    const provider = providerManager.getProvider(providerId);
    const cacheKey = `catalog_${provider.id}_${category}_p${page}`;

    const validCached = getValidCached(cacheKey);
    if (validCached) return { success: true, items: validCached };

    try {
      const items = await provider.getCatalog(category, page);
      setCache(cacheKey, items);
      return { success: true, items };
    } catch (err) {
      console.warn(`[Cache Fallback] Ошибка загрузки каталога для ${provider.id}:`, err.message);
      const staleData = getStaleCached(cacheKey);
      if (staleData) {
        return { success: true, items: staleData, fromCache: true };
      }
      return { success: false, error: err.message };
    }
  });

  // Поиск
  ipcMain.handle('search-dramas', async (event, query, providerId = null) => {
    const provider = providerManager.getProvider(providerId);
    const cacheKey = `search_${provider.id}_${query.toLowerCase()}`;

    const validCached = getValidCached(cacheKey);
    if (validCached) return { success: true, items: validCached };

    try {
      const items = await provider.search(query);
      setCache(cacheKey, items);
      return { success: true, items };
    } catch (err) {
      console.warn(`[Cache Fallback] Ошибка поиска для ${provider.id}:`, err.message);
      const staleData = getStaleCached(cacheKey);
      if (staleData) {
        return { success: true, items: staleData, fromCache: true };
      }
      return { success: false, error: err.message };
    }
  });

  // Дорамы по актеру
  ipcMain.handle('fetch-actor-dramas', async (event, actorUrl, providerId = null) => {
    const provider = providerManager.getProvider(providerId);
    const cacheKey = `actor_${provider.id}_${actorUrl}`;

    const validCached = getValidCached(cacheKey);
    if (validCached) return { success: true, items: validCached.items, actorName: validCached.actorName };

    try {
      const result = await provider.getActorDramas(actorUrl);
      setCache(cacheKey, result);
      return { success: true, items: result.items, actorName: result.actorName };
    } catch (err) {
      console.warn(`[Cache Fallback] Ошибка загрузки актера для ${provider.id}:`, err.message);
      const staleData = getStaleCached(cacheKey);
      if (staleData) {
        return { success: true, items: staleData.items, actorName: staleData.actorName, fromCache: true };
      }
      return { success: false, error: err.message };
    }
  });

  // Детальная страница
  ipcMain.handle('fetch-details', async (event, url, providerId = null) => {
    let provider = null;
    if (url.includes('seasonvar.ru')) {
      provider = providerManager.getProvider('seasonvar');
    } else if (url.includes('kinogo.ec')) {
      provider = providerManager.getProvider('kinogo');
    } else if (url.includes('doramy.club')) {
      provider = providerManager.getProvider('doramyclub');
    } else if (url.includes('doramaland') || url.startsWith('/')) {
      provider = providerManager.getProvider('doramaland');
    } else {
      provider = providerManager.getProvider(providerId);
    }

    const cacheKey = `details_${provider.id}_${url}`;
    const validCached = getValidCached(cacheKey);
    if (validCached) return validCached;

    try {
      const result = await provider.getDetails(url);
      if (result && result.success) {
        result.providerId = provider.id;
        setCache(cacheKey, result);
      }
      return result;
    } catch (err) {
      console.warn(`[Cache Fallback] Ошибка загрузки деталей для ${provider.id}:`, err.message);
      const staleData = getStaleCached(cacheKey);
      if (staleData) {
        staleData.fromCache = true;
        return staleData;
      }
      return { success: false, error: err.message };
    }
  });

  // Получение потока видео
  ipcMain.handle('fetch-stream', async (event, episodePayload, providerId = null) => {
    try {
      const targetProviderId = episodePayload.providerId || providerId;
      const provider = providerManager.getProvider(targetProviderId);
      const streamUrl = await provider.getStream(episodePayload);
      return { success: true, videoUrl: streamUrl };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Многопоточный прокси для прямых видеопотоков (MP4 и др.)
  ipcMain.handle('start-mp4-proxy', async (event, { streamUrl, concurrency, fullSeriesMode }) => {
    try {
      const result = await mp4Proxy.createSession(streamUrl, concurrency, fullSeriesMode);
      return { success: true, ...result };
    } catch (err) {
      return { success: false, supported: false, proxyUrl: streamUrl, error: err.message };
    }
  });

  ipcMain.handle('get-mp4-proxy-progress', async (event, sessionId) => {
    return mp4Proxy.getProgress(sessionId);
  });

  ipcMain.handle('stop-mp4-proxy', async (event, sessionId) => {
    if (sessionId) {
      mp4Proxy.destroySession(sessionId);
    } else {
      mp4Proxy.stopAllSessions();
    }
    return { success: true };
  });

  // Получение версии приложения
  ipcMain.handle('get-app-version', async () => {
    return { success: true, version: app.getVersion() };
  });

  // Интерактивное решение капчи / проверки DoramyClub
  ipcMain.handle('doramyclub-solve-captcha', async () => {
    const provider = providerManager.getProvider('doramyclub');
    if (provider && typeof provider.openInteractiveBrowser === 'function') {
      await provider.openInteractiveBrowser();
      clearCache();
      return { success: true };
    }
    return { success: false, error: 'Provider not found' };
  });

  ipcMain.handle('doramyclub-import-cookie', async (event, cookieValue) => {
    try {
      const provider = providerManager.getProvider('doramyclub');
      if (provider && typeof provider.importCookieAndTest === 'function') {
        await provider.importCookieAndTest(cookieValue);
        clearCache();
        return { success: true };
      }
      return { success: false, error: 'Provider not found' };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  ipcMain.handle('doramyclub-open-external', async () => {
    const provider = providerManager.getProvider('doramyclub');
    if (provider && typeof provider.openExternalBrowser === 'function') {
      return await provider.openExternalBrowser();
    }
    return { success: false, error: 'Provider not found' };
  });
}

module.exports = { registerIpcHandlers };
