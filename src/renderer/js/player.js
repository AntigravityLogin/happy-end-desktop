// Модуль воспроизведения видео, интеграция с Hls.js, многопоточная предзагрузка сегментов, управление качеством и хоткеи

/**
 * Многопоточный предзагрузчик HLS-сегментов (fLoader для Hls.js).
 * Загружает до `concurrency` сегментов вперёд параллельно, кэширует их в памяти
 * и мгновенно отдаёт Hls.js при запросе, существенно ускоряя буферизацию.
 */
class ParallelHlsFragmentLoader {
  constructor(config) {
    this.DefaultLoader = window.Hls.DefaultConfig.loader;
    this.innerLoader = new this.DefaultLoader(config);
    this.stats = this.innerLoader.stats;
    this.context = null;
  }

  static getCache(hlsInstance) {
    if (!hlsInstance._parallelFragCache) {
      hlsInstance._parallelFragCache = {
        cache: new Map(), // url -> { data: ArrayBuffer, stats }
        inFlight: new Map(), // url -> Promise<{ data: ArrayBuffer, stats }>
        controllers: new Set(), // активные AbortController для отмены при сбросе
        retries: new Map(), // url -> количество повторных попыток при сбое
        delivered: new Set(), // URL, уже отданные в Hls.js
        queue: [], // очередь URL на предзагрузку
        activeCount: 0,
        maxConcurrency: 6, // количество потоков (6 в обычном режиме, 20 в режиме полной предзагрузки)
        maxCacheEntries: 20, // максимум сегментов в памяти (в режиме 20 потоков увеличивается до всей серии)
        fullSeriesMode: false, // режим скачивания всей серии в фоне (до 100%, даже на паузе)
        playlistInitialized: false,
        totalSegments: 0,
        completedSegments: 0,
        onProgress: null,
        playlistUrls: [], // упорядоченный список URL сегментов текущего плейлиста
        playlistDurations: [], // длительности фрагментов, выровненные с playlistUrls
        totalDurationSeconds: 0,
        frontierSeconds: 0, // непрерывно скачано с начала плейлиста (сек)
        foregroundUrls: new Set(), // сегменты, прямо запрошенные Hls.js (приоритет над фоном)
        foregroundActive: 0, // сколько foreground-загрузок сейчас в полёте
        reserveWorkers: 1, // слотов держим про запас под foreground (не отдаём фону)
        aborted: false,
      };
    }
    return hlsInstance._parallelFragCache;
  }

  static resetCache(hlsInstance) {
    if (!hlsInstance || !hlsInstance._parallelFragCache) return;
    const state = hlsInstance._parallelFragCache;
    state.aborted = true;
    for (const ctrl of state.controllers) {
      try {
        ctrl.abort();
      } catch (e) {}
    }
    state.controllers.clear();
    state.cache.clear();
    state.inFlight.clear();
    state.retries.clear();
    state.delivered.clear();
    state.queue = [];
    state.playlistUrls = [];
    state.playlistDurations = [];
    state.totalDurationSeconds = 0;
    state.frontierSeconds = 0;
    state.foregroundUrls.clear();
    state.foregroundActive = 0;
    state.activeCount = 0;
    state.playlistInitialized = false;
    state.totalSegments = 0;
    state.completedSegments = 0;
    state.onProgress = null;
  }

  static configureFullSeriesMode(hlsInstance, concurrency, onProgress) {
    const state = ParallelHlsFragmentLoader.getCache(hlsInstance);
    const enabled = concurrency > 0;
    state.fullSeriesMode = enabled;
    state.maxConcurrency = enabled ? concurrency : 6;
    state.maxCacheEntries = enabled ? 5000 : 20;
    // Один воркер не отдаём фоновой докачке: сегмент, который Hls.js запросил прямо
    // сейчас (playhead/in-flight провал), стартует немедленно, а не ждёт освобождения
    // всех N фоновых загрузок и не делит канал с ними поровну.
    state.reserveWorkers = state.maxConcurrency > 1 ? 1 : 0;
    state.onProgress = onProgress || null;
  }

  static recountCompleted(state) {
    // Прогресс считаем по факту наличия сегментов текущего плейлиста в кэше,
    // а не по числу попыток загрузки: иначе бейдж показывает 100% при пустом кэше.
    // Заодно считаем frontier — сколько секунд скачано непрерывно с начала:
    // «70% где попало, с дырой на 3-й минуте» для последовательного плеера
    // равносильно 3:00 готовности, а не 70%.
    const urls = state.playlistUrls || [];
    const durations = state.playlistDurations || [];
    let completed = 0;
    let frontier = 0;
    let contiguous = true;
    for (let i = 0; i < urls.length; i++) {
      if (state.cache.has(urls[i])) {
        completed++;
        if (contiguous) frontier += durations[i] || 0;
      } else {
        contiguous = false;
      }
    }
    state.completedSegments = completed;
    state.frontierSeconds = frontier;
    return completed;
  }

  static notifyProgress(state) {
    if (typeof state.onProgress === 'function' && state.totalSegments > 0) {
      state.onProgress(
        ParallelHlsFragmentLoader.recountCompleted(state),
        state.totalSegments,
        state.frontierSeconds,
        state.totalDurationSeconds,
      );
    }
  }

  static setPlaylistFragments(hlsInstance, fragments) {
    const state = ParallelHlsFragmentLoader.getCache(hlsInstance);
    state.aborted = false;
    // Дедуп с сохранением порядка и длительностей (нужны для frontier в бейдже)
    const durationByUrl = new Map();
    for (const f of fragments || []) {
      if (f && f.url && !durationByUrl.has(f.url)) {
        durationByUrl.set(f.url, typeof f.duration === 'number' && f.duration > 0 ? f.duration : 0);
      }
    }
    const urls = Array.from(durationByUrl.keys());
    state.playlistUrls = urls;
    state.playlistDurations = urls.map((u) => durationByUrl.get(u) || 0);
    state.totalDurationSeconds = state.playlistDurations.reduce((a, b) => a + b, 0);
    state.totalSegments = urls.length;
    state.playlistInitialized = urls.length > 0;

    // Очередь прежнего плейлиста (например, старого качества при ABR-переключении)
    // больше не нужна: если её не почистить, воркеры продолжат качать сегменты,
    // которые плеер никогда не запросит, а новые встанут за ними в конец очереди.
    // Уже летящие запросы не прерываем (сегмент докачается и ляжет в кэш — при
    // возврате на это качество пригодится), но новых устаревших не стартуем.
    if (urls.length > 0) {
      const current = new Set(urls);
      state.queue = state.queue.filter((u) => current.has(u));
      for (const u of Array.from(state.foregroundUrls)) {
        if (!current.has(u)) state.foregroundUrls.delete(u);
      }
      for (const u of Array.from(state.retries.keys())) {
        if (!current.has(u)) state.retries.delete(u);
      }
    }

    if (state.fullSeriesMode && urls.length > 0) {
      // Докачиваем отсутствующие сегменты именно этого плейлиста. Работает не только
      // на первой загрузке: при ABR-переключении качества LEVEL_LOADED приходит с
      // другими URL — раньше playlistInitialized навсегда блокировал их предзагрузку,
      // и плеер качал каждый сегмент одиночным запросом из источника.
      const queued = new Set(state.queue);
      for (const u of urls) {
        if (!state.cache.has(u) && !state.inFlight.has(u) && !queued.has(u)) {
          state.queue.push(u);
          queued.add(u);
        }
      }
      ParallelHlsFragmentLoader.pumpQueue(state);
      // Пересчёт по текущему плейлисту (например, возврат на уже закэшированное качество)
      ParallelHlsFragmentLoader.notifyProgress(state);
    }
  }

  static schedulePrefetch(hlsInstance, currentUrl) {
    const state = ParallelHlsFragmentLoader.getCache(hlsInstance);
    if (state.aborted || !state.playlistUrls.length || !currentUrl) return;
    // В режиме полной предзагрузки вся серия уже в очереди — добирать окном не нужно
    if (state.fullSeriesMode) return;

    const idx = state.playlistUrls.indexOf(currentUrl);
    if (idx === -1) return;

    // Берём следующие 10 сегментов вперёд, чтобы все 6 потоков были постоянно загружены
    const lookahead = 10;
    for (let i = 1; i <= lookahead; i++) {
      const nextUrl = state.playlistUrls[idx + i];
      if (!nextUrl) break;
      if (state.cache.has(nextUrl) || state.inFlight.has(nextUrl) || state.queue.includes(nextUrl)) {
        continue;
      }
      state.queue.push(nextUrl);
    }

    ParallelHlsFragmentLoader.pumpQueue(state);
  }

  static pumpQueue(state) {
    while (!state.aborted && state.queue.length > 0) {
      const url = state.queue[0];
      if (!url) {
        state.queue.shift();
        continue;
      }
      // delivered не является чёрным списком: сегмент могли выселить из кэша
      // (потоковый режим / переполнение), и при перемотке его нужно докачать снова.
      if (state.cache.has(url) || state.inFlight.has(url)) {
        state.queue.shift();
        continue;
      }
      // Foreground (сегмент прямо запрошен Hls.js) может занять любой слот,
      // фоновая докачка — все, кроме зарезервированного: иначе при 50 потоках
      // нужный сегмент ждёт и делит канал со всеми 50 фоновыми загрузками.
      const isForeground = state.foregroundUrls.has(url);
      const limit = isForeground ? state.maxConcurrency : state.maxConcurrency - (state.reserveWorkers || 0);
      if (state.activeCount >= limit) break;
      state.queue.shift();

      state.activeCount++;
      if (isForeground) state.foregroundActive++;
      const tRequest = performance.now();
      const controller = new AbortController();
      state.controllers.add(controller);
      // Таймаут 15 сек на сегмент, чтобы зависшие соединения CDN не блокировали воркеры
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const promise = fetch(url, { mode: 'cors', credentials: 'omit', signal: controller.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const tFirst = performance.now();
          const data = await res.arrayBuffer();
          const tLoad = performance.now();
          const entry = {
            data,
            size: data.byteLength,
            tRequest,
            tFirst,
            tLoad,
          };
          if (!state.aborted) {
            // Ограничиваем размер кэша (LRU-вытеснение самых старых)
            if (state.cache.size >= state.maxCacheEntries) {
              const oldestKey = state.cache.keys().next().value;
              if (oldestKey) state.cache.delete(oldestKey);
            }
            state.cache.set(url, entry);
            ParallelHlsFragmentLoader.notifyProgress(state);
          }
          return entry;
        })
        .catch(() => {
          // При ошибке или таймауте возвращаем сегмент в конец очереди (до 3 попыток)
          if (!state.aborted) {
            const attempts = (state.retries.get(url) || 0) + 1;
            state.retries.set(url, attempts);
            if (attempts <= 3) {
              state.queue.push(url);
            } else {
              // Не засчитываем сегмент как скачанный: иначе бейдж покажет 100% при дыре в кэше,
              // а при фактическом запросе сегмент всё равно пойдёт в источник. Сбрасываем
              // счётчик попыток, чтобы последующая перемотка на этот сегмент могла докачать его снова.
              state.retries.delete(url);
              ParallelHlsFragmentLoader.notifyProgress(state);
            }
          }
          return null;
        })
        .finally(() => {
          clearTimeout(timeoutId);
          state.controllers.delete(controller);
          state.inFlight.delete(url);
          state.activeCount = Math.max(0, state.activeCount - 1);
          if (isForeground) {
            state.foregroundUrls.delete(url);
            state.foregroundActive = Math.max(0, state.foregroundActive - 1);
          }
          ParallelHlsFragmentLoader.pumpQueue(state);
        });

      state.inFlight.set(url, promise);
    }
  }

  load(context, config, callbacks) {
    this.context = context;
    const hlsInstance = config && config._hlsInstance;
    const url = context && context.url;

    // Если сегмент не из основного потока или нет привязки — используем стандартный загрузчик
    if (!hlsInstance || !url || (context.type !== 'fragment' && !context.frag)) {
      return this.innerLoader.load(context, config, callbacks);
    }

    const state = ParallelHlsFragmentLoader.getCache(hlsInstance);
    // Свежий запрос Hls.js: сбрасываем флаг отмены прошлой загрузки этого инстанса
    if (this.stats) this.stats.aborted = false;
    // Запускаем параллельную предзагрузку следующих сегментов
    ParallelHlsFragmentLoader.schedulePrefetch(hlsInstance, url);

    const fallback = () => {
      state.foregroundUrls.delete(url);
      return this.innerLoader.load(context, config, callbacks);
    };

    // Сегмент нужен плееру прямо сейчас: в голову очереди + маркер foreground,
    // чтобы pumpQueue отдал ему зарезервированный слот, а не поставил за фоном.
    const prioritize = () => {
      state.foregroundUrls.add(url);
      const pos = state.queue.indexOf(url);
      if (pos > 0) {
        state.queue.splice(pos, 1);
        state.queue.unshift(url);
      } else if (pos === -1) {
        state.queue.unshift(url);
      }
      ParallelHlsFragmentLoader.pumpQueue(state);
    };

    const deliverEntry = (entry) => {
      state.foregroundUrls.delete(url);
      if (!entry || !entry.data) {
        return fallback();
      }
      if (state.fullSeriesMode) {
        // В режиме полной предзагрузки НЕ удаляем сегмент после выдачи: надпись «Кэш: 100%»
        // должна означать, что сегменты реально доступны для перемотки. Удаление приводило
        // к тому, что перемотка назад всегда уходила в одиночный innerLoader (в источник),
        // даже при «100% скачано»: SourceBuffer Hls.js сегмент уже мог выселить/флашить.
        // Переставляем в конец Map для LRU-вытеснения при переполнении maxCacheEntries.
        if (state.cache.has(url)) {
          state.cache.delete(url);
          state.cache.set(url, entry);
        }
      } else {
        // Потоковый режим: памяти мало (окно предзагрузки), сегмент после выдачи
        // остаётся только в SourceBuffer; при повторном запросе докачается нашим же pump-ом ниже.
        state.cache.delete(url);
      }
      state.delivered.add(url);

      const stats = this.stats;
      stats.aborted = false;
      stats.loaded = entry.size;
      stats.total = entry.size;
      if (stats.loading) {
        // Не подставляем времена фоновой загрузки: сегмент, скачанный заранее
        // под конкуренцией N потоков, «висел» в кэше секунды, а отдача из памяти
        // мгновенна. Старые тайминги превращались в замер bandwidth у Hls.js,
        // занижали оценку канала и провоцировали ABR-даунсвитч на другой уровень
        // (с потерей кэша). Нулевая длительность замер Hls.js пропускает.
        const now = performance.now();
        stats.loading.start = now;
        stats.loading.first = now;
        stats.loading.end = now;
      }
      if (callbacks && callbacks.onSuccess) {
        callbacks.onSuccess({ url, data: entry.data }, stats, context, null);
      }
    };

    // Единый путь для всех случаев: сначала кэш, потом ожидание in-flight/приоритетная
    // докачка через параллельный pump, и только в крайнем случае — стандартный загрузчик.
    // Hls.js ожидает асинхронный колбэк, поэтому работаем в IIFE-промисе.
    (async () => {
      // Hls.js ожидает асинхронный колбэк даже при попадании в кэш
      await Promise.resolve();
      // Сегмент текущего плейлиста запросили — загрузчик жив, снимаем отмену
      // (например, после resetCache при смене качества до нового LEVEL_LOADED)
      if (state.playlistUrls.includes(url)) state.aborted = false;
      let failedRounds = 0;
      while (!state.aborted && !this.stats.aborted) {
        // 1. Сегмент уже в кэше (в т.ч. перемотка назад на ранее отданный в fullSeries-режиме)
        const cached = state.cache.get(url);
        if (cached) {
          deliverEntry(cached);
          return;
        }

        // 2. Сегмент качается в параллельном потоке — ждём только этот флайт
        const flight = state.inFlight.get(url);
        if (flight) {
          try {
            await flight;
          } catch (e) {}
          if (state.cache.has(url)) continue;
          // Флайт завершился без кэша (сбой попытки, сегмент могли вернуть в очередь).
          // Если pump сдался после всех ретраев — пробуем ограниченно ещё круг, иначе fallback.
          if (!state.queue.includes(url) && !state.inFlight.has(url)) {
            failedRounds++;
            if (failedRounds >= 2) {
              fallback();
              return;
            }
            state.retries.delete(url);
            prioritize();
          }
          continue;
        }

        // 3. Сегмент из текущего плейлиста, но отсутствует: ставим в начало очереди
        // и качаем параллельным pump-ом (перемотка), а не одиночным XHR из источника.
        if (state.playlistUrls.includes(url)) {
          prioritize();
          if (state.aborted || this.stats.aborted) return;
          if (state.inFlight.has(url)) continue;
          // Все воркеры заняты фоновой докачкой — сегмент уже первый в очереди, подождём тик.
          await new Promise((resolve) => setTimeout(resolve, 20));
          continue;
        }

        // 4. Не сегмент основного плейлиста (аудио/субтитры/первый сегмент до LEVEL_LOADED и т.п.)
        fallback();
        return;
      }
    })();
    return undefined;
  }

  abort() {
    if (this.stats) this.stats.aborted = true;
    if (this.innerLoader) this.innerLoader.abort();
  }

  destroy() {
    if (this.innerLoader) this.innerLoader.destroy();
  }
}

class DoramaPlayer {
  constructor(videoElement, options = {}) {
    this.video = videoElement;
    this.hls = null;
    this.currentEpisode = null;
    this.currentDorama = null;
    this.episodesList = [];
    this.onEpisodeChange = options.onEpisodeChange || (() => {});
    this.qualitySelector = options.qualitySelector || null;
    this.resumeToast = options.resumeToast || null;
    this.mp4SessionId = null;
    this.mp4PollTimer = null;
    this.loadToken = 0;

    this.initListeners();
  }

  initListeners() {
    // Сохранение прогресса при воспроизведении каждые несколько секунд
    let lastSave = 0;
    this.video.addEventListener('timeupdate', () => {
      const now = Date.now();
      if (now - lastSave > 3000 && this.video.duration > 0 && this.currentEpisode) {
        lastSave = now;
        window.Storage.savePlaybackTime(this.currentEpisode.link, this.video.currentTime, this.video.duration);

        if (this.currentDorama) {
          window.Storage.saveHistory({
            doramaUrl: this.currentDorama.doramaUrl,
            providerId: this.currentDorama.providerId || null,
            title: this.currentDorama.title,
            poster: this.currentDorama.poster,
            episodeTitle: this.currentEpisode.title,
            episodeLink: this.currentEpisode.link,
            currentTime: Math.floor(this.video.currentTime),
            duration: Math.floor(this.video.duration),
          });
        }
      }
    });

    // Автопереход к следующей серии при завершении
    this.video.addEventListener('ended', () => {
      this.playNextEpisode();
    });

    // Глобальные горячие клавиши для видеоплеера
    this.boundKeyHandler = (e) => {
      // Игнорируем ввод в поле поиска, select или contentEditable
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) ||
        (document.activeElement && document.activeElement.isContentEditable)
      )
        return;

      const detailsView = document.getElementById('details-view');
      if (detailsView && detailsView.style.display === 'none') return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          this.togglePlay();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          this.seek(-10);
          break;
        case 'ArrowRight':
          e.preventDefault();
          this.seek(10);
          break;
        case 'ArrowUp':
          e.preventDefault();
          this.changeVolume(0.1);
          break;
        case 'ArrowDown':
          e.preventDefault();
          this.changeVolume(-0.1);
          break;
        case 'KeyF':
          e.preventDefault();
          this.toggleFullscreen();
          break;
        case 'KeyM':
          e.preventDefault();
          this.video.muted = !this.video.muted;
          break;
        case 'KeyN':
          e.preventDefault();
          this.playNextEpisode();
          break;
        case 'KeyP':
          e.preventDefault();
          this.playPrevEpisode();
          break;
      }
    };
    window.addEventListener('keydown', this.boundKeyHandler);
  }

  togglePlay() {
    if (this.video.paused) {
      this.video.play().catch(() => {});
    } else {
      this.video.pause();
    }
  }

  seek(seconds) {
    if (!this.video.duration) return;
    this.video.currentTime = Math.max(0, Math.min(this.video.duration, this.video.currentTime + seconds));
  }

  changeVolume(delta) {
    this.video.volume = Math.max(0, Math.min(1, this.video.volume + delta));
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) {
      if (this.video.requestFullscreen) {
        this.video.requestFullscreen();
      } else if (this.video.webkitRequestFullscreen) {
        this.video.webkitRequestFullscreen();
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  }

  setContext(dorama, episodes) {
    this.currentDorama = dorama;
    this.episodesList = episodes || [];
  }

  playEpisodeByIndex(index) {
    if (index >= 0 && index < this.episodesList.length) {
      const ep = this.episodesList[index];
      this.onEpisodeChange(ep, index);
    }
  }

  playNextEpisode() {
    if (!this.currentEpisode || this.episodesList.length === 0) return;
    const currentIndex = this.episodesList.findIndex((e) => e.link === this.currentEpisode.link);
    if (currentIndex > -1 && currentIndex + 1 < this.episodesList.length) {
      this.playEpisodeByIndex(currentIndex + 1);
    }
  }

  playPrevEpisode() {
    if (!this.currentEpisode || this.episodesList.length === 0) return;
    const currentIndex = this.episodesList.findIndex((e) => e.link === this.currentEpisode.link);
    if (currentIndex > 0) {
      this.playEpisodeByIndex(currentIndex - 1);
    }
  }

  destroy() {
    this.loadToken = (this.loadToken || 0) + 1;
    if (this.mp4PollTimer) {
      clearInterval(this.mp4PollTimer);
      this.mp4PollTimer = null;
    }
    if (this.mp4SessionId) {
      const sid = this.mp4SessionId;
      this.mp4SessionId = null;
      if (window.api && window.api.stopMp4Proxy) {
        window.api.stopMp4Proxy(sid).catch(() => {});
      }
    }
    this.video.pause();
    this.video.src = '';
    this.hidePreloadUI();
    if (this.hls) {
      ParallelHlsFragmentLoader.resetCache(this.hls);
      this.hls.destroy();
      this.hls = null;
    }
  }

  hidePreloadUI() {
    const overlay = document.getElementById('preload-overlay');
    const badge = document.getElementById('preload-badge');
    if (overlay) overlay.style.display = 'none';
    if (badge) badge.style.display = 'none';
  }

  getPrefetchConcurrency(mode) {
    const map = {
      prefetch5: 5,
      prefetch10: 10,
      prefetch20: 20,
      prefetch50: 50,
    };
    return map[mode] || 0;
  }

  showPreloadOverlay(concurrency, unitLabel = 'потоков') {
    const overlay = document.getElementById('preload-overlay');
    const titleEl = document.getElementById('preload-title');
    const fill = document.getElementById('preload-bar-fill');
    const stats = document.getElementById('preload-stats');
    if (overlay) overlay.style.display = 'flex';
    if (titleEl) titleEl.innerText = `Буферизация серии (${concurrency} ${unitLabel})...`;
    if (fill) fill.style.width = '0%';
    if (stats) stats.innerText = `0% • Подготовка ${concurrency} ${unitLabel}...`;
  }

  updatePreloadUI(
    completed,
    total,
    thresholdPercent = 5,
    concurrency = 20,
    unitName = 'сегментов',
    frontierSeconds = null,
    totalDurationSeconds = null,
  ) {
    const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
    const overlay = document.getElementById('preload-overlay');
    const fill = document.getElementById('preload-bar-fill');
    const stats = document.getElementById('preload-stats');
    const badge = document.getElementById('preload-badge');

    const fmtDur = (s) => {
      const sec = Math.max(0, Math.round(s || 0));
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const rest = sec % 60;
      return h > 0
        ? `${h}:${String(m).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
        : `${m}:${String(rest).padStart(2, '0')}`;
    };
    const hasFrontier = typeof frontierSeconds === 'number' && totalDurationSeconds > 0;

    if (fill) fill.style.width = `${percent}%`;
    if (stats) {
      stats.innerText = `${percent}% (${completed} из ${total} ${unitName})`;
      if (hasFrontier) stats.innerText += ` • скачано до ${fmtDur(frontierSeconds)}`;
    }
    if (badge) {
      badge.style.display = 'block';
      if (percent >= 100) {
        badge.innerText = 'Кэш: 100% ✓';
      } else if (hasFrontier) {
        // Процент сегментов вразброс не означает готовность к просмотру:
        // показываем, до какой минуты всё скачано непрерывно с начала.
        badge.innerText = `Скачано до ${fmtDur(frontierSeconds)} / ${fmtDur(totalDurationSeconds)} (${percent}%)`;
      } else {
        badge.innerText = `Скачивание (${concurrency}x): ${percent}%`;
      }
    }

    if (percent >= thresholdPercent && overlay && overlay.style.display !== 'none') {
      overlay.style.display = 'none';
    }
  }

  async loadStream(streamUrl, episode) {
    this.destroy();
    const token = this.loadToken;
    this.currentEpisode = episode;

    const savedProgress = window.Storage.getPlaybackTime(episode.link);

    const applyResume = () => {
      if (savedProgress && savedProgress.currentTime > 10 && savedProgress.currentTime < savedProgress.duration - 20) {
        this.video.currentTime = savedProgress.currentTime;
        if (this.resumeToast) {
          this.resumeToast(savedProgress.currentTime);
        }
      }
      // Автозапуск отключен - воспроизведение только по кнопке Play
    };

    const downloadMode = localStorage.getItem('player_download_mode') || 'stream';
    const prefetchConcurrency = this.getPrefetchConcurrency(downloadMode);
    const isPrefetchMode = prefetchConcurrency > 0;

    // Проверяем формат потока: HLS (.m3u8) или прямой видеофайл (MP4 и т.п.)
    // Важно: у некоторых CDN (например, Kodik/solodcdn) в URL HLS-манифеста присутствует ".mp4" (360.mp4:hls:manifest.m3u8),
    // поэтому приоритет проверки всегда должен быть у .m3u8.
    const lowerUrl = streamUrl.toLowerCase();
    const isHls = lowerUrl.includes('.m3u8') || lowerUrl.includes('/m3u8');
    const isMp4 = !isHls;

    if (isMp4) {
      if (this.qualitySelector) this.qualitySelector.style.display = 'none';
      if (!streamUrl) {
        console.error('Stream URL is empty');
        return;
      }

      let targetSrc = streamUrl;
      const concurrency = isPrefetchMode ? prefetchConcurrency : 6;
      let playbackStarted = !isPrefetchMode;

      if (isPrefetchMode) {
        this.showPreloadOverlay(concurrency);
      }

      // Проксируем MP4 через локальный многопоточный Range-прокси, чтобы режим загрузки работал и для прямых файлов
      if (window.api && window.api.startMp4Proxy) {
        try {
          const proxyRes = await window.api.startMp4Proxy({
            streamUrl,
            concurrency,
            fullSeriesMode: isPrefetchMode,
          });
          if (this.loadToken !== token) {
            if (proxyRes && proxyRes.sessionId && window.api.stopMp4Proxy) {
              window.api.stopMp4Proxy(proxyRes.sessionId).catch(() => {});
            }
            return;
          }
          if (proxyRes && proxyRes.success && proxyRes.supported && proxyRes.proxyUrl) {
            targetSrc = proxyRes.proxyUrl;
            this.mp4SessionId = proxyRes.sessionId;
          }
        } catch (err) {
          console.warn('[Mp4Proxy] Fallback на прямую загрузку:', err);
        }
      }

      const startVideoPlayback = () => {
        if (this.loadToken !== token) return;
        this.video.src = targetSrc;
        this.video.load();

        this.video.addEventListener(
          'loadedmetadata',
          () => {
            applyResume();
          },
          { once: true },
        );

        this.video.onerror = () => {
          console.error('HTML5 Video Error:', this.video.error);
          // Если проксированный поток не воспроизвелся, пробуем прямой URL
          if (targetSrc !== streamUrl && this.loadToken === token) {
            console.warn('[Mp4Proxy] Ошибка воспроизведения через прокси, откат на прямой URL');
            // Главное: остановить фоновую докачку и поллинг прогресса. Иначе сессия
            // прокси до конца фильма качает файл в память, поллинг продолжает
            // показывать растущий «Скачивание: N%» (хотя плеер это уже не читает),
            // а N параллельных запросов параллельно душат прямой стрим с CDN.
            if (this.mp4PollTimer) {
              clearInterval(this.mp4PollTimer);
              this.mp4PollTimer = null;
            }
            if (this.mp4SessionId) {
              const sid = this.mp4SessionId;
              this.mp4SessionId = null;
              if (window.api && window.api.stopMp4Proxy) {
                window.api.stopMp4Proxy(sid).catch(() => {});
              }
            }
            this.hidePreloadUI();
            targetSrc = streamUrl;
            this.video.src = streamUrl;
            this.video.load();
            // Автозапуск отключен - воспроизведение только по кнопке Play
          }
        };
      };

      if (isPrefetchMode && this.mp4SessionId && window.api && window.api.getMp4ProxyProgress) {
        const sid = this.mp4SessionId;
        const pollProgress = async () => {
          if (this.loadToken !== token || this.mp4SessionId !== sid) return;
          const prog = await window.api.getMp4ProxyProgress(sid).catch(() => null);
          if (!prog || prog.aborted || this.loadToken !== token) return;

          this.updatePreloadUI(prog.completed, prog.total, 5, concurrency, 'частей');
          const percent = prog.total > 0 ? (prog.completed / prog.total) * 100 : 0;

          if (!playbackStarted && percent >= 5) {
            playbackStarted = true;
            const overlay = document.getElementById('preload-overlay');
            if (overlay) overlay.style.display = 'none';
            startVideoPlayback();
          }

          if (prog.total > 0 && prog.completed >= prog.total) {
            if (this.mp4PollTimer) {
              clearInterval(this.mp4PollTimer);
              this.mp4PollTimer = null;
            }
          }
        };

        this.mp4PollTimer = setInterval(pollProgress, 250);
        pollProgress();
      } else {
        // Если сервер не поддерживает Range или выбран потоковый режим — сразу запускаем воспроизведение
        this.hidePreloadUI();
        startVideoPlayback();
      }
    } else if (window.Hls && window.Hls.isSupported()) {
      let playbackStarted = !isPrefetchMode;

      const hlsBufferLen = Math.max(30, parseInt(localStorage.getItem('hls_max_buffer_length'), 10) || 7200);
      const hlsBufferSizeMb = Math.max(60, parseInt(localStorage.getItem('hls_max_buffer_size_mb'), 10) || 1024);
      const rawBackBuffer = localStorage.getItem('hls_back_buffer_length') || 'Infinity';
      const hlsBackBuffer = rawBackBuffer === 'Infinity' ? Infinity : parseInt(rawBackBuffer, 10) || 90;

      const hlsConfig = {
        capLevelToPlayerSize: true,
        enableWorker: true,
        autoStartLoad: true,
        // Настройки буфера Hls.js из параметров приложения (по умолчанию 7200с, 1024 МБ, Infinity)
        maxBufferLength: isPrefetchMode ? hlsBufferLen : 60,
        maxMaxBufferLength: isPrefetchMode ? hlsBufferLen : 120,
        maxBufferSize: isPrefetchMode ? hlsBufferSizeMb * 1000 * 1000 : 120 * 1000 * 1000,
        backBufferLength: isPrefetchMode ? hlsBackBuffer : 90,
        startFragPrefetch: true,
        fLoader: ParallelHlsFragmentLoader,
      };

      this.hls = new window.Hls(hlsConfig);
      // Передаём ссылку на текущий экземпляр Hls в user-config для ParallelHlsFragmentLoader
      this.hls.config._hlsInstance = this.hls;

      if (isPrefetchMode) {
        this.showPreloadOverlay(prefetchConcurrency);

        ParallelHlsFragmentLoader.configureFullSeriesMode(
          this.hls,
          prefetchConcurrency,
          (completed, total, frontierSeconds, totalDurationSeconds) => {
            this.updatePreloadUI(
              completed,
              total,
              5,
              prefetchConcurrency,
              'сегментов',
              frontierSeconds,
              totalDurationSeconds,
            );
            const percent = total > 0 ? (completed / total) * 100 : 0;
            if (!playbackStarted && percent >= 5) {
              playbackStarted = true;
              applyResume();
            }
          },
        );
      }

      this.hls.on(window.Hls.Events.LEVEL_LOADED, (event, data) => {
        const details = data && data.details;
        if (!details || !Array.isArray(details.fragments)) return;
        // Предзагрузка missчитает только основной (видео) плейлист: аудио/субтитры
        // не должны заменять playlistUrls и чистить очередь видеосегментов.
        if (details.levelType === 'audio' || details.levelType === 'subtitle') return;
        ParallelHlsFragmentLoader.setPlaylistFragments(this.hls, details.fragments);
      });

      this.hls.loadSource(streamUrl);
      this.hls.attachMedia(this.video);

      this.hls.on(window.Hls.Events.MANIFEST_PARSED, (event, data) => {
        if (data.levels && data.levels.length > 1) {
          this.setupQualitySelector(data.levels);
        } else {
          this.setupKodikQualitySelector(streamUrl);
        }
        if (!isPrefetchMode) {
          applyResume();
        }
      });

      this.hls.on(window.Hls.Events.ERROR, (event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case window.Hls.ErrorTypes.NETWORK_ERROR:
              console.warn('HLS Network error, attempting recovery...');
              this.hls.startLoad();
              break;
            case window.Hls.ErrorTypes.MEDIA_ERROR:
              console.warn('HLS Media error, attempting recovery...');
              this.hls.recoverMediaError();
              break;
            default:
              console.error('Fatal HLS error, destroying player', data);
              this.destroy();
              break;
          }
        }
      });
    } else if (this.video.canPlayType('application/vnd.apple.mpegurl')) {
      this.video.src = streamUrl;
      this.video.addEventListener('loadedmetadata', applyResume, { once: true });
    } else {
      this.video.src = streamUrl;
      applyResume();
    }
  }

  setupQualitySelector(levels) {
    if (!this.qualitySelector) return;
    this.qualitySelector.innerHTML = '';

    if (!levels || levels.length <= 1) {
      this.qualitySelector.style.display = 'none';
      return;
    }

    this.qualitySelector.style.display = 'flex';

    // Опция "Авто"
    const autoBtn = document.createElement('button');
    autoBtn.className = 'quality-btn active';
    autoBtn.innerText = 'Авто';
    autoBtn.onclick = () => {
      if (this.hls) this.hls.currentLevel = -1;
      this.updateQualityActiveBtn(autoBtn);
    };
    this.qualitySelector.appendChild(autoBtn);

    levels.forEach((level, idx) => {
      const btn = document.createElement('button');
      btn.className = 'quality-btn';
      btn.innerText = `${level.height || level.bitrate}p`;
      btn.onclick = () => {
        if (this.hls) this.hls.currentLevel = idx;
        this.updateQualityActiveBtn(btn);
      };
      this.qualitySelector.appendChild(btn);
    });
  }

  // Переключение качества для потоков Kodik/CDN, где качества разделены по URL (360.mp4 / 480.mp4 / 720.mp4)
  setupKodikQualitySelector(streamUrl) {
    if (!this.qualitySelector) return;
    this.qualitySelector.innerHTML = '';

    const match = streamUrl.match(/\/(360|480|720|1080)(\.mp4:hls:manifest\.m3u8)/i);
    if (!match) {
      this.qualitySelector.style.display = 'none';
      return;
    }

    const currentQuality = match[1];
    const qualities = ['360', '480', '720'];
    if (currentQuality === '1080') qualities.push('1080');

    this.currentKodikQuality = currentQuality;
    this.qualitySelector.style.display = 'flex';

    qualities.forEach((q) => {
      const btn = document.createElement('button');
      btn.className = 'quality-btn' + (q === this.currentKodikQuality ? ' active' : '');
      btn.innerText = `${q}p`;
      btn.onclick = () => {
        if (!this.hls || q === this.currentKodikQuality) return;
        this.currentKodikQuality = q;
        const nextUrl = streamUrl.replace(/\/(360|480|720|1080)(\.mp4:hls:manifest\.m3u8)/i, `/${q}$2`);
        const savedTime = this.video.currentTime || 0;
        const wasPlaying = !this.video.paused;

        this.updateQualityActiveBtn(btn);

        // Сбрасываем кэш предзагрузки перед сменой качества и загружаем новый поток
        ParallelHlsFragmentLoader.resetCache(this.hls);
        const downloadMode = localStorage.getItem('player_download_mode') || 'stream';
        const prefetchConcurrency = this.getPrefetchConcurrency(downloadMode);
        if (prefetchConcurrency > 0) {
          ParallelHlsFragmentLoader.configureFullSeriesMode(
            this.hls,
            prefetchConcurrency,
            (completed, total, frontierSeconds, totalDurationSeconds) => {
              this.updatePreloadUI(
                completed,
                total,
                5,
                prefetchConcurrency,
                'сегментов',
                frontierSeconds,
                totalDurationSeconds,
              );
            },
          );
        }
        this.hls.off(window.Hls.Events.MANIFEST_PARSED);
        this.hls.loadSource(nextUrl);
        this.hls.once(window.Hls.Events.MANIFEST_PARSED, () => {
          if (savedTime > 0) this.video.currentTime = savedTime;
          if (wasPlaying) this.video.play().catch(() => {});
        });
      };
      this.qualitySelector.appendChild(btn);
    });
  }

  updateQualityActiveBtn(activeBtn) {
    if (!this.qualitySelector) return;
    this.qualitySelector.querySelectorAll('.quality-btn').forEach((b) => b.classList.remove('active'));
    activeBtn.classList.add('active');
  }
}

window.DoramaPlayer = DoramaPlayer;
window.ParallelHlsFragmentLoader = ParallelHlsFragmentLoader;
