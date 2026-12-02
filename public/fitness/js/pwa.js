/* Installable app: service worker, install prompt, iPhone/Android hints, standalone mode. */
const DISMISS_KEY = 'siluetika:install-card-dismissed';
const SW_DEV_KEY = 'siluetika:sw-dev';
// The page's own build: app.js imports this module as pwa.js?v=<version>, the same value sw.js carries.
const PAGE_VERSION = new URL(import.meta.url).searchParams.get('v') || '';
const UPDATE_CHECK_MS = 30 * 60 * 1000;
const UPDATE_RECHECK_ON_RETURN_MS = 5 * 60 * 1000;

const ua = navigator.userAgent || '';
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const standaloneQuery = window.matchMedia('(display-mode: standalone)');

let deferredPrompt = null;
let toast = () => {};
// Chrome on Android offers its own prompt only after some engagement, and other Android
// browsers never do, so there the card falls back to menu instructions unless the app is installed.
let installedApp = false;
let installCheckDone = !isAndroid || typeof navigator.getInstalledRelatedApps !== 'function';

export function isStandalone() {
  return standaloneQuery.matches || navigator.standalone === true;
}

function $(id) {
  return document.getElementById(id);
}

function canShowHint() {
  return isIOS || isAndroid;
}

function cardDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function render() {
  const standalone = isStandalone();
  document.documentElement.classList.toggle('is-standalone', standalone);
  const row = $('profileInstallBtn');
  if (row) {
    row.classList.toggle('hidden', standalone || installedApp || !(deferredPrompt || canShowHint()));
    const val = $('profileInstallVal');
    if (!val) {
      /* no value slot */
    } else if (!deferredPrompt) val.textContent = 'Как добавить';
    else val.textContent = isIOS || isAndroid ? 'На главный экран' : 'Как программу';
  }
  const card = $('installCard');
  if (card) {
    const show = !standalone && !installedApp && !cardDismissed()
      && (deferredPrompt || isIOS || (isAndroid && installCheckDone));
    card.classList.toggle('hidden', !show);
  }
}

function openHint() {
  const list = $('installSteps');
  const share = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  const menu = '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
  const steps = isIOS
    ? [
      `Нажмите «Поделиться» <span class="install-key">${share}</span> в панели браузера.`,
      'Пролистайте вниз и выберите «На экран „Домой“».',
      'Нажмите «Добавить» — иконка Силуэтики появится рядом с другими приложениями.',
    ]
    : [
      `Откройте меню браузера <span class="install-key">${menu}</span>.`,
      'Выберите «Установить приложение» или «Добавить на главный экран».',
      'Подтвердите — Силуэтика откроется с иконки, как обычное приложение.',
    ];
  if (list) list.innerHTML = steps.map((s) => `<li><span>${s}</span></li>`).join('');
  $('installModal')?.classList.remove('hidden');
}

async function install() {
  if (!deferredPrompt) {
    openHint();
    return;
  }
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice?.outcome !== 'accepted') deferredPrompt = promptEvent;
  } catch {
    /* prompt() may be called once per event */
  }
  render();
}

function dismissCard() {
  try {
    localStorage.setItem(DISMISS_KEY, '1');
  } catch { /* private mode */ }
  render();
}

function swAllowed() {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!local) return true;
  // Locally files change without a version bump, so the worker is opt-in: ?pwa=1 / ?pwa=0.
  const flag = new URLSearchParams(location.search).get('pwa');
  try {
    if (flag === '1') localStorage.setItem(SW_DEV_KEY, '1');
    if (flag === '0') localStorage.removeItem(SW_DEV_KEY);
    return localStorage.getItem(SW_DEV_KEY) === '1';
  } catch {
    return flag === '1';
  }
}

// Versions look like 20261124-43; parts compare as numbers so that -10 is newer than -9.
function isNewer(version, than) {
  const a = String(version).split('-').map(Number);
  const b = String(than).split('-').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d > 0;
  }
  return false;
}

// A page opened right after a release is newer than the worker that served it until the new
// worker takes over, so only a worker newer than the page means the page is outdated.
function onWorkerVersion(version) {
  if (!version || !PAGE_VERSION || !isNewer(version, PAGE_VERSION)) return;
  $('updateBanner')?.classList.remove('hidden');
}

// An installed app can stay open for days, and the browser itself rarely rechecks sw.js then.
function watchForUpdates(reg) {
  let lastCheck = Date.now();
  const check = () => {
    lastCheck = Date.now();
    reg.update().catch(() => {});
    navigator.serviceWorker.controller?.postMessage({ type: 'version' });
  };
  navigator.serviceWorker.controller?.postMessage({ type: 'version' });
  setInterval(check, UPDATE_CHECK_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheck > UPDATE_RECHECK_ON_RETURN_MS) check();
  });
}

function applyUpdate() {
  const btn = $('updateBannerBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Обновляем…';
  }
  window.location.reload();
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  if (!swAllowed()) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
    return;
  }
  // Listen before registering: an update can activate while registration is still settling.
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data || {};
    if (data.type === 'sw-activated' || data.type === 'sw-version') onWorkerVersion(data.version);
  });
  navigator.serviceWorker.startMessages?.();
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
    const reg = await navigator.serviceWorker.ready;
    watchForUpdates(reg);
    const urls = performance.getEntriesByType('resource')
      .map((e) => e.name)
      .filter((u) => (u.startsWith(location.origin) && !u.includes('/api/')) || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u));
    reg.active?.postMessage({ type: 'warm', urls });
  } catch (err) {
    console.warn('Service worker registration failed', err);
  }
}

// Registered at import time: the browser may offer installation before the app finishes booting.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  render();
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  installedApp = true;
  render();
  toast('Силуэтика установлена — открывайте её с иконки');
});

export function initPwa(options = {}) {
  if (typeof options.toast === 'function') toast = options.toast;
  standaloneQuery.addEventListener?.('change', render);

  $('profileInstallBtn')?.addEventListener('click', install);
  $('installCardBtn')?.addEventListener('click', install);
  $('installCardClose')?.addEventListener('click', dismissCard);
  $('updateBannerBtn')?.addEventListener('click', applyUpdate);
  $('updateBannerClose')?.addEventListener('click', () => $('updateBanner')?.classList.add('hidden'));

  window.addEventListener('offline', () => toast('Нет сети — работаем офлайн. AI и онлайн-музыка недоступны'));
  window.addEventListener('online', () => toast('Сеть снова есть'));

  render();
  if (!installCheckDone) {
    navigator.getInstalledRelatedApps()
      .then((apps) => { installedApp = apps.some((app) => app.platform === 'webapp'); })
      .catch(() => {})
      .finally(() => { installCheckDone = true; render(); });
  }
  if (document.readyState === 'complete') registerServiceWorker();
  else window.addEventListener('load', registerServiceWorker, { once: true });
}
