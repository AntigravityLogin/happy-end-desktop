// Менеджер пользовательских данных (избранное, история, прогресс, провайдер) в JSON-файле userData.
// Надёжность: атомарная запись (tmp + rename), резервная копия .bak, валидация схемы при чтении,
// дебаунс записи — savePlaybackTime дёргает persist на каждый тик прогресса, а не пишет файл каждый раз.
const fs = require('fs');
const path = require('path');

const DEFAULT_DEBOUNCE_MS = 500;

function defaultUserData() {
  return {
    favorites: [],
    history: [],
    playbackPositions: {},
    selectedProvider: 'seasonvar',
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Приводит произвольные данные (в т.ч. битый/устаревший файл) к валидной схеме. */
function sanitizeUserData(raw) {
  const data = defaultUserData();
  if (!isPlainObject(raw)) return data;

  if (Array.isArray(raw.favorites)) {
    data.favorites = raw.favorites.filter((item) => isPlainObject(item) && typeof item.link === 'string' && item.link);
  }
  if (Array.isArray(raw.history)) {
    data.history = raw.history.filter(
      (item) => isPlainObject(item) && typeof item.doramaUrl === 'string' && item.doramaUrl,
    );
  }
  if (isPlainObject(raw.playbackPositions)) {
    for (const [key, value] of Object.entries(raw.playbackPositions)) {
      if (isPlainObject(value)) {
        data.playbackPositions[key] = {
          currentTime: Number(value.currentTime) || 0,
          duration: Number(value.duration) || 0,
          savedAt: Number(value.savedAt) || 0,
        };
      }
    }
  }
  if (typeof raw.selectedProvider === 'string' && raw.selectedProvider) {
    data.selectedProvider = raw.selectedProvider;
  }
  return data;
}

function getUserDataPath(explicitPath) {
  if (explicitPath) return explicitPath;
  // Ленивый require: модуль можно тестировать в обычном Node без Electron.
  const electron = require('electron');
  const app = electron && electron.app;
  if (!app || typeof app.getPath !== 'function') {
    throw new Error('user-storage: не удалось определить userData без Electron (передайте путь)');
  }
  return path.join(app.getPath('userData'), 'happyend_user_data.json');
}

function readJsonFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return sanitizeUserData(JSON.parse(raw));
}

function loadUserData(filePath) {
  const mainPath = getUserDataPath(filePath);
  try {
    if (fs.existsSync(mainPath)) return readJsonFile(mainPath);
  } catch (err) {
    console.error('[UserStorage] Основной файл повреждён, пробуем резервную копию:', err.message);
  }
  try {
    const backupPath = `${mainPath}.bak`;
    if (fs.existsSync(backupPath)) return readJsonFile(backupPath);
  } catch (err) {
    console.error('[UserStorage] Резервная копия повреждена, используем значения по умолчанию:', err.message);
  }
  return defaultUserData();
}

/** Атомарная запись: tmp в той же директории + fsync + rename; предыдущий файл сохраняется в .bak. */
function saveUserData(data, filePath) {
  try {
    const mainPath = getUserDataPath(filePath);
    const dir = path.dirname(mainPath);
    fs.mkdirSync(dir, { recursive: true });

    const tmpPath = `${mainPath}.tmp-${process.pid}-${Date.now()}`;
    const payload = JSON.stringify(sanitizeUserData(data), null, 2);
    const fd = fs.openSync(tmpPath, 'w');
    try {
      fs.writeFileSync(fd, payload, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }

    // Текущий валидный файл становится резервной копией перед заменой
    if (fs.existsSync(mainPath)) {
      try {
        fs.copyFileSync(mainPath, `${mainPath}.bak`);
      } catch (_) {}
    }
    fs.renameSync(tmpPath, mainPath);
    return true;
  } catch (err) {
    console.error('[UserStorage] Ошибка сохранения файла пользовательских данных:', err);
    return false;
  }
}

// --- Дебаунс: серия частых сохранений (прогресс воспроизведения) сливается в одну запись на диск ---
let pendingSave = null; // { data, filePath, timer }

function scheduleSaveUserData(data, filePath, delayMs = DEFAULT_DEBOUNCE_MS) {
  if (pendingSave?.timer) clearTimeout(pendingSave.timer);
  pendingSave = { data, filePath, timer: null };
  pendingSave.timer = setTimeout(() => {
    const pending = pendingSave;
    pendingSave = null;
    if (pending) saveUserData(pending.data, pending.filePath);
  }, delayMs);
  if (typeof pendingSave.timer.unref === 'function') pendingSave.timer.unref();
  return true;
}

/** Немедленно записать накопленное изменение (вызывать при завершении работы). */
function flushPendingUserData() {
  if (!pendingSave) return false;
  const { data, filePath, timer } = pendingSave;
  clearTimeout(timer);
  pendingSave = null;
  return saveUserData(data, filePath);
}

function hasPendingUserData() {
  return pendingSave !== null;
}

module.exports = {
  loadUserData,
  saveUserData,
  scheduleSaveUserData,
  flushPendingUserData,
  hasPendingUserData,
  sanitizeUserData,
  defaultUserData,
  getUserDataPath,
  DEFAULT_DEBOUNCE_MS,
};
