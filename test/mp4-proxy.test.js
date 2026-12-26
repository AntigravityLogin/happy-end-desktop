// Mp4ProxyServer (src/main/mp4-proxy.js): кэш чанков, честный прогресс,
// докачка «дырок» при перемотке.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const mp4Proxy = require('../src/main/mp4-proxy');

const CHUNK = 512 * 1024;
const SIZE = CHUNK * 2 + 12345; // 3 чанка
const DATA = Buffer.alloc(SIZE);
for (let i = 0; i < SIZE; i++) DATA[i] = i % 251;

let originHits = [];
let failChunkFromOrigin = false; // mutable: origin начинает отдавать ошибки для чанка №1

const origin = http.createServer((req, res) => {
  if (req.method === 'HEAD') {
    res.writeHead(200, { 'Content-Length': SIZE, 'Accept-Ranges': 'bytes', 'Content-Type': 'video/mp4' });
    return res.end();
  }
  const range = req.headers.range || '';
  const m = range.match(/bytes=(\d+)-(\d*)/);
  if (!m) {
    res.writeHead(200, { 'Content-Length': SIZE });
    return res.end(DATA);
  }
  const start = parseInt(m[1], 10);
  const end = m[2] ? parseInt(m[2], 10) : SIZE - 1;
  originHits.push({ start, end });
  const chunkIndex = Math.floor(start / CHUNK);
  if (failChunkFromOrigin && chunkIndex === 1) {
    res.writeHead(500);
    return res.end('origin error');
  }
  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${SIZE}`,
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Content-Type': 'video/mp4',
  });
  return res.end(DATA.subarray(start, end + 1));
});

let streamUrl;
const originReady = new Promise((resolve) => {
  origin.listen(0, '127.0.0.1', () => {
    streamUrl = `http://127.0.0.1:${origin.address().port}/video.mp4`;
    resolve();
  });
});

after(async () => {
  mp4Proxy.stopAllSessions();
  if (mp4Proxy.server) {
    await new Promise((resolve) => mp4Proxy.server.close(resolve));
  }
  await new Promise((resolve) => origin.close(resolve));
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 5000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return;
    await sleep(20);
  }
  throw new Error('timeout waiting for condition');
}

async function getRange(proxyUrl, start, length) {
  const res = await fetch(proxyUrl, { headers: { Range: `bytes=${start}-${start + length - 1}` } });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, buf };
}

test('после 100% перемотка назад/в середину отдаётся из кэша без запросов в источник', async () => {
  await originReady;
  failChunkFromOrigin = false;
  const sess = await mp4Proxy.createSession(streamUrl, 5, true);
  assert.equal(sess.supported, true);

  await waitFor(() => {
    const p = mp4Proxy.getProgress(sess.sessionId);
    return p && p.completed === p.total;
  });

  originHits = [];
  const back = await getRange(sess.proxyUrl, 0, 1024);
  assert.equal(back.status, 206);
  assert.ok(back.buf.equals(DATA.subarray(0, 1024)));
  assert.equal(originHits.length, 0, 'перемотка назад не должна ходить в источник при полном кэше');

  const midStart = CHUNK + 100;
  const mid = await getRange(sess.proxyUrl, midStart, 2048);
  assert.ok(mid.buf.equals(DATA.subarray(midStart, midStart + 2048)));
  assert.equal(originHits.length, 0, 'перемотка в середину не должна ходить в источник при полном кэше');
});

test('суффиксный Range отдаёт хвост файла, а end за пределами файла клампится', async () => {
  await originReady;
  failChunkFromOrigin = false;
  const sess = await mp4Proxy.createSession(streamUrl, 5, true);
  assert.equal(sess.supported, true);
  await waitFor(() => {
    const p = mp4Proxy.getProgress(sess.sessionId);
    return p && p.completed === p.total;
  });

  // bytes=-2048 — последние 2048 байт (так медиаклиенты пробуют moov в хвосте MP4),
  // а не bytes 0-2048, как трактовал наивный парсинг пустого start.
  const suffixRes = await fetch(sess.proxyUrl, { headers: { Range: 'bytes=-2048' } });
  assert.equal(suffixRes.status, 206);
  assert.equal(suffixRes.headers.get('content-range'), `bytes ${SIZE - 2048}-${SIZE - 1}/${SIZE}`);
  const suffixBuf = Buffer.from(await suffixRes.arrayBuffer());
  assert.ok(suffixBuf.equals(DATA.subarray(SIZE - 2048)));

  // end за пределами размера файла: кламп до EOF, а не 416.
  const clamped = await getRange(sess.proxyUrl, 0, SIZE + 99999);
  assert.equal(clamped.status, 206);
  assert.equal(clamped.buf.length, SIZE);
  assert.ok(clamped.buf.equals(DATA));
});

test('mp4-proxy: concurrency клампится до 32, RAM-кэш fullSeriesMode ограничен', async () => {
  await originReady;
  failChunkFromOrigin = false;
  const sess = await mp4Proxy.createSession(streamUrl, 10000, true);
  assert.equal(sess.supported, true);
  const session = mp4Proxy.sessions.get(sess.sessionId);
  assert.equal(session.maxConcurrency, 32);
  assert.ok(session.maxCacheChunks <= Math.floor((256 * 1024 * 1024) / CHUNK));
});

test('упавший чанк не засчитывается в 100%, но докачивается по запросу', async () => {
  await originReady;
  failChunkFromOrigin = true;
  try {
    const sess = await mp4Proxy.createSession(streamUrl, 5, true);
    assert.equal(sess.supported, true);
    const session = mp4Proxy.sessions.get(sess.sessionId);

    await waitFor(() => session.queue.length === 0 && session.activeCount === 0);
    const progress = mp4Proxy.getProgress(sess.sessionId);
    assert.ok(
      progress.completed < progress.total,
      `прогресс не должен быть 100% при дырке в кэше, получено ${progress.completed}/${progress.total}`,
    );
    assert.equal(session.chunks.has(1), false, 'упавший чанк не должен лежать в кэше');

    // Источник ожил — запрос дырки должен докачать её и отдать корректные байты,
    // а не оборвать ответ с «успешным» коротким телом.
    failChunkFromOrigin = false;
    const start = CHUNK;
    const got = await getRange(sess.proxyUrl, start, 4096);
    assert.equal(got.status, 206);
    assert.equal(got.buf.length, 4096);
    assert.ok(got.buf.equals(DATA.subarray(start, start + 4096)));
  } finally {
    failChunkFromOrigin = false;
  }
});
