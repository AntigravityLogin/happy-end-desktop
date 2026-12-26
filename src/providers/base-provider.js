// Базовый класс провайдера: общий fetch с таймаутом/ретраями, headless BrowserWindow,
// stealth-инжекты и единый User-Agent. Провайдеры больше не копируют эту логику по отдельности:
// правка в одном месте применяется сразу ко всем (doramyclub, kinogo и будущим).
const { USER_AGENT, CHROME_MAJOR, secChUaFor } = require('../shared/constants');
const { urlMatchesHosts } = require('../shared/hostname');

const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_RETRIES = 3;
const DEFAULT_BACKOFF_MS = 1500;
const MAX_CONCURRENT_ELECTRON_WINDOWS = 3;

// Семафор headless-окон: параллельные страницы каталога не должны плодить
// по BrowserWindow на запрос. Очередь FIFO, слот освобождается в finally.
const electronWindowSemaphore = {
  active: 0,
  queue: [],
  acquire() {
    if (this.active < MAX_CONCURRENT_ELECTRON_WINDOWS) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.queue.push(resolve));
  },
  release() {
    const next = this.queue.shift();
    if (next) {
      next(); // слот переходит следующему, active не меняем
    } else {
      this.active = Math.max(0, this.active - 1);
    }
  },
  get activeCount() {
    return this.active;
  },
  get pendingCount() {
    return this.queue.length;
  },
};

async function runWithElectronWindowSlot(fn) {
  await electronWindowSemaphore.acquire();
  try {
    return await fn();
  } finally {
    electronWindowSemaphore.release();
  }
}

function isRetryableError(error) {
  if (!error) return false;
  const errCode = error.code || error.cause?.code;
  return (
    error.name === 'AbortError' ||
    errCode === 'ECONNRESET' ||
    errCode === 'ETIMEDOUT' ||
    errCode === 'ENOTFOUND' ||
    errCode === 'ECONNREFUSED' ||
    errCode === 'EAI_AGAIN' ||
    /fetch failed/i.test(error.message || '')
  );
}

// Electron нужен только в рантайме приложения; ленивый require позволяет
// импортировать провайдеры (и тестировать парсинг) в обычном Node.
function loadElectron() {
  try {
    const electron = require('electron');
    if (electron && typeof electron === 'object' && electron.BrowserWindow) return electron;
  } catch (_) {
    // не в Electron — окна недоступны
  }
  return null;
}

class BaseProvider {
  /**
   * @param {object} opts
   * @param {string} opts.id стабильный id провайдера (хранится в элементах и UI)
   * @param {string} opts.name
   * @param {string} opts.baseUrl
   * @param {string[]} [opts.hostnames] хосты для маршрутизации по URL (без url.includes)
   * @param {string} [opts.partition] persist-сессия Electron для headless-окон
   */
  constructor({ id, name, baseUrl, hostnames = [], partition = null } = {}) {
    this.id = id;
    this.name = name;
    this.baseUrl = (baseUrl || '').replace(/\/+$/, '');
    this.hostnames = hostnames;
    this.partition = partition;
    this.customUserAgent = null;
  }

  getUserAgent() {
    return this.customUserAgent || USER_AGENT;
  }

  /** Подходит ли URL этому провайдеру (по hostname из baseUrl/hostnames, не по подстроке). */
  matchesUrl(url) {
    const hosts = new Set(this.hostnames.map((h) => h.toLowerCase()));
    if (this.baseUrl) {
      try {
        hosts.add(new URL(this.baseUrl).hostname.toLowerCase());
      } catch (_) {}
    }
    return urlMatchesHosts(url, [...hosts]);
  }

  normalizeUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return '';
    const u = rawUrl.trim();
    if (u.startsWith('//')) return 'https:' + u;
    if (u.startsWith('http://') || u.startsWith('https://')) return u;
    return `${this.baseUrl}${u.startsWith('/') ? '' : '/'}${u}`;
  }

  /**
   * Признак Cloudflare-челленджа. title=null означает «title неизвестен» (проверка только по HTML);
   * пустой title от страницы ('' из document.title) считается челленджем.
   */
  isChallengeHtml(title, html) {
    const lowerHtml = (html || '').toLowerCase();
    if (typeof title === 'string') {
      const lowerTitle = title.toLowerCase();
      if (
        !lowerTitle.trim() ||
        lowerTitle.includes('just a moment') ||
        lowerTitle.includes('один момент') ||
        lowerTitle.includes('проверка безопасности') ||
        lowerTitle.includes('attention required')
      ) {
        return true;
      }
    }
    return (
      lowerHtml.includes('challenges.cloudflare.com') ||
      lowerHtml.includes('cf-turnstile') ||
      lowerHtml.includes('__cf_chl_opt')
    );
  }

  /**
   * fetch с таймаутом и ретраями только на сетевых ошибках/таймаутах.
   * Возвращает Response как есть (включая 4xx/5xx) — обработку статуса делает вызывающий.
   */
  async fetchWithRetry(url, options = {}, cfg = {}) {
    const timeoutMs = cfg.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const retries = cfg.retries ?? DEFAULT_RETRIES;
    const backoffMs = cfg.backoffMs ?? DEFAULT_BACKOFF_MS;
    const fetchImpl = cfg.fetchImpl || globalThis.fetch;

    let lastError = null;
    for (let attempt = 1; attempt <= Math.max(1, retries); attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchImpl(url, { ...options, signal: controller.signal });
        clearTimeout(timer);
        return res;
      } catch (error) {
        clearTimeout(timer);
        lastError = error;
        if (attempt >= retries || !isRetryableError(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, backoffMs * attempt));
      }
    }
    throw lastError;
  }

  /** fetchWithTimeout — обратная совместимость со старым именем/сигнатурой провайдеров. */
  async fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT_MS, retries = 1, cfg = {}) {
    const headers = {
      'User-Agent': this.getUserAgent(),
      Referer: this.baseUrl,
      ...(options.headers || {}),
    };
    try {
      return await this.fetchWithRetry(url, { ...options, headers }, { timeoutMs, retries, ...cfg });
    } catch (err) {
      const errCode = err.code || err.cause?.code;
      if (
        err.name === 'AbortError' ||
        err.type === 'system' ||
        errCode === 'ETIMEDOUT' ||
        errCode === 'ECONNRESET' ||
        errCode === 'ENOTFOUND'
      ) {
        throw new Error('Превышено время ожидания ответа. Проверьте интернет-соединение или доступность сайта.');
      }
      throw err;
    }
  }

  createWindow(webPreferences = {}, windowOptions = {}) {
    const electron = loadElectron();
    if (!electron) throw new Error('BrowserWindow доступен только в Electron');
    return new electron.BrowserWindow({
      show: false,
      ...windowOptions,
      webPreferences: { nodeIntegration: false, contextIsolation: true, ...webPreferences },
    });
  }

  getSession(partition) {
    const electron = loadElectron();
    if (!electron) throw new Error('session доступен только в Electron');
    return electron.session.fromPartition(partition || this.partition);
  }

  /** Stealth: UA сессии/окна, синхронизация Sec-CH-UA и подмена navigator.webdriver/userAgentData. */
  applyStealth(win) {
    const ua = this.getUserAgent();
    const ses = win.webContents.session;
    ses.setUserAgent(ua);
    win.webContents.setUserAgent(ua);

    if (!ses._stealthHeadersHooked) {
      ses._stealthHeadersHooked = true;
      ses.webRequest.onBeforeSendHeaders((details, callback) => {
        const headers = { ...details.requestHeaders };
        headers['User-Agent'] = this.getUserAgent();
        if (headers['sec-ch-ua'] !== undefined || headers['Sec-CH-UA'] !== undefined) {
          delete headers['sec-ch-ua'];
          headers['Sec-CH-UA'] = secChUaFor(this.getUserAgent());
        }
        callback({ requestHeaders: headers });
      });
    }

    win.webContents.on('dom-ready', () => {
      const major = (ua.match(/Chrome\/(\d+)/) || [])[1] || String(CHROME_MAJOR);
      win.webContents
        .executeJavaScript(
          `
        try {
          Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
          if (!window.chrome) window.chrome = { runtime: {} };
          if (navigator.userAgentData) {
            Object.defineProperty(navigator, 'userAgentData', {
              get: () => ({
                brands: [
                  { brand: 'Chromium', version: '${major}' },
                  { brand: 'Google Chrome', version: '${major}' },
                  { brand: 'Not_A Brand', version: '24' }
                ],
                mobile: false,
                platform: 'macOS'
              })
            });
          }
        } catch (e) {}
      `,
        )
        .catch(() => {});
    });
  }

  /**
   * Загрузка страницы в скрытом окне и возврат её HTML после прохождения Cloudflare.
   * @param {string} url
   * @param {object} [opts]
   * @param {number} [opts.timeoutMs]
   * @param {number} [opts.settleMs] пауза после did-finish-load перед снятием HTML
   * @param {string} [opts.htmlExpr] JS-выражение для получения HTML
   * @param {string} [opts.partition]
   * @param {string|null} [opts.postBody] тело POST (application/x-www-form-urlencoded)
   * @param {object} [opts.loadOptions] доп. опции loadURL
   */
  fetchHtmlViaElectron(url, opts = {}) {
    // Семафор: одновременных headless-окон не больше MAX_CONCURRENT_ELECTRON_WINDOWS
    return runWithElectronWindowSlot(() => this.fetchHtmlViaElectronUnlocked(url, opts));
  }

  fetchHtmlViaElectronUnlocked(url, opts = {}) {
    const timeoutMs = opts.timeoutMs ?? 20000;
    const settleMs = opts.settleMs ?? 1000;
    const htmlExpr = opts.htmlExpr || 'document.documentElement.outerHTML';
    const partition = opts.partition || this.partition;

    return new Promise((resolve, reject) => {
      let win = this.createWindow(partition ? { partition } : {});
      this.applyStealth(win);

      let finished = false;
      const finish = (fn, value) => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        if (win) {
          try {
            win.close();
          } catch (_) {}
          win = null;
        }
        fn(value);
      };

      const timeout = setTimeout(() => {
        finish(reject, new Error(`Превышено время ожидания загрузки ${url} (Cloudflare)`));
      }, timeoutMs);

      win.webContents.on('did-finish-load', async () => {
        try {
          const title = await win.webContents.executeJavaScript('document.title').catch(() => '');
          if (
            typeof title === 'string' &&
            (!title.trim() ||
              title.toLowerCase().includes('just a moment') ||
              title.toLowerCase().includes('один момент'))
          ) {
            return;
          }
          await new Promise((r) => setTimeout(r, settleMs));
          if (finished || !win) return;
          const html = await win.webContents.executeJavaScript(htmlExpr);
          if (this.isChallengeHtml(title, html)) return;
          finish(resolve, html);
        } catch (err) {
          finish(reject, err);
        }
      });

      win.webContents.on('did-fail-load', (event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
        if (!isMainFrame) return;
        if (errorCode === -3) return; // ERR_ABORTED — частый редирект Cloudflare
        finish(reject, new Error(`Ошибка загрузки ${url}: ${errorDescription} (${errorCode})`));
      });

      const loadOptions = { ...(opts.loadOptions || {}) };
      if (!loadOptions.userAgent) loadOptions.userAgent = this.getUserAgent();
      if (opts.postBody) {
        loadOptions.postData = [{ type: 'rawData', bytes: Buffer.from(opts.postBody, 'utf-8') }];
        loadOptions.extraHeaders = `Content-Type: application/x-www-form-urlencoded\nReferer: ${this.baseUrl}/`;
      }

      win.loadURL(url, loadOptions).catch((err) => finish(reject, err));
    });
  }
}

module.exports = BaseProvider;
module.exports.isRetryableError = isRetryableError;
module.exports.electronWindowSemaphore = electronWindowSemaphore;
module.exports.runWithElectronWindowSlot = runWithElectronWindowSlot;
module.exports.MAX_CONCURRENT_ELECTRON_WINDOWS = MAX_CONCURRENT_ELECTRON_WINDOWS;
