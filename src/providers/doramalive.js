const cheerio = require('cheerio');
// fetch — глобальный (Node 22+ / Electron), без node-fetch
const BaseProvider = require('./base-provider');
const { FALLBACK_POSTER } = require('../shared/constants');
const { urlMatchesHosts } = require('../shared/hostname');

const BASE_URL = 'https://ru.doramalivep.ru';
const CVH_API_BASE = 'https://plapi.cdnvideohub.com/api/v1/player/sv';
const ELECTRON_PARTITION = 'persist:doramalive';
const KODIK_HOSTS = ['kodik.info', 'kodikplayer.com', 'kodik.cc', 'kodik.biz', 'kodik.online', 'kodik.tv'];
const ALLOHA_HOSTS = ['standoffyc.com', 'stravers.live'];

// Страница тайтла DLE: /{id}-{slug}.html или конкретная серия /{id}-{slug}/{ep}-seriya.html
const TITLE_PAGE_RE = /\/\d+-[^/]+\.html(?:[?#].*)?$/i;
const EPISODE_PAGE_RE = /\/(\d+)-seriy[ai]\.html(?:[?#].*)?$/i;

function isSubtitleVoice(voiceType) {
  return /субт|sub/i.test(String(voiceType || ''));
}

function isAllohaUrl(url) {
  return urlMatchesHosts(url, ALLOHA_HOSTS) || /[?&]token_movie=/i.test(String(url || ''));
}

class DoramaliveProvider extends BaseProvider {
  constructor() {
    super({
      id: 'doramalive',
      name: 'Doramalive',
      baseUrl: BASE_URL,
      hostnames: ['ru.doramalivep.ru', 'doramalivep.ru'],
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
      if (this.isChallengeHtml(null, text)) {
        return await this.fetchViaElectron(url, postBody);
      }
      return text;
    } catch (err) {
      if (err.name === 'AbortError') {
        throw err;
      }
      if (this.matchesUrl(url)) {
        return await this.fetchViaElectron(url, postBody);
      }
      throw err;
    }
  }

  /** URL страницы каталога: new → /ongoings/, all → /serials/. */
  catalogUrl(category = 'new', page = 1) {
    const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
    const section = category === 'all' ? 'serials' : 'ongoings';
    return pageNum > 1 ? `${this.baseUrl}/${section}/page/${pageNum}/` : `${this.baseUrl}/${section}/`;
  }

  /** Приводит URL серии /{id}-{slug}/{ep}-seriya.html к URL страницы тайтла /{id}-{slug}.html. */
  normalizeTitleUrl(rawUrl) {
    const full = this.normalizeUrl(rawUrl);
    if (!full) return '';
    return full.replace(EPISODE_PAGE_RE, '.html').split('#')[0];
  }

  extractPoster($el) {
    const imgEl = $el.find('img').first();
    const rawSrc = imgEl.attr('data-src') || $el.find('link[itemprop="image"]').attr('href') || imgEl.attr('src') || '';
    return rawSrc && !rawSrc.startsWith('data:') ? this.normalizeUrl(rawSrc) : FALLBACK_POSTER;
  }

  parseCatalogItems(html) {
    const $ = cheerio.load(html);
    const items = [];
    const seen = new Set();

    $('article.short__poster, .poster').each((i, el) => {
      const $el = $(el);
      const linkEl = $el.is('a') ? $el : $el.find('a.poster, a[itemprop="url"], a').first();
      const rawHref = linkEl.attr('href') || '';
      const link = this.normalizeTitleUrl(rawHref);
      if (!link || seen.has(link) || !TITLE_PAGE_RE.test(link)) return;

      const title =
        $el.find('.poster__title').first().text().trim().replace(/\s+/g, ' ') ||
        $el
          .find('meta[itemprop="name"]')
          .attr('content')
          ?.replace(/^Дорама\s+/i, '')
          .trim() ||
        $el
          .find('img')
          .first()
          .attr('alt')
          ?.replace(/^Дорама\s+/i, '')
          .replace(/\s+онлайн$/i, '')
          .trim() ||
        '';
      if (!title) return;

      seen.add(link);
      items.push({ title, link, poster: this.extractPoster($el) });
    });

    return items;
  }

  async getCatalog(category = 'new', page = 1) {
    const html = await this.fetchHtml(this.catalogUrl(category, page));
    return this.parseCatalogItems(html);
  }

  async search(query) {
    const story = typeof query === 'string' ? query.trim() : '';
    if (story.length < 2) {
      throw new Error('Поисковый запрос должен содержать минимум 2 символа');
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

  extractCvhConfig($) {
    const player = $('video-player[data-title-id]').first();
    if (!player.length) return null;
    const titleId = (player.attr('data-title-id') || '').trim();
    const aggregator = (player.attr('data-aggregator') || '').trim();
    const publisherId = (player.attr('data-publisher-id') || '363').trim();
    if (!titleId || !aggregator) return null;
    return { publisherId, aggregator, titleId };
  }

  cvhHeaders() {
    return {
      'User-Agent': this.getUserAgent(),
      Referer: `${this.baseUrl}/`,
      Origin: this.baseUrl,
    };
  }

  async fetchCvhPlaylist(cvh) {
    const params = new URLSearchParams({
      pub: cvh.publisherId,
      aggr: cvh.aggregator,
      id: cvh.titleId,
    });
    const res = await this.fetchWithRetry(
      `${CVH_API_BASE}/playlist?${params.toString()}`,
      { headers: this.cvhHeaders() },
      { timeoutMs: 12000, retries: 2 },
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} от CDNVideoHub playlist`);
    }
    return res.json();
  }

  /**
   * Строит список серий из ответа CDNVideoHub playlist.
   * Дедуплицирует по (season, episode) с приоритетом озвучки над субтитрами.
   */
  buildCvhEpisodes(playlist, doramaUrl, fallbackPageByEp = new Map()) {
    const rawItems = Array.isArray(playlist && playlist.items) ? playlist.items : [];
    const byKey = new Map();

    for (const item of rawItems) {
      const vkId = item && item.vkId ? String(item.vkId).trim() : '';
      if (!vkId) continue;
      const season = Number.parseInt(item.season, 10) || 1;
      const episode = Number.parseInt(item.episode, 10) || 1;
      const key = `${season}:${episode}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, item);
        continue;
      }
      // Заменяем субтитры на полноценную озвучку
      if (isSubtitleVoice(existing.voiceType) && !isSubtitleVoice(item.voiceType)) {
        byKey.set(key, item);
      }
    }

    const picked = Array.from(byKey.values()).sort((a, b) => {
      const sa = Number.parseInt(a.season, 10) || 1;
      const sb = Number.parseInt(b.season, 10) || 1;
      if (sa !== sb) return sa - sb;
      return (Number.parseInt(a.episode, 10) || 1) - (Number.parseInt(b.episode, 10) || 1);
    });

    const seasons = new Set(picked.map((x) => Number.parseInt(x.season, 10) || 1));
    const multiSeason = seasons.size > 1;

    return picked.map((item) => {
      const season = Number.parseInt(item.season, 10) || 1;
      const episode = Number.parseInt(item.episode, 10) || 1;
      const voiceStudio = (item.voiceStudio || '').trim();
      const voiceType = (item.voiceType || '').trim();
      const baseTitle = multiSeason ? `Сезон ${season}, Серия ${episode}` : `Серия ${episode}`;
      const title = voiceStudio ? `${baseTitle} — ${voiceStudio}` : baseTitle;
      return {
        number: episode,
        season,
        title,
        link: `${doramaUrl}#cvh=${season}x${episode}`,
        cvhVkId: String(item.vkId).trim(),
        voiceStudio,
        voiceType,
        episodePageUrl: fallbackPageByEp.get(episode) || '',
        doramaUrl,
      };
    });
  }

  parseEpisodePageLinks($, doramaUrl) {
    const byNum = new Map();
    $('.eps-row a[href]').each((i, el) => {
      const href = $(el).attr('href') || '';
      const match = href.match(EPISODE_PAGE_RE);
      if (!match) return;
      const num = Number.parseInt(match[1], 10);
      if (!Number.isFinite(num) || byNum.has(num)) return;
      byNum.set(num, {
        number: num,
        title: `Серия ${num}`,
        link: this.normalizeUrl(href),
        doramaUrl,
      });
    });
    return Array.from(byNum.values()).sort((a, b) => a.number - b.number);
  }

  extractKodikUrl($) {
    const scoped = $(
      '.ep-pane[data-kind="kodik"] iframe[data-src*="kodik"], .ep-pane[data-kind="kodik"] iframe[src*="kodik"]',
    ).first();
    const iframe = scoped.length
      ? scoped
      : $(
          'iframe[data-src*="kodikplayer.com"], iframe[src*="kodikplayer.com"], iframe[data-src*="kodik.info"]',
        ).first();
    const src = iframe.attr('data-src') || iframe.attr('src') || '';
    return src ? this.normalizeUrl(src) : '';
  }

  extractAllohaUrl($) {
    const iframe = $(
      '.ep-pane[data-kind="alloha"] iframe[data-src], .tabs-block__content iframe[data-src], iframe[src]',
    )
      .toArray()
      .map((el) => $(el).attr('data-src') || $(el).attr('src') || '')
      .find((src) => isAllohaUrl(src));
    return iframe ? this.normalizeUrl(iframe) : '';
  }

  extractFrames($) {
    const frames = [];
    $('.pmovie__screenshots a[data-fslightbox], .pmovie__screenshots img').each((i, el) => {
      const $el = $(el);
      const raw = $el.is('a') ? $el.attr('href') : $el.attr('data-src') || $el.attr('src');
      if (!raw || raw.startsWith('data:')) return;
      const full = this.normalizeUrl(raw);
      if (full && !frames.includes(full)) frames.push(full);
    });
    return frames;
  }

  async getDetails(url) {
    const targetUrl = this.normalizeTitleUrl(url);
    const html = await this.fetchHtml(targetUrl);
    const $ = cheerio.load(html);

    const title = $('h1').first().text().trim().replace(/\s+/g, ' ') || $('title').text().trim();

    let poster =
      $('.pmovie__poster img').first().attr('data-src') ||
      $('.pmovie__poster img').first().attr('src') ||
      $('meta[property="og:image"]').attr('content') ||
      '';
    poster = poster && !poster.startsWith('data:') ? this.normalizeUrl(poster) : FALLBACK_POSTER;

    const descEl = $('.pmovie__description').first().clone();
    descEl.find('script, style, h2, h3').remove();
    let description =
      descEl.text().trim() ||
      $('meta[property="og:description"]').attr('content') ||
      $('meta[name="description"]').attr('content') ||
      '';
    description = description.replace(/\s+/g, ' ').trim();

    const frames = this.extractFrames($);
    const epPageLinks = this.parseEpisodePageLinks($, targetUrl);
    const fallbackPageByEp = new Map(epPageLinks.map((ep) => [ep.number, ep.link]));

    let episodes = [];
    const cvhConfig = this.extractCvhConfig($);
    if (cvhConfig) {
      try {
        const playlist = await this.fetchCvhPlaylist(cvhConfig);
        episodes = this.buildCvhEpisodes(playlist, targetUrl, fallbackPageByEp);
      } catch (err) {
        console.warn(`[Doramalive] Ошибка CDNVideoHub для ${targetUrl}:`, err.message);
      }
    }

    if (episodes.length === 0 && epPageLinks.length > 0) {
      episodes = epPageLinks;
    }

    if (episodes.length === 0) {
      const kodikUrl = this.extractKodikUrl($);
      if (kodikUrl) {
        episodes = [{ title: 'Смотреть онлайн', link: kodikUrl, doramaUrl: targetUrl }];
      }
    }

    if (episodes.length === 0) {
      const allohaUrl = this.extractAllohaUrl($);
      if (allohaUrl) {
        episodes = [{ title: 'Смотреть онлайн', link: allohaUrl, doramaUrl: targetUrl }];
      }
    }

    return {
      success: true,
      doramaUrl: targetUrl,
      title,
      poster,
      description,
      frames,
      episodes,
      actors: [],
      similar: [],
    };
  }

  async fetchCvhStreamUrl(vkId) {
    const res = await this.fetchWithRetry(
      `${CVH_API_BASE}/video/${encodeURIComponent(vkId)}`,
      { headers: this.cvhHeaders() },
      { timeoutMs: 12000, retries: 2 },
    );
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} от CDNVideoHub video`);
    }
    const data = await res.json();
    const hlsUrl = data && data.sources && data.sources.hlsUrl;
    if (data && data.status === 'STATUS_OK' && hlsUrl) {
      return hlsUrl;
    }
    throw new Error('CDNVideoHub не вернул HLS-поток');
  }

  async resolveEpisodePageStream(pageUrl, refererUrl) {
    const html = await this.fetchHtml(pageUrl);
    const $ = cheerio.load(html);

    const kodikUrl = this.extractKodikUrl($);
    if (kodikUrl) {
      return this.extractKodikStreamViaElectron(kodikUrl, pageUrl || refererUrl);
    }

    const cvhConfig = this.extractCvhConfig($);
    if (cvhConfig) {
      const epMatch = String(pageUrl).match(EPISODE_PAGE_RE);
      const epNum = epMatch ? Number.parseInt(epMatch[1], 10) : 1;
      const playlist = await this.fetchCvhPlaylist(cvhConfig);
      const built = this.buildCvhEpisodes(playlist, this.normalizeTitleUrl(pageUrl));
      const target = built.find((ep) => ep.number === epNum) || built[0];
      if (target && target.cvhVkId) {
        return this.fetchCvhStreamUrl(target.cvhVkId);
      }
    }

    if (this.extractAllohaUrl($)) {
      throw new Error('Для этой серии доступен только плеер Alloha, прямое воспроизведение пока не поддерживается.');
    }

    throw new Error('Не удалось найти поддерживаемый плеер на странице серии Doramalive');
  }

  async getStream(episodePayload, episodeLink) {
    let targetUrl = episodeLink || episodePayload;
    let refererUrl = `${this.baseUrl}/`;
    let cvhVkId = '';
    let episodePageUrl = '';

    if (typeof episodePayload === 'object' && episodePayload !== null) {
      targetUrl = episodePayload.link || episodePayload.episodeLink || episodePayload.url || targetUrl;
      refererUrl = episodePayload.doramaUrl || refererUrl;
      cvhVkId = episodePayload.cvhVkId || '';
      episodePageUrl = episodePayload.episodePageUrl || '';
    }

    if (cvhVkId) {
      try {
        return await this.fetchCvhStreamUrl(cvhVkId);
      } catch (err) {
        if (!episodePageUrl) throw err;
        console.warn(`[Doramalive] Fallback с CDNVideoHub на страницу серии ${episodePageUrl}:`, err.message);
        return this.resolveEpisodePageStream(episodePageUrl, refererUrl);
      }
    }

    if (!targetUrl || typeof targetUrl !== 'string') {
      throw new Error('Не указана ссылка на видео');
    }

    if (targetUrl.includes('.m3u8')) {
      return targetUrl;
    }

    if (urlMatchesHosts(targetUrl, KODIK_HOSTS)) {
      return this.extractKodikStreamViaElectron(this.normalizeUrl(targetUrl), refererUrl);
    }

    if (isAllohaUrl(targetUrl)) {
      throw new Error('Плеер Alloha пока не поддерживается для прямого воспроизведения в Doramalive.');
    }

    if (this.matchesUrl(targetUrl) && EPISODE_PAGE_RE.test(targetUrl)) {
      return this.resolveEpisodePageStream(this.normalizeUrl(targetUrl), refererUrl);
    }

    throw new Error('Не удалось получить прямой видеопоток для Doramalive');
  }
}

module.exports = DoramaliveProvider;
