const fetch = require('node-fetch');
const cheerio = require('cheerio');

class SeasonvarProvider {
  constructor(options = {}) {
    this.id = 'seasonvar';
    this.name = 'Seasonvar';
    this.baseUrl = (options.baseUrl || 'https://seasonvar.ru').replace(/\/+$/, '');
  }

  async fetchWithTimeout(url, options = {}, timeoutMs = 60000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': this.baseUrl,
        ...(options.headers || {})
      };
      const res = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal
      });
      return res;
    } catch (err) {
      if (err.name === 'AbortError' || err.type === 'system' || err.code === 'ETIMEDOUT') {
        throw new Error(`Превышено время ожидания ответа от Seasonvar. Проверьте интернет-соединение или доступность сайта.`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // Каталог новинок и популярных сериалов Seasonvar
  async getCatalog(category = 'all', page = 1) {
    const url = `${this.baseUrl}/`;
    const res = await this.fetchWithTimeout(url);
    const html = await res.text();
    const $ = cheerio.load(html);
    const items = [];
    const seen = new Set();

    // Парсим обновления сериалов на главной
    $('a[href*="serial-"]').each((i, el) => {
      let href = $(el).attr('href') || '';
      let text = $(el).find('.news_n, .rside-t').text().trim() || $(el).text().trim();

      if (href && text && !seen.has(href)) {
        seen.add(href);
        const fullLink = href.startsWith('http') ? href : `${this.baseUrl}/${href.replace(/^\//, '')}`;
        
        // Извлекаем уникальный числовой ID сериала для постера CDN
        let serialId = $(el).attr('data-id');
        if (!serialId) {
          const matchId = href.match(/serial-(\d+)-/);
          if (matchId) serialId = matchId[1];
        }

        // Очищаем название от серий/сезонов
        let cleanTitle = text.split('\n')[0].trim();
        cleanTitle = cleanTitle.replace(/\s*\(\d+\s*сезон\).*/i, '');

        // Извлекаем постер: прямой CDN Seasonvar по serialId либо изображение со страницы
        let poster = '';
        if (serialId) {
          poster = `https://cdn.svstat.net/oblojka/${serialId}.jpg`;
        } else {
          poster = $(el).find('img').attr('src') || $(el).find('img').attr('data-src') || '';
          if (poster && !poster.startsWith('http')) {
            poster = poster.startsWith('//') ? 'https:' + poster : `${this.baseUrl}/${poster.replace(/^\//, '')}`;
          }
        }

        items.push({
          title: cleanTitle,
          link: fullLink,
          poster: poster || 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80'
        });
      }
    });

    return items;
  }

  // Поиск по сериалам через Seasonvar autocomplete API
  async search(query) {
    const searchUrl = `${this.baseUrl}/autocomplete.php?query=${encodeURIComponent(query)}`;
    const res = await this.fetchWithTimeout(searchUrl, {
      headers: { 'X-Requested-With': 'XMLHttpRequest' }
    });
    const data = await res.json();
    const items = [];

    const suggestions = data && data.suggestions && Array.isArray(data.suggestions.valu) ? data.suggestions.valu : (Array.isArray(data.suggestions) ? data.suggestions : []);
    const slugs = data && Array.isArray(data.data) ? data.data : [];

    if (suggestions.length > 0 && slugs.length > 0) {
      for (let i = 0; i < suggestions.length; i++) {
        const title = suggestions[i];
        const linkSlug = slugs[i];
        if (title && linkSlug) {
          const fullLink = linkSlug.startsWith('http') 
            ? linkSlug 
            : `${this.baseUrl}/${linkSlug.replace(/^\//, '')}`;
          
          let serialId = '';
          if (data.id && data.id[i]) {
            serialId = data.id[i];
          } else {
            const m = linkSlug.match(/serial-(\d+)-/);
            if (m) serialId = m[1];
          }

          const poster = serialId 
            ? `https://cdn.svstat.net/oblojka/${serialId}.jpg` 
            : 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80';

          items.push({
            title: title.replace(/<[^>]*>/g, '').trim(),
            link: fullLink,
            poster: poster
          });
        }
      }
    }

    return items;
  }

  async getActorDramas(actorUrl) {
    return { items: [], actorName: '' };
  }

  // Получение детальной страницы сериала
  async getDetails(url) {
    const res = await this.fetchWithTimeout(url);
    const html = await res.text();
    const $ = cheerio.load(html);

    const title = $('h1').first().text().trim() || $('title').text().replace(/смотреть онлайн.*/i, '').trim();
    
    let poster = $('.poster img, .pgs-sinfo img, .pgs-poster img, .rside-p img').first().attr('src') || '';
    if (!poster) {
      poster = $('meta[property="og:image"]').attr('content') || '';
    }
    
    // Если постер не найден или заглушка, пробуем serialId из URL
    if (!poster || poster.includes('cats.png')) {
      const matchId = url.match(/serial-(\d+)-/);
      if (matchId) {
        poster = `https://cdn.svstat.net/oblojka/${matchId[1]}.jpg`;
      }
    }

    if (poster && !poster.startsWith('http')) {
      poster = poster.startsWith('//') ? 'https:' + poster : `${this.baseUrl}/${poster.replace(/^\//, '')}`;
    }

    let description = $('.pgs-sdescription, .description, [itemprop="description"]').text().trim();
    if (!description) {
      description = $('meta[property="og:description"]').attr('content') || $('meta[name="description"]').attr('content') || '';
    }

    // Извлечение плейлиста Seasonvar
    let playlistUrl = '';
    const plMatch = html.match(/"0":\s*"([^"]+)"/) || html.match(/'0':\s*"([^"]+)"/);
    if (plMatch) {
      playlistUrl = plMatch[1];
    }

    const episodes = [];
    if (playlistUrl) {
      const fullPlaylistUrl = playlistUrl.startsWith('http')
        ? playlistUrl
        : `${this.baseUrl}/${playlistUrl.replace(/^\//, '')}`;

      try {
        const plRes = await this.fetchWithTimeout(fullPlaylistUrl, {
          headers: { Referer: url }
        });
        const plData = await plRes.json();
        
        if (Array.isArray(plData)) {
          plData.forEach((item, index) => {
            const rawFile = item.file || '';
            const epTitle = (item.title || `Серия ${index + 1}`).replace(/<[^>]*>/g, ' ').trim();
            const epNum = parseInt(item.id || (index + 1), 10);

            episodes.push({
              number: epNum,
              title: epTitle,
              link: url, // страница для контекста
              streamData: rawFile // зашифрованная строка файла seasonvar
            });
          });
        }
      } catch (err) {
        console.error('Error fetching seasonvar playlist:', err.message);
      }
    }

    return {
      success: true,
      title: title,
      description: description,
      poster: poster,
      frames: [],
      episodes: episodes,
      actors: [],
      similar: [],
      doramaUrl: url
    };
  }

  // Расшифровка прямой ссылки на видео из плейлиста Seasonvar
  async getStream(epData) {
    let raw = '';
    if (typeof epData === 'string') {
      raw = epData;
    } else if (epData && epData.streamData) {
      raw = epData.streamData;
    }

    if (!raw) {
      throw new Error('Seasonvar stream data missing');
    }

    // Декодирование seasonvar playerjs формата (#2, //b2xvbG8= и base64)
    let clean = raw.replace(/^#2/, '').replace(/\/\/b2xvbG8=/g, '');
    let decoded = Buffer.from(clean, 'base64').toString('utf8');

    if (decoded.startsWith('//')) {
      decoded = 'https:' + decoded;
    }

    return decoded;
  }
}

module.exports = SeasonvarProvider;
