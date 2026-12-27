// Dorama.land Stream Extractor Module
// Надёжное извлечение HLS-потоков с поддержкой таймаутов, fallback-паттернов и разных зеркал плееров

// Используется глобальный fetch (Node 22+ / Electron main process), зависимость node-fetch не нужна.
const { USER_AGENT } = require('./src/shared/constants');

class DoramaStreamExtractor {
  constructor(options = {}) {
    this.timeout = options.timeout || 30000;
    this.userAgent = options.userAgent || USER_AGENT;
    // Инжекция fetch — для тестов без сети
    this.fetchImpl = options.fetchImpl || ((...args) => fetch(...args));
  }

  async fetchWithTimeout(url, opts = {}, retries = 4, backoff = 2000) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      try {
        const response = await this.fetchImpl(url, {
          ...opts,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);
        return response;
      } catch (error) {
        clearTimeout(timeoutId);
        const isLastAttempt = attempt === retries;
        const errCode = error.code || error.cause?.code;
        const isNetworkOrTimeout =
          error.name === 'AbortError' ||
          errCode === 'ECONNRESET' ||
          errCode === 'ETIMEDOUT' ||
          errCode === 'ENOTFOUND' ||
          error.message?.includes('fetch failed') ||
          error.message?.includes('ECONNRESET');

        if (isLastAttempt || !isNetworkOrTimeout) {
          throw error;
        }

        // Ждем перед следующей попыткой (экспоненциальный бэкофф)
        await new Promise((resolve) => setTimeout(resolve, backoff * attempt));
      }
    }
  }

  async getStreamUrl(seriesUrl, pageHtml = null) {
    let html = pageHtml;
    const defaultHeaders = {
      'User-Agent': this.userAgent,
      Referer: seriesUrl,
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
      html.match(/\/\/(?:a\.)?jaswish\.com\/[^\s"'\?]+\?[^\s"']+/i),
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
    let fullIframeUrl;
    if (iframeUrl.startsWith('http://') || iframeUrl.startsWith('https://')) {
      fullIframeUrl = iframeUrl;
    } else if (iframeUrl.startsWith('//')) {
      fullIframeUrl = 'https:' + iframeUrl;
    } else if (iframeUrl.startsWith('/')) {
      fullIframeUrl = new URL(iframeUrl, seriesUrl).toString();
    } else {
      fullIframeUrl = 'https://' + iframeUrl;
    }

    // 2. Запрос HTML фрейма плеера с корректным заголовком Referer и повторными попытками
    const playerRes = await this.fetchWithTimeout(fullIframeUrl, {
      headers: {
        ...defaultHeaders,
        Referer: seriesUrl,
      },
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
      /https?:\/\/[^\s"']+\.m3u8[^\s"']*/,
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
