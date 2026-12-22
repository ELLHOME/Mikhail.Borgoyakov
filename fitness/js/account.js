/**
 * Telegram account and cloud sync.
 * The device keeps working from localStorage; the account holds one snapshot of the
 * synced keys with a revision number, so two devices never overwrite each other silently.
 */

const SESSION_KEY = 'siluetika_account_v1';
const META_KEY = 'siluetika_sync_v1';
const BACKUP_KEY = 'siluetika_sync_backup_v1';
const SNAPSHOT_VERSION = 1;
const PUSH_DELAY_MS = 3000;
const PULL_EVERY_MS = 5 * 60 * 1000;
const POLL_EVERY_MS = 2000;
const REQUEST_TIMEOUT_MS = 75000;
const FIRST_TRY_TIMEOUT_MS = 8000;
const FIRST_TRY_LARGE_TIMEOUT_MS = 25000;
export const LARGE_BODY_BYTES = 8000;
const KEEPALIVE_MAX_BYTES = 60000;

const cfg = {
  apiBase: '',
  largeApiBase: '', // same server on a route that survives large transfers
  keys: [],
  mealsKey: '',
  countKeys: {},
  onChange: () => {},
  onRemoteApplied: () => {},
  askConflict: async () => null,
  toast: () => {},
};

const st = {
  session: null,
  status: 'idle', // idle | syncing | ok | offline | conflict | error
  error: '',
  lastSyncAt: 0,
  login: null, // { phase: 'starting' | 'waiting' | 'error', link, code, expiresAt, error }
};

let lastGoodBase = '';
let queue = Promise.resolve();
let conflictDeferredUntil = 0;
const CONFLICT_SNOOZE_MS = 10 * 60 * 1000;
let pushTimer = null;
let pollTimer = null;
let pullTimer = null;

function readLs(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeLs(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function readJsonLs(key) {
  try { return JSON.parse(readLs(key) || 'null'); } catch { return null; }
}

function emit() {
  try { cfg.onChange(getAccountState()); } catch { /* UI must not break sync */ }
}

export function getAccountState() {
  return {
    available: Boolean(cfg.apiBase),
    user: st.session?.user || null,
    status: st.status,
    error: st.error,
    lastSyncAt: st.lastSyncAt,
    login: st.login ? { ...st.login } : null,
  };
}

/* ----------------------------- Snapshot ----------------------------- */
function stripMealThumbs(raw) {
  try {
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return raw;
    return JSON.stringify(list.map((m) => (m && m.thumb ? { ...m, thumb: null } : m)));
  } catch {
    return raw;
  }
}

function collect() {
  const keys = {};
  for (const key of cfg.keys) {
    const raw = readLs(key);
    if (raw == null) continue;
    keys[key] = key === cfg.mealsKey ? stripMealThumbs(raw) : raw;
  }
  return keys;
}

function hashKeys(keys) {
  const text = Object.keys(keys).sort().map((k) => `${k}\u0000${keys[k]}`).join('\u0001');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}.${text.length}`;
}

function parseList(raw) {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function summarize(keys) {
  const c = cfg.countKeys;
  let waterDays = 0;
  try { waterDays = Object.keys(JSON.parse(keys[c.water] || '{}') || {}).length; } catch { /* broken value counts as none */ }
  let sizeDays = [];
  try {
    sizeDays = Object.keys(JSON.parse(keys[c.profile] || '{}')?.diary?.sizes || {});
  } catch { /* legacy or damaged profile */ }
  const dates = [...parseList(keys[c.workouts]).map((w) => w?.completedAt), ...parseList(keys[c.meals]).map((m) => m?.createdAt || m?.date)]
    .map((d) => Date.parse(d || ''))
    .filter(Number.isFinite);
  for (const day of sizeDays) {
    const time = Date.parse(day + 'T00:00:00');
    if (Number.isFinite(time)) dates.push(time);
  }
  return {
    workouts: parseList(keys[c.workouts]).length,
    meals: parseList(keys[c.meals]).length,
    checkins: parseList(keys[c.checkins]).length,
    waterDays,
    sizeDays: sizeDays.length,
    hasProfile: Boolean(keys[c.profile]),
    hasPlan: Boolean(keys[c.plan] && keys[c.plan] !== 'null'),
    lastActivity: dates.length ? Math.max(...dates) : 0,
  };
}

function hasMeaningfulData(keys) {
  const s = summarize(keys);
  return s.hasProfile || s.hasPlan || s.workouts > 0 || s.meals > 0 || s.checkins > 0 || s.waterDays > 0;
}

function loadMeta() {
  const m = readJsonLs(META_KEY);
  return m && Number.isFinite(m.rev) && typeof m.hash === 'string' ? m : null;
}
function saveMeta(rev, hash) {
  writeLs(META_KEY, JSON.stringify({ rev, hash, at: Date.now() }));
}

function applyRemote(remoteKeys, rev) {
  const local = collect();
  writeLs(BACKUP_KEY, JSON.stringify({ at: Date.now(), keys: local }));
  // Meal photos never leave the device, so keep the local thumbnails for meals that are still there.
  const thumbs = new Map(parseList(readLs(cfg.mealsKey)).filter((m) => m?.id && m.thumb).map((m) => [m.id, m.thumb]));
  for (const key of cfg.keys) {
    let value = typeof remoteKeys[key] === 'string' ? remoteKeys[key] : null;
    if (value != null && key === cfg.mealsKey && thumbs.size) {
      const list = parseList(value);
      if (list.length) value = JSON.stringify(list.map((m) => (m?.id && thumbs.has(m.id) ? { ...m, thumb: thumbs.get(m.id) } : m)));
    }
    writeLs(key, value);
  }
  saveMeta(rev, hashKeys(collect()));
  try { cfg.onRemoteApplied(); } catch (err) { console.warn('Sync: re-render failed', err); }
}

/* ----------------------------- Network ----------------------------- */
class AuthError extends Error {}

// A cut connection hangs without an error, so the timeout covers reading the body too.
async function send(url, init, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { ...init, signal: ctrl.signal });
    return { resp, text: await resp.text() };
  } finally {
    clearTimeout(timer);
  }
}

function parseObject(text) {
  try { return JSON.parse(text) || {}; } catch { return {}; }
}

async function api(method, path, body, { keepalive = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (st.session?.token) headers.Authorization = `Bearer ${st.session.token}`;
  const payload = method === 'GET' ? undefined : JSON.stringify(body || {});
  const large = path === '/fitness/sync' && new Blob([payload ?? JSON.stringify(collect())]).size > LARGE_BODY_BYTES;
  const order = large ? [cfg.largeApiBase, cfg.apiBase] : [lastGoodBase, cfg.apiBase, cfg.largeApiBase];
  const firstTryMs = large ? FIRST_TRY_LARGE_TIMEOUT_MS : FIRST_TRY_TIMEOUT_MS;
  const bases = [...new Set(order.filter(Boolean))];
  let result = null;
  for (let i = 0; i < bases.length && !result; i += 1) {
    const timeoutMs = i < bases.length - 1 ? firstTryMs : REQUEST_TIMEOUT_MS;
    result = await send(`${bases[i]}${path}`, { method, headers, body: payload, keepalive }, timeoutMs).catch(() => null);
    if (result) lastGoodBase = bases[i];
  }
  if (!result) throw Object.assign(new Error('Нет связи с сервером'), { offline: true });
  const { resp } = result;
  const data = parseObject(result.text);
  if (resp.status === 401 && st.session) {
    signedOut();
    throw new AuthError('Вход устарел. Войдите через Telegram ещё раз');
  }
  if (resp.status === 409 && data.conflict) return { conflict: true, ...data };
  if (!resp.ok || data.ok === false) throw new Error(data.error || `Ошибка сервера (${resp.status})`);
  return data;
}

function serial(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

function setStatus(status, error = '') {
  st.status = status;
  st.error = error;
  if (status === 'ok') st.lastSyncAt = Date.now();
  emit();
}

function failSync(err) {
  if (err instanceof AuthError) {
    cfg.toast(err.message, true);
    return;
  }
  setStatus(err?.offline ? 'offline' : 'error', err?.message || 'Не удалось синхронизировать');
}

async function push(baseRev, local, localHash, depth = 0, force = false) {
  const res = await api('POST', '/fitness/sync', { baseRev, data: { v: SNAPSHOT_VERSION, keys: local } });
  if (res.conflict) {
    if (depth > 0) throw new Error('Данные снова изменились на другом устройстве');
    return reconcile(res, depth + 1, force);
  }
  saveMeta(res.rev, localHash);
  return 'ok';
}

async function reconcile(remote, depth = 0, force = false) {
  const meta = loadMeta();
  const local = collect();
  const localHash = hashKeys(local);
  const remoteKeys = remote.data && typeof remote.data.keys === 'object' ? remote.data.keys : null;
  const rev = Number(remote.rev) || 0;

  if (!remoteKeys) {
    if (hasMeaningfulData(local) || meta) return push(rev, local, localHash, depth, force);
    saveMeta(rev, localHash);
    return 'ok';
  }
  if (hashKeys(remoteKeys) === localHash) {
    saveMeta(rev, localHash);
    return 'ok';
  }
  const dirty = !meta || meta.hash !== localHash;
  if (meta && meta.rev === rev) {
    return dirty ? push(rev, local, localHash, depth, force) : 'ok';
  }
  if (!dirty || !hasMeaningfulData(local)) {
    applyRemote(remoteKeys, rev);
    cfg.toast('Данные обновлены из аккаунта');
    return 'ok';
  }
  if (!force && Date.now() < conflictDeferredUntil) return 'conflict';
  const choice = await cfg.askConflict({
    remote: { ...summarize(remoteKeys), updatedAt: (Number(remote.updatedAt) || 0) * 1000 },
    local: summarize(local),
  });
  if (choice === 'remote') {
    applyRemote(remoteKeys, rev);
    cfg.toast('Оставили данные из аккаунта');
    return 'ok';
  }
  if (choice === 'local') {
    const outcome = await push(rev, local, localHash, depth, force);
    if (outcome === 'ok') cfg.toast('Данные этого устройства сохранены в аккаунт');
    return outcome;
  }
  conflictDeferredUntil = Date.now() + CONFLICT_SNOOZE_MS;
  return 'conflict';
}

/** force: ask about a conflict even if the user postponed the choice. */
export function syncNow({ force = false } = {}) {
  if (!st.session) return Promise.resolve();
  return serial(async () => {
    if (!st.session) return;
    setStatus('syncing');
    try {
      const remote = await api('GET', '/fitness/sync');
      if (remote.user && st.session) {
        st.session.user = remote.user;
        writeLs(SESSION_KEY, JSON.stringify(st.session));
      }
      const outcome = await reconcile(remote, 0, force);
      if (outcome === 'conflict') setStatus('conflict', 'Нужно выбрать, какие данные оставить');
      else setStatus('ok');
    } catch (err) {
      failSync(err);
    }
  });
}

function pushIfDirty() {
  if (!st.session) return Promise.resolve();
  const meta = loadMeta();
  if (!meta) return syncNow();
  if (hashKeys(collect()) === meta.hash) return Promise.resolve();
  return serial(async () => {
    const m = loadMeta();
    const local = collect();
    const h = hashKeys(local);
    if (!st.session || !m || h === m.hash) return;
    setStatus('syncing');
    try {
      const outcome = await push(m.rev, local, h);
      if (outcome === 'conflict') setStatus('conflict', 'Нужно выбрать, какие данные оставить');
      else setStatus('ok');
    } catch (err) {
      failSync(err);
    }
  });
}

/** Call after any change of synced data; pushes after a short pause. */
export function notifyLocalChange() {
  if (!st.session) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(pushIfDirty, PUSH_DELAY_MS);
}

function flushOnHide() {
  if (!st.session) return;
  const meta = loadMeta();
  const local = collect();
  const h = hashKeys(local);
  if (!meta || h === meta.hash) return;
  const body = JSON.stringify({ baseRev: meta.rev, data: { v: SNAPSHOT_VERSION, keys: local } });
  // keepalive requests are capped at 64 KB; bigger snapshots go out on the next visit.
  if (body.length > KEEPALIVE_MAX_BYTES) return;
  clearTimeout(pushTimer);
  serial(async () => {
    try {
      const res = await api('POST', '/fitness/sync', JSON.parse(body), { keepalive: true });
      if (!res.conflict) saveMeta(res.rev, h);
    } catch { /* retried on the next visit */ }
  });
}

/* ----------------------------- Login ----------------------------- */
function stopPolling() {
  clearTimeout(pollTimer);
  pollTimer = null;
}

async function pollOnce() {
  const login = st.login;
  if (!login || login.phase !== 'waiting') return;
  stopPolling();
  if (Date.now() > login.expiresAt) {
    st.login = { phase: 'error', error: 'Ссылка для входа устарела. Попробуйте ещё раз' };
    emit();
    return;
  }
  try {
    const res = await api('GET', `/fitness/auth/poll?code=${encodeURIComponent(login.code)}`);
    if (st.login !== login) return;
    if (res.status === 'ok' && res.token) {
      st.session = { token: res.token, user: res.user || null };
      writeLs(SESSION_KEY, JSON.stringify(st.session));
      writeLs(META_KEY, null);
      st.login = null;
      cfg.toast('Вы вошли через Telegram');
      emit();
      syncNow();
      return;
    }
    if (res.status === 'declined' || res.status === 'expired') {
      st.login = { phase: 'error', error: res.status === 'declined' ? 'Вход отменён в Telegram' : 'Ссылка для входа устарела. Попробуйте ещё раз' };
      emit();
      return;
    }
  } catch {
    // A dropped poll is retried on the next tick.
  }
  if (st.login === login) pollTimer = setTimeout(pollOnce, POLL_EVERY_MS);
}

export async function startLogin() {
  if (!cfg.apiBase || st.session) return;
  stopPolling();
  const login = { phase: 'starting' };
  st.login = login;
  emit();
  try {
    const res = await api('POST', '/fitness/auth/start', {});
    if (st.login !== login) return;
    st.login = {
      phase: 'waiting',
      code: res.code,
      link: res.link,
      expiresAt: Date.now() + (Number(res.expiresIn) || 600) * 1000,
    };
    emit();
    pollTimer = setTimeout(pollOnce, POLL_EVERY_MS);
  } catch (err) {
    if (st.login !== login) return;
    st.login = { phase: 'error', error: err?.message || 'Не удалось начать вход' };
    emit();
  }
}

export function cancelLogin() {
  stopPolling();
  st.login = null;
  emit();
}

function signedOut() {
  stopPolling();
  clearTimeout(pushTimer);
  st.session = null;
  st.status = 'idle';
  st.error = '';
  st.lastSyncAt = 0;
  conflictDeferredUntil = 0;
  writeLs(SESSION_KEY, null);
  writeLs(META_KEY, null);
  emit();
}

/** Signs out; the data stays both on this device and in the account. */
export async function logout() {
  if (!st.session) return;
  await pushIfDirty();
  try { await api('POST', '/fitness/auth/logout', {}); } catch { /* the token is dropped locally anyway */ }
  signedOut();
}

export function initAccount(options) {
  Object.assign(cfg, options);
  cfg.apiBase = String(cfg.apiBase || '').replace(/\/+$/, '');
  cfg.largeApiBase = String(cfg.largeApiBase || '').replace(/\/+$/, '');
  const saved = readJsonLs(SESSION_KEY);
  st.session = saved?.token ? saved : null;
  if (!cfg.apiBase) {
    emit();
    return;
  }
  window.addEventListener('siluetika:data', notifyLocalChange);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushOnHide();
      return;
    }
    if (st.login?.phase === 'waiting') pollOnce();
    if (st.session && Date.now() - st.lastSyncAt > 15000) syncNow();
  });
  clearInterval(pullTimer);
  pullTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && st.session) syncNow();
  }, PULL_EVERY_MS);
  emit();
  if (st.session) syncNow();
}
