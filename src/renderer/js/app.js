// Главный контроллер приложения: каталог, избранное, история, поиск и детали

let playerInstance = null;
let currentDetails = null;
let currentProvider = localStorage.getItem('selected_provider') || 'seasonvar';

async function onProviderChanged(newProviderId) {
  currentProvider = newProviderId;
  localStorage.setItem('selected_provider', newProviderId);
  try {
    await window.api.setProvider(newProviderId);
  } catch (e) {
    console.error(e);
  }
  goHome();
}

// formatTime и createCard живут в components.js (window.DoramaComponents) — здесь не дублируем,
// чтобы шаблоны карточек не расходились.
// ВНИМАНИЕ: только var! В классических скриптах components.js объявляет эти имена глобально
// (function formatTime/createCard), а const с тем же именем в другом скрипте = SyntaxError
// «already declared» и весь app.js не выполняется (вечный спиннер, мёртвые кнопки).
var { formatTime, createCard } = window.DoramaComponents;

function showResumeToast(time) {
  const toast = document.getElementById('resume-toast');
  if (!toast) return;
  toast.innerText = `▶ Возобновлено с ${formatTime(time)}`;
  toast.style.display = 'block';
  setTimeout(() => {
    toast.style.display = 'none';
  }, 4000);
}

// Инициализация плеера
function initPlayer() {
  const video = document.getElementById('video');
  const qualityBox = document.getElementById('quality-selector');

  playerInstance = new window.DoramaPlayer(video, {
    qualitySelector: qualityBox,
    resumeToast: showResumeToast,
    onEpisodeChange: (ep, index) => {
      const btns = document.querySelectorAll('.episode-btn');
      btns.forEach((b, i) => {
        b.classList.toggle('active', i === index);
      });
      playEpisode(ep);
    },
  });

  document.getElementById('prev-ep-btn').onclick = () => playerInstance.playPrevEpisode();
  document.getElementById('next-ep-btn').onclick = () => playerInstance.playNextEpisode();
}

function goHome() {
  const firstTab = document.querySelector('.tab-btn');
  if (firstTab) switchCategory('new', firstTab);
  goBack();
}

function stopInfiniteScroll() {
  if (window._scrollHandler) {
    window.removeEventListener('scroll', window._scrollHandler);
    document.removeEventListener('scroll', window._scrollHandler);
    window._scrollHandler = null;
  }
  if (window._scrollInterval) {
    clearInterval(window._scrollInterval);
    window._scrollInterval = null;
  }
}

function switchCategory(category, btn) {
  stopInfiniteScroll();
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
  if (btn) btn.classList.add('active');

  goBack();

  if (category === 'favorites') {
    loadFavorites();
  } else if (category === 'history') {
    loadHistory();
  } else {
    loadCatalog(category);
  }
}

async function loadCatalog(category = 'new') {
  stopInfiniteScroll();

  showLoading(true, 'Загружаем дорамы...');
  const catalogEl = document.getElementById('catalog');
  catalogEl.innerHTML = '';

  let currentCategory = category;
  let currentPage = 1;
  let isLoadingMore = false;
  let hasMorePages = true;

  const titles = {
    all: 'Популярные дорамы',
    new: 'Свежие новинки',
  };
  document.getElementById('section-title').innerText = titles[category] || 'Каталог дорам';

  const res = await window.api.fetchCatalog(category, 1, currentProvider);
  showLoading(false);

  const statusEl = document.getElementById('status');

  if (!res.success) {
    statusEl.innerText = 'Ошибка загрузки';
    if (currentProvider === 'doramyclub' && (res.error || '').toLowerCase().includes('cloudflare')) {
      renderDoramyCloudflareUI(catalogEl, res.error);
      return;
    }
    catalogEl.innerHTML = `<div class="empty-state"><h3>Не удалось загрузить данные</h3><p>${escapeHtml(res.error)}</p></div>`;
    return;
  }

  let allItems = res.items || [];
  statusEl.innerText = `${allItems.length} дорам`;
  catalogEl.innerHTML = '';

  if (allItems.length === 0) {
    if (currentProvider === 'doramyclub') {
      renderDoramyCloudflareUI(
        catalogEl,
        'Cloudflare защищает сайт doramy.club. Пройдите проверку или вставьте cookie из браузера',
      );
      return;
    }
    catalogEl.innerHTML = `<div class="empty-state"><h3>Список пуст</h3><p>По вашему запросу ничего не найдено</p></div>`;
    return;
  }

  allItems.forEach((item) => {
    catalogEl.appendChild(createCard(item));
  });

  // Удаляем старый обработчик прокрутки, если был
  if (window._scrollHandler) {
    window.removeEventListener('scroll', window._scrollHandler);
  }

  const scrollTarget = window;
  window._scrollHandler = async () => {
    if (isLoadingMore || !hasMorePages) return;
    const scrollTop = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop;
    const scrollHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
    const clientHeight = window.innerHeight || document.documentElement.clientHeight;

    const scrollPosition = clientHeight + scrollTop;
    const threshold = scrollHeight - 300;

    if (scrollPosition >= threshold) {
      isLoadingMore = true;
      currentPage++;
      console.log(`[InfiniteScroll] Loading page ${currentPage}, offset ${(currentPage - 1) * 20}`);
      const nextRes = await window.api.fetchCatalog(currentCategory, currentPage, currentProvider);
      isLoadingMore = false;

      if (nextRes.success && nextRes.items && nextRes.items.length > 0) {
        // Убираем дубликаты по ссылке
        const existingLinks = new Set(allItems.map((i) => i.link));
        const newItems = nextRes.items.filter((i) => !existingLinks.has(i.link));

        if (newItems.length === 0) {
          hasMorePages = false;
          return;
        }

        allItems.push(...newItems);
        statusEl.innerText = `${allItems.length} дорам`;
        newItems.forEach((item) => {
          catalogEl.appendChild(createCard(item));
        });
      } else {
        hasMorePages = false;
      }
    }
  };

  window.addEventListener('scroll', window._scrollHandler, { passive: true });
  document.addEventListener('scroll', window._scrollHandler, { passive: true });
}

function loadFavorites() {
  document.getElementById('section-title').innerText = 'Мое избранное';
  showLoading(false);
  const catalogEl = document.getElementById('catalog');
  const statusEl = document.getElementById('status');
  const favs = window.Storage.getFavorites();

  statusEl.innerText = `${favs.length} сохраненных`;
  catalogEl.innerHTML = '';

  if (favs.length === 0) {
    catalogEl.innerHTML = `
      <div class="empty-state">
        <h3>В избранном пока ничего нет</h3>
        <p>Добавляйте понравившиеся дорамы кнопкой «В избранное» на странице просмотра</p>
      </div>
    `;
    return;
  }

  favs.forEach((item) => {
    catalogEl.appendChild(createCard(item));
  });
}

function loadHistory() {
  document.getElementById('section-title').innerText = 'История просмотров';
  showLoading(false);
  const catalogEl = document.getElementById('catalog');
  const statusEl = document.getElementById('status');
  const history = window.Storage.getHistory();

  statusEl.innerText = `${history.length} просмотренных`;
  catalogEl.innerHTML = '';

  if (history.length === 0) {
    catalogEl.innerHTML = `
      <div class="empty-state">
        <h3>История просмотров пуста</h3>
        <p>Начните смотреть любую дораму, и она появится здесь с сохранением позиции</p>
      </div>
    `;
    return;
  }

  history.forEach((item) => {
    const card = createCard(
      {
        link: item.doramaUrl,
        title: item.title,
        poster: item.poster,
        providerId: item.providerId || null,
      },
      {
        episodeTitle: item.episodeTitle,
        episodeLink: item.episodeLink,
        currentTime: item.currentTime,
        duration: item.duration,
      },
    );

    // Добавляем кнопку удаления записи (крестик)
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'card-delete-btn';
    deleteBtn.title = 'Удалить из истории';
    deleteBtn.innerHTML = '✕';
    deleteBtn.onclick = (e) => {
      e.stopPropagation();
      window.Storage.removeFromHistory(item.doramaUrl);
      loadHistory();
    };
    card.style.position = 'relative';
    card.appendChild(deleteBtn);

    catalogEl.appendChild(card);
  });
}

async function searchDramas() {
  const query = document.getElementById('search-input').value.trim();
  if (!query) return;

  stopInfiniteScroll();
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
  goBack();
  showLoading(true, `Ищем «${query}»...`);
  const catalogEl = document.getElementById('catalog');
  catalogEl.innerHTML = '';
  document.getElementById('section-title').innerText = `Поиск: ${query}`;

  const res = await window.api.searchDramas(query, currentProvider);
  showLoading(false);

  const statusEl = document.getElementById('status');

  if (!res.success) {
    statusEl.innerText = 'Ошибка поиска';
    catalogEl.innerHTML = `<div class="empty-state"><h3>Ошибка выполнения поиска</h3><p>${escapeHtml(res.error)}</p></div>`;
    return;
  }

  statusEl.innerText = `Найдено: ${res.items.length}`;
  catalogEl.innerHTML = '';

  if (res.items.length === 0) {
    catalogEl.innerHTML = `<div class="empty-state"><h3>Ничего не нашлось</h3><p>Попробуйте изменить поисковый запрос</p></div>`;
    return;
  }

  res.items.forEach((item) => {
    catalogEl.appendChild(createCard(item));
  });
}

async function openActor(actorUrl, actorName) {
  stopInfiniteScroll();
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
  goBack();
  showLoading(true, `Загружаем дорамы с актёром ${actorName}...`);
  const catalogEl = document.getElementById('catalog');
  catalogEl.innerHTML = '';
  document.getElementById('section-title').innerText = `Актёр: ${actorName}`;

  const res = await window.api.fetchActorDramas(actorUrl, currentProvider);
  showLoading(false);

  const statusEl = document.getElementById('status');

  if (!res.success) {
    statusEl.innerText = 'Ошибка загрузки';
    catalogEl.innerHTML = `<div class="empty-state"><h3>Не удалось загрузить данные</h3><p>${escapeHtml(res.error)}</p></div>`;
    return;
  }

  const items = res.items || [];
  statusEl.innerText = `${items.length} дорам`;
  catalogEl.innerHTML = '';

  if (items.length === 0) {
    catalogEl.innerHTML = `<div class="empty-state"><h3>Список пуст</h3><p>У этого актёра пока нет дорам в базе</p></div>`;
    return;
  }

  items.forEach((item) => {
    catalogEl.appendChild(createCard(item));
  });
}

// Open actor modal (for inline actor cards)
function openActorModal(actor) {
  currentActorData = actor;
  const modal = document.getElementById('actor-modal');
  if (!modal) return;

  document.getElementById('actor-modal-title').textContent = actor.name;
  document.getElementById('actor-modal-name').textContent = actor.name;
  const modalPhoto = document.getElementById('actor-modal-photo');
  const modalFallback = getActorFallbackSvg(actor.name);
  modalPhoto.onerror = () => {
    modalPhoto.onerror = null;
    modalPhoto.src = modalFallback;
  };
  modalPhoto.src = window.DoramaComponents.resolvePosterUrl(actor.photo) || modalFallback;
  modalPhoto.alt = actor.name;

  // Store actor link and name for fetching details
  modal.dataset.actorLink = actor.link;
  modal.dataset.actorName = actor.name;

  // Show basic info (role if available)
  if (actor.role) {
    const statsEl = document.getElementById('actor-modal-stats');
    statsEl.innerHTML = '';
    const statDiv = document.createElement('div');
    statDiv.className = 'actor-modal-stat';
    const labelSpan = document.createElement('span');
    labelSpan.className = 'actor-modal-stat-label';
    labelSpan.textContent = 'Роль в дораме:';
    const roleSpan = document.createElement('span');
    roleSpan.textContent = actor.role;
    statDiv.appendChild(labelSpan);
    statDiv.appendChild(roleSpan);
    statsEl.appendChild(statDiv);
  } else {
    document.getElementById('actor-modal-stats').innerHTML = '';
  }

  // Hide dramas section initially
  document.getElementById('actor-modal-dramas').style.display = 'none';
  document.getElementById('actor-modal-dramas-grid').innerHTML = '';

  modal.classList.add('open');
}

function getActorFallbackSvg(name) {
  const letter = (name || '?').trim().charAt(0).toUpperCase() || '?';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#312e81"/><stop offset="100%" stop-color="#4c1d95"/></linearGradient></defs><rect width="160" height="160" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="64" font-weight="700">${escapeHtml(letter)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function openDorama(url, autoPlayEpisodeLink = null, providerId = null) {
  document.getElementById('catalog').style.display = 'none';
  document.getElementById('section-bar').style.display = 'none';
  showLoading(true, 'Загружаем дораму и серии...');

  // providerId элемента в приоритете; текущий провайдер — только если элемент старый (без providerId)
  const res = await window.api.fetchDetails(url, providerId || currentProvider);
  showLoading(false);

  if (!res.success) {
    alert('Ошибка при загрузке: ' + res.error);
    goBack();
    return;
  }

  currentDetails = res;
  document.getElementById('details-view').style.display = 'flex';

  document.getElementById('dorama-title').innerText = res.title;
  document.getElementById('dorama-desc').innerHTML = escapeHtml(res.description || 'Описание отсутствует.');

  const posterImg = document.getElementById('detail-poster');
  if (res.poster) {
    const resolvedPoster = window.DoramaComponents.resolvePosterUrl(res.poster);
    // Если прокси/CDN не отдаст картинку — заглушка вместо битого изображения (как на карточках каталога)
    posterImg.onerror = () => {
      posterImg.onerror = null;
      posterImg.src = 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80';
    };
    posterImg.src = resolvedPoster;
    posterImg.style.cursor = 'zoom-in';
    posterImg.onclick = () => openLightbox(resolvedPoster);
    document.getElementById('hero-poster-container').style.display = 'block';
  } else {
    document.getElementById('hero-poster-container').style.display = 'none';
  }

  updateFavButton();

  const favBtn = document.getElementById('fav-btn');
  favBtn.onclick = () => {
    window.Storage.toggleFavorite({
      link: res.doramaUrl,
      title: res.title,
      poster: res.poster,
      providerId: res.providerId || null,
    });
    updateFavButton();
  };

  // Кадры
  const framesSection = document.getElementById('frames-section');
  const framesContainer = document.getElementById('frames-container');
  framesContainer.innerHTML = '';
  if (res.frames && res.frames.length > 0) {
    framesSection.style.display = 'flex';
    res.frames.forEach((frameUrl) => {
      const frameDiv = document.createElement('div');
      frameDiv.className = 'frame-item';
      frameDiv.style.cursor = 'zoom-in';
      const frameImg = document.createElement('img');
      frameImg.src = frameUrl;
      frameImg.alt = 'Кадр';
      frameImg.onerror = () => {
        frameDiv.style.display = 'none';
      };
      frameDiv.appendChild(frameImg);
      frameDiv.onclick = () => openLightbox(frameUrl);
      framesContainer.appendChild(frameDiv);
    });
  } else {
    framesSection.style.display = 'none';
  }

  // Актеры
  const actorsSection = document.getElementById('actors-section');
  const actorsContainer = document.getElementById('actors-container');
  actorsContainer.innerHTML = '';
  if (res.actors && res.actors.length > 0) {
    actorsSection.style.display = 'flex';
    res.actors.forEach((actor) => {
      const actorDiv = document.createElement('div');
      actorDiv.className = 'actor-item';
      const actorFallback = getActorFallbackSvg(actor.name);
      const actorPhotoSrc = window.DoramaComponents.resolvePosterUrl(actor.photo) || actorFallback;
      const img = document.createElement('img');
      img.src = actorPhotoSrc;
      img.alt = actor.name;
      img.className = 'actor-photo';
      img.loading = 'lazy';
      img.onerror = () => {
        img.onerror = null;
        img.src = actorFallback;
      };
      actorDiv.appendChild(img);
      const nameDiv = document.createElement('div');
      nameDiv.className = 'actor-name';
      nameDiv.title = actor.name;
      nameDiv.textContent = actor.name;
      actorDiv.appendChild(nameDiv);
      if (actor.role) {
        const roleDiv = document.createElement('div');
        roleDiv.className = 'actor-role';
        roleDiv.title = actor.role;
        roleDiv.textContent = actor.role;
        actorDiv.appendChild(roleDiv);
      }
      actorDiv.onclick = () => openActorModal(actor);
      actorsContainer.appendChild(actorDiv);
    });
  } else {
    actorsSection.style.display = 'none';
  }

  // Похожие дорамы
  const similarSection = document.getElementById('similar-section');
  const similarContainer = document.getElementById('similar-container');
  similarContainer.innerHTML = '';
  if (res.similar && res.similar.length > 0) {
    similarSection.style.display = 'flex';
    res.similar.forEach((item) => {
      similarContainer.appendChild(createCard(item));
    });
  } else {
    similarSection.style.display = 'none';
  }

  // Серии
  const episodesContainer = document.getElementById('episodes-container');
  episodesContainer.innerHTML = '';

  playerInstance.setContext(res, res.episodes);

  if (res.episodes && res.episodes.length > 0) {
    let targetEpIndex = 0;

    res.episodes.forEach((ep, index) => {
      if (autoPlayEpisodeLink && ep.link === autoPlayEpisodeLink) {
        targetEpIndex = index;
      }
      const btn = document.createElement('button');
      btn.className = 'episode-btn';
      btn.innerText = ep.title || `Серия ${index + 1}`;
      btn.onclick = () => {
        document.querySelectorAll('.episode-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        playEpisode(ep);
      };
      episodesContainer.appendChild(btn);
    });

    const epButtons = episodesContainer.querySelectorAll('.episode-btn');
    if (epButtons[targetEpIndex]) {
      epButtons[targetEpIndex].click();
    }
  } else {
    episodesContainer.innerHTML = '<div style="color: var(--text-subtle);">Серии пока не найдены</div>';
  }
}

function updateFavButton() {
  if (!currentDetails) return;
  const favBtn = document.getElementById('fav-btn');
  const isFav = window.Storage.isFavorite(currentDetails.doramaUrl);
  if (isFav) {
    favBtn.classList.add('favorited');
    favBtn.innerHTML = '★ В избранном';
  } else {
    favBtn.classList.remove('favorited');
    favBtn.innerHTML = '☆ В избранное';
  }
}

async function playEpisode(episode) {
  const video = document.getElementById('video');
  video.pause();

  const payload = {
    ...episode,
    providerId: currentDetails ? currentDetails.providerId : currentProvider,
  };
  const res = await window.api.fetchStream(payload, currentProvider);
  if (!res.success || !res.videoUrl) {
    alert('Не удалось получить видеопоток для этой серии: ' + (res.error || 'попробуйте позже'));
    return;
  }
  playerInstance.loadStream(res.videoUrl, episode);
}

function goBack() {
  document.getElementById('details-view').style.display = 'none';
  document.getElementById('catalog').style.display = 'grid';
  document.getElementById('section-bar').style.display = 'flex';
  if (playerInstance) {
    playerInstance.destroy();
  }
}

function showLoading(show, text = 'Загрузка...') {
  const loader = document.getElementById('loading');
  const loadingText = document.getElementById('loading-text');
  const catalogEl = document.getElementById('catalog');

  if (loadingText) loadingText.innerText = text;
  loader.style.display = show ? 'flex' : 'none';

  if (show && catalogEl && catalogEl.children.length === 0) {
    catalogEl.innerHTML = '';
    for (let i = 0; i < 10; i++) {
      const skeleton = document.createElement('div');
      skeleton.className = 'skeleton-card';
      skeleton.innerHTML = `
        <div class="skeleton-thumb"></div>
        <div class="skeleton-body">
          <div class="skeleton-line"></div>
          <div class="skeleton-line short"></div>
        </div>
      `;
      catalogEl.appendChild(skeleton);
    }
  }
}

function openSettingsModal() {
  const modal = document.getElementById('settings-modal');
  const select = document.getElementById('setting-download-mode');
  if (select) {
    select.value = localStorage.getItem('player_download_mode') || 'stream';
  }
  const lenInput = document.getElementById('setting-hls-max-buffer-length');
  if (lenInput) {
    lenInput.value = localStorage.getItem('hls_max_buffer_length') || '7200';
  }
  const sizeEl = document.getElementById('setting-hls-max-buffer-size');
  if (sizeEl) {
    sizeEl.value = localStorage.getItem('hls_max_buffer_size_mb') || '1024';
  }
  const backEl = document.getElementById('setting-hls-back-buffer');
  if (backEl) {
    backEl.value = localStorage.getItem('hls_back_buffer_length') || 'Infinity';
  }
  if (modal) modal.classList.add('open');
}

function onDownloadModeChanged(mode) {
  localStorage.setItem('player_download_mode', mode);
}

function onHlsBufferSettingChanged() {
  const lenEl = document.getElementById('setting-hls-max-buffer-length');
  const sizeEl = document.getElementById('setting-hls-max-buffer-size');
  const backEl = document.getElementById('setting-hls-back-buffer');

  if (lenEl) {
    const val = Math.max(30, parseInt(lenEl.value, 10) || 7200);
    lenEl.value = val;
    localStorage.setItem('hls_max_buffer_length', String(val));
  }
  if (sizeEl) {
    const val = Math.max(60, parseInt(sizeEl.value, 10) || 1024);
    sizeEl.value = val;
    localStorage.setItem('hls_max_buffer_size_mb', String(val));
  }
  if (backEl) {
    localStorage.setItem('hls_back_buffer_length', backEl.value || 'Infinity');
  }
}

function closeSettingsModal() {
  const modal = document.getElementById('settings-modal');
  if (modal) modal.classList.remove('open');
}

function onClearHistoryClicked() {
  if (confirm('Вы действительно хотите полностью очистить историю просмотров?')) {
    window.Storage.clearHistory();
    closeSettingsModal();
    const activeTab = document.querySelector('.tab-btn.active');
    if (activeTab && activeTab.textContent.includes('История')) {
      loadHistory();
    }
  }
}

function onClearFavoritesClicked() {
  if (confirm('Вы действительно хотите удалить все дорамы из избранного?')) {
    window.Storage.clearFavorites();
    closeSettingsModal();
    const activeTab = document.querySelector('.tab-btn.active');
    if (activeTab && activeTab.textContent.includes('Избранное')) {
      loadFavorites();
    }
  }
}

async function onClearCacheClicked() {
  if (confirm('Сбросить кэш приложения? Данные каталога будут загружены заново с серверов.')) {
    try {
      await window.api.clearCache();
      closeSettingsModal();
      alert('Кэш приложения успешно очищен!');
      const activeTab = document.querySelector('.tab-btn.active');
      if (activeTab) {
        activeTab.click();
      } else {
        goHome();
      }
    } catch (e) {
      alert('Ошибка при очистке кэша: ' + e.message);
    }
  }
}

// Увеличение картинок (Lightbox)
function openLightbox(imgUrl) {
  if (!imgUrl) return;
  const modal = document.getElementById('lightbox-modal');
  const img = document.getElementById('lightbox-img');
  if (modal && img) {
    img.src = imgUrl;
    modal.classList.add('open');
  }
}

function closeLightbox() {
  const modal = document.getElementById('lightbox-modal');
  if (modal) {
    modal.classList.remove('open');
  }
}

// Actor Modal
let currentActorData = null;

function openActorModal(actor) {
  currentActorData = actor;
  const modal = document.getElementById('actor-modal');
  if (!modal) return;

  document.getElementById('actor-modal-title').textContent = actor.name;
  document.getElementById('actor-modal-name').textContent = actor.name;
  const modalPhoto = document.getElementById('actor-modal-photo');
  const modalFallback = getActorFallbackSvg(actor.name);
  modalPhoto.onerror = () => {
    modalPhoto.onerror = null;
    modalPhoto.src = modalFallback;
  };
  modalPhoto.src = window.DoramaComponents.resolvePosterUrl(actor.photo) || modalFallback;
  modalPhoto.alt = actor.name;

  // Store actor link and name for fetching details
  modal.dataset.actorLink = actor.link;
  modal.dataset.actorName = actor.name;

  // Show basic info (role if available)
  if (actor.role) {
    const statsEl = document.getElementById('actor-modal-stats');
    statsEl.innerHTML = '';
    const statDiv = document.createElement('div');
    statDiv.className = 'actor-modal-stat';
    const labelSpan = document.createElement('span');
    labelSpan.className = 'actor-modal-stat-label';
    labelSpan.textContent = 'Роль в дораме:';
    const roleSpan = document.createElement('span');
    roleSpan.textContent = actor.role;
    statDiv.appendChild(labelSpan);
    statDiv.appendChild(roleSpan);
    statsEl.appendChild(statDiv);
  } else {
    document.getElementById('actor-modal-stats').innerHTML = '';
  }

  // Hide dramas section initially
  document.getElementById('actor-modal-dramas').style.display = 'none';
  document.getElementById('actor-modal-dramas-grid').innerHTML = '';

  modal.classList.add('open');
}

function closeActorModal() {
  const modal = document.getElementById('actor-modal');
  if (modal) {
    modal.classList.remove('open');
    currentActorData = null;
  }
}

async function openActorDramasFromModal() {
  const modal = document.getElementById('actor-modal');
  if (!modal) return;

  const actorLink = modal.dataset.actorLink;
  const actorName = modal.dataset.actorName;

  if (!actorLink) return;

  const btn = document.getElementById('actor-modal-view-dramas-btn');
  if (btn) {
    btn.innerText = '⏳ Загрузка...';
    btn.disabled = true;
  }

  try {
    const res = await window.api.fetchActorDramas(actorLink, currentProvider);

    if (res.success && res.items && res.items.length > 0) {
      const grid = document.getElementById('actor-modal-dramas-grid');
      grid.innerHTML = '';

      res.items.forEach((item) => {
        const card = document.createElement('div');
        card.className = 'actor-modal-drama-card';
        const img = document.createElement('img');
        img.src =
          window.DoramaComponents.resolvePosterUrl(item.poster) ||
          'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80';
        img.alt = item.title;
        img.className = 'actor-modal-drama-poster';
        img.loading = 'lazy';
        img.onerror = () => {
          img.onerror = null;
          img.src = 'https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80';
        };
        card.appendChild(img);
        const info = document.createElement('div');
        info.className = 'actor-modal-drama-info';
        const title = document.createElement('div');
        title.className = 'actor-modal-drama-title';
        title.textContent = item.title;
        info.appendChild(title);
        const meta = document.createElement('div');
        meta.className = 'actor-modal-drama-meta';
        const countryYear = document.createElement('span');
        countryYear.textContent = item.countryYear || '';
        meta.appendChild(countryYear);
        if (item.episodes) {
          const epSpan = document.createElement('span');
          epSpan.textContent = item.episodes;
          meta.appendChild(epSpan);
        }
        if (item.role) {
          const roleSpan = document.createElement('span');
          roleSpan.textContent = item.role;
          meta.appendChild(roleSpan);
        }
        if (item.status) {
          const statusSpan = document.createElement('span');
          statusSpan.textContent = item.status;
          statusSpan.style.color = '#10b981';
          meta.appendChild(statusSpan);
        }
        info.appendChild(meta);
        card.appendChild(info);
        card.onclick = () => {
          closeActorModal();
          openDorama(item.link);
        };
        grid.appendChild(card);
      });

      document.getElementById('actor-modal-dramas').style.display = 'block';

      // Update stats with actor info from the response
      if (res.actorPhoto) {
        const modalPhotoEl = document.getElementById('actor-modal-photo');
        if (modalPhotoEl) modalPhotoEl.src = window.DoramaComponents.resolvePosterUrl(res.actorPhoto);
      }
      if (res.actorName) {
        document.getElementById('actor-modal-name').textContent = res.actorName;
        document.getElementById('actor-modal-title').textContent = res.actorName;
      }
    } else {
      alert('Не удалось загрузить фильмографию актёра');
    }
  } catch (err) {
    console.error('Error fetching actor dramas:', err);
    alert('Ошибка при загрузке фильмографии');
  } finally {
    if (btn) {
      btn.innerText = '🎬 Смотреть дорамы с этим актёром';
      btn.disabled = false;
    }
  }
}

async function solveDoramyCaptcha() {
  try {
    await window.api.solveDoramyCaptcha();
    goHome();
  } catch (e) {
    console.error(e);
  }
}

async function openDoramyExternal() {
  try {
    await window.api.openExternalBrowser();
  } catch (e) {
    console.error(e);
  }
}

function renderDoramyCloudflareUI(catalogEl, message) {
  catalogEl.innerHTML = `
    <div class="empty-state">
      <h3>Требуется проверка Cloudflare</h3>
      <p>${escapeHtml(message)}</p>
      <div style="display: flex; gap: 10px; justify-content: center; margin-top: 15px; flex-wrap: wrap;">
        <button class="action-btn" style="background: #6366f1; color: white; padding: 10px 20px; border-radius: 8px; border: none; cursor: pointer; font-weight: 650;" onclick="solveDoramyCaptcha()">🛡️ Пройти проверку в окне</button>
        <button class="action-btn" style="background: #10b981; color: white; padding: 10px 20px; border-radius: 8px; border: none; cursor: pointer; font-weight: 650;" onclick="openDoramyExternal()">🌐 Открыть в Safari / Chrome</button>
      </div>
      <div style="margin-top: 18px; max-width: 520px; margin-left: auto; margin-right: auto; background: rgba(255,255,255,0.04); padding: 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.08); text-align: left;">
        <div style="font-size: 13px; color: #cbd5e1; margin-bottom: 8px;">Если проверка в окне не проходит, вставьте cookie <code>cf_clearance</code> и <code>User-Agent</code> из вашего браузера (если используете Safari/другой браузер):</div>
        <div style="display: flex; flex-direction: column; gap: 8px;">
          <input type="text" id="doramy-cookie-input" placeholder="Вставьте значение cf_clearance..." style="width: 100%; box-sizing: border-box; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.15); color: white; padding: 8px 12px; border-radius: 6px; font-size: 13px; outline: none;">
          <div style="display: flex; gap: 8px;">
            <input type="text" id="doramy-ua-input" placeholder="User-Agent браузера (по умолчанию Chrome/158.0.0.0)..." style="flex: 1; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.15); color: white; padding: 8px 12px; border-radius: 6px; font-size: 12px; outline: none;">
            <button class="action-btn" style="background: #f59e0b; color: #0f172a; padding: 8px 14px; border-radius: 6px; border: none; cursor: pointer; font-weight: 700; font-size: 13px;" onclick="applyDoramyCookie()">Применить</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

async function applyDoramyCookie() {
  const input = document.getElementById('doramy-cookie-input');
  const uaInput = document.getElementById('doramy-ua-input');
  if (!input) return;
  const val = input.value.trim();
  const uaVal = uaInput ? uaInput.value.trim() : '';
  if (!val) {
    alert('Пожалуйста, вставьте значение cookie cf_clearance');
    return;
  }
  try {
    const res = await window.api.importDoramyCookie({ cookie: val, userAgent: uaVal });
    if (res && res.success) {
      goHome();
    } else {
      alert('Ошибка: ' + (res && res.error ? res.error : 'не удалось применить cookie'));
    }
  } catch (e) {
    console.error(e);
    alert('Ошибка при применении cookie');
  }
}

// Инициализация при старте
window.addEventListener('DOMContentLoaded', async () => {
  await window.Storage.init();
  const select = document.getElementById('provider-select');
  if (select) {
    select.value = currentProvider;
  }
  initPlayer();
  loadCatalog('new');
  loadAppVersion();
  initUpdater();
});

let lastUpdateStatus = null;
let dismissedUpdateVersion = null;

function renderUpdateStatus(status) {
  if (!status) return;
  lastUpdateStatus = status;
  const textEl = document.getElementById('update-status-text');
  const installBtn = document.getElementById('install-update-btn');
  const banner = document.getElementById('update-banner');
  const bannerText = document.getElementById('update-banner-text');
  const messages = {
    unsupported: 'Автообновление доступно в установленной сборке (macOS/Windows)',
    checking: 'Идёт проверка обновлений…',
    available: `Доступна версия ${status.version || ''} — скачивание…`,
    'not-available': 'У вас последняя версия',
    downloading: `Скачивание обновления… ${status.percent ?? 0}%`,
    downloaded: `Версия ${status.version || ''} готова к установке`,
    'dev-available': `На GitHub доступна версия ${status.version || ''} (у вас ${status.currentVersion || ''}). В собранной программе она установится автоматически`,
    'dev-latest': 'У вас последняя версия',
    error: `Ошибка проверки обновлений${status.error ? `: ${status.error}` : ''}`,
  };
  if (textEl) textEl.textContent = messages[status.status] || status.status;
  const isDownloaded = status.status === 'downloaded';
  if (installBtn) installBtn.style.display = isDownloaded ? '' : 'none';
  if (banner) {
    const showBanner = isDownloaded && status.version !== dismissedUpdateVersion;
    banner.style.display = showBanner ? 'flex' : 'none';
    if (showBanner && bannerText) bannerText.textContent = messages.downloaded;
  }
}

function dismissUpdateBanner() {
  dismissedUpdateVersion = (lastUpdateStatus && lastUpdateStatus.version) || null;
  const banner = document.getElementById('update-banner');
  if (banner) banner.style.display = 'none';
}

async function onCheckUpdatesClicked() {
  try {
    const res = await window.api.checkForUpdates();
    if (res && !res.supported && res.status === 'unsupported') {
      renderUpdateStatus({ status: 'unsupported' });
    } else if (res && res.error) {
      renderUpdateStatus({ status: 'error', error: res.error });
    }
  } catch (e) {
    renderUpdateStatus({ status: 'error', error: e.message });
  }
}

async function onInstallUpdateClicked() {
  try {
    await window.api.quitAndInstallUpdate();
  } catch (e) {
    console.error('Failed to install update:', e);
  }
}

function initUpdater() {
  if (!window.api?.onUpdateStatus) return;
  window.api.onUpdateStatus(renderUpdateStatus);
  window.api
    .getUpdateStatus()
    .then((res) => renderUpdateStatus(res))
    .catch(() => {});
}

async function loadAppVersion() {
  try {
    const res = await window.api.getAppVersion();
    if (res.success && res.version) {
      const versionEl = document.getElementById('app-version');
      if (versionEl) {
        versionEl.textContent = `v${res.version} (HappyEnd Edition)`;
      }
    }
  } catch (e) {
    console.error('Failed to load app version:', e);
  }
}
