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
  sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>',
};

export function icon(name, size = 20) {
  const span = document.createElement('span');
  span.className = 'ic';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return span;
}

/** The screen frame: sky, a top row (back chip, a title tag, an optional right button), content. */
export function screen({ back, tag, right, title, kicker, body, foot, nav, wide }) {
  return h('div', { class: `screen${nav ? ' has-nav' : ''}${foot ? ' has-foot' : ''}${wide ? ' wide' : ''}` },
    ...['a', 'b', 'c'].map((k) => h('div', { class: `cloud ${k}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i'))),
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
export function langNav(langId, active, onAdd) {
  const item = (key, label, href) => h('a', { class: `nav-i${active === key ? ' on' : ''}`, href }, label);
  return h('nav', { class: 'nav glass', 'aria-label': 'Main' },
    item('today', 'Today', `#/l/${langId}`),
    item('words', 'Words', `#/l/${langId}/words`),
    h('button', { class: 'nav-add', 'aria-label': 'Add', onclick: onAdd }, icon('plus')),
    item('diario', 'Diario', `#/l/${langId}/diario`),
    item('library', 'Library', `#/l/${langId}/library`));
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
