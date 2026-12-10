// Компоненты интерфейса (карточки дорамо/сериалов)

// Единственное определение formatTime/createCard в приложении (раньше дублировалось в app.js).
function formatTime(seconds) {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function resolvePosterUrl(rawUrl) {
  if (!rawUrl) return '';
  if ((rawUrl.includes('doramy.club') || rawUrl.includes('kinogo.ec')) && !rawUrl.startsWith('cfimg://')) {
    return `cfimg://proxy?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}

function createCard(item, progress = null, onClickCallback = null) {
  const posterSrc = resolvePosterUrl(item.poster);
  const safeTitle = escapeHtml(item.title);
  let progressHtml = '';
  let metaHtml = `<span>HD качество</span><span style="color: #6366f1;">Смотреть</span>`;

  if (progress && progress.duration > 0) {
    const percent = Math.min(100, Math.floor((progress.currentTime / progress.duration) * 100));
    progressHtml = `
      <div class="card-progress-bar">
        <div class="card-progress-fill" style="width: ${percent}%;"></div>
      </div>
    `;
    metaHtml = `<span>${escapeHtml(progress.episodeTitle || 'Серия')}</span><span style="color: #a855f7;">${formatTime(progress.currentTime)} / ${formatTime(progress.duration)}</span>`;
  }

  const card = document.createElement('div');
  card.className = 'card';

  const safePosterSrc = escapeHtml(posterSrc);

  card.innerHTML = `
    <div class="card-thumb">
      <img src="${safePosterSrc}" alt="${safeTitle}" loading="lazy" onerror="this.src='https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80'">
      <div class="card-play-overlay">
        <div class="card-play-btn">
          <svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
        </div>
      </div>
      ${progressHtml}
    </div>
    <div class="card-body">
      <div class="card-title" title="${safeTitle}">${safeTitle}</div>
      <div class="card-meta">
        ${metaHtml}
      </div>
    </div>
  `;

  card.onclick = () => {
    if (onClickCallback) {
      onClickCallback(item, progress);
    } else {
      // providerId хранится в самом элементе — детали откроет нужный провайдер без угадывания по URL
      openDorama(item.link || item.doramaUrl, progress ? progress.episodeLink : null, item.providerId || null);
    }
  };

  return card;
}

if (typeof window !== 'undefined') {
  window.DoramaComponents = {
    createCard,
    formatTime,
    resolvePosterUrl,
  };
}

// Для node:test в обычном Node (без DOM доступны чистые функции)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createCard, formatTime, resolvePosterUrl };
}
