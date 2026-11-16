/* Shared helpers, theme controls, escaping and small UI utilities. */
(function () {
  'use strict';

  const BBS = window.BBS || (window.BBS = {});
  const DATA = window.BBS_DATA || { STATUS: {}, GAMES: [] };
  const STATUS = DATA.STATUS || {};
  const MOTIFS = ['stripes', 'grid', 'lava', 'dots', 'pixels', 'rings', 'void'];
  const STATUS_KEYS = ['released', 'in-development', 'planned', 'cancelled'];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------ */
  /* Escaping and validation                                            */
  /* ------------------------------------------------------------------ */

  const ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ESCAPES[char]);
  }

  function isHex(value) {
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(value || '').trim());
  }

  function safeImageUrl(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return null;
    /* Blob URLs are only produced by the admin for local upload previews. */
    if (/^blob:/i.test(raw)) return raw;
    if (/^(?:https?:)?\/\//i.test(raw)) {
      try {
        const parsed = new URL(raw, window.location.href);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return raw;
      } catch (_) { /* ignore */ }
      return null;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
    if (raw.includes('..') || raw.includes('\\')) return null;
    return raw;
  }

  function safeStoreUrl(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
      return raw;
    } catch (_) {
      return null;
    }
  }

  function isPlaceholderLink(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return false;
    try {
      const host = new URL(raw).hostname.toLowerCase();
      return host === 'example.com' || host.endsWith('.example') || host.endsWith('.example.com');
    } catch (_) {
      return false;
    }
  }

  function usableStoreUrl(game) {
    const url = safeStoreUrl(game && game.link);
    if (!url || isPlaceholderLink(url)) return null;
    return url;
  }

  /* ------------------------------------------------------------------ */
  /* Game presentation helpers                                          */
  /* ------------------------------------------------------------------ */

  function statusKey(status) {
    return STATUS_KEYS.includes(status) ? status : 'planned';
  }

  function statusLabel(status) {
    const key = statusKey(status);
    return (STATUS[key] && STATUS[key].label) || key;
  }

  function statusPill(game, small) {
    const key = statusKey(game && game.status);
    return `<span class="status-pill st-${esc(key)}${small ? ' is-small' : ''}">` +
      `<span class="status-dot" aria-hidden="true"></span>${esc(statusLabel(key))}</span>`;
  }

  function releaseLabel(game) {
    if (!game) return '';
    const key = statusKey(game.status);
    if (key === 'cancelled') return 'Cancelled';
    const date = String(game.releaseDate == null ? '' : game.releaseDate).trim() || 'TBD';
    return key === 'released' ? `Released · ${date}` : `Planned · ${date}`;
  }

  function progressValue(game) {
    const number = Number(game && game.progress);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.min(100, Math.round(number)));
  }

  function accentColour(game) {
    return isHex(game && game.accent) ? game.accent : '#66c0f4';
  }

  function deepColour(game) {
    return isHex(game && game.accentDeep) ? game.accentDeep : '#102a3a';
  }

  function hexToRgba(hex, alpha) {
    let value = String(hex || '').replace('#', '');
    if (value.length === 3) value = value.split('').map((part) => part + part).join('');
    if (!/^[0-9a-f]{6}$/i.test(value)) return `rgba(102, 192, 244, ${alpha})`;
    const number = parseInt(value, 16);
    return `rgba(${(number >> 16) & 255}, ${(number >> 8) & 255}, ${number & 255}, ${alpha})`;
  }

  function gameVars(game) {
    const accent = accentColour(game);
    const deep = deepColour(game);
    return {
      '--game-accent': accent,
      '--game-deep': deep,
      '--game-soft': hexToRgba(accent, 0.16),
      '--game-line': hexToRgba(accent, 0.48),
      '--game-faint': hexToRgba(accent, 0.1),
    };
  }

  function styleVars(vars) {
    return Object.keys(vars || {}).map((key) => `${key}:${vars[key]}`).join(';');
  }

  function motifName(game) {
    return MOTIFS.includes(game && game.motif) ? game.motif : 'grid';
  }

  function firstShot(game) {
    const shots = Array.isArray(game && game.shots) ? game.shots : [];
    return shots.find((shot) => shot && safeImageUrl(shot.src)) || null;
  }

  function initialOf(game) {
    const title = String((game && game.title) || '?').trim();
    const match = title.match(/[a-z0-9]/i);
    return (match ? match[0] : '?').toUpperCase();
  }

  function patternArt(game, variant) {
    const kind = variant === 'hero' || variant === 'detail' || variant === 'slide' || variant === 'thumb'
      ? variant
      : 'card';
    const title = esc((game && game.title) || 'Untitled');
    const sub = kind === 'slide' ? '<em>Screenshots coming soon</em>' : '';
    return `<div class="pattern motif-${esc(motifName(game))} pattern-${esc(kind)}" ` +
      `style="${esc(styleVars(gameVars(game)))}" aria-hidden="true">` +
      `<span class="pattern-glow"></span>` +
      `<span class="pattern-mark">${esc(initialOf(game))}</span>` +
      `<span class="pattern-brand">Bouncebyte Studios</span>` +
      (sub ? `<span class="pattern-copy"><strong>${title}</strong>${sub}</span>` : '') +
      `</div>`;
  }

  function imageMarkup(src, alt, className, eager) {
    const safe = safeImageUrl(src);
    if (!safe) return '';
    return `<img class="${esc(className || '')}" src="${esc(safe)}" alt="${esc(alt || '')}" ` +
      `${eager ? '' : 'loading="lazy" '}decoding="async">`;
  }

  function coverArt(game, options) {
    const opts = options || {};
    const shot = firstShot(game);
    const variant = opts.variant || 'card';
    const alt = opts.alt == null ? '' : opts.alt;
    return `<div class="art art-${esc(variant)}${opts.className ? ' ' + esc(opts.className) : ''}" aria-hidden="true">` +
      patternArt(game, variant) +
      (shot ? imageMarkup(shot.src, alt, 'art-img', !!opts.eager) : '') +
      `</div>`;
  }

  function paragraphs(text) {
    return String(text == null ? '' : text)
      .split(/\n{2,}/)
      .map((part) => `<p>${esc(part.trim()).replace(/\n/g, '<br>')}</p>`)
      .join('');
  }

  function genreChips(genres) {
    return (Array.isArray(genres) ? genres : [])
      .filter(Boolean)
      .map((genre) => `<span class="genre-chip">${esc(genre)}</span>`)
      .join('');
  }

  function gameDate(game) {
    return releaseLabel(game);
  }

  function plural(count, word) {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
  }

  function slugify(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
  }

  function statusCounts(games) {
    const counts = { all: Array.isArray(games) ? games.length : 0, released: 0, 'in-development': 0, planned: 0, cancelled: 0 };
    (Array.isArray(games) ? games : []).forEach((game) => {
      const key = statusKey(game.status);
      counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  }

  /* ------------------------------------------------------------------ */
  /* Theme controls                                                     */
  /* ------------------------------------------------------------------ */

  const THEME_ICONS = {
    system: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="12" rx="1.6"></rect><path d="M8 20h8M12 16v4"></path></svg>',
    light: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2.3M12 19.7V22M2 12h2.3M19.7 12H22M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M19.1 4.9l-1.6 1.6M6.5 17.5l-1.6 1.6"></path></svg>',
    dark: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.2 14.2A8.5 8.5 0 0 1 9.8 3.8 8.5 8.5 0 1 0 20.2 14.2Z"></path></svg>',
  };

  const THEME_LABELS = {
    system: 'Use system theme',
    light: 'Use light theme',
    dark: 'Use dark theme',
  };

  function mountThemeControls() {
    const slots = Array.from(document.querySelectorAll('[data-theme-control]'));
    slots.forEach((slot) => {
      if (slot.querySelector('.theme-switch')) return;
      slot.innerHTML = `<div class="theme-switch" role="group" aria-label="Colour theme">` +
        ['system', 'light', 'dark'].map((choice) =>
          `<button type="button" class="theme-choice" data-theme-choice="${choice}" ` +
          `aria-label="${THEME_LABELS[choice]}" title="${THEME_LABELS[choice]}" aria-pressed="false">` +
          `${THEME_ICONS[choice]}<span class="sr-only">${THEME_LABELS[choice]}</span></button>`
        ).join('') +
        `</div>`;
    });
    syncThemeControls();
  }

  function syncThemeControls() {
    const choice = (window.BBSTheme && window.BBSTheme.choice) || 'system';
    document.querySelectorAll('button[data-theme-choice]').forEach((button) => {
      const active = button.getAttribute('data-theme-choice') === choice;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-theme-control]').forEach((slot) => {
      slot.setAttribute('data-current-theme', choice);
    });
  }

  document.addEventListener('click', (event) => {
    const target = event.target.closest('button[data-theme-choice]');
    if (!target) return;
    if (window.BBSTheme) window.BBSTheme.set(target.getAttribute('data-theme-choice'));
  });

  /* ------------------------------------------------------------------ */
  /* Reveal, images, header, metadata                                   */
  /* ------------------------------------------------------------------ */

  let revealObserver = null;

  function initReveal() {
    if (reducedMotion || !('IntersectionObserver' in window)) {
      document.querySelectorAll('.reveal').forEach((element) => element.classList.add('in'));
      return;
    }
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in');
        revealObserver.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -36px' });
    observeReveals(document);
  }

  function observeReveals(root) {
    const scope = root || document;
    const elements = Array.from(scope.querySelectorAll('.reveal:not(.in)'));
    if (!revealObserver) {
      elements.forEach((element) => element.classList.add('in'));
      return;
    }
    elements.forEach((element) => revealObserver.observe(element));
  }

  function initImageFallback() {
    document.addEventListener('error', (event) => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement)) return;
      image.classList.add('is-broken');
      image.setAttribute('aria-hidden', 'true');
      const holder = image.closest('.art, .shot-media, .carousel-slide, .carousel-thumb, .more-card-art, .hero-side-thumb, .shot-editor-art, .lightbox');
      if (holder) holder.classList.add('has-broken-image');
    }, true);
  }

  function initHeaderScroll() {
    const header = document.querySelector('.site-header');
    if (!header) return;
    const update = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
    update();
    window.addEventListener('scroll', update, { passive: true });
  }

  function setYear() {
    document.querySelectorAll('[data-year]').forEach((element) => {
      element.textContent = String(new Date().getFullYear());
    });
  }

  function setMeta(title, description) {
    if (title) document.title = title;
    if (!description) return;

    const updates = [
      ['meta[name="description"]', description],
      ['meta[property="og:title"]', title || document.title],
      ['meta[property="og:description"]', description],
      ['meta[name="twitter:title"]', title || document.title],
      ['meta[name="twitter:description"]', description],
    ];
    updates.forEach(([selector, value]) => {
      const meta = document.querySelector(selector);
      if (meta) meta.setAttribute('content', value);
    });
  }

  function init() {
    mountThemeControls();
    initImageFallback();
    initReveal();
    initHeaderScroll();
    setYear();
  }

  /* This file is loaded at the end of <body>, so the document shell exists. */
  init();

  Object.assign(BBS, {
    esc,
    isHex,
    safeImageUrl,
    safeStoreUrl,
    isPlaceholderLink,
    usableStoreUrl,
    statusKey,
    statusLabel,
    statusPill,
    releaseLabel,
    gameDate,
    progressValue,
    accentColour,
    deepColour,
    hexToRgba,
    gameVars,
    styleVars,
    motifName,
    firstShot,
    initialOf,
    patternArt,
    imageMarkup,
    coverArt,
    paragraphs,
    genreChips,
    plural,
    slugify,
    statusCounts,
    syncThemeControls,
    observeReveals,
    setMeta,
    reducedMotion,
    motifs: MOTIFS.slice(),
    statusKeys: STATUS_KEYS.slice(),
  });
})();
