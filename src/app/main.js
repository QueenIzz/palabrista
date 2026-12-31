// Palabrista's web app: opens the local store, starts sync, and routes hash URLs to screens.
// Each screen is a function (app, params, query) → { el, update?, destroy? }. When records change
// (an edit here or a sync from another device), the current screen's `update` runs, or the screen
// is drawn again; that waits while she's typing so a sync never eats a half-written word.

import { createStore } from '../data/store.js';
import { idbBackend } from '../data/idb.js';
import { ensureOnlyLang, fileArrivals, langs, migrateRetention85, migrateRetiredCloze, syncBundledMeanings } from '../data/queries.js';
import { ONLY_LANG } from '../model/features.js';
import { ensureConjCards } from './views/conjugation.js';
import { loadLists, listsReady } from '../data/wordlists.js';
import { clearSubjCache } from '../model/patterns.js';
import { createCloud } from './cloud.js';
import { createSpotifyAuth, CALLBACK_KEY } from './spotifyAuth.js';
import { routes } from './routes.js';
import { h, bindApp, closeSheets, closePopMenu, keepSearchBox, toast } from './ui.js';
import { signInView, openingView, deviceOnly } from './views/signin.js';
import { openHelp, helpSeen } from './views/help.js';

const store = createStore({ backend: idbBackend() });
let current = null;
let pending = false;
let drawing = false;
let syncedOnce = false;

/**
 * Run safe-auto bundled definition backfill/upgrades and the card migrations (1-per-verb conjugation,
 * retired Fill-in → Recall, then the 85% recall spacing) only once a signed-in device has completed its initial sync AND the language's wordlists have loaded
 * (so a laptop never races edits from a phone or classifies verbs before forms.json arrives).
 */
function maybeSyncBundledMeanings() {
  const signedIn = !!(app.cloud?.configured && app.cloud.user());
  if (signedIn && !syncedOnce) return;
  for (const l of langs(store)) {
    syncBundledMeanings(store, l.id);
    if (!listsReady(l)) continue;
    migrateRetiredCloze(store, l.id); // after the meanings: a word with one gets a Recall card
    ensureConjCards(store, l);
  }
  if (langs(store).every(listsReady)) migrateRetention85(store);
}

const app = {
  store,
  cloud: null,
  spotify: createSpotifyAuth({ getUserId: () => app.cloud?.user()?.id || null }),
  go: (hash) => (location.hash = hash),
  back: (fallback) => (history.length > 1 ? history.back() : (location.hash = fallback)),
  rerender: () => draw(),
  canMigrate: (l) => (!(app.cloud?.configured && app.cloud.user()) || syncedOnce) && listsReady(l),
};
bindApp(app);

// A new device signs in first (so her words land in her account). A session saved on this device
// counts while sync starts up; capture links from the phone work signed out.
const SESSION_KEY = 'palabrista.session';
// "Try it on this device first" skips it until she chooses to sign in (#/signin).
const needsSignIn = (hash) => app.cloud?.configured && !app.cloud.user() && !localStorage.getItem(SESSION_KEY) && !deviceOnly() && !hash.startsWith('#/capture');

function match(hash) {
  const [path, qs = ''] = hash.replace(/^#/, '').split('?');
  const query = Object.fromEntries(new URLSearchParams(qs));
  const parts = path.split('/').filter(Boolean);
  for (const [pattern, view] of routes) {
    const p = pattern.split('/').filter(Boolean);
    if (p.length !== parts.length) continue;
    const params = {};
    if (p.every((seg, i) => (seg.startsWith(':') ? ((params[seg.slice(1)] = decodeURIComponent(parts[i])), true) : seg === parts[i]))) return { view, params, query };
  }
  return { view: routes[0][1], params: {}, query };
}

/**
 * Spanish-only (why: model/features.js): the Spanish record exists, or is made now. False on a
 * signed-in device that hasn't synced yet: her real one, with its goal and levels, is on its way.
 */
function onlyLangReady() {
  if (langs(store).length) return true;
  const account = app.cloud?.configured && (app.cloud.user() || localStorage.getItem(SESSION_KEY));
  if (account && !store.meta.lastSync) return false;
  if (ensureOnlyLang(store)) fileArrivalsReady();
  return true;
}

/** The screen for an address. Spanish-only: any other language's address opens Spanish Today. */
function viewFor(hash) {
  const m = match(hash);
  if (!ONLY_LANG) return m;
  if (!onlyLangReady()) return hash.startsWith('#/settings') ? m : { ...m, view: openingView, params: {} };
  const id = langs(store)[0].id;
  localStorage.setItem('palabrista.lastLang', id); // a device last left on a hidden language comes back
  if (hash.startsWith('#/capture')) return { ...m, query: { ...m.query, lang: id } };
  const asked = m.params.lang || m.query.lang;
  if ((asked && asked !== id) || hash.startsWith('#/languages')) {
    history.replaceState(null, '', `#/l/${id}`);
    return match(`#/l/${id}`);
  }
  return m;
}

function draw() {
  const root = document.getElementById('app');
  cancelAnimationFrame(raf);
  pending = false;
  current?.destroy?.();
  drawing = true;
  try {
    const h0 = location.hash || '#/';
    if (needsSignIn(h0) || (h0.startsWith('#/signin') && !app.cloud?.user())) current = signInView(app, match(h0).query);
    else if (h0.startsWith('#/reset') && app.cloud?.user()) current = signInView(app, { mode: 'reset' });
    else {
      const { view, params, query } = viewFor(h0);
      const langNow = params.lang || query.lang;
      if (langNow) localStorage.setItem('palabrista.lastLang', langNow);
      current = view(app, params, query);
    }
  } catch (e) {
    console.error(e);
    current = { el: h('div', { class: 'col' }, h('div', { class: 'card pad' }, h('h2', null, 'Something broke on this screen'), h('p', { class: 'muted' }, String(e.message || e)), h('a', { href: localStorage.getItem('palabrista.lastLang') ? `#/l/${localStorage.getItem('palabrista.lastLang')}` : '#/' }, 'Back to Today'))) };
  } finally {
    drawing = false;
  }
  if (!keepSearchBox(root, current.el)) root.replaceChildren(current.el);
  // Word lists arrive after the first draw: when they do, recompute and draw again.
  for (const l of langs(store)) {
    loadLists(l).then((arrived) => {
      if (!arrived) return;
      clearSubjCache();
      store._cache = null;
      maybeSyncBundledMeanings();
      refresh();
    });
  }
}

const typing = () => {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
};

function refresh() {
  if (drawing) return;
  if (typing() || document.querySelector('.sheet-wrap')) {
    pending = true;
    return;
  }
  pending = false;
  if (current?.update) current.update();
  else draw();
}

let raf = 0;
store.subscribe(() => {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(refresh);
});
document.addEventListener('focusout', () => setTimeout(() => pending && refresh(), 0));
new MutationObserver(() => pending && !document.querySelector('.sheet-wrap') && refresh()).observe(document.body, { childList: true });

addEventListener('hashchange', () => {
  closePopMenu();
  closeSheets();
  scrollTo(0, 0);
  draw();
});

const fileArrivalsReady = async () => {
  await Promise.all(langs(store).map((l) => loadLists(l).catch(() => false)));
  fileArrivals(store);
};

/**
 * Finish connecting Spotify when spotify.html has left its answer on this device. Called whenever one
 * may have arrived; with nothing waiting, or nobody signed in yet, it does nothing.
 */
let spotifyCheck = null;
function checkSpotifyCallback() {
  spotifyCheck ??= (async () => {
    const inSettings = () => location.hash.startsWith('#/settings');
    try {
      const done = await app.spotify.consumePendingCallback();
      if (done) toast(done.account?.displayName ? `Spotify connected as ${done.account.displayName}.` : 'Spotify connected.');
      // Another tab may have finished it first, so the address is cleaned up either way.
      const landed = !!app.cloud?.user() && /^#\/settings\?(.*&)?spotify=callback(&|$)/.test(location.hash);
      // Connected from another screen (Add to library): back there.
      if (done && inSettings() && /^#\/l\//.test(done.returnTo || '')) {
        history.replaceState(null, '', done.returnTo);
        return draw();
      }
      if (landed) history.replaceState(null, '', '#/settings?s=spotify');
      // Back from Spotify without an answer: Settings now offers the box to paste the code.
      if (done || landed || (inSettings() && app.spotify.hasPendingAuth())) refresh();
    } catch (e) {
      toast(e.message);
      if (inSettings()) refresh();
    } finally {
      spotifyCheck = null;
    }
  })();
  return spotifyCheck;
}
// Back in the Home Screen app after Spotify's sheet closes, or an answer saved by another tab.
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && checkSpotifyCallback());
addEventListener('storage', (e) => {
  if (e.key === CALLBACK_KEY && e.newValue) checkSpotifyCallback();
});

async function boot() {
  await store.load();
  app.cloud = createCloud(store, {
    onSynced: () => fileArrivalsReady(),
    onSyncComplete: () => {
      syncedOnce = true;
      if (!langs(store).length) draw(); // a new account: nothing came down, so Spanish is made now
      maybeSyncBundledMeanings();
    },
  });
  let lastState = app.cloud.status.state;
  app.cloud.onStatus((st) => {
    if ((st.state === 'signed-out') !== (lastState === 'signed-out')) draw();
    const cameIn = lastState === 'signed-out' && st.state !== 'signed-out';
    lastState = st.state;
    if (cameIn) checkSpotifyCallback();
  });
  draw();
  await app.cloud.init().catch((e) => console.warn('sync', e));
  checkSpotifyCallback();
  await fileArrivalsReady();
  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

// Flush pending local writes (like active time-log ticks) before the tab closes or suspends.
addEventListener('pagehide', () => { store.flush().catch(() => {}); });

// The + on a deep page's tab bar (Settings, a word, a video…): the same Add sheet as the tabs.
document.addEventListener('palabrista:add', (e) => {
  const l = store.get(`lang:${e.detail}`);
  if (l) import('./views/add.js').then((m) => m.addSheet(app, l));
});

// The on-screen keyboard: track visualViewport height and keyboard inset globally so Review and
// Diario keep inputs, buttons and hint trays above the keyboard (and hide the phone tab bar).
if (window.visualViewport) {
  const syncViewport = () => {
    const vv = window.visualViewport;
    const open = (vv.scale || 1) <= 1.05 && innerHeight - vv.height > 120;
    const kb = open ? Math.max(0, innerHeight - vv.height) : 0;
    document.body.classList.toggle('kb-open', open);
    document.documentElement.style.setProperty('--kb', `${Math.round(kb)}px`);
    document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    document.documentElement.style.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`);
  };
  syncViewport();
  visualViewport.addEventListener('resize', syncViewport);
  visualViewport.addEventListener('scroll', syncViewport);
}

// The ? guide: the header button, the ? key, and once by itself on her first visit.
document.addEventListener('palabrista:help', () => openHelp());
const firstHelp = () => {
  if (!helpSeen() && !needsSignIn(location.hash || '#/') && langs(store).length && !document.querySelector('.sheet-wrap')) openHelp();
};

// Keyboard: ? help, A add, / search, G then T/W/S/D/L/O (gOals) to go somewhere. Never while typing or in a sheet.
let gPressed = 0;
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || typing() || document.querySelector('.sheet-wrap')) return;
  const lang = localStorage.getItem('palabrista.lastLang');
  if (e.key === '?') return openHelp();
  if (e.key === 'a' || e.key === 'A') return document.querySelector('.add-pill, .nav-add')?.click();
  if (e.key === '/') {
    // Search words (or cards, on the All cards page); from anywhere else, go to Words and search there.
    const box = document.querySelector('input.search, input[type=search]');
    e.preventDefault();
    if (box) return box.focus();
    if (lang) { location.hash = `#/l/${lang}/words`; setTimeout(() => document.querySelector('input.search, input[type=search]')?.focus(), 150); }
    return;
  }
  if (e.key === 'g' || e.key === 'G') return (gPressed = Date.now());
  if (Date.now() - gPressed < 1500 && lang) {
    const to = { t: '', w: '/words', s: '/study', d: '/diario', l: '/library', o: '/goals' }[e.key.toLowerCase()];
    gPressed = 0;
    if (to != null) location.hash = `#/l/${lang}${to}`;
  }
});

boot().then(() => setTimeout(firstHelp, 600));
window.palabrista = app; // for poking at it from the console
