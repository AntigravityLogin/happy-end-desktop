const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const DoramaStreamExtractor = require('../extractor');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

function extractorWith(playerHtml) {
  const calls = [];
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts });
    return { ok: true, status: 200, text: async () => playerHtml };
  };
  return { extractor: new DoramaStreamExtractor({ timeout: 5000, fetchImpl }), calls };
}

test('извлекает iframe плеера и HLS-ссылку из него', async () => {
  const { extractor, calls } = extractorWith(fixture('extractor-player.html'));
  const stream = await extractor.getStreamUrl(
    'https://v30.doramaland.plus/series-1-seriya',
    fixture('extractor-series.html'),
  );
  assert.equal(stream, 'https://cdn.example.com/stream/playlist.m3u8');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /jaswish\.com\/player\/embed\?id=42&ep=1$/);
});

test('fallback: прямой .m3u8 в HTML страницы серии без запросов', async () => {
  const { extractor, calls } = extractorWith('unused');
  const html = '<iframe src="https://cdn.example.com/direct.m3u8"></iframe>';
  const stream = await extractor.getStreamUrl('https://example.com/ep', html);
  assert.equal(stream, 'https://cdn.example.com/direct.m3u8');
  assert.equal(calls.length, 0);
});

test('ошибка, если ни плеера, ни прямого потока нет', async () => {
  const { extractor } = extractorWith('unused');
  await assert.rejects(
    extractor.getStreamUrl('https://example.com/ep', '<html>пусто</html>'),
    /Фрейм плеера не найден/,
  );
});

test('fetchWithTimeout ретраит сетевые ошибки и в итоге бросает', async () => {
  let attempts = 0;
  const extractor = new DoramaStreamExtractor({
    fetchImpl: async () => {
      attempts++;
      const err = new Error('fetch failed');
      err.cause = { code: 'ECONNRESET' };
      throw err;
    },
  });
  await assert.rejects(extractor.fetchWithTimeout('https://example.com', {}, 2, 1), /fetch failed/);
  assert.equal(attempts, 2);
});
