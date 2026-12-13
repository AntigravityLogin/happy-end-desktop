// ParallelHlsFragmentLoader (src/renderer/js/player.js): поведение кэша при
// перемотке, смене качества (ABR) и неудачных загрузках сегментов.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createHarness(fetchImpl) {
  const innerLoads = [];
  const fetchCalls = [];
  let currentFetchImpl = fetchImpl;

  class FakeDefaultLoader {
    constructor() {
      this.stats = { aborted: false, loaded: 0, total: 0, loading: { start: 0, first: 0, end: 0 } };
    }

    load(context, config, callbacks) {
      innerLoads.push(context.url);
      setTimeout(
        () => callbacks.onSuccess({ url: context.url, data: new ArrayBuffer(4) }, this.stats, context, null),
        1,
      );
    }

    abort() {}

    destroy() {}
  }

  const sandbox = {
    console,
    performance,
    setTimeout,
    clearTimeout,
    Promise,
    Map,
    Set,
    AbortController,
    fetch: (url, opts) => {
      fetchCalls.push(url);
      return currentFetchImpl(url, opts);
    },
  };
  sandbox.window = sandbox;
  sandbox.window.Hls = { DefaultConfig: { loader: FakeDefaultLoader } };
  sandbox.globalThis = sandbox;

  const src = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/js/player.js'), 'utf8');
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);

  const Loader = sandbox.window.ParallelHlsFragmentLoader;
  assert.ok(Loader, 'player.js должен экспортировать ParallelHlsFragmentLoader в window');

  function fakeLoad(hls, url) {
    return new Promise((resolve, reject) => {
      const loader = new Loader({});
      loader.load(
        { url, type: 'fragment', frag: { url } },
        { _hlsInstance: hls },
        {
          onSuccess: (resp) => resolve(resp),
          onError: (err) => reject(err),
        },
      );
    });
  }

  async function waitFor(predicate, timeoutMs = 3000) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (predicate()) return;
      await sleep(10);
    }
    throw new Error('timeout waiting for condition');
  }

  return {
    Loader,
    innerLoads,
    fetchCalls,
    fakeLoad,
    waitFor,
    setFetchImpl: (impl) => {
      currentFetchImpl = impl;
    },
  };
}

const okFetch = () =>
  Promise.resolve({ ok: true, status: 200, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });

test('fullSeries: перемотка назад берёт сегмент из кэша, а не из источника', async () => {
  const h = createHarness(okFetch);
  const hls = {};
  h.Loader.configureFullSeriesMode(hls, 5, null);
  const frags = Array.from({ length: 10 }, (_, i) => ({ url: `https://cdn/seg${i}.ts` }));
  h.Loader.setPlaylistFragments(hls, frags);
  await h.waitFor(() => h.fetchCalls.length === 10);

  const state = h.Loader.getCache(hls);
  await h.fakeLoad(hls, frags[0].url);
  await h.fakeLoad(hls, frags[1].url);
  assert.equal(state.cache.has(frags[0].url), true, 'выданный сегмент должен остаться в кэше fullSeries-режима');

  const fetchesBefore = h.fetchCalls.length;
  const innerBefore = h.innerLoads.length;
  const resp = await h.fakeLoad(hls, frags[0].url); // перемотка назад
  assert.equal(resp.url, frags[0].url);
  assert.equal(h.fetchCalls.length, fetchesBefore, 'без новых fetch при перемотке назад');
  assert.equal(h.innerLoads.length, innerBefore, 'без innerLoader (одиночный XHR из источника) при перемотке назад');
});

test('потоковый режим: повторный запрос выданного сегмента докачивается pump-ом, не innerLoader-ом', async () => {
  const h = createHarness(okFetch);
  const hls = {};
  h.Loader.configureFullSeriesMode(hls, 0, null); // stream-режим: сегмент удаляется после выдачи
  const frags = [{ url: 'https://cdn/a0.ts' }];
  h.Loader.setPlaylistFragments(hls, frags);

  await h.fakeLoad(hls, frags[0].url);
  const fetchesAfterFirst = h.fetchCalls.length;
  assert.ok(fetchesAfterFirst >= 1);
  assert.equal(
    h.Loader.getCache(hls).cache.has(frags[0].url),
    false,
    'в stream-режиме сегмент выселяется после выдачи',
  );

  await h.fakeLoad(hls, frags[0].url); // перемотка назад
  assert.ok(h.fetchCalls.length > fetchesAfterFirst, 'сегмент должен докачаться через fetch/pump');
  assert.equal(h.innerLoads.length, 0, 'innerLoader не должен использоваться для сегментов плейлиста');
});

test('ABR: LEVEL_LOADED нового качества ставит его сегменты в очередь предзагрузки', async () => {
  const h = createHarness(okFetch);
  const hls = {};
  let lastProgress = null;
  h.Loader.configureFullSeriesMode(hls, 5, (completed, total) => {
    lastProgress = [completed, total];
  });
  const frags360 = Array.from({ length: 6 }, (_, i) => ({ url: `https://cdn/360/seg${i}.ts` }));
  h.Loader.setPlaylistFragments(hls, frags360);
  await h.waitFor(() => h.fetchCalls.length === 6);
  assert.deepEqual(lastProgress, [6, 6]);

  const frags720 = Array.from({ length: 6 }, (_, i) => ({ url: `https://cdn/720/seg${i}.ts` }));
  h.Loader.setPlaylistFragments(hls, frags720); // ABR-переключение
  await h.waitFor(() => h.fetchCalls.length === 12);
  assert.equal(h.fetchCalls.filter((u) => u.includes('/720/')).length, 6);
  assert.deepEqual(lastProgress, [6, 6], 'прогресс должен считаться по текущему плейлисту');
});

test('неудачные загрузки не засчитываются как скачанные (нет ложных 100%)', async () => {
  const h = createHarness(() =>
    Promise.resolve({ ok: false, status: 500, arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }),
  );
  const hls = {};
  h.Loader.configureFullSeriesMode(hls, 5, null);
  h.Loader.setPlaylistFragments(hls, [{ url: 'https://cdn/bad0.ts' }, { url: 'https://cdn/bad1.ts' }]);

  const state = h.Loader.getCache(hls);
  await h.waitFor(() => state.queue.length === 0 && state.activeCount === 0 && state.cache.size === 0);
  assert.equal(state.completedSegments, 0);
  assert.equal(state.totalSegments, 2);
});
