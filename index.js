(() => {
  'use strict';

  const previousInstance = window.XJCChajian;
  previousInstance?.dispose?.();
  document.querySelectorAll('#xjc-chajian-root, #xjc-chajian-floating-ball, #xjc-chajian-settings').forEach((node) => node.remove());

  const MODULE = 'xjcChajian';
  const INSTANCE_ID = `xjc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const ROOT_ID = 'xjc-chajian-root';
  const BALL_ID = 'xjc-chajian-floating-ball';
  const TOKEN_KEY = 'xjc-chajian.guest-token';
  const WORLD_KEY = 'xjc-chajian.guest-world';
  const USER_KEY = 'xjc-chajian.guest-user';
  const CACHE_PREFIX = 'xjc-chajian.plays-cache.v1:';
  const PENDING_PREFIX = 'xjc-chajian.plays-pending.v1:';
  const BUNDLE_DB = 'xjc-chajian';
  const BUNDLE_DB_VERSION = 2;
  const BUNDLE_STORE = 'content';
  const BUNDLE_PENDING_STORE = 'pending';
  const CACHE_SCHEMA_VERSION = 2;
  const PREFERENCES_KEY = 'xjc-chajian.play-preferences.v1';
  const SORT_MODES = [
    { id: 'createdDesc', field: 'createdAt', direction: 'desc', fieldIcon: 'fa-upload', directionIcon: 'fa-arrow-down-long', label: '上传时间（新→旧）' },
    { id: 'createdAsc', field: 'createdAt', direction: 'asc', fieldIcon: 'fa-upload', directionIcon: 'fa-arrow-up-long', label: '上传时间（旧→新）' },
    { id: 'updatedDesc', field: 'updatedAt', direction: 'desc', fieldIcon: 'fa-clock-rotate-left', directionIcon: 'fa-arrow-down-long', label: '更新时间（新→旧）' },
    { id: 'updatedAsc', field: 'updatedAt', direction: 'asc', fieldIcon: 'fa-clock-rotate-left', directionIcon: 'fa-arrow-up-long', label: '更新时间（旧→新）' },
  ];
  const SORT_MODE_IDS = SORT_MODES.map((mode) => mode.id);
  const DEFAULT_SORT_MODE = 'createdDesc';
  const DEFAULT_API = 'https://mini-theater-review-loop.pages.dev';
  const DISPLAY_NAME = '不知名小剧场';
  const DEFAULT_SETTINGS = {
    apiBaseUrl: DEFAULT_API,
    magicWandEnabled: true,
    floatingBallEnabled: true,
    settingsCollapsed: false,
    floatingBallPosition: { right: 20, bottom: 24 },
  };

  let settings;
  let root;
  let panel;
  let floatingBall;
  let wandEntry;
  let wandObserver;
  let currentPlay = null;
  let experimentalOpen = false;
  let randomOpen = false;
  let randomMode = 'repeatable';
  let randomResult = null;
  let detailParentView = 'browser';
  let detailLoading = false;
  let detailContinuations = [];
  let detailError = '';
  let panelHistoryActive = false;
  let detailHistoryActive = false;
  let childHistoryActive = false;
  let historyTransitionPending = false;
  let currentPage = 1;
  let listScrollTop = 0;
  let listSnapshotIds = [];
  let searchText = '';
  let searchDraft = '';
  let categoryFilter = '';
  let categoryDraft = '';
  let authorFilter = '';
  let authorDraft = '';
  let preferenceView = 'all';
  let preferenceMenuOpen = false;
  let themeMenuOpen = false;
  let pageSize = 30;
  let pageInput = '';
  let detailRequestGeneration = 0;
  let allPlays = [];
  let pendingPlays = null;
  let pendingVersion = '';
  let pendingUpdateCount = 0;
  let cacheVersion = '';
  let cacheScope = '';
  let cacheBundleComplete = false;
  let cacheWritePromise = Promise.resolve();
  let loading = false;
  let syncing = false;
  let sendBusy = false;
  let disposed = false;
  let sessionGeneration = 0;
  let downloadProgress = {
    phase: 'idle',
    label: '',
    loadedBytes: 0,
    totalBytes: 0,
    determinate: false,
    percent: 0,
  };
  let downloadStatus = 'idle';
  let activeDownloadController = null;
  let transportMode = 'unknown';
  let transportBaseUrl = '';
  let transportPromise;
  let transportProbeAttempts = 0;
  const listeners = [];

  const context = () => window.SillyTavern?.getContext?.() ?? {};
  const isTauriTavern = () => Boolean(window.__TAURITAVERN__ || window.__TAURI__ || window.__TAURI_INTERNALS__);
  const storage = window.localStorage;

  function withTimeout(promise, ms, message = '操作超时') {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(message)), ms);
      }),
    ]).finally(() => window.clearTimeout(timer));
  }

  function nextPaint() {
    return new Promise((resolve) => window.setTimeout(resolve, 0));
  }

  function bundleScope() {
    const w = world();
    return `${String(settings.apiBaseUrl || DEFAULT_API).replace(/\/$/, '')}|${w?.id ?? w?.name ?? ''}|${username()}`;
  }

  function openBundleDb() {
    if (!window.indexedDB) return Promise.reject(new Error('当前环境不支持本地数据库。'));
    return new Promise((resolve, reject) => {
      const request = window.indexedDB.open(BUNDLE_DB, BUNDLE_DB_VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(BUNDLE_STORE)) request.result.createObjectStore(BUNDLE_STORE, { keyPath: 'scope' });
        if (!request.result.objectStoreNames.contains(BUNDLE_PENDING_STORE)) request.result.createObjectStore(BUNDLE_PENDING_STORE, { keyPath: 'scope' });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(db);
      };
      request.onblocked = () => reject(new Error('本地数据库被其他页面占用。'));
      request.onerror = () => reject(request.error || new Error('本地数据库打开失败。'));
    });
  }

  async function readBundleStore(storeName, scope = bundleScope()) {
    const db = await openBundleDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName, 'readonly').objectStore(storeName).get(scope);
      request.onsuccess = () => { db.close(); resolve(request.result || null); };
      request.onerror = () => { db.close(); reject(request.error || new Error('本地数据读取失败。')); };
    });
  }

  async function writeBundleStore(storeName, record, scope = bundleScope()) {
    const db = await openBundleDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName, 'readwrite').objectStore(storeName).put({ ...record, scope });
      request.onsuccess = () => { db.close(); resolve(true); };
      request.onerror = () => { db.close(); reject(request.error || new Error('本地数据保存失败。')); };
    });
  }

  function readBundleDb(scope) {
    return readBundleStore(BUNDLE_STORE, scope);
  }

  function writeBundleDb(record, scope) {
    return writeBundleStore(BUNDLE_STORE, record, scope);
  }

  function readPendingDb(scope) {
    return readBundleStore(BUNDLE_PENDING_STORE, scope);
  }

  function writePendingDb(record, scope) {
    return writeBundleStore(BUNDLE_PENDING_STORE, record, scope);
  }

  async function deleteBundleStore(storeName, scope = bundleScope()) {
    const db = await openBundleDb();
    return new Promise((resolve, reject) => {
      const request = db.transaction(storeName, 'readwrite').objectStore(storeName).delete(scope);
      request.onsuccess = () => { db.close(); resolve(true); };
      request.onerror = () => { db.close(); reject(request.error || new Error('本地数据清理失败。')); };
    });
  }

  async function clearBundleDb(scope = bundleScope()) {
    try {
      await deleteBundleStore(BUNDLE_STORE, scope);
      await deleteBundleStore(BUNDLE_PENDING_STORE, scope);
    } catch { /* localStorage remains available as a fallback */ }
  }

  function getSettings() {
    const ctx = context();
    ctx.extensionSettings ??= {};
    const existing = ctx.extensionSettings[MODULE];
    settings = { ...DEFAULT_SETTINGS, ...(existing && typeof existing === 'object' ? existing : {}) };
    settings.floatingBallPosition = {
      ...DEFAULT_SETTINGS.floatingBallPosition,
      ...(existing?.floatingBallPosition || {}),
    };
    ctx.extensionSettings[MODULE] = settings;
    ctx.saveSettingsDebounced?.();
    return settings;
  }

  function saveSettings() {
    const ctx = context();
    if (ctx.extensionSettings) ctx.extensionSettings[MODULE] = settings;
    ctx.saveSettingsDebounced?.();
    refreshEntryPoints();
  }

  function apiUrl(path) {
    return `${String(settings.apiBaseUrl || DEFAULT_API).replace(/\/$/, '')}${path}`;
  }

  function proxyUrl(target) {
    return `/proxy/${encodeURIComponent(target)}`;
  }

  function resetTransport() {
    transportMode = 'unknown';
    transportBaseUrl = '';
    transportPromise = undefined;
    transportProbeAttempts = 0;
  }

  const connectionError = () => new Error('无法连接小剧场，请检查网络、网站地址或酒馆的跨域/代理配置。');

  function isValidWorldResponse(data) {
    const worldData = data?.world || data;
    return Boolean(worldData && typeof worldData === 'object' && (worldData.id != null || worldData.name));
  }

  async function fetchWithTimeout(url, options = {}, timeout = 6000) {
    const controller = options.signal ? null : new AbortController();
    const signal = options.signal || controller.signal;
    const timer = window.setTimeout(() => controller?.abort(), timeout);
    try {
      return await fetch(url, { ...options, signal });
    } finally {
      window.clearTimeout(timer);
    }
  }

  function abortDownload() {
    activeDownloadController?.abort();
    activeDownloadController = null;
  }

  async function chooseTransport(forceProbe = false) {
    const base = String(settings.apiBaseUrl || DEFAULT_API).replace(/\/$/, '');
    if (!forceProbe && transportBaseUrl === base && transportMode !== 'unknown') {
      if (!(isTauriTavern() && transportMode === 'direct' && transportProbeAttempts === 1)) return transportMode;
      forceProbe = true;
    }
    if (!isTauriTavern()) {
      transportMode = 'direct';
      transportBaseUrl = base;
      return transportMode;
    }
    if (transportPromise && transportBaseUrl === base) return transportPromise;
    transportBaseUrl = base;
    transportPromise = (async () => {
      transportProbeAttempts += 1;
      try {
        const response = await fetchWithTimeout(proxyUrl(`${base}/api/guest/default-world`), { headers: { Accept: 'application/json' } });
        const contentType = response.headers.get('content-type') || '';
        const data = contentType.includes('json') ? await response.json() : null;
        if (response.ok && contentType.includes('json') && isValidWorldResponse(data)) {
          transportMode = 'proxy';
          transportProbeAttempts = 0;
          return transportMode;
        }
      } catch { /* fall through to one retry on the next request */ }
      transportMode = 'direct';
      return transportMode;
    })();
    try { return await transportPromise; } finally { transportPromise = undefined; }
  }

  function token() {
    return storage.getItem(TOKEN_KEY) || '';
  }

  function world() {
    try { return JSON.parse(storage.getItem(WORLD_KEY) || 'null'); } catch { return null; }
  }

  function setSession(data) {
    if (data?.token) storage.setItem(TOKEN_KEY, data.token);
    if (data?.world) storage.setItem(WORLD_KEY, JSON.stringify(data.world));
    if (data?.username) storage.setItem(USER_KEY, data.username);
  }

  function username() {
    return storage.getItem(USER_KEY) || '';
  }

  function cacheKey() {
    const w = world();
    return `${CACHE_PREFIX}${encodeURIComponent(`${String(settings.apiBaseUrl || DEFAULT_API).replace(/\/$/, '')}|${w?.id ?? w?.name ?? ''}|${username()}`)}`;
  }

  function pendingKey() {
    const key = cacheKey().slice(CACHE_PREFIX.length);
    return `${PENDING_PREFIX}${key}`;
  }

  function validCacheRecord(record, expectedScope = '') {
    return Boolean(record && record.schemaVersion === CACHE_SCHEMA_VERSION && (!expectedScope || record.scope === expectedScope) && Array.isArray(record.items));
  }

  function readCache() {
    try {
      const scope = cacheKey();
      const parsed = JSON.parse(storage.getItem(scope) || 'null');
      if (!validCacheRecord(parsed, scope)) {
        if (parsed) storage.removeItem(scope);
        return null;
      }
      return parsed;
    } catch {
      storage.removeItem(cacheKey());
      return null;
    }
  }

  function readPending() {
    try {
      const parsed = JSON.parse(storage.getItem(pendingKey()) || 'null');
      if (!parsed || !Array.isArray(parsed.items)) return null;
      return { ...parsed, schemaVersion: CACHE_SCHEMA_VERSION, scope: bundleScope() };
    } catch {
      storage.removeItem(pendingKey());
      return null;
    }
  }

  function writeCache(items, version = cacheVersion, bundleComplete = cacheBundleComplete) {
    const scope = cacheKey();
    const payload = { schemaVersion: CACHE_SCHEMA_VERSION, scope, bundleComplete: Boolean(bundleComplete), version: String(version || ''), fetchedAt: Date.now(), items };
    cacheWritePromise = cacheWritePromise.then(async () => {
      let localSaved = true;
      try { storage.setItem(scope, JSON.stringify(payload)); } catch { localSaved = false; }
      let idbSaved = false;
      try {
        await withTimeout(writeBundleDb(payload, scope), 6000, '本地缓存写入超时');
        idbSaved = true;
      } catch { /* localStorage or in-memory cache remains usable */ }
      const saved = localSaved || idbSaved;
      if (saved) {
        cacheVersion = payload.version;
        cacheScope = scope;
        cacheBundleComplete = payload.bundleComplete;
      }
      return saved;
    }).catch(() => false);
    return cacheWritePromise;
  }

  function writePending(items, version, count) {
    const scope = bundleScope();
    const payload = { schemaVersion: CACHE_SCHEMA_VERSION, scope, baseVersion: String(cacheVersion || ''), version: String(version || ''), fetchedAt: Date.now(), count, items };
    try { storage.setItem(pendingKey(), JSON.stringify(payload)); } catch { /* pending cache is optional */ }
    void writePendingDb(payload, scope).catch(() => undefined);
  }

  function clearPending(scope = bundleScope(), pendingStorageKey = pendingKey()) {
    pendingPlays = null;
    pendingVersion = '';
    pendingUpdateCount = 0;
    try { storage.removeItem(pendingStorageKey); } catch { /* pending cache is optional */ }
    void deleteBundleStore(BUNDLE_PENDING_STORE, scope).catch(() => undefined);
  }

  async function restorePending() {
    let pending = readPending();
    try {
      const durable = await withTimeout(readPendingDb(bundleScope()), 2500, '读取待更新缓存超时');
      if (durable && validCacheRecord(durable, bundleScope()) && (!pending || Number(durable.fetchedAt || 0) >= Number(pending.fetchedAt || 0))) pending = durable;
    } catch { /* localStorage remains the fallback */ }
    if (!pending || String(pending.baseVersion || '') !== String(cacheVersion || '')) {
      try { storage.removeItem(pendingKey()); } catch { /* pending cache is optional */ }
      try { await deleteBundleStore(BUNDLE_PENDING_STORE); } catch { /* pending cache is optional */ }
      return;
    }
    pendingPlays = pending.items;
    pendingVersion = pending.version || '';
    pendingUpdateCount = Number.isFinite(Number(pending.count))
      ? Number(pending.count)
      : countNewPlays(allPlays, pending.items);
  }

  function clearContentCache(scope = bundleScope()) {
    const previousCacheKey = `${CACHE_PREFIX}${encodeURIComponent(scope)}`;
    const previousPendingKey = `${PENDING_PREFIX}${encodeURIComponent(scope)}`;
    allPlays = [];
    pendingPlays = null;
    pendingVersion = '';
    pendingUpdateCount = 0;
    cacheVersion = '';
    cacheScope = '';
    cacheBundleComplete = false;
    try {
      storage.removeItem(previousCacheKey);
      storage.removeItem(previousPendingKey);
    } catch { /* localStorage remains available as a fallback */ }
    panel?.removeAttribute('data-items');
    void clearBundleDb(scope);
  }

  function normalizePlayList(data) {
    const items = Array.isArray(data) ? data : (data?.items || data?.plays || []);
    const bundleContinuationsIncluded = data && !Array.isArray(data)
      ? data.continuationsIncluded === true
      : false;
    return Array.isArray(items)
      ? items.map((item) => normalizePlay(item, bundleContinuationsIncluded)).filter(Boolean)
      : [];
  }

  function displayText(value, fallback = '') {
    if (value == null) return fallback;
    const text = String(value).trim();
    return text && text !== 'null' && text !== 'undefined' ? text : fallback;
  }

  function normalizeContinuation(value) {
    if (!value || typeof value !== 'object') return null;
    const content = displayText(value.content ?? value.text ?? value.body);
    if (!content) return null;
    return {
      id: displayText(value.id),
      order: Number.isFinite(Number(value.order ?? value.index)) ? Number(value.order ?? value.index) : 0,
      content,
      summary: displayText(value.summary),
      nickname: displayText(value.nickname ?? value.authorName ?? value.author),
    };
  }

  function normalizeContinuations(value) {
    const source = Array.isArray(value) ? value : (value?.items || value?.continuations || value?.data || []);
    return Array.isArray(source) ? source.map(normalizeContinuation).filter(Boolean) : [];
  }

  function normalizePlay(value, bundleContinuationsIncluded = false) {
    if (!value || typeof value !== 'object') return null;
    const hasContinuationField = Object.prototype.hasOwnProperty.call(value, 'continuations')
      || Object.prototype.hasOwnProperty.call(value, 'continuation')
      || Object.prototype.hasOwnProperty.call(value, 'extensions');
    const continuationSource = value.continuations ?? value.continuation ?? value.extensions ?? [];
    const continuationsIncluded = value.continuationsIncluded === true
      || bundleContinuationsIncluded
      || (hasContinuationField && value.continuationsComplete !== false);
    return {
      ...value,
      id: displayText(value.id),
      title: displayText(value.title, `未命名${DISPLAY_NAME}`),
      authorName: displayText(value.authorName ?? value.nickname ?? value.author),
      category: categoryParts(value.category),
      summary: displayText(value.summary),
      contentPreview: displayText(value.contentPreview ?? value.preview),
      content: value.content == null ? '' : displayText(value.content),
      continuations: normalizeContinuations(continuationSource),
      continuationsIncluded,
      continuationsComplete: continuationsIncluded,
    };
  }

  function categoryParts(value) {
    const values = Array.isArray(value) ? value : String(value ?? '').split('|');
    return [...new Set(values.map((item) => displayText(item)).filter(Boolean))];
  }

  function hasCompleteContent(items) {
    return Array.isArray(items) && items.length > 0 && items.every((play) => typeof play?.content === 'string');
  }

  function isCompleteBundleRecord(record) {
    return Boolean(record?.bundleComplete === true && hasCompleteContent(record.items));
  }

  let preferenceState = null;

  function normalizeIdList(value) {
    return [...new Set((Array.isArray(value) ? value : []).map((id) => displayText(id)).filter(Boolean))];
  }

  function normalizePreferences(value) {
    const playStatus = {};
    if (value?.playStatus && typeof value.playStatus === 'object') {
      Object.entries(value.playStatus).forEach(([id, status]) => {
        const key = displayText(id);
        if (key && (status === 'played' || status === 'skipped')) playStatus[key] = status;
      });
    }
    return {
      favorites: normalizeIdList(value?.favorites),
      bookmarks: normalizeIdList(value?.bookmarks),
      playStatus,
      cardActionsVisible: value?.cardActionsVisible === true,
      themeMode: ['tavern', 'dark', 'light'].includes(value?.themeMode) ? value.themeMode : 'tavern',
      sortMode: SORT_MODE_IDS.includes(value?.sortMode) ? value.sortMode : DEFAULT_SORT_MODE,
    };
  }

  function preferences() {
    if (preferenceState) return preferenceState;
    try {
      preferenceState = normalizePreferences(JSON.parse(storage.getItem(PREFERENCES_KEY) || 'null'));
    } catch {
      preferenceState = normalizePreferences(null);
    }
    return preferenceState;
  }

  function savePreferences(next) {
    preferenceState = normalizePreferences(next);
    try { storage.setItem(PREFERENCES_KEY, JSON.stringify(preferenceState)); } catch { /* in-memory preferences remain usable */ }
    return preferenceState;
  }

  function isPreferenceMarked(listName, id) {
    return preferences()[listName].includes(String(id));
  }

  function togglePreferenceMark(listName, id) {
    const key = String(id || '');
    if (!key) return false;
    const current = preferences();
    const marked = current[listName].includes(key);
    const nextList = marked
      ? current[listName].filter((item) => item !== key)
      : [key, ...current[listName]];
    savePreferences({ ...current, [listName]: nextList });
    return !marked;
  }

  function getPlayStatus(id) {
    return preferences().playStatus[String(id || '')] || '';
  }

  function cardActionsHidden() {
    return preferences().cardActionsVisible !== true;
  }

  function setCardActionsHidden(hidden) {
    const current = preferences();
    savePreferences({ ...current, cardActionsVisible: !hidden });
  }

  function themeMode() {
    return preferences().themeMode || 'tavern';
  }

  function setThemeMode(mode) {
    if (!['tavern', 'dark', 'light'].includes(mode)) return;
    const current = preferences();
    savePreferences({ ...current, themeMode: mode });
    applyTheme();
  }

  function sortMode() {
    return preferences().sortMode || DEFAULT_SORT_MODE;
  }

  function sortModeInfo() {
    return SORT_MODES.find((mode) => mode.id === sortMode()) || SORT_MODES[0];
  }

  function setSortMode(mode) {
    if (!SORT_MODE_IDS.includes(mode)) return;
    const current = preferences();
    savePreferences({ ...current, sortMode: mode });
  }

  function nextSortMode() {
    const index = SORT_MODES.findIndex((mode) => mode.id === sortMode());
    return SORT_MODES[(index + 1) % SORT_MODES.length].id;
  }

  function playTimeValue(play, field) {
    const raw = displayText(play?.[field]);
    const time = Date.parse(raw);
    return Number.isFinite(time) ? time : 0;
  }

  function sortPlays(items) {
    const mode = sortModeInfo();
    const direction = mode.direction === 'asc' ? 1 : -1;
    return [...items].sort((left, right) => {
      const diff = playTimeValue(left, mode.field) - playTimeValue(right, mode.field);
      if (diff !== 0) return diff * direction;
      return String(left.id).localeCompare(String(right.id));
    });
  }

  function colorLuminance(value) {
    const text = String(value || '').trim();
    const rgb = text.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (rgb) {
      const [r, g, b] = rgb.slice(1, 4).map(Number);
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
    const hex = text.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const raw = hex[1].length === 3 ? hex[1].split('').map((ch) => `${ch}${ch}`).join('') : hex[1];
      const r = parseInt(raw.slice(0, 2), 16);
      const g = parseInt(raw.slice(2, 4), 16);
      const b = parseInt(raw.slice(4, 6), 16);
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
    return null;
  }

  function isTavernLightTheme() {
    try {
      const styles = window.getComputedStyle(document.body);
      const luminance = colorLuminance(styles.getPropertyValue('--SmartThemeBodyColor'))
        ?? colorLuminance(styles.color);
      if (luminance != null) return luminance < 0.55;
    } catch { /* default to dark surface */ }
    return false;
  }

  function applyTheme() {
    const target = root || document.getElementById(ROOT_ID);
    if (!target) return;
    const mode = themeMode();
    target.classList.remove('xjc-theme-tavern', 'xjc-theme-dark', 'xjc-theme-light', 'xjc-tavern-light');
    target.classList.add(`xjc-theme-${mode}`);
    target.classList.toggle('xjc-follow-theme', mode === 'tavern');
    if (mode === 'tavern') target.classList.toggle('xjc-tavern-light', isTavernLightTheme());
  }

  function setPlayStatus(id, status) {
    const key = String(id || '');
    if (!key) return;
    const current = preferences();
    const nextStatus = { ...current.playStatus };
    if (status === 'played' || status === 'skipped') nextStatus[key] = status;
    else delete nextStatus[key];
    savePreferences({ ...current, playStatus: nextStatus });
  }

  function visiblePlays() {
    const query = searchText.trim().toLowerCase();
    const prefs = preferences();
    const bookmarkIds = new Set(prefs.bookmarks);
    const favoriteIds = new Set(prefs.favorites);
    return sortPlays(allPlays.filter((play) => {
      const id = String(play.id);
      if (preferenceView === 'bookmarks' && !bookmarkIds.has(id)) return false;
      if (preferenceView === 'favorites' && !favoriteIds.has(id)) return false;
      if (preferenceView === 'played' && prefs.playStatus[id] !== 'played') return false;
      if (preferenceView === 'skipped' && prefs.playStatus[id] !== 'skipped') return false;
      const categories = categoryParts(play.category);
      if (categoryFilter && !categories.includes(categoryFilter)) return false;
      if (authorFilter && displayText(play.authorName) !== authorFilter) return false;
      if (!query) return true;
      return [play.title, play.authorName, categories.join(' '), play.summary, play.contentPreview]
        .some((value) => String(value || '').toLowerCase().includes(query));
    }));
  }

  function categories() {
    return [...new Set(allPlays.flatMap((play) => categoryParts(play.category)))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }

  function authors() {
    return [...new Set(allPlays.map((play) => displayText(play.authorName)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }

  function hasPendingUpdate() {
    return Array.isArray(pendingPlays);
  }

  function pendingLabel() {
    return pendingUpdateCount > 0 ? `+${pendingUpdateCount}` : '更新';
  }

  function countNewPlays(current, next) {
    const ids = new Set(current.map((play) => String(play.id)));
    return next.filter((play) => !ids.has(String(play.id))).length;
  }

  function playSignature(play) {
    return JSON.stringify(play);
  }

  function hasPlayChanges(current, next) {
    if (current.length !== next.length) return true;
    const currentById = new Map(current.map((play) => [String(play.id), play]));
    return next.some((play) => playSignature(currentById.get(String(play.id))) !== playSignature(play));
  }

  function playMetaSignature(play) {
    return JSON.stringify([
      String(play?.id ?? ''),
      displayText(play?.title),
      displayText(play?.authorName),
      categoryParts(play?.category),
      displayText(play?.summary),
      displayText(play?.updatedAt),
    ]);
  }

  async function fetchPlayContents(ids) {
    const unique = [...new Set(ids.map((id) => String(id)).filter(Boolean))];
    const contents = new Map();
    for (let index = 0; index < unique.length; index += 200) {
      const chunk = unique.slice(index, index + 200);
      const response = await api.contents(chunk);
      const rows = Array.isArray(response) ? response : (response?.items || response?.contents || []);
      rows.forEach((row) => {
        const id = displayText(row?.id);
        if (id) contents.set(id, row?.content == null ? '' : String(row.content));
      });
    }
    return contents;
  }

  async function fetchApiSnapshot(targetVersion = '', options = {}) {
    setDownloadProgress({ phase: 'checking', label: '静态数据包尚未更新，正在通过接口获取最新小剧场…' });
    const data = await api.plays(Boolean(options.fresh));
    const remote = normalizePlayList(data);
    if (!remote.length) throw new Error('接口未返回可用的小剧场内容。');
    const cachedById = new Map(allPlays.map((play) => [String(play.id), play]));
    const changed = remote.filter((play) => {
      const old = cachedById.get(String(play.id));
      return !old || playMetaSignature(old) !== playMetaSignature(play) || !displayText(old.content);
    });
    const contents = await fetchPlayContents(changed.map((play) => play.id));
    const changedIds = new Set(changed.map((play) => String(play.id)));
    const items = remote.map((play) => {
      const id = String(play.id);
      const old = cachedById.get(id);
      if (!changedIds.has(id) && old) return old;
      const content = contents.has(id) ? contents.get(id) : (displayText(old?.content) || displayText(play.content));
      const next = { ...play, content, contentPreview: content.slice(0, 160) };
      if (old?.continuationsIncluded === true) {
        next.continuations = Array.isArray(old.continuations) ? old.continuations : [];
        next.continuationsIncluded = true;
        next.continuationsComplete = old.continuationsComplete !== false;
      }
      return normalizePlay(next, false);
    });
    return { schemaVersion: 1, bundleVersion: String(targetVersion || ''), source: 'api', items };
  }

  async function mergePendingPlays() {
    if (!Array.isArray(pendingPlays)) return;
    const cachedById = new Map(allPlays.map((play) => [String(play.id), play]));
    const merged = pendingPlays.map((play) => ({ ...cachedById.get(String(play.id)), ...play }));
    const saved = await writeCache(merged, pendingVersion || cacheVersion, true);
    if (!saved) return;
    allPlays = merged;
    clearPending();
    currentPage = 1;
    listScrollTop = 0;
    render();
  }

  function listSummary(play) {
    const summary = displayText(play?.summary);
    const content = displayText(play?.content);
    const preview = displayText(play?.contentPreview);
    if (!summary || summary === content || summary === preview) return '暂无简介';
    return summary;
  }

  function firstContentLine(play) {
    const content = displayText(play?.content) || displayText(play?.contentPreview);
    const line = content.split(/\r?\n/).map((item) => item.trim()).find(Boolean) || '';
    return line || listSummary(play);
  }

  const CARD_ICONS = {
    author: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><path d="M5 20c.7-3.4 3.3-5.2 7-5.2s6.3 1.8 7 5.2"/></svg>',
    category: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.2"/></svg>',
    summary: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5h16v11H10l-4.5 3v-3H4z"/><path d="M8 9.2h8M8 12.6h5"/></svg>',
  };

  function rerenderKeepingListScroll() {
    const list = panel?.querySelector('[data-list]');
    if (list) listScrollTop = list.scrollTop;
    render();
    const nextList = panel?.querySelector('[data-list]');
    if (nextList) nextList.scrollTop = listScrollTop;
  }

  function locatePlayInList(playId) {
    const id = String(playId || '');
    if (!id) return;
    if (!allPlays.some((play) => String(play.id) === id)) {
      message('这篇小剧场已不在本地列表中。', 'info');
      return;
    }
    preferenceView = 'all';
    preferenceMenuOpen = false;
    themeMenuOpen = false;
    categoryFilter = '';
    categoryDraft = '';
    authorFilter = '';
    authorDraft = '';
    searchText = '';
    searchDraft = '';
    pageInput = '';
    const items = visiblePlays();
    const index = items.findIndex((play) => String(play.id) === id);
    if (index < 0) {
      message('没有在列表中找到这篇小剧场。', 'info');
      return;
    }
    currentPage = Math.floor(index / pageSize) + 1;
    listScrollTop = 0;
    render();
    const list = panel?.querySelector('[data-list]');
    const target = [...(list?.querySelectorAll('[data-play-id]') || [])].find((node) => node.dataset.playId === id);
    if (!list || !target) return;
    const card = target.closest('.xjc-card-wrap') || target;
    const listRect = list.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    list.scrollTop += targetRect.top - listRect.top - Math.max(0, (list.clientHeight - targetRect.height) / 2);
    listScrollTop = list.scrollTop;
    card.classList.remove('xjc-card-locate-flash');
    void card.offsetWidth;
    card.classList.add('xjc-card-locate-flash');
    window.setTimeout(() => card.classList.remove('xjc-card-locate-flash'), 2200);
    message('已定位到列表中的位置', 'info');
  }

  function cardIcon(name) {
    const icon = html('span', { class: 'xjc-row-icon', 'aria-hidden': 'true' });
    icon.innerHTML = CARD_ICONS[name] || '';
    return icon;
  }

  function metaRowChildren(play, textClass = 'xjc-card-row-text') {
    const author = displayText(play?.authorName);
    const categories = categoryParts(play?.category);
    const children = [];
    if (author) children.push(cardIcon('author'), html('span', { class: textClass, text: author }));
    if (author && categories.length) children.push(html('span', { class: 'xjc-meta-divider', 'aria-hidden': 'true' }));
    if (categories.length) children.push(cardIcon('category'), html('span', { class: textClass, text: categories.join(' · ') }));
    return children;
  }

  function iconButton(action, iconClass, label, active = false, playId = '') {
    const attrs = {
      class: `xjc-icon-button${active ? ' is-active' : ''}`,
      type: 'button',
      'data-action': action,
      'aria-label': label,
      title: label,
    };
    if (playId) attrs['data-play-id'] = playId;
    return html('button', attrs, [html('span', { class: `fa-solid ${iconClass}`, 'aria-hidden': 'true' })]);
  }

  function pagerNode(totalPages, itemCount) {
    if (!itemCount) return null;
    const pageOptions = [10, 20, 30, 50, 100].map((size) => html('option', { value: size, selected: size === pageSize, text: String(size) }));
    return html('div', { class: 'xjc-pager' }, [
      html('div', { class: 'xjc-pager-pages' }, [
        html('button', { type: 'button', 'data-action': 'first-page', disabled: currentPage <= 1, 'aria-label': '第一页', title: '第一页', text: '≪' }),
        html('button', { type: 'button', 'data-action': 'previous-page', disabled: currentPage <= 1, 'aria-label': '上一页', title: '上一页', text: '‹' }),
        html('span', { class: 'xjc-pager-status', text: `${currentPage} / ${totalPages}` }),
        html('button', { type: 'button', 'data-action': 'next-page', disabled: currentPage >= totalPages, 'aria-label': '下一页', title: '下一页', text: '›' }),
        html('button', { type: 'button', 'data-action': 'last-page', disabled: currentPage >= totalPages, 'aria-label': '最后一页', title: '最后一页', text: '≫' }),
      ]),
      html('div', { class: 'xjc-pager-tools' }, [
        html('label', { class: 'xjc-pager-size' }, [
          html('span', { text: '每页' }),
          html('select', { 'data-page-size': '', 'aria-label': '每页显示数量' }, pageOptions),
        ]),
        html('label', { class: 'xjc-pager-jump' }, [
          html('span', { text: '跳至' }),
          html('input', { type: 'number', min: 1, max: totalPages, inputmode: 'numeric', value: pageInput, 'data-page-input': '', 'aria-label': '跳转页码', placeholder: String(currentPage) }),
          html('button', { type: 'button', 'data-action': 'jump-page', text: '前往' }),
        ]),
      ]),
    ]);
  }

  function renderList() {
    const list = panel?.querySelector('[data-list]');
    if (!list) return;
    const items = visiblePlays();
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
    currentPage = Math.max(1, Math.min(currentPage, totalPages));
    const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);
    const hideActions = cardActionsHidden();
    const rows = pageItems.map((play) => {
      const id = String(play.id);
      const mainChildren = [
        html('strong', { class: 'xjc-card-title', text: displayText(play.title, `未命名${DISPLAY_NAME}`) }),
      ];
      const metaChildren = metaRowChildren(play);
      if (metaChildren.length) {
        mainChildren.push(html('span', { class: 'xjc-card-row xjc-card-author-row' }, metaChildren));
      }
      const summary = listSummary(play);
      const contentLine = firstContentLine(play);
      if (summary && summary !== '暂无简介' && summary !== contentLine) {
        mainChildren.push(html('span', { class: 'xjc-card-row xjc-card-summary-row' }, [
          cardIcon('summary'),
          html('span', { class: 'xjc-card-row-text', text: summary }),
        ]));
      }
      const hasContentLine = contentLine && contentLine !== '暂无简介';
      if (hasContentLine) {
        mainChildren.push(html('span', { class: `xjc-card-row xjc-card-content-row${hideActions ? ' is-with-utility' : ''}` }, [
          html('span', { class: 'xjc-card-row-text', text: contentLine }),
        ]));
      }
      const main = html('button', { class: 'xjc-card', type: 'button', 'data-play-id': id }, mainChildren);
      const status = getPlayStatus(id);
      const locateButton = preferenceView === 'bookmarks'
        ? iconButton('locate-play', 'fa-location-crosshairs', '在全部列表中定位', false, id)
        : null;
      const utilityButtons = [
        locateButton,
        iconButton('copy-play', 'fa-copy', '复制正文', false, id),
        iconButton('fill-play', 'fa-pen-to-square', '填入正文', false, id),
        iconButton('send-play', 'fa-paper-plane', '发送正文', false, id),
      ].filter(Boolean);
      const utility = html('div', { class: `xjc-card-utility${hideActions ? ' xjc-card-utility-float' : ''}` }, utilityButtons);
      if (hideActions) {
        return html('article', { class: `xjc-card-wrap is-actions-hidden${hasContentLine ? '' : ' has-no-content-line'}${locateButton ? ' has-float-locate' : ''}` }, [
          main,
          utility,
        ]);
      }
      return html('article', { class: 'xjc-card-wrap' }, [
        main,
        html('div', { class: 'xjc-card-footer' }, [
          html('div', { class: 'xjc-card-actions' }, [
            iconButton('toggle-bookmark', 'fa-bookmark', isPreferenceMarked('bookmarks', id) ? '取消书签' : '添加书签', isPreferenceMarked('bookmarks', id), id),
            iconButton('toggle-favorite', 'fa-star', isPreferenceMarked('favorites', id) ? '取消收藏' : '添加收藏', isPreferenceMarked('favorites', id), id),
            iconButton('mark-played', 'fa-circle-check', status === 'played' ? '取消已玩过' : '标记为已玩过', status === 'played', id),
            iconButton('mark-skipped', 'fa-forward', status === 'skipped' ? '取消跳过' : '标记为跳过', status === 'skipped', id),
          ]),
          utility,
        ]),
      ]);
    });
    list.replaceChildren(...rows);
    if (!pageItems.length) list.append(html('p', { class: 'xjc-muted', text: '暂无内容' }));
    const pager = pagerNode(totalPages, items.length);
    if (pager) list.append(pager);
    list.scrollTop = listScrollTop;
  }
  function clearSession() {
    sessionGeneration += 1;
    abortDownload();
    loading = false;
    syncing = false;
    const previousScope = bundleScope();
    clearContentCache(previousScope);
    storage.removeItem(TOKEN_KEY);
    storage.removeItem(WORLD_KEY);
    storage.removeItem(USER_KEY);
    currentPlay = null;
    detailLoading = false;
    detailError = '';
    experimentalOpen = false;
  }

  async function fetchStaticJson(path, fallbackPath = '', expectedSha256 = '', options = {}) {
    const mode = await chooseTransport();
    const target = apiUrl(path);
    const url = mode === 'proxy' ? proxyUrl(target) : target;
    let response;
    try { response = await fetchWithTimeout(url, { headers: { Accept: 'application/json, application/gzip' }, signal: options.signal }, options.headersTimeout || 12000); } catch (error) { throw error?.name === 'AbortError' ? error : connectionError(); }
    if (!response.ok) throw new Error(`数据包请求失败（${response.status}）`);
    if (!path.endsWith('.gz')) return response.json();
    const reader = response.body?.getReader();
    const chunks = [];
    let loaded = 0;
    const total = Number(options.totalBytes || response.headers.get('content-length') || 0);
    if (reader) {
      while (true) {
        let idleTimer;
        const idleTimeout = Number(options.idleTimeout || 30000);
        const idle = new Promise((_, reject) => { idleTimer = window.setTimeout(() => reject(new Error('数据包下载超时：长时间没有收到新数据。')), idleTimeout); });
        let part;
        try { part = await Promise.race([reader.read(), idle]); } finally { window.clearTimeout(idleTimer); }
        if (part.done) break;
        chunks.push(part.value);
        loaded += part.value.byteLength;
        options.onProgress?.(loaded, total);
      }
    } else {
      const bytes = new Uint8Array(await response.arrayBuffer());
      chunks.push(bytes);
      loaded = bytes.byteLength;
      options.onProgress?.(loaded, total);
    }
    const bytes = new Uint8Array(loaded);
    let offset = 0;
    chunks.forEach((chunk) => { bytes.set(chunk, offset); offset += chunk.byteLength; });
    options.onProgress?.(loaded, total);
    setDownloadProgress({ phase: 'validating', label: '正在校验并解压数据包…' });
    if (expectedSha256 && window.crypto?.subtle) {
      const digest = await window.crypto.subtle.digest('SHA-256', bytes);
      const actual = [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
      if (actual.toLowerCase() !== String(expectedSha256).toLowerCase()) throw new Error('数据包校验失败。');
    }
    if (typeof DecompressionStream === 'undefined') {
      if (!fallbackPath) throw new Error('当前环境不支持压缩数据包。');
      return fetchStaticJson(fallbackPath, '', '', { ...options, signal: options.signal });
    }
    setDownloadProgress({ phase: 'decompressing', label: '正在解压数据包…' });
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(stream).text();
    setDownloadProgress({ phase: 'parsing', label: '正在解析数据包…' });
    return JSON.parse(text);
  }

  async function fetchBundleEntry(entry, options = {}) {
    if (!entry?.url) throw new Error('数据包地址缺失。');
    const bundle = await fetchStaticJson(entry.url, entry.plainUrl, entry.sha256, { totalBytes: entry.compressedBytes, signal: options.signal, headersTimeout: options.headersTimeout, idleTimeout: options.idleTimeout, onProgress: options.onProgress });
    if (!bundle || Number(bundle.schemaVersion) !== 1 || String(bundle.worldId) !== String(world()?.id ?? world()?.name ?? '') || String(bundle.bundleVersion) !== String(entry.version) || !Array.isArray(bundle.items)) throw new Error('数据包格式或世界不匹配。');
    return { ...bundle, items: normalizePlayList(bundle) };
  }

  async function fetchManifest(options = {}) {
    const manifest = options.manifest ?? await fetchStaticJson('/public-data/manifest.json', '', '', { signal: options.signal, headersTimeout: options.headersTimeout, idleTimeout: options.idleTimeout });
    if (!manifest || Number(manifest.schemaVersion) !== 1 || !manifest.worlds || typeof manifest.worlds !== 'object' || (manifest.deltas != null && typeof manifest.deltas !== 'object')) throw new Error('数据包清单格式无效。');
    return manifest;
  }

  async function fetchBundleSnapshot(fromVersion = '', options = {}) {
    if (options.deltaOnly && !fromVersion) throw new Error('当前没有可用的增量数据包，请先下载全量包。');
    setDownloadProgress({ phase: 'checking', label: '正在检查小剧场数据更新…' });
    const manifest = await fetchManifest(options);
    const worldId = String(world()?.id ?? world()?.name ?? '');
    const entry = manifest?.worlds?.[worldId];
    if (!entry) throw new Error('当前世界没有可用数据包。');
    if (!fromVersion || String(fromVersion) === String(entry.version)) {
      setDownloadProgress({ phase: 'full-bundle', loadedBytes: 0, totalBytes: Number(entry.compressedBytes || 0) });
      return fetchBundleEntry(entry, options);
    }

    const fullBytes = Number(entry.compressedBytes || 0);
    const chain = [];
    let cursor = String(fromVersion);
    let totalBytes = 0;
    while (cursor !== String(entry.version)) {
      const delta = Object.values(manifest.deltas || {}).find((item) => String(item.worldId) === worldId && String(item.fromVersion) === cursor);
      if (!delta || !delta.url || !delta.sha256) {
        if (options.deltaOnly) throw new Error('当前没有可用的增量数据包。');
        return fetchBundleEntry(entry, options);
      }
      chain.push(delta);
      totalBytes += Number(delta.compressedBytes || 0);
      cursor = String(delta.toVersion);
      if (chain.length > 100 || (fullBytes > 0 && totalBytes >= fullBytes * 0.6)) {
        if (options.deltaOnly) throw new Error('增量数据包链不可用，请下载全量包。');
        return fetchBundleEntry(entry, options);
      }
    }
    let snapshot = null;
    for (const delta of chain) {
      setDownloadProgress({ phase: 'delta-bundle', loadedBytes: 0, totalBytes: Number(delta.compressedBytes || 0) });
      const patch = await fetchStaticJson(delta.url, delta.plainUrl, delta.sha256, {
        totalBytes: delta.compressedBytes,
        signal: options.signal,
        headersTimeout: options.headersTimeout,
        idleTimeout: options.idleTimeout,
        onProgress: options.onProgress,
      });
      if (!patch || Number(patch.schemaVersion) !== 1 || String(patch.worldId) !== worldId || String(patch.fromVersion) !== String(delta.fromVersion) || String(patch.toVersion) !== String(delta.toVersion) || !Array.isArray(patch.added) || !Array.isArray(patch.updated) || !Array.isArray(patch.deleted)) throw new Error('增量数据包格式无效。');
      const baseItems = snapshot?.items || allPlays;
      if (Number(patch.baseRecordCount) !== baseItems.length) return fetchBundleEntry(entry);
      const byId = new Map(baseItems.map((play) => [String(play.id), play]));
      patch.deleted.forEach((id) => byId.delete(String(id)));
      [...patch.added, ...patch.updated].forEach((play) => byId.set(String(play.id), play));
      snapshot = {
        schemaVersion: 1,
        bundleVersion: patch.toVersion,
        worldId: Number(worldId),
        continuationsIncluded: patch.continuationsIncluded === true,
        items: normalizePlayList({ continuationsIncluded: patch.continuationsIncluded === true, items: [...byId.values()] }),
      };
    }
    if (!snapshot || snapshot.items.length !== Number(entry.recordCount)) return fetchBundleEntry(entry);
    return snapshot;
  }

  async function request(path, options = {}) {
    const headers = { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) };
    if (token()) headers.Authorization = `Bearer ${token()}`;
    const mode = await chooseTransport();
    const target = apiUrl(path);
    const url = mode === 'proxy' ? proxyUrl(target) : target;
    let response;
    try {
      response = await fetchWithTimeout(url, { ...options, headers });
    } catch (error) {
      throw connectionError();
    }
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!response.ok) {
      if (response.status === 401 && token() && path !== '/api/guest/login') {
        clearSession();
        render();
      }
      throw new Error(data?.message || text.slice(0, 160) || `请求失败（${response.status}）`);
    }
    if (path === '/api/guest/login' && (!data?.token || typeof data.token !== 'string')) {
      throw new Error('登录响应缺少会话令牌，请检查网站地址或接口版本。');
    }
    return data;
  }

  const api = {
    defaultWorld: () => request('/api/guest/default-world'),
    me: () => request('/api/guest/me'),
    check: (lastSeenVersion) => request('/api/plays/check', { method: 'POST', body: JSON.stringify({ lastSeenVersion }) }),
    login: (username, password) => request('/api/guest/login', { method: 'POST', body: JSON.stringify({ username, password }) }),
    logout: () => request('/api/guest/logout', { method: 'POST' }).catch(() => undefined),
    plays: (fresh = false) => request(`/api/plays${fresh ? '?fresh=1' : ''}`),
    contents: (ids) => request('/api/plays/contents', { method: 'POST', body: JSON.stringify({ ids }) }),
    play: (id) => request(`/api/plays/${encodeURIComponent(id)}`),
    continuations: (playId, order = 'asc') => request(`/api/continuations?playId=${encodeURIComponent(playId)}&order=${order === 'desc' ? 'desc' : 'asc'}`),
  };

  function html(tag, attrs = {}, children = []) {
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (key === 'text') el.textContent = value;
      else if (key === 'class') el.className = value;
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
      else if (value !== false && value != null) el.setAttribute(key, value === true ? '' : String(value));
    });
    for (const child of children) if (child != null && child !== false) el.append(child);
    return el;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    const units = ['KB', 'MB', 'GB'];
    let value = bytes;
    let unit = -1;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
  }

  function setDownloadProgress(patch = {}) {
    const previous = downloadProgress;
    downloadProgress = { ...downloadProgress, ...patch };
    const total = Number(downloadProgress.totalBytes || 0);
    const loaded = Math.max(0, Number(downloadProgress.loadedBytes || 0));
    downloadProgress.loadedBytes = loaded;
    downloadProgress.determinate = total > 0;
    downloadProgress.percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
    if (previous.phase !== downloadProgress.phase || previous.percent !== downloadProgress.percent || previous.label !== downloadProgress.label) render();
  }

  function clearDownloadProgress() {
    downloadProgress = { phase: 'idle', label: '', loadedBytes: 0, totalBytes: 0, determinate: false, percent: 0 };
  }

  async function runExperimentalDownload(mode) {
    if (syncing) return;
    abortDownload();
    activeDownloadController = new AbortController();
    const controller = activeDownloadController;
    syncing = true;
    loading = true;
    downloadStatus = 'running';
    clearDownloadProgress();
    sessionGeneration += 1;
    const generation = sessionGeneration;
    const scope = cacheKey();
    if (!allPlays.length) panel.dataset.loaded = '';
    render();
    try {
      const bundle = await fetchBundleSnapshot(mode === 'delta' ? cacheVersion : '', {
        deltaOnly: mode === 'delta',
        signal: controller.signal,
        onProgress: (loaded, total) => {
          if (generation === sessionGeneration && scope === cacheKey()) setDownloadProgress({ loadedBytes: loaded, totalBytes: total });
        },
      });
      if (generation !== sessionGeneration || scope !== cacheKey() || disposed || !panel?.isConnected) return;
      allPlays = normalizePlayList(bundle.items);
      cacheVersion = String(bundle.bundleVersion || '');
      cacheScope = scope;
      cacheBundleComplete = true;
      clearPending(scope);
      panel.dataset.loaded = '1';
      panel.dataset.items = '1';
      loading = false;
      downloadStatus = 'saving';
      render();
      setDownloadProgress({ phase: 'saving', label: '数据已可用，正在保存本地缓存…' });
      await nextPaint();
      const saved = await writeCache(allPlays, cacheVersion, true);
      if (generation !== sessionGeneration || scope !== cacheKey() || disposed || !panel?.isConnected) return;
      const doneLabel = saved === false
        ? (mode === 'delta' ? '增量数据包已下载，本次可用，但本地缓存保存失败。' : '全量数据包已下载，本次可用，但本地缓存保存失败。')
        : (mode === 'delta' ? '增量数据包已下载并保存。' : '全量数据包已下载并保存。');
      downloadStatus = 'complete';
      message(doneLabel, 'info');
      setDownloadProgress({ phase: 'complete', label: doneLabel });
    } catch (error) {
      downloadStatus = error?.name === 'AbortError' ? 'idle' : 'error';
      message(error.message || '数据包下载失败。', 'error');
    } finally {
      if (activeDownloadController === controller) activeDownloadController = null;
      if (generation === sessionGeneration) {
        loading = false;
        syncing = false;
      }
      if (generation !== sessionGeneration || disposed || !panel?.isConnected) return;
      render();
    }
  }

  async function deleteLocalCache() {
    if (!window.confirm('确定删除当前插件的本地缓存吗？')) return;
    const scope = bundleScope();
    sessionGeneration += 1;
    abortDownload();
    loading = false;
    syncing = false;
    clearContentCache(scope);
    currentPlay = null;
    detailLoading = false;
    detailError = '';
    clearDownloadProgress();
    downloadStatus = 'idle';
    panel.dataset.loaded = '';
    panel.dataset.items = '';
    message('本地缓存已删除。', 'info');
    render();
  }

  async function pickRandomAndOpen(mode) {
    const candidates = visiblePlays();
    if (!candidates.length) {
      message('暂无可抽取的小剧场。', 'info');
      return;
    }
    let pool = candidates;
    if (mode === 'unique') {
      const seenKey = `${CACHE_PREFIX}random:${encodeURIComponent(bundleScope())}`;
      let seen = [];
      try { seen = JSON.parse(storage.getItem(seenKey) || '[]'); } catch { seen = []; }
      if (!Array.isArray(seen)) seen = [];
      pool = candidates.filter((item) => !seen.includes(String(item.id)));
      if (!pool.length) {
        seen = [];
        pool = candidates;
      }
      const picked = pool[Math.floor(Math.random() * pool.length)];
      seen.push(String(picked.id));
      try { storage.setItem(seenKey, JSON.stringify(seen)); } catch { /* unique history is best effort */ }
      randomResult = picked;
    } else {
      randomResult = candidates[Math.floor(Math.random() * candidates.length)];
    }
    const picked = randomResult;
    randomOpen = false;
    experimentalOpen = false;
    await openPlay(String(picked.id), {
      parentView: 'random',
      snapshotIds: candidates.map((item) => String(item.id)),
    });
  }

  function renderRandom() {
    const candidates = visiblePlays();
    panel.append(...[
      html('div', { class: 'xjc-experimental-header' }, [
        html('button', { class: 'xjc-icon-button xjc-back-button', type: 'button', 'data-action': 'close-random', 'aria-label': '返回', title: '返回' }, [html('span', { class: 'fa-solid fa-chevron-left', 'aria-hidden': 'true' })]),
        html('h2', { text: '随机抽取小剧场' }),
      ]),
      html('p', { class: 'xjc-muted', text: candidates.length ? '选择抽取模式后会立即打开抽到的小剧场详情。' : '暂无可抽取内容，请先下载或更新数据包。' }),
      html('div', { class: 'xjc-random-modes' }, [
        html('button', { type: 'button', class: randomMode === 'repeatable' ? 'xjc-primary' : '', 'data-action': 'random-mode-repeatable', text: '完全随机' }),
        html('button', { type: 'button', class: randomMode === 'unique' ? 'xjc-primary' : '', 'data-action': 'random-mode-unique', text: '不重复随机' }),
      ]),
      randomMode === 'unique' ? html('button', { class: 'xjc-random-reset', type: 'button', 'data-action': 'clear-random-seen', text: '重新开始不重复随机' }) : null,
      html('div', { class: 'xjc-message', role: 'status' }),
    ].filter(Boolean));
  }

  function renderExperimental() {
    panel.append(...[
      html('div', { class: 'xjc-experimental-header' }, [
        html('button', { class: 'xjc-icon-button xjc-back-button', type: 'button', 'data-action': 'close-experimental', 'aria-label': '返回', title: '返回' }, [html('span', { class: 'fa-solid fa-chevron-left', 'aria-hidden': 'true' })]),
        html('h2', { text: '实验功能' }),
      ]),
      html('p', { class: 'xjc-muted', text: '手动管理静态数据包和当前插件的本地缓存。' }),
      html('div', { class: 'xjc-experimental-actions' }, [
        html('button', { type: 'button', class: 'xjc-primary', 'data-action': 'download-full', text: '下载新的全量包' }),
        html('button', { type: 'button', 'data-action': 'download-delta', text: '下载增量包' }),
        html('button', { type: 'button', class: 'xjc-danger-button', 'data-action': 'delete-cache', text: '删除当前插件的本地缓存' }),
      ]),
      (loading || downloadStatus === 'running') ? progressNode() : null,
      html('div', {
        class: 'xjc-message',
        role: 'status',
        text: downloadStatus === 'complete'
          ? (downloadProgress.label || '数据包已下载并保存。')
          : downloadStatus === 'saving'
            ? (downloadProgress.label || '数据已可用，正在保存本地缓存…')
            : downloadStatus === 'error'
              ? '数据包下载失败，请检查网络后重试。'
              : '',
      }),
      downloadStatus === 'error' ? html('button', { type: 'button', 'data-action': 'download-retry', class: 'xjc-primary', text: '重试下载' }) : null,
    ].filter(Boolean));
  }

  function progressText() {
    const progress = downloadProgress;
    if (progress.phase === 'full-bundle') {
      const amount = progress.determinate ? ` ${formatBytes(progress.loadedBytes)} / ${formatBytes(progress.totalBytes)}（${progress.percent}%）` : '';
      return `正在下载完整数据包…${amount}`;
    }
    if (progress.phase === 'delta-bundle') return '正在下载增量数据包…';
    if (progress.phase === 'checking') return '正在检查小剧场数据更新…';
    if (progress.phase === 'fallback') return '完整数据包下载失败，正在使用接口回退…';
    if (progress.phase === 'validating') return '正在校验并解压数据包…';
    if (progress.phase === 'decompressing') return '正在解压数据包…';
    if (progress.phase === 'parsing') return '正在解析数据包…';
    if (progress.phase === 'saving') return progress.label || '正在保存本地缓存…';
    return progress.label || '正在准备小剧场数据…';
  }

  function progressNode() {
    const text = html('span', { text: progressText() });
    if (!downloadProgress.determinate) return html('div', { class: 'xjc-loading', role: 'status' }, [html('span', { class: 'xjc-spinner', 'aria-hidden': 'true' }), text]);
    return html('div', { class: 'xjc-loading', role: 'status' }, [html('span', { class: 'xjc-spinner', 'aria-hidden': 'true' }), html('progress', { max: 100, value: downloadProgress.percent, 'aria-label': progressText() }), text]);
  }

  function message(text, kind = 'info') {
    const nodes = root?.querySelectorAll('.xjc-message');
    const node = nodes?.[nodes.length - 1] || root?.querySelector('.xjc-message');
    if (!node) return;
    node.textContent = text || '';
    node.dataset.kind = kind;
  }

  function historyState(layer, extra = {}) {
    return { xjc: true, owner: INSTANCE_ID, layer, ...extra };
  }

  function isOwnHistoryState(state) {
    return Boolean(state?.xjc && state.owner === INSTANCE_ID);
  }

  function pushViewHistory(layer, extra = {}) {
    history.pushState(historyState(layer, extra), '', window.location.href);
  }

  function openPanel() {
    if (disposed) disposed = false;
    if (!panel || !panel.isConnected) createPanel();
    panel.hidden = false;
    if (floatingBall) floatingBall.hidden = true;
    if (!panelHistoryActive) {
      pushViewHistory('panel');
      panelHistoryActive = true;
      childHistoryActive = false;
      detailHistoryActive = false;
    }
    render();
    if (token()) void loadPlays();
  }

  function resetDetailState() {
    detailRequestGeneration += 1;
    currentPlay = null;
    detailLoading = false;
    detailError = '';
    detailContinuations = [];
    detailHistoryActive = false;
    detailParentView = 'browser';
  }

  function restoreParentView() {
    currentPlay = null;
    detailLoading = false;
    detailError = '';
    detailRequestGeneration += 1;
    experimentalOpen = detailParentView === 'experimental';
    randomOpen = detailParentView === 'random';
    render();
    requestAnimationFrame(() => {
      const list = panel?.querySelector('[data-list]');
      if (list) list.scrollTop = Math.min(listScrollTop, Math.max(0, list.scrollHeight - list.clientHeight));
    });
  }

  function closePanel(fromPopState = false) {
    const depth = Number(detailHistoryActive) + Number(childHistoryActive) + Number(panelHistoryActive);
    sessionGeneration += 1;
    abortDownload();
    loading = false;
    syncing = false;
    preferenceMenuOpen = false;
    themeMenuOpen = false;
    resetDetailState();
    experimentalOpen = false;
    randomOpen = false;
    randomResult = null;
    childHistoryActive = false;
    panelHistoryActive = false;
    if (panel) panel.hidden = true;
    if (floatingBall && settings.floatingBallEnabled) floatingBall.hidden = false;
    if (!fromPopState && depth > 0) {
      historyTransitionPending = true;
      history.go(-depth);
    }
  }

  function openChildView(view) {
    preferenceMenuOpen = false;
    themeMenuOpen = false;
    experimentalOpen = view === 'experimental';
    randomOpen = view === 'random';
    randomResult = view === 'random' ? randomResult : null;
    if (!childHistoryActive) {
      pushViewHistory(view);
      childHistoryActive = true;
    }
    render();
  }

  function createPanel() {
    root = html('div', { id: ROOT_ID, class: 'xjc-root' });
    panel = html('section', { class: 'xjc-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': DISPLAY_NAME, hidden: '' });
    root.append(panel);
    document.body.append(root);
    applyTheme();
    panel.addEventListener('click', handlePanelClick);
    panel.addEventListener('change', handlePanelChange);
    panel.addEventListener('input', handlePanelInput);
    panel.addEventListener('keydown', (event) => {
      if (event.target.matches?.('[data-form="search"] input') && (event.key === 'Enter' || event.key === 'NumpadEnter')) {
        event.preventDefault();
        event.target.closest('form')?.requestSubmit();
      }
    });
    const onOutsideClick = (event) => {
      if (panel.hidden) return;
      const path = event.composedPath?.() || [];
      if (preferenceMenuOpen && !path.some((node) => node?.classList?.contains?.('xjc-preference-menu-wrap'))) {
        preferenceMenuOpen = false;
        panel.querySelector('.xjc-preference-menu')?.remove();
        const trigger = panel.querySelector('[data-action="toggle-preference-menu"]');
        trigger?.setAttribute('aria-expanded', 'false');
        if (trigger && preferenceView === 'all') trigger.classList.remove('is-active');
      }
      if (themeMenuOpen && !path.some((node) => node?.classList?.contains?.('xjc-theme-menu-wrap'))) {
        themeMenuOpen = false;
        panel.querySelector('.xjc-theme-menu')?.remove();
        const trigger = panel.querySelector('[data-action="toggle-theme-menu"]');
        trigger?.setAttribute('aria-expanded', 'false');
        trigger?.classList.remove('is-active');
      }
      if (path.includes(panel) || path.includes(floatingBall) || path.includes(wandEntry)) return;
      closePanel();
    };
    const onPopState = (event) => {
      if (historyTransitionPending) {
        historyTransitionPending = false;
        return;
      }
      if (!panelHistoryActive) return;
      const state = event.state;
      if (!isOwnHistoryState(state)) {
        panelHistoryActive = false;
        closePanel(true);
        return;
      }
      if (detailHistoryActive) {
        detailHistoryActive = false;
        childHistoryActive = state.layer === 'random' || state.layer === 'experimental';
        restoreParentView();
      } else if (childHistoryActive) {
        childHistoryActive = false;
        experimentalOpen = false;
        randomOpen = false;
        randomResult = null;
        render();
      } else {
        panelHistoryActive = false;
        closePanel(true);
      }
    };
    document.addEventListener('click', onOutsideClick);
    window.addEventListener('popstate', onPopState);
    listeners.push(() => document.removeEventListener('click', onOutsideClick));
    listeners.push(() => window.removeEventListener('popstate', onPopState));
  }

  function render() {
    if (!panel) return;
    applyTheme();
    const previousList = panel.querySelector('[data-list]');
    if (previousList) listScrollTop = previousList.scrollTop;
    panel.replaceChildren();
    panel.classList.toggle('is-detail', !experimentalOpen && !randomOpen && Boolean(currentPlay));
    if (experimentalOpen) {
      renderExperimental();
      return;
    }
    if (randomOpen) {
      renderRandom();
      return;
    }
    const preferenceItems = [
      ['bookmarks', 'fa-bookmark', '书签'],
      ['favorites', 'fa-star', '收藏'],
      ['played', 'fa-circle-check', '已玩过'],
      ['skipped', 'fa-forward', '已跳过'],
    ];
    const activePreference = preferenceItems.find(([view]) => view === preferenceView);
    const preferenceMenu = () => html('div', { class: 'xjc-preference-menu-wrap' }, [
      html('button', {
        class: `xjc-icon-button xjc-preference-button${activePreference || preferenceMenuOpen ? ' is-active' : ''}`,
        type: 'button',
        'data-action': 'toggle-preference-menu',
        'aria-label': activePreference ? `标记筛选：${activePreference[2]}` : '标记筛选',
        'aria-haspopup': 'menu',
        'aria-expanded': String(preferenceMenuOpen),
        title: activePreference ? `标记筛选：${activePreference[2]}` : '标记筛选',
      }, [html('span', { class: `fa-solid ${activePreference ? activePreference[1] : 'fa-tags'}`, 'aria-hidden': 'true' })]),
      preferenceMenuOpen ? html('div', { class: 'xjc-preference-menu', role: 'menu' }, preferenceItems.map(([view, icon, label]) => html('button', {
        class: `xjc-preference-menu-item${preferenceView === view ? ' is-active' : ''}`,
        type: 'button',
        role: 'menuitem',
        'data-action': 'preference-view',
        'data-view': view,
        'aria-pressed': String(preferenceView === view),
        title: label,
      }, [
        html('span', { class: `fa-solid ${icon}`, 'aria-hidden': 'true' }),
        html('span', { text: label }),
      ]))) : null,
    ]);
    const actionsHidden = cardActionsHidden();
    const eyeButton = html('button', {
      class: `xjc-icon-button xjc-visibility-button${!actionsHidden ? ' is-active' : ''}`,
      type: 'button',
      'data-action': 'toggle-card-actions',
      'aria-label': actionsHidden ? '显示列表标记按钮' : '隐藏列表标记按钮',
      'aria-pressed': String(!actionsHidden),
      title: actionsHidden ? '显示列表标记按钮' : '隐藏列表标记按钮',
    }, [html('span', { class: `fa-solid ${actionsHidden ? 'fa-eye-slash' : 'fa-eye'}`, 'aria-hidden': 'true' })]);
    const themeItems = [
      ['tavern', 'fa-circle-half-stroke', '跟随酒馆'],
      ['dark', 'fa-moon', '深色'],
      ['light', 'fa-sun', '浅色'],
    ];
    const activeTheme = themeItems.find(([mode]) => mode === themeMode()) || themeItems[0];
    const themeMenu = html('div', { class: 'xjc-theme-menu-wrap' }, [
      html('button', {
        class: `xjc-icon-button xjc-theme-button${themeMenuOpen ? ' is-active' : ''}`,
        type: 'button',
        'data-action': 'toggle-theme-menu',
        'aria-label': `主题：${activeTheme[2]}`,
        'aria-haspopup': 'menu',
        'aria-expanded': String(themeMenuOpen),
        title: `主题：${activeTheme[2]}`,
      }, [html('span', { class: `fa-solid ${activeTheme[1]}`, 'aria-hidden': 'true' })]),
      themeMenuOpen ? html('div', { class: 'xjc-theme-menu', role: 'menu' }, themeItems.map(([mode, icon, label]) => html('button', {
        class: `xjc-theme-menu-item${themeMode() === mode ? ' is-active' : ''}`,
        type: 'button',
        role: 'menuitem',
        'data-action': 'theme-mode',
        'data-theme-mode': mode,
        'aria-pressed': String(themeMode() === mode),
        title: `主题：${label}`,
      }, [
        html('span', { class: `fa-solid ${icon}`, 'aria-hidden': 'true' }),
        html('span', { text: label }),
      ]))) : null,
    ]);
    const currentSort = sortModeInfo();
    const sortButton = html('button', {
      class: 'xjc-icon-button xjc-sort-button',
      type: 'button',
      'data-action': 'cycle-sort',
      'data-sort-mode': currentSort.id,
      'aria-label': `排序：${currentSort.label}`,
      title: `排序：${currentSort.label}（点击切换）`,
    }, [
      html('span', { class: `fa-solid ${currentSort.fieldIcon} xjc-sort-field-icon`, 'aria-hidden': 'true' }),
      html('span', { class: `fa-solid ${currentSort.directionIcon} xjc-sort-dir-icon`, 'aria-hidden': 'true' }),
    ]);
    const showListTools = Boolean(token() && !currentPlay && !detailLoading && !detailError);
    const title = html('div', { class: 'xjc-header' }, [
      showListTools ? preferenceMenu() : null,
      showListTools ? eyeButton : null,
      showListTools ? sortButton : null,
      html('span', { class: 'xjc-world', text: displayText(world()?.name) }),
      displayText(username()) ? html('span', { class: 'xjc-user', text: displayText(username()), title: displayText(username()) }) : null,
      themeMenu,
      token() ? html('button', { class: 'xjc-icon-button', type: 'button', 'data-action': 'logout', 'aria-label': '切换账号', title: '切换账号' }, [html('span', { class: 'fa-solid fa-right-from-bracket', 'aria-hidden': 'true' })]) : null,
      token() ? html('button', { class: 'xjc-icon-button xjc-experimental-button', type: 'button', 'data-action': 'open-experimental', 'aria-label': '实验功能', title: '实验功能' }, [html('span', { class: 'fa-solid fa-flask', 'aria-hidden': 'true' })]) : null,
      token() ? html('button', { class: 'xjc-icon-button', type: 'button', 'data-action': 'open-random', 'aria-label': '随机抽取', title: '随机抽取' }, [html('span', { class: 'fa-solid fa-dice', 'aria-hidden': 'true' })]) : null,
      hasPendingUpdate() ? html('button', { class: 'xjc-update-badge', type: 'button', 'data-action': 'apply-updates', 'aria-label': pendingUpdateCount > 0 ? `有 ${pendingUpdateCount} 篇新小剧场，点击显示` : '有小剧场更新，点击显示', title: '点击显示更新' }, [html('span', { text: pendingLabel() })]) : null,
      html('button', { class: 'xjc-icon-button xjc-close-button', type: 'button', 'data-action': 'close', 'aria-label': '关闭', title: '关闭' }, [html('span', { text: '×', 'aria-hidden': 'true' })]),
    ].filter(Boolean));
    panel.append(title);
    if (!token()) renderLogin(); else renderBrowser();
  }

  function renderLogin() {
    const form = html('form', { class: 'xjc-login', 'data-form': 'login' });
    const hint = html('p', { class: 'xjc-muted', text: `使用${DISPLAY_NAME}游客账号登录，登录后将显示该账号所属世界的内容。` });
    const user = html('input', { name: 'username', placeholder: '游客账号', autocomplete: 'username', required: '' });
    const pass = html('input', { name: 'password', type: 'password', placeholder: '游客密码', autocomplete: 'current-password', required: '' });
    const passwordField = html('div', { class: 'xjc-password-field' }, [
      pass,
      html('button', {
        class: 'xjc-password-toggle',
        type: 'button',
        'aria-label': '显示密码',
        title: '显示密码',
        onclick: () => {
          const visible = pass.type === 'text';
          pass.type = visible ? 'password' : 'text';
          const label = visible ? '显示密码' : '隐藏密码';
          const toggle = passwordField.querySelector('button');
          toggle.setAttribute('aria-label', label);
          toggle.setAttribute('title', label);
          toggle.innerHTML = visible
            ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>'
            : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18M10.6 6.2A10.8 10.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3.1 3.8M6.2 6.2C3.8 7.7 2.5 12 2.5 12s3.5 6 9.5 6c1.1 0 2.1-.2 3-.5"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
        },
      }),
    ]);
    passwordField.querySelector('button').innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>';
    form.append(hint, user, passwordField, html('button', { class: 'xjc-primary', type: 'submit', text: '进入世界' }));
    const w = world();
    if (w?.name) form.append(html('p', { class: 'xjc-muted', text: `上次登录世界：${w.name}` }));
    panel.append(form, html('div', { class: 'xjc-message', role: 'status' }));
    api.defaultWorld().then((data) => {
      const next = data?.world || data;
      if (next?.name && !w) form.querySelector('.xjc-muted').textContent = `当前世界：${next.name}`;
    }).catch(() => undefined);
  }

  function renderBrowser() {
    if (currentPlay || detailLoading || detailError) renderDetail();
    else {
      searchDraft = searchText;
      categoryDraft = categoryFilter;
      authorDraft = authorFilter;
      const categoryOptions = [
        html('option', { value: '', selected: !categoryDraft, text: '全部分类' }),
        ...categories().map((category) => html('option', { value: category, text: category })),
      ];
      const authorOptions = [
        html('option', { value: '', selected: !authorDraft, text: '全部作者' }),
        ...authors().map((author) => html('option', { value: author, text: author })),
      ];
      const searchField = html('div', { class: 'xjc-search-field' }, [
        html('input', { name: 'search', value: searchDraft, placeholder: '搜索标题、作者或分类', 'aria-label': '搜索小剧场' }),
        searchDraft ? html('button', { class: 'xjc-search-clear', type: 'button', 'data-action': 'clear-search', 'aria-label': '清空搜索', title: '清空搜索', text: '×' }) : null,
      ]);
      const toolbar = html('form', { class: 'xjc-toolbar', 'data-form': 'search' }, [
        searchField,
        html('button', { class: 'xjc-icon-button xjc-search-button', type: 'submit', 'aria-label': '搜索', title: '搜索' }, [html('span', { class: 'fa-solid fa-magnifying-glass', 'aria-hidden': 'true' })]),
        html('select', { name: 'category', 'aria-label': '按分类筛选' }, categoryOptions),
        html('select', { name: 'author', 'aria-label': '按作者筛选' }, authorOptions),
      ]);
      toolbar.querySelector('select[name="category"]').value = categoryDraft;
      toolbar.querySelector('select[name="author"]').value = authorDraft;
      panel.append(toolbar);
      const filterLabels = [];
      if (preferenceView === 'bookmarks') filterLabels.push('书签');
      if (preferenceView === 'favorites') filterLabels.push('收藏');
      if (preferenceView === 'played') filterLabels.push('已玩过');
      if (preferenceView === 'skipped') filterLabels.push('已跳过');
      if (categoryFilter) filterLabels.push(`分类：${categoryFilter}`);
      if (authorFilter) filterLabels.push(`作者：${authorFilter}`);
      if (searchText) filterLabels.push(`搜索：${searchText}`);
      if (filterLabels.length) {
        panel.append(html('div', { class: 'xjc-active-filters' }, [
          html('span', { text: `当前筛选：${filterLabels.join(' · ')}` }),
          html('button', { class: 'xjc-clear-filters', type: 'button', 'data-action': 'clear-filters', text: '清除筛选' }),
        ]));
      }
      panel.append(html('div', { class: 'xjc-message', role: 'status' }), html('div', { class: 'xjc-list', 'data-list': '' }));
      if (loading) panel.querySelector('[data-list]').append(progressNode());
      else if (!panel.dataset.loaded) panel.querySelector('[data-list]').append(progressNode());
      else renderList();
    }
  }

  function scheduleDetailBalance() {
    window.requestAnimationFrame(() => {
      if (disposed || !panel?.isConnected) return;
      const body = panel.querySelector('.xjc-detail-body');
      if (!body) return;
      const blocks = [...body.querySelectorAll('.xjc-detail-block')];
      if (!blocks.length) return;
      blocks.forEach((block) => { block.style.flex = ''; block.style.maxHeight = ''; });
      body.classList.remove('is-natural');
      if (blocks.length < 2) return;
      blocks.forEach((block) => { block.style.flex = '0 0 auto'; });
      const total = body.clientHeight;
      if (!total) {
        blocks.forEach((block) => { block.style.flex = ''; });
        return;
      }
      const half = total / 2;
      const naturalHeights = blocks.map((block) => block.getBoundingClientRect().height);
      const needsHalf = naturalHeights.map((height) => height > half * 0.92);
      if (!needsHalf[0] && !needsHalf[1]) {
        body.classList.add('is-natural');
      } else if (needsHalf[0] && !needsHalf[1]) {
        blocks[0].style.flex = '1 1 0';
        blocks[1].style.flex = '0 0 auto';
      } else if (!needsHalf[0] && needsHalf[1]) {
        blocks[0].style.flex = '0 0 auto';
        blocks[1].style.flex = '1 1 0';
      } else {
        blocks.forEach((block) => { block.style.flex = '1 1 0'; });
      }
    });
  }

  function renderDetail() {
    const play = currentPlay;
    if (!play) {
      panel.append(html('div', { class: 'xjc-detail-loading', role: 'status' }, [
        html('span', { class: 'xjc-spinner', 'aria-hidden': 'true' }),
        html('span', { text: detailError || `正在加载${DISPLAY_NAME}详情…` }),
      ]));
      return;
    }
    panel.append(html('div', { class: 'xjc-detail-header xjc-detail-title-row' }, [
      html('button', {
        class: 'xjc-detail-back-button', type: 'button', 'data-action': 'back', 'aria-label': '返回列表', title: '返回列表',
      }, [html('span', { class: 'fa-solid fa-chevron-left', 'aria-hidden': 'true' })]),
      html('h2', { text: displayText(play.title, `未命名${DISPLAY_NAME}`) }),
    ]));
    if (detailParentView === 'random') {
      panel.append(html('div', { class: 'xjc-random-modes xjc-detail-random-modes' }, [
        html('button', { type: 'button', class: randomMode === 'repeatable' ? 'xjc-primary' : '', 'data-action': 'random-mode-repeatable', 'aria-label': '完全随机继续抽取', title: '完全随机继续抽取', text: '完全随机' }),
        html('button', { type: 'button', class: randomMode === 'unique' ? 'xjc-primary' : '', 'data-action': 'random-mode-unique', 'aria-label': '不重复随机继续抽取', title: '不重复随机继续抽取', text: '不重复随机' }),
      ]));
    }
    const content = displayText(play.content || play.contentPreview);
    panel.append(html('div', { class: 'xjc-detail-meta-row' }, [
      html('span', { class: 'xjc-meta xjc-detail-meta' }, metaRowChildren(play, 'xjc-detail-meta-text')),
      html('span', { class: 'xjc-word-count', text: `${content.length}字` }),
    ]));
    const summary = displayText(play.summary);
    if (summary) {
      panel.append(html('p', { class: 'xjc-summary xjc-detail-summary' }, [
        cardIcon('summary'),
        html('span', { class: 'xjc-detail-summary-text', text: summary }),
      ]));
    }
    const detailIndex = listSnapshotIds.indexOf(String(play.id));
    const previousDisabled = detailIndex <= 0;
    const nextDisabled = detailIndex < 0 || detailIndex >= listSnapshotIds.length - 1;
    const detailBody = html('div', { class: `xjc-detail-body${detailContinuations.length ? '' : ' is-single'}` });
    detailBody.append(html('div', { class: 'xjc-detail-block xjc-detail-content-block' }, [
      html('div', { class: 'xjc-content-wrap' }, [
        html('pre', { class: 'xjc-content', text: content || '暂无正文' }),
        html('button', {
          class: 'xjc-icon-copy',
          type: 'button',
          'data-action': 'copy',
          'aria-label': '复制正文',
          title: '复制正文',
        }, [html('span', { class: 'fa-solid fa-copy', 'aria-hidden': 'true' })]),
      ]),
    ]));
    if (detailContinuations.length) {
      const continuationChildren = [html('h3', { class: 'xjc-continuations-title', text: '续写' })];
      detailContinuations.forEach((continuation, index) => {
        const continuationContent = displayText(continuation.content);
        const infoChildren = [];
        if (displayText(continuation.summary)) infoChildren.push(html('p', { class: 'xjc-summary', text: displayText(continuation.summary) }));
        if (displayText(continuation.nickname)) infoChildren.push(html('p', { class: 'xjc-meta', text: `作者：${displayText(continuation.nickname)}` }));
        const continuationChildrenNodes = [
          html('div', { class: 'xjc-continuation-head' }, [
            html('div', { class: 'xjc-continuation-info' }, infoChildren),
          ]),
          html('div', { class: 'xjc-content-wrap' }, [
            html('pre', { class: 'xjc-content xjc-continuation-content', text: continuationContent }),
            html('button', {
              class: 'xjc-icon-copy',
              type: 'button',
              'data-action': 'copy-continuation',
              'data-continuation-index': index,
              'aria-label': '复制这篇续写',
              title: '复制这篇续写',
            }, [html('span', { class: 'fa-solid fa-copy', 'aria-hidden': 'true' })]),
          ]),
        ];
        continuationChildren.push(html('section', { class: 'xjc-continuation' }, continuationChildrenNodes));
      });
      detailBody.append(html('div', { class: 'xjc-detail-block xjc-detail-continuation-block' }, continuationChildren));
    }
    panel.append(detailBody);
    scheduleDetailBalance();
    const playId = String(play.id);
    const status = getPlayStatus(playId);
    panel.append(html('div', { class: 'xjc-detail-preferences' }, [
      iconButton('toggle-bookmark', 'fa-bookmark', isPreferenceMarked('bookmarks', playId) ? '取消书签' : '添加书签', isPreferenceMarked('bookmarks', playId), playId),
      iconButton('toggle-favorite', 'fa-star', isPreferenceMarked('favorites', playId) ? '取消收藏' : '添加收藏', isPreferenceMarked('favorites', playId), playId),
      iconButton('mark-played', 'fa-circle-check', status === 'played' ? '取消已玩过' : '标记为已玩过', status === 'played', playId),
      iconButton('mark-skipped', 'fa-forward', status === 'skipped' ? '取消跳过' : '标记为跳过', status === 'skipped', playId),
      html('button', { class: 'xjc-clear-status', type: 'button', 'data-action': 'clear-play-status', disabled: !status, 'aria-label': '清除游玩标记', title: '清除游玩标记' }, [
        html('span', { class: 'fa-solid fa-eraser', 'aria-hidden': 'true' }),
        html('span', { text: '清除标记' }),
      ]),
      iconButton('fill', 'fa-pen-to-square', '填入正文'),
      iconButton('send', 'fa-paper-plane', '发送正文'),
    ]));
    panel.append(html('div', { class: 'xjc-actions' }, [
      html('div', { class: 'xjc-detail-nav' }, [
        html('button', { type: 'button', 'data-action': 'previous-detail', disabled: previousDisabled, 'aria-label': '上一条', title: '上一条' }, [html('span', { class: 'fa-solid fa-chevron-left', 'aria-hidden': 'true' })]),
        html('span', { class: 'xjc-muted', text: detailIndex >= 0 ? `${detailIndex + 1} / ${listSnapshotIds.length}` : '' }),
        html('button', { type: 'button', 'data-action': 'next-detail', disabled: nextDisabled, 'aria-label': '下一条', title: '下一条' }, [html('span', { class: 'fa-solid fa-chevron-right', 'aria-hidden': 'true' })]),
      ]),
    ]));
    const detailMessages = [];
    if (detailError && content) {
      detailMessages.push(html('div', { class: 'xjc-message', role: 'status', 'data-kind': 'info', text: detailError }));
    }
    detailMessages.push(html('div', { class: 'xjc-message', role: 'status' }));
    panel.append(...detailMessages);
  }

  async function loadPlays(force = false) {
    if (loading || syncing || disposed || !panel?.isConnected) return;
    const generation = sessionGeneration;
    const scope = cacheKey();
    const stillCurrent = () => !disposed && generation === sessionGeneration && scope === cacheKey() && panel?.isConnected;
    let cached = readCache();
    let durable = null;
    try {
      durable = await withTimeout(readBundleDb(cacheKey()), 2500, '读取本地缓存超时');
      if (!validCacheRecord(durable, cacheKey())) durable = null;
      if (durable && (!cached || Number(durable.fetchedAt || 0) >= Number(cached.fetchedAt || 0))) cached = durable;
      else if (cached && !durable) void writeBundleDb({ ...cached, schemaVersion: CACHE_SCHEMA_VERSION, scope: cacheKey() }, cacheKey()).catch(() => undefined);
    } catch { /* localStorage cache remains the fallback */ }
    if (!stillCurrent()) return;
    if (!force && cached && isCompleteBundleRecord(cached)) {
      allPlays = normalizePlayList(cached.items);
      cacheBundleComplete = true;
      cacheVersion = cached.version || '';
      cacheScope = cacheKey();
      await restorePending();
      if (!stillCurrent()) return;
      panel.dataset.loaded = '1';
      panel.dataset.items = '1';
      render();
      void syncPlays(false, true);
      return;
    }
    if (cached && !isCompleteBundleRecord(cached)) {
      allPlays = [];
      cacheVersion = cached.version || '';
      cacheScope = cacheKey();
      panel.dataset.loaded = '';
      panel.dataset.items = '';
    }
    if (token() && !username()) {
      try { setSession(await api.me()); } catch { /* older sessions may not expose username */ }
      if (!stillCurrent()) return;
      cached = readCache();
    }
    if (!force && cached && isCompleteBundleRecord(cached)) {
      allPlays = normalizePlayList(cached.items);
      cacheBundleComplete = true;
      cacheVersion = cached.version || '';
      cacheScope = cacheKey();
      await restorePending();
      if (!stillCurrent()) return;
      panel.dataset.loaded = '1';
      panel.dataset.items = '1';
      render();
      void syncPlays(false, true);
      return;
    }
    await syncPlays(true, false);
  }

  async function syncPlays(force = false, background = false) {
    if (syncing) return;
    syncing = true;
    loading = !background;
    sessionGeneration += 1;
    const generation = sessionGeneration;
    const scope = cacheKey();
    let fallbackMessage = '';
    let saveWarning = '';
    let apiUpdateNotice = '';
    if (!background) {
      panel.dataset.loaded = '';
      render();
    }
    try {
      let check = null;
      const needsCompleteBundle = !cacheBundleComplete || !hasCompleteContent(allPlays);
      try { check = await api.check(cacheVersion); } catch { /* bundle download can still repair an incomplete cache */ }
      if (generation !== sessionGeneration || scope !== cacheKey() || disposed || !panel?.isConnected) return;
      if (!force && !check && !needsCompleteBundle && cacheScope === scope) {
        panel.dataset.loaded = '1';
        panel.dataset.items = '1';
        message('暂时无法检查更新，当前显示已缓存内容。', 'info');
        fallbackMessage = '暂时无法检查更新，当前显示已缓存内容。';
        return;
      }
      if (!force && check && !check.changed && !needsCompleteBundle && cacheScope === scope) {
        clearPending();
        panel.dataset.loaded = '1';
        panel.dataset.items = '1';
        return;
      }
      let nextPlays;
      let nextVersion;
      let bundleError = null;
      let snapshotSource = 'bundle';
      try {
        /* 静态数据包只在网站发布时重新生成:如果接口版本已经前进,但数据包仍停留在本地版本,
         * 说明数据包还没跟上线上内容,继续拿旧包会误判「无更新」,这里直接改用接口补齐差异。 */
        const manifest = await fetchManifest();
        const worldId = String(world()?.id ?? world()?.name ?? '');
        const entry = manifest.worlds?.[worldId];
        if (!entry) throw new Error('当前世界没有可用数据包。');
        const bundleStale = Boolean(check?.changed && check?.version && String(entry.version) !== String(check.version));
        if (bundleStale) {
          const apiSnapshot = await fetchApiSnapshot(check.version, { fresh: check.fresh });
          nextPlays = normalizePlayList(apiSnapshot.items);
          nextVersion = String(apiSnapshot.bundleVersion || check.version);
          snapshotSource = 'api';
        } else {
          const bundle = await fetchBundleSnapshot(cacheVersion, {
            manifest,
            onProgress: (loaded, total) => {
              if (generation === sessionGeneration && scope === cacheKey()) setDownloadProgress({ loadedBytes: loaded, totalBytes: total });
            },
          });
          nextPlays = normalizePlayList(bundle.items);
          nextVersion = String(bundle.bundleVersion || check?.version || cacheVersion || '');
        }
      } catch (error) {
        bundleError = error;
        setDownloadProgress({ phase: 'error', label: `完整数据包下载失败：${error.message}` });
        throw error;
      }
      if (generation !== sessionGeneration || scope !== cacheKey() || disposed || !panel?.isConnected) return;
      if (snapshotSource === 'api') {
        apiUpdateNotice = force
          ? '静态数据包尚未更新，已通过接口获取最新小剧场。'
          : '静态数据包尚未更新，已通过接口检查新增小剧场。';
      }
      if (force || cacheScope !== scope) {
        cacheBundleComplete = true;
        allPlays = nextPlays;
        cacheVersion = nextVersion;
        cacheScope = scope;
        clearPending(scope);
        panel.dataset.loaded = '1';
        panel.dataset.items = '1';
        loading = false;
        render();
        await nextPaint();
        const saved = await writeCache(allPlays, cacheVersion, true);
        if (generation !== sessionGeneration || scope !== cacheKey() || disposed || !panel?.isConnected) return;
        if (!saved) {
          saveWarning = '缓存保存失败，本次内容仅暂存于当前会话。';
          message(saveWarning, 'error');
        }
        if (bundleError) message('已使用接口回退，完整数据包未下载成功。', 'info');
        setDownloadProgress({
          phase: bundleError ? 'fallback' : 'complete',
          label: bundleError
            ? '已使用接口回退，完整数据包未下载成功。'
            : snapshotSource === 'api'
              ? '静态数据包尚未更新，已通过接口获取最新小剧场。'
              : '数据包已下载并保存。',
        });
      } else if (hasPlayChanges(allPlays, nextPlays)) {
        pendingPlays = nextPlays;
        pendingVersion = nextVersion;
        pendingUpdateCount = countNewPlays(allPlays, nextPlays);
        writePending(pendingPlays, pendingVersion, pendingUpdateCount);
        panel.dataset.loaded = '1';
        panel.dataset.items = '1';
      } else {
        cacheBundleComplete = true;
        if (String(nextVersion) !== String(cacheVersion)) {
          void writeCache(allPlays, nextVersion, true);
        }
        clearPending();
        panel.dataset.loaded = '1';
        panel.dataset.items = '1';
      }
    } catch (error) {
      if (allPlays.length) {
        panel.dataset.loaded = '1';
        message('网络暂时不可用，当前显示已缓存内容。', 'info');
      } else message(error.message, 'error');
    } finally {
      loading = false;
      syncing = false;
      const completedPhase = downloadProgress.phase;
      render();
      if (fallbackMessage) message(fallbackMessage, 'info');
      if (apiUpdateNotice) message(apiUpdateNotice, 'info');
      if (saveWarning) message(saveWarning, 'error');
      if (completedPhase !== 'fallback') clearDownloadProgress();
    }
  }

  async function openPlay(id, options = {}) {
    const pushHistory = options.pushHistory !== false;
    const parentView = options.parentView || (randomOpen ? 'random' : experimentalOpen ? 'experimental' : 'browser');
    detailParentView = parentView;
    const requestGeneration = ++detailRequestGeneration;
    const list = panel?.querySelector('[data-list]');
    listScrollTop = list?.scrollTop || 0;
    listSnapshotIds = Array.isArray(options.snapshotIds)
      ? options.snapshotIds.map((item) => String(item))
      : visiblePlays().map((item) => String(item.id));
    const cached = allPlays.find((item) => String(item.id) === String(id));
    if (pushHistory && !detailHistoryActive) {
      pushViewHistory('detail', { parentView });
      detailHistoryActive = true;
    }
    currentPlay = cached?.content ? cached : null;
    detailContinuations = Array.isArray(cached?.continuations) ? cached.continuations : [];
    detailLoading = !currentPlay;
    detailError = '';
    render();
    let detailChanged = false;
    try {
      if (!currentPlay) {
        currentPlay = normalizePlay(await api.play(id));
        detailChanged = true;
      }
      if (requestGeneration !== detailRequestGeneration || disposed || !panel?.isConnected || String(currentPlay?.id) !== String(id)) return;
      const continuationsIncluded = currentPlay.continuationsIncluded === true || currentPlay.continuationsComplete === true;
      if (!continuationsIncluded) {
        try {
          const continuationData = await api.continuations(id, 'asc');
          detailContinuations = normalizeContinuations(continuationData);
          currentPlay = {
            ...currentPlay,
            continuations: detailContinuations,
            continuationsIncluded: true,
            continuationsComplete: true,
          };
          detailChanged = true;
        } catch (error) {
          detailError = currentPlay.content ? '正文来自缓存，续写暂不可用。' : (error.message || '详情加载失败');
        }
      } else {
        detailContinuations = currentPlay.continuations;
      }
      if (currentPlay?.content && detailChanged) {
        allPlays = allPlays.map((item) => String(item.id) === String(id) ? { ...item, ...currentPlay, continuations: detailContinuations } : item);
        void writeCache(allPlays, cacheVersion, cacheBundleComplete);
      }
    } catch (error) {
      if (requestGeneration === detailRequestGeneration) detailError = error.message || '详情加载失败';
    } finally {
      if (requestGeneration !== detailRequestGeneration || disposed || !panel?.isConnected) return;
      detailLoading = false;
      render();
    }
  }

  function isUsableChatElement(input) {
    return input instanceof HTMLElement && input.isConnected && !input.disabled && !input.hidden && !input.closest(`#${ROOT_ID}, #xjc-chajian-settings`) && input.getAttribute('aria-hidden') !== 'true' && input.style.display !== 'none' && input.style.visibility !== 'hidden';
  }

  function getChatInput() {
    const ctx = context();
    const candidate = ctx.chatInput?.jquery ? ctx.chatInput[0] : ctx.chatInput;
    if (isUsableChatElement(candidate)) return candidate;
    const selectors = [
      '#send_textarea',
      'textarea[name="send_textarea"]',
      '[contenteditable="true"]',
    ];
    return selectors.map((selector) => [...document.querySelectorAll(selector)].find(isUsableChatElement)).find(Boolean) || null;
  }

  function dispatchInput(input) {
    try { input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: null })); }
    catch { input.dispatchEvent(new Event('input', { bubbles: true })); }
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: ' ' }));
  }

  function fill(text) {
    const input = getChatInput();
    if (!input) throw new Error('找不到 SillyTavern 消息输入框。');
    if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) {
      const setter = Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')?.set;
      if (!setter) throw new Error('无法写入 SillyTavern 消息输入框。');
      setter.call(input, text);
    } else if (input.isContentEditable || input.getAttribute('contenteditable') === 'true') {
      input.textContent = text;
    } else {
      throw new Error('找不到可编辑的 SillyTavern 消息输入框。');
    }
    dispatchInput(input);
    input.focus();
  }

  async function send(text) {
    const ctx = context();
    if (ctx.isGenerating?.()) throw new Error('当前正在生成，请稍后再发送。');
    if (ctx.chatInput?.send) { await ctx.chatInput.send(text, { forceChId: ctx.chatId }); return; }
    fill(text);
    const button = document.querySelector('#send_but');
    if (!button) throw new Error('当前 SillyTavern 版本没有可用的发送接口。');
    button.click();
  }

  async function handlePanelClick(event) {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === 'close') closePanel();
      else if (action === 'apply-updates') await mergePendingPlays();
      else if (action === 'clear-search') { searchDraft = ''; searchText = ''; currentPage = 1; pageInput = ''; listScrollTop = 0; render(); }
      else if (action === 'clear-filters') {
        preferenceView = 'all';
        preferenceMenuOpen = false;
        searchDraft = '';
        searchText = '';
        categoryDraft = '';
        categoryFilter = '';
        authorDraft = '';
        authorFilter = '';
        currentPage = 1;
        pageInput = '';
        listScrollTop = 0;
        render();
      }
      else if (action === 'toggle-preference-menu') {
        preferenceMenuOpen = !preferenceMenuOpen;
        themeMenuOpen = false;
        rerenderKeepingListScroll();
      }
      else if (action === 'toggle-theme-menu') {
        themeMenuOpen = !themeMenuOpen;
        preferenceMenuOpen = false;
        rerenderKeepingListScroll();
      }
      else if (action === 'theme-mode') {
        setThemeMode(button.dataset.themeMode || 'tavern');
        themeMenuOpen = false;
        rerenderKeepingListScroll();
      }
      else if (action === 'toggle-card-actions') {
        setCardActionsHidden(!cardActionsHidden());
        rerenderKeepingListScroll();
      }
      else if (action === 'cycle-sort') {
        setSortMode(nextSortMode());
        preferenceMenuOpen = false;
        themeMenuOpen = false;
        currentPage = 1;
        pageInput = '';
        listScrollTop = 0;
        render();
        message(`已切换排序：${sortModeInfo().label}`, 'info');
      }
      else if (action === 'preference-view') {
        const view = button.dataset.view || 'all';
        preferenceView = view === 'all' || preferenceView === view ? 'all' : view;
        preferenceMenuOpen = false;
        themeMenuOpen = false;
        currentPage = 1;
        pageInput = '';
        listScrollTop = 0;
        render();
      }
      else if (action === 'locate-play') {
        locatePlayInList(button.dataset.playId);
      }
      else if (action === 'toggle-bookmark' || action === 'toggle-favorite') {
        const id = button.dataset.playId || currentPlay?.id || '';
        const listName = action === 'toggle-bookmark' ? 'bookmarks' : 'favorites';
        const added = togglePreferenceMark(listName, id);
        rerenderKeepingListScroll();
        message(`${added ? '已添加' : '已取消'}${listName === 'bookmarks' ? '书签' : '收藏'}`, 'info');
      }
      else if (action === 'mark-played' || action === 'mark-skipped') {
        const id = button.dataset.playId || currentPlay?.id || '';
        const status = action === 'mark-played' ? 'played' : 'skipped';
        const nextStatus = getPlayStatus(id) === status ? '' : status;
        setPlayStatus(id, nextStatus);
        rerenderKeepingListScroll();
        message(nextStatus ? `已标记为${nextStatus === 'played' ? '已玩过' : '跳过'}` : '已取消游玩标记', 'info');
      }
      else if (action === 'clear-play-status') {
        const id = button.dataset.playId || currentPlay?.id || '';
        setPlayStatus(id, '');
        rerenderKeepingListScroll();
        message('已清除游玩标记', 'info');
      }
      else if (action === 'open-experimental') openChildView('experimental');
      else if (action === 'open-random') openChildView('random');
      else if (action === 'close-random' || action === 'close-experimental') {
        if (childHistoryActive) history.back();
        else {
          randomOpen = false;
          experimentalOpen = false;
          randomResult = null;
          render();
        }
      }
      else if (action === 'random-mode-repeatable' || action === 'random-mode-unique') {
        randomMode = action.endsWith('unique') ? 'unique' : 'repeatable';
        randomResult = null;
        await pickRandomAndOpen(randomMode);
      }
      else if (action === 'clear-random-seen') { storage.removeItem(`${CACHE_PREFIX}random:${encodeURIComponent(bundleScope())}`); randomResult = null; render(); }
      else if (action === 'close-experimental') { experimentalOpen = false; render(); }
      else if (action === 'download-full') await runExperimentalDownload('full');
      else if (action === 'download-delta') await runExperimentalDownload('delta');
      else if (action === 'download-retry') await runExperimentalDownload('full');
      else if (action === 'delete-cache') await deleteLocalCache();
      else if (action === 'previous-detail' || action === 'next-detail') {
        const index = listSnapshotIds.indexOf(String(currentPlay?.id));
        const nextIndex = index + (action === 'next-detail' ? 1 : -1);
        if (nextIndex >= 0 && nextIndex < listSnapshotIds.length) {
          await openPlay(listSnapshotIds[nextIndex], {
            pushHistory: false,
            parentView: detailParentView,
            snapshotIds: listSnapshotIds,
          });
        }
      }
      else if (action === 'back') {
        if (detailHistoryActive) history.back();
        else if (childHistoryActive) history.back();
        else restoreParentView();
      }
      else if (action === 'logout') { await api.logout(); clearSession(); currentPlay = null; detailLoading = false; detailError = ''; panel.dataset.loaded = ''; render(); }
      else if (action === 'first-page' || action === 'previous-page' || action === 'next-page' || action === 'last-page') {
        const totalPages = Math.max(1, Math.ceil(visiblePlays().length / pageSize));
        if (action === 'first-page') currentPage = 1;
        else if (action === 'last-page') currentPage = totalPages;
        else currentPage += action === 'next-page' ? 1 : -1;
        currentPage = Math.max(1, Math.min(currentPage, totalPages));
        pageInput = '';
        listScrollTop = 0;
        render();
      }
      else if (action === 'jump-page') {
        const input = panel?.querySelector('[data-page-input]');
        const totalPages = Math.max(1, Math.ceil(visiblePlays().length / pageSize));
        const requested = Number.parseInt(pageInput || input?.value || '', 10);
        if (Number.isFinite(requested)) {
          currentPage = Math.max(1, Math.min(requested, totalPages));
          pageInput = '';
          listScrollTop = 0;
          render();
        }
      }
      else if (action === 'copy-continuation') {
        const index = Number(button.dataset.continuationIndex);
        const text = displayText(detailContinuations[Number.isInteger(index) ? index : -1]?.content);
        if (!text) { message('暂无可复制续写', 'info'); return; }
        await navigator.clipboard.writeText(text);
        message('已复制续写');
      }
      else if (action === 'copy-play' || action === 'fill-play' || action === 'send-play') {
        const play = allPlays.find((item) => String(item.id) === String(button.dataset.playId));
        const text = displayText(play?.content || play?.contentPreview);
        if (!text) { message('暂无正文', 'info'); return; }
        if (action === 'copy-play') { await navigator.clipboard.writeText(text); message('已复制'); }
        else if (action === 'fill-play') { fill(text); message('已填入聊天输入框'); }
        else if (action === 'send-play' && !sendBusy) {
          sendBusy = true;
          button.disabled = true;
          try { await send(text); message('已发送'); }
          finally { sendBusy = false; button.disabled = false; }
        }
      }
      else if (button.dataset.playId) await openPlay(button.dataset.playId);
      else if (action === 'copy') { await navigator.clipboard.writeText(currentPlay.content || currentPlay.contentPreview || ''); message('已复制'); }
      else if (action === 'fill') { fill(currentPlay.content || currentPlay.contentPreview || ''); message('已填入聊天输入框'); }
      else if (action === 'send' && !sendBusy) { sendBusy = true; button.disabled = true; await send(currentPlay.content || currentPlay.contentPreview || ''); message('已发送'); button.disabled = false; sendBusy = false; }
    } catch (error) { message(error.message || '操作失败', 'error'); sendBusy = false; button.disabled = false; }
  }

  function handlePanelSubmit(event) {
    event.preventDefault();
    const form = event.target;
    if (form.dataset.form === 'login') {
      const data = new FormData(form);
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      api.login(String(data.get('username') || '').trim(), String(data.get('password') || '')).then(async (result) => {
        setSession(result);
        try { setSession(await api.me()); } catch { /* username is optional for cached content */ }
        panel.dataset.loaded = '';
        allPlays = [];
        cacheVersion = '';
        cacheScope = '';
        cacheBundleComplete = false;
        render();
        loadPlays(true);
      }).catch((error) => { message(error.message, 'error'); submit.disabled = false; });
    } else if (form.dataset.form === 'search') {
      const data = new FormData(form);
      searchText = String(data.get('search') || '').trim();
      categoryFilter = String(data.get('category') || '').trim();
      authorFilter = String(data.get('author') || '').trim();
      searchDraft = searchText;
      categoryDraft = categoryFilter;
      authorDraft = authorFilter;
      currentPage = 1;
      pageInput = '';
      listScrollTop = 0;
      render();
    }
  }

  function handlePanelInput(event) {
    if (event.target.matches?.('[data-page-input]')) pageInput = event.target.value;
    else if (event.target.matches?.('[data-form="search"] input')) searchDraft = event.target.value;
  }

  function handlePanelChange(event) {
    if (event.target.matches?.('[data-page-size]')) {
      const nextSize = Number(event.target.value);
      if ([10, 20, 30, 50, 100].includes(nextSize)) {
        pageSize = nextSize;
        currentPage = 1;
        pageInput = '';
        listScrollTop = 0;
        render();
      }
      return;
    }
    if (event.target.matches?.('[data-form="search"] select')) {
      const form = event.target.closest('form');
      if (!form) return;
      const data = new FormData(form);
      searchText = String(data.get('search') || '').trim();
      categoryFilter = String(data.get('category') || '').trim();
      authorFilter = String(data.get('author') || '').trim();
      searchDraft = searchText;
      categoryDraft = categoryFilter;
      authorDraft = authorFilter;
      currentPage = 1;
      pageInput = '';
      listScrollTop = 0;
      render();
    }
  }

  function renderSettings() {
    const host = document.querySelector('#extensions_settings2, #extensions_settings');
    if (!host) return;
    let box = document.querySelector('#xjc-chajian-settings');
    if (!box) { box = html('div', { id: 'xjc-chajian-settings', class: 'xjc-settings inline-drawer' }); host.append(box); }
    const collapsed = settings.settingsCollapsed;
    box.classList.add('inline-drawer');
    box.replaceChildren(
      html('div', {
        class: 'inline-drawer-toggle inline-drawer-header xjc-settings-toggle',
        role: 'button',
        tabindex: '0',
        'aria-expanded': String(!collapsed),
        'aria-controls': 'xjc-chajian-settings-content',
      }, [
        html('b', { text: DISPLAY_NAME }),
        html('div', { class: `inline-drawer-icon fa-solid fa-circle-chevron-${collapsed ? 'right' : 'down'} xjc-settings-chevron` }),
      ]),
      html('div', { id: 'xjc-chajian-settings-content', class: 'inline-drawer-content', hidden: collapsed }, [
        settingToggle('magicWandEnabled', '显示魔法棒入口'),
        settingToggle('floatingBallEnabled', '显示悬浮球入口'),
        html('label', { class: 'xjc-setting-label xjc-site-label' }, [html('span', { text: '网站地址' }), html('input', { value: settings.apiBaseUrl, 'data-setting': 'apiBaseUrl', type: 'url' })]),
        html('button', { type: 'button', 'data-xjc-setting-action': 'logout', text: '退出游客账号' }),
      ]),
    );
    const toggle = box.querySelector('.xjc-settings-toggle');
    const content = box.querySelector('.inline-drawer-content');
    const icon = box.querySelector('.inline-drawer-icon');
    const setCollapsed = (nextCollapsed, persist = false) => {
      settings.settingsCollapsed = nextCollapsed;
      content.hidden = nextCollapsed;
      content.style.display = nextCollapsed ? 'none' : 'block';
      icon.classList.toggle('fa-circle-chevron-right', nextCollapsed);
      icon.classList.toggle('fa-circle-chevron-down', !nextCollapsed);
      icon.classList.toggle('down', !nextCollapsed);
      icon.classList.toggle('up', false);
      toggle.setAttribute('aria-expanded', String(!nextCollapsed));
      if (persist) saveSettings();
    };
    setCollapsed(collapsed);
    const toggleCollapse = () => setCollapsed(!settings.settingsCollapsed, true);
    toggle.addEventListener('click', (event) => {
      // SillyTavern also delegates drawer clicks to the document.
      event.stopPropagation();
      toggleCollapse();
    });
    toggle.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleCollapse(); } });
    box.querySelector('.inline-drawer-content').addEventListener('change', (event) => {
      const el = event.target;
      const key = el.dataset.setting;
      if (!key) return;
      const value = el.type === 'checkbox' ? el.checked : el.value.trim();
      if (key === 'apiBaseUrl') {
        try {
          const nextUrl = new URL(value || DEFAULT_API);
          if (!['http:', 'https:'].includes(nextUrl.protocol) || nextUrl.username || nextUrl.password) throw new Error();
          settings.apiBaseUrl = nextUrl.href.replace(/\/$/, '');
        } catch {
          message('网站地址无效，请填写 http 或 https 地址。', 'error');
          renderSettings();
          return;
        }
        clearSession();
        currentPlay = null;
        panel.dataset.loaded = '';
        resetTransport();
      } else {
        settings[key] = value;
      }
      saveSettings();
    });
    box.querySelector('.inline-drawer-content').addEventListener('click', async (event) => {
      if (event.target.dataset.xjcSettingAction === 'logout') { await api.logout(); clearSession(); render(); }
    });
  }

  function settingToggle(key, label) { return html('label', { class: 'xjc-setting-label' }, [html('input', { type: 'checkbox', checked: settings[key], 'data-setting': key }), html('span', { text: label })]); }

  function refreshEntryPoints() {
    if (settings.magicWandEnabled) registerWand(); else unregisterWand();
    if (settings.floatingBallEnabled) createBall(); else removeBall();
  }

  function registerWand() {
    if (wandEntry?.isConnected || disposed || !settings.magicWandEnabled) return;
    const menu = document.querySelector('#extensionsMenu');
    if (!menu) {
      wandObserver ??= new MutationObserver(registerWand);
      wandObserver.observe(document.body, { childList: true, subtree: true });
      return;
    }
    wandObserver?.disconnect();
    wandObserver = null;
    menu.querySelector('[data-xjc-wand-entry]')?.remove();
    wandEntry = html('div', {
      class: 'list-group-item flex-container flexGap5',
      'data-xjc-wand-entry': 'true',
      role: 'button',
      tabindex: '0',
      title: `打开${DISPLAY_NAME}`,
      'aria-label': `打开${DISPLAY_NAME}`,
      onclick: openPanel,
      onkeydown: (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openPanel();
        }
      },
    }, [
      html('div', { class: 'fa-solid fa-masks-theater extensionsMenuExtensionButton', 'aria-hidden': 'true' }),
      html('span', { text: DISPLAY_NAME }),
    ]);
    menu.append(wandEntry);
  }

  function unregisterWand() {
    wandEntry?.remove();
    wandEntry = null;
    wandObserver?.disconnect();
    wandObserver = null;
  }

  function createBall() {
    if (!root?.isConnected) createPanel();
    if (floatingBall?.isConnected) {
      if (root?.isConnected && floatingBall.parentElement !== root) root.append(floatingBall);
      return;
    }
    floatingBall = document.querySelector(`#${BALL_ID}`) || null;
    if (floatingBall?.isConnected) {
      if (root?.isConnected && floatingBall.parentElement !== root) root.append(floatingBall);
      return;
    }
    floatingBall?.remove();
    floatingBall = html('button', { id: BALL_ID, class: 'xjc-floating-ball', type: 'button', 'aria-label': `打开${DISPLAY_NAME}`, title: DISPLAY_NAME });
    floatingBall.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><g transform="translate(0 3)"><path d="M24 5 28.8 16.2 41 17.3 31.8 25.3 34.6 37.2 24 31 13.4 37.2 16.2 25.3 7 17.3 19.2 16.2Z"/><path d="M18 21h12M18 26h8"/></g></svg>';
    floatingBall.style.right = `${Math.max(8, Number(settings.floatingBallPosition.right) || 20)}px`;
    floatingBall.style.bottom = `${Math.max(8, Number(settings.floatingBallPosition.bottom) || 24)}px`;
    floatingBall.addEventListener('click', openPanel);
    makeBallDraggable();
    (root?.isConnected ? root : document.body).append(floatingBall);
  }

  function makeBallDraggable() {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let startRight = 0;
    let startBottom = 0;
    const start = (event) => {
      const point = event.touches?.[0] || event;
      dragging = true;
      moved = false;
      startX = point.clientX;
      startY = point.clientY;
      const rect = floatingBall.getBoundingClientRect();
      startRight = window.innerWidth - rect.right;
      startBottom = window.innerHeight - rect.bottom;
      floatingBall.classList.add('is-dragging');
      try { floatingBall.setPointerCapture?.(event.pointerId); } catch { /* ignore */ }
      event.preventDefault();
    };
    const move = (event) => {
      if (!dragging) return;
      const point = event.touches?.[0] || event;
      const dx = point.clientX - startX;
      const dy = point.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      const rect = floatingBall.getBoundingClientRect();
      const right = Math.max(8, Math.min(window.innerWidth - rect.width - 8, startRight - dx));
      const bottom = Math.max(8, Math.min(window.innerHeight - rect.height - 8, startBottom - dy));
      floatingBall.style.right = `${right}px`;
      floatingBall.style.bottom = `${bottom}px`;
      settings.floatingBallPosition = { right, bottom };
    };
    const end = () => {
      if (!dragging) return;
      dragging = false;
      if (!floatingBall?.isConnected) return;
      floatingBall.classList.remove('is-dragging');
      if (moved) {
        saveSettings();
        floatingBall.dataset.suppressClick = '1';
        window.setTimeout(() => {
          if (floatingBall?.isConnected) delete floatingBall.dataset.suppressClick;
        }, 0);
      }
    };
    const click = (event) => { if (floatingBall.dataset.suppressClick) { event.stopImmediatePropagation(); } };
    floatingBall.addEventListener('pointerdown', start);
    floatingBall.addEventListener('pointermove', move);
    floatingBall.addEventListener('pointerup', end);
    floatingBall.addEventListener('pointercancel', end);
    floatingBall.addEventListener('click', click, true);
  }

  function removeBall() { floatingBall?.remove(); floatingBall = null; }

  function init() {
    if (disposed) disposed = false;
    if (root || panel || floatingBall || document.querySelector('#xjc-chajian-settings')) {
      dispose();
      disposed = false;
    }
    getSettings();
    createPanel();
    renderSettings();
    refreshEntryPoints();
    const submit = (event) => { if (event.target.closest?.(`#${ROOT_ID}`)) handlePanelSubmit(event); };
    document.addEventListener('submit', submit);
    listeners.push(() => document.removeEventListener('submit', submit));
    const onTheme = () => applyTheme();
    window.addEventListener('theme-updated', onTheme);
    onTheme();
    listeners.push(() => window.removeEventListener('theme-updated', onTheme));
  }

  function dispose() {
    disposed = true;
    sessionGeneration += 1;
    detailRequestGeneration += 1;
    abortDownload();
    unregisterWand();
    removeBall();
    listeners.splice(0).forEach((off) => off());
    root?.remove();
    root = null;
    panel = null;
    document.querySelectorAll('#xjc-chajian-settings').forEach((node) => node.remove());
    experimentalOpen = false;
    randomOpen = false;
    randomResult = null;
    preferenceMenuOpen = false;
    themeMenuOpen = false;
    currentPlay = null;
    detailContinuations = [];
    panelHistoryActive = false;
    detailHistoryActive = false;
    childHistoryActive = false;
    historyTransitionPending = false;
    detailParentView = 'browser';
    loading = false;
    syncing = false;
  }

  window.XJCChajian = { init, dispose };

  const onReady = () => { if (!disposed) init(); };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', onReady, { once: true });
    listeners.push(() => document.removeEventListener('DOMContentLoaded', onReady));
  } else init();
})();
