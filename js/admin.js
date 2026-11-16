/* Studio manager: local draft editing + GitHub Contents/Git Data publishing. */
(function () {
  'use strict';

  const B = window.BBS;
  const DATA = window.BBS_DATA || {};
  const STATUS = DATA.STATUS || {};
  const STATUS_KEYS = Object.keys(STATUS);
  const MOTIFS = B.motifs.slice();
  const TOKEN_KEY = 'bbs.admin.token';
  const SETTINGS_KEY = 'bbs.admin.settings';
  const API_ROOT = 'https://api.github.com';
  const DEFAULT_SETTINGS = { owner: 'JsCbrt', repo: 'jscbrt.github.io', branch: 'master' };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const closeSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18"></path></svg>';
  const arrowSvg = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7"></path></svg>';

  const editor = $('#editor');
  const gameList = $('#gameList');
  const notice = $('#adminNotice');
  const toastEl = $('#toast');
  const publishButton = $('#publishButton');
  const publishDialog = $('#publishDialog');
  const publishDialogBody = $('#publishDialogBody');

  let replaceInput = null;
  const autoIds = new WeakSet();

  const state = {
    games: [],
    selectedKey: null,
    dirty: false,
    hasPublished: false,
    lastCommit: '',
    token: readSession(TOKEN_KEY) || '',
    settings: loadSettings(),
    connection: {
      status: 'disconnected',
      login: '',
      message: '',
      remoteSha: null,
      remoteText: null,
      repoKey: '',
    },
    pending: new Map(),
    replacingIndex: null,
    optimiseUploads: true,
    search: '',
    localDataText: '',
    busy: false,
    keyCounter: 0,
    toastTimer: null,
  };

  /* ------------------------------------------------------------------ */
  /* Storage and small helpers                                          */
  /* ------------------------------------------------------------------ */

  class ApiError extends Error {
    constructor(message, status, details) {
      super(message);
      this.name = 'ApiError';
      this.status = status || 0;
      this.details = details || null;
    }
  }

  function readSession(key) {
    try { return sessionStorage.getItem(key); } catch (_) { return null; }
  }

  function writeSession(key, value) {
    try { sessionStorage.setItem(key, value); } catch (_) { /* ignore */ }
  }

  function removeSession(key) {
    try { sessionStorage.removeItem(key); } catch (_) { /* ignore */ }
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS };
      return {
        owner: String(parsed.owner || DEFAULT_SETTINGS.owner),
        repo: String(parsed.repo || DEFAULT_SETTINGS.repo),
        branch: String(parsed.branch || DEFAULT_SETTINGS.branch),
      };
    } catch (_) {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings)); } catch (_) { /* ignore */ }
  }

  function deepClone(value) {
    if (value == null) return value;
    return JSON.parse(JSON.stringify(value));
  }

  function clampProgress(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.min(100, Math.round(number)));
  }

  function normaliseText(value) {
    return String(value == null ? '' : value).replace(/\r\n/g, '\n');
  }

  function nextKey() {
    state.keyCounter += 1;
    return `g${state.keyCounter}`;
  }

  function isValidId(value) {
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(value || '').trim());
  }

  function uniqueId(base, ignoreGame) {
    const root = B.slugify(base) || 'game';
    let candidate = root;
    let suffix = 2;
    while (state.games.some((game) => game !== ignoreGame && String(game.id).trim() === candidate)) {
      candidate = `${root}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  function formatBytes(bytes) {
    const number = Number(bytes) || 0;
    if (number < 1024) return `${number} B`;
    if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KB`;
    return `${(number / (1024 * 1024)).toFixed(1)} MB`;
  }

  function shortPath(value) {
    const path = String(value || '');
    if (path.length <= 44) return path;
    return `${path.slice(0, 19)}…${path.slice(-20)}`;
  }

  function normaliseShot(raw) {
    if (!raw || !raw.src) return null;
    const src = String(raw.src).trim();
    if (!B.safeImageUrl(src) || src.startsWith('blob:')) return null;
    return {
      src,
      ratio: raw.ratio === 'portrait' ? 'portrait' : 'landscape',
    };
  }

  function normaliseGame(raw) {
    const game = deepClone(raw && typeof raw === 'object' ? raw : {});
    Object.keys(game).forEach((key) => {
      if (key.charAt(0) === '_') delete game[key];
    });

    game.title = String(game.title == null ? 'Untitled game' : game.title);
    game.id = String(game.id == null ? '' : game.id).trim();
    game.tagline = String(game.tagline == null ? '' : game.tagline);
    game.short = String(game.short == null ? '' : game.short);
    game.description = String(game.description == null ? '' : game.description);
    game.platform = String(game.platform == null ? '' : game.platform);
    game.status = STATUS_KEYS.includes(game.status) ? game.status : 'planned';
    game.releaseDate = game.releaseDate == null ? '' : String(game.releaseDate);
    game.progress = clampProgress(game.progress);
    game.link = game.link == null || game.link === '' ? null : String(game.link);
    game.accent = B.isHex(game.accent) ? game.accent : '#66c0f4';
    game.accentDeep = B.isHex(game.accentDeep) ? game.accentDeep : '#102a3a';
    game.motif = MOTIFS.includes(game.motif) ? game.motif : 'grid';
    game.genres = Array.isArray(game.genres)
      ? game.genres.map((genre) => String(genre).trim()).filter(Boolean)
      : [];
    game.shots = (Array.isArray(game.shots) ? game.shots : [])
      .map(normaliseShot)
      .filter(Boolean);
    return game;
  }

  function stripGame(game) {
    const clean = {};
    Object.keys(game).forEach((key) => {
      if (key.charAt(0) !== '_') clean[key] = game[key];
    });

    clean.id = String(game.id == null ? '' : game.id).trim();
    clean.title = String(game.title == null ? '' : game.title).trim();
    clean.tagline = String(game.tagline == null ? '' : game.tagline).trim();
    clean.short = String(game.short == null ? '' : game.short).trim();
    clean.description = String(game.description == null ? '' : game.description).trim();
    clean.platform = String(game.platform == null ? '' : game.platform).trim();
    clean.status = B.statusKey(game.status);
    clean.releaseDate = String(game.releaseDate == null ? '' : game.releaseDate).trim();
    clean.progress = clampProgress(game.progress);
    clean.link = String(game.link == null ? '' : game.link).trim() || null;
    clean.accent = B.isHex(game.accent) ? game.accent : '#66c0f4';
    clean.accentDeep = B.isHex(game.accentDeep) ? game.accentDeep : '#102a3a';
    clean.motif = MOTIFS.includes(game.motif) ? game.motif : 'grid';
    clean.genres = (Array.isArray(game.genres) ? game.genres : [])
      .map((genre) => String(genre).trim())
      .filter(Boolean);
    clean.shots = (Array.isArray(game.shots) ? game.shots : [])
      .filter((shot) => shot && shot.src && B.safeImageUrl(shot.src) && !String(shot.src).startsWith('blob:'))
      .map((shot) => ({
        src: String(shot.src).trim(),
        ratio: shot.ratio === 'portrait' ? 'portrait' : 'landscape',
      }));
    return clean;
  }

  function serializeData(games) {
    const status = deepClone(STATUS);
    const payload = games.map(stripGame);
    return `/* ==========================================================================
   Bouncebyte Studios — game catalogue
   Generated by the studio manager. Manual edits are allowed, but the editor
   will replace this file the next time it publishes.
   ========================================================================== */

const STATUS = ${JSON.stringify(status, null, 2)};

const GAMES = ${JSON.stringify(payload, null, 2)};

const getGame = (id) => GAMES.find((game) => game.id === id);

window.BBS_DATA = { STATUS, GAMES, getGame };
`;
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type: type || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function getSelectedGame() {
    return state.games.find((game) => game._key === state.selectedKey) || null;
  }

  function getSelectedIndex() {
    return state.games.findIndex((game) => game._key === state.selectedKey);
  }

  /* ------------------------------------------------------------------ */
  /* Notices and toolbar                                                */
  /* ------------------------------------------------------------------ */

  function showNotice(kind, message, actionHtml) {
    if (!notice) return;
    notice.hidden = false;
    notice.className = `admin-notice is-${kind}`;
    notice.innerHTML = `<div>${B.esc(message)}${actionHtml ? ` ${actionHtml}` : ''}</div>` +
      `<button type="button" class="admin-notice-close" aria-label="Dismiss notice">${closeSvg}</button>`;
  }

  function toast(message, kind) {
    if (!toastEl) return;
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    toastEl.hidden = false;
    toastEl.className = `toast${kind ? ` is-${kind}` : ''}`;
    toastEl.textContent = message;
    state.toastTimer = window.setTimeout(() => {
      toastEl.hidden = true;
      state.toastTimer = null;
    }, 4200);
  }

  function markDirty() {
    state.dirty = true;
    updateToolbar();
  }

  function updateToolbar() {
    const saveState = $('#saveState');
    const saveDetail = $('#saveDetail');
    if (!saveState || !saveDetail) return;

    saveState.classList.remove('is-dirty', 'is-published');
    if (state.busy) {
      saveState.textContent = 'Publishing…';
      saveDetail.textContent = 'Talking to GitHub. Keep this tab open.';
    } else if (state.dirty) {
      saveState.textContent = 'Unsaved changes';
      saveState.classList.add('is-dirty');
      saveDetail.textContent = 'Changes live only in this browser until you publish.';
    } else if (state.hasPublished) {
      saveState.textContent = 'Published';
      saveState.classList.add('is-published');
      saveDetail.textContent = 'The latest draft was published from this tab.';
    } else {
      saveState.textContent = 'Local draft';
      saveDetail.textContent = 'Nothing has been published from this tab yet.';
    }

    if (publishButton) {
      const canPublish = !state.busy && state.dirty && state.connection.status === 'connected' && Boolean(state.token);
      publishButton.disabled = !canPublish;
      publishButton.textContent = state.busy ? 'Publishing…' : 'Publish to GitHub';
      publishButton.title = canPublish
        ? 'Publish the current draft to GitHub'
        : !state.token || state.connection.status !== 'connected'
          ? 'Connect to GitHub to publish'
          : 'There are no local changes to publish';
    }
  }

  /* ------------------------------------------------------------------ */
  /* Game list                                                          */
  /* ------------------------------------------------------------------ */

  function renderGameList() {
    if (!gameList) return;
    const query = state.search.trim().toLowerCase();
    const visible = state.games
      .map((game, index) => ({ game, index }))
      .filter(({ game }) => {
        if (!query) return true;
        return [
          game.title,
          game.id,
          B.statusLabel(game.status),
          ...(Array.isArray(game.genres) ? game.genres : []),
        ].join(' ').toLowerCase().includes(query);
      });

    if (!visible.length) {
      gameList.innerHTML = `<p class="shot-empty">${query
        ? `No games match “${B.esc(state.search)}”.`
        : 'No games yet. Add your first game.'}</p>`;
      return;
    }

    gameList.innerHTML = visible.map(({ game, index }) => {
      const active = game._key === state.selectedKey;
      const status = B.statusKey(game.status);
      const vars = B.styleVars(B.gameVars(game));
      return `<div class="admin-game-item${active ? ' is-active' : ''}" style="${vars}">
        <button type="button" class="admin-game-select" data-select-game="${B.esc(game._key)}"
          aria-current="${active ? 'true' : 'false'}">
          <span class="admin-game-dot st-${B.esc(status)}" aria-hidden="true"></span>
          <span class="admin-game-copy">
            <span class="admin-game-title">${B.esc(game.title || 'Untitled game')}</span>
            <span class="admin-game-meta">${B.esc(B.statusLabel(status))} · ${B.esc(game.id || 'no URL id')}</span>
          </span>
        </button>
        <span class="admin-game-reorder">
          <button type="button" class="reorder-button" data-move-game="${B.esc(game._key)}" data-direction="-1"
            aria-label="Move ${B.esc(game.title || 'game')} up" ${index === 0 ? 'disabled' : ''}>↑</button>
          <button type="button" class="reorder-button" data-move-game="${B.esc(game._key)}" data-direction="1"
            aria-label="Move ${B.esc(game.title || 'game')} down" ${index === state.games.length - 1 ? 'disabled' : ''}>↓</button>
        </span>
      </div>`;
    }).join('');
  }

  function selectGame(key) {
    if (!state.games.some((game) => game._key === key)) return;
    state.selectedKey = key;
    renderGameList();
    renderEditor();
    if (window.matchMedia('(max-width: 980px)').matches) {
      editor.scrollIntoView({ behavior: B.reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function addGame() {
    const game = {
      _key: nextKey(),
      id: uniqueId('new-game', null),
      title: 'Untitled game',
      tagline: '',
      genres: [],
      short: '',
      description: '',
      platform: 'PC',
      status: 'planned',
      releaseDate: 'TBD',
      progress: 0,
      link: null,
      accent: '#66c0f4',
      accentDeep: '#102a3a',
      motif: 'grid',
      shots: [],
    };
    autoIds.add(game);
    state.games.push(game);
    state.selectedKey = game._key;
    markDirty();
    renderGameList();
    renderEditor();
    window.requestAnimationFrame(() => {
      const input = editor.querySelector('input[name="title"]');
      if (input) {
        input.focus();
        input.select();
      }
    });
  }

  function duplicateGame() {
    const source = getSelectedGame();
    if (!source) return;
    const copy = deepClone(source);
    copy._key = nextKey();
    copy.id = uniqueId(`${source.id || 'game'}-copy`, null);
    copy.title = `${source.title || 'Untitled game'} (copy)`;
    state.games.splice(getSelectedIndex() + 1, 0, copy);
    state.selectedKey = copy._key;
    markDirty();
    renderGameList();
    renderEditor();
    toast('Game duplicated.', 'success');
  }

  function deleteGame() {
    const game = getSelectedGame();
    if (!game) return;
    if (!window.confirm(`Delete “${game.title || 'Untitled game'}” from the draft?`)) return;
    const index = getSelectedIndex();
    state.games.splice(index, 1);
    cleanupUnusedPending();
    state.selectedKey = state.games[index] ? state.games[index]._key : (state.games[index - 1] ? state.games[index - 1]._key : null);
    markDirty();
    renderGameList();
    renderEditor();
    toast('Game removed from the draft.', 'warning');
  }

  function moveGame(key, direction) {
    const index = state.games.findIndex((game) => game._key === key);
    if (index < 0) return;
    const next = index + direction;
    if (next < 0 || next >= state.games.length) return;
    const [game] = state.games.splice(index, 1);
    state.games.splice(next, 0, game);
    markDirty();
    renderGameList();
  }

  /* ------------------------------------------------------------------ */
  /* Editor markup                                                      */
  /* ------------------------------------------------------------------ */

  function textField(name, label, value, options) {
    const opts = options || {};
    return `<label class="field${opts.full ? ' is-full' : ''}" data-field="${B.esc(name)}">
      <span class="field-label">${B.esc(label)}${opts.required ? ' <span class="req">*</span>' : ''}</span>
      <input class="admin-input" type="${B.esc(opts.type || 'text')}" name="${B.esc(name)}"
        value="${B.esc(value == null ? '' : value)}"
        ${opts.placeholder ? `placeholder="${B.esc(opts.placeholder)}"` : ''}
        ${opts.required ? 'required' : ''}
        ${opts.spellcheck === false ? 'spellcheck="false"' : ''}
        ${opts.autocomplete === false ? 'autocomplete="off"' : ''}>
      ${opts.hint ? `<span class="field-hint">${B.esc(opts.hint)}</span>` : ''}
      <span class="field-error" data-error-for="${B.esc(name)}"></span>
    </label>`;
  }

  function textareaField(name, label, value, options) {
    const opts = options || {};
    return `<label class="field${opts.full ? ' is-full' : ''}" data-field="${B.esc(name)}">
      <span class="field-label">${B.esc(label)}${opts.required ? ' <span class="req">*</span>' : ''}</span>
      <textarea class="admin-textarea" name="${B.esc(name)}" rows="${Number(opts.rows) || 3}"
        ${opts.placeholder ? `placeholder="${B.esc(opts.placeholder)}"` : ''}>${B.esc(value == null ? '' : value)}</textarea>
      ${opts.hint ? `<span class="field-hint">${B.esc(opts.hint)}</span>` : ''}
      <span class="field-error" data-error-for="${B.esc(name)}"></span>
    </label>`;
  }

  function selectField(name, label, value, options, opts) {
    const extra = opts || {};
    return `<label class="field${extra.full ? ' is-full' : ''}" data-field="${B.esc(name)}">
      <span class="field-label">${B.esc(label)}</span>
      <select class="admin-input" name="${B.esc(name)}">
        ${(options || []).map(([optionValue, optionLabel]) => `<option value="${B.esc(optionValue)}"
          ${String(value) === String(optionValue) ? 'selected' : ''}>${B.esc(optionLabel)}</option>`).join('')}
      </select>
      ${extra.hint ? `<span class="field-hint">${B.esc(extra.hint)}</span>` : ''}
      <span class="field-error" data-error-for="${B.esc(name)}"></span>
    </label>`;
  }

  function colorField(name, label, value) {
    const safe = B.isHex(value) ? value : '#66c0f4';
    return `<div class="field" data-field="${B.esc(name)}">
      <span class="field-label">${B.esc(label)}</span>
      <div class="color-field">
        <input class="admin-input" type="color" name="${B.esc(name)}" value="${B.esc(safe)}"
          aria-label="${B.esc(label)} picker">
        <input class="admin-input color-text" type="text" name="${B.esc(name)}Text"
          value="${B.esc(value)}" data-color-text="${B.esc(name)}"
          aria-label="${B.esc(label)} hex value" spellcheck="false" autocomplete="off">
      </div>
      <span class="field-error" data-error-for="${B.esc(name)}"></span>
    </div>`;
  }

  function progressField(value) {
    const progress = clampProgress(value);
    return `<div class="field is-full" data-field="progress">
      <span class="field-label">Progress</span>
      <div class="progress-field">
        <input class="admin-input" type="range" min="0" max="100" step="1" value="${progress}"
          data-progress-range aria-label="Progress slider">
        <input class="admin-input" type="number" min="0" max="100" step="1" name="progress"
          value="${progress}" aria-label="Progress percentage">
      </div>
      <span class="field-hint">Shown on cards and the detail page for planned and in-development games.</span>
      <span class="field-error" data-error-for="progress"></span>
    </div>`;
  }

  function previewCardMarkup(game) {
    const preview = {
      ...game,
      shots: (game.shots || []).map((shot) => ({
        ...shot,
        src: shot._previewUrl || shot.src,
      })),
    };
    const status = B.statusKey(preview.status);
    const progress = B.progressValue(preview);
    const showProgress = status === 'in-development' || status === 'planned';
    return `<div class="game-card admin-preview-card" style="${B.styleVars(B.gameVars(preview))}">
      <div class="game-card-media">
        ${B.coverArt(preview, { variant: 'card' })}
        <div class="game-card-shade" aria-hidden="true"></div>
        <div class="game-card-badges">
          ${B.statusPill(preview, true)}
          <span class="platform-badge">${B.esc(preview.platform || '—')}</span>
        </div>
        <span class="game-card-hint">View game ${arrowSvg}</span>
      </div>
      <div class="game-card-body">
        <div class="game-card-heading">
          <h3 class="game-card-title">${B.esc(preview.title || 'Untitled game')}</h3>
          <span class="game-card-index">PREVIEW</span>
        </div>
        <p class="game-card-tagline">${B.esc(preview.tagline || ' ')}</p>
        <p class="game-card-short">${B.esc(preview.short || 'Short description…')}</p>
        <div class="game-card-genres">${B.genreChips(preview.genres)}</div>
        ${showProgress ? `<div class="card-progress">
          <span class="progress-track" aria-hidden="true"><i style="width:${progress}%"></i></span>
          <span class="progress-value">${progress}%</span>
        </div>` : ''}
        <div class="game-card-footer">
          <span class="release-label">${B.esc(B.releaseLabel(preview))}</span>
          <span class="card-detail-link">Details ${arrowSvg}</span>
        </div>
      </div>
    </div>`;
  }

  function renderPreviewCard() {
    const container = $('#previewCard');
    const game = getSelectedGame();
    if (!container || !game) return;
    container.innerHTML = previewCardMarkup(game);
  }

  function renderGenrePreview() {
    const container = $('#genrePreview');
    const game = getSelectedGame();
    if (!container || !game) return;
    container.innerHTML = game.genres.length
      ? B.genreChips(game.genres)
      : '<span class="field-hint">No genres yet.</span>';
  }

  function renderMotifPreview() {
    const container = $('#motifPreview');
    const game = getSelectedGame();
    if (!container || !game) return;
    container.innerHTML = B.patternArt(game, 'card');
  }

  function screenshotManagerMarkup(game) {
    const shots = game.shots || [];
    const cards = shots.map((shot, index) => {
      const preview = shot._previewUrl || B.safeImageUrl(shot.src);
      const isCover = index === 0;
      return `<article class="shot-editor">
        <div class="shot-editor-art${shot.ratio === 'portrait' ? ' is-portrait' : ''}">
          ${preview ? `<img src="${B.esc(preview)}" alt="" loading="lazy">` : ''}
          ${isCover ? '<span class="shot-cover-badge">Cover</span>' : ''}
          <span class="shot-ratio-badge">${B.esc(shot.ratio === 'portrait' ? 'Portrait' : 'Landscape')}</span>
        </div>
        <div class="shot-editor-body">
          <p class="shot-path" title="${B.esc(shot.src)}">${B.esc(shortPath(shot.src))}</p>
          <label class="mini-field">Orientation
            <select data-shot-ratio="${index}" aria-label="Orientation for screenshot ${index + 1}">
              <option value="landscape" ${shot.ratio !== 'portrait' ? 'selected' : ''}>Landscape</option>
              <option value="portrait" ${shot.ratio === 'portrait' ? 'selected' : ''}>Portrait</option>
            </select>
          </label>
          <div class="shot-editor-actions">
            <button type="button" class="mini-button" data-shot-cover="${index}" ${isCover ? 'disabled' : ''}>Set cover</button>
            <button type="button" class="mini-button" data-shot-up="${index}" ${index === 0 ? 'disabled' : ''} aria-label="Move screenshot ${index + 1} up">↑</button>
            <button type="button" class="mini-button" data-shot-down="${index}" ${index === shots.length - 1 ? 'disabled' : ''} aria-label="Move screenshot ${index + 1} down">↓</button>
            <button type="button" class="mini-button" data-shot-replace="${index}">Replace</button>
            <button type="button" class="mini-button is-danger" data-shot-remove="${index}">Remove</button>
          </div>
        </div>
      </article>`;
    }).join('');

    return `<div class="shot-manager-head">
        <div>
          <h3>Screenshots</h3>
          <p>The first image is used as the game’s cover. The detail carousel shows every image; portrait images get a tall frame with a blurred backdrop.</p>
        </div>
        <span class="shot-manager-count">${B.plural(shots.length, 'image')}</span>
      </div>

      ${shots.length ? `<div class="shot-grid">${cards}</div>` : '<p class="shot-empty">No screenshots yet. The public site will use a patterned placeholder in the game’s accent colour.</p>'}

      <div class="upload-zone" id="uploadZone" tabindex="0" role="button">
        <span class="upload-title"><strong>Drop screenshots here</strong> or <span class="text-button">choose files</span>.</span>
        <span class="field-hint">PNG, JPEG or WebP. Large images are optimised to WebP (max 1920px) by default.</span>
        <input type="file" id="shotFiles" accept="image/png,image/jpeg,image/webp" multiple hidden>
      </div>

      <div class="add-by-path">
        <label class="field" for="shotPathInput">
          <span class="field-label">Add by path or URL</span>
          <input id="shotPathInput" class="admin-input" type="text" placeholder="img/… or https://…"
            autocomplete="off" spellcheck="false">
        </label>
        <button type="button" class="button button-ghost" id="addShotPath">Add image</button>
      </div>

      <label class="check-row">
        <input type="checkbox" id="optimiseUploads" ${state.optimiseUploads ? 'checked' : ''}>
        Optimise uploads (WebP, max 1920px)
      </label>

      <p class="field-error" id="shotsError"></p>`;
  }

  function renderEditor() {
    if (!editor) return;
    const game = getSelectedGame();
    if (!game) {
      editor.style.cssText = '';
      editor.innerHTML = `<div class="admin-editor-empty">
        <div>
          <h2>No game selected</h2>
          <p>Add a game to start building the catalogue. Every field can be edited here, and screenshots can be dropped straight into the editor.</p>
          <button type="button" class="button button-primary" data-action="add-game">+ Add your first game</button>
        </div>
      </div>`;
      return;
    }

    const status = B.statusKey(game.status);
    const liveLink = isValidId(game.id)
      ? `<a class="button button-ghost" id="viewLiveLink" href="game.html?game=${encodeURIComponent(game.id)}" target="_blank" rel="noopener">View live page</a>`
      : '<a class="button button-ghost" id="viewLiveLink" hidden href="#" target="_blank" rel="noopener">View live page</a>';

    editor.innerHTML = `<div class="editor-head">
        <div>
          <p class="eyebrow">Editing game</p>
          <h2 id="editorTitle">${B.esc(game.title || 'Untitled game')}</h2>
          <div class="editor-sub" id="editorSub">
            ${B.statusPill(game)}
            <code>game.html?game=${B.esc(game.id || '…')}</code>
          </div>
        </div>
        <div class="editor-head-actions">
          ${liveLink}
          <button type="button" class="button button-ghost" id="duplicateGame">Duplicate</button>
          <button type="button" class="button danger" id="deleteGame">Delete</button>
        </div>
      </div>

      <div class="editor-grid">
        <form class="editor-form" id="gameForm" novalidate autocomplete="off">
          <fieldset class="form-section">
            <legend>Basics</legend>
            <div class="form-grid">
              ${textField('title', 'Title', game.title, { required: true, full: true })}
              ${textField('id', 'URL id', game.id, {
                required: true,
                hint: 'Used in game.html?game=<id>. Changing it breaks existing links.',
                spellcheck: false,
                autocomplete: false,
              })}
              ${textField('platform', 'Platform', game.platform, { placeholder: 'PC, Web, Android…' })}
              ${textField('tagline', 'Tagline', game.tagline, { full: true })}
              ${textareaField('short', 'Short description', game.short, { full: true, rows: 2 })}
              ${textareaField('description', 'Full description', game.description, { full: true, rows: 7, hint: 'Blank lines become paragraphs on the detail page.' })}
              ${textField('genres', 'Genres', (game.genres || []).join(', '), {
                full: true,
                hint: 'Comma-separated, e.g. Arcade, Casual, Shooter.',
              })}
              <div class="field is-full">
                <span class="field-label">Genre preview</span>
                <div class="genre-preview" id="genrePreview"></div>
              </div>
            </div>
          </fieldset>

          <fieldset class="form-section">
            <legend>Release</legend>
            <div class="form-grid">
              ${selectField('status', 'Status', game.status, STATUS_KEYS.map((key) => [key, B.statusLabel(key)]))}
              ${textField('releaseDate', 'Release date', game.releaseDate, {
                placeholder: 'October 2021 / Q4 2026 / TBD',
                hint: 'Free text. Non-released games display “Planned · date”.',
              })}
              ${progressField(game.progress)}
              ${textField('link', 'Store link', game.link || '', {
                full: true,
                type: 'url',
                placeholder: 'https://…',
                hint: 'Shown only when it is a valid http(s) URL. Placeholder .example links are hidden.',
                spellcheck: false,
                autocomplete: false,
              })}
            </div>
          </fieldset>

          <fieldset class="form-section">
            <legend>Artwork</legend>
            <div class="form-grid">
              ${colorField('accent', 'Accent colour', game.accent)}
              ${colorField('accentDeep', 'Deep accent', game.accentDeep)}
              ${selectField('motif', 'Pattern motif', game.motif, MOTIFS.map((motif) => [motif, motif.charAt(0).toUpperCase() + motif.slice(1)]))}
              <div class="field">
                <span class="field-label">Placeholder preview</span>
                <div class="motif-preview" id="motifPreview"></div>
              </div>
            </div>
          </fieldset>
        </form>

        <aside class="editor-preview">
          <p class="eyebrow">Live card preview</p>
          <div id="previewCard"></div>
          <p class="preview-note">This is how the game appears in the public grid. Changes stay local until you publish.</p>
        </aside>
      </div>

      <div class="shot-manager" id="shotManager">${screenshotManagerMarkup(game)}</div>`;

    editor.style.cssText = B.styleVars(B.gameVars(game));
    renderPreviewCard();
    renderGenrePreview();
    renderMotifPreview();
    wireUploadZone();
  }

  /* ------------------------------------------------------------------ */
  /* Field updates                                                      */
  /* ------------------------------------------------------------------ */

  function setFieldError(field, message) {
    if (field === 'shots') {
      const target = document.getElementById('shotsError');
      if (target) {
        target.textContent = message || '';
        target.style.display = message ? 'block' : 'none';
      }
      return;
    }
    if (!editor) return;
    const wrapper = editor.querySelector(`.field[data-field="${field}"]`);
    if (!wrapper) return;
    wrapper.classList.toggle('has-error', Boolean(message));
    const error = wrapper.querySelector(`[data-error-for="${field}"]`);
    if (error) error.textContent = message || '';
  }

  function clearFieldError(field) {
    setFieldError(field, '');
  }

  function updateEditorLive(game) {
    if (!editor || !game) return;
    editor.style.cssText = B.styleVars(B.gameVars(game));

    const title = $('#editorTitle');
    if (title) title.textContent = game.title || 'Untitled game';

    const sub = $('#editorSub');
    if (sub) {
      sub.innerHTML = `${B.statusPill(game)}<code>game.html?game=${B.esc(game.id || '…')}</code>`;
    }

    const liveLink = $('#viewLiveLink');
    if (liveLink) {
      if (isValidId(game.id)) {
        liveLink.href = `game.html?game=${encodeURIComponent(game.id)}`;
        liveLink.hidden = false;
      } else {
        liveLink.hidden = true;
      }
    }

    renderPreviewCard();
    renderGenrePreview();
    renderMotifPreview();
    renderGameList();
    updateToolbar();
  }

  function handleFormField(target) {
    const form = target.closest('#gameForm');
    if (!form) return;
    const game = getSelectedGame();
    if (!game) return;

    if (target.matches('[data-progress-range]')) {
      const value = clampProgress(target.value);
      const number = form.querySelector('input[name="progress"]');
      if (number) number.value = String(value);
      if (game.progress !== value) {
        game.progress = value;
        clearFieldError('progress');
        markDirty();
        updateEditorLive(game);
      }
      return;
    }

    const name = target.name;
    if (!name) return;
    const value = target.value;
    let changed = false;

    if (name === 'title') {
      if (game.title !== value) {
        game.title = value;
        changed = true;
        if (autoIds.has(game)) {
          const nextId = uniqueId(value || 'game', game);
          if (game.id !== nextId) {
            game.id = nextId;
            const idInput = form.querySelector('input[name="id"]');
            if (idInput) idInput.value = nextId;
          }
        }
      }
    } else if (name === 'id') {
      autoIds.delete(game);
      if (game.id !== value) {
        game.id = value;
        changed = true;
      }
    } else if (name === 'genres') {
      if ((game.genres || []).join(', ') !== value) {
        game.genres = value.split(',').map((genre) => genre.trim()).filter(Boolean);
        changed = true;
      }
    } else if (name === 'progress') {
      const next = clampProgress(value);
      if (game.progress !== next) {
        game.progress = next;
        changed = true;
      }
      const range = form.querySelector('[data-progress-range]');
      if (range) range.value = String(next);
    } else if (name === 'accent' || name === 'accentDeep') {
      if (game[name] !== value) {
        game[name] = value;
        changed = true;
      }
      const text = form.querySelector(`[data-color-text="${name}"]`);
      if (text) text.value = value;
    } else if (name === 'accentText' || name === 'accentDeepText') {
      const key = name === 'accentText' ? 'accent' : 'accentDeep';
      if (game[key] !== value) {
        game[key] = value;
        changed = true;
      }
      if (B.isHex(value)) {
        const color = form.querySelector(`input[type="color"][name="${key}"]`);
        if (color) color.value = value;
      }
    } else if (name === 'status') {
      if (game.status !== value) {
        game.status = value;
        changed = true;
      }
    } else if (name === 'motif') {
      if (game.motif !== value) {
        game.motif = value;
        changed = true;
      }
    } else if (['releaseDate', 'link', 'platform', 'tagline', 'short', 'description'].includes(name)) {
      if (game[name] !== value) {
        game[name] = value;
        changed = true;
      }
    }

    if (!changed) return;
    const errorField = name === 'accentText'
      ? 'accent'
      : name === 'accentDeepText'
        ? 'accentDeep'
        : name;
    clearFieldError(errorField);
    markDirty();
    updateEditorLive(game);
  }

  function validateGame(game, index) {
    const errors = {};
    if (!String(game.title || '').trim()) errors.title = 'A title is required.';
    const id = String(game.id || '').trim();
    if (!id) {
      errors.id = 'A URL id is required.';
    } else if (!isValidId(id)) {
      errors.id = 'Use lowercase letters, numbers and single hyphens.';
    } else if (state.games.some((other, otherIndex) => otherIndex !== index && String(other.id).trim() === id)) {
      errors.id = 'Another game already uses this URL id.';
    }
    if (!B.isHex(game.accent)) errors.accent = 'Use a valid hex colour, e.g. #66c0f4.';
    if (!B.isHex(game.accentDeep)) errors.accentDeep = 'Use a valid hex colour.';
    if (!MOTIFS.includes(game.motif)) errors.motif = 'Choose a pattern motif.';
    const progress = Number(game.progress);
    if (!Number.isFinite(progress) || progress < 0 || progress > 100) {
      errors.progress = 'Progress must be a number between 0 and 100.';
    }
    if (String(game.link || '').trim() && !B.safeStoreUrl(game.link)) {
      errors.link = 'Use a valid http(s) URL or leave the field empty.';
    }
    (Array.isArray(game.shots) ? game.shots : []).forEach((shot, shotIndex) => {
      if (!shot || !shot.src || !B.safeImageUrl(shot.src) || String(shot.src).startsWith('blob:')) {
        errors.shots = `Screenshot ${shotIndex + 1} has an invalid image path.`;
      } else if (shot.ratio !== 'landscape' && shot.ratio !== 'portrait') {
        errors.shots = `Screenshot ${shotIndex + 1} has an invalid orientation.`;
      }
    });
    return errors;
  }

  function validateAll() {
    const problems = state.games
      .map((game, index) => ({ game, index, errors: validateGame(game, index) }))
      .filter((item) => Object.keys(item.errors).length > 0);

    if (!problems.length) return true;

    const first = problems[0];
    state.selectedKey = first.game._key;
    renderGameList();
    renderEditor();

    Object.entries(first.errors).forEach(([field, message]) => setFieldError(field, message));

    const extra = problems.length > 1 ? ` ${problems.length - 1} other game(s) also need attention.` : '';
    showNotice('error', `Could not publish: ${first.game.title || 'Untitled game'} has an issue.${extra} Fix the highlighted fields and try again.`);

    const firstField = Object.keys(first.errors)[0];
    const fieldWrapper = editor.querySelector(`.field[data-field="${firstField}"]`);
    const focusTarget = fieldWrapper
      ? fieldWrapper.querySelector('input, textarea, select')
      : (firstField === 'shots' ? $('#uploadZone') : null);
    if (focusTarget) focusTarget.focus();
    editor.scrollIntoView({ behavior: B.reducedMotion ? 'auto' : 'smooth', block: 'start' });
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Screenshots                                                        */
  /* ------------------------------------------------------------------ */

  function wireUploadZone() {
    const zone = $('#uploadZone');
    const input = $('#shotFiles');
    if (!zone || !input) return;

    zone.addEventListener('click', (event) => {
      if (event.target === input) return;
      input.click();
    });
    zone.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      input.click();
    });

    zone.addEventListener('dragenter', (event) => {
      event.preventDefault();
      zone.classList.add('is-dragover');
    });
    zone.addEventListener('dragover', (event) => {
      event.preventDefault();
      zone.classList.add('is-dragover');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
    zone.addEventListener('drop', (event) => {
      event.preventDefault();
      zone.classList.remove('is-dragover');
      if (event.dataTransfer && event.dataTransfer.files) {
        handleAddFiles(event.dataTransfer.files);
      }
    });
  }

  function initReplaceInput() {
    replaceInput = document.createElement('input');
    replaceInput.type = 'file';
    replaceInput.accept = 'image/png,image/jpeg,image/webp';
    replaceInput.hidden = true;
    document.body.appendChild(replaceInput);
    replaceInput.addEventListener('change', async () => {
      const file = replaceInput.files && replaceInput.files[0];
      replaceInput.value = '';
      if (file) await replaceShotFile(file);
    });
  }

  function loadImageElement(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read that image.'));
      image.src = url;
    });
  }

  async function readImageDimensions(source) {
    if (typeof source !== 'string' && typeof createImageBitmap === 'function') {
      let bitmap = null;
      try {
        bitmap = await createImageBitmap(source);
        return { width: bitmap.width, height: bitmap.height };
      } finally {
        if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      }
    }
    const isBlob = typeof source !== 'string';
    const url = isBlob ? URL.createObjectURL(source) : source;
    try {
      const image = await loadImageElement(url);
      return { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height };
    } finally {
      if (isBlob) URL.revokeObjectURL(url);
    }
  }

  function extensionForType(type) {
    if (type === 'image/png') return 'png';
    if (type === 'image/jpeg') return 'jpg';
    return 'webp';
  }

  function extensionForBlob(blob) {
    if (blob.type === 'image/png') return 'png';
    if (blob.type === 'image/jpeg') return 'jpg';
    return 'webp';
  }

  async function optimiseImage(file, dimensions) {
    let source = null;
    let bitmap = null;
    const objectUrl = URL.createObjectURL(file);
    try {
      if (typeof createImageBitmap === 'function') {
        try { bitmap = await createImageBitmap(file); } catch (_) { bitmap = null; }
      }
      source = bitmap || await loadImageElement(objectUrl);

      const width = bitmap ? bitmap.width : source.naturalWidth;
      const height = bitmap ? bitmap.height : source.naturalHeight;
      const max = 1920;
      const scale = Math.min(1, max / Math.max(width, height));
      const outputWidth = Math.max(1, Math.round(width * scale));
      const outputHeight = Math.max(1, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outputWidth;
      canvas.height = outputHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not prepare the image for upload.');
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, outputWidth, outputHeight);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error('Could not optimise the image.'));
        }, 'image/webp', 0.86);
      });

      if (blob.size > file.size && file.size < 1.5 * 1024 * 1024) {
        return { blob: file, ext: extensionForType(file.type) };
      }
      return { blob, ext: extensionForBlob(blob) };
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
      URL.revokeObjectURL(objectUrl);
    }
  }

  function makeUploadPath(game, extension) {
    const slug = (B.slugify(game.id || game.title || 'game') || 'game').slice(0, 30);
    const stamp = Date.now().toString(36);
    const random = Math.random().toString(36).slice(2, 8);
    return `img/uploads/${slug}-${stamp}-${random}.${extension}`;
  }

  async function createShotFromFile(file, game) {
    if (!file || !file.type) throw new Error('That file is not an image.');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      throw new Error('Use a PNG, JPEG or WebP image.');
    }
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('Images must be under 25 MB.');
    }

    const dimensions = await readImageDimensions(file);
    if (!dimensions.width || !dimensions.height) throw new Error('Could not read the image dimensions.');
    const ratio = dimensions.height > dimensions.width * 1.05 ? 'portrait' : 'landscape';

    let blob = file;
    let extension = extensionForType(file.type);
    if (state.optimiseUploads) {
      const optimised = await optimiseImage(file, dimensions);
      blob = optimised.blob;
      extension = optimised.ext;
    }

    const path = makeUploadPath(game, extension);
    const previewUrl = URL.createObjectURL(blob);
    state.pending.set(path, { blob, originalName: file.name });
    return {
      src: path,
      ratio,
      _previewUrl: previewUrl,
      _originalName: file.name,
    };
  }

  async function handleAddFiles(fileList) {
    const game = getSelectedGame();
    if (!game) return;
    const files = Array.from(fileList || []);
    if (!files.length) return;

    let added = 0;
    const errors = [];
    for (const file of files) {
      try {
        const shot = await createShotFromFile(file, game);
        game.shots.push(shot);
        added += 1;
      } catch (error) {
        errors.push(`${file.name}: ${error.message}`);
      }
    }

    if (added) {
      markDirty();
      renderScreenshots();
      renderPreviewCard();
      cleanupUnusedPending();
      toast(`${added} screenshot${added === 1 ? '' : 's'} added.`, 'success');
    }
    if (errors.length) {
      showNotice('warning', errors.join(' '));
    }
  }

  async function replaceShotFile(file) {
    const game = getSelectedGame();
    if (!game) return;
    const index = state.replacingIndex;
    if (!Number.isInteger(index) || !game.shots[index]) return;
    const previous = game.shots[index];

    try {
      const shot = await createShotFromFile(file, game);
      shot.ratio = previous.ratio;
      game.shots[index] = shot;
      markDirty();
      renderScreenshots();
      renderPreviewCard();
      cleanupUnusedPending();
      toast('Screenshot replaced.', 'success');
    } catch (error) {
      showNotice('error', error.message);
    } finally {
      state.replacingIndex = null;
    }
  }

  async function addShotByPath() {
    const game = getSelectedGame();
    if (!game) return;
    const input = $('#shotPathInput');
    if (!input) return;
    const raw = input.value.trim();
    if (!raw) return;
    const src = B.safeImageUrl(raw);
    if (!src || src.startsWith('blob:')) {
      showNotice('error', 'Use a relative image path or an http(s) URL.');
      return;
    }

    let ratio = 'landscape';
    try {
      const dimensions = await readImageDimensions(src);
      if (dimensions.height > dimensions.width * 1.05) ratio = 'portrait';
    } catch (_) {
      toast('Added the path, but the image could not be inspected. Set the orientation manually.', 'warning');
    }

    game.shots.push({ src, ratio });
    markDirty();
    renderScreenshots();
    renderPreviewCard();
    clearFieldError('shots');
    toast('Screenshot added by path.', 'success');
  }

  function renderScreenshots() {
    const game = getSelectedGame();
    const manager = $('#shotManager');
    if (!game || !manager) return;
    manager.innerHTML = screenshotManagerMarkup(game);
    wireUploadZone();
    const error = $('#shotsError');
    if (error) {
      error.textContent = '';
      error.style.display = 'none';
    }
  }

  function cleanupUnusedPending() {
    const referenced = new Set();
    state.games.forEach((game) => {
      (game.shots || []).forEach((shot) => {
        if (shot && shot.src) referenced.add(shot.src);
      });
    });
    Array.from(state.pending.keys()).forEach((path) => {
      if (!referenced.has(path)) state.pending.delete(path);
    });
  }

  function getReferencedPending() {
    const referenced = new Set();
    state.games.forEach((game) => {
      (game.shots || []).forEach((shot) => {
        if (shot && shot.src) referenced.add(shot.src);
      });
    });
    return Array.from(state.pending.entries()).filter(([path]) => referenced.has(path));
  }

  /* ------------------------------------------------------------------ */
  /* GitHub API                                                         */
  /* ------------------------------------------------------------------ */

  async function api(path, options) {
    const opts = options || {};
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (state.token) headers.Authorization = `Bearer ${state.token}`;

    const init = { method: opts.method || 'GET', headers };
    if (opts.body != null) {
      headers['Content-Type'] = 'application/json';
      init.body = opts.body;
    }

    let response;
    try {
      response = await fetch(`${API_ROOT}${path}`, init);
    } catch (_) {
      throw new ApiError('Could not reach GitHub. Check your connection and try again.', 0);
    }

    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch (_) { data = null; }
    }

    if (!response.ok) {
      let message = data && data.message ? String(data.message) : `GitHub request failed (${response.status}).`;
      if (response.status === 401) {
        message = 'GitHub rejected the token. It may be invalid or expired. Create a new token and connect again.';
      } else if (response.status === 403) {
        message = 'GitHub refused the request. Make sure the token has Contents: Read and write access to this repository, or wait if you have hit a rate limit.';
      } else if (response.status === 404) {
        message = 'GitHub could not find that repository, branch or file. Check the repository settings and token access.';
      } else if (response.status === 409 || response.status === 422) {
        message = 'The repository changed while publishing. Reload the page, reconnect, and try again.';
      }
      throw new ApiError(message, response.status, data);
    }

    return data;
  }

  function decodeBase64Utf8(content) {
    const clean = String(content || '').replace(/\s/g, '');
    const binary = atob(clean);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder('utf-8').decode(bytes);
  }

  function textToBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    const chunk = 0x8000;
    for (let index = 0; index < bytes.length; index += chunk) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
    }
    return btoa(binary);
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read the image for upload.'));
      reader.readAsDataURL(blob);
    });
  }

  async function getContents(path, ref) {
    const { owner, repo, branch } = state.settings;
    try {
      const data = await api(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}?ref=${encodeURIComponent(ref || branch)}`);
      if (!data || Array.isArray(data) || !data.content) return null;
      return { sha: data.sha, text: decodeBase64Utf8(data.content) };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  }

  async function connectGitHub() {
    const tokenInput = $('#tokenInput');
    const token = tokenInput ? tokenInput.value.trim() : '';
    if (!token) {
      state.connection = { status: 'error', login: '', message: 'Paste a fine-grained token first.', remoteSha: null, remoteText: null, repoKey: '' };
      updateConnectionUI();
      return;
    }

    const settings = readSettings();
    if (!settings.owner || !settings.repo || !settings.branch) {
      state.connection = { status: 'error', login: '', message: 'Owner, repository and branch are required.', remoteSha: null, remoteText: null, repoKey: '' };
      updateConnectionUI();
      return;
    }

    state.token = token;
    state.settings = settings;
    saveSettings();
    state.connection = {
      status: 'pending',
      login: '',
      message: 'Checking the token and repository…',
      remoteSha: null,
      remoteText: null,
      repoKey: '',
    };
    updateConnectionUI();

    try {
      const user = await api('/user');
      const repoBase = `/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}`;
      await api(repoBase);
      await api(`${repoBase}/branches/${encodeURIComponent(settings.branch)}`);
      const remote = await getContents('js/data.js', settings.branch);

      state.connection = {
        status: 'connected',
        login: user.login,
        message: '',
        remoteSha: remote ? remote.sha : null,
        remoteText: remote ? normaliseText(remote.text) : null,
        repoKey: `${settings.owner}/${settings.repo}@${settings.branch}`,
      };
      writeSession(TOKEN_KEY, token);
      updateConnectionUI();

      if (remote && state.localDataText && normaliseText(remote.text) !== normaliseText(state.localDataText)) {
        showNotice('warning', `Connected as @${user.login}. The published data.js differs from the local copy this page loaded; publishing will replace the remote catalogue.`);
      } else {
        showNotice('success', `Connected to ${settings.owner}/${settings.repo} (${settings.branch}) as @${user.login}.`);
      }
    } catch (error) {
      state.connection = {
        status: 'error',
        login: '',
        message: error.message || 'Could not connect to GitHub.',
        remoteSha: null,
        remoteText: null,
        repoKey: '',
      };
      updateConnectionUI();
      showNotice('error', error.message || 'Could not connect to GitHub.');
    }

    updateToolbar();
  }

  function updateConnectionUI() {
    const badge = $('#connectionBadge');
    const status = $('#connectionStatus');
    const forget = $('#forgetButton');
    const connect = $('#connectButton');
    if (badge) {
      badge.className = 'connection-badge';
      if (state.connection.status === 'connected') {
        badge.classList.add('is-connected');
        badge.textContent = 'Connected';
      } else if (state.connection.status === 'pending') {
        badge.classList.add('is-pending');
        badge.textContent = 'Connecting…';
      } else if (state.connection.status === 'error') {
        badge.classList.add('is-error');
        badge.textContent = 'Connection issue';
      } else {
        badge.textContent = 'Not connected';
      }
    }

    if (status) {
      status.className = 'connection-status';
      if (state.connection.status === 'connected') {
        status.classList.add('is-success');
        status.textContent = `Connected to ${state.settings.owner}/${state.settings.repo} (${state.settings.branch}) as @${state.connection.login}.`;
      } else if (state.connection.status === 'pending') {
        status.textContent = state.connection.message || 'Checking GitHub…';
      } else if (state.connection.status === 'error') {
        status.classList.add('is-error');
        status.textContent = state.connection.message;
      } else {
        status.textContent = 'Paste a token to enable publishing. Export still works without one.';
      }
    }

    if (forget) forget.hidden = !state.token;
    if (connect) {
      connect.disabled = state.connection.status === 'pending';
      connect.textContent = state.connection.status === 'pending' ? 'Connecting…' : 'Connect';
    }
    updateToolbar();
  }

  function readSettings() {
    return {
      owner: ($('#repoOwner')?.value || '').trim(),
      repo: ($('#repoName')?.value || '').trim(),
      branch: ($('#repoBranch')?.value || '').trim() || 'master',
    };
  }

  function initConnectionPanel() {
    const owner = $('#repoOwner');
    const repo = $('#repoName');
    const branch = $('#repoBranch');
    const token = $('#tokenInput');
    if (owner) owner.value = state.settings.owner;
    if (repo) repo.value = state.settings.repo;
    if (branch) branch.value = state.settings.branch;
    if (token) token.value = state.token;

    $('#connectButton')?.addEventListener('click', connectGitHub);
    $('#forgetButton')?.addEventListener('click', () => {
      state.token = '';
      removeSession(TOKEN_KEY);
      if (token) token.value = '';
      state.connection = { status: 'disconnected', login: '', message: '', remoteSha: null, remoteText: null, repoKey: '' };
      updateConnectionUI();
      showNotice('info', 'Token forgotten for this tab.');
    });
    $('#toggleToken')?.addEventListener('click', () => {
      if (!token) return;
      const show = token.type === 'password';
      token.type = show ? 'text' : 'password';
      const button = $('#toggleToken');
      if (button) {
        button.textContent = show ? 'Hide' : 'Show';
        button.setAttribute('aria-pressed', String(show));
      }
    });
    if (token) {
      token.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          connectGitHub();
        }
      });
    }
    [owner, repo, branch].forEach((input) => {
      if (!input) return;
      input.addEventListener('change', () => {
        state.settings = readSettings();
        saveSettings();
        if (state.connection.status === 'connected' || state.connection.status === 'pending') {
          state.connection = {
            status: 'disconnected',
            login: '',
            message: 'Repository settings changed. Reconnect before publishing.',
            remoteSha: null,
            remoteText: null,
            repoKey: '',
          };
          updateConnectionUI();
          showNotice('warning', 'Repository settings changed. Reconnect to continue publishing.');
        }
      });
    });
    updateConnectionUI();
  }

  /* ------------------------------------------------------------------ */
  /* Publish dialog and commit                                          */
  /* ------------------------------------------------------------------ */

  function openPublishDialog() {
    if (!state.dirty) {
      toast('There are no local changes to publish.', 'warning');
      return;
    }
    if (state.connection.status !== 'connected' || !state.token) {
      showNotice('warning', 'Connect to GitHub before publishing. Export still works without a token.');
      const panel = $('#connectionPanel');
      if (panel) panel.scrollIntoView({ behavior: B.reducedMotion ? 'auto' : 'smooth', block: 'start' });
      $('#tokenInput')?.focus();
      return;
    }
    if (!validateAll()) return;

    const pending = getReferencedPending();
    const pendingBytes = pending.reduce((total, [, info]) => total + (info.blob ? info.blob.size : 0), 0);
    const { owner, repo, branch } = state.settings;
    const needsWarning = state.connection.remoteText !== null &&
      state.localDataText &&
      normaliseText(state.connection.remoteText) !== normaliseText(state.localDataText);

    if (!publishDialogBody) return;
    publishDialogBody.innerHTML = `<div class="dialog-head">
        <div>
          <h2 id="publishTitle">Publish to GitHub</h2>
          <p>This creates one commit and updates the live catalogue data.</p>
        </div>
        <button type="button" class="dialog-close" data-close-dialog aria-label="Close">${closeSvg}</button>
      </div>

      <ul class="publish-summary">
        <li><span>Repository</span><strong>${B.esc(owner)}/${B.esc(repo)}</strong></li>
        <li><span>Branch</span><strong>${B.esc(branch)}</strong></li>
        <li><span>Games in catalogue</span><strong>${state.games.length}</strong></li>
        <li><span>New images</span><strong>${B.plural(pending.length, 'image')}${pending.length ? ` · ${formatBytes(pendingBytes)}` : ''}</strong></li>
        <li><span>Data file</span><strong>js/data.js</strong></li>
      </ul>

      ${needsWarning ? `<p class="publish-warning"><strong>Heads up:</strong> the published data.js differs from the local copy this page loaded. Publishing will replace the remote catalogue with this draft.</p>` : ''}

      <p class="publish-note">Images are uploaded as new files under <code>img/uploads/</code>. GitHub Pages usually rebuilds within a minute. If the repository changes while you are publishing, the publish stops instead of overwriting it.</p>

      <div class="dialog-actions">
        <button type="button" class="button button-ghost" data-close-dialog>Cancel</button>
        <button type="button" class="button button-primary" id="confirmPublish">Publish now</button>
      </div>`;

    $('#confirmPublish')?.addEventListener('click', doPublish);
    if (!publishDialog.open) publishDialog.showModal();
  }

  async function doPublish() {
    if (state.busy) return;
    if (!validateAll()) return;

    state.busy = true;
    updateToolbar();
    const confirmButton = $('#confirmPublish');
    if (confirmButton) confirmButton.disabled = true;
    const progress = document.createElement('div');
    progress.className = 'publish-progress';
    progress.innerHTML = '<span class="spinner" aria-hidden="true"></span><span id="publishProgressText">Preparing publish…</span>';
    publishDialogBody?.appendChild(progress);
    const setProgress = (message) => {
      const target = document.getElementById('publishProgressText');
      if (target) target.textContent = message;
    };

    try {
      const { owner, repo, branch } = state.settings;
      const repoBase = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

      setProgress('Checking the branch…');
      const reference = await api(`${repoBase}/git/ref/heads/${encodeURIComponent(branch)}`);
      const headSha = reference.object.sha;
      const headCommit = await api(`${repoBase}/git/commits/${headSha}`);
      const baseTree = headCommit.tree.sha;

      const currentData = await getContents('js/data.js', branch);
      const currentDataSha = currentData ? currentData.sha : null;
      if (state.connection.remoteSha !== currentDataSha) {
        throw new ApiError('The published data.js changed since this tab connected. Reload the page, reconnect, and try again so newer changes are not overwritten.', 409);
      }

      const cleanGames = state.games.map(stripGame);
      const dataText = serializeData(state.games);
      const pending = getReferencedPending();
      const treeEntries = [];

      for (let index = 0; index < pending.length; index += 1) {
        const [path, info] = pending[index];
        setProgress(`Uploading image ${index + 1} of ${pending.length}…`);
        const content = await blobToBase64(info.blob);
        const blob = await api(`${repoBase}/git/blobs`, {
          method: 'POST',
          body: JSON.stringify({ content, encoding: 'base64' }),
        });
        treeEntries.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      }

      setProgress('Saving js/data.js…');
      const dataBase64 = textToBase64(dataText);
      const dataBlob = await api(`${repoBase}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify({ content: dataBase64, encoding: 'base64' }),
      });
      treeEntries.push({ path: 'js/data.js', mode: '100644', type: 'blob', sha: dataBlob.sha });

      setProgress('Creating the commit…');
      const tree = await api(`${repoBase}/git/trees`, {
        method: 'POST',
        body: JSON.stringify({ base_tree: baseTree, tree: treeEntries }),
      });
      const message = `Update game catalogue from studio manager\n\n${cleanGames.length} games · ${pending.length} new image${pending.length === 1 ? '' : 's'}`;
      const commit = await api(`${repoBase}/git/commits`, {
        method: 'POST',
        body: JSON.stringify({ message, tree: tree.sha, parents: [headSha] }),
      });

      setProgress('Updating the branch…');
      await api(`${repoBase}/git/refs/heads/${encodeURIComponent(branch)}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha: commit.sha, force: false }),
      });

      state.connection.remoteSha = dataBlob.sha;
      state.connection.remoteText = normaliseText(dataText);
      state.localDataText = dataText;
      pending.forEach(([path]) => state.pending.delete(path));
      state.lastCommit = commit.sha;
      state.dirty = false;
      state.hasPublished = true;
      state.busy = false;
      updateToolbar();
      updateConnectionUI();
      if (publishDialog.open) publishDialog.close();

      const commitUrl = `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commit/${encodeURIComponent(commit.sha)}`;
      showNotice('success', 'Published to GitHub. GitHub Pages will rebuild in about a minute.',
        `<a href="${B.esc(commitUrl)}" target="_blank" rel="noopener noreferrer">View the commit ↗</a>`);
      toast('Published successfully.', 'success');
    } catch (error) {
      state.busy = false;
      updateToolbar();
      if (publishDialog.open) publishDialog.close();
      showNotice('error', error.message || 'Publishing failed. Please try again.');
      toast('Publishing failed.', 'error');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Import / export                                                    */
  /* ------------------------------------------------------------------ */

  function exportDataFile() {
    download('data.js', serializeData(state.games), 'text/javascript;charset=utf-8');
    toast('data.js downloaded.', 'success');
  }

  function exportJsonBackup() {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      status: deepClone(STATUS),
      games: state.games.map(stripGame),
    };
    download('bouncebyte-catalogue.json', JSON.stringify(payload, null, 2), 'application/json');
    toast('JSON backup downloaded.', 'success');
  }

  async function importJsonFile(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const source = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.games) ? parsed.games : null;
      if (!source) throw new Error('The backup does not contain a games array.');

      const games = source.map((item) => normaliseGame(item));
      const ids = new Set();
      games.forEach((game, index) => {
        const id = String(game.id || '').trim();
        if (!game.title.trim()) throw new Error(`Game ${index + 1} has no title.`);
        if (!id) throw new Error(`Game ${index + 1} has no URL id.`);
        if (!isValidId(id)) throw new Error(`Game ${index + 1} has an invalid URL id (“${id}”).`);
        if (ids.has(id)) throw new Error(`The backup contains the URL id “${id}” more than once.`);
        ids.add(id);
      });

      if (state.dirty && !window.confirm('Replace the current draft with this backup? Unsaved changes will be lost.')) {
        return;
      }

      state.games = games;
      state.games.forEach((game) => { game._key = nextKey(); });
      state.selectedKey = state.games[0] ? state.games[0]._key : null;
      state.pending.clear();
      state.search = '';
      const search = $('#gameSearch');
      if (search) search.value = '';
      state.dirty = true;
      state.hasPublished = false;
      renderGameList();
      renderEditor();
      updateToolbar();
      showNotice('success', `Imported ${games.length} game${games.length === 1 ? '' : 's'} from the JSON backup.`);
    } catch (error) {
      showNotice('error', `Could not import that backup: ${error.message}`);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Events and init                                                    */
  /* ------------------------------------------------------------------ */

  function bindEvents() {
    $('#addGame')?.addEventListener('click', addGame);

    $('#gameSearch')?.addEventListener('input', (event) => {
      state.search = event.target.value;
      renderGameList();
    });

    gameList?.addEventListener('click', (event) => {
      const select = event.target.closest('[data-select-game]');
      if (select) {
        selectGame(select.getAttribute('data-select-game'));
        return;
      }
      const move = event.target.closest('[data-move-game]');
      if (move) {
        moveGame(move.getAttribute('data-move-game'), Number(move.getAttribute('data-direction')));
      }
    });

    editor?.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="add-game"]')) {
        addGame();
        return;
      }
      if (event.target.closest('#duplicateGame')) {
        duplicateGame();
        return;
      }
      if (event.target.closest('#deleteGame')) {
        deleteGame();
        return;
      }

      const game = getSelectedGame();
      if (!game) return;

      const cover = event.target.closest('[data-shot-cover]');
      if (cover) {
        const index = Number(cover.getAttribute('data-shot-cover'));
        if (Number.isInteger(index) && game.shots[index]) {
          const [shot] = game.shots.splice(index, 1);
          game.shots.unshift(shot);
          markDirty();
          renderScreenshots();
          renderPreviewCard();
        }
        return;
      }

      const up = event.target.closest('[data-shot-up]');
      if (up) {
        const index = Number(up.getAttribute('data-shot-up'));
        if (index > 0) {
          [game.shots[index - 1], game.shots[index]] = [game.shots[index], game.shots[index - 1]];
          markDirty();
          renderScreenshots();
          renderPreviewCard();
        }
        return;
      }

      const down = event.target.closest('[data-shot-down]');
      if (down) {
        const index = Number(down.getAttribute('data-shot-down'));
        if (index < game.shots.length - 1) {
          [game.shots[index + 1], game.shots[index]] = [game.shots[index], game.shots[index + 1]];
          markDirty();
          renderScreenshots();
          renderPreviewCard();
        }
        return;
      }

      const remove = event.target.closest('[data-shot-remove]');
      if (remove) {
        const index = Number(remove.getAttribute('data-shot-remove'));
        if (Number.isInteger(index) && game.shots[index]) {
          if (!window.confirm('Remove this screenshot from the draft? The image file stays in the repository.')) return;
          game.shots.splice(index, 1);
          markDirty();
          renderScreenshots();
          renderPreviewCard();
          cleanupUnusedPending();
        }
        return;
      }

      const replace = event.target.closest('[data-shot-replace]');
      if (replace) {
        const index = Number(replace.getAttribute('data-shot-replace'));
        if (Number.isInteger(index) && replaceInput) {
          state.replacingIndex = index;
          replaceInput.value = '';
          replaceInput.click();
        }
        return;
      }

      if (event.target.closest('#addShotPath')) {
        addShotByPath();
      }
    });

    editor?.addEventListener('input', (event) => {
      if (event.target.closest('#gameForm')) handleFormField(event.target);
    });

    editor?.addEventListener('change', (event) => {
      if (event.target.id === 'shotFiles') {
        const files = event.target.files;
        event.target.value = '';
        handleAddFiles(files);
        return;
      }
      if (event.target.id === 'optimiseUploads') {
        state.optimiseUploads = event.target.checked;
        return;
      }
      if (event.target.matches('[data-shot-ratio]')) {
        const game = getSelectedGame();
        if (!game) return;
        const index = Number(event.target.getAttribute('data-shot-ratio'));
        if (game.shots[index]) {
          game.shots[index].ratio = event.target.value === 'portrait' ? 'portrait' : 'landscape';
          markDirty();
          renderScreenshots();
          renderPreviewCard();
        }
        return;
      }
      if (event.target.closest('#gameForm')) handleFormField(event.target);
    });

    editor?.addEventListener('focusout', (event) => {
      const target = event.target;
      if (!target.closest('#gameForm') || !target.name) return;
      const game = getSelectedGame();
      if (!game) return;
      const name = target.name === 'accentText' ? 'accent' : target.name === 'accentDeepText' ? 'accentDeep' : target.name;
      const errors = validateGame(game, state.games.indexOf(game));
      setFieldError(name, errors[name] || '');
    });

    editor?.addEventListener('keydown', (event) => {
      if (event.target.id === 'shotPathInput' && event.key === 'Enter') {
        event.preventDefault();
        addShotByPath();
      }
    });

    editor?.addEventListener('submit', (event) => event.preventDefault());

    $('#exportButton')?.addEventListener('click', exportDataFile);
    $('#downloadData')?.addEventListener('click', exportDataFile);
    $('#exportJson')?.addEventListener('click', exportJsonBackup);
    $('#importJson')?.addEventListener('click', () => $('#importFile')?.click());
    $('#importFile')?.addEventListener('change', async (event) => {
      const file = event.target.files && event.target.files[0];
      event.target.value = '';
      if (file) await importJsonFile(file);
    });

    publishButton?.addEventListener('click', openPublishDialog);

    publishDialog?.addEventListener('cancel', (event) => {
      if (state.busy) event.preventDefault();
    });

    document.addEventListener('click', (event) => {
      const close = event.target.closest('[data-close-dialog]');
      if (close) {
        const dialog = close.closest('dialog');
        if (dialog === publishDialog && state.busy) return;
        dialog?.close();
      }
    });

    notice?.addEventListener('click', (event) => {
      if (event.target.closest('.admin-notice-close')) notice.hidden = true;
    });

    window.addEventListener('beforeunload', (event) => {
      if (!state.dirty) return;
      event.preventDefault();
      event.returnValue = '';
    });
  }

  async function loadLocalDataText() {
    try {
      const response = await fetch('js/data.js', { cache: 'no-store' });
      if (response.ok) state.localDataText = await response.text();
    } catch (_) {
      /* A local file:// preview cannot fetch; the rest of the editor still works. */
    }
  }

  function init() {
    const source = Array.isArray(DATA.GAMES) ? DATA.GAMES : [];
    state.games = source.map(normaliseGame);
    state.games.forEach((game) => { game._key = nextKey(); });
    state.selectedKey = state.games[0] ? state.games[0]._key : null;

    initConnectionPanel();
    if (replaceInput === null) initReplaceInput();
    bindEvents();
    renderGameList();
    renderEditor();
    updateToolbar();

    loadLocalDataText().finally(() => {
      if (state.token && state.connection.status === 'disconnected') connectGitHub();
    });
  }

  init();
})();
