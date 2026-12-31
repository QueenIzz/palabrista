// Tiny DOM helpers (no framework): h() builds elements, plus the few pieces every screen shares.

import { withUndo } from '../data/queries.js';
import { ONLY_LANG } from '../model/features.js';
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value') el.value = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  append(el, kids);
  return el;
}

/** Replace an element's children (skips null/false, flattens arrays). */
export function fill(el, ...kids) {
  el.replaceChildren();
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false || k === true) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export const STAGE = [
  { name: 'New', bg: 'transparent', bd: '#C9D3D6' },
  { name: 'Seen', bg: '#D6EEF4', bd: '#BFDDE6' },
  { name: 'Recognize', bg: '#96D4E4', bd: '#96D4E4' },
  { name: 'Recall', bg: '#5FAFBF', bd: '#5FAFBF' },
  { name: 'Use', bg: '#4A5F69', bd: '#4A5F69' },
  { name: 'Known', bg: '#B9C6CB', bd: '#9FB0B6' },
];

const ICONS = {
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  tv: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="M8 3l4 4 4-4"/>',
  yt: '<rect x="3" y="5" width="18" height="14" rx="3.5"/><path d="M10 9.5v5l4.5-2.5z" fill="currentColor"/>',
  pod: '<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>',
  music: '<path d="M9 17.5V6l11-2.5v12"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="15.5" r="2.5"/>',
  book: '<path d="M5 4h12a2 2 0 012 2v14H7a2 2 0 01-2-2z"/><path d="M5 18a2 2 0 012-2h12"/>',
  article: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  inbox: '<path d="M3 13l3-8h12l3 8v5a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  play: '<path d="M8 5l12 7-12 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  cam: '<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10l5-3v10l-5-3"/>',
  flip: '<path d="M4 11a8 8 0 0114-4.5L20 9M20 4v5h-5M20 13a8 8 0 01-14 4.5L4 15M4 20v-5h5"/>',
  replay: '<path d="M4 12a8 8 0 108-8H8M8 1L5 4l3 3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  words: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  study: '<rect x="3" y="7" width="13" height="13" rx="2.5"/><path d="M7 4h11.5A2.5 2.5 0 0121 6.5V17"/>',
  diario: '<path d="M6 3h11a2 2 0 012 2v16H8a2 2 0 01-2-2z"/><path d="M6 17a2 2 0 012-2h11M10 7h5"/>',
  library: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="M16.5 5l3.8 1 -3.6 14-3.8-1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-1 .6-1.5 1.2-1.5 2.5M12 17h.01"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  external: '<path d="M7 17L17 7M9 7h8v8"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  cloud: '<path d="M6.5 19h11a4.5 4.5 0 00.9-8.9A6 6 0 006.7 8.4 4 4 0 006.5 19z"/>',
};

export function icon(name, size = 20) {
  const span = document.createElement('span');
  span.className = 'ic';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return span;
}

/** The cloud mark: a cloud that is also a speech bubble. */
export const MARK = '<svg viewBox="0 0 34 28" width="30" height="25" aria-hidden="true"><g fill="#EE9786"><circle cx="11" cy="15" r="7"/><circle cx="19" cy="11" r="9"/><circle cx="26" cy="16" r="6"/><rect x="8" y="14" width="22" height="8" rx="4"/><path d="M10 20 L7 27 L15 21 Z"/></g></svg>';
export const brand = (href = '#/') => h('a', { class: 'brand', href, 'aria-label': 'Palabrista' }, h('span', { class: 'ic', html: MARK }), h('span', { class: 'brand-w' }, 'palabrista'));

// The app (store, languages) for the shared header; main.js binds it once.
let APP = null;
export const bindApp = (app) => (APP = app);

let activePopClose = null;
/** Close any open popMenu and remove its document listeners. */
export function closePopMenu() {
  activePopClose?.();
  activePopClose = null;
}

/** A small menu under a button; closes on a pick, a click outside or Escape. */
export function popMenu(anchor, items, { rich = false, align = 'left' } = {}) {
  closePopMenu();
  const r = anchor.getBoundingClientRect();
  const menu = h('div', { class: `pop${rich ? ' rich' : ''}`, role: 'menu', style: { top: `${r.bottom + 8}px`, left: '0px', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto' } },
    items.map((it) => it.heading ? h('div', { class: 'pop-h', role: 'presentation' }, it.heading) : h(it.href ? 'a' : 'button', { class: `pop-i${it.on ? ' on' : ''}`, role: 'menuitem', href: it.href, onclick: () => { close(); it.onclick?.(); } }, it.icon && icon(it.icon, 18), it.label)));
  let closed = false;
  const away = (e) => !menu.contains(e.target) && e.target !== anchor && close();
  const key = (e) => e.key === 'Escape' && close();
  function close() {
    if (closed) return;
    closed = true;
    menu.remove();
    document.removeEventListener('pointerdown', away);
    document.removeEventListener('keydown', key);
    if (activePopClose === close) activePopClose = null;
  }
  activePopClose = close;
  setTimeout(() => !closed && document.addEventListener('pointerdown', away));
  document.addEventListener('keydown', key);
  document.body.append(menu);
  const w = menu.offsetWidth;
  const mh = menu.offsetHeight;
  const want = align === 'right' ? r.right - w : r.left;
  menu.style.left = `${Math.max(12, Math.min(want, innerWidth - w - 12))}px`;
  const spaceBelow = innerHeight - r.bottom - 12;
  const spaceAbove = r.top - 12;
  if (mh + 8 > spaceBelow && spaceAbove > spaceBelow) {
    menu.style.top = `${Math.max(12, r.top - mh - 8)}px`;
  } else {
    menu.style.top = `${Math.max(12, Math.min(r.bottom + 8, innerHeight - mh - 12))}px`;
  }
  menu.querySelector('a, button')?.focus();
  return close;
}

const openHelp = () => document.dispatchEvent(new CustomEvent('palabrista:help'));

/** The header on every language screen: mark, the nav (desktop), Add, help, settings. The language
 *  switcher is hidden while the app is Spanish only (why: model/features.js). */
function appHeader(langId, active, onAdd) {
  const langs = APP ? APP.store.list('lang:').sort((a, b) => a.createdAt - b.createdAt) : [];
  const cur = langs.find((l) => l.id === langId);
  const sw = !ONLY_LANG && h('button', { class: 'lang-sw glass', 'aria-haspopup': 'menu', onclick: () => popMenu(sw, [
    ...langs.map((l) => ({ label: l.name, href: `#/l/${l.id}`, on: l.id === langId })),
    { label: 'All languages', href: '#/languages' },
  ]) }, h('span', { class: 'lsw-name' }, cur?.name || 'Languages'), cur && h('span', { class: 'lsw-code', 'aria-hidden': 'true' }, (cur.code || cur.id).toUpperCase()), h('span', { class: 'caret', 'aria-hidden': 'true' }, '▾'));
  return h('header', { class: 'apphead glass' },
    brand(`#/l/${langId}`),
    sw,
    h('nav', { class: 'apphead-nav', 'aria-label': 'Main' }, navItems(langId, active).map((it) => h('a', { class: `hn${it.on ? ' on' : ''}`, href: it.href, 'aria-current': it.on ? 'page' : null }, it.label))),
    h('button', { class: 'add-pill', 'aria-haspopup': 'menu', 'aria-label': 'Add', onclick: (e) => openAdd(e.currentTarget, langId, onAdd) }, h('span', { class: 'plus', 'aria-hidden': 'true' }, '+'), h('span', { class: 'add-w' }, 'Add'), h('span', { class: 'caret', 'aria-hidden': 'true' }, '▾')),
    h('a', { class: `goals-quick${active === 'goals' ? ' on' : ''}`, href: `#/l/${langId}/goals`, 'aria-current': active === 'goals' ? 'page' : null }, icon('target', 16), h('span', null, 'Goals')),
    h('button', { class: 'round-w', 'aria-label': 'How Palabrista works', title: 'How Palabrista works (?)', onclick: openHelp }, icon('help', 20)),
    h('a', { class: 'round-w', href: '#/settings', 'aria-label': 'Settings', title: 'Settings' }, icon('gear', 20)));
}

/** Desktop: a dropdown under Add. Without a mouse-sized window, the sheet. */
function openAdd(anchor, langId, onAdd) {
  const l = APP?.store.get(`lang:${langId}`);
  if (!l || !matchMedia('(min-width: 900px)').matches) return onAdd?.();
  import('./views/add.js').then((m) => m.addMenu(anchor, APP, l));
}

const navItems = (langId, active) => [
  { key: 'today', label: 'Today', href: `#/l/${langId}` },
  { key: 'words', label: 'Words', href: `#/l/${langId}/words` },
  { key: 'study', label: 'Study', href: `#/l/${langId}/study` },
  { key: 'diario', label: 'Diario', href: `#/l/${langId}/diario` },
  { key: 'library', label: 'Library', href: `#/l/${langId}/library` },
  { key: 'goals', label: 'Goals', href: `#/l/${langId}/goals` },
].map((it) => ({ ...it, on: it.key === active }));

/** Screens without their own nav (a word, a source, Settings…) still get the header: the language
 * from the address (or the last one), the tab from what the screen belongs to. */
function headerFor() {
  if (!APP) return null;
  const hash = location.hash || '#/';
  const id = hash.match(/^#\/l\/([^/?]+)/)?.[1] || localStorage.getItem('palabrista.lastLang');
  if (!id || !APP.store.get(`lang:${id}`)) return null;
  const rest = hash.replace(/^#\/l\/[^/?]+/, '');
  const active = /^\/(words|word|word-new|common|cards|mistakes)/.test(rest) ? 'words' : /^\/diario/.test(rest) ? 'diario' : /^\/(library|source|inbox|quick|sign)/.test(rest) ? 'library' : /^\/study/.test(rest) ? 'study' : /^\/(goals|time|capsule|placement)/.test(rest) ? 'goals' : rest === '' ? 'today' : '';
  const onAdd = () => import('./views/add.js').then((m) => m.addSheet(APP, APP.store.get(`lang:${id}`)));
  return appHeader(id, active, onAdd);
}

/** The screen frame: sky, a top row (back chip, a title tag, an optional right button), content. */
/** The language the current page is about: the hash, a ?lang=, or the last one she used. */
export function currentLang() {
  const id = location.hash.match(/^#\/l\/([^/?]+)/)?.[1] || new URLSearchParams(location.hash.split('?')[1] || '').get('lang') || localStorage.getItem('palabrista.lastLang');
  return id && APP?.store.get(`lang:${id}`) ? id : null;
}

/** The phone tab bar for a page that isn't one of the five tabs: no tab lit, + still adds. */
export function deepNav(langId = currentLang()) {
  if (!langId) return null;
  const bar = langNav(langId, null, () => document.dispatchEvent(new CustomEvent('palabrista:add', { detail: langId })));
  bar.classList.add('deep');
  return bar;
}

export function screen({ back, tag, right, title, kicker, body, foot, nav, wide }) {
  const header = nav ? nav._header : headerFor();
  const bar = nav || deepNav();
  // The header already names the language, and a tab page needs no way back: deep pages get a
  // quiet breadcrumb ("← Words › Valeria") instead of a second row of chips.
  const langName = header && APP?.store.get(`lang:${location.hash.match(/^#\/l\/([^/?]+)/)?.[1] || localStorage.getItem('palabrista.lastLang')}`)?.name;
  const crumbBack = !nav && back;
  const crumbTag = !nav && tag && tag !== langName && tag;
  const oldRow = !header && (back || tag);
  return h('div', { class: `screen${bar ? ' has-nav' : ''}${foot ? ' has-foot' : ''}${wide ? ' wide' : ''}` },
    clouds(),
    header,
    h('main', { class: 'col' },
      oldRow ? h('div', { class: 'toprow' },
        h('div', { class: 'toprow-l' },
          back && h('a', { class: 'chip glass', href: back.href }, '← ', back.label),
          tag && h('span', { class: 'tag glass' }, tag)),
        right)
        : (crumbBack || crumbTag || right) && h('div', { class: 'toprow' },
          h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' },
            crumbBack && h('a', { href: back.href }, '← ', back.label),
            crumbBack && crumbTag && h('span', { 'aria-hidden': 'true' }, '›'),
            crumbTag && h('span', { class: 'crumb-here ellipsis' }, crumbTag)),
          right),
      kicker && h('p', { class: 'kicker' }, kicker),
      title && h('h1', { class: 'title' }, title),
      body),
    foot && h('div', { class: 'foot' }, foot),
    bar);
}

/** Soft cumulus clouds pinned to the bottom corners (and one small one up top on wide screens).
 * Fixed sizes, so they look the same at every window width; the gradient lives in index.html. */
const CLOUD = [
  'M18 104 A18 18 0 0 1 30 76 A26 26 0 0 1 72 56 A38 38 0 0 1 134 36 A28 28 0 0 1 182 52 A26 26 0 0 1 222 84 A12 12 0 0 1 222 104 Q120 110 18 104 Z',
  'M26 104 A20 20 0 0 1 34 70 A30 30 0 0 1 86 46 A44 44 0 0 1 166 44 A30 30 0 0 1 212 74 A18 18 0 0 1 214 104 Q120 110 26 104 Z',
];
const CLOUD_BACK = 'M60 100 A26 26 0 0 1 84 58 A36 36 0 0 1 150 40 A32 32 0 0 1 196 70 A16 16 0 0 1 200 100 Z';
const cloudSvg = (shape, flip) => `<svg viewBox="0 0 240 120" aria-hidden="true"><g${flip ? ' transform="translate(240 0) scale(-1 1)"' : ''}><path d="${CLOUD_BACK}" fill="#fff" opacity=".55" transform="translate(-14 -10)"/><path d="${CLOUD[shape]}" fill="url(#pcloud)"/></g></svg>`;
export const clouds = () => [['a', 0, false], ['b', 1, true], ['c', 1, false]].map(([k, shape, flip]) => h('div', { class: `cloud ${k}`, 'aria-hidden': 'true', html: cloudSvg(shape, flip) }));

/** The phone's bottom bar (five equal tabs and a separate round +), plus the header for every size. */
export function langNav(langId, active, onAdd) {
  const bar = h('div', { class: 'navbar' },
    h('nav', { class: 'nav glass', 'aria-label': 'Main' },
      navItems(langId, active).filter((it) => it.key !== 'goals').map((it) => h('a', { class: `nav-i${it.on ? ' on' : ''}`, href: it.href, 'aria-current': it.on ? 'page' : null }, icon(it.key, 20), h('span', null, it.label)))),
    h('button', { class: 'nav-add', 'aria-label': 'Add', onclick: onAdd }, icon('plus', 24)));
  bar._header = appHeader(langId, active, onAdd);
  return bar;
}

export const roseButton = (label, props = {}) => h(props.href ? 'a' : 'button', { class: 'btn-rose', ...props }, label);
export const ghostButton = (label, props = {}) => h(props.href ? 'a' : 'button', { class: 'btn-ghost glass', ...props }, label);
export const smallButton = (label, props = {}) => h(props.href ? 'a' : 'button', { class: 'btn-small', ...props }, label);

/** A bottom sheet over the screen. Returns { el, close }. */
// Open sheets, newest last. Each one pushes a history entry ({ sheet: n }) so the phone's back
// swipe or the browser's Back closes the top sheet instead of leaving the page.
const openSheets = [];
let sheetSeq = 0;
addEventListener('popstate', (e) => {
  const at = e.state?.sheet || 0;
  for (const s of [...openSheets].reverse()) if (s.n > at) s.close({ fromHistory: true });
});
/** Close every open sheet (the router calls this on a route change). */
export function closeSheets() {
  for (const s of [...openSheets].reverse()) s.close({ fromHistory: true });
}
/** Focus a field in a sheet only with a mouse or trackpad: on a phone it would pop the keyboard up. */
export const focusSoon = (el) => matchMedia('(pointer: fine)').matches && setTimeout(() => el?.focus(), 50);

export function sheet(content, { onClose, label = 'Details' } = {}) {
  const scrim = h('div', { class: 'scrim', onclick: () => close() });
  const grip = h('div', { class: 'grip', 'aria-hidden': 'true' });
  const el = h('section', { class: 'sheet', role: 'dialog', 'aria-label': label }, grip, content);
  const wrap = h('div', { class: 'sheet-wrap' }, scrim, el);
  const n = ++sheetSeq;
  const me = { n, close: (o) => close(o) };
  const onKey = (e) => e.key === 'Escape' && openSheets.at(-1) === me && close();
  let closed = false;
  function close({ fromHistory = false } = {}) {
    if (closed) return;
    closed = true;
    openSheets.splice(openSheets.indexOf(me), 1);
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    // Closed by a tap: take back the history entry it pushed, a tick later and only if it's still
    // the current one (a Save that goes somewhere right after closing has already moved on).
    if (!fromHistory) setTimeout(() => history.state?.sheet === n && history.back(), 0);
    onClose?.();
  }
  document.addEventListener('keydown', onKey);
  document.body.append(wrap);
  const reuseEntry = openSheets.length === 0 && history.state?.sheet;
  openSheets.push(me);
  if (reuseEntry) history.replaceState({ sheet: n }, '');
  else history.pushState({ sheet: n }, '');
  requestAnimationFrame(() => wrap.classList.add('open'));
  dragToClose(grip, el, close);
  const first = el.querySelector('input, textarea');
  if (first) focusSoon(first);
  return { el, close };
}

// Drag the grip down: past 30% of the sheet's height, or a quick flick, closes it.
function dragToClose(grip, el, close) {
  let y0 = null, t0 = 0, dy = 0;
  const move = (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    el.style.transform = `translate(-50%, ${dy}px)`;
  };
  const up = () => {
    if (y0 === null) return;
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    y0 = null;
    el.style.transition = '';
    if (dy > el.offsetHeight * 0.3 || (fast && dy > 24)) close();
    else el.style.transform = '';
  };
  grip.addEventListener('pointerdown', (e) => {
    y0 = e.clientY; t0 = performance.now(); dy = 0;
    el.style.transition = 'none';
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', up);
  grip.addEventListener('pointercancel', up);
}

/**
 * Do it now, offer to take it back: `act` runs at once (inside withUndo), and a bar says what
 * happened with a big Undo (Z on a keyboard) for 8 seconds. One at a time: a new one ends the last.
 */
let undoBar = null;
export function undoToast(text, store, act, { ms = 8000 } = {}) {
  const undo = withUndo(store, act);
  undoBar?.end();
  let timer;
  const onKey = (e) => {
    if (e.key.toLowerCase() !== 'z' || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
    e.preventDefault();
    doUndo();
  };
  const end = () => { clearTimeout(timer); el.remove(); document.removeEventListener('keydown', onKey); if (undoBar?.el === el) undoBar = null; };
  const doUndo = () => { end(); undo(); toast('Undone.', 1800); };
  const el = h('div', { class: 'undo-bar', role: 'status' },
    h('span', { class: 'grow' }, text),
    h('button', { class: 'undo-btn', onclick: doUndo }, 'Undo', h('span', { class: 'undo-key' }, ' · Z')),
    h('i', { class: 'undo-time', style: { animationDuration: `${ms}ms` } }));
  document.querySelector('.toast')?.remove();
  document.body.append(el);
  document.addEventListener('keydown', onKey);
  timer = setTimeout(end, ms);
  undoBar = { el, end };
  return el;
}

let toastTimer;
export function toast(content, ms = 3200) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast glass', role: 'status' }, content);
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), ms);
}

/** A row of stage-colored segments, sized by count. */
export function stageBar(counts, height = 10) {
  const total = counts.slice(1).reduce((a, b) => a + b, 0);
  if (!total) return h('div', { class: 'stagebar empty', style: { height: height + 'px' } });
  return h('div', { class: 'stagebar', style: { height: height + 'px' } },
    counts.slice(1).map((n, i) => n > 0 && h('div', { title: `${STAGE[i + 1].name} ${n}`, style: { flex: String(n), background: STAGE[i + 1].bg, boxShadow: `inset 0 0 0 1px ${STAGE[i + 1].bd}` } })));
}

export function field(label, input, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-l' }, label), input, hint && h('span', { class: 'field-h' }, hint));
}

export const input = (props = {}) => h('input', { class: 'inp', ...props });
export const textarea = (props = {}) => h('textarea', { class: 'inp area', ...props });

/** Toggle chips ("Make: ✓ Word → meaning  + Listening"). `state`: { key: bool }. */
export function toggles(options, state, onChange) {
  const row = h('div', { class: 'toggles' });
  const draw = () => {
    row.replaceChildren(...options.map(([key, label, disabled]) => h('button', {
      type: 'button', class: `tog${state[key] ? ' on' : ''}`, disabled: !!disabled, 'aria-pressed': String(!!state[key]),
      onclick: () => {
        state[key] = !state[key];
        draw();
        onChange?.(state);
      },
    }, state[key] ? '✓ ' : '+ ', label)));
  };
  draw();
  return row;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/**
 * Shrink a big word until it fits its box ("desafortunadamente" on a phone). The CSS size is the
 * most it gets; it shrinks only as far as the widest single word needs, down to `min` of that.
 * Past `min`, the word may break (hyphens where the language allows, anywhere as a last resort).
 * Reruns when the box resizes (rotate, window) and once the fonts have loaded. Works on inputs too.
 * Returns el.
 */
const fitCanvas = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
export function fitText(el, { min = 0.5, lang = null } = {}) {
  if (!fitCanvas || typeof ResizeObserver === 'undefined') return el;
  if (lang) el.lang = lang;
  let busy = false;
  const fit = () => {
    if (busy || !el.isConnected) return;
    busy = true;
    el.style.fontSize = '';
    el.style.overflowWrap = '';
    el.style.hyphens = '';
    const cs = getComputedStyle(el);
    const max = parseFloat(cs.fontSize);
    const box = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const text = (el.tagName === 'INPUT' ? el.value : el.textContent) || '';
    if (box > 0 && max > 0 && text.trim()) {
      fitCanvas.font = `${cs.fontStyle} ${cs.fontWeight} ${max}px ${cs.fontFamily}`;
      const ls = parseFloat(cs.letterSpacing) || 0;
      const words = el.tagName === 'INPUT' ? [text] : text.split(/\s+/);
      const widest = Math.max(...words.map((w) => fitCanvas.measureText(w).width + ls * w.length));
      if (widest > box) {
        const size = Math.max(max * min, Math.floor((max * box) / widest * 0.98));
        el.style.fontSize = size + 'px';
        if (size <= max * min) { el.style.overflowWrap = 'anywhere'; el.style.hyphens = 'auto'; }
      }
    }
    requestAnimationFrame(() => (busy = false));
  };
  let lastW = -1;
  new ResizeObserver(() => {
    if (el.clientWidth === lastW) return;
    lastW = el.clientWidth;
    fit();
  }).observe(el);
  if (el.tagName === 'INPUT') el.addEventListener('input', () => { busy = false; fit(); });
  document.fonts?.ready.then(() => { busy = false; fit(); });
  return el;
}

/**
 * Search as you type: after a short pause, onSearch(value) runs (it redraws the screen). The new
 * screen's box with the same key gets the focus and the caret back. Enter searches at once.
 */
let refocus = null;
export function liveSearch(el, key, onSearch, ms = 150) {
  let t;
  el._live = { key, onSearch };
  const run = () => {
    clearTimeout(t);
    refocus = { key, start: el.selectionStart, end: el.selectionEnd };
    el._live.onSearch(el.value.trim()); // the newest drawing's (see keepSearchBox)
    refocus = null;
  };
  el.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, ms); });
  el.addEventListener('keydown', (e) => e.key === 'Enter' && run());
  if (refocus?.key === key) {
    const r = refocus;
    refocus = null;
    requestAnimationFrame(() => { el.focus({ preventScroll: true }); try { el.setSelectionRange(r.start, r.end); } catch {} });
  }
  return el;
}

/**
 * Put a newly drawn screen on the page around the search box she's typing in. Taking a focused box out
 * of the page, even for a moment, closes a phone's keyboard, so that box and the elements it sits in stay
 * and everything around them is swapped. False (nothing changed) when there's no such box in both.
 */
export function keepSearchBox(root, next) {
  const old = document.activeElement;
  if (!old?._live || !root.contains(old)) return false;
  const fresh = [...next.querySelectorAll('input')].find((x) => x._live?.key === old._live.key);
  if (!fresh) return false;
  const path = (el, top) => { const out = []; for (let n = el; n && n !== top; n = n.parentElement) out.push(n); return out; };
  const olds = path(old, root);
  const news = path(fresh, next.parentElement);
  if (olds.length !== news.length || olds.some((o, i) => o.tagName !== news[i].tagName)) return false;
  old._live = fresh._live;
  if (old.value.trim() !== fresh.value.trim()) old.value = fresh.value;
  for (let i = 1; i < olds.length; i++) {
    const [box, from, kept, twin] = [olds[i], news[i], olds[i - 1], news[i - 1]];
    for (const a of [...box.attributes]) if (!from.hasAttribute(a.name)) box.removeAttribute(a.name);
    for (const a of from.attributes) if (box.getAttribute(a.name) !== a.value) box.setAttribute(a.name, a.value);
    for (const n of [...box.childNodes]) if (n !== kept) n.remove();
    const kids = [...from.childNodes];
    const at = kids.indexOf(twin);
    kept.before(...kids.slice(0, at));
    kept.after(...kids.slice(at + 1));
  }
  return true;
}

/** A language's name in English ("Español" → "Spanish"), for labels like "Spanish → English". */
export function langEn(l) {
  if (!l) return '';
  if (l.signed) return l.name;
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(l.code || l.id) || l.name; } catch { return l.name; }
}

export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function ago(ts, now = Date.now()) {
  const d = Math.floor((now - ts) / 86_400_000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** Bold the span [a, b) of a sentence. */
export function marked(sentence, span, cls = 'hl') {
  if (!span) return sentence;
  return [sentence.slice(0, span[0]), h('b', { class: cls }, sentence.slice(span[0], span[1])), sentence.slice(span[1])];
}
