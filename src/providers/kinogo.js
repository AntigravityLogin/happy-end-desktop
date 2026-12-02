const cheerio = require('cheerio');
const fetch = require('node-fetch');

const BASE_URL = 'https://kinogo.ec';
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const FALLBACK_POSTER = 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80';

class KinogoProvider {
  constructor() {
    this.id = 'kinogo';
    this.name = 'Kinogo';
    this.baseUrl = BASE_URL;
  }

  normalizeUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    const u = rawUrl.trim();
    if (u.startsWith('//')) return 'https:' + u;
    if (u.startsWith('http://') || u.startsWith('https://')) return u;
    return `${this.baseUrl}${u.startsWith('/') ? '' : '/'}${u}`;
  }

  async fetchHtml(url, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
          ...(options.headers || {})
        }
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} при загрузке ${url}`);
      }
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  parseCatalogItems(html) {
    const $ = cheerio.load(html);
    const items = [];
    const seen = new Set();

    $('.shortstory').each((i, el) => {
      const $el = $(el);
      const linkEl = $el.find('h2 a, .zagolovki a, a').first();
      const href = linkEl.attr('href') || '';
      const title = linkEl.text().trim();

      if (!href || !title || seen.has(href)) return;
      seen.add(href);

      const imgEl = $el.find('img').first();
      const rawSrc = imgEl.attr('data-src') || imgEl.attr('src') || '';
      const poster = rawSrc && !rawSrc.startsWith('data:')
        ? this.normalizeUrl(rawSrc)
        : FALLBACK_POSTER;

      items.push({
        title,
        link: this.normalizeUrl(href),
        poster
      });
    });

    return items;
  }

  async getCatalog(category = 'all', page = 1) {
    let url = `${this.baseUrl}/`;
    if (category === 'all') {
      url = page > 1 ? `${this.baseUrl}/serialy/page/${page}/` : `${this.baseUrl}/serialy/`;
    } else if (page > 1) {
      url = `${this.baseUrl}/page/${page}/`;
    }

    const html = await this.fetchHtml(url);
    return this.parseCatalogItems(html);
  }

  async search(query) {
    const body = `do=search&subaction=search&story=${encodeURIComponent(query)}`;
    const html = await this.fetchHtml(`${this.baseUrl}/index.php?do=search`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Referer': `${this.baseUrl}/`
      },
      body
    });
    return this.parseCatalogItems(html);
  }

  async getActorDramas() {
    return { success: false, items: [], actorName: '' };
  }

  extractDatavexEmbedUrl($) {
    const tabSrc = $('.video-tabs li[data-src*="datavex"], .video-tabs li[data-src]').first().attr('data-src');
    if (tabSrc) return this.normalizeUrl(tabSrc);
    const iframe = $('iframe[data-src*="datavex"], iframe[src*="datavex"], iframe[data-src], iframe[src]').first();
    return this.normalizeUrl(iframe.attr('data-src') || iframe.attr('src') || '');
  }

  parseDatavexEpisodes(embedHtml, doramaUrl) {
    const episodes = [];

    // Сериалы: playlist.seasons
    const seasonsMatch = embedHtml.match(/seasons\s*:\s*(\[\{[\s\S]*?\}\])\s*,?\s*\n/);
    if (seasonsMatch) {
      try {
        const seasons = JSON.parse(seasonsMatch[1]);
        // Сортируем сезоны по возрастанию номера
        seasons.sort((a, b) => Number(a.season) - Number(b.season));
        for (const s of seasons) {
          if (s.blocked || !Array.isArray(s.episodes)) continue;
          const seasonNum = s.season;
          for (const ep of s.episodes) {
            const streamUrl = ep.hls || '';
            if (!streamUrl) continue;
            const epNum = ep.episode || (episodes.length + 1);
            episodes.push({
              title: seasons.length > 1 ? `Сезон ${seasonNum}, Серия ${epNum}` : `Серия ${epNum}`,
              link: streamUrl,
              doramaUrl
            });
          }
        }
      } catch (err) {
        console.warn('[Kinogo] Не удалось распарсить seasons из datavex:', err.message);
      }
    }

    // Фильмы: одиночный source.hls
    if (episodes.length === 0) {
      const hlsMatch = embedHtml.match(/source\s*:\s*\{[\s\S]*?hls\s*:\s*"([^"]+)"/);
      if (hlsMatch && hlsMatch[1]) {
        episodes.push({
          title: 'Смотреть фильм',
          link: hlsMatch[1],
          doramaUrl
        });
      }
    }

    return episodes;
  }

  async getDetails(url) {
    const targetUrl = this.normalizeUrl(url);
    const html = await this.fetchHtml(targetUrl);
    const $ = cheerio.load(html);

    const title = $('h1').first().text().trim() || $('title').text().trim();

    let poster = $('img[src*="/uploads/mini/"]').first().attr('src')
      || $('img[data-src*="/uploads/mini/"]').first().attr('data-src')
      || $('meta[property="og:image"]').attr('content')
      || '';
    poster = poster && !poster.startsWith('data:') ? this.normalizeUrl(poster) : FALLBACK_POSTER;

    let description = $('.description__block').children().not('.nd-flex, script, style').text().trim()
      || $('meta[name="description"]').attr('content')
      || '';
    description = description.replace(/\s+/g, ' ').trim();

    const embedUrl = this.extractDatavexEmbedUrl($);
    let episodes = [];

    if (embedUrl && embedUrl.includes('datavex')) {
      try {
        const embedHtml = await this.fetchHtml(embedUrl, {
          headers: { 'Referer': `${this.baseUrl}/` }
        });
        episodes = this.parseDatavexEpisodes(embedHtml, targetUrl);
      } catch (err) {
        console.warn('[Kinogo] Ошибка загрузки datavex embed:', err.message);
      }
    }

    if (episodes.length === 0 && embedUrl) {
      episodes.push({
        title: 'Смотреть онлайн',
        link: embedUrl,
        doramaUrl: targetUrl
      });
    }

    return {
      success: true,
      doramaUrl: targetUrl,
      title,
      poster,
      description,
      episodes,
      actors: []
    };
  }

  async getStream(episodePayload, episodeLink) {
    let targetUrl = episodeLink || episodePayload;
    if (typeof episodePayload === 'object' && episodePayload !== null) {
      targetUrl = episodePayload.link || episodePayload.episodeLink || episodePayload.url || targetUrl;
    }

    if (!targetUrl || typeof targetUrl !== 'string') {
      throw new Error('Не указана ссылка на видео');
    }

    if (targetUrl.includes('.m3u8')) {
      return targetUrl;
    }

    if (targetUrl.includes('datavex')) {
      const embedHtml = await this.fetchHtml(targetUrl, {
        headers: { 'Referer': `${this.baseUrl}/` }
      });
      const eps = this.parseDatavexEpisodes(embedHtml, targetUrl);
      if (eps.length > 0 && eps[0].link) {
        return eps[0].link;
      }
    }

    throw new Error('Не удалось получить прямой видеопоток для Kinogo');
  }
}

module.exports = KinogoProvider;
