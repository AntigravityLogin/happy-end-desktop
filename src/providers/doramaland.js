const fetch = require('node-fetch');
const cheerio = require('cheerio');
const DoramaStreamExtractor = require('../../extractor');

const BASE_URL = 'https://v30.doramaland.plus';
const streamExtractor = new DoramaStreamExtractor({ timeout: 30000 });

async function fetchWithTimeout(url, options = {}, timeoutMs = 30000, retries = 3, backoff = 1500) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...options,
        signal: controller.signal
      });
      clearTimeout(timer);
      return res;
    } catch (error) {
      clearTimeout(timer);
      const isLastAttempt = attempt === retries;
      const isNetworkOrTimeout = error.name === 'AbortError' || error.code === 'ECONNRESET' || error.code === 'ETIMEDOUT' || error.message.includes('fetch failed');
      if (isLastAttempt || !isNetworkOrTimeout) {
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, backoff * attempt));
    }
  }
}

class DoramaLandProvider {
  constructor() {
    this.id = 'doramaland';
    this.name = 'DoramaLand';
    this.baseUrl = BASE_URL;
  }

  async getCatalog(category = 'all', page = 1) {
    if (category === 'new') {
      return this.getNewEpisodes(page);
    }
    return this.getSerialsList('/dramas-online', page);
  }

  async getSerialsList(endpoint, page = 1) {
    const limit = 20;
    const offset = (page - 1) * limit;
    const apiUrl = `${this.baseUrl}/api/v2/html/serials?limit=${limit}&offset=${offset}`;
    const res = await fetchWithTimeout(apiUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' }
    });
    const data = await res.json();
    const rawItems = data.items || [];

    return rawItems.map(item => {
      let poster = '';
      if (item.poster) {
        poster = item.poster.x1 || item.poster.x2 || '';
      }
      const fullPoster = poster.startsWith('http') ? poster : this.baseUrl + poster;
      const fullLink = item.url.startsWith('http') ? item.url : this.baseUrl + item.url;

      return {
        title: item.name.replace(/^Дорама\s*/, ''),
        link: fullLink,
        poster: fullPoster
      };
    });
  }

  async getNewEpisodes(page = 1) {
    const apiUrl = `${this.baseUrl}/api/v2/html/episodes?page=${page}`;
    const res = await fetchWithTimeout(apiUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'X-Requested-With': 'XMLHttpRequest'
      }
    });
    const html = await res.text();
    const $ = cheerio.load(html);

    const serialMap = new Map();
    $('.short-cinematic').each((i, el) => {
      const titleEl = $(el).find('.short-cinematic__title');
      const title = titleEl.text().trim();
      const linkEl = $(el).find('a').first();
      let link = linkEl.attr('href');
      let poster = $(el).find('img').attr('data-src') || $(el).find('img').attr('src');

      if (link && link.includes('#')) {
        link = link.split('#')[0];
      }

      if (title && link) {
        const fullLink = link.startsWith('http') ? link : this.baseUrl + link;
        let fullPoster = '';
        if (poster) {
          fullPoster = poster.startsWith('http') ? poster : this.baseUrl + poster;
        }

        if (!serialMap.has(title)) {
          serialMap.set(title, {
            title: title,
            link: fullLink,
            poster: fullPoster
          });
        }
      }
    });

    return Array.from(serialMap.values());
  }

  async search(query) {
    const url = `${this.baseUrl}/search?q=${encodeURIComponent(query)}`;
    const res = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      }
    });
    const html = await res.text();
    const $ = cheerio.load(html);
    const items = [];
    const seen = new Set();

    $('.search-item').each((i, el) => {
      let title = $(el).find('.search-item__title').text().trim();
      if (!title) title = $(el).find('h2, h3').first().text().trim();
      let link = $(el).find('a').first().attr('href') || '';
      let poster = $(el).find('img').attr('data-src') || $(el).find('img').attr('src') || '';

      if (link && !link.startsWith('http')) link = this.baseUrl + link;
      if (poster && !poster.startsWith('http')) poster = this.baseUrl + poster;

      if (title && link && !seen.has(link)) {
        seen.add(link);
        items.push({
          title: title.replace(/^Дорама\s*/i, ''),
          link: link,
          poster: poster
        });
      }
    });

    return items;
  }

  async getActorDramas(actorUrl) {
    const targetUrl = actorUrl.startsWith('http') ? actorUrl : this.baseUrl + actorUrl;
    const res = await fetchWithTimeout(targetUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' }
    });
    if (!res.ok) {
      throw new Error(`Ошибка загрузки страницы актера: HTTP ${res.status}`);
    }
    const html = await res.text();
    const $ = cheerio.load(html);

    let actorName = $('h1').text().trim().replace(/ дорамы смотреть онлайн/i, '').replace(/^Актёр\s*/i, '').replace(/^Актриса\s*/i, '');

    const items = [];
    const seen = new Set();
    $('.search-item').each((i, el) => {
      let title = $(el).find('.search-item__title').text().trim();
      if (!title) title = $(el).find('h2, h3').first().text().trim();
      let link = $(el).find('a').first().attr('href') || '';
      let poster = $(el).find('img').attr('data-src') || $(el).find('img').attr('src') || '';

      if (link && !link.startsWith('http')) link = this.baseUrl + link;
      if (poster && !poster.startsWith('http')) poster = this.baseUrl + poster;

      if (title && link && !seen.has(link)) {
        seen.add(link);
        items.push({
          title: title.replace(/^Дорама\s*/i, ''),
          link: link,
          poster: poster
        });
      }
    });

    return { items, actorName };
  }

  async getDetails(url) {
    let targetUrl = url;
    if (targetUrl.includes('-seriya') || targetUrl.includes('-serija')) {
      let clean = targetUrl.replace(this.baseUrl, '');
      clean = clean.replace(/-\d+-seriy[ai].*$/, '');
      targetUrl = this.baseUrl + clean;
    }

    const res = await fetchWithTimeout(targetUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' }
    });
    const html = await res.text();
    const $ = cheerio.load(html);

    const episodesMap = new Map();
    $('a').each((i, el) => {
      let href = $(el).attr('href');
      let text = $(el).attr('title') || $(el).text().trim();

      if (href && (href.includes('-seriya') || href.includes('-serija')) && !href.includes('#') && !href.includes('/storage/')) {
        const lowerText = text.toLowerCase();
        const isFilteredEp = 
          lowerText.includes('автосабы') || 
          lowerText.includes('субтитры') ||
          lowerText.includes('трейлер');

        if (!isFilteredEp) {
          href = href.split('#')[0];
          const matchNum = href.match(/[-_](\d+)-seriy[ai]/);
          if (matchNum) {
            const epNum = parseInt(matchNum[1], 10);
            const fullLink = href.startsWith('http') ? href : this.baseUrl + href;
            if (!episodesMap.has(epNum)) {
              episodesMap.set(epNum, {
                number: epNum,
                title: `Серия ${epNum}`,
                link: fullLink
              });
            }
          }
        }
      }
    });

    const episodes = Array.from(episodesMap.values()).sort((a, b) => a.number - b.number);

    let poster = '';
    $('img').each((i, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src');
      const alt = $(el).attr('alt') || '';
      if (src && (src.includes('/serials/') || alt.toLowerCase().includes('постер'))) {
        poster = src.startsWith('http') ? src : this.baseUrl + src;
      }
    });
    if (!poster) {
      const ogImage = $('meta[property="og:image"]').attr('content');
      if (ogImage) poster = ogImage.startsWith('http') ? ogImage : this.baseUrl + ogImage;
    }

    let descHtml = '';
    const spoilerElem = $('.spoiler__content').first();
    if (spoilerElem.length > 0) {
      spoilerElem.find('img, script, style, svg, iframe').remove();
      descHtml = spoilerElem.html() || '';
    }
    if (!descHtml) {
      const descElem = $('.serial-description').first();
      if (descElem.length > 0) {
        descElem.find('img, script, style, svg, iframe, h3').remove();
        descHtml = descElem.html() || '';
      }
    }
    if (!descHtml) {
      descHtml = $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content') || '';
    }
    if (descHtml) {
      const $d = cheerio.load(descHtml);
      $d('a').each((i, el) => {
        const t = $d(el).text().toLowerCase();
        if (t.includes('смотреть') || t.includes('онлайн') || t.includes('читать')) {
          $d(el).remove();
        }
      });
      $d('*').each((i, el) => {
        if ($d(el).children().length === 0) {
          const txt = $d(el).text();
          if (txt && txt.toLowerCase().includes('кадр из дорамы')) {
            $d(el).remove();
          }
        }
      });
      $d('script, style, iframe, .button, a.button').remove();
      descHtml = $d.html();
    }

    const frames = [];
    $('#frames-slider img').each((i, el) => {
      const src = $(el).attr('data-original') || $(el).attr('data-srcset') || $(el).attr('data-src') || $(el).attr('src');
      if (src) {
        let cleanSrc = src.split(' ')[0];
        const fullSrc = cleanSrc.startsWith('http') ? cleanSrc : this.baseUrl + cleanSrc;
        if (!frames.includes(fullSrc) && !fullSrc.includes('pixel.png')) {
          frames.push(fullSrc);
        }
      }
    });

    let serialId = '';
    $('script').each((i, el) => {
      const text = $(el).text();
      const m = text.match(/cinema_id:\s*(\d+)/);
      if (m) serialId = m[1];
    });
    if (!serialId) {
      $('[data-serial-id], [data-id]').each((i, el) => {
        const id = $(el).attr('data-serial-id') || $(el).attr('data-id');
        if (id && /^\d+$/.test(id)) serialId = id;
      });
    }

    let actors = [];
    if (serialId) {
      try {
        const actorsRes = await fetchWithTimeout(`${this.baseUrl}/api/v2/actors/${serialId}/slider`, {
          headers: { 'X-Requested-With': 'XMLHttpRequest', 'User-Agent': 'Mozilla/5.0' }
        });
        if (actorsRes.ok) {
          const actorsHtml = await actorsRes.text();
          const $a = cheerio.load(actorsHtml);
          $a('.swiper-slide').each((i, el) => {
            const a = $a(el).find('a');
            const name = a.find('.actors-slider__name').text().trim() || a.attr('title') || '';
            let photo = a.find('img').attr('data-src') || a.find('img').attr('src') || '';
            if (photo && !photo.startsWith('http')) photo = this.baseUrl + photo;
            let link = a.attr('href') || '';
            if (link && !link.startsWith('http')) link = this.baseUrl + link;
            if (name) actors.push({ name, photo, link });
          });
        }
      } catch (e) {
        console.error('Failed to fetch actors:', e.message);
      }
    }

    const similar = [];
    $('.similar-serials .catalog-item').each((i, el) => {
      const title = $(el).find('.catalog-item__title').text().trim();
      let link = $(el).find('a').attr('href') || '';
      let poster = $(el).find('img').attr('data-src') || $(el).find('img').attr('src') || '';
      if (link && !link.startsWith('http')) link = this.baseUrl + link;
      if (poster && !poster.startsWith('http')) poster = this.baseUrl + poster;
      if (title && link) {
        similar.push({ title, link, poster });
      }
    });

    return {
      success: true,
      title: $('h1').text().trim(),
      description: descHtml,
      poster: poster,
      frames: frames,
      episodes: episodes,
      actors: actors,
      similar: similar,
      doramaUrl: targetUrl
    };
  }

  async getStream(episodePayload) {
    let targetUrl = typeof episodePayload === 'object' ? (episodePayload.link || episodePayload.url) : episodePayload;
    if (targetUrl && !targetUrl.startsWith('http')) {
      targetUrl = this.baseUrl + targetUrl;
    }
    return await streamExtractor.getStreamUrl(targetUrl);
  }
}

module.exports = DoramaLandProvider;
