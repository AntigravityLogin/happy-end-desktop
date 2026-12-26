// Фаза 1 (безопасность): публичные https URL для fetch-stream/start-mp4-proxy,
// assertSender IPC и clamp'ы mp4-proxy. IPC-регистрация тестируется без Electron:
// src/main/ipc.js требует electron, поэтому мокаем модуль через require cache.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const { isPublicHttpsUrl, isPublicHostname } = require('../src/shared/stream-url');

test('isPublicHttpsUrl: разрешает публичные https', () => {
  assert.equal(isPublicHttpsUrl('https://cdn.example.com/video.mp4'), true);
  assert.equal(isPublicHttpsUrl('https://8.8.8.8/video.mp4'), true);
  assert.equal(isPublicHttpsUrl('https://[2606:4700:4700::1111]/v.mp4'), true);
});

test('isPublicHttpsUrl: блок localhost/private/link-local/credentials/http', () => {
  const bad = [
    'http://cdn.example.com/v.mp4',
    'https://localhost/v.mp4',
    'https://localhost:8080/v.mp4',
    'https://127.0.0.1/v.mp4',
    'https://10.0.0.5/v.mp4',
    'https://172.16.0.1/v.mp4',
    'https://172.31.255.255/v.mp4',
    'https://192.168.1.1/v.mp4',
    'https://169.254.169.254/latest/meta-data/',
    'https://100.64.0.1/v.mp4',
    'https://0.0.0.0/v.mp4',
    'https://[::1]/v.mp4',
    'https://[::ffff:127.0.0.1]/v.mp4',
    'https://[fe80::1]/v.mp4',
    'https://[fd00::1]/v.mp4',
    'https://user:pass@cdn.example.com/v.mp4',
    'https://intranet/v.mp4',
    'https://printer.local/v.mp4',
    'not-a-url',
    '',
    42,
    null,
    undefined,
  ];
  for (const u of bad) assert.equal(isPublicHttpsUrl(u), false, String(u));
  // 172.32.x — публичный диапазон (не RFC1918)
  assert.equal(isPublicHostname('172.32.0.1'), true);
});

test('ipc.js: нет vm/eval, есть senderFrame и валидация URL потоков', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src/main/ipc.js'), 'utf8');
  assert.doesNotMatch(src, /runInNewContext|eval\s*\(/);
  assert.match(src, /senderFrame/);
  assert.match(src, /isPublicHttpsUrl/);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /sandbox:\s*true/);
  assert.match(main, /setWindowOpenHandler/);
  assert.doesNotMatch(main, /Access-Control-Allow-Origin[^\n]*\*/);
  const dc = fs.readFileSync(path.join(__dirname, '..', 'src/providers/doramyclub.js'), 'utf8');
  assert.doesNotMatch(dc, /runInNewContext|require\(['"]vm['"]\)/);
});

test('ipc handlers: assertSender + типы входа + единый формат ошибок (mock electron)', async () => {
  const handlers = new Map();
  const electronMock = {
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    app: { once: () => {}, getVersion: () => 'test-version' },
  };
  const origLoad = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'electron') return electronMock;
    return origLoad.call(this, request, ...rest);
  };
  let ipc;
  try {
    const ipcPath = require.resolve('../src/main/ipc');
    delete require.cache[ipcPath];
    ipc = require(ipcPath);
  } finally {
    Module._load = origLoad;
  }
  assert.equal(typeof ipc.assertSender, 'function');

  const goodEvent = { senderFrame: { url: 'file:///Users/x/Dorama.land/index.html' } };
  const badEvent = { senderFrame: { url: 'https://evil.example/phish.html' } };
  ipc.registerIpcHandlers();

  // Чужой отправитель — отказ для всех каналов
  const denied = await handlers.get('search-dramas')(badEvent, 'query');
  assert.equal(denied.success, false);
  assert.match(denied.error, /Доступ запрещён/);
  assert.doesNotThrow(() => ipc.assertSender(goodEvent));
  assert.throws(() => ipc.assertSender(badEvent), /Доступ запрещён/);
  assert.throws(() => ipc.assertSender({}), /Доступ запрещён/);

  // Не-строковый query не роняет main: единый {success:false}
  const badQuery = await handlers.get('search-dramas')(goodEvent, 12345);
  assert.equal(badQuery.success, false);
  assert.match(badQuery.error, /строкой/);

  // Несуществующий провайдер — тоже {success:false}, а не throw
  const badProvider = await handlers.get('search-dramas')(goodEvent, 'q', 'no-such-provider');
  assert.equal(badProvider.success, false);

  // fetch-stream: payload-строка с приватным URL — отказ до провайдера не доходит?
  // (провайдер seasonvar декодирует строку; для проверки URL-гейта используем start-mp4-proxy)
  const badProxy = await handlers.get('start-mp4-proxy')(goodEvent, {
    streamUrl: 'https://169.254.169.254/latest/meta-data/',
    concurrency: 6,
  });
  assert.equal(badProxy.success, false);
  assert.equal(badProxy.supported, false);
});
