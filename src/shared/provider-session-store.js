// Персистентность custom User-Agent провайдеров рядом с сессией Cloudflare.
// Отдельный файл (не happyend_user_data.json): IPC-сохранения рендерера пишут
// весь объект пользовательских данных из памяти и могли бы стереть поле UA.
// Запись редкая (импорт cf_clearance) — атомарно tmp+rename, без дебаунса.
const fs = require('fs');
const path = require('path');

const STORE_FILENAME = 'provider_user_agents.json';
const MAX_USER_AGENT_LENGTH = 1024;

function getStorePath(explicitDir) {
  if (explicitDir) return path.join(explicitDir, STORE_FILENAME);
  // Ленивый require: модуль можно тестировать в обычном Node без Electron.
  const electron = require('electron');
  const app = electron && electron.app;
  if (!app || typeof app.getPath !== 'function') {
    throw new Error('provider-session-store: не удалось определить userData без Electron (передайте каталог)');
  }
  return path.join(app.getPath('userData'), STORE_FILENAME);
}

function isValidUserAgent(ua) {
  return typeof ua === 'string' && ua.trim().length > 0 && ua.length <= MAX_USER_AGENT_LENGTH && !/[\r\n]/.test(ua);
}

/** Все сохранённые UA по id провайдера; битый/отсутствующий файл → {}. */
function loadProviderUserAgents(explicitDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(getStorePath(explicitDir), 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [id, ua] of Object.entries(raw)) {
      if (typeof id === 'string' && id && isValidUserAgent(ua)) out[id] = ua.trim();
    }
    return out;
  } catch (_) {
    return {};
  }
}

function getProviderUserAgent(id, explicitDir) {
  return loadProviderUserAgents(explicitDir)[id] || null;
}

/** Сохранить UA провайдера (слияние с существующими). true при успехе. */
function saveProviderUserAgent(id, userAgent, explicitDir) {
  if (typeof id !== 'string' || !id || !isValidUserAgent(userAgent)) return false;
  try {
    const storePath = getStorePath(explicitDir);
    const dir = path.dirname(storePath);
    fs.mkdirSync(dir, { recursive: true });
    const data = loadProviderUserAgents(explicitDir);
    data[id] = userAgent.trim();
    const tmpPath = `${storePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, storePath);
    return true;
  } catch (_) {
    return false;
  }
}

module.exports = {
  STORE_FILENAME,
  MAX_USER_AGENT_LENGTH,
  isValidUserAgent,
  loadProviderUserAgents,
  getProviderUserAgent,
  saveProviderUserAgent,
};
