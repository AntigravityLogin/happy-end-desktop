const cheerio = require('cheerio');
// fetch — глобальный (Node 22+ / Electron), без node-fetch
const BaseProvider = require('./base-provider');
const { FALLBACK_POSTER } = require('../shared/constants');
const { urlMatchesHosts } = require('../shared/hostname');

const BASE_URL = 'https://amd.online';
const ELECTRON_PARTITION = 'persist:amd';
const ASER_HOSTS = ['aser.pro'];
const KODIK_HOSTS = ['kodikplayer.com'];
const RUTUBE_HOSTS = ['rutube.ru'];
// Страница тайтла DLE: /{id}-{slug}.html (отсекает подборки, категории и пр.)
const TITLE_PAGE_RE = /\/\d+-[^/]+\.html(?:[?#].*)?$/i;

class AmdProvider extends BaseProvider {
  constructor() {
    super({
      id: 'amd',
      name: 'AniMedia',
      baseUrl: BASE_URL,
      hostnames: ['amd.online', 'www.amd.online'],
      partition: ELECTRON_PARTITION,
    });
  }

  fetchViaElectron(url, postBody = null) {
    return super.fetchHtmlViaElectron(url, {
      timeoutMs: 35000,
      settleMs: 800,
      postBody,
    });
  }

  async fetchHtml(url, options = {}) {
    const postBody = options.method === 'POST' ? options.body : null;
    try {
      const res = await this.fetchWithRetry(
        url,
        {
          ...options,
          headers: {
            'User-Agent': this.getUserAgent(),
            'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
            ...(options.headers || {}),
          },
        },
        { timeoutMs: 20000, retries: 1 },
      );
      if (res.status === 403 || res.status === 503) {
        return await this.fetchViaElectron(url, postBody);
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} при загрузке ${url}`);
      }
      const text = await res.text();
      // title неизвестен (прямой fetch) — проверяем только HTML на маркеры челленджа
      if (this.isChallengeHtml(null, text)) {
        return await this.fetchViaElectron(url, postBody);
      }
      return text;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw err;
      }
      // При сетевой блокировке/ошибке fetch пробуем fallback через Electron для amd.online
      if (this.matchesUrl(url)) {
        return await this.fetchViaElectron(url, postBody);
      }
      throw err;
    }
  }

  /** URL страницы каталога по категории (чистый helper, без сети). */
  catalogUrl(category = 'new', page = 1) {
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    if (category === 'all') {
      return pageNum > 1
        ? `${this.baseUrl}/ongoingi/page/${pageNum}/`
        : `${this.baseUrl}/ongoingi/`;
    }
    // 'new' и прочие категории — fallback на новые тайтлы
    return pageNum > 1 ? `${this.baseUrl}/page/${pageNum}/` : `${this.baseUrl}/`;
  }

  /** Достать постер блока: data-src важнее src, data:-URI не годятся. */
  extractPoster($el) {
    const imgEl = $el.find('img').first();
    const rawSrc = imgEl.attr('data-src') || imgEl.attr('src') || '';
    return rawSrc && !rawSrc.startsWith('data:') ? this.normalizeUrl(rawSrc) : FALLBACK_POSTER;
  }

  parseCatalogItems(html) {
    const $ = cheerio.load(html);
    const items = [];
    const seen = new Set();

    const pushItem = (href, title, $el) => {
      const link = this.normalizeUrl(href);
      if (!link || !title || seen.has(link) || !TITLE_PAGE_RE.test(link)) return;
      seen.add(link);
      items.push({ title, link, poster: this.extractPoster($el) });
    };

    // Карточки листинга: .shortstory (DLE-классика), .ac-card, .fan-card (главная), .poster (ongoingi/поиск)
    $('.shortstory, .ac-card, .fan-card, .poster').each((i, el) => {
      const $el = $(el);
      const linkEl = $el.is('a')
        ? $el
        : $el.find('a.ac-card__title-link, a.fan-card, h2 a, h3 a, a').first();
      const title =
        $el.find('.fan-card__title').first().text().trim().replace(/\s+/g, ' ') ||
        $el.find('.poster__title').first().text().trim().replace(/\s+/g, ' ') ||
        linkEl.text().trim().replace(/\s+/g, ' ') ||
        $el.find('.ac-card__name, .zagolovki').first().text().trim().replace(/\s+/g, ' ') ||
        $el.find('img').first().attr('alt') ||
        '';
      pushItem(linkEl.attr('href') || '', title, $el);
    });

    // Fallback: якоря на страницы тайтлов вне карточек (поиск и пр.),
    // кроме служебных блоков (рецензии, комментарии, шапка/подвал)
    if (items.length === 0) {
      $('a[href]').each((i, el) => {
        const $el = $(el);
        const href = $el.attr('href') || '';
        if (!TITLE_PAGE_RE.test(href)) return;
        if (
          $el.closest('header, footer, nav, .last-reviews-block, .comments, [class*="review"]').length
        )
          return;
        const title =
          $el.find('.fan-card__title').first().text().trim().replace(/\s+/g, ' ') ||
          $el.text().trim().replace(/\s+/g, ' ') ||
          $el.find('img').first().attr('alt') ||
          '';
        pushItem(href, title, $el);
      });
    }

    return items;
  }

  async getCatalog(category = 'new', page = 1) {
    const html = await this.fetchHtml(this.catalogUrl(category, page));
    return this.parseCatalogItems(html);
  }

  async search(query) {
    const story = typeof query === 'string' ? query.trim() : '';
    if (story.length < 3 || story.length > 25) {
      throw new Error('Поисковый запрос должен содержать от 3 до 25 символов');
    }
    const body = `do=search&subaction=search&story=${encodeURIComponent(story)}`;
    const html = await this.fetchHtml(`${this.baseUrl}/index.php?do=search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: `${this.baseUrl}/`,
      },
      body,
    });
    return this.parseCatalogItems(html);
  }

  async getActorDramas() {
    return { success: false, items: [], actorName: '' };
  }

  /**
   * Серии из #elementb: data-vlnk — прямая embed-ссылка плеера,
   * href — страница серии (сохраняем в payload). Серии без data-vlnk
   * (невышедшие ведут на index.php?do=nz&id=...) пропускаем.
   */
  parseEpisodes(html, doramaUrl) {
    const $ = cheerio.load(html);
    const episodes = [];
    const seenVids = new Set();

    // #elementb на странице тайтла дублируется (spike: 346 якорей = 173 серии) — дедуп по data-vid
    $('#elementb a[data-vid]').each((i, el) => {
      const $el = $(el);
      const vid = $el.attr('data-vid');
      const vlnk = ($el.attr('data-vlnk') || '').trim();
      if (!vid || seenVids.has(vid) || !vlnk || vlnk.includes('do=nz')) return;
      seenVids.add(vid);
      episodes.push({
        title: `Серия ${vid}`,
        link: vlnk,
        href: this.normalizeUrl($el.attr('href') || ''),
        doramaUrl,
      });
    });

    return episodes;
  }

  extractKodikUrl($) {
    const iframe = $('iframe.amd-kodik-iframe, iframe[src*="kodikplayer.com"], iframe[data-src*="kodikplayer.com"]').first();
    const src = iframe.attr('data-src') || iframe.attr('src') || '';
    return src ? this.normalizeUrl(src) : '';
  }

  async getDetails(url) {
    const targetUrl = this.normalizeUrl(url);
    const html = await this.fetchHtml(targetUrl);
    const $ = cheerio.load(html);

    const title = $('h1').first().text().trim() || $('title').text().trim();

    let poster =
      $('meta[property="og:image"]').attr('content') ||
      $('img[src*="/uploads/posts/"]').first().attr('src') ||
      $('img[data-src*="/uploads/posts/"]').first().attr('data-src') ||
      '';
    poster = poster && !poster.startsWith('data:') ? this.normalizeUrl(poster) : FALLBACK_POSTER;

    let description =
      $('#amd-desc').text().trim() || $('meta[name="description"]').attr('content') || '';
    description = description.replace(/\s+/g, ' ').trim();

    // Жанры из .amd-tags; баг шаблона {worldart_tags} отфильтровываем
    const genres = $('.amd-tags a')
      .map((i, el) => $(el).text().trim().replace(/\s+/g, ' '))
      .get()
      .filter((g) => g && g !== '{worldart_tags}');

    let episodes = this.parseEpisodes(html, targetUrl);

    // Fallback: серий в #elementb нет, но есть Kodik iframe — одна серия-заглушка
    if (episodes.length === 0) {
      const kodikUrl = this.extractKodikUrl($);
      if (kodikUrl) {
        episodes = [{ title: 'Смотреть онлайн', link: kodikUrl, href: kodikUrl, doramaUrl: targetUrl }];
      }
    }

    return {
      success: true,
      doramaUrl: targetUrl,
      title,
      poster,
      description,
      genres,
      episodes,
      actors: [],
    };
  }

  /** Извлечь URL потока (.m3u8 в приоритете, иначе .mp4) из текста embed-страницы. */
  extractStreamUrl(text) {
    // В aser.pro URL экранирован как https:\/\/a1.aser.pro\/...\hls\/index.m3u8 — снимаем экранирование
    const unescaped = (text || '').replace(/\\\//g, '/');
    const hlsMatch = unescaped.match(/https?:\/\/[^\s"'<>]+\.m3u8(?:\?[^\s"'<>]*)?/i);
    if (hlsMatch) return hlsMatch[0];
    const mp4Match = unescaped.match(/https?:\/\/[^\s"'<>]+\.mp4(?:\?[^\s"'<>]*)?/i);
    return mp4Match ? mp4Match[0] : '';
  }

  async getStream(episodePayload, episodeLink) {
    let targetUrl = episodeLink || episodePayload;
    let refererUrl = `${this.baseUrl}/`;
    if (typeof episodePayload === 'object' && episodePayload !== null) {
      targetUrl = episodePayload.link || episodePayload.episodeLink || episodePayload.url || targetUrl;
      refererUrl = episodePayload.doramaUrl || refererUrl;
    }

    if (!targetUrl || typeof targetUrl !== 'string') {
      throw new Error('Не указана ссылка на видео');
    }

    if (targetUrl.includes('.m3u8')) {
      return targetUrl;
    }

    // Rutube прямого потока в приложении не отдаёт (проверено spike) — честная ошибка серии
    if (urlMatchesHosts(targetUrl, RUTUBE_HOSTS)) {
      throw new Error(
        'Поток Rutube недоступен для прямого воспроизведения. Выберите серию с плеером AniMedia (aser.pro) или Kodik.',
      );
    }

    // aser.pro/vod/{id}: embed-страница с Referer отдаёт прямой HLS в inline-скрипте
    if (urlMatchesHosts(targetUrl, ASER_HOSTS)) {
      const embedHtml = await this.fetchHtml(targetUrl, {
        headers: { Referer: `${this.baseUrl}/` },
      });
      const streamUrl = this.extractStreamUrl(embedHtml);
      if (streamUrl) return streamUrl;
      throw new Error('Не удалось получить прямой видеопоток aser.pro (AniMedia)');
    }

    // Kodik: перехват HLS headless-окном из BaseProvider (без своей копии)
    if (urlMatchesHosts(targetUrl, KODIK_HOSTS)) {
      return this.extractKodikStreamViaElectron(this.normalizeUrl(targetUrl), refererUrl);
    }

    throw new Error('Не удалось получить прямой видеопоток для AniMedia');
  }
}

module.exports = AmdProvider;
