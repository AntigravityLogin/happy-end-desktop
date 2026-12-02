const { app, BrowserWindow } = require('electron');
const path = require('path');
const { registerIpcHandlers } = require('./src/main/ipc');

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

  // Настройка заголовков для безопасного обхода CORS при запросах к внешним CDN видеопотоков
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...details.responseHeaders };
    responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    responseHeaders['Access-Control-Allow-Headers'] = ['*'];
    callback({ responseHeaders });
  });

  mainWindow.loadFile('index.html');
}

app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
