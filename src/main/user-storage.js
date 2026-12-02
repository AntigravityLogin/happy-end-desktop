// Менеджер пользовательских данных (Избранное, История, Прогресс, Настройки) в JSON-файл в userData
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

function getUserDataPath() {
  const userDataDir = app.getPath('userData');
  return path.join(userDataDir, 'happyend_user_data.json');
}

function loadUserData() {
  try {
    const filePath = getUserDataPath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.error('[UserStorage] Ошибка чтения файла пользовательских данных:', err);
  }
  return {
    favorites: [],
    history: [],
    playbackPositions: {},
    selectedProvider: 'doramaland'
  };
}

function saveUserData(data) {
  try {
    const filePath = getUserDataPath();
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[UserStorage] Ошибка сохранения файла пользовательских данных:', err);
    return false;
  }
}

module.exports = {
  loadUserData,
  saveUserData
};
