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

// --- amd.online (AniMedia): тесты против planned contract (Фаза 3 плана) ---
// src/providers/amd.js и регистрация в index.js — зона amd-provider/coordinator;
// до их готовности падать должны только amd-тесты ниже, не весь файл.
const loadAmdProvider = () => {
  try {
    return require('../src/providers/amd');
  } catch (err) {
    assert.fail(`src/providers/amd.js недоступен (ожидается до интеграции): ${err.message}`);
  }
};
const AMD_DETAILS_URL = 'https://amd.online/1489-protivostojanie-svjatogo.html';
const amdCatalogUrl = (provider, category, page) => {
  if (typeof provider.catalogUrl === 'function') return provider.catalogUrl(category, page);
  const Klass = loadAmdProvider();
  if (typeof Klass.catalogUrl === 'function') return Klass.catalogUrl(category, page);
  assert.fail('amd: нет helper catalogUrl(category, page) ни на инстансе, ни на классе');
};

test('amd: parseCatalogItems — тайтл/ссылка/постер, дедуп дублей, data: → FALLBACK_POSTER', () => {
  const { FALLBACK_POSTER } = require('../src/shared/constants');
  const items = new (loadAmdProvider())().parseCatalogItems(fixture('amd-catalog.html'));
  assert.equal(items.length, 3);
  assert.equal(items[0].title, 'Противостояние святого');
  assert.equal(items[0].link, 'https://amd.online/1489-protivostojanie-svjatogo.html');
  assert.equal(items[0].poster, 'https://amd.online/uploads/posts/2025-01/poster-1489.webp');
  assert.equal(items[1].link, 'https://amd.online/1224-magicheskaja-bitva-2.html');
  assert.equal(items[1].poster, 'https://amd.online/uploads/posts/2025-02/poster-1224.webp');
  assert.equal(items[2].poster, FALLBACK_POSTER);
});

test('amd: catalogUrl маппит категории по плану (new→/, all→/ongoingi/, прочее→new)', () => {
  const provider = new (loadAmdProvider())();
  assert.match(amdCatalogUrl(provider, 'new', 1), /amd\.online\/$|\/$/);
  assert.ok(!amdCatalogUrl(provider, 'new', 1).includes('/page/'));
  assert.match(amdCatalogUrl(provider, 'new', 2), /\/page\/2\/$/);
  assert.match(amdCatalogUrl(provider, 'all', 1), /\/ongoingi\/$/);
  assert.match(amdCatalogUrl(provider, 'all', 3), /\/ongoingi\/page\/3\/$/);
  assert.match(amdCatalogUrl(provider, 'unknown-cat', 2), /\/page\/2\/$/);
});

test('amd: parseEpisodes — #elementb data-vlnk, пропуск серий без data-vlnk, href сохранён', () => {
  const eps = new (loadAmdProvider())().parseEpisodes(fixture('amd-details.html'), AMD_DETAILS_URL);
  assert.deepEqual(
    eps.map((e) => e.link),
    ['https://aser.pro/vod/111111', 'https://aser.pro/vod/222222', 'https://rutube.ru/play/embed/abc123hash'],
  );
  assert.match(eps[0].title, /1/);
  assert.match(eps[1].title, /2/);
  assert.ok(
    Object.values(eps[0]).some((v) => typeof v === 'string' && v.includes('/episode/1/seriya-onlayn.html')),
    'href страницы серии должен сохраняться в payload (для Kodik-fallback)',
  );
});

test('amd: getDetails — h1, og:image poster, #amd-desc схлопнут, actors:[], без {worldart_tags} (fetch замокирован)', async (t) => {
  const html = fixture('amd-details.html');
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => html, json: async () => ({}) });

  const details = await new (loadAmdProvider())().getDetails(AMD_DETAILS_URL);
  assert.equal(details.success, true);
  assert.equal(details.doramaUrl, AMD_DETAILS_URL);
  assert.equal(details.title, 'Противостояние святого');
  assert.equal(details.poster, 'https://amd.online/uploads/posts/2025-01/poster-1489.webp');
  assert.match(details.description, /Описание тайтла с лишними пробелами/);
  assert.deepEqual(details.actors, []);
  assert.equal(details.episodes.length, 3);
  assert.ok(
    !JSON.stringify(details).includes('{worldart_tags}'),
    'баг шаблона {worldart_tags} не должен течь в результат',
  );
});

test('amd: getDetails Kodik-fallback — одна серия-заглушка, если data-vlnk пуст, а kodik iframe есть', async (t) => {
  const html = `<h1>T</h1><div id="elementb"></div><iframe src="https://kodikplayer.com/serial/999/xyz/720p?season=1&episode=1&only_translations=825&hide_selectors=true"></iframe>`;
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => html, json: async () => ({}) });

  const details = await new (loadAmdProvider())().getDetails(AMD_DETAILS_URL);
  assert.equal(details.episodes.length, 1);
  assert.match(details.episodes[0].link, /kodikplayer\.com\/serial\/999\/xyz/);
});

test('amd: extractKodikUrl (если есть) находит kodik iframe только с only_translations=825', () => {
  const cheerio = require('cheerio');
  const provider = new (loadAmdProvider())();
  if (typeof provider.extractKodikUrl !== 'function') return; // planned helper, getDetails покрыт выше
  const $ = cheerio.load(fixture('amd-details.html'));
  assert.match(provider.extractKodikUrl($), /kodikplayer\.com\/serial\/123456\/.*only_translations=825/);
});

test('amd: getStream — прямой .m3u8 как есть; rutube — понятная ошибка; kodik делегирует в BaseProvider', async () => {
  const provider = new (loadAmdProvider())();
  assert.equal(await provider.getStream({ link: 'https://cdn.example/x.m3u8' }), 'https://cdn.example/x.m3u8');
  await assert.rejects(() => provider.getStream({ link: 'https://rutube.ru/play/embed/abc123hash' }), /[а-яa-z]/i);
  const captured = [];
  provider.extractKodikStreamViaElectron = async (url, referer) => {
    captured.push([url, referer]);
    return 'https://cdn.example/master.m3u8';
  };
  const kodik = 'https://kodikplayer.com/serial/123456/abcdef0123456789abcdef0123456789/720p?only_translations=825';
  assert.equal(await provider.getStream({ link: kodik }), 'https://cdn.example/master.m3u8');
  assert.equal(captured[0][0], kodik);
});

test('amd: getStream aser.pro — достаёт .m3u8 из embed-страницы (fetch замокирован)', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => '<video><source src="https://cdn.example/aser/master.m3u8?token=1"></video>',
    json: async () => ({}),
  });
  const out = await new (loadAmdProvider())().getStream({ link: 'https://aser.pro/vod/111111' });
  assert.match(out, /\.m3u8/);
});

test('amd: search отклоняет запрос короче 3 символов с понятной ошибкой', async () => {
  await assert.rejects(() => new (loadAmdProvider())().search('ab'), /3|25|символ|коротк/i);
});

test('amd: провайдер зарегистрирован — resolveProviderForUrl(amd.online).id === amd (до интеграции ожидаемо красное)', () => {
  assert.equal(providerManager.resolveProviderForUrl('https://amd.online/1489-x.html').id, 'amd');
  assert.equal(providerManager.resolveProviderForUrl('https://www.amd.online/1489-x.html').id, 'amd');
});

test('amd: matchesUrl не матчится на подстроку в query/host-суффикс', () => {
  const provider = new (loadAmdProvider())();
  assert.equal(provider.matchesUrl('https://amd.online/1489-x.html'), true);
  assert.equal(provider.matchesUrl('https://evil.example/?u=amd.online'), false);
  assert.equal(provider.matchesUrl('https://amd.online.evil.example/x'), false);
  assert.equal(providerManager.resolveProviderForUrl('https://evil.example/?u=amd.online').id, 'seasonvar');
});

test('amd регрессия #13: parseCatalogItems парсит реальные .poster карточки /ongoingi/ и поиска', () => {
  const html = `<div class="poster"><a class="poster__link" href="https://amd.online/1489-protivostojanie-svjatogo.html"><span class="poster__img"><img data-src="/uploads/posts/2025-01/poster-1489.webp"></span><h3 class="poster__title">Противостояние святого</h3></a></div>`;
  const items = new (loadAmdProvider())().parseCatalogItems(html);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Противостояние святого');
  assert.equal(items[0].poster, 'https://amd.online/uploads/posts/2025-01/poster-1489.webp');
});

test('amd регрессия #11/#12: parseEpisodes дедупит продублированные #elementb по data-vid', () => {
  const dup = `<div id="elementb"><a data-vid="1" data-vlnk="https://aser.pro/vod/111" href="https://amd.online/x/episode/1/seriya-onlayn.html">1</a><a data-vid="1" data-vlnk="https://aser.pro/vod/111" href="https://amd.online/x/episode/1/seriya-onlayn.html">1</a><a data-vid="2" data-vlnk="https://aser.pro/vod/222" href="https://amd.online/x/episode/2/seriya-onlayn.html">2</a></div>`;
  const eps = new (loadAmdProvider())().parseEpisodes(dup, AMD_DETAILS_URL);
  assert.deepEqual(
    eps.map((e) => e.link),
    ['https://aser.pro/vod/111', 'https://aser.pro/vod/222'],
  );
});

// --- doramalive (ru.doramalivep.ru) ---

const DoramaliveProvider = require('../src/providers/doramalive');
const DORAMALIVE_DETAILS_URL =
  'https://ru.doramalivep.ru/59627-besserdechnaja-vanthong-2026-dorama-smotret-online.html';

test('doramalive: catalogUrl маппит new→/ongoings/, all→/serials/ и пагинацию', () => {
  const provider = new DoramaliveProvider();
  assert.equal(provider.catalogUrl('new', 1), 'https://ru.doramalivep.ru/ongoings/');
  assert.equal(provider.catalogUrl('new', 2), 'https://ru.doramalivep.ru/ongoings/page/2/');
  assert.equal(provider.catalogUrl('all', 1), 'https://ru.doramalivep.ru/serials/');
  assert.equal(provider.catalogUrl('all', 3), 'https://ru.doramalivep.ru/serials/page/3/');
  assert.equal(provider.catalogUrl('other', 2), 'https://ru.doramalivep.ru/ongoings/page/2/');
});

test('doramalive: parseCatalogItems нормализует URL серий, дедупит и заменяет data:-постер на fallback', () => {
  const items = new DoramaliveProvider().parseCatalogItems(fixture('doramalive-catalog.html'));
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    title: 'Бессердечная Вантхонг',
    link: DORAMALIVE_DETAILS_URL,
    poster: 'https://ru.doramalivep.ru/uploads/posts/2026-11/p_f1883d330b6e.jpg',
  });
  assert.equal(items[1].title, 'Гоблин');
  assert.equal(items[1].link, 'https://ru.doramalivep.ru/49264-goblin-2016-dorama-smotret-online.html');
  assert.match(items[1].poster, /^https:\/\/images\.unsplash\.com\//);
});

test('doramalive: getDetails собирает CVH-серии с приоритетом озвучки над субтитрами', async (t) => {
  const html = fixture('doramalive-details.html');
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plapi.cdnvideohub.com/api/v1/player/sv/playlist')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          titleName: 'Бессердечная Вантхонг',
          isSerial: true,
          items: [
            { vkId: '101', voiceStudio: 'Red Tail', voiceType: 'Субтитры', season: 1, episode: 2 },
            { vkId: '102', voiceStudio: 'Red Tail', voiceType: 'Многоголосый', season: 1, episode: 2 },
            { vkId: '100', voiceStudio: 'Light Breeze', voiceType: 'Многоголосый', season: 1, episode: 1 },
          ],
        }),
      };
    }
    return { ok: true, status: 200, text: async () => html };
  };

  const details = await new DoramaliveProvider().getDetails(DORAMALIVE_DETAILS_URL);
  assert.equal(details.success, true);
  assert.equal(details.poster, 'https://ru.doramalivep.ru/uploads/posts/2026-11/p_f1883d330b6e.jpg');
  assert.equal(details.description, 'История о Вантхонг.');
  assert.deepEqual(details.frames, [
    'https://ru.doramalivep.ru/uploads/posts/2026-11/shot1.jpg',
    'https://ru.doramalivep.ru/uploads/posts/2026-11/shot2.jpg',
  ]);
  assert.equal(details.episodes.length, 2);
  assert.equal(details.episodes[0].cvhVkId, '100');
  assert.equal(details.episodes[1].cvhVkId, '102');
  assert.equal(details.episodes[1].voiceType, 'Многоголосый');
  assert.equal(
    details.episodes[1].episodePageUrl,
    'https://ru.doramalivep.ru/59627-besserdechnaja-vanthong-2026-dorama-smotret-online/2-seriya.html',
  );
});

test('doramalive: getDetails падает обратно на .eps-row при ошибке CVH', async (t) => {
  const html = fixture('doramalive-details.html');
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('plapi.cdnvideohub.com')) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    return { ok: true, status: 200, text: async () => html };
  };

  const details = await new DoramaliveProvider().getDetails(DORAMALIVE_DETAILS_URL);
  assert.deepEqual(
    details.episodes.map((e) => e.number),
    [1, 2],
  );
  assert.equal(
    details.episodes[0].link,
    'https://ru.doramalivep.ru/59627-besserdechnaja-vanthong-2026-dorama-smotret-online/1-seriya.html',
  );
});

test('doramalive: getStream — CVH hlsUrl, прямой m3u8, страница серии→Kodik и ошибка для Alloha', async (t) => {
  const provider = new DoramaliveProvider();
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  assert.equal(await provider.getStream({ link: 'https://cdn.example/x.m3u8' }), 'https://cdn.example/x.m3u8');

  globalThis.fetch = async (url) => {
    if (String(url).includes('/video/102')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'STATUS_OK', sources: { hlsUrl: 'https://vd.okcdn.ru/video.m3u8?sig=1' } }),
      };
    }
    return {
      ok: true,
      status: 200,
      text: async () =>
        '<div class="ep-pane" data-kind="kodik"><iframe data-src="//kodikplayer.com/serial/1/abc/720p?season=1&episode=1"></iframe></div>',
    };
  };

  assert.equal(await provider.getStream({ cvhVkId: '102' }), 'https://vd.okcdn.ru/video.m3u8?sig=1');

  const captured = [];
  provider.extractKodikStreamViaElectron = async (u, ref) => {
    captured.push([u, ref]);
    return 'https://cdn.example/kodik.m3u8';
  };
  const epUrl = 'https://ru.doramalivep.ru/49264-goblin-2016-dorama-smotret-online/1-seriya.html';
  assert.equal(await provider.getStream({ link: epUrl }), 'https://cdn.example/kodik.m3u8');
  assert.equal(captured[0][0], 'https://kodikplayer.com/serial/1/abc/720p?season=1&episode=1');

  await assert.rejects(
    () => provider.getStream({ link: 'https://aerobics-as.standoffyc.com/?token_movie=123&token=456' }),
    /Alloha/i,
  );
});

test('doramalive: matchesUrl и resolveProviderForUrl работают строго по hostname', () => {
  const provider = new DoramaliveProvider();
  assert.equal(provider.matchesUrl(DORAMALIVE_DETAILS_URL), true);
  assert.equal(provider.matchesUrl('https://evil.example/?u=ru.doramalivep.ru'), false);
  assert.equal(provider.matchesUrl('https://ru.doramalivep.ru.evil.example/x'), false);
  assert.equal(providerManager.resolveProviderForUrl(DORAMALIVE_DETAILS_URL).id, 'doramalive');
  assert.equal(providerManager.resolveProviderForUrl('https://evil.example/?u=ru.doramalivep.ru').id, 'seasonvar');
});
