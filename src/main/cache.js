// Кэш в памяти: LRU с лимитом размера, TTL по типу данных и SWR-fallback (stale при ошибках сети).
// Раньше Map рос бесконечно и у всего был один TTL 10 минут.

const MAX_ENTRIES = 200;
const CACHE_TTL_MS = 10 * 60 * 1000; // общий дефолт

const CACHE_TTLS = {
  catalog: 10 * 60 * 1000, // каталог — 10 мин
  search: 5 * 60 * 1000, // поиск — 5 мин (результаты свежее)
  details: 30 * 60 * 1000, // детали меняются редко — 30 мин
  actor: 30 * 60 * 1000,
  default: CACHE_TTL_MS,
};

function ttlFor(kindOrMs) {
  if (typeof kindOrMs === 'number') return kindOrMs;
  if (typeof kindOrMs === 'string' && CACHE_TTLS[kindOrMs] !== undefined) return CACHE_TTLS[kindOrMs];
  if (kindOrMs && typeof kindOrMs === 'object') {
    if (typeof kindOrMs.ttlMs === 'number') return kindOrMs.ttlMs;
    if (kindOrMs.kind && CACHE_TTLS[kindOrMs.kind] !== undefined) return CACHE_TTLS[kindOrMs.kind];
  }
  return CACHE_TTL_MS;
}

function createCache(options = {}) {
  const maxEntries = options.maxEntries ?? MAX_ENTRIES;
  const now = options.now || (() => Date.now());
  const cache = new Map(); // Map сохраняет порядок вставки — используем как LRU (старейший первый)

  function touch(key, item) {
    cache.delete(key);
    cache.set(key, item);
  }

  function getValidCached(key) {
    const item = cache.get(key);
    if (!item) return null;
    if (now() > item.expires) return null;
    touch(key, item);
    return item.data;
  }

  function getStaleCached(key) {
    const item = cache.get(key);
    if (!item) return null;
    touch(key, item);
    return item.data;
  }

  function setCache(key, data, kindOrOptions) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, { data, expires: now() + ttlFor(kindOrOptions) });
    // Вытесняем наименее недавно использовавшиеся записи
    while (cache.size > maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  }

  function clearCache() {
    cache.clear();
  }

  return {
    getValidCached,
    getStaleCached,
    setCache,
    clearCache,
    size: () => cache.size,
    has: (key) => cache.has(key),
  };
}

const defaultCache = createCache();

module.exports = {
  createCache,
  CACHE_TTLS,
  CACHE_TTL_MS,
  MAX_ENTRIES,
  getValidCached: defaultCache.getValidCached,
  getStaleCached: defaultCache.getStaleCached,
  setCache: defaultCache.setCache,
  clearCache: defaultCache.clearCache,
};
