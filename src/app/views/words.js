// C: the Words tab (a map of the frequency list colored by stage, or her own words), the word page,
// and adding a word by hand.

import { h, undoToast, fitText, liveSearch, fill, screen, langNav, roseButton, smallButton, sheet, field, input, textarea, icon, toast, plural, toggles, marked, STAGE, copyText } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { fold } from '../../model/text.js';
import { usedInEntry } from '../../model/stages.js';
import { formatTime } from '../../model/transcript.js';
import { captureFromText, WORD_KINDS, wordExamples } from '../../model/capture.js';
import { speakButton } from '../speech.js';
import { meaningsPrompt, parseMeanings } from '../../model/claude.js';
import { addSheet } from './add.js';
import { editCard, KIND_NAME, cardWhen } from './cards.js';
import { wordMistakes } from './mistakes.js';
import { verbSection } from './conjugation.js';
import { patternSheet } from './patterns.js';
import { lookupUrl, lastMake, rememberMake } from './library.js';

/** Estimated share of running text she knows, from the list's ranks (Zipf: a word's share ∝ 1/rank). */
export function coverage(list, stageOf, minStage = 2) {
  let known = 0;
  let all = 0;
  list.forEach((w, i) => {
    const share = 1 / (i + 1);
    all += share;
    if ((stageOf(w) ?? 0) >= minStage) known += share;
  });
  return all ? known / all : 0;
}

const wideScreen = () => matchMedia('(min-width: 900px)').matches;

/**
 * Words: the list of her words (search, stages, sort, source) and, on a wide screen, the chosen
 * word beside it. On a phone a word opens its own page. How much of everyday speech she knows
 * (the map and the bands) lives on Goals.
 */
export function wordsView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const ws = q.words(store, id);
  const lem = q.lemmatizer(store, id);
  const freq = q.frequencyList(store, id)?.words || [];
  const unitName = l.signed ? 'signs' : 'words';
  const counts = q.stageCounts(store, id);
  const filter = query.stage != null && query.stage !== '' ? Number(query.stage) : null;
  const search = query.q || '';
  const wide = wideScreen();

  const sort = query.sort || (freq.length ? 'freq' : 'added');
  const src = query.src || '';
  const params = (patch) => new URLSearchParams(Object.entries({ stage: filter ?? '', q: search, sort: query.sort || '', src, w: query.w || '', ...patch }).filter(([, v]) => v !== '' && v != null));
  const goList = (patch) => app.go(`#/l/${id}/words?${params({ w: '', ...patch })}`);
  const rank = new Map(freq.map((w, i) => [lem(w), i]));
  const fromSrc = src ? new Set(q.captures(store, id).filter((c) => c.sourceId === src).map((c) => c.lemma)) : null;
  const nextDue = (w) => Math.min(...w.cards.filter((c) => !c.suspended && c.fsrs.state !== 'new').map((c) => c.fsrs.due), Infinity);
  const sorters = {
    added: (a, b) => b.createdAt - a.createdAt,
    freq: (a, b) => (rank.get(a.lemma) ?? 1e9) - (rank.get(b.lemma) ?? 1e9) || b.createdAt - a.createdAt,
    stage: (a, b) => b.stage - a.stage || b.createdAt - a.createdAt,
    due: (a, b) => nextDue(a) - nextDue(b),
    az: (a, b) => a.lemma.localeCompare(b.lemma, l.code || 'es'),
  };
  const matching = ws
    .filter((w) => (filter == null || w.stage === filter) && (!fromSrc || fromSrc.has(w.lemma)) && (!search || w.lemma.includes(fold(search)) || (w.meaning || '').toLowerCase().includes(search.toLowerCase())))
    .sort(sorters[sort] || sorters.added);
  const list = matching.slice(0, Number(query.n) || 200);
  const chosen = wide ? (list.find((w) => w.lemma === query.w) || ws.find((w) => w.lemma === query.w) || list[0]) : null;
  const wordHref = (w) => (wide ? `#/l/${id}/words?${params({ w: w.lemma })}` : `#/l/${id}/word/${encodeURIComponent(w.lemma)}`);

  const searchBox = liveSearch(input({ class: 'inp search', placeholder: `Search ${unitName} or meanings`, value: search, type: 'search' }), 'words', (v) => { history.replaceState(null, '', `#/l/${id}/words?${params({ w: '', q: v })}`); app.rerender(); });
  const sel = (opts, value, key, label) => h('label', { class: 'mini-sel' }, h('span', null, label, ' '),
    h('select', { 'aria-label': label, onchange: (e) => goList({ [key]: e.target.value }) }, opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t))));
  const sources = q.sources(store, id);
  const chips = [['', `All ${ws.length.toLocaleString()}`], ...STAGE.slice(1).map((st, i) => [String(i + 1), `${st.name} ${counts[i + 1].toLocaleString()}`]).filter(([k], i) => i < 4 || counts[5])];

  const rows = list.map((w) => h('a', { class: `wrow${chosen && w.lemma === chosen.lemma ? ' on' : ''}`, href: wordHref(w), 'data-lemma': w.lemma },
    h('span', { class: 'dot', style: { background: STAGE[w.stage].bg, boxShadow: `inset 0 0 0 1px ${STAGE[w.stage].bd}` } }),
    h('span', { class: 'wrow-txt' },
      h('b', { class: 'wrow-w ellipsis' }, l.signed ? w.lemma.toUpperCase() : w.lemma),
      h('span', { class: 'wrow-m small muted ellipsis' }, w.meaning || '—')),
    h('span', { class: 'tiny muted wrow-r' }, rank.has(w.lemma) ? `#${(rank.get(w.lemma) + 1).toLocaleString()}` : /\s/.test(w.lemma) ? 'phrase' : '—')));

  const listPane = h('section', { class: 'card pad stack words-list' },
    wide ? h('div', { class: 'row', style: { gap: '8px' } }, h('div', { class: 'grow' }, searchBox), smallButton(l.signed ? '+ Add a sign' : '+ Add a word', { href: `#/l/${id}/word-new` })) : searchBox,
    h('div', { class: 'chips' }, chips.map(([k, label]) => h('button', { class: `chip-s${(filter == null ? '' : String(filter)) === k ? ' on' : ''}`, onclick: () => goList({ stage: k }) }, label))),
    h('div', { class: 'row between wrap', style: { gap: '6px' } },
      sel([...(freq.length ? [['freq', 'most common first']] : []), ['added', 'newest first'], ['stage', 'furthest along'], ['due', 'due soonest'], ['az', 'A–Z']], sort, 'sort', 'Sort:'),
      sources.length > 0 && sel([['', 'any source'], ...sources.map((x) => [x.id, x.title])], src, 'src', 'From:')),
    list.length ? h('div', { class: 'wrows' }, rows) : h('p', { class: 'muted small', style: { margin: 0 } }, ws.length ? 'Nothing matches.' : `No ${unitName} yet. Save some from your Library, or Add → A word or phrase.`),
    matching.length > list.length && smallButton(`Show more (${matching.length - list.length})`, { onclick: () => goList({ n: String(list.length + 200) }) }),
    wide && list.length > 1 && h('span', { class: 'tiny muted' }, '↑ ↓ to move · Enter to open'));

  // ↑ ↓ move through the list on a wide screen.
  const onKey = (e) => {
    if (!wide || !chosen || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.querySelector('.sheet-wrap')) return;
    const i = list.findIndex((w) => w.lemma === chosen.lemma);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const nx = list[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (!nx) return;
      e.preventDefault();
      history.replaceState(null, '', `#/l/${id}/words?${params({ w: nx.lemma })}`);
      app.rerender();
    } else if (e.key === 'Enter') app.go(`#/l/${id}/word/${encodeURIComponent(chosen.lemma)}?full=1`);
  };
  addEventListener('keydown', onKey);
  if (wide && chosen) requestAnimationFrame(() => document.querySelector('.wrow.on')?.scrollIntoView({ block: 'nearest' }));

  return {
    el: screen({
      wide: true,
      body: wide ? h('div', { class: 'words-split' }, listPane, chosen ? wordPane(app, l, chosen) : h('section', { class: 'card pad muted' }, `Pick a ${unitName.slice(0, -1)} on the left.`))
        : [h('div', { class: 'row between lib-head' },
          h('div', null, h('p', { class: 'kicker' }, h('b', null, ws.length.toLocaleString()), ` ${unitName} · `, h('b', null, (counts[4] + counts[5]).toLocaleString()), ' you use or know'), h('h1', { class: 'title' }, l.signed ? 'Signs' : 'Words')),
          h('a', { class: 'round add-round', href: `#/l/${id}/word-new`, 'aria-label': l.signed ? 'Add a sign' : 'Add a word' }, icon('plus', 20))), listPane],
      nav: langNav(id, 'words', () => addSheet(app, l)),
    }),
    destroy: () => removeEventListener('keydown', onKey),
  };
}

/** How much of everyday speech she knows: the map of the list, holes up top, and the bands. On Goals. */
export function everydayCards(app, l) {
  const { store } = app;
  const id = l.id;
  const freqList = q.frequencyList(store, id);
  const freq = freqList?.words || [];
  if (!freq.length) return null;
  const ws = q.words(store, id);
  const stages = q.stageMap(store, id);
  const lem = q.lemmatizer(store, id);
  const unitName = l.signed ? 'signs' : 'words';
  const stageAt = freq.map((w) => stages.get(lem(w)) ?? null);
  const month = Date.now() - 30 * 864e5;
  const filled = ws.filter((w) => w.stage >= 2 && !w.knownAt && (w.createdAt || 0) >= month).length;
  const carded = new Set(ws.filter((w) => w.cards?.length).map((w) => w.lemma));
  const holes = freq.slice(0, Math.min(2000, freq.length)).filter((w, i) => (stageAt[i] ?? 0) < 2 && !carded.has(lem(w)));
  return [
    fieldCard(app, l, freq, stageAt, lem, unitName, freqList, carded),
    h('div', { class: 'grid2' },
      h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'Filled in this month'), h('span', null, h('b', null, `+${filled}`), ` ${unitName}`)),
      holes.length
        ? h('button', { class: 'card s pad-s stack s', style: { border: 'none', textAlign: 'left' }, onclick: () => learnSheet(app, l, holes, lem) },
          h('span', { class: 'small muted' }, `Holes in the top ${Math.min(2000, freq.length).toLocaleString()}`), h('span', null, h('b', null, holes.length), ` common ${unitName} you skip`), h('b', { class: 'small' }, 'Learn or mark known →'))
        : h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'Holes up top'), h('span', null, 'None. The common ones are all yours.'))),
    bandsCard(app, l, freq, stageAt, unitName, lem, carded),
  ];
}

const EMPTY = '#EEF3F5';
const ROSE = '#EE9786';

/** B: every word of the frequency list as one cell, most common at the top left, colored by stage. Tap for the words. */
function fieldCard(app, l, freq, stageAt, lem, unitName, freqList, carded) {
  const id = l.id;
  const cols = freq.length > 4000 ? 100 : 50;
  const rows = Math.ceil(freq.length / cols);
  const CELL = 10;
  const GAP = 2;
  const per = 4; // a tap shows the 4 words around that cell
  const canvas = h('canvas', { width: cols * CELL, height: rows * CELL, class: 'field', 'aria-label': `Your ${unitName}, most common first. Tap to see them.` });
  let picked = -1;
  const draw = () => {
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < freq.length; i++) {
      const s = stageAt[i];
      g.fillStyle = s == null || s === 0 ? EMPTY : STAGE[s].bg;
      g.fillRect((i % cols) * CELL, Math.floor(i / cols) * CELL, CELL - GAP, CELL - GAP);
    }
    if (picked >= 0) {
      g.strokeStyle = ROSE;
      g.lineWidth = 3;
      for (let i = picked; i < Math.min(picked + per, freq.length); i++) g.strokeRect((i % cols) * CELL - 1, Math.floor(i / cols) * CELL - 1, CELL, CELL);
    }
  };
  const detail = h('div', { class: 'small', style: { minHeight: '20px' } }, `Tap anywhere to see its ${unitName}.`);
  // The gaps in the tapped row (one row = `cols` words): the same sheet as the holes card.
  const rowGaps = (i) => {
    const from = i - (i % cols);
    return freq.slice(from, from + cols).filter((w, k) => (stageAt[from + k] ?? 0) < 2 && !carded.has(lem(w)));
  };
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const col = Math.min(cols - 1, Math.floor(((e.clientX - r.left) / r.width) * cols));
    const row = Math.min(rows - 1, Math.floor(((e.clientY - r.top) / r.height) * rows));
    const i = row * cols + col;
    if (i >= freq.length) return;
    picked = i - (i % per);
    draw();
    const group = freq.slice(picked, picked + per);
    fill(detail, h('b', null, `#${(picked + 1).toLocaleString()}–${(picked + group.length).toLocaleString()} `),
      ...group.flatMap((w, k) => {
        const st = stageAt[picked + k];
        return [k ? ' · ' : '', h('a', { href: `#/l/${id}/word/${encodeURIComponent(lem(w))}`, style: { fontWeight: (st ?? 0) >= 2 ? 800 : 400 } }, l.signed ? w.toUpperCase() : w)];
      }),
      (() => {
        const gaps = rowGaps(i);
        const from = i - (i % cols);
        return gaps.length ? [' ', h('button', { class: 'btn-link', onclick: () => learnSheet(app, l, gaps, lem, `${unitName[0].toUpperCase()}${unitName.slice(1)} ${(from + 1).toLocaleString()}–${(from + cols).toLocaleString()}`) }, `Learn the ${gaps.length} you skip in this row →`)] : '';
      })());
  });
  requestAnimationFrame(draw);
  draw();
  const marks = [0, 0.25, 0.5, 0.75, 1].map((f) => { const n = Math.round(f * freq.length); return n < 1000 ? String(Math.max(1, n)) : `${+(n / 1000).toFixed(1)}k`; });
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'row between' }, h('h2', null, `All ${freq.length.toLocaleString()}`), h('span', { class: 'small muted' }, `1 square = 1 ${unitName.slice(0, -1)}`)),
    h('div', { class: 'row', style: { gap: '8px', alignItems: 'stretch' } },
      h('div', { class: 'field-axis tiny muted' }, marks.map((m) => h('span', null, m))),
      h('div', { class: 'grow' }, canvas)),
    detail,
    legend(),
    h('span', { class: 'tiny muted' }, freqList.name, ' · ', freqList.credit));
}

/** Each word's next step up the ladder, with the one tap that takes it. */
function nextStep(app, l, w) {
  const { store } = app;
  const id = l.id;
  const has = (k) => w.cards.some((c) => c.kind === k && !c.suspended);
  const rec = l.signed ? 'sign-recognize' : 'recognize';
  const prod = l.signed ? 'sign-produce' : 'produce';
  const line = (text, btn) => h('div', { class: 'next-step' }, h('span', null, h('b', null, 'Next: '), text), btn);
  const due = w.cards.filter((c) => !c.suspended && c.fsrs.state !== 'new' && c.fsrs.due <= Date.now()).length;
  if (w.stage <= 1) {
    if (!has(rec)) return line('make a card that asks what it means.', smallButton('Make the card', { class: 'btn-small solid', onclick: () => q.addWordCards(store, id, w.lemma, [rec]) }));
    return line(`get its recognition card right a few days running (it holds after ${3} days).`, due ? smallButton('Review now', { class: 'btn-small solid', href: `#/review?lang=${id}` }) : h('span', { class: 'tiny muted' }, 'It comes back on its own.'));
  }
  if (w.stage === 2) {
    if (!has(prod)) return line(`recall it: a card that gives the meaning and asks for the ${l.signed ? 'sign' : 'word'}.`, smallButton('Make the card', { class: 'btn-small solid', onclick: () => q.addWordCards(store, id, w.lemma, [prod]) }));
    return line('get the recall card right a few days running.', due ? smallButton('Review now', { class: 'btn-small solid', href: `#/review?lang=${id}` }) : h('span', { class: 'tiny muted' }, 'It comes back on its own.'));
  }
  if (w.stage === 3) {
    return l.signed
      ? line('sign it to someone, then tap “I\'ve used it”.', null)
      : line('write it in your diario, any form of it.', smallButton('Write with it', { class: 'btn-small solid', href: `#/l/${id}/diario/new?use=${encodeURIComponent(w.lemma)}` }));
  }
  return line('nothing: it\'s yours. Keep meeting it in the wild.', null);
}

/** A: how much of each slice of the list she knows, with her edge (the first slice under 70%) marked. */
function bandsCard(app, l, freq, stageAt, unitName, lem, carded) {
  const size = freq.length >= 5000 ? 1000 : 250;
  const bands = [];
  for (let start = 0; start < freq.length; start += size) {
    const st = stageAt.slice(start, start + size);
    const strong = st.filter((s) => s >= 3).length / st.length;
    const weak = st.filter((s) => s === 2).length / st.length;
    bands.push({ start, end: start + st.length, strong, weak, known: strong + weak });
  }
  const edge = bands.findIndex((b) => b.known < 0.7);
  const label = (n) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'stack', style: { gap: '2px' } },
      h('h2', null, size === 1000 ? 'Known, by thousand' : `Known, by ${size}`),
      edge >= 0 && h('span', { class: 'small muted' }, `Your edge: ${unitName} ${label(bands[edge].start + 1)}–${label(bands[edge].end)}, ${Math.round(bands[edge].known * 100)}% known`)),
    h('div', { class: 'bands' }, bands.map((b, i) => h('button', {
      class: 'band', title: `${unitName} ${b.start + 1}–${b.end}: ${Math.round(b.known * 100)}% known. Open the ones you skip.`,
      'aria-label': `${unitName} ${b.start + 1} to ${b.end}: ${Math.round(b.known * 100)}% known. Open the ones you skip.`,
      style: { boxShadow: i === edge ? `inset 0 0 0 2px ${ROSE}` : 'none' },
      onclick: () => {
        const gaps = freq.slice(b.start, b.end).filter((w, k) => (stageAt[b.start + k] ?? 0) < 2 && !carded.has(lem(w)));
        if (!gaps.length) return toast(`Every ${unitName.slice(0, -1)} from ${label(b.start + 1)} to ${label(b.end)} is yours or on its way.`);
        learnSheet(app, l, gaps, lem, `${unitName[0].toUpperCase()}${unitName.slice(1)} ${label(b.start + 1)}–${label(b.end)}`);
      },
    }, h('div', { style: { height: `${b.weak * 100}%`, background: STAGE[2].bg } }), h('div', { style: { height: `${b.strong * 100}%`, background: STAGE[4].bg } })))),
    h('div', { class: 'bands-x tiny muted' }, bands.map((b) => h('span', null, label(b.end)))),
    h('div', { class: 'row wrap small muted', style: { gap: '6px 14px' } },
      h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'sq', style: { background: STAGE[4].bg } }), 'Recall / use'),
      h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'sq', style: { background: STAGE[2].bg } }), 'Recognize'),
      h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'sq', style: { background: EMPTY, boxShadow: 'inset 0 0 0 1px #C9D3D6' } }), 'Not yet')));
}

const legend = () => h('div', { class: 'row wrap small muted', style: { gap: '6px 14px' } },
  STAGE.map((s, i) => h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'dot', style: { background: s.bg, boxShadow: `inset 0 0 0 1px ${s.bd}` } }), i === 0 ? 'Not met' : s.name)));

/**
 * The holes up top, 10 at a time. "Know it" marks a word known and pulls in the next hole;
 * the rest get meanings (hers, looked up, or from Claude), then cards.
 */
function learnSheet(app, l, holes, lem, title = 'Holes up top') {
  const { store } = app;
  const SHOW = 10;
  let next = 0;
  let knownCount = 0;
  const rows = [];
  const listEl = h('div', { class: 'stack s' });
  const countEl = h('span', { class: 'small muted' });
  const active = () => rows.filter((r) => !r.known);
  const label = (w) => (l.signed ? w.toUpperCase() : w);

  const showCount = () => fill(countEl, knownCount ? `${plural(knownCount, l.signed ? 'sign' : 'word')} marked known.` : `Tap “Know it” for any you already know; the next one takes its place.`);
  const addRow = () => {
    if (next >= holes.length) return;
    const w = holes[next++];
    const r = { w, lemma: lem(w), known: false, existed: false, meaning: input({ placeholder: 'meaning' }), el: h('div', { class: 'row' }) };
    const draw = () => fill(r.el, r.known
      ? [h('span', { class: 'grow muted', style: { textDecoration: 'line-through' } }, label(w)), h('span', { class: 'tiny muted' }, 'known'),
        smallButton('Undo', { class: 'btn-small plain', onclick: () => undo(r) })]
      : [h('b', { style: { width: '110px', flex: 'none' } }, label(w)), r.meaning,
        h('a', { href: lookupUrl(l, w), target: '_blank', rel: 'noopener', class: 'small', style: { flex: 'none' } }, '↗'),
        smallButton('Know it', { class: 'btn-small plain', onclick: () => know(r) })]);
    r.draw = draw;
    draw();
    rows.push(r);
    listEl.append(r.el);
  };
  const know = (r) => {
    const key = `word:${l.id}:${fold(r.lemma)}`;
    r.existed = !!store.get(key);
    r.prev = store.get(key);
    q.markKnown(store, l.id, r.lemma);
    r.known = true;
    knownCount++;
    r.draw();
    showCount();
    addRow();
  };
  const undo = (r) => {
    const key = `word:${l.id}:${fold(r.lemma)}`;
    if (r.existed) store.put(key, r.prev);
    else store.remove(key);
    r.known = false;
    knownCount--;
    r.draw();
    showCount();
  };
  for (let i = 0; i < SHOW; i++) addRow();
  showCount();

  const reply = textarea({ placeholder: "Or paste your AI assistant's reply", style: { minHeight: '70px' } });
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    countEl,
    listEl,
    h('div', { class: 'row wrap' }, smallButton('Copy a prompt for your AI assistant', { onclick: async () => toast((await copyText(meaningsPrompt(active().map((r) => ({ text: r.w, lemma: r.w })), l.name))) ? 'Copied.' : 'Copy failed.') })),
    reply,
    roseButton('Make cards', {
      onclick: () => {
        const left = active();
        const pace = q.paceText(store, l.id);
        parseMeanings(reply.value, left.length).forEach((g) => (left[g.index].meaning.value ||= g.meaning));
        for (const r of left) {
          q.ensureWord(store, l.id, r.lemma, { meaning: r.meaning.value.trim() });
          q.addWordCards(store, l.id, r.lemma, r.meaning.value.trim() ? ['recognize', 'produce'] : ['recognize']);
        }
        s.close();
        toast([left.length ? `${plural(left.length, 'word')} added. ${pace}` : 'No cards made.', knownCount ? ` ${knownCount} marked known.` : '']);
      },
    })), { label: 'Holes up top' });
}

/* ── Word page ────────────────────────────────────────────────────────────────────────────── */

export function wordView(app, { lang: id, lemma: raw }, query = {}) {
  const { store } = app;
  const l = q.lang(store, id);
  const lemma = fold(raw);
  const w = q.words(store, id).find((x) => x.lemma === lemma);
  if (!w) {
    return {
      el: screen({
        back: { href: `#/l/${id}/words`, label: 'Words' }, title: lemma,
        body: h('section', { class: 'card pad stack' }, h('p', { style: { margin: 0 } }, 'Not in your words yet.'),
          h('div', { class: 'row wrap' }, smallButton('Add it', { class: 'btn-small solid', href: `#/l/${id}/word-new?w=${encodeURIComponent(lemma)}` }), smallButton('I know it', { onclick: () => q.markKnown(store, id, lemma) }))),
      }),
    };
  }
  // On a wide screen a word shows beside the list.
  if (wideScreen() && !query.full) {
    history.replaceState(null, '', `#/l/${id}/words?w=${encodeURIComponent(lemma)}`);
    return wordsView(app, { lang: id }, { w: lemma });
  }
  return {
    el: screen({
      back: { href: `#/l/${id}/words`, label: 'Words' },
      wide: true,
      body: wordPane(app, l, w),
    }),
  };
}

/** Edit a word's meaning, kind and notes. */
function editWordSheet(app, l, w) {
  const meaning = input({ value: w.meaning || '', placeholder: 'meaning' });
  const pos = input({ value: w.pos || '', placeholder: 'noun, f. · verb, -ar…' });
  const notes = textarea({ value: w.notes || '', placeholder: 'Notes: register, where it is used, a mnemonic…', style: { minHeight: '90px' } });
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, l.signed ? w.lemma.toUpperCase() : w.lemma), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    field('Meaning', meaning), field('Kind of word', pos), field('Notes', notes),
    roseButton('Save', { onclick: () => { app.store.update(`word:${l.id}:${w.lemma}`, (x) => ({ ...x, meaning: meaning.value.trim(), pos: pos.value.trim(), notes: notes.value, ...(meaning.value.trim() !== x.meaning ? { meaningFrom: null } : {}) })); s.close(); } })), { label: 'Edit word' });
}

/** One word, whole: its stages and next step, forms, where she met it, its cards. */
function wordPane(app, l, w) {
  const { store } = app;
  const id = l.id;
  const lemma = w.lemma;
  const key = `word:${id}:${lemma}`;
  const caps = q.captures(store, id).filter((c) => c.lemma === lemma).sort((a, b) => a.createdAt - b.createdAt);
  const lem = q.lemmatizer(store, id);
  const used = q.entries(store, id).filter((e) => usedInEntry(e, lem).has(lemma));
  const save = (patch) => store.update(key, (x) => ({ ...x, ...patch }));
  const freq = q.frequencyList(store, id)?.words || [];
  const rankI = freq.findIndex((x) => lem(x) === lemma);
  const known = w.stage === 5;

  const tiles = h('div', { class: 'stage-tiles' }, STAGE.slice(1, 5).map((st, i) => {
    const k = i + 1;
    const why = k === 1 ? `${plural(caps.length, 'sentence')} saved` : k === 2 ? (k === w.stage ? 'You are here' : k < w.stage ? 'Recognition holding' : 'Next step') : k === 3 ? (k === w.stage ? 'You are here' : k < w.stage ? 'Recall holding' : k === w.stage + 1 ? 'Next step' : 'Later') : used.length ? `In ${plural(used.length, 'diario entry', 'diario entries')}` : w.usedAt ? 'Marked as used' : l.signed ? 'Sign it to someone, then tap I’ve used it' : 'Write it in your diario';
    return h('div', { class: `stile${k < w.stage ? ' past' : ''}${k === w.stage ? ' now' : ''}`, style: k <= w.stage ? { background: st.bg, color: k === 4 ? '#fff' : 'var(--ink)' } : null },
      h('b', null, st.name), h('span', { class: 'tiny' }, k === w.stage && k !== 2 && k !== 3 ? 'You are here' : why));
  }));

  // Each card a chip: its kind and when it's due. A tap opens the editor (pause, reset, delete there).
  const cardsList = h('div', { class: 'kind-chips' }, w.cards.map((c) => h('button', { class: `kind-chip${c.suspended ? ' paused' : ''}`, title: 'Edit this card', onclick: () => editCard(app, c) },
    h('b', { class: 'small' }, KIND_NAME[c.kind] || c.kind),
    h('span', { class: 'tiny muted' }, c.suspended ? 'paused' : cardWhen(c), c.fsrs.reps ? ` · ${plural(c.fsrs.reps, 'review')}` : ''))));
  const missing = (l.signed ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce']).filter((k) => !w.cards.some((c) => c.kind === k));
  const practice = w.cards.some((c) => !c.suspended) && `#/review?${new URLSearchParams({ lang: id, practice: '1', word: lemma, limit: '20' })}`;

  const met = caps.length > 0 && h('div', { class: 'stack s' }, h('h2', null, `Where you met it · ${caps.length}`),
    caps.map((c) => {
      const src = c.sourceId ? store.get(`source:${c.sourceId}`) : null;
      return h('div', { class: 'ctx' },
        c.sentence ? h('i', null, '“', marked(c.sentence, c.span), '”') : h('span', null, c.text),
        h('span', { class: 'tiny muted' }, [src ? h('a', { href: `#/l/${id}/source/${src.id}` }, src.title) : c.via === 'phone' ? 'From your phone' : 'Quick capture', c.t != null ? ` · ${formatTime(c.t)}` : '', c.page ? ` · ${c.page}` : '', c.meaning ? ` · “${c.meaning}”` : '', !l.signed && c.sentence ? [' · ', h('button', { class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => patternSheet(app, l, null, { sentence: c.sentence }) }, 'practise as a pattern')] : '', ' · ', h('button', { class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => undoToast('Sentence deleted, with the cards made from it.', store, () => { store.list('card:').filter((k) => k.captureId === c.id).forEach((k) => store.remove(`card:${k.id}`)); store.remove(`capture:${c.id}`); }) }, 'delete')]));
    }));

  // Verb table, examples, mistakes: when a word has none, its other half takes the full width.
  const left = [
    verbSection(app, l, w, caps.map((c) => c.text).filter(Boolean), { compact: true }),
    claudeCard(l, w, save),
    !l.signed && store.list('mistake:').some((m) => m.lang === id && m.lemma === lemma) && wordMistakes(app, l, lemma),
  ].filter(Boolean);

  return h('section', { class: 'card pad stack word-pane' },
    h('div', { class: 'wp-head' },
      h('div', { class: 'stack', style: { gap: '2px', minWidth: 0 } },
        h('div', { class: 'row', style: { gap: '10px' } }, fitText(h('h1', { class: 'wp-title fit' }, l.signed ? lemma.toUpperCase() : lemma), { lang: l.code }), speakButton(lemma, l, 'Hear it')),
        h('span', { class: 'muted' }, [w.pos, w.meaning || h('i', null, 'no meaning yet'), rankI >= 0 && `#${(rankI + 1).toLocaleString()}`].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x])))),
      h('div', { class: 'row', style: { gap: '8px', flex: 'none' } },
        practice && h('a', { class: 'btn-outline', href: practice }, 'Study this word'),
        h('button', { class: 'btn-outline', onclick: () => editWordSheet(app, l, w) }, 'Edit'))),
    w.notes && h('p', { class: 'small', style: { margin: 0, whiteSpace: 'pre-wrap' } }, w.notes),
    known
      ? h('div', { class: 'next-step' }, h('span', null, h('b', null, 'Known before Palabrista. '), 'It stays out of review and your Library to-dos.'), smallButton('Learn it after all', { class: 'btn-small solid', onclick: () => save({ stageOverride: null, knownAt: null }) }))
      : [tiles, startRow(app, l, w), nextStep(app, l, w)],
    h('div', { class: `wp-cols${left.length ? '' : ' one'}` },
      left.length > 0 && h('div', { class: 'stack' }, left),
      h('div', { class: 'stack' },
        met,
        h('div', { class: 'stack s' }, h('h2', null, `Cards · ${w.cards.length}`),
          w.cards.length ? cardsList : h('p', { class: 'muted small', style: { margin: 0 } }, 'No cards yet.'),
          missing.length > 0 && h('div', { class: 'row wrap' }, missing.map((k) => smallButton(`+ ${k.includes('recognize') ? (l.signed ? 'Sign → meaning' : 'Word → meaning') : l.signed ? 'Meaning → sign' : 'Meaning → word'}`, { onclick: () => q.addWordCards(store, id, lemma, [k]) })))))),
    h('div', { class: 'row wrap', style: { gap: '8px' } },
      h('a', { class: 'small', style: { fontWeight: 700 }, href: lookupUrl(l, lemma), target: '_blank', rel: 'noopener' }, 'Look it up ↗'),
      !l.signed && smallButton('Note a mistake', { class: 'btn-small plain', onclick: () => import('./mistakes.js').then((m) => m.mistakeSheet(app, l, null, { lemma })) }),
      !known && w.stage < 4 && smallButton("I've used it", { class: 'btn-small plain', onclick: () => save({ usedAt: Date.now() }) }),
      !known && w.stage < 4 && smallButton('I already knew it', { class: 'btn-small plain', onclick: () => q.markKnown(store, id, lemma) }),
      !known && w.stageOverride != null && smallButton('Let it move again', { class: 'btn-small plain', onclick: () => save({ stageOverride: null, usedAt: null }) }),
      h('button', {
        class: 'btn-link small', style: { marginLeft: 'auto', color: 'var(--muted)' },
        onclick: () => {
          undoToast(`“${lemma}” deleted${[w.cards.length && plural(w.cards.length, 'card'), caps.length && plural(caps.length, 'saved sentence')].filter(Boolean).map((x, i) => (i ? ' and ' : ', with its ') + x).join('')}.`, store, () => {
            w.cards.forEach((c) => store.remove(`card:${c.id}`));
            caps.forEach((c) => store.remove(`capture:${c.id}`));
            store.remove(key);
          });
          app.go(`#/l/${id}/words`);
        },
      }, 'Delete this word')));
}

/** Where the word's new cards sit in line: First jumps it, Later waits (two months, then behind the rest). */
/**
 * Start a word sooner (replaces Priority): only while its new cards are waiting in line. Says how
 * many words are ahead and when it would start; Start today moves it up, with Undo.
 */
function startRow(app, l, w) {
  const st = q.wordStart(app.store, l.id, w.lemma);
  if (!st) return null;
  const cardsWord = plural(st.n, 'new card');
  const set = (when) => q.startSooner(app.store, l.id, w.lemma, when);
  const undo = h('button', { class: 'btn-link small', onclick: () => set(null) }, 'Undo');
  if (st.today) return h('div', { class: 'start-row on' }, h('span', null, h('b', null, '✓ Starting today. '), `${w.lemma} is first in today's new cards, even past your daily limit.`), undo);
  if (st.first) return h('div', { class: 'start-row on' }, h('span', null, h('b', null, '✓ First in line. '), `It starts ${q.dayText(st.offset)}.`), h('span', { class: 'row', style: { gap: '12px' } }, st.offset > 0 && smallButton('Start today', { onclick: () => set('today') }), undo));
  return h('div', { class: 'start-row' },
    h('span', null, h('b', null, `${cardsWord} waiting. `), st.ahead ? `${plural(st.ahead, 'word')} ${st.ahead === 1 ? 'is' : 'are'} ahead of it, so it starts ${q.dayText(st.offset)}. ` : `It starts ${q.dayText(st.offset)}. `, st.offset > 0 ? 'Want it sooner?' : ''),
    st.offset > 0 && h('span', { class: 'row', style: { gap: '8px' } },
      smallButton('Start today', { class: 'btn-small solid', onclick: () => set('today') })));
}

/** What Claude filled in through the connector: example sentences, grammar notes, a picture. */
function claudeCard(l, w, save) {
  const ex = wordExamples(w);
  if (!ex.length && !w.grammar && !w.image) return null;
  const pic = w.image;
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'row between' }, h('h2', null, 'Examples'), h('span', { class: 'tiny muted' }, 'by your AI assistant')),
    ex.map((e) => h('div', { class: 'ctx' },
      h('div', { class: 'with-speak' }, h('span', { class: 'grow', style: { fontStyle: 'italic' } }, marked(e.sentence, e.span)), speakButton(e.sentence, l, 'Hear the sentence')),
      e.en && h('span', { class: 'small muted' }, e.en))),
    w.grammar && h('p', { class: 'small', style: { margin: 0 } }, h('b', null, 'Grammar: '), w.grammar),
    pic && h('div', { class: 'stack s' },
      h('img', { class: 'word-pic', src: pic.thumb || pic.url, alt: w.lemma }),
      h('span', { class: 'tiny muted' }, pic.page ? h('a', { href: pic.page, target: '_blank', rel: 'noopener' }, pic.credit || 'Wikimedia Commons') : pic.credit),
      h('span', { class: 'small muted' }, 'On Recall cards, this picture is shown instead of the English.'),
      toggles([['cue', 'Use on Recall cards']], { cue: w.pictureCue !== false }, (st) => save({ pictureCue: st.cue })),
      h('button', { class: 'btn-link tiny', style: { alignSelf: 'flex-start', color: 'var(--muted)' }, onclick: () => save({ image: null }) }, 'Remove the picture')));
}

/* ── A word by hand ───────────────────────────────────────────────────────────────────────── */

export function newWordView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const word = input({ placeholder: l.signed ? 'Gloss: FINISH, HAVE-TO…' : 'la madrugada, aprovechar…', value: query.w || '' });
  const meaning = input({ placeholder: 'meaning' });
  const example = textarea({ placeholder: l.signed ? 'An example (glossed), optional' : 'A sentence with it, optional (makes a fill-in card possible)', style: { minHeight: '70px' } });
  const make = l.signed ? { 'sign-recognize': true, 'sign-produce': false } : { recognize: true, produce: true, cloze: false };
  const kinds = l.signed ? [['sign-recognize', 'Sign → meaning'], ['sign-produce', 'Meaning → sign']] : [['recognize', 'Word → meaning'], ['produce', 'Meaning → word'], ['cloze', 'Fill-in (needs the sentence)']];

  const save = (again) => {
    const text = word.value.trim();
    if (!text) return word.focus();
    const lemma = fold(text);
    q.ensureWord(store, id, lemma, { meaning: meaning.value.trim() });
    const chosen = kinds.filter(([k]) => make[k]).map(([k]) => k);
    let made = q.addWordCards(store, id, lemma, chosen.filter((k) => WORD_KINDS.includes(k))).length;
    const ex = example.value.trim();
    if (ex) {
      const at = ex.toLocaleLowerCase().indexOf(text.toLocaleLowerCase());
      const cap = captureFromText({ id: newId(), lang: id, text: ex, selStart: Math.max(0, at), selEnd: at >= 0 ? at + text.length : 0, lemma, meaning: meaning.value.trim(), now: Date.now() });
      if (at < 0) cap.span = null;
      made += q.saveCapture(store, cap, chosen.filter((k) => k === 'cloze')).length;
    }
    toast(['Added ', h('b', null, lemma), made ? ` with ${plural(made, 'card')}.` : '.']);
    if (again) {
      word.value = meaning.value = example.value = '';
      word.focus();
    } else app.go(`#/l/${id}/word/${encodeURIComponent(lemma)}`);
  };

  return {
    el: screen({
      back: { href: `#/l/${id}/words`, label: 'Words' }, tag: l.name, title: l.signed ? 'Add a sign' : 'Add a word',
      body: h('section', { class: 'card pad stack' },
        field(l.signed ? 'Sign (gloss)' : 'Word or phrase', word),
        field('Meaning', meaning),
        field('Example', example),
        h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'Cards'), toggles(kinds, make)),
        h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => save(true) }, 'Save and add another')),
      foot: roseButton('Save', { onclick: () => save(false) }),
    }),
  };
}

export { rememberMake, lastMake };
