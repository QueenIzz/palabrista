// C: the Words tab (a map of the frequency list colored by stage, or her own words), the word page,
// and adding a word by hand.

import { h, fill, screen, langNav, roseButton, smallButton, sheet, field, input, textarea, icon, toast, plural, toggles, marked, STAGE, copyText } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { fold } from '../../model/text.js';
import { lemmasIn } from '../../model/stages.js';
import { formatTime } from '../../model/transcript.js';
import { captureFromText, WORD_KINDS, wordExamples } from '../../model/capture.js';
import { speakButton } from '../speech.js';
import { meaningsPrompt, parseMeanings } from '../../model/claude.js';
import { addSheet } from './add.js';
import { editCard, KIND_NAME, cardWhen } from './cards.js';
import { wordMistakes } from './mistakes.js';
import { verbSection } from './conjugation.js';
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

export function wordsView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const ws = q.words(store, id);
  const stages = q.stageMap(store, id);
  const lem = q.lemmatizer(store, id);
  const freqList = q.frequencyList(store, id);
  const freq = freqList?.words || [];
  const stageOfWord = (w) => stages.get(lem(w));
  const unitName = l.signed ? 'signs' : 'words';
  const counts = q.stageCounts(store, id);
  const filter = query.stage != null ? Number(query.stage) : null;
  const search = query.q || '';

  let mapCard;
  let headline;
  let kicker = null;
  if (freq.length) {
    const knownCount = ws.filter((w) => w.stage >= 2).length;
    kicker = `${knownCount.toLocaleString()} ${unitName} you know`;
    if (l.signed) {
      // ASL-LEX ranks by how often signers say they see a sign, not by counts: no coverage %.
      const top1k = freq.slice(0, 1000);
      const knownTop = top1k.filter((w) => (stageOfWord(w) ?? 0) >= 2).length;
      headline = ['You know ', h('b', null, knownTop), ` of the ${top1k.length.toLocaleString()} most common signs.`];
    } else {
      const pct = Math.round(coverage(freq, stageOfWord) * 100);
      headline = ['You know ', h('b', null, `≈${pct}%`), ' of the words in everyday ', l.name, '.'];
    }
    const stageAt = freq.map((w) => stageOfWord(w) ?? null);
    const month = Date.now() - 30 * 864e5;
    const filled = ws.filter((w) => w.stage >= 2 && !w.knownAt && (w.createdAt || 0) >= month).length;
    // Words that already have cards are on their way: they aren't holes, even before they hold.
    const carded = new Set(ws.filter((w) => w.cards?.length).map((w) => w.lemma));
    const holes = freq.slice(0, Math.min(2000, freq.length)).filter((w, i) => (stageAt[i] ?? 0) < 2 && !carded.has(lem(w)));
    mapCard = [
      fieldCard(app, l, freq, stageAt, lem, unitName, freqList, carded),
      h('div', { class: 'grid2' },
        h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'Filled in this month'), h('span', null, h('b', null, `+${filled}`), ` ${unitName}`)),
        holes.length
          ? h('button', { class: 'card s pad-s stack s', style: { border: 'none', textAlign: 'left' }, onclick: () => learnSheet(app, l, holes, lem) },
            h('span', { class: 'small muted' }, `Holes in the top ${Math.min(2000, freq.length).toLocaleString()}`), h('span', null, h('b', null, holes.length), ` common ${unitName} you skip`), h('b', { class: 'small' }, 'Learn or mark known →'))
          : h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'Holes up top'), h('span', null, 'None. The common ones are all yours.'))),
      bandsCard(app, l, freq, stageAt, unitName, lem, carded),
    ];
  } else {
    headline = [h('b', null, ws.length.toLocaleString()), ` ${unitName}, `, h('b', null, counts[4] + counts[5]), ' you use or know.'];
    mapCard = h('section', { class: 'card pad stack' },
      h('h2', null, `Your ${unitName}`),
      ws.length ? h('div', { class: 'dots' }, [...ws].sort((a, b) => a.createdAt - b.createdAt).slice(-400).map((w) => h('button', { title: `${w.lemma} · ${STAGE[w.stage].name}`, style: { background: STAGE[w.stage].bg, boxShadow: `inset 0 0 0 1px ${STAGE[w.stage].bd}` }, onclick: () => app.go(`#/l/${id}/word/${encodeURIComponent(w.lemma)}`) }))) : h('p', { class: 'muted', style: { margin: 0 } }, `No ${unitName} yet.`),
      legend(),
      !l.signed && h('p', { class: 'small muted', style: { margin: 0 } }, 'Import a frequency list (Import → Frequency list) to see how much of everyday ', l.name, ' you know, and what to learn next.'));
  }

  // The list: search, stage, source, sort, and as many as she wants (200 at a time).
  const sort = query.sort || 'added';
  const src = query.src || '';
  const goList = (patch) => app.go(`#/l/${id}/words?${new URLSearchParams(Object.entries({ stage: filter ?? '', q: search, sort: sort === 'added' ? '' : sort, src, ...patch }).filter(([, v]) => v !== '' && v != null))}`);
  const rank = new Map(freq.map((w, i) => [lem(w), i]));
  const fromSrc = src ? new Set(q.captures(store, id).filter((c) => c.sourceId === src).map((c) => c.lemma)) : null;
  const nextDue = (w) => Math.min(...w.cards.filter((c) => !c.suspended && c.fsrs.state !== 'new').map((c) => c.fsrs.due), Infinity);
  const sorters = {
    added: (a, b) => b.createdAt - a.createdAt,
    freq: (a, b) => (rank.get(a.lemma) ?? 1e9) - (rank.get(b.lemma) ?? 1e9),
    stage: (a, b) => b.stage - a.stage || b.createdAt - a.createdAt,
    due: (a, b) => nextDue(a) - nextDue(b),
    az: (a, b) => a.lemma.localeCompare(b.lemma, l.code || 'es'),
  };
  const matching = ws
    .filter((w) => (filter == null || w.stage === filter) && (!fromSrc || fromSrc.has(w.lemma)) && (!search || w.lemma.includes(fold(search)) || (w.meaning || '').toLowerCase().includes(search.toLowerCase())))
    .sort(sorters[sort] || sorters.added);
  const list = matching.slice(0, Number(query.n) || 200);
  const searchBox = input({ placeholder: `Search your ${unitName}`, value: search, type: 'search', onchange: (e) => goList({ q: e.target.value }) });
  const sel = (opts, value, key, label) => h('select', { class: 'inp', 'aria-label': label, onchange: (e) => goList({ [key]: e.target.value }) }, opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
  const sources = q.sources(store, id);
  const listTools = h('div', { class: 'filters' },
    sel([['added', 'Newest first'], ...(freq.length ? [['freq', 'Most common first']] : []), ['stage', 'Furthest along'], ['due', 'Due soonest'], ['az', 'A–Z']], sort, 'sort', 'Sort'),
    sources.length > 0 && sel([['', 'From anywhere'], ...sources.map((s) => [s.id, s.title])], src, 'src', 'Source'),
    h('a', { class: 'btn-small', href: `#/l/${id}/cards` }, 'All cards →'));

  return {
    el: screen({
      back: { href: `#/l/${id}`, label: 'Today' }, tag: `${l.name} · ${l.signed ? 'Signs' : 'Words'}`,
      kicker,
      title: h('span', { class: 'title m', style: { display: 'block' } }, headline),
      wide: true,
      body: h('div', { class: 'split' },
        h('div', { class: 'stack split-a' }, mapCard),
        h('section', { class: 'card pad stack split-b' },
          searchBox,
          h('div', { class: 'seg' }, [['', 'All'], ...STAGE.slice(1).map((s, i) => [String(i + 1), `${s.name} ${counts[i + 1]}`]).filter(([k], i) => i < 4 || counts[5])].map(([k, label]) => h('button', { class: `segl${(filter == null ? '' : String(filter)) === k ? ' on' : ''}`, onclick: () => goList({ stage: k }) }, label))),
          listTools,
          list.length ? h('div', null, list.map((w) => h('a', { class: 'word-row', href: `#/l/${id}/word/${encodeURIComponent(w.lemma)}` },
            h('span', { class: 'dot', style: { background: STAGE[w.stage].bg, boxShadow: `inset 0 0 0 1px ${STAGE[w.stage].bd}` } }),
            h('b', null, l.signed ? w.lemma.toUpperCase() : w.lemma),
            h('span', { class: 'small muted grow ellipsis' }, w.meaning),
            h('span', { class: 'tiny muted' }, STAGE[w.stage].name)))) : h('p', { class: 'muted small', style: { margin: 0 } }, 'Nothing matches.'),
          matching.length > list.length && smallButton(`Show more (${matching.length - list.length})`, { onclick: () => goList({ n: String(list.length + 200) }) }))),
      nav: langNav(id, 'words', () => addSheet(app, l)),
    }),
  };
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

  const reply = textarea({ placeholder: "Or paste Claude's reply", style: { minHeight: '70px' } });
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    countEl,
    listEl,
    h('div', { class: 'row wrap' }, smallButton('Copy a prompt for Claude', { onclick: async () => toast((await copyText(meaningsPrompt(active().map((r) => ({ text: r.w, lemma: r.w })), l.name))) ? 'Copied.' : 'Copy failed.') })),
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

export function wordView(app, { lang: id, lemma: raw }) {
  const { store } = app;
  const l = q.lang(store, id);
  const lemma = fold(raw);
  const key = `word:${id}:${lemma}`;
  const w = q.words(store, id).find((x) => x.lemma === lemma);
  if (!w) {
    return {
      el: screen({
        back: { href: `#/l/${id}/words`, label: 'Words' }, tag: l.name, title: lemma,
        body: h('section', { class: 'card pad stack' }, h('p', { style: { margin: 0 } }, 'Not in your words yet.'),
          h('div', { class: 'row wrap' }, smallButton('Add it', { class: 'btn-small solid', href: `#/l/${id}/word-new?w=${encodeURIComponent(lemma)}` }), smallButton('I know it', { onclick: () => q.markKnown(store, id, lemma) }))),
      }),
    };
  }
  const caps = q.captures(store, id).filter((c) => c.lemma === lemma).sort((a, b) => a.createdAt - b.createdAt);
  const lem = q.lemmatizer(store, id);
  const used = q.entries(store, id).filter((e) => lemmasIn(e.text || '', lem).has(lemma));
  const save = (patch) => store.update(key, (x) => ({ ...x, ...patch }));
  const meaning = input({ value: w.meaning || '', placeholder: 'meaning', onchange: (e) => save({ meaning: e.target.value.trim() }) });
  const pos = input({ value: w.pos || '', placeholder: 'noun, f. · verb, -ar…', onchange: (e) => save({ pos: e.target.value.trim() }) });
  const notes = textarea({ value: w.notes || '', placeholder: 'Notes: register, where it is used, a mnemonic…', style: { minHeight: '70px' }, onchange: (e) => save({ notes: e.target.value }) });

  const known = w.stage === 5;
  const tiles = h('div', { class: 'grid2', style: { gap: '8px' } }, STAGE.slice(1, 5).map((s, i) => {
    const k = i + 1;
    const why = k === 1 ? `${plural(caps.length, 'sentence')} saved` : k === 2 ? 'Recognition card holding' : k === 3 ? 'Recall card holding' : used.length ? `In ${plural(used.length, 'diario entry', 'diario entries')}` : w.usedAt ? 'Marked as used' : 'Use it in your diario';
    return h('div', { style: { borderRadius: '14px', padding: '10px 12px', background: k <= w.stage ? s.bg : 'var(--soft)', color: k === 4 && w.stage >= 4 ? '#fff' : 'var(--ink)' } },
      h('div', { style: { fontWeight: k === w.stage ? 800 : 500 } }, s.name), h('div', { class: 'tiny', style: { opacity: 0.85 } }, why));
  }));

  const cardsList = w.cards.map((c) => h('div', { class: 'word-row' },
    h('b', { style: { flex: 'none' } }, KIND_NAME[c.kind] || c.kind),
    h('span', { class: 'small muted grow' }, cardWhen(c), c.fsrs.reps ? ` · ${c.fsrs.reps} reviews` : '', c.front || c.back ? ' · edited' : ''),
    smallButton('Edit', { class: 'btn-small plain', onclick: () => editCard(app, c) }),
    smallButton(c.suspended ? 'Resume' : 'Pause', { class: 'btn-small plain', onclick: () => store.put(`card:${c.id}`, { ...c, suspended: !c.suspended }) }),
    h('button', { class: 'x', style: { width: '32px', height: '32px' }, 'aria-label': 'Delete card', onclick: () => store.remove(`card:${c.id}`) }, icon('trash', 14))));
  const missing = (l.signed ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce']).filter((k) => !w.cards.some((c) => c.kind === k));

  return {
    el: screen({
      back: { href: `#/l/${id}/words`, label: 'Words' }, tag: l.name,
      title: l.signed ? w.lemma.toUpperCase() : w.lemma,
      body: [
        h('section', { class: 'card pad stack' },
          h('div', { class: 'grid2', style: { gap: '8px' } }, field('Meaning', meaning), field('Kind of word', pos)),
          h('div', { class: 'row', style: { gap: '10px' } },
            speakButton(w.lemma, l, 'Hear it'),
            h('a', { href: lookupUrl(l, w.lemma), target: '_blank', rel: 'noopener', class: 'small', style: { fontWeight: 700 } }, 'Look it up ↗')),
          notes),
        claudeCard(l, w, save),
        h('section', { class: 'card pad stack' }, h('div', { class: 'row between' }, h('h2', null, 'Progress'), known && h('span', { class: 'pill dark' }, 'Known before Palabrista')),
          known ? h('p', { class: 'small muted', style: { margin: 0 } }, 'You marked this one as known, so it stays out of review and your Library to-dos. It still counts toward how much you know.') : tiles,
          !known && nextStep(app, l, w),
          h('div', { class: 'row wrap' },
            !known && w.stage < 4 && smallButton("I've used it", { class: 'btn-small plain', onclick: () => save({ usedAt: Date.now() }) }),
            !known && w.stage < 4 && smallButton('I already knew it', { class: 'btn-small plain', onclick: () => q.markKnown(store, id, lemma) }),
            known && smallButton('Learn it after all', { class: 'btn-small plain', onclick: () => save({ stageOverride: null, knownAt: null }) }),
            !known && w.stageOverride != null && smallButton('Unpin the stage', { class: 'btn-small plain', onclick: () => save({ stageOverride: null, usedAt: null }) }))),
        verbSection(app, l, w, caps.map((c) => c.text).filter(Boolean)),
        !l.signed && wordMistakes(app, l, lemma),
        caps.length > 0 && h('section', { class: 'card pad stack' }, h('h2', null, `Where you met it · ${caps.length}`),
          caps.map((c) => {
            const src = c.sourceId ? store.get(`source:${c.sourceId}`) : null;
            return h('div', { class: 'ctx' },
              c.sentence ? h('span', null, marked(c.sentence, c.span)) : h('span', null, c.text),
              h('span', { class: 'tiny muted' }, [src ? h('a', { href: `#/l/${id}/source/${src.id}` }, src.title) : c.via === 'phone' ? 'from your phone' : 'quick capture', c.t != null ? ` · ${formatTime(c.t)}` : '', c.page ? ` · ${c.page}` : '', c.meaning ? ` · “${c.meaning}”` : '']),
              h('button', { class: 'btn-link tiny', style: { alignSelf: 'flex-start', color: 'var(--muted)' }, onclick: () => confirm('Delete this sentence? Cards made from it go too.') && (store.list('card:').filter((k) => k.captureId === c.id).forEach((k) => store.remove(`card:${k.id}`)), store.remove(`capture:${c.id}`)) }, 'delete'));
          })),
        h('section', { class: 'card pad stack' }, h('h2', null, 'Cards'),
          w.cards.length ? h('div', null, cardsList) : h('p', { class: 'muted small', style: { margin: 0 } }, 'No cards yet.'),
          missing.length > 0 && h('div', { class: 'row wrap' }, missing.map((k) => smallButton(`+ ${k.includes('recognize') ? (l.signed ? 'Sign → meaning' : 'Word → meaning') : l.signed ? 'Meaning → sign' : 'Meaning → word'}`, { onclick: () => q.addWordCards(store, id, lemma, [k]) })))),
        h('button', {
          class: 'btn-link small', style: { alignSelf: 'center', color: 'var(--muted)' },
          onclick: () => {
            if (!confirm(`Delete “${lemma}”, its ${plural(w.cards.length, 'card')} and ${plural(caps.length, 'saved sentence')}?`)) return;
            w.cards.forEach((c) => store.remove(`card:${c.id}`));
            caps.forEach((c) => store.remove(`capture:${c.id}`));
            store.remove(key);
            app.go(`#/l/${id}/words`);
          },
        }, 'Delete this word'),
      ],
    }),
  };
}

/** What Claude filled in through the connector: example sentences, grammar notes, a picture. */
function claudeCard(l, w, save) {
  const ex = wordExamples(w);
  if (!ex.length && !w.grammar && !w.image) return null;
  const pic = w.image;
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'row between' }, h('h2', null, 'Examples'), h('span', { class: 'tiny muted' }, 'by Claude')),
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
