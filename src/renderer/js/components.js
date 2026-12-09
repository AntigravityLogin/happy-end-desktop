// Компоненты интерфейса (карточки дорамо/сериалов)

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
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
  const card = document.createElement('div');
  card.className = 'card';

  let progressHtml = '';
  let metaHtml = `<span>HD качество</span><span style="color: #6366f1;">Смотреть</span>`;

  if (progress && progress.duration > 0) {
    const percent = Math.min(100, Math.floor((progress.currentTime / progress.duration) * 100));
    progressHtml = `
      <div class="card-progress-bar">
        <div class="card-progress-fill" style="width: ${percent}%;"></div>
      </div>
    `;
    metaHtml = `<span>${progress.episodeTitle || 'Серия'}</span><span style="color: #a855f7;">${formatTime(progress.currentTime)} / ${formatTime(progress.duration)}</span>`;
  }

  const posterSrc = resolvePosterUrl(item.poster);

  card.innerHTML = `
    <div class="card-thumb">
      <img src="${posterSrc}" alt="${item.title}" loading="lazy" onerror="this.src='https://images.unsplash.com/photo-1518791841217-8f162f1e1131?auto=format&fit=crop&w=400&q=80'">
      <div class="card-play-overlay">
        <div class="card-play-btn">
          <svg viewBox="0 0 24 24"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
        </div>
      </div>
      ${progressHtml}
    </div>
    <div class="card-body">
      <div class="card-title" title="${item.title}">${item.title}</div>
      <div class="card-meta">
        ${metaHtml}
      </div>
    </div>
  `;

  card.onclick = () => {
    if (onClickCallback) {
      onClickCallback(item, progress);
    } else {
      openDorama(item.link || item.doramaUrl, progress ? progress.episodeLink : null);
    }
  };

  return card;
}

window.DoramaComponents = {
  createCard,
  formatTime,
  resolvePosterUrl
};
