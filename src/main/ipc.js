// Модуль IPC обработчиков для главного процесса Electron
const { ipcMain, app } = require('electron');
const providerManager = require('../providers/index');
const { getValidCached, getStaleCached, setCache, clearCache } = require('./cache');
const path = require('path');
const { isPublicHttpsUrl } = require('../shared/stream-url');
const { loadUserData, scheduleSaveUserData, flushPendingUserData } = require('./user-storage');

const INDEX_FILE_URL = path.join(__dirname, '..', '..', 'index.html');

// Проверка отправителя: только локальный index.html главного окна.
// senderFrame может отсутствовать у старых/тестовых вызовов — тогда тоже отказ.
function assertSender(event) {
  const url = event && event.senderFrame && event.senderFrame.url;
  if (typeof url !== 'string' || !url.startsWith('file://') || !url.includes('index.html')) {
    throw new Error('Доступ запрещён: отправитель не является локальным интерфейсом');
  }
}

function fail(err) {
  const message = err && err.message ? String(err.message) : String(err);
  return { success: false, error: message };
}

function requireString(value, field) {
  if (typeof value !== 'string') throw new Error(`Поле «${field}» должно быть строкой`);
  return value;
}

function requireProviderId(value) {
  if (value !== null && value !== undefined && typeof value !== 'string') {
    throw new Error('Идентификатор провайдера должен быть строкой');
  }
  return value;
}

function requirePage(value) {
  const page = value === undefined ? 1 : value;
  if (!Number.isInteger(page) || page < 1) throw new Error('Номер страницы должен быть положительным целым числом');
  return page;
}

// Регистрация handler с assertSender + единый формат ошибок {success:false,error}.
function handle(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      assertSender(event);
      return await fn(...args);
    } catch (err) {
      return fail(err);
    }
  });
}

function tagItems(items, providerId) {
  if (!Array.isArray(items)) return items;
  for (const item of items) {
    if (item && typeof item === 'object' && !item.providerId) item.providerId = providerId;
  }
  return items;
}
const mp4Proxy = require('./mp4-proxy');
const updater = require('./updater');

function registerIpcHandlers() {
  // Сбросить отложенную запись пользовательских данных при выходе, чтобы дебаунс ничего не терял
  app.once('before-quit', () => {
    flushPendingUserData();
  });
  // Управление провайдерами
  handle('get-providers', async () => {
    return { success: true, providers: providerManager.getAvailableProviders() };
  });

  handle('set-provider', async (providerId) => {
    providerManager.setProvider(requireString(providerId, 'providerId'));
    return { success: true, current: providerId };
  });

  // Очистка кэша
  handle('clear-cache', async () => {
    clearCache();
    return { success: true };
  });

  // Пользовательские данные (Избранное, История, Прогресс)
  handle('get-user-data', async () => {
    return { success: true, data: loadUserData() };
  });

  handle('save-user-data', async (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('Данные пользователя должны быть объектом');
    }
    // Дебаунс в main-процессе: частые сохранения прогресса сливаются в одну запись на диск
    return { success: scheduleSaveUserData(data) };
  });

  // Каталог
  handle('fetch-catalog', async (category, page, providerId) => {
    const cat = category === undefined ? 'all' : requireString(category, 'category');
    const pg = requirePage(page);
    const provider = providerManager.getProvider(requireProviderId(providerId));
    const cacheKey = `catalog_${provider.id}_${cat}_p${pg}`;

    const validCached = getValidCached(cacheKey);
    if (validCached) return { success: true, items: validCached };

    try {
      const items = tagItems(await provider.getCatalog(cat, pg), provider.id);
      setCache(cacheKey, items, 'catalog');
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
  handle('search-dramas', async (query, providerId) => {
    const q = requireString(query, 'query');
    const provider = providerManager.getProvider(requireProviderId(providerId));
    const cacheKey = `search_${provider.id}_${q.toLowerCase()}`;

    const validCached = getValidCached(cacheKey);
    if (validCached) return { success: true, items: validCached };

    try {
      const items = tagItems(await provider.search(q), provider.id);
      setCache(cacheKey, items, 'search');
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
  handle('fetch-actor-dramas', async (actorUrl, providerId) => {
    const url = requireString(actorUrl, 'actorUrl');
    const provider = providerManager.getProvider(requireProviderId(providerId));
    const cacheKey = `actor_${provider.id}_${url}`;

    const validCached = getValidCached(cacheKey);
    if (validCached) return { success: true, items: validCached.items, actorName: validCached.actorName };

    try {
      const result = await provider.getActorDramas(url);
      tagItems(result && result.items, provider.id);
      setCache(cacheKey, result, 'actor');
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
  handle('fetch-details', async (url, providerId) => {
    const targetUrl = requireString(url, 'url');
    requireProviderId(providerId);
    // providerId из элемента/подсказки → hostname URL → текущий провайдер (без url.includes)
    const provider = providerManager.resolveProviderForUrl(targetUrl, providerId);

    const cacheKey = `details_${provider.id}_${targetUrl}`;
    const validCached = getValidCached(cacheKey);
    if (validCached) return validCached;

    try {
      const result = await provider.getDetails(targetUrl);
      if (result && result.success) {
        result.providerId = provider.id;
        tagItems(result.episodes, provider.id);
        tagItems(result.similar, provider.id);
        setCache(cacheKey, result, 'details');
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
  handle('fetch-stream', async (episodePayload, providerId) => {
    if (!episodePayload || (typeof episodePayload !== 'object' && typeof episodePayload !== 'string')) {
      throw new Error('Некорректные данные серии');
    }
    const targetProviderId = (typeof episodePayload === 'object' && episodePayload.providerId) || providerId;
    const provider = providerManager.getProvider(requireProviderId(targetProviderId));
    const streamUrl = await provider.getStream(episodePayload);
    if (!isPublicHttpsUrl(streamUrl)) {
      return { success: false, error: 'Недопустимый URL видеопотока' };
    }
    return { success: true, videoUrl: streamUrl };
  });

  // Многопоточный прокси для прямых видеопотоков (MP4 и др.)
  handle('start-mp4-proxy', async (opts) => {
    if (!opts || typeof opts !== 'object') throw new Error('Некорректные параметры прокси');
    const { streamUrl, concurrency, fullSeriesMode } = opts;
    if (!isPublicHttpsUrl(streamUrl)) {
      return { success: false, supported: false, proxyUrl: streamUrl, error: 'Недопустимый URL видеопотока' };
    }
    const result = await mp4Proxy.createSession(streamUrl, concurrency, fullSeriesMode);
    return { success: true, ...result };
  });

  handle('get-mp4-proxy-progress', async (sessionId) => {
    if (sessionId !== undefined && typeof sessionId !== 'string') {
      throw new Error('Идентификатор сессии должен быть строкой');
    }
    return mp4Proxy.getProgress(sessionId);
  });

  handle('stop-mp4-proxy', async (sessionId) => {
    if (sessionId !== undefined && typeof sessionId !== 'string') {
      throw new Error('Идентификатор сессии должен быть строкой');
    }
    if (sessionId) {
      mp4Proxy.destroySession(sessionId);
    } else {
      mp4Proxy.stopAllSessions();
    }
    return { success: true };
  });

  // Получение версии приложения
  handle('get-app-version', async () => {
    return { success: true, version: app.getVersion() };
  });

  // Автообновление (electron-updater)
  handle('check-for-updates', async () => updater.checkForUpdates(true));
  handle('quit-and-install-update', async () => updater.quitAndInstall());
  handle('get-update-status', async () => updater.getLastStatus());

  // Интерактивное решение капчи / проверки DoramyClub
  handle('doramyclub-solve-captcha', async () => {
    const provider = providerManager.getProvider('doramyclub');
    if (provider && typeof provider.openInteractiveBrowser === 'function') {
      await provider.openInteractiveBrowser();
      clearCache();
      return { success: true };
    }
    return { success: false, error: 'Provider not found' };
  });

  handle('doramyclub-import-cookie', async (cookieValue) => {
    const value = cookieValue && typeof cookieValue === 'object' ? cookieValue : requireString(cookieValue, 'cookie');
    const provider = providerManager.getProvider('doramyclub');
    if (provider && typeof provider.importCookieAndTest === 'function') {
      await provider.importCookieAndTest(value);
      clearCache();
      return { success: true };
    }
    return { success: false, error: 'Provider not found' };
  });

  handle('doramyclub-open-external', async () => {
    const provider = providerManager.getProvider('doramyclub');
    if (provider && typeof provider.openExternalBrowser === 'function') {
      return await provider.openExternalBrowser();
    }
    return { success: false, error: 'Provider not found' };
  });
}

module.exports = { registerIpcHandlers, assertSender, isPublicHttpsUrl, INDEX_FILE_URL };
