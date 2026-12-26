const { app, BrowserWindow, session, protocol } = require('electron');
const path = require('path');
const { registerIpcHandlers } = require('./src/main/ipc');
const updater = require('./src/main/updater');
const { USER_AGENT: DEFAULT_CHROME_UA, SEC_CH_UA } = require('./src/shared/constants');
const { isAllowedImageTarget } = require('./src/shared/cfimg-target');
const { urlMatchesHosts } = require('./src/shared/hostname');

// CDN, которым main подставляет фиксированные Referer/Origin (HTTP 410 на Electron UA)
const CDN_HOSTS = ['interkh.com', 'datavex.ws', 'showvid.ws'];

// Регистрируем кастомный протокол для проксирования изображений через persist-сессии Cloudflare
protocol.registerSchemesAsPrivileged([
  { scheme: 'cfimg', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

// Скрываем флаг автоматизации от антибот-систем (Cloudflare Turnstile)
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');

// Глобальный User-Agent по умолчанию для всех окон и подзапросов Electron (включая iframe Cloudflare).
// Единый источник — src/shared/constants.js (версия Chrome вразнобой = сигнал детекту).
app.userAgentFallback = DEFAULT_CHROME_UA;

// Устанавливаем официальное имя приложения для системы и меню бара ДО готовности app
app.name = 'HappyEnd';
if (app.setPath && typeof app.setAsDefaultProtocolClient !== 'undefined') {
  // Для корректного отображения имени в macOS Dock и меню
}
if (process.platform === 'darwin' && typeof app.setName === 'function') {
  app.setName('HappyEnd');
}

function createWindow() {
  const iconPath = path.join(__dirname, 'assets/icon.png');
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
    backgroundColor: '#0b0d14',
    title: 'HappyEnd',
    icon: iconPath,
  });

  // Установка иконки для Dock на macOS
  if (process.platform === 'darwin' && app.dock) {
    try {
      app.dock.setIcon(iconPath);
    } catch (e) {
      console.error('Не удалось установить иконку Dock:', e);
    }
  }

  // Новые окна запрещены; навигация — только на локальный index.html.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const indexUrl = `file://${path.join(__dirname, 'index.html')}`;
    if (url !== indexUrl) event.preventDefault();
  });

  // Настройка заголовков для CDN видеопотоков и проброс cookies из persist-сессий провайдеров (картинки/постеры)
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders(
    {
      urls: [
        '*://*.interkh.com/*',
        '*://*.datavex.ws/*',
        '*://*.showvid.ws/*',
        '*://*.doramy.club/*',
        '*://doramy.club/*',
        '*://*.kinogo.ec/*',
        '*://kinogo.ec/*',
      ],
    },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      const url = details.url || '';

      if (urlMatchesHosts(url, CDN_HOSTS)) {
        // CDN interkh.com отклоняет Electron User-Agent (HTTP 410) — подставляем стандартный Chrome UA и Referer
        requestHeaders['User-Agent'] = DEFAULT_CHROME_UA;
        requestHeaders['Referer'] = 'https://api.datavex.ws/';
        requestHeaders['Origin'] = 'https://api.datavex.ws';
        callback({ requestHeaders });
        return;
      }

      const isDoramy = urlMatchesHosts(url, ['doramy.club']);
      const partition = isDoramy ? 'persist:doramyclub' : 'persist:kinogo';
      const siteOrigin = isDoramy ? 'https://doramy.club' : 'https://kinogo.ec';

      requestHeaders['User-Agent'] = DEFAULT_CHROME_UA;
      requestHeaders['Referer'] = `${siteOrigin}/`;
      delete requestHeaders['sec-ch-ua'];
      requestHeaders['Sec-CH-UA'] = SEC_CH_UA;

      session
        .fromPartition(partition)
        .cookies.get({ url })
        .then((cookies) => {
          if (cookies && cookies.length > 0) {
            requestHeaders['Cookie'] = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
          }
          callback({ requestHeaders });
        })
        .catch(() => {
          callback({ requestHeaders });
        });
    },
  );

  // CORS *: убран со всех ответов. Локальному index.html (file://) доступ
  // к cfimg:// и локальному mp4-прокси по-прежнему разрешает Electron для
  // привилегированных схем/same-origin file, внешний ACAO:* не нужен.

  mainWindow.loadFile('index.html');
}

app.whenReady().then(() => {
  protocol.handle('cfimg', async (request) => {
    try {
      const parsed = new URL(request.url);
      const targetUrl = parsed.searchParams.get('url');
      if (!targetUrl || !isAllowedImageTarget(targetUrl)) return new Response('', { status: 400 });

      const isDoramy = urlMatchesHosts(targetUrl, ['doramy.club']);
      const partition = isDoramy ? 'persist:doramyclub' : 'persist:kinogo';
      const siteOrigin = isDoramy ? 'https://doramy.club' : 'https://kinogo.ec';
      const ses = session.fromPartition(partition);

      // session.fetch сам по себе куки persist-сессии не прикладывает (Cloudflare отдаёт 403) —
      // собираем Cookie вручную, как в onBeforeSendHeaders главного окна и fetchViaSessionNet у провайдера
      const cookies = await ses.cookies.get({ url: targetUrl }).catch(() => []);
      const headers = {
        'User-Agent': DEFAULT_CHROME_UA,
        'Sec-CH-UA': SEC_CH_UA,
        Referer: `${siteOrigin}/`,
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7',
      };
      if (cookies && cookies.length > 0) {
        headers.Cookie = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
      }

      // Проверено живьём: для doramy.club session.fetch получает 403 (Cloudflare режет стек Chromium),
      // а global fetch в main-процессе с тем же Cookie отдаёт картинку 200. Поэтому сначала global fetch,
      // и только если он не сработал — fallback на session.fetch.
      let res = null;
      try {
        res = await fetch(targetUrl, { headers });
      } catch (_) {
        res = null;
      }
      const isUsable = (r) => r && r.ok && !(r.headers.get('content-type') || '').includes('text/html');
      if (!isUsable(res)) {
        try {
          const fallbackRes = await ses.fetch(targetUrl, { headers });
          if (isUsable(fallbackRes)) {
            res = fallbackRes;
          } else if (!res) {
            res = fallbackRes;
          }
        } catch (_) {
          // оставляем первый ответ для диагностики ниже
        }
      }
      if (!res) {
        console.warn(`[cfimg] ${targetUrl} -> нет ответа от обоих путей`);
        return new Response('', { status: 502 });
      }
      if (!res.ok) {
        console.warn(`[cfimg] ${targetUrl} -> HTTP ${res.status}`);
        return new Response('', { status: res.status });
      }
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        console.warn(`[cfimg] ${targetUrl} -> HTML вместо картинки (вероятно, челлендж Cloudflare)`);
        return new Response('', { status: 403 });
      }
      return res;
    } catch (err) {
      console.error(`[cfimg] Ошибка для ${request.url}:`, err && err.message);
      return new Response('', { status: 502 });
    }
  });

  registerIpcHandlers();
  createWindow();
  // Автообновление: проверка через 5 секунд после старта (только в упакованной сборке)
  updater.scheduleStartupCheck();
});

// На всех платформах, включая macOS: закрытие окна завершает приложение
// (в отличие от стандартного поведения macOS, где крестик лишь скрывает окно,
// и программа остаётся работать в Dock).
app.on('window-all-closed', () => {
  app.quit();
});
