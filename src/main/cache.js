// Модуль кэширования с поддержкой SWR (Stale-While-Revalidate) и Fallback при сбоях сети

const cache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 минут

function getValidCached(key) {
  const item = cache.get(key);
  if (!item) return null;
  if (Date.now() > item.expires) return null;
  return item.data;
}

function getStaleCached(key) {
  const item = cache.get(key);
  return item ? item.data : null;
}

function setCache(key, data) {
  cache.set(key, { data, expires: Date.now() + CACHE_TTL_MS });
}

function clearCache() {
  cache.clear();
}

module.exports = {
  getValidCached,
  getStaleCached,
  setCache,
  clearCache
};
