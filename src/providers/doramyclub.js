const cheerio = require('cheerio');
// fetch — глобальный (Node 22+ / Electron), без node-fetch
const DoramaStreamExtractor = require('../../extractor');
const BaseProvider = require('./base-provider');
const { FALLBACK_POSTER } = require('../shared/constants');
const { urlMatchesHosts, hostMatches } = require('../shared/hostname');
const { getProviderUserAgent, saveProviderUserAgent } = require('../shared/provider-session-store');

const BASE_URL = 'https://doramy.club';
const ELECTRON_PARTITION = 'persist:doramyclub';
const KODIK_HOSTS = ['kodik.info', 'kodikplayer.com', 'kodik.cc', 'kodik.biz', 'kodik.online', 'kodik.tv'];
const streamExtractor = new DoramaStreamExtractor({ timeout: 30000 });

class DoramyClubProvider extends BaseProvider {
  constructor() {
    super({
      id: 'doramyclub',
      name: 'DoramyClub',
      baseUrl: BASE_URL,
      hostnames: ['doramy.club'],
      partition: ELECTRON_PARTITION,
    });
    // Восстанавливаем UA, привязанный к cf_clearance, после рестарта:
    // без него кука в persist-партиции молча не работает с дефолтным UA.
    const savedUa = getProviderUserAgent(this.id);
    if (savedUa) this.customUserAgent = savedUa;
  }

  // Старое имя: активный UA может быть переопределён импортированным из браузера (cf_clearance)
  getActiveUserAgent() {
    return this.getUserAgent();
  }

  applyStealthAndSession(win) {
    this.applyStealth(win);
  }

  async fetchViaSessionNet(url) {
    const ses = this.getSession(ELECTRON_PARTITION);
    const cookies = await ses.cookies.get({ url: 'https://doramy.club' });
    const hasClearance = cookies.some((c) => c.name === 'cf_clearance' && c.value);
    if (!hasClearance) return null;

    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    try {
      const res = await this.fetchWithRetry(
        url,
        {
          headers: {
            'User-Agent': this.getActiveUserAgent(),
            Cookie: cookieHeader,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
            Referer: 'https://doramy.club/',
          },
        },
        { timeoutMs: 15000, retries: 1 },
      );
      if (!res.ok) return null;
      const html = await res.text();
      // title=null: проверяем только HTML (раньше с '' проверка всегда срабатывала и быстрый путь был мёртв)
      if (this.isChallengeHtml(null, html)) return null;
      return html;
    } catch (_) {
      return null;
    }
  }

  async fetchHtmlViaElectron(url) {
    const fastHtml = await this.fetchViaSessionNet(url);
    if (fastHtml) return fastHtml;

    try {
      return await super.fetchHtmlViaElectron(url, {
        timeoutMs: 20000,
        settleMs: 1200,
        htmlExpr: 'document.documentElement.innerHTML',
      });
    } catch (err) {
      if (/Превышено время ожидания/.test(err.message)) {
        throw new Error('Cloudflare: превышено время ожидания проверки');
      }
      throw err;
    }
  }

  // Перехват реального .m3u8 потока из iframe Kodik через headless Electron BrowserWindow
  async extractKodikStreamViaElectron(kodikUrl, refererUrl) {
    return new Promise((resolve, reject) => {
      let win = this.createWindow({ partition: 'kodik-extractor' });

      let finished = false;
      const cleanup = () => {
        if (win) {
          try {
            win.close();
          } catch (e) {}
          win = null;
        }
      };

      const timeout = setTimeout(() => {
        if (!finished) {
          finished = true;
          cleanup();
          reject(new Error('Таймаут извлечения видеопотока из Kodik'));
        }
      }, 25000);

      const webRequest = win.webContents.session.webRequest;
      const beforeRequestListener = (details, callback) => {
        const u = details.url;
        if (!finished && (u.includes('.m3u8') || u.includes('.mp4:'))) {
          finished = true;
          clearTimeout(timeout);
          try {
            webRequest.onBeforeRequest(null);
          } catch (e) {}
          this.pickHighestQualityUrl(u)
            .then((bestUrl) => {
              setTimeout(cleanup, 50);
              resolve(bestUrl);
            })
            .catch(() => {
              setTimeout(cleanup, 50);
              resolve(u);
            });
        }
        callback({});
      };
      webRequest.onBeforeRequest(beforeRequestListener);

      win.webContents.on('did-finish-load', async () => {
        if (finished) return;
        try {
          await new Promise((r) => setTimeout(r, 1000));
          if (finished || !win) return;
          await win.webContents
            .executeJavaScript(
              `
            const btn = document.querySelector('.play_button, .vjs-big-play-button, button, #play');
            if (btn) btn.click();
          `,
            )
            .catch(() => {});
        } catch (e) {}
      });

      win.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isMainFrame || finished) return;
        if (errorCode === -3 || errorCode === -2) return;
        finished = true;
        clearTimeout(timeout);
        try {
          webRequest.onBeforeRequest(null);
        } catch (e) {}
        cleanup();
        reject(new Error(`Ошибка загрузки плеера Kodik: ${errorDescription} (${errorCode})`));
      });

      win.loadURL(kodikUrl, { httpReferrer: 'https://doramy.club/' }).catch((err) => {
        if (!finished && err && err.code !== 'ERR_ABORTED' && err.code !== 'ERR_FAILED') {
          finished = true;
          clearTimeout(timeout);
          try {
            webRequest.onBeforeRequest(null);
          } catch (e) {}
          cleanup();
          reject(err);
        }
      });
    });
  }

  // Проверяем доступные качества на CDN (1080 -> 720 -> 480 -> 360) и возвращаем максимальное
  async pickHighestQualityUrl(streamUrl) {
    if (!/\/(360|480|720|1080)(\.mp4:hls:manifest\.m3u8)/i.test(streamUrl)) {
      return streamUrl;
    }
    const candidates = ['1080', '720', '480', '360'];
    for (const q of candidates) {
      const candidateUrl = streamUrl.replace(/\/(360|480|720|1080)(\.mp4:hls:manifest\.m3u8)/i, `/${q}$2`);
      try {
        const res = await this.fetchWithRetry(candidateUrl, { method: 'HEAD' }, { timeoutMs: 3000, retries: 1 });
        if (res.ok) {
          return candidateUrl;
        }
      } catch (e) {}
    }
    return streamUrl;
  }

  normalizeUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    let u = rawUrl.trim();
    if (u.startsWith('//')) return 'https:' + u;
    if (u.startsWith('http://') || u.startsWith('https://')) return u;
    return 'https://' + u.replace(/^\/+/, '');
  }

  // Разбор литерального массива строк из uvk.show(...) БЕЗ исполнения удалённого JS.
  // Поддерживается JSON и одно/двухкавычный JS-литерал строк (с экранированием \', \" , \\ и \xNN/\uNNNN).
  // Любая конструкция вне литералов (идентификаторы, вызовы, операторы) — ошибка парсинга,
  // вызов пропускается целиком: в main-процессе код с чужого сайта не выполняется.
  parseStringArrayLiteral(source) {
    const text = String(source);
    let pos = 0;
    const skipWs = () => {
      while (pos < text.length && /\s/.test(text[pos])) pos++;
    };
    const parseString = () => {
      const quote = text[pos];
      if (quote !== '"' && quote !== "'") throw new Error('ожидалась строка');
      pos++;
      let out = '';
      while (pos < text.length) {
        const ch = text[pos++];
        if (ch === quote) return out;
        if (ch !== '\\') {
          out += ch;
          continue;
        }
        const esc = text[pos++];
        if (esc === undefined) break;
        if (esc === 'n') out += '\n';
        else if (esc === 't') out += '\t';
        else if (esc === 'r') out += '\r';
        else if (esc === 'b') out += '\b';
        else if (esc === 'f') out += '\f';
        else if (esc === '0') out += '\0';
        else if (esc === 'x') {
          out += String.fromCharCode(parseInt(text.slice(pos, pos + 2), 16) || 0);
          pos += 2;
        } else if (esc === 'u') {
          out += String.fromCharCode(parseInt(text.slice(pos, pos + 4), 16) || 0);
          pos += 4;
        } else if (esc === '\n') {
          // line continuation — ничего не добавляем
        } else out += esc;
      }
      throw new Error('незакрытая строка');
    };
    const parseValue = (depth) => {
      if (depth > 64) throw new Error('слишком глубокая вложенность');
      skipWs();
      if (text[pos] === '[') {
        pos++;
        const arr = [];
        skipWs();
        if (text[pos] === ']') {
          pos++;
          return arr;
        }
        for (;;) {
          arr.push(parseValue(depth + 1));
          skipWs();
          if (text[pos] === ',') {
            pos++;
            skipWs();
            if (text[pos] === ']') {
              pos++;
              return arr;
            }
            continue;
          }
          if (text[pos] === ']') {
            pos++;
            return arr;
          }
          throw new Error('ожидалась , или ]');
        }
      }
      return parseString();
    };
    const value = parseValue(0);
    skipWs();
    if (pos !== text.length) throw new Error('хвостовое содержимое после литерала');
    return value;
  }

  parseUvkEpisodes(html, doramaUrl) {
    const episodes = [];
    const seenLinks = new Set();

    // Ищем все вызовы uvk.show([...], [...]) в HTML страницы
    const uvkRegex = /uvk\.show\s*\(\s*(\[[\s\S]*?\])\s*,\s*(\[[\s\S]*?\])\s*\)/g;
    let match;
    while ((match = uvkRegex.exec(html)) !== null) {
      try {
        const seasons = this.parseStringArrayLiteral(match[1]);
        const playlists = this.parseStringArrayLiteral(match[2]);
        if (!Array.isArray(playlists)) continue;

        playlists.forEach((group, groupIdx) => {
          if (!Array.isArray(group)) return;
          const groupName = Array.isArray(seasons) && seasons[groupIdx] ? String(seasons[groupIdx]).trim() : '';

          // Исключаем группы/вкладки с субтитрами (оставляем только озвучку)
          if (/субтитр|sub/i.test(groupName)) return;

          group.forEach((encodedUrl, epIdx) => {
            if (!encodedUrl) return;
            const decoded = decodeURIComponent(String(encodedUrl));
            const fullUrl = this.normalizeUrl(decoded);
            if (!fullUrl || seenLinks.has(fullUrl)) return;
            seenLinks.add(fullUrl);

            const epNum = epIdx + 1;
            const title = `Серия ${epNum}`;

            episodes.push({
              title,
              link: fullUrl,
              doramaUrl,
            });
          });
        });
      } catch (e) {
        console.warn('[DoramyClub] Не удалось распарсить uvk.show:', e.message);
      }
    }

    return episodes;
  }

  parseCatalogItems(html) {
    const $ = cheerio.load(html);
    const items = [];
    const seen = new Set();

    $('a').each((i, el) => {
      const href = $(el).attr('href') || '';
      const titleEl = $(el).find('.pe-title').first();
      let text = titleEl.length ? titleEl.text().trim() : $(el).text().trim();
      const imgEl = $(el).find('img').first();
      const rawImgs = [
        imgEl.attr('data-src'),
        imgEl.attr('data-lazy-src'),
        imgEl.attr('data-original'),
        imgEl.attr('src'),
      ].filter((s) => s && !s.trim().startsWith('data:'));
      const img = rawImgs[0] ? rawImgs[0].trim() : '';

      if (href && hostMatches(href, 'doramy.club') && href.endsWith('.html') && text.length > 2) {
        if (!seen.has(href)) {
          seen.add(href);
          let fullLink = href.startsWith('http') ? href : this.baseUrl + (href.startsWith('/') ? '' : '/') + href;
          let poster = img
            ? img.startsWith('http')
              ? img
              : this.baseUrl + (img.startsWith('/') ? '' : '/') + img
            : '' + FALLBACK_POSTER + '';

          items.push({
            title: text.replace(/^Дорама\s*/i, ''),
            link: fullLink,
            poster,
          });
        }
      }
    });

    return items;
  }

  async getCatalog(category = 'all', page = 1) {
    if (category === 'new') {
      // На главной doramy.club новинки загружаются со страниц /page/1 .. /page/5
      if (page > 1) return [];

      const pageNumbers = [1, 2, 3, 4, 5];
      const pagesHtml = await Promise.all(
        pageNumbers.map((p) =>
          this.fetchHtmlViaElectron(`${this.baseUrl}/page/${p}`).catch((err) => {
            console.warn(`[DoramyClub] Ошибка загрузки /page/${p}:`, err.message);
            return '';
          }),
        ),
      );

      const items = [];
      const seenLinks = new Set();

      for (const html of pagesHtml) {
        if (!html) continue;
        for (const item of this.parseCatalogItems(html)) {
          if (!seenLinks.has(item.link)) {
            seenLinks.add(item.link);
            items.push(item);
          }
        }
      }

      return items;
    }

    let url = `${this.baseUrl}/dorama/`;
    if (page > 1) {
      url = `${this.baseUrl}/dorama/page/${page}/`;
    }

    const html = await this.fetchHtmlViaElectron(url);
    return this.parseCatalogItems(html);
  }

  async search(query) {
    const searchUrl = `${this.baseUrl}/?s=${encodeURIComponent(query)}`;
    const html = await this.fetchHtmlViaElectron(searchUrl);
    return this.parseCatalogItems(html);
  }

  async getActorDramas(actorUrl) {
    try {
      const html = await this.fetchHtmlViaElectron(actorUrl);
      const $ = cheerio.load(html);

      // Actor info
      const actorName = $('section.akter-st h1').first().text().trim();
      const actorImgEl = $('section.akter-st .akter-poster img').first();
      const rawActorPhoto =
        actorImgEl.attr('data-src') || actorImgEl.attr('data-lazy-src') || actorImgEl.attr('src') || '';
      const actorPhoto =
        rawActorPhoto && !rawActorPhoto.startsWith('data:')
          ? rawActorPhoto.startsWith('http')
            ? rawActorPhoto
            : this.baseUrl + (rawActorPhoto.startsWith('/') ? '' : '/') + rawActorPhoto
          : '';
      const actorPhotoAlt = actorImgEl.attr('alt') || '';

      // Actor stats from table
      const stats = {};
      $('section.akter-st table.table-akter tbody tr').each((i, row) => {
        const label = $(row).find('td.i-akter').text().trim().replace(':', '');
        const value = $(row).find('td:not(.i-akter)').text().trim();
        if (label && value) {
          stats[label] = value;
        }
      });

      // Parse dramas list
      const items = [];
      const seen = new Set();

      $('section.post-list').each((i, section) => {
        const $section = $(section);

        // Title and link
        const linkEl = $section.find('.img-link a').first();
        const title = $section.find('.img-link span').first().text().trim();
        const href = linkEl.attr('href') || '';
        const postImgEl = $section.find('.img-link img').first();
        const rawPoster = postImgEl.attr('data-src') || postImgEl.attr('data-lazy-src') || postImgEl.attr('src') || '';
        const poster = rawPoster && !rawPoster.startsWith('data:') ? rawPoster : '';

        if (!href || !title || seen.has(href)) return;
        seen.add(href);

        // Get all tables in this section
        const tables = $section.find('table').toArray();

        let countryYear = '';
        let genres = '';
        let episodes = '';

        tables.forEach((table) => {
          const $table = $(table);
          const className = $table.attr('class') || '';
          const firstTdText = $table.find('td').first().text().trim();

          if (className.includes('table-hom')) {
            episodes = $table.find('td').text().trim();
          } else if (!countryYear) {
            countryYear = firstTdText;
          } else if (!genres) {
            genres = firstTdText;
          }
        });

        // Status (optional - only on airing dramas)
        const status = $section.find('.status').first().text().trim() || '';
        // Role (optional)
        const role = $section.find('.main_akter').first().text().trim() || '';

        items.push({
          title,
          link: href.startsWith('http') ? href : this.baseUrl + (href.startsWith('/') ? '' : '/') + href,
          poster: poster
            ? poster.startsWith('http')
              ? poster
              : this.baseUrl + (poster.startsWith('/') ? '' : '/') + poster
            : '',
          countryYear,
          genres,
          episodes,
          status,
          role,
        });
      });

      return {
        success: true,
        actorName,
        actorPhoto,
        actorPhotoAlt,
        stats,
        items,
      };
    } catch (err) {
      console.warn('[DoramyClub] Ошибка загрузки актера:', err.message);
      return { success: false, error: err.message, items: [], actorName: '' };
    }
  }

  async getDetails(url) {
    const html = await this.fetchHtmlViaElectron(url);
    const $ = cheerio.load(html);

    const title = $('h1').first().text().trim() || $('title').text().trim();
    let poster = $('.poster img, .full-poster img, .single-poster img, .entry img').first().attr('src') || '';
    if (!poster) {
      poster = $('meta[property="og:image"]').attr('content') || '';
    }
    if (poster && !poster.startsWith('http')) {
      poster = this.baseUrl + (poster.startsWith('/') ? '' : '/') + poster;
    }

    const descriptionEl = $(
      '.description .infotext, .description [itemprop="description"], .infotext[itemprop="description"]',
    ).first();
    let description = '';
    if (descriptionEl.length) {
      const paragraphs = descriptionEl
        .find('p')
        .map((i, el) => $(el).text().trim())
        .get()
        .filter(Boolean);
      description = paragraphs.length > 0 ? paragraphs.join('<br><br>') : descriptionEl.text().trim();
    } else {
      description = $('.description, .full-text, .text, .content').not('.slice-btn').text().trim() || '';
    }

    // Parse actors from the info table
    const actors = [];
    const seenActors = new Set();

    $('table.table-sin tbody tr.person td span.tdlinks a, table.table-sin tr.person a, .akter-list a').each((i, el) => {
      const $el = $(el);
      const name = $el.text().trim();
      const link = $el.attr('href') || '';
      if (!name || !link || seenActors.has(link)) return;
      seenActors.add(link);

      const rawPhoto =
        $el.attr('data-img') ||
        $el.attr('data-src') ||
        $el.find('img').attr('data-src') ||
        $el.find('img').attr('src') ||
        '';
      const cleanPhoto = rawPhoto && !rawPhoto.startsWith('data:') ? rawPhoto.trim() : '';
      const role = $el.attr('data-txt') || '';

      actors.push({
        name,
        link: link.startsWith('http') ? link : this.baseUrl + (link.startsWith('/') ? '' : '/') + link,
        photo: cleanPhoto
          ? cleanPhoto.startsWith('http')
            ? cleanPhoto
            : this.baseUrl + (cleanPhoto.startsWith('/') ? '' : '/') + cleanPhoto
          : '',
        role,
      });
    });

    // 1. Парсим список серий из uvk.show(...)
    let episodes = this.parseUvkEpisodes(html, url);

    // 2. Fallback: если uvk.show не найден, ищем iframe плеера
    if (episodes.length === 0) {
      $('iframe').each((i, el) => {
        let epLink = $(el).attr('src') || $(el).attr('data-src') || '';
        const normLink = epLink ? this.normalizeUrl(epLink) : '';
        if (
          normLink &&
          (urlMatchesHosts(normLink, KODIK_HOSTS) || normLink.includes('/player') || normLink.includes('/embed'))
        ) {
          episodes.push({
            title: `Плеер ${episodes.length + 1}`,
            link: normLink,
            doramaUrl: url,
          });
        }
      });
    }

    if (episodes.length === 0) {
      episodes.push({
        title: 'Смотреть онлайн',
        link: url,
        doramaUrl: url,
      });
    }

    return {
      success: true,
      doramaUrl: url,
      title,
      poster: poster || '' + FALLBACK_POSTER + '',
      description,
      episodes,
      actors,
    };
  }

  async getStream(episodePayload, episodeLink) {
    let targetUrl = episodeLink || episodePayload;
    let refererUrl = this.baseUrl;

    if (typeof episodePayload === 'object' && episodePayload !== null) {
      targetUrl = episodePayload.link || episodePayload.episodeLink || episodePayload.url || targetUrl;
      if (episodePayload.doramaUrl) refererUrl = episodePayload.doramaUrl;
    }

    if (!targetUrl || typeof targetUrl !== 'string') {
      throw new Error('Не указана ссылка на серию');
    }

    if (targetUrl.startsWith('//')) {
      targetUrl = 'https:' + targetUrl;
    } else if (!targetUrl.startsWith('http')) {
      targetUrl = this.baseUrl + (targetUrl.startsWith('/') ? '' : '/') + targetUrl;
    }

    // Если ссылка ведёт на Kodik — извлекаем .m3u8 через headless Electron
    if (urlMatchesHosts(targetUrl, KODIK_HOSTS)) {
      return await this.extractKodikStreamViaElectron(targetUrl, refererUrl);
    }

    // Если передана сама страница doramy.club — загружаем через Electron и берём первый iframe Kodik
    if (urlMatchesHosts(targetUrl, ['doramy.club'])) {
      const html = await this.fetchHtmlViaElectron(targetUrl);
      const uvkEpisodes = this.parseUvkEpisodes(html, targetUrl);
      if (uvkEpisodes.length > 0 && urlMatchesHosts(uvkEpisodes[0].link, KODIK_HOSTS)) {
        return await this.extractKodikStreamViaElectron(uvkEpisodes[0].link, targetUrl);
      }
      const $ = cheerio.load(html);
      const iframeSrc =
        $('iframe[src*="kodik"], iframe[data-src*="kodik"]').first().attr('src') ||
        $('iframe[src*="kodik"], iframe[data-src*="kodik"]').first().attr('data-src');
      if (iframeSrc) {
        return await this.extractKodikStreamViaElectron(this.normalizeUrl(iframeSrc), targetUrl);
      }
    }

    return await streamExtractor.getStreamUrl(targetUrl);
  }

  async openInteractiveBrowser(url = 'https://doramy.club/') {
    return new Promise((resolve) => {
      let resolved = false;
      const done = () => {
        if (!resolved) {
          resolved = true;
          resolve(true);
        }
      };

      let win = this.createWindow(
        { partition: ELECTRON_PARTITION },
        { show: true, width: 1100, height: 800, title: 'DoramyClub — Пройдите проверку безопасности' },
      );
      this.applyStealthAndSession(win);

      win.webContents.on('did-finish-load', async () => {
        try {
          const title = await win.webContents.executeJavaScript('document.title').catch(() => '');
          const html = await win.webContents.executeJavaScript('document.documentElement.innerHTML').catch(() => '');
          if (!this.isChallengeHtml(title, html) && (html.includes('doramy.club') || html.includes('pe-title'))) {
            // Проверка пройдена, куки сохранены в persist:doramyclub — закрываем окно
            setTimeout(() => {
              if (win && !win.isDestroyed()) {
                try {
                  win.close();
                } catch (e) {}
              }
              done();
            }, 1200);
          }
        } catch (e) {}
      });

      win.loadURL(url, { userAgent: this.getActiveUserAgent() });
      win.on('closed', () => {
        done();
      });
    });
  }

  async importCookieAndTest(payload) {
    const ses = this.getSession(ELECTRON_PARTITION);
    let cookieStr = '';
    let userAgent = '';

    if (typeof payload === 'object' && payload !== null) {
      cookieStr = payload.cookie || '';
      userAgent = (payload.userAgent || '').trim();
    } else {
      cookieStr = String(payload || '');
    }

    const cleanVal = cookieStr
      .trim()
      .replace(/^cf_clearance=/i, '')
      .replace(/;.*$/, '');
    if (!cleanVal) {
      throw new Error('Введите значение cookie cf_clearance');
    }

    if (userAgent) {
      this.customUserAgent = userAgent;
      // Персистим рядом с persist-сессией: cf_clearance привязан к UA браузера,
      // после рестарта без сохранённого UA кука молча перестанет приниматься.
      if (!saveProviderUserAgent(this.id, userAgent)) {
        console.warn(`[DoramyClub] Не удалось сохранить User-Agent для cf_clearance (провайдер ${this.id})`);
      }
    }

    await ses.cookies.set({
      url: 'https://doramy.club',
      name: 'cf_clearance',
      value: cleanVal,
      domain: '.doramy.club',
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'no_restriction',
    });

    // Проверяем, работает ли cookie с текущим User-Agent
    const testHtml = await this.fetchViaSessionNet('https://doramy.club/dorama/');
    if (!testHtml) {
      throw new Error('Cookie не принята Cloudflare (возможно, не совпадает User-Agent браузера или cookie устарела)');
    }

    return { success: true };
  }

  async openExternalBrowser(url = 'https://doramy.club/') {
    try {
      const { shell } = require('electron');
      await shell.openExternal(url);
      return { success: true };
    } catch (e) {
      return { success: false, error: e.message };
    }
  }
}

module.exports = DoramyClubProvider;
