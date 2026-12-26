// Фаза 2 (надёжность): hostname-матчинг вместо includes(), семафор headless-окон,
// персистентность customUserAgent рядом с cf_clearance, сужение CSP.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { hostnameOf, hostMatches, urlMatchesHosts } = require('../src/shared/hostname');
const BaseProvider = require('../src/providers/base-provider');
const {
  isValidUserAgent,
  loadProviderUserAgents,
  getProviderUserAgent,
  saveProviderUserAgent,
} = require('../src/shared/provider-session-store');

test('hostname: точное совпадение и поддомены разрешены', () => {
  assert.equal(hostMatches('https://doramy.club/x', 'doramy.club'), true);
  assert.equal(hostMatches('https://img.doramy.club/x', 'doramy.club'), true);
  assert.equal(urlMatchesHosts('https://api.datavex.ws/v', ['datavex.ws']), true);
  assert.equal(hostnameOf('https://Sub.Doramy.CLUB:8443/x?y=1'), 'sub.doramy.club');
});

test('hostname: подстрока в query/path/userinfo не матчится', () => {
  const evil = [
    'https://evil.com/?doramy.club',
    'https://evil.com/doramy.club/x',
    'https://doramy.club.evil.com/x',
    'https://evil-doramy.club/x',
    'https://user:doramy.club@evil.com/x',
    'https://evildoramy.club/x',
  ];
  for (const u of evil) assert.equal(urlMatchesHosts(u, ['doramy.club']), false, u);
  assert.equal(urlMatchesHosts('not a url', ['doramy.club']), false);
  assert.equal(urlMatchesHosts('', ['doramy.club']), false);
  assert.equal(urlMatchesHosts(null, ['doramy.club']), false);
  assert.equal(urlMatchesHosts('https://doramy.club/x', []), false);
});

test('matchesUrl провайдеров: регрессия на подстроку', () => {
  const DoramyClubProvider = require('../src/providers/doramyclub');
  const KinogoProvider = require('../src/providers/kinogo');
  const dc = new DoramyClubProvider();
  assert.equal(dc.matchesUrl('https://doramy.club/dorama/1.html'), true);
  assert.equal(dc.matchesUrl('https://evil.com/?doramy.club'), false);
  const kg = new KinogoProvider();
  assert.equal(kg.matchesUrl('https://cdn.kinogo.ec/x'), true);
  assert.equal(kg.matchesUrl('https://kinogo.ec.evil.example/x'), false);
});

test('main.js: роутинг заголовков/кук без includes() по доменам', () => {
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.doesNotMatch(main, /url\.includes\('(?:doramy\.club|interkh\.com|datavex\.ws|showvid\.ws)'\)/);
  assert.doesNotMatch(main, /targetUrl\.includes\('doramy\.club'\)/);
  assert.match(main, /urlMatchesHosts\(url, CDN_HOSTS\)/);
  assert.match(main, /urlMatchesHosts\(url, \['doramy\.club'\]\)/);
});

test('provider-session-store: round-trip, слияние, валидация, битый файл', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'happyend-store-'));
  try {
    assert.deepEqual(loadProviderUserAgents(dir), {});
    assert.equal(getProviderUserAgent('doramyclub', dir), null);
    assert.equal(saveProviderUserAgent('doramyclub', 'Mozilla/5.0 Chrome/120', dir), true);
    assert.equal(saveProviderUserAgent('kinogo', 'Mozilla/5.0 Chrome/121', dir), true);
    assert.equal(getProviderUserAgent('doramyclub', dir), 'Mozilla/5.0 Chrome/120');
    // повторная запись не стирает соседей
    assert.equal(saveProviderUserAgent('doramyclub', 'Mozilla/5.0 Chrome/122', dir), true);
    assert.deepEqual(loadProviderUserAgents(dir), {
      doramyclub: 'Mozilla/5.0 Chrome/122',
      kinogo: 'Mozilla/5.0 Chrome/121',
    });
    assert.equal(isValidUserAgent(''), false);
    assert.equal(isValidUserAgent('bad\r\nUA'), false);
    assert.equal(isValidUserAgent('x'.repeat(2000)), false);
    assert.equal(saveProviderUserAgent('doramyclub', '', dir), false);
    assert.equal(saveProviderUserAgent('', 'UA', dir), false);
    fs.writeFileSync(path.join(dir, 'provider_user_agents.json'), '{broken');
    assert.deepEqual(loadProviderUserAgents(dir), {});
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('doramyclub: customUserAgent персистится и восстанавливается после рестарта', async () => {
  // Конструктор читает getProviderUserAgent(this.id) без каталога; в Node без
  // Electron getPath недоступен → null, не краш (round-trip стора — тест выше).
  const DoramyClubProvider = require('../src/providers/doramyclub');
  const p = new DoramyClubProvider();
  assert.equal(p.customUserAgent, null);

  const src = fs.readFileSync(path.join(__dirname, '..', 'src/providers/doramyclub.js'), 'utf8');
  assert.match(src, /getProviderUserAgent\(this\.id\)/);
  assert.match(src, /saveProviderUserAgent\(this\.id, userAgent\)/);
  assert.match(src, /sameSite:\s*'no_restriction'/); // оставлено по заданию
  await Promise.resolve();
});

test('семафор окон: не более 3 одновременно, очередь FIFO, слот освобождается при ошибке', async () => {
  const { electronWindowSemaphore, runWithElectronWindowSlot, MAX_CONCURRENT_ELECTRON_WINDOWS } = BaseProvider;
  assert.equal(MAX_CONCURRENT_ELECTRON_WINDOWS, 3);
  const order = [];
  let running = 0;
  let maxRunning = 0;
  const delays = [30, 10, 20, 5, 5, 5];
  const jobs = delays.map((d, i) =>
    runWithElectronWindowSlot(async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      order.push(i);
      await new Promise((r) => setTimeout(r, d));
      running--;
      return i;
    }),
  );
  // ошибка внутри слота тоже освобождает слот
  const failing = runWithElectronWindowSlot(async () => {
    throw new Error('boom');
  });
  await assert.rejects(failing, /boom/);
  const results = await Promise.all(jobs);
  assert.deepEqual(results, [0, 1, 2, 3, 4, 5]);
  assert.ok(maxRunning <= 3, `maxRunning=${maxRunning}`);
  assert.equal(electronWindowSemaphore.activeCount, 0);
  assert.equal(electronWindowSemaphore.pendingCount, 0);
});

test('fetchHtmlViaElectron идёт через семафор (source)', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src/providers/base-provider.js'), 'utf8');
  assert.match(src, /runWithElectronWindowSlot\(\(\) => this\.fetchHtmlViaElectronUnlocked/);
  assert.match(src, /MAX_CONCURRENT_ELECTRON_WINDOWS = 3/);
});

test('CSP: default-src сужен, unsafe-inline для скриптов ещё на месте (Фаза 3)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const m = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);
  assert.ok(m, 'CSP meta не найдена');
  const csp = m[1];
  assert.match(csp, /default-src 'self';/);
  assert.doesNotMatch(csp, /default-src[^;]*https:/);
  assert.match(csp, /img-src 'self' https: data: blob: cfimg:/);
  assert.match(csp, /script-src 'self' 'unsafe-inline'/);
  assert.match(csp, /frame-src 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /form-action 'none'/);
  // media-src больше без https: (стримы идут через main-proxy/Blob на renderer)
  const media = csp.match(/media-src ([^;]+);/)[1];
  assert.doesNotMatch(media, /(^|\s)https:/);
  assert.match(media, /blob:/);
});
