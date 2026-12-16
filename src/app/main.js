// Palabrista's web app: opens the local store, starts sync, and routes hash URLs to screens.
// Each screen is a function (app, params, query) → { el, update?, destroy? }. When records change
// (an edit here or a sync from another device), the current screen's `update` runs, or the screen
// is drawn again; that waits while she's typing so a sync never eats a half-written word.

import { createStore } from '../data/store.js';
import { idbBackend } from '../data/idb.js';
import { fileArrivals, langs } from '../data/queries.js';
import { loadLists } from '../data/wordlists.js';
import { createCloud } from './cloud.js';
import { routes } from './routes.js';
import { h } from './ui.js';

const store = createStore({ backend: idbBackend() });
let current = null;
let pending = false;
let drawing = false;

const app = {
  store,
  cloud: null,
  go: (hash) => (location.hash = hash),
  back: (fallback) => (history.length > 1 ? history.back() : (location.hash = fallback)),
  rerender: () => draw(),
};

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

function draw() {
  const root = document.getElementById('app');
  current?.destroy?.();
  const { view, params, query } = match(location.hash || '#/');
  drawing = true;
  try {
    current = view(app, params, query);
  } catch (e) {
    console.error(e);
    current = { el: h('div', { class: 'col' }, h('div', { class: 'card pad' }, h('h2', null, 'Something broke on this screen'), h('p', { class: 'muted' }, String(e.message || e)), h('a', { href: '#/' }, 'Back to your languages'))) };
  } finally {
    drawing = false;
  }
  root.replaceChildren(current.el);
  // Word lists arrive after the first draw: when they do, recompute and draw again.
  for (const l of langs(store)) {
    loadLists(l).then((arrived) => {
      if (!arrived) return;
      store._cache = null;
      refresh();
    });
  }
}

const typing = () => {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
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
  scrollTo(0, 0);
  draw();
});

async function boot() {
  await store.load();
  app.cloud = createCloud(store, { onSynced: () => fileArrivals(store) });
  draw();
  await app.cloud.init().catch((e) => console.warn('sync', e));
  fileArrivals(store);
  if ('serviceWorker' in navigator && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

boot();
window.palabrista = app; // for poking at it from the console
