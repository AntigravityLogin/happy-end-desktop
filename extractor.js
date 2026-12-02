// Dorama.land Stream Extractor Module
// Надёжное извлечение HLS-потоков с поддержкой таймаутов, fallback-паттернов и разных зеркал плееров

const fetch = require('node-fetch');

class DoramaStreamExtractor {
  constructor(options = {}) {
    this.timeout = options.timeout || 30000;
  }

  async fetchWithTimeout(url, opts = {}, retries = 4, backoff = 2000) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      try {
        const response = await fetch(url, {
          ...opts,
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        return response;
      } catch (error) {
        clearTimeout(timeoutId);
        const isLastAttempt = attempt === retries;
        const isNetworkOrTimeout = error.name === 'AbortError' || error.code === 'ECONNRESET' || error.code === 'ETIMEDOUT' || error.code === 'ENOTFOUND' || error.message.includes('fetch failed') || error.message.includes('ECONNRESET');
        
        if (isLastAttempt || !isNetworkOrTimeout) {
          throw error;
        }
        
        // Ждем перед следующей попыткой (экспоненциальный бэкофф)
        await new Promise(resolve => setTimeout(resolve, backoff * attempt));
      }
    }
  }

  async getStreamUrl(seriesUrl, pageHtml = null) {
    let html = pageHtml;
    const defaultHeaders = {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Referer': seriesUrl
    };

    if (!html) {
      const pageRes = await this.fetchWithTimeout(seriesUrl, { headers: defaultHeaders });
      if (!pageRes.ok) {
        throw new Error(`Не удалось загрузить страницу серии: HTTP ${pageRes.status}`);
      }
      html = await pageRes.text();
    }

    // 1. Поиск ссылки на iframe плеера (jaswish и другие провайдеры)
    let iframeUrl = '';
    const iframeMatches = [
      html.match(/data-src=["']([^"']*(?:jaswish|player|embed)[^"']*)["']/i),
      html.match(/src=["']([^"']*(?:jaswish|player|embed)[^"']*)["']/i),
      html.match(/\/\/(?:a\.)?jaswish\.com\/[^\s"'\?]+\?[^\s"']+/i)
    ];

    for (const match of iframeMatches) {
      if (match && match[1]) {
        iframeUrl = match[1];
        break;
      } else if (match && match[0]) {
        iframeUrl = match[0];
        break;
      }
    }

    if (!iframeUrl) {
      // Запасной вариант: прямой поиск m3u8 прямо в исходном коде страницы серии
      const directM3u8 = html.match(/https?:\/\/[^\s"']+\.m3u8[^\s"']*/);
      if (directM3u8) {
        return directM3u8[0].replace(/\\/g, '');
      }
      console.error(`[Extractor] Фрейм плеера не найден на странице серии. URL серии: ${seriesUrl}`);
      throw new Error(`Фрейм плеера не найден на странице серии (${seriesUrl})`);
    }

    iframeUrl = iframeUrl.replace(/&amp;/g, '&');
    const fullIframeUrl = iframeUrl.startsWith('http') ? iframeUrl : (iframeUrl.startsWith('//') ? 'https:' + iframeUrl : 'https://' + iframeUrl);

    // 2. Запрос HTML фрейма плеера с корректным заголовком Referer и повторными попытками
    const playerRes = await this.fetchWithTimeout(fullIframeUrl, {
      headers: {
        ...defaultHeaders,
        'Referer': seriesUrl
      }
    });

    if (!playerRes.ok) {
      throw new Error(`Ошибка загрузки плеера: HTTP ${playerRes.status}`);
    }

    const playerHtml = await playerRes.text();

    // 3. Извлечение HLS m3u8 ссылки из JSON-конфигурации или скрипта
    const hlsPatterns = [
      /"hls"\s*:\s*"([^"]+)"/,
      /file\s*:\s*["']([^"']+\.m3u8[^"']*)["']/,
      /src\s*:\s*["']([^"']+\.m3u8[^"']*)["']/,
      /https?:\/\/[^\s"']+\.m3u8[^\s"']*/
    ];

    for (const pattern of hlsPatterns) {
      const match = playerHtml.match(pattern);
      if (match) {
        let streamUrl = (match[1] || match[0]).replace(/\\/g, '');
        if (streamUrl.startsWith('//')) {
          streamUrl = 'https:' + streamUrl;
        }
        return streamUrl;
      }
    }

    throw new Error('HLS поток (.m3u8) не найден в плеере');
  }
}

module.exports = DoramaStreamExtractor;
