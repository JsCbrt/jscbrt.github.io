/* Landing page: featured upcoming rotator, status filters and game grid. */
(function () {
  'use strict';

  const B = window.BBS;
  const DATA = window.BBS_DATA || { GAMES: [] };
  const GAMES = Array.isArray(DATA.GAMES) ? DATA.GAMES : [];
  const heroGames = GAMES.filter((game) =>
    game.status === 'in-development' || game.status === 'planned'
  );

  const heroRoot = document.getElementById('hero');
  const heroNote = document.getElementById('heroNote');
  const filtersRoot = document.getElementById('filters');
  const grid = document.getElementById('grid');
  const gridCount = document.getElementById('gridCount');
  const gridEmpty = document.getElementById('gridEmpty');

  const arrowSvg = (direction) => direction === 'left'
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5 8 12l7 7"></path></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7"></path></svg>';

  /* ================================================================== */
  /* Featured upcoming hero                                             */
  /* ================================================================== */

  let heroIndex = 0;
  let heroPaused = B.reducedMotion;
  let heroHovered = false;
  let heroFocused = false;
  let heroTimer = null;

  function heroMarkup(game, index) {
    const accentStyle = B.styleVars(B.gameVars(game));
    const status = B.statusKey(game.status);
    const progress = B.progressValue(game);
    const href = `game.html?game=${encodeURIComponent(game.id)}`;
    const tagline = game.tagline ? `<p class="hero-tagline">${B.esc(game.tagline)}</p>` : '';
    const short = game.short ? `<p class="hero-short">${B.esc(game.short)}</p>` : '';
    const progressMarkup = status === 'released' || status === 'cancelled'
      ? ''
      : `<div class="hero-progress">
           <div class="progress-track" aria-hidden="true"><i style="width:${progress}%"></i></div>
           <span class="progress-value">${progress}% complete</span>
         </div>`;

    return `<article class="hero-feature${heroPaused ? ' is-paused' : ''}" id="heroFeature"
        style="${accentStyle}" role="group" aria-roledescription="carousel" aria-label="Featured upcoming games">
      <div class="hero-media" id="heroMedia">${B.coverArt(game, { variant: 'hero', eager: true })}</div>
      <div class="hero-veil" aria-hidden="true"></div>

      <div class="hero-topline">
        <span class="hero-feature-label">Featured upcoming</span>
        <span class="hero-count">${String(index + 1).padStart(2, '0')} <span>/</span> ${String(heroGames.length).padStart(2, '0')}</span>
      </div>

      <div class="hero-body" id="heroBody">
        <p class="eyebrow">${status === 'in-development' ? 'In development' : 'On the horizon'}</p>
        <h3 class="hero-title"><a href="${href}">${B.esc(game.title)}</a></h3>
        ${tagline}
        ${short}
        <div class="hero-meta">
          ${B.statusPill(game)}
          <span class="meta-item">${B.esc(B.releaseLabel(game))}</span>
          <span class="meta-item">${B.esc(game.platform)}</span>
        </div>
        ${progressMarkup}
        <a class="button button-primary" href="${href}">View game ${arrowSvg('right')}</a>
      </div>

      <div class="hero-controls" aria-label="Featured game controls">
        <button type="button" class="icon-button hero-arrow" id="heroPrev" aria-label="Previous featured game">${arrowSvg('left')}</button>
        <button type="button" class="icon-button hero-arrow" id="heroNext" aria-label="Next featured game">${arrowSvg('right')}</button>
        <button type="button" class="icon-button hero-pause" id="heroPause"
          aria-label="${heroPaused ? 'Resume automatic rotation' : 'Pause automatic rotation'}"
          aria-pressed="${heroPaused}">
          ${heroPaused
            ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m8 5 11 7-11 7Z"></path></svg>'
            : '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14M16 5v14"></path></svg>'}
        </button>
      </div>

      <div class="hero-dots" role="group" aria-label="Choose a featured game" id="heroDots">
        ${heroGames.map((item, dotIndex) => `<button type="button"
          class="hero-dot${dotIndex === index ? ' is-active' : ''}"
          data-hero-index="${dotIndex}"
          aria-label="${B.esc(item.title)}"
          aria-pressed="${dotIndex === index}"></button>`).join('')}
      </div>
    </article>`;
  }

  function sideItemMarkup(game, index) {
    const shot = B.firstShot(game);
    const vars = B.styleVars(B.gameVars(game));
    const progress = B.progressValue(game);
    const thumb = shot
      ? `<span class="hero-side-thumb">${B.imageMarkup(shot.src, '', 'hero-side-img', false)}</span>`
      : `<span class="hero-side-thumb is-pattern" style="${vars}"><span>${B.esc(B.initialOf(game))}</span></span>`;
    return `<button type="button" class="hero-side-item${index === heroIndex ? ' is-active' : ''}"
        data-hero-index="${index}" aria-pressed="${index === heroIndex}" style="${vars}">
      ${thumb}
      <span class="hero-side-copy">
        <span class="hero-side-title">${B.esc(game.title)}</span>
        <span class="hero-side-meta">${B.statusPill(game, true)}<span>${B.esc(B.releaseLabel(game))}</span></span>
        <span class="hero-side-track" aria-hidden="true"><i style="width:${progress}%"></i></span>
      </span>
      <span class="hero-side-percent">${progress}%</span>
    </button>`;
  }

  function renderHero() {
    if (!heroGames.length) {
      const placeholder = {
        title: 'Bouncebyte Studios',
        accent: '#66c0f4',
        accentDeep: '#102a3a',
        motif: 'grid',
      };
      heroRoot.innerHTML = `<div class="hero-empty panel reveal">
        <div class="hero-empty-art">${B.patternArt(placeholder, 'hero')}</div>
        <div class="hero-empty-copy">
          <p class="eyebrow">Quiet for now</p>
          <h3>Nothing in the lab yet</h3>
          <p>New projects will appear here as soon as they are planned or in development.</p>
          <a class="button button-ghost" href="#games">Browse released games ${arrowSvg('right')}</a>
        </div>
      </div>`;
      if (heroNote) heroNote.textContent = 'New projects will appear here when work begins.';
      B.observeReveals(heroRoot);
      return;
    }

    const game = heroGames[heroIndex] || heroGames[0];
    heroRoot.innerHTML = `<div class="hero-feature-wrap reveal">
      ${heroMarkup(game, heroIndex)}
      <aside class="hero-side panel" aria-label="All upcoming games">
        <div class="hero-side-head">
          <div>
            <p class="eyebrow">Keep an eye on</p>
            <h3>Upcoming &amp; in progress</h3>
          </div>
          <span class="hero-side-count">${B.plural(heroGames.length, 'game')}</span>
        </div>
        <div class="hero-side-list" id="heroList">
          ${heroGames.map(sideItemMarkup).join('')}
        </div>
        <p class="hero-side-foot">Pick a game to feature it in the spotlight.</p>
      </aside>
    </div>`;

    if (heroNote) {
      heroNote.textContent = `${B.plural(heroGames.length, 'game')} planned or currently in development.`;
    }

    wireHero();
    B.observeReveals(heroRoot);
    syncHeroTimer();
    scrollActiveSideItem();
  }

  function updateHero(index, options) {
    if (!heroGames.length) return;
    const opts = options || {};
    heroIndex = (index + heroGames.length) % heroGames.length;
    const game = heroGames[heroIndex];

    const feature = document.getElementById('heroFeature');
    const media = document.getElementById('heroMedia');
    const body = document.getElementById('heroBody');

    if (!feature || !media || !body) {
      renderHero();
      return;
    }

    feature.style.cssText = B.styleVars(B.gameVars(game));
    media.innerHTML = B.coverArt(game, { variant: 'hero', eager: true });

    const status = B.statusKey(game.status);
    const progress = B.progressValue(game);
    const href = `game.html?game=${encodeURIComponent(game.id)}`;
    body.innerHTML = `<p class="eyebrow">${status === 'in-development' ? 'In development' : 'On the horizon'}</p>
      <h3 class="hero-title"><a href="${href}">${B.esc(game.title)}</a></h3>
      ${game.tagline ? `<p class="hero-tagline">${B.esc(game.tagline)}</p>` : ''}
      ${game.short ? `<p class="hero-short">${B.esc(game.short)}</p>` : ''}
      <div class="hero-meta">
        ${B.statusPill(game)}
        <span class="meta-item">${B.esc(B.releaseLabel(game))}</span>
        <span class="meta-item">${B.esc(game.platform)}</span>
      </div>
      ${status === 'released' || status === 'cancelled' ? '' : `<div class="hero-progress">
        <div class="progress-track" aria-hidden="true"><i style="width:${progress}%"></i></div>
        <span class="progress-value">${progress}% complete</span>
      </div>`}
      <a class="button button-primary" href="${href}">View game ${arrowSvg('right')}</a>`;

    const count = feature.querySelector('.hero-count');
    if (count) {
      count.innerHTML = `${String(heroIndex + 1).padStart(2, '0')} <span>/</span> ${String(heroGames.length).padStart(2, '0')}`;
    }

    feature.querySelectorAll('.hero-dot').forEach((dot, dotIndex) => {
      const active = dotIndex === heroIndex;
      dot.classList.toggle('is-active', active);
      dot.setAttribute('aria-pressed', String(active));
    });

    document.querySelectorAll('.hero-side-item').forEach((item, itemIndex) => {
      const active = itemIndex === heroIndex;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', String(active));
    });

    if (opts.animate !== false) {
      media.classList.remove('is-entering');
      body.classList.remove('is-entering');
      void media.offsetWidth;
      media.classList.add('is-entering');
      body.classList.add('is-entering');
    }

    scrollActiveSideItem();
    syncHeroTimer();
  }

  function scrollActiveSideItem() {
    const list = document.getElementById('heroList');
    if (!list) return;
    const active = list.querySelector('.hero-side-item.is-active');
    if (!active) return;

    if (getComputedStyle(list).flexDirection === 'row') {
      const left = active.offsetLeft;
      const right = left + active.offsetWidth;
      if (left < list.scrollLeft) {
        list.scrollLeft = left - 8;
      } else if (right > list.scrollLeft + list.clientWidth) {
        list.scrollLeft = right - list.clientWidth + 8;
      }
      return;
    }

    const top = active.offsetTop;
    const bottom = top + active.offsetHeight;
    if (top < list.scrollTop) {
      list.scrollTop = top - 8;
    } else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom - list.clientHeight + 8;
    }
  }

  function sideIndexFromEvent(event) {
    const target = event.target.closest('[data-hero-index]');
    if (!target) return null;
    const index = Number(target.getAttribute('data-hero-index'));
    return Number.isInteger(index) ? index : null;
  }

  function wireHero() {
    const prev = document.getElementById('heroPrev');
    const next = document.getElementById('heroNext');
    const pause = document.getElementById('heroPause');
    const dots = document.getElementById('heroDots');
    const list = document.getElementById('heroList');
    const feature = document.getElementById('heroFeature');

    if (prev) prev.addEventListener('click', () => {
      updateHero(heroIndex - 1);
      syncHeroTimer();
    });
    if (next) next.addEventListener('click', () => {
      updateHero(heroIndex + 1);
      syncHeroTimer();
    });
    if (pause) pause.addEventListener('click', () => {
      heroPaused = !heroPaused;
      pause.setAttribute('aria-pressed', String(heroPaused));
      pause.setAttribute('aria-label', heroPaused ? 'Resume automatic rotation' : 'Pause automatic rotation');
      pause.innerHTML = heroPaused
        ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m8 5 11 7-11 7Z"></path></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14M16 5v14"></path></svg>';
      if (feature) feature.classList.toggle('is-paused', heroPaused);
      syncHeroTimer();
    });
    if (dots) dots.addEventListener('click', (event) => {
      const index = sideIndexFromEvent(event);
      if (index == null) return;
      updateHero(index);
      syncHeroTimer();
    });
    if (list) list.addEventListener('click', (event) => {
      const index = sideIndexFromEvent(event);
      if (index == null) return;
      updateHero(index);
      syncHeroTimer();
    });
    if (feature) feature.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.target.closest('button, a')) return;
      event.preventDefault();
      updateHero(heroIndex + (event.key === 'ArrowLeft' ? -1 : 1));
      syncHeroTimer();
    });
  }

  function canAutoRotate() {
    /* Reduced-motion visitors start paused; pressing play is an explicit opt-in. */
    return heroGames.length > 1 && !heroPaused && !heroHovered && !heroFocused && !document.hidden;
  }

  function syncHeroTimer() {
    if (heroTimer) {
      clearInterval(heroTimer);
      heroTimer = null;
    }
    if (!canAutoRotate()) return;
    heroTimer = setInterval(() => {
      updateHero(heroIndex + 1, { animate: true });
    }, 7000);
  }

  if (heroRoot) {
    heroRoot.addEventListener('mouseenter', () => {
      heroHovered = true;
      syncHeroTimer();
    });
    heroRoot.addEventListener('mouseleave', () => {
      heroHovered = false;
      syncHeroTimer();
    });
    heroRoot.addEventListener('focusin', () => {
      heroFocused = true;
      syncHeroTimer();
    });
    heroRoot.addEventListener('focusout', (event) => {
      if (heroRoot.contains(event.relatedTarget)) return;
      heroFocused = false;
      syncHeroTimer();
    });
    document.addEventListener('visibilitychange', syncHeroTimer);
  }

  /* ================================================================== */
  /* Status filters                                                     */
  /* ================================================================== */

  const FILTERS = [
    { key: 'all', label: 'All games' },
    { key: 'released', label: 'Released' },
    { key: 'in-development', label: 'In Development' },
    { key: 'planned', label: 'Planned' },
    { key: 'cancelled', label: 'Cancelled' },
  ];

  let activeFilter = 'all';

  function renderFilters() {
    if (!filtersRoot) return;
    const counts = B.statusCounts(GAMES);
    filtersRoot.innerHTML = FILTERS.map((filter) => {
      const count = counts[filter.key] || 0;
      const active = filter.key === activeFilter;
      const keyClass = filter.key === 'all' ? 'st-all' : `st-${filter.key}`;
      return `<button type="button" class="filter-button ${keyClass}${active ? ' is-active' : ''}"
        data-filter="${filter.key}" aria-pressed="${active}">
        <span class="filter-dot" aria-hidden="true"></span>${B.esc(filter.label)}
        <span class="filter-count">${count}</span>
      </button>`;
    }).join('');

    filtersRoot.querySelectorAll('[data-filter]').forEach((button) => {
      button.addEventListener('click', () => {
        const next = button.getAttribute('data-filter');
        if (!next || next === activeFilter) return;
        activeFilter = next;
        /* Update in place so keyboard focus stays on the chosen filter. */
        filtersRoot.querySelectorAll('[data-filter]').forEach((candidate) => {
          const active = candidate.getAttribute('data-filter') === next;
          candidate.classList.toggle('is-active', active);
          candidate.setAttribute('aria-pressed', String(active));
        });
        renderGrid();
      });
    });
  }

  /* ================================================================== */
  /* Game grid                                                          */
  /* ================================================================== */

  function cardMarkup(game, index) {
    const status = B.statusKey(game.status);
    const progress = B.progressValue(game);
    const href = `game.html?game=${encodeURIComponent(game.id)}`;
    const vars = B.styleVars(B.gameVars(game));
    const showProgress = status === 'in-development' || status === 'planned';
    return `<a class="game-card reveal${status === 'cancelled' ? ' is-cancelled' : ''}"
        href="${href}" data-status="${B.esc(status)}"
        style="${vars};--reveal-delay:${Math.min(index, 8) * 45}ms">
      <div class="game-card-media">
        ${B.coverArt(game, { variant: 'card' })}
        <div class="game-card-shade" aria-hidden="true"></div>
        <div class="game-card-badges">
          ${B.statusPill(game, true)}
          <span class="platform-badge">${B.esc(game.platform)}</span>
        </div>
        <span class="game-card-hint">View game ${arrowSvg('right')}</span>
      </div>
      <div class="game-card-body">
        <div class="game-card-heading">
          <h3 class="game-card-title">${B.esc(game.title)}</h3>
          <span class="game-card-index">${String(index + 1).padStart(2, '0')}</span>
        </div>
        <p class="game-card-tagline">${B.esc(game.tagline)}</p>
        <p class="game-card-short">${B.esc(game.short)}</p>
        <div class="game-card-genres">${B.genreChips(game.genres)}</div>
        ${showProgress ? `<div class="card-progress">
          <span class="progress-track" aria-hidden="true"><i style="width:${progress}%"></i></span>
          <span class="progress-value">${progress}%</span>
        </div>` : ''}
        <div class="game-card-footer">
          <span class="release-label">${B.esc(B.releaseLabel(game))}</span>
          <span class="card-detail-link">Details ${arrowSvg('right')}</span>
        </div>
      </div>
    </a>`;
  }

  function renderGrid() {
    if (!grid) return;
    const list = activeFilter === 'all'
      ? GAMES
      : GAMES.filter((game) => B.statusKey(game.status) === activeFilter);

    grid.innerHTML = list.map((game, index) => cardMarkup(game, GAMES.indexOf(game))).join('');
    if (gridCount) {
      gridCount.textContent = list.length === GAMES.length && activeFilter === 'all'
        ? `${B.plural(list.length, 'game')} in the catalogue`
        : `${B.plural(list.length, 'game')} shown`;
    }
    if (gridEmpty) gridEmpty.hidden = list.length > 0;
    B.observeReveals(grid);
  }

  /* ================================================================== */

  renderHero();
  renderFilters();
  renderGrid();
})();
