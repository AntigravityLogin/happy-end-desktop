const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

// Провайдеры не должны тянуть Electron при импорте в обычном Node
const KinogoProvider = require('../src/providers/kinogo');
const DoramyClubProvider = require('../src/providers/doramyclub');
const DoramaLandProvider = require('../src/providers/doramaland');
const SeasonvarProvider = require('../src/providers/seasonvar');
const providerManager = require('../src/providers/index');

test('kinogo: parseCatalogItems по .shortstory, дедуп дублей', () => {
  const items = new KinogoProvider().parseCatalogItems(fixture('kinogo-catalog.html'));
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    title: 'Тестовый Фильм',
    link: 'https://kinogo.ec/serialy/123-film.html',
    poster: 'https://kinogo.ec/uploads/mini/poster1.jpg',
  });
});

test('kinogo: parseDatavexEpisodes сортирует сезоны и пропускает серии без hls', () => {
  const eps = new KinogoProvider().parseDatavexEpisodes(fixture('kinogo-datavex.txt'), 'https://kinogo.ec/film.html');
  assert.deepEqual(
    eps.map((e) => e.title),
    ['Сезон 1, Серия 1', 'Сезон 1, Серия 2', 'Сезон 2, Серия 1'],
  );
  assert.equal(eps[0].link, 'https://cdn.example.com/s1e1.m3u8');
});

test('doramyclub: parseCatalogItems по .pe-title и .html-ссылкам', () => {
  const items = new DoramyClubProvider().parseCatalogItems(fixture('doramyclub-catalog.html'));
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Тестовая Дорама');
  assert.equal(items[1].link, 'https://doramy.club/dorama/relative.html');
  assert.equal(items[1].poster, 'https://doramy.club/uploads/poster2.jpg');
});

test('doramyclub: parseUvkEpisodes декодирует uvk.show и пропускает субтитры', () => {
  const eps = new DoramyClubProvider().parseUvkEpisodes(
    fixture('doramyclub-details.html'),
    'https://doramy.club/dorama/x.html',
  );
  assert.deepEqual(
    eps.map((e) => e.link),
    ['https://kodik.info/video/111/ep1', 'https://kodik.info/video/111/ep2'],
  );
});

test('doramaland: getDetails парсит серии из фикстуры (fetch замокирован)', async (t) => {
  const html = fixture('doramaland-details.html');
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => html, json: async () => ({}) });

  const details = await new DoramaLandProvider().getDetails('https://v30.doramaland.plus/testovaya');
  assert.equal(details.success, true);
  assert.deepEqual(
    details.episodes.map((e) => e.number),
    [1, 2],
  );
  assert.equal(details.poster, 'https://v30.doramaland.plus/storage/poster.jpg');
  assert.equal(details.similar.length, 1);
  assert.equal(details.similar[0].title, 'Похожая');
});

test('seasonvar: getCatalog строит постер CDN по serialId', async (t) => {
  const html = fixture('seasonvar-catalog.html');
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => html });

  const items = await new SeasonvarProvider().getCatalog();
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Тестовый сериал');
  assert.equal(items[0].poster, 'https://cdn.svstat.net/oblojka/456.jpg');
  assert.equal(items[0].link, 'https://seasonvar.ru/serial-456-testovyy-serial');
});

test('seasonvar: getStream декодирует playerjs-строку', async () => {
  const raw = '#2' + Buffer.from('//cdn.example.com/video.mp4').toString('base64');
  const provider = new SeasonvarProvider();
  assert.equal(await provider.getStream({ streamData: raw }), 'https://cdn.example.com/video.mp4');
});

test('ProviderManager.resolveProviderForUrl: подсказка > hostname > текущий', () => {
  assert.equal(providerManager.resolveProviderForUrl('https://kinogo.ec/x', 'doramaland').id, 'doramaland');
  assert.equal(providerManager.resolveProviderForUrl('https://kinogo.ec/x').id, 'kinogo');
  assert.equal(providerManager.resolveProviderForUrl('https://sub.doramy.club/x').id, 'doramyclub');
  assert.equal(providerManager.resolveProviderForUrl('https://seasonvar.ru/serial-1-x').id, 'seasonvar');
  assert.equal(providerManager.resolveProviderForUrl('https://v30.doramaland.plus/x').id, 'doramaland');
  assert.equal(providerManager.resolveProviderForUrl('/relative/path').id, providerManager.currentProviderId);
  assert.equal(
    providerManager.resolveProviderForUrl('https://unknown.example/x').id,
    providerManager.currentProviderId,
  );
});

test('doramyclub: parseUvkEpisodes не исполняет код с сайта и поддерживает JS-литералы строк', () => {
  const provider = new DoramyClubProvider();
  const html = `<script>uvk.show(['Озвучка'], [['https://kodik.info/video/222/it\\'s'],['https%3A%2F%2Fkodik.info%2Fvideo%2F222%2Fep2']])</script>`;
  const eps = provider.parseUvkEpisodes(html, 'https://doramy.club/dorama/x.html');
  assert.deepEqual(
    eps.map((e) => e.link),
    ["https://kodik.info/video/222/it's", 'https://kodik.info/video/222/ep2'],
  );
  const evil = `<script>uvk.show([], [[(globalThis.__uvkPwned = 'https://evil.example/x')]])</script>`;
  assert.equal(provider.parseUvkEpisodes(evil, 'https://doramy.club/dorama/x.html').length, 0);
  assert.equal(globalThis.__uvkPwned, undefined);
});

test('matchesUrl не матчится на подстроку в пути или query', () => {
  const kinogo = new KinogoProvider();
  assert.equal(kinogo.matchesUrl('https://evil.example/?u=kinogo.ec'), false);
  assert.equal(kinogo.matchesUrl('https://kinogo.ec.evil.example/x'), false);
  assert.equal(kinogo.matchesUrl('https://kinogo.ec/x'), true);
});

test('doramyclub: getStream направляет kodikplayer.com и другие зеркала Kodik в extractKodikStreamViaElectron', async () => {
  const provider = new DoramyClubProvider();
  const captured = [];
  provider.extractKodikStreamViaElectron = async (url) => {
    captured.push(url);
    return 'https://cdn.example/master.m3u8';
  };
  for (const host of ['kodikplayer.com', 'kodik.info', 'kodik.cc', 'kodik.biz', 'kodik.online', 'kodik.tv']) {
    const out = await provider.getStream({
      link: `https://${host}/seria/123/abc/720p`,
      doramaUrl: 'https://doramy.club/x.html',
    });
    assert.equal(out, 'https://cdn.example/master.m3u8');
  }
  assert.equal(captured.length, 6);
  // sub.kodikplayer.com — тоже подходит, подстрока в query — нет
  const sub = await provider.getStream({ link: '//sub.kodikplayer.com/seria/1/a/720p' });
  assert.equal(sub, 'https://cdn.example/master.m3u8');
  assert.equal(captured[6], 'https://sub.kodikplayer.com/seria/1/a/720p');
});
