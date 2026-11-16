/* Detail page: game hero, screenshot carousel, lightbox, facts and related games. */
(function () {
  'use strict';

  const B = window.BBS;
  const DATA = window.BBS_DATA || { GAMES: [] };
  const GAMES = Array.isArray(DATA.GAMES) ? DATA.GAMES : [];
  const main = document.getElementById('main');
  if (!main) return;

  const id = new URLSearchParams(window.location.search).get('game');
  const game = GAMES.find((item) => item.id === id);

  const arrowSvg = (direction) => direction === 'left'
    ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 5 8 12l7 7"></path></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7"></path></svg>';

  const expandSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5"></path></svg>';
  const closeSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18"></path></svg>';

  /* ------------------------------------------------------------------ */
  /* Shared bits                                                        */
  /* ------------------------------------------------------------------ */

  function moreCardMarkup(item) {
    const href = `game.html?game=${encodeURIComponent(item.id)}`;
    const vars = B.styleVars(B.gameVars(item));
    return `<a class="more-card" href="${href}" style="${vars}">
      <div class="more-card-art">${B.coverArt(item, { variant: 'thumb' })}</div>
      <div class="more-card-body">
        <h3 class="more-card-title">${B.esc(item.title)}</h3>
        <p class="more-card-tagline">${B.esc(item.tagline)}</p>
        <div class="more-card-meta">
          ${B.statusPill(item, true)}
          <span>${B.esc(B.releaseLabel(item))}</span>
        </div>
      </div>
    </a>`;
  }

  function notFound() {
    B.setMeta('Game not found — Bouncebyte Studios', 'That game is not in the Bouncebyte Studios catalogue.');
    main.innerHTML = `<section class="not-found panel">
      <p class="eyebrow">404 / Not found</p>
      <h1>That game isn't in the catalogue</h1>
      <p>The link may be out of date, or the game may have been renamed. Try the full catalogue instead.</p>
      <div class="not-found-actions">
        <a class="button button-primary" href="index.html#games">Browse all games ${arrowSvg('right')}</a>
        <a class="button button-ghost" href="index.html">Back to the studio</a>
      </div>
    </section>
    ${GAMES.length ? `<section class="more-games">
      <div class="section-head">
        <div><p class="eyebrow">Keep browsing</p><h2 class="section-title">Try one of these</h2></div>
      </div>
      <div class="more-games-row">${GAMES.slice(0, 4).map(moreCardMarkup).join('')}</div>
    </section>` : ''}`;
    B.observeReveals(main);
  }

  if (!game) {
    notFound();
    return;
  }

  /* ------------------------------------------------------------------ */
  /* Game data                                                          */
  /* ------------------------------------------------------------------ */

  const status = B.statusKey(game.status);
  const isCancelled = status === 'cancelled';
  const progress = B.progressValue(game);
  const storeUrl = B.usableStoreUrl(game);
  const storeLabel = storeUrl && /itch\.io/i.test(storeUrl) ? 'View on itch.io' : 'Visit store';
  const realShots = (Array.isArray(game.shots) ? game.shots : [])
    .filter((shot) => shot && B.safeImageUrl(shot.src));
  const accentStyle = B.styleVars(B.gameVars(game));

  const progressNote = status === 'released'
    ? 'Complete'
    : status === 'cancelled'
      ? 'Work stopped'
      : 'In progress';

  const storeButton = storeUrl
    ? `<a class="button button-primary" href="${B.esc(storeUrl)}" target="_blank" rel="noopener noreferrer">${B.esc(storeLabel)} ${arrowSvg('right')}</a>`
    : '';

  document.title = `${game.title} — Bouncebyte Studios`;
  B.setMeta(document.title, game.short || game.description || `A game from Bouncebyte Studios.`);
  main.style.cssText = accentStyle;
  main.classList.toggle('is-cancelled', isCancelled);

  /* ------------------------------------------------------------------ */
  /* Screenshot markup                                                  */
  /* ------------------------------------------------------------------ */

  function slideMarkup(shot, index) {
    const src = B.safeImageUrl(shot.src);
    if (!src) return '';
    const portrait = shot.ratio === 'portrait';
    return `<figure class="carousel-slide${portrait ? ' is-portrait' : ''}" data-slide-index="${index}" aria-hidden="${index !== 0}">
      <div class="shot-backdrop" aria-hidden="true">
        ${B.patternArt(game, 'detail')}
        <img class="shot-bg-img" src="${B.esc(src)}" alt="" loading="lazy" decoding="async">
        <span class="shot-veil"></span>
      </div>
      <img class="shot-img" src="${B.esc(src)}" alt="${B.esc(game.title)} screenshot ${index + 1}"
        ${index === 0 ? '' : 'loading="lazy" '}decoding="async">
      <span class="shot-ratio-badge">${portrait ? 'Portrait' : 'Landscape'}</span>
    </figure>`;
  }

  function thumbMarkup(shot, index) {
    const src = B.safeImageUrl(shot.src);
    const portrait = shot.ratio === 'portrait';
    return `<button type="button" class="carousel-thumb${index === 0 ? ' is-active' : ''}"
        data-slide="${index}" aria-label="Show screenshot ${index + 1} of ${realShots.length}"
        aria-pressed="${index === 0}">
      <span class="carousel-thumb-art" style="${accentStyle}">
        ${B.imageMarkup(src, '', 'carousel-thumb-img', false)}
        ${portrait ? '<span class="thumb-ratio">9:16</span>' : ''}
      </span>
    </button>`;
  }

  const shotsSection = realShots.length
    ? `<section class="screenshots-section" id="screenshots" aria-labelledby="shotsHeading">
        <div class="section-head shots-head">
          <div>
            <p class="eyebrow">Visuals</p>
            <h2 class="section-title" id="shotsHeading">Screenshots</h2>
          </div>
          <div class="shots-tools">
            <span class="shot-counter" id="shotCounter" aria-live="polite">1 / ${realShots.length}</span>
            ${realShots.length > 1 ? `
              <button type="button" class="icon-button" id="shotPrev" aria-label="Previous screenshot">${arrowSvg('left')}</button>
              <button type="button" class="icon-button" id="shotNext" aria-label="Next screenshot">${arrowSvg('right')}</button>
            ` : ''}
          </div>
        </div>
        <div class="carousel" id="carousel">
          <div class="carousel-stage" id="carouselStage" tabindex="0" role="group"
              aria-roledescription="carousel" aria-label="${B.esc(game.title)} screenshots">
            <div class="carousel-track" id="carouselTrack">
              ${realShots.map(slideMarkup).join('')}
            </div>
            ${realShots.length > 1 ? `
              <button type="button" class="carousel-arrow is-prev" id="carouselPrev" aria-label="Previous screenshot">${arrowSvg('left')}</button>
              <button type="button" class="carousel-arrow is-next" id="carouselNext" aria-label="Next screenshot">${arrowSvg('right')}</button>
            ` : ''}
            <button type="button" class="expand-button" id="expandShot" aria-label="View screenshot fullscreen">${expandSvg}<span>Expand</span></button>
            <span class="carousel-hint" aria-hidden="true">Use ← → to browse · click to expand</span>
          </div>
          <div class="carousel-thumbs" id="carouselThumbs" role="group" aria-label="Screenshot thumbnails">
            ${realShots.map(thumbMarkup).join('')}
          </div>
        </div>
      </section>`
    : `<section class="screenshots-section" id="screenshots" aria-labelledby="shotsHeading">
        <div class="section-head">
          <div>
            <p class="eyebrow">Visuals</p>
            <h2 class="section-title" id="shotsHeading">Screenshots</h2>
          </div>
          <p class="section-note">The first visuals will appear here.</p>
        </div>
        <div class="empty-carousel panel">
          ${B.patternArt(game, 'slide')}
        </div>
      </section>`;

  /* ------------------------------------------------------------------ */
  /* Page markup                                                        */
  /* ------------------------------------------------------------------ */

  const factsNote = status === 'cancelled'
    ? '<p class="fact-note">This project has been cancelled.</p>'
    : status === 'released'
      ? (storeUrl ? '' : '<p class="fact-note">A store link has not been added yet.</p>')
      : '<p class="fact-note">Progress is an estimate and may change.</p>';

  main.innerHTML = `<nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="index.html">All games</a>
      <span class="crumb-sep" aria-hidden="true">/</span>
      <span aria-current="page">${B.esc(game.title)}</span>
    </nav>

    <section class="detail-hero${isCancelled ? ' is-cancelled' : ''}" aria-labelledby="gameTitle">
      <div class="detail-hero-bg" aria-hidden="true">${B.coverArt(game, { variant: 'detail', eager: true })}</div>
      <div class="detail-hero-veil" aria-hidden="true"></div>
      <div class="detail-hero-inner">
        <div class="detail-capsule" aria-hidden="true">${B.coverArt(game, { variant: 'detail', eager: true })}</div>
        <div class="detail-intro">
          <div class="detail-kicker">
            ${B.statusPill(game)}
            <span class="meta-item">${B.esc(B.releaseLabel(game))}</span>
          </div>
          <h1 class="detail-title" id="gameTitle">${B.esc(game.title)}</h1>
          <p class="detail-tagline">${B.esc(game.tagline)}</p>
          <p class="detail-short">${B.esc(game.short)}</p>
          <div class="detail-meta">
            <span class="detail-meta-item"><span class="meta-label">Platform</span>${B.esc(game.platform)}</span>
            <span class="detail-meta-item"><span class="meta-label">Genres</span>${B.esc((game.genres || []).slice(0, 2).join(' · '))}</span>
          </div>
          <div class="detail-actions">
            ${storeButton}
            <a class="button button-ghost" href="#screenshots">Jump to screenshots ${arrowSvg('right')}</a>
          </div>
        </div>
      </div>
    </section>

    ${shotsSection}

    <section class="detail-content">
      <div class="detail-about panel reveal">
        <p class="eyebrow">About the game</p>
        <h2>${B.esc(game.title)}</h2>
        <div class="detail-description">${B.paragraphs(game.description)}</div>
        <div class="detail-genres">${B.genreChips(game.genres)}</div>
      </div>

      <aside class="detail-facts panel reveal" aria-labelledby="factsHeading">
        <p class="eyebrow">At a glance</p>
        <h2 id="factsHeading">Game details</h2>
        <dl class="fact-list">
          <div class="fact-row"><dt>Status</dt><dd>${B.statusPill(game)}</dd></div>
          <div class="fact-row"><dt>Release</dt><dd>${B.esc(B.releaseLabel(game))}</dd></div>
          <div class="fact-row"><dt>Platform</dt><dd>${B.esc(game.platform)}</dd></div>
          <div class="fact-row"><dt>Developer</dt><dd>Bouncebyte Studios</dd></div>
          <div class="fact-row"><dt>Progress</dt><dd>
            <span class="fact-progress">
              <span class="progress-track" aria-hidden="true"><i style="width:${progress}%"></i></span>
              <span class="progress-value">${progress}% · ${progressNote}</span>
            </span>
          </dd></div>
        </dl>
        ${storeButton ? `<div class="fact-actions">${storeButton}</div>` : ''}
        ${factsNote}
      </aside>
    </section>

    ${GAMES.length > 1 ? `<section class="more-games reveal">
      <div class="section-head">
        <div><p class="eyebrow">Keep browsing</p><h2 class="section-title">More from the studio</h2></div>
        <a class="text-link" href="index.html#games">All games ${arrowSvg('right')}</a>
      </div>
      <div class="more-games-row">
        ${GAMES.filter((item) => item.id !== game.id).slice(0, 4).map(moreCardMarkup).join('')}
      </div>
    </section>` : ''}

    <dialog class="lightbox" id="lightbox" aria-label="${B.esc(game.title)} screenshot viewer">
      <div class="lightbox-inner">
        <button type="button" class="lightbox-close" id="lightboxClose" aria-label="Close screenshot viewer">${closeSvg}</button>
        <div class="lightbox-media">
          <img class="lightbox-img" id="lightboxImg" alt="">
        </div>
        <div class="lightbox-bar">
          ${realShots.length > 1 ? `<button type="button" class="icon-button" id="lightboxPrev" aria-label="Previous screenshot">${arrowSvg('left')}</button>` : '<span></span>'}
          <span class="lightbox-counter" id="lightboxCounter" aria-live="polite"></span>
          ${realShots.length > 1 ? `<button type="button" class="icon-button" id="lightboxNext" aria-label="Next screenshot">${arrowSvg('right')}</button>` : '<span></span>'}
        </div>
      </div>
    </dialog>`;

  B.observeReveals(main);

  /* ------------------------------------------------------------------ */
  /* Carousel + lightbox                                                */
  /* ------------------------------------------------------------------ */

  if (realShots.length) {
    const track = document.getElementById('carouselTrack');
    const stage = document.getElementById('carouselStage');
    const thumbsRoot = document.getElementById('carouselThumbs');
    const counter = document.getElementById('shotCounter');
    const prev = document.getElementById('shotPrev');
    const next = document.getElementById('shotNext');
    const overlayPrev = document.getElementById('carouselPrev');
    const overlayNext = document.getElementById('carouselNext');
    const expand = document.getElementById('expandShot');
    const slides = Array.from(main.querySelectorAll('.carousel-slide'));
    const thumbs = Array.from(main.querySelectorAll('.carousel-thumb'));

    const lightbox = document.getElementById('lightbox');
    const lightboxImg = document.getElementById('lightboxImg');
    const lightboxCounter = document.getElementById('lightboxCounter');
    const lightboxPrev = document.getElementById('lightboxPrev');
    const lightboxNext = document.getElementById('lightboxNext');
    const lightboxClose = document.getElementById('lightboxClose');

    let index = 0;
    let lastFocused = null;
    let suppressClick = false;
    let startX = null;
    let startY = null;
    const preloaded = new Set();

    function preload(indexToLoad) {
      const shot = realShots[(indexToLoad + realShots.length) % realShots.length];
      if (!shot) return;
      const src = B.safeImageUrl(shot.src);
      if (!src || preloaded.has(src)) return;
      preloaded.add(src);
      const image = new Image();
      image.decoding = 'async';
      image.src = src;
    }

    function update(indexToShow, options) {
      const opts = options || {};
      index = (indexToShow + realShots.length) % realShots.length;
      if (track) track.style.transform = `translateX(-${index * 100}%)`;
      if (counter) counter.textContent = `${index + 1} / ${realShots.length}`;
      slides.forEach((slide, slideIndex) => {
        slide.setAttribute('aria-hidden', String(slideIndex !== index));
      });
      thumbs.forEach((thumb, thumbIndex) => {
        const active = thumbIndex === index;
        thumb.classList.toggle('is-active', active);
        thumb.setAttribute('aria-pressed', String(active));
      });
      if (opts.focusThumb && thumbs[index]) {
        thumbs[index].focus({ preventScroll: true });
      }
      preload(index);
      preload(index + 1);
      preload(index - 1);
      if (lightbox && lightbox.open) syncLightbox();
    }

    function syncLightbox() {
      const shot = realShots[index];
      if (!shot || !lightboxImg || !lightboxCounter) return;
      const src = B.safeImageUrl(shot.src);
      lightboxImg.src = src || '';
      lightboxImg.alt = `${game.title} screenshot ${index + 1}`;
      lightboxCounter.textContent = `${index + 1} / ${realShots.length}`;
    }

    function openLightbox() {
      if (!lightbox) return;
      lastFocused = document.activeElement;
      syncLightbox();
      if (typeof lightbox.showModal === 'function') {
        if (!lightbox.open) lightbox.showModal();
      } else {
        lightbox.setAttribute('open', '');
      }
      if (lightboxClose) lightboxClose.focus();
    }

    function closeLightbox() {
      if (!lightbox) return;
      if (typeof lightbox.close === 'function') {
        if (lightbox.open) lightbox.close();
      } else {
        lightbox.removeAttribute('open');
      }
      if (lastFocused && typeof lastFocused.focus === 'function') {
        lastFocused.focus({ preventScroll: true });
      }
    }

    function bindNav(button, direction) {
      if (!button) return;
      button.addEventListener('click', () => update(index + direction));
    }

    bindNav(prev, -1);
    bindNav(next, 1);
    bindNav(overlayPrev, -1);
    bindNav(overlayNext, 1);
    bindNav(lightboxPrev, -1);
    bindNav(lightboxNext, 1);
    if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);

    thumbs.forEach((thumb) => {
      thumb.addEventListener('click', () => {
        const target = Number(thumb.getAttribute('data-slide'));
        if (Number.isInteger(target)) update(target);
      });
    });

    if (stage) {
      stage.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          update(index - 1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          update(index + 1);
        } else if ((event.key === 'Enter' || event.key === ' ') && !event.target.closest('button')) {
          event.preventDefault();
          openLightbox();
        }
      });

      stage.addEventListener('pointerdown', (event) => {
        if (event.target.closest('button')) return;
        startX = event.clientX;
        startY = event.clientY;
        suppressClick = false;
        if (typeof stage.setPointerCapture === 'function') {
          try { stage.setPointerCapture(event.pointerId); } catch (_) { /* ignore */ }
        }
      });

      stage.addEventListener('pointerup', (event) => {
        if (startX == null) return;
        const deltaX = event.clientX - startX;
        const deltaY = event.clientY - startY;
        startX = null;
        startY = null;
        if (typeof stage.releasePointerCapture === 'function') {
          try { stage.releasePointerCapture(event.pointerId); } catch (_) { /* ignore */ }
        }
        if (Math.abs(deltaX) > 48 && Math.abs(deltaX) > Math.abs(deltaY)) {
          update(index + (deltaX < 0 ? 1 : -1));
          suppressClick = true;
        }
      });

      stage.addEventListener('pointercancel', () => {
        startX = null;
        startY = null;
      });

      stage.addEventListener('click', (event) => {
        if (event.target.closest('button')) return;
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        openLightbox();
      });
    }

    if (expand) expand.addEventListener('click', openLightbox);

    if (lightbox) {
      lightbox.addEventListener('click', (event) => {
        if (event.target === lightbox) closeLightbox();
      });
      lightbox.addEventListener('cancel', (event) => {
        event.preventDefault();
        closeLightbox();
      });
      lightbox.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          update(index - 1);
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          update(index + 1);
        }
      });
    }

    update(0);
  }

  /* If a link with a hash was used before the JS-rendered content existed. */
  if (window.location.hash) {
    const target = document.getElementById(window.location.hash.slice(1));
    if (target) {
      window.requestAnimationFrame(() => target.scrollIntoView({ behavior: B.reducedMotion ? 'auto' : 'smooth' }));
    }
  }
})();
