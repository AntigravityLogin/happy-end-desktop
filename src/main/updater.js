// Автообновление приложения через electron-updater (GitHub Releases).
// Логика:
//  - работает только в упакованной сборке (app.isPackaged) на macOS/Windows;
//    в dev-режиме (`npm start`) и на Linux автообновление отключено (status: 'unsupported');
//  - при старте проверяет обновления, скачивает найденное в фоне (autoDownload),
//    после скачивания сообщает рендереру — пользователь нажимает «Перезапустить и установить»;
//  - старая схема «скачать новый .dmg/.exe вручную со страницы Releases» остаётся запасной.
const { app, BrowserWindow } = require('electron');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (e) {
  autoUpdater = null;
}

const SUPPORTED_PLATFORMS = ['darwin', 'win32'];

// Последнее отправленное состояние — чтобы рендерер мог запросить его при открытии настроек.
let lastStatus = { status: 'unsupported', supported: isSupported(), version: app.getVersion() };

function isSupported() {
  return Boolean(autoUpdater && app.isPackaged && SUPPORTED_PLATFORMS.includes(process.platform));
}

function broadcast(status) {
  lastStatus = status;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('update-status', status);
    }
  }
}

function configureUpdater() {
  if (!isSupported()) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('checking-for-update', () => broadcast({ status: 'checking', supported: true }));
  autoUpdater.on('update-available', (info) =>
    broadcast({ status: 'available', supported: true, version: info.version }),
  );
  autoUpdater.on('update-not-available', (info) =>
    broadcast({ status: 'not-available', supported: true, version: info.version }),
  );
  autoUpdater.on('download-progress', (progress) =>
    broadcast({
      status: 'downloading',
      supported: true,
      version: lastStatus.version,
      percent: Math.round(progress.percent),
      transferred: progress.transferred,
      total: progress.total,
    }),
  );
  autoUpdater.on('update-downloaded', (info) =>
    broadcast({ status: 'downloaded', supported: true, version: info.version }),
  );
  autoUpdater.on('error', (err) => broadcast({ status: 'error', supported: true, error: err?.message || String(err) }));
}

async function checkForUpdates(manual = false) {
  if (!isSupported()) {
    lastStatus = { status: 'unsupported', supported: false, version: app.getVersion() };
    return { success: false, ...lastStatus };
  }
  try {
    broadcast({ status: 'checking', supported: true });
    const result = await autoUpdater.checkForUpdates();
    return { success: true, updateAvailable: Boolean(result?.isUpdateAvailable), version: result?.updateInfo?.version };
  } catch (err) {
    // В т.ч. отсутствие app-update.yml / сети — показываем ошибку, приложение не падаем.
    broadcast({ status: 'error', supported: true, error: err?.message || String(err) });
    return { success: false, error: err?.message || String(err) };
  }
}

function quitAndInstall() {
  if (!isSupported()) return { success: false, error: 'Обновления не поддерживаются в текущем режиме' };
  // isSilent=false, isForceRunAfter=true — перезапуск после установки
  autoUpdater.quitAndInstall(false, true);
  return { success: true };
}

function getLastStatus() {
  return { success: true, ...lastStatus };
}

// Проверка через несколько секунд после старта, чтобы не конкурировать с первой загрузкой каталога.
function scheduleStartupCheck() {
  configureUpdater();
  if (!isSupported()) return;
  const timer = setTimeout(() => {
    checkForUpdates(false);
  }, 5000);
  if (typeof timer.unref === 'function') timer.unref();
}

module.exports = { scheduleStartupCheck, checkForUpdates, quitAndInstall, getLastStatus, isSupported };
