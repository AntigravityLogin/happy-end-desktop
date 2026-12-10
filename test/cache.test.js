const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCache, CACHE_TTLS, MAX_ENTRIES } = require('../src/main/cache');

test('LRU: вытесняет наименее недавно использовавшиеся записи при превышении лимита', () => {
  const cache = createCache({ maxEntries: 3 });
  cache.setCache('a', 1);
  cache.setCache('b', 2);
  cache.setCache('c', 3);
  cache.getValidCached('a'); // 'a' теперь самый свежий
  cache.setCache('d', 4);
  assert.equal(cache.size(), 3);
  assert.equal(cache.getValidCached('b'), null, 'b должен был быть вытеснен');
  assert.equal(cache.getValidCached('a'), 1);
  assert.equal(cache.getValidCached('d'), 4);
});

test('дефолтный лимит — 200 записей', () => {
  assert.equal(MAX_ENTRIES, 200);
});

test('TTL: истёкшая запись недействительна, но доступна как stale', () => {
  let now = 1000;
  const cache = createCache({ now: () => now });
  cache.setCache('k', 'v', { ttlMs: 100 });
  assert.equal(cache.getValidCached('k'), 'v');
  now += 101;
  assert.equal(cache.getValidCached('k'), null);
  assert.equal(cache.getStaleCached('k'), 'v');
});

test('TTL по типам данных: поиск короче деталей', () => {
  assert.ok(CACHE_TTLS.search < CACHE_TTLS.catalog);
  assert.ok(CACHE_TTLS.details > CACHE_TTLS.catalog);
  let now = 0;
  const cache = createCache({ now: () => now });
  cache.setCache('s', 1, 'search');
  cache.setCache('d', 1, 'details');
  now = CACHE_TTLS.search + 1;
  assert.equal(cache.getValidCached('s'), null);
  assert.equal(cache.getValidCached('d'), 1);
});
