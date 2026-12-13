// Автообновление приложения через electron-updater (GitHub Releases).
// Логика:
//  - упакованная сборка (macOS/Windows): проверка через 5 секунд после старта,
//    далее каждые 4 часа. Найденное обновление скачивается в фоне (autoDownload),
//    после скачивания рендерер предлагает «Перезапустить и установить»;
//    также обновление ставится при обычном выходе (autoInstallOnAppQuit);
//  - dev-режим (`npm start`): electron-updater в unpackaged-сборке не работает,
//    поэтому проверяем GitHub Releases API — только информируем о новой версии
//    (установить её автоматически из dev-режима нельзя);
//  - Linux: опубликованной сборки нет — статус 'unsupported'.
// electron-updater читает фид из app-update.yml, который electron-builder
// генерирует из build.publish в package.json при упаковке.
const { app, BrowserWindow } = require('electron');
const pkg = require('../../package.json');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (e) {
  // Вне Electron (юнит-тесты в обычном Node) electron-updater не загружается
  autoUpdater = null;
}

const SUPPORTED_PLATFORMS = ['darwin', 'win32'];
// Должны совпадать с build.publish в package.json (проверяется в test/updater.test.js)
const UPDATE_FEED = { owner: 'AntigravityLogin', repo: 'happy-end-desktop' };
const STARTUP_DELAY_MS = 5000;
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;
const DEV_CHECK_TIMEOUT_MS = 15000;

function getCurrentVersion() {
  try {
    return (app && app.getVersion && app.getVersion()) || pkg.version;
  } catch (e) {
    return pkg.version;
  }
}

function isPackaged() {
  try {
    return Boolean(app && app.isPackaged);
  } catch (e) {
    return false;
  }
}

function isSupported() {
  return Boolean(autoUpdater && isPackaged() && SUPPORTED_PLATFORMS.includes(process.platform));
}

function isDevMode() {
  return Boolean(app && !isPackaged());
}

// 'v1.12.0' -> [1, 12, 0]; пустая/битая версия -> [0]
function parseVersion(version) {
  const parts = String(version || '')
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((part) => parseInt(part, 10) || 0);
  return parts.length ? parts : [0];
}

// Сравнение версий: -1 если a < b, 0 если равны, 1 если a > b
function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

// Ответ /releases/latest -> '1.12.0' или null, если тег не похож на версию
function latestVersionFromRelease(payload) {
  const tag = payload && payload.tag_name ? String(payload.tag_name).trim() : '';
  const version = tag.replace(/^v/i, '');
  return /^\d+(\.\d+)*$/.test(version) ? version : null;
}

// Последнее отправленное состояние — чтобы рендерер мог запросить его при открытии настроек.
let lastStatus = { status: 'unsupported', supported: isSupported(), version: getCurrentVersion() };

function broadcast(status) {
  lastStatus = { currentVersion: getCurrentVersion(), ...status };
  for (const win of BrowserWindow ? BrowserWindow.getAllWindows() : []) {
    if (!win.isDestroyed()) {
      win.webContents.send('update-status', lastStatus);
    }
  }
}

let configured = false;
function configureUpdater() {
  if (configured || !isSupported()) return;
  configured = true;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = {
    info: (...args) => console.log('[updater]', ...args),
    warn: (...args) => console.warn('[updater]', ...args),
    error: (...args) => console.error('[updater]', ...args),
    debug: () => {},
  };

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
  autoUpdater.on('error', (err) =>
    broadcast({ status: 'error', supported: true, error: (err && err.message) || String(err) }),
  );
}

// Проверка в dev-режиме через GitHub Releases API (установить автоматически нельзя)
async function checkGitHubLatest() {
  broadcast({ status: 'checking', supported: false });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEV_CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(`https://api.github.com/repos/${UPDATE_FEED.owner}/${UPDATE_FEED.repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'HappyEnd-Updater' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`GitHub API: HTTP ${res.status}`);
    const latest = latestVersionFromRelease(await res.json());
    if (!latest) throw new Error('GitHub API: не удалось определить последнюю версию');
    const currentVersion = getCurrentVersion();
    console.log(`[updater] dev-режим: на GitHub ${latest}, текущая ${currentVersion}`);
    if (compareVersions(latest, currentVersion) > 0) {
      broadcast({ status: 'dev-available', supported: false, dev: true, version: latest, currentVersion });
      return { success: true, updateAvailable: true, dev: true, version: latest, currentVersion };
    }
    broadcast({ status: 'dev-latest', supported: false, dev: true, version: latest, currentVersion });
    return { success: true, updateAvailable: false, dev: true, version: latest, currentVersion };
  } finally {
    clearTimeout(timer);
  }
}

async function runCheck() {
  if (isSupported()) {
    configureUpdater();
    try {
      broadcast({ status: 'checking', supported: true });
      const result = await autoUpdater.checkForUpdates();
      return {
        success: true,
        updateAvailable: Boolean(result && result.isUpdateAvailable),
        version: result && result.updateInfo && result.updateInfo.version,
        currentVersion: getCurrentVersion(),
      };
    } catch (err) {
      // В т.ч. отсутствие app-update.yml / сети — показываем ошибку, приложение не падаем.
      broadcast({ status: 'error', supported: true, error: (err && err.message) || String(err) });
      return { success: false, error: (err && err.message) || String(err) };
    }
  }

  if (isDevMode()) {
    try {
      return await checkGitHubLatest();
    } catch (err) {
      broadcast({ status: 'error', supported: false, error: (err && err.message) || String(err) });
      return { success: false, error: (err && err.message) || String(err) };
    }
  }

  const reason = !autoUpdater ? 'no-updater' : !isPackaged() ? 'not-packaged' : 'platform';
  lastStatus = {
    status: 'unsupported',
    supported: false,
    reason,
    version: getCurrentVersion(),
    currentVersion: getCurrentVersion(),
  };
  return { success: false, ...lastStatus };
}

let checkInProgress = null;
function checkForUpdates() {
  // Параллельные вызовы (старт + период + ручная кнопка) не должны плодить проверки
  if (checkInProgress) return checkInProgress;
  checkInProgress = runCheck().finally(() => {
    checkInProgress = null;
  });
  return checkInProgress;
}

function quitAndInstall() {
  if (!isSupported()) return { success: false, error: 'Обновления не поддерживаются в текущем режиме' };
  try {
    // isSilent=false, isForceRunAfter=true — перезапуск после установки
    autoUpdater.quitAndInstall(false, true);
    return { success: true };
  } catch (err) {
    return { success: false, error: (err && err.message) || String(err) };
  }
}

function getLastStatus() {
  return { success: true, ...lastStatus, supported: isSupported(), currentVersion: getCurrentVersion() };
}

// Проверка через несколько секунд после старта (не конкурируем с первой загрузкой каталога),
// затем периодически каждые 4 часа, пока приложение запущено.
let scheduled = false;
function scheduleStartupCheck() {
  configureUpdater();
  if (scheduled) return;
  scheduled = true;
  if (!isSupported() && !isDevMode()) return;
  const timer = setTimeout(() => {
    checkForUpdates();
  }, STARTUP_DELAY_MS);
  if (typeof timer.unref === 'function') timer.unref();
  const interval = setInterval(() => {
    checkForUpdates();
  }, CHECK_INTERVAL_MS);
  if (typeof interval.unref === 'function') interval.unref();
}

module.exports = {
  scheduleStartupCheck,
  checkForUpdates,
  quitAndInstall,
  getLastStatus,
  isSupported,
  compareVersions,
  latestVersionFromRelease,
  getCurrentVersion,
  UPDATE_FEED,
};
