// Tiny DOM helpers (no framework): h() builds elements, plus the few pieces every screen shares.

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
  { name: 'Seen', bg: '#E4F3F7', bd: '#BFDDE6' },
  { name: 'Recognize', bg: '#96D4E4', bd: '#96D4E4' },
  { name: 'Recall', bg: '#4DBDE8', bd: '#4DBDE8' },
  { name: 'Use', bg: '#4A5F69', bd: '#4A5F69' },
  { name: 'Known', bg: '#B9C6CB', bd: '#9FB0B6' },
];

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  play: '<path d="M8 5l12 7-12 7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  cam: '<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10l5-3v10l-5-3"/>',
  replay: '<path d="M4 12a8 8 0 108-8H8M8 1L5 4l3 3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  words: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  study: '<rect x="3" y="7" width="13" height="13" rx="2.5"/><path d="M7 4h11.5A2.5 2.5 0 0121 6.5V17"/>',
  diario: '<path d="M6 3h11a2 2 0 012 2v16H8a2 2 0 01-2-2z"/><path d="M6 17a2 2 0 012-2h11M10 7h5"/>',
  library: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="M16.5 5l3.8 1 -3.6 14-3.8-1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-1 .6-1.5 1.2-1.5 2.5M12 17h.01"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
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

/** A small menu under a button; closes on a pick, a click outside or Escape. */
export function popMenu(anchor, items) {
  document.querySelector('.pop')?.remove();
  const r = anchor.getBoundingClientRect();
  const menu = h('div', { class: 'pop', role: 'menu', style: { top: `${r.bottom + 8}px`, left: `${Math.max(12, Math.min(r.left, innerWidth - 260))}px` } },
    items.map((it) => h(it.href ? 'a' : 'button', { class: `pop-i${it.on ? ' on' : ''}`, role: 'menuitem', href: it.href, onclick: () => { close(); it.onclick?.(); } }, it.icon && icon(it.icon, 18), it.label)));
  const away = (e) => !menu.contains(e.target) && e.target !== anchor && close();
  const key = (e) => e.key === 'Escape' && close();
  function close() {
    menu.remove();
    document.removeEventListener('pointerdown', away);
    document.removeEventListener('keydown', key);
  }
  setTimeout(() => document.addEventListener('pointerdown', away));
  document.addEventListener('keydown', key);
  document.body.append(menu);
  menu.querySelector('a, button')?.focus();
  return close;
}

const openHelp = () => document.dispatchEvent(new CustomEvent('palabrista:help'));

/** The header on every language screen: mark, language switcher, the nav (desktop), Add, help, settings. */
function appHeader(langId, active, onAdd) {
  const langs = APP ? APP.store.list('lang:').sort((a, b) => a.createdAt - b.createdAt) : [];
  const cur = langs.find((l) => l.id === langId);
  const sw = h('button', { class: 'lang-sw glass', 'aria-haspopup': 'menu', onclick: () => popMenu(sw, [
    ...langs.map((l) => ({ label: l.name, href: `#/l/${l.id}`, on: l.id === langId })),
    { label: 'All languages', href: '#/languages' },
  ]) }, cur?.name || 'Languages', h('span', { class: 'caret', 'aria-hidden': 'true' }, '▾'));
  return h('header', { class: 'apphead glass' },
    brand(`#/l/${langId}`),
    sw,
    h('nav', { class: 'apphead-nav', 'aria-label': 'Main' }, navItems(langId, active).map((it) => h('a', { class: `hn${it.on ? ' on' : ''}`, href: it.href, 'aria-current': it.on ? 'page' : null }, it.label))),
    h('button', { class: 'add-pill', 'aria-haspopup': 'dialog', onclick: onAdd }, h('span', { class: 'plus', 'aria-hidden': 'true' }, '+'), 'Add'),
    h('button', { class: 'round-w', 'aria-label': 'How Palabrista works', title: 'How Palabrista works (?)', onclick: openHelp }, icon('help', 20)),
    h('a', { class: 'round-w', href: '#/settings', 'aria-label': 'Settings', title: 'Settings' }, icon('gear', 20)));
}

const navItems = (langId, active) => [
  { key: 'today', label: 'Today', href: `#/l/${langId}` },
  { key: 'words', label: 'Words', href: `#/l/${langId}/words` },
  { key: 'study', label: 'Study', href: `#/l/${langId}/study` },
  { key: 'diario', label: 'Diario', href: `#/l/${langId}/diario` },
  { key: 'library', label: 'Library', href: `#/l/${langId}/library` },
].map((it) => ({ ...it, on: it.key === active }));

/** Screens without their own nav (a word, a source, Settings…) still get the header: the language
 * from the address (or the last one), the tab from what the screen belongs to. */
function headerFor() {
  if (!APP) return null;
  const hash = location.hash || '#/';
  const id = hash.match(/^#\/l\/([^/?]+)/)?.[1] || localStorage.getItem('palabrista.lastLang');
  if (!id || !APP.store.get(`lang:${id}`)) return null;
  const rest = hash.replace(/^#\/l\/[^/?]+/, '');
  const active = /^\/(words|word|cards|word-new)/.test(rest) ? 'words' : /^\/diario/.test(rest) ? 'diario' : /^\/(library|source|inbox|quick|sign)/.test(rest) ? 'library' : /^\/(study|mistakes)/.test(rest) ? 'study' : rest === '' ? 'today' : '';
  const onAdd = () => import('./views/add.js').then((m) => m.addSheet(APP, APP.store.get(`lang:${id}`)));
  return appHeader(id, active, onAdd);
}

/** The screen frame: sky, a top row (back chip, a title tag, an optional right button), content. */
export function screen({ back, tag, right, title, kicker, body, foot, nav, wide }) {
  return h('div', { class: `screen${nav ? ' has-nav' : ''}${foot ? ' has-foot' : ''}${wide ? ' wide' : ''}` },
    ...['a', 'b', 'c'].map((k) => h('div', { class: `cloud ${k}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i'))),
    nav ? nav._header : headerFor(),
    h('main', { class: 'col' },
      (back || tag || right) && h('div', { class: 'toprow' },
        h('div', { class: 'toprow-l' },
          back && h('a', { class: 'chip glass', href: back.href }, '← ', back.label),
          tag && h('span', { class: 'tag glass' }, tag)),
        right),
      kicker && h('p', { class: 'kicker' }, kicker),
      title && h('h1', { class: 'title' }, title),
      body),
    foot && h('div', { class: 'foot' }, foot),
    nav);
}

/** The bottom bar inside a language: Today · Words · + · Diario · Library. */
/** The phone's bottom bar (five equal tabs and a separate round +), plus the header for every size. */
export function langNav(langId, active, onAdd) {
  const bar = h('div', { class: 'navbar' },
    h('nav', { class: 'nav glass', 'aria-label': 'Main' },
      navItems(langId, active).map((it) => h('a', { class: `nav-i${it.on ? ' on' : ''}`, href: it.href, 'aria-current': it.on ? 'page' : null }, icon(it.key, 20), h('span', null, it.label)))),
    h('button', { class: 'nav-add', 'aria-label': 'Add', onclick: onAdd }, icon('plus', 24)));
  bar._header = appHeader(langId, active, onAdd);
  return bar;
}

export const roseButton = (label, props = {}) => h(props.href ? 'a' : 'button', { class: 'btn-rose', ...props }, label);
export const ghostButton = (label, props = {}) => h(props.href ? 'a' : 'button', { class: 'btn-ghost glass', ...props }, label);
export const smallButton = (label, props = {}) => h(props.href ? 'a' : 'button', { class: 'btn-small', ...props }, label);

/** A bottom sheet over the screen. Returns { el, close }. */
export function sheet(content, { onClose, label = 'Details' } = {}) {
  const scrim = h('div', { class: 'scrim', onclick: () => close() });
  const el = h('section', { class: 'sheet', role: 'dialog', 'aria-label': label },
    h('div', { class: 'grip', 'aria-hidden': 'true' }),
    content);
  const wrap = h('div', { class: 'sheet-wrap' }, scrim, el);
  const onKey = (e) => e.key === 'Escape' && close();
  function close() {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    onClose?.();
  }
  document.addEventListener('keydown', onKey);
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  const first = el.querySelector('input, textarea');
  if (first && matchMedia('(pointer: fine)').matches) setTimeout(() => first.focus(), 50);
  return { el, close };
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

/** Toggle chips ("Make: ✓ Fill-in  + Listening"). `state`: { key: bool }. */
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
