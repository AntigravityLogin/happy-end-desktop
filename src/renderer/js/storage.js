// Управление локальным состоянием: Избранное, История просмотров и Прогресс (с синхронизацией в файл через IPC)

const Storage = {
  data: {
    favorites: [],
    history: [],
    playbackPositions: {},
  },
  isInitialized: false,

  async init() {
    if (this.isInitialized) return;
    try {
      const res = await window.api.getUserData();
      if (res && res.success && res.data) {
        this.data = {
          favorites: res.data.favorites || [],
          history: res.data.history || [],
          playbackPositions: res.data.playbackPositions || {},
        };
        // Если файл пуст, но в localStorage есть данные — мигрируем их
        if (this.data.favorites.length === 0 && this.data.history.length === 0) {
          this.migrateFromLocalStorage();
        }
      } else {
        this.migrateFromLocalStorage();
      }
    } catch (e) {
      console.error('Ошибка инициализации хранилища из файла, используем localStorage:', e);
      this.migrateFromLocalStorage();
    }
    this.isInitialized = true;
    // Не теряем отложенную запись при сворачивании/закрытии окна
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.flushPersist();
    });
    window.addEventListener('pagehide', () => this.flushPersist());
  },

  migrateFromLocalStorage() {
    try {
      const favs = JSON.parse(localStorage.getItem('dorama_favorites') || '[]');
      const history = JSON.parse(localStorage.getItem('dorama_history') || '[]');
      const positions = JSON.parse(localStorage.getItem('dorama_playback_positions') || '{}');

      this.data = {
        favorites: favs,
        history: history,
        playbackPositions: positions,
      };
      this.persist();
    } catch (err) {
      console.error('Ошибка миграции из localStorage:', err);
    }
  },

  _persistTimer: null,

  persist() {
    // Дебаунс: savePlaybackTime зовёт persist каждые 3 секунды во время просмотра —
    // не отправляем IPC на каждый тик, а сливаем серию вызовов в одну запись.
    // В main-процессе свой дебаунс + атомарная запись (user-storage.js).
    if (this._persistTimer) clearTimeout(this._persistTimer);
    this._persistTimer = setTimeout(() => this.flushPersist(), 500);
  },

  flushPersist() {
    if (this._persistTimer) {
      clearTimeout(this._persistTimer);
      this._persistTimer = null;
    }
    window.api.saveUserData(this.data).catch((err) => {
      console.error('Ошибка сохранения данных на диск:', err);
    });
  },

  // --- ИЗБРАННОЕ ---
  getFavorites() {
    return this.data.favorites || [];
  },

  isFavorite(doramaUrl) {
    return this.getFavorites().some((item) => item.link === doramaUrl);
  },

  toggleFavorite(dorama) {
    let list = this.getFavorites();
    const index = list.findIndex((i) => i.link === dorama.link);
    if (index > -1) {
      list.splice(index, 1);
    } else {
      list.unshift({
        link: dorama.link,
        title: dorama.title,
        poster: dorama.poster,
        providerId: dorama.providerId || null,
        addedAt: Date.now(),
      });
    }
    this.data.favorites = list;
    this.persist();
    return index === -1;
  },

  clearFavorites() {
    this.data.favorites = [];
    this.persist();
  },

  // --- ИСТОРИЯ ПРОСМОТРОВ ---
  getHistory() {
    return this.data.history || [];
  },

  saveHistory(record) {
    let history = this.getHistory();
    history = history.filter((h) => h.doramaUrl !== record.doramaUrl);
    history.unshift({
      ...record,
      updatedAt: Date.now(),
    });
    if (history.length > 50) history = history.slice(0, 50);
    this.data.history = history;
    this.persist();
  },

  clearHistory() {
    this.data.history = [];
    this.persist();
  },

  removeFromHistory(doramaUrl) {
    try {
      let history = this.getHistory();
      history = history.filter((h) => h.doramaUrl !== doramaUrl);
      this.data.history = history;
      this.persist();
    } catch (e) {
      console.error('Ошибка удаления из истории:', e);
    }
  },

  // --- ПОЗИЦИИ ВОСПРОИЗВЕДЕНИЯ (RESUME PLAYBACK) ---
  savePlaybackTime(episodeLink, currentTime, duration) {
    try {
      if (!this.data.playbackPositions) {
        this.data.playbackPositions = {};
      }
      this.data.playbackPositions[episodeLink] = {
        currentTime: Math.floor(currentTime),
        duration: Math.floor(duration),
        savedAt: Date.now(),
      };
      this.persist();
    } catch (e) {
      console.error('Ошибка сохранения прогресса:', e);
    }
  },

  getPlaybackTime(episodeLink) {
    try {
      if (!this.data.playbackPositions) return null;
      return this.data.playbackPositions[episodeLink] || null;
    } catch {
      return null;
    }
  },
};

window.Storage = Storage;
