const { app, BrowserWindow, session, protocol } = require('electron');
const path = require('path');
const { registerIpcHandlers } = require('./src/main/ipc');

// Регистрируем кастомный протокол для проксирования изображений через persist-сессии Cloudflare
protocol.registerSchemesAsPrivileged([
  { scheme: 'cfimg', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);

// Скрываем флаг автоматизации от антибот-систем (Cloudflare Turnstile)
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');

// Глобальный User-Agent по умолчанию для всех окон и подзапросов Electron (включая iframe Cloudflare)
const DEFAULT_CHROME_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';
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
      webSecurity: true
    },
    backgroundColor: '#0b0d14',
    title: 'HappyEnd',
    icon: iconPath
  });

  // Установка иконки для Dock на macOS
  if (process.platform === 'darwin' && app.dock) {
    try {
      app.dock.setIcon(iconPath);
    } catch (e) {
      console.error('Не удалось установить иконку Dock:', e);
    }
  }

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
        '*://kinogo.ec/*'
      ]
    },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      const url = details.url || '';

      if (url.includes('interkh.com') || url.includes('datavex.ws') || url.includes('showvid.ws')) {
        // CDN interkh.com отклоняет Electron User-Agent (HTTP 410) — подставляем стандартный Chrome UA и Referer
        requestHeaders['User-Agent'] = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
        requestHeaders['Referer'] = 'https://api.datavex.ws/';
        requestHeaders['Origin'] = 'https://api.datavex.ws';
        callback({ requestHeaders });
        return;
      }

      const isDoramy = url.includes('doramy.club');
      const partition = isDoramy ? 'persist:doramyclub' : 'persist:kinogo';
      const siteOrigin = isDoramy ? 'https://doramy.club' : 'https://kinogo.ec';

      requestHeaders['User-Agent'] = DEFAULT_CHROME_UA;
      requestHeaders['Referer'] = `${siteOrigin}/`;
      delete requestHeaders['sec-ch-ua'];
      requestHeaders['Sec-CH-UA'] = '"Chromium";v="158", "Google Chrome";v="158", "Not_A Brand";v="24"';

      session.fromPartition(partition).cookies.get({ url })
        .then((cookies) => {
          if (cookies && cookies.length > 0) {
            requestHeaders['Cookie'] = cookies.map(c => `${c.name}=${c.value}`).join('; ');
          }
          callback({ requestHeaders });
        })
        .catch(() => {
          callback({ requestHeaders });
        });
    }
  );

  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...details.responseHeaders };
    responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    responseHeaders['Access-Control-Allow-Headers'] = ['*'];
    callback({ responseHeaders });
  });

  mainWindow.loadFile('index.html');
}

app.whenReady().then(() => {
  protocol.handle('cfimg', async (request) => {
    try {
      const parsed = new URL(request.url);
      const targetUrl = parsed.searchParams.get('url');
      if (!targetUrl) return new Response('', { status: 400 });

      const isDoramy = targetUrl.includes('doramy.club');
      const partition = isDoramy ? 'persist:doramyclub' : 'persist:kinogo';
      const siteOrigin = isDoramy ? 'https://doramy.club' : 'https://kinogo.ec';
      const ses = session.fromPartition(partition);

      const res = await ses.fetch(targetUrl, {
        headers: {
          'User-Agent': DEFAULT_CHROME_UA,
          'Referer': `${siteOrigin}/`,
          'Accept': 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
        }
      });
      if (!res.ok) {
        return new Response('', { status: res.status });
      }
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        return new Response('', { status: 403 });
      }
      return res;
    } catch (err) {
      return new Response('', { status: 502 });
    }
  });

  registerIpcHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
