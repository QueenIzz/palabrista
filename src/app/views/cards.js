// Cards: every card in a language in one list. Search, filter, sort, tick several and pause,
// reset or delete them; tap one to edit what it shows (front, back, which sentence).

import { h, undoToast, fill, liveSearch, screen, langNav, smallButton, sheet, field, input, icon, toast, plural, marked } from '../ui.js';
import * as q from '../../data/queries.js';
import { fold } from '../../model/text.js';
import { addSheet } from './add.js';
import { mistakeSheet } from './mistakes.js';
import { patternSheet } from './patterns.js';
import { PATTERN_Q } from '../../model/patterns.js';
import { isResolved } from '../../model/mistakes.js';
import { canClipCapture } from '../../model/playable.js';

export const KIND_NAME = { recognize: 'Word → meaning', produce: 'Meaning → word', cloze: 'Fill-in', listen: 'Listening', 'sign-recognize': 'Sign → meaning', 'sign-produce': 'Meaning → sign', fix: 'Mistake', conj: 'Conjugation', 'pattern-recognize': 'Pattern → meaning', 'pattern-produce': 'Meaning → pattern' };
const STATES = [['', 'Any state'], ['due', 'Due now'], ['new', 'New'], ['learning', 'Learning'], ['review', 'In review'], ['paused', 'Paused'], ['slipping', 'Keep slipping']];
export { PATTERN_Q };
const SORTS = [['due', 'Due first'], ['added', 'Newest'], ['lapses', 'Most forgotten'], ['az', 'A–Z']];

const lemmaOf = (c) => (c.wordKey ? c.wordKey.split(':').slice(2).join(':') : '');
const patternOf = (store, c) => (c.patternKey ? q.patterns(store, c.lang).find((p) => p.key === c.patternKey) : null);
const dateShort = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const cardWhen = (c, now = Date.now()) => (c.suspended ? 'paused' : c.fsrs.state === 'new' ? 'new' : c.fsrs.due <= now ? 'due now' : `next ${dateShort(c.fsrs.due)}`);

const wideScreen = () => matchMedia('(min-width: 900px)').matches;

/** What a card asks, in one short line (for the table). */
function frontText(store, c, caps, words) {
  if (c.front) return c.front;
  const lemma = lemmaOf(c);
  const w = words.get(c.wordKey);
  if (c.kind === 'fix') return store.get(`mistake:${c.mistakeId}`)?.wrong || 'a mistake';
  if (c.patternKey) { const p = patternOf(store, c); return c.kind === 'pattern-produce' ? p?.meaning || p?.name || 'a pattern' : p?.name || 'a pattern'; }
  if (c.kind === 'cloze') {
    const cap = caps.get(c.captureId);
    return cap?.sentence && cap.span ? `${cap.sentence.slice(0, cap.span[0])}____${cap.sentence.slice(cap.span[1])}` : lemma;
  }
  if (c.kind === 'conj') return `${lemma} · ${c.tense || 'conjugation'}`;
  if (c.kind === 'listen') return `Listen: ${lemma}`;
  if (c.kind === 'produce' || c.kind === 'sign-produce') return w?.image && w.pictureCue !== false ? `${w.meaning || lemma} (picture)` : w?.meaning || lemma;
  return c.lang && c.kind?.startsWith('sign') ? lemma.toUpperCase() : lemma;
}

export function cardsView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const now = Date.now();
  const wide = wideScreen();
  const f = { q: query.q || '', kind: query.kind || '', state: query.state || '', sort: query.sort || 'due', src: query.src || '' };
  const selected = new Set();
  const params = (patch) => new URLSearchParams(Object.entries({ ...f, c: query.c || '', ...patch }).filter(([, v]) => v));
  const go = (patch) => app.go(`#/l/${id}/cards?${params({ c: '', ...patch })}`);

  const caps = new Map(q.captures(store, id).map((c) => [c.id, c]));
  const words = new Map(q.words(store, id).map((w) => [w.key, w]));
  const fromSource = f.src ? new Set(q.captures(store, id).filter((c) => c.sourceId === f.src).map((c) => `word:${id}:${c.lemma}`)) : null;
  const all = q.cards(store, id).filter((c) => !q.isLegacyConj(c));
  const match = (c) => {
    const lemma = lemmaOf(c);
    if (f.kind && !f.kind.split(',').includes(c.kind)) return false;
    if (fromSource && !fromSource.has(c.wordKey)) return false;
    if (f.state && !q.isScheduled(c)) return false; // mistakes are practice only: no schedule to filter by
    if (f.state === 'due' && (c.suspended || q.isCardResting(store, c) || c.fsrs.state === 'new' || c.fsrs.due > now)) return false;
    if (f.state === 'paused' && !c.suspended) return false;
    if (f.state === 'slipping' && (c.fsrs.lapses || 0) < 4) return false;
    if (['new', 'learning', 'review'].includes(f.state) && (c.suspended || (f.state === 'learning' ? !/learning/.test(c.fsrs.state) : c.fsrs.state !== f.state))) return false;
    if (f.q) {
      const s = fold(f.q);
      const w = words.get(c.wordKey);
      const pt = c.patternKey && patternOf(store, c);
      const hay = [lemma, w?.meaning, c.front, c.back, caps.get(c.captureId)?.sentence, pt?.name, pt?.meaning].filter(Boolean).map((x) => fold(x));
      if (!hay.some((x) => x.includes(s))) return false;
    }
    return true;
  };
  const lapsesOf = (c) => (q.isScheduled(c) ? c.fsrs.lapses || 0 : 0);
  const sorter = {
    due: (a, b) => (q.isScheduled(b) - q.isScheduled(a)) || (a.suspended - b.suspended) || ((a.fsrs.state === 'new') - (b.fsrs.state === 'new')) || a.fsrs.due - b.fsrs.due,
    added: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
    lapses: (a, b) => lapsesOf(b) - lapsesOf(a),
    az: (a, b) => lemmaOf(a).localeCompare(lemmaOf(b), l.code || 'es'),
  }[f.sort] || ((a, b) => a.fsrs.due - b.fsrs.due);
  const list = all.filter(match).sort(sorter);
  const shown = list.slice(0, Number(query.n) || 200);
  const chosen = wide ? shown.find((c) => c.id === query.c) || shown[0] : null;

  const sel = (opts, value, key, label) => h('label', { class: 'pill-sel' }, h('span', null, label),
    h('select', { 'aria-label': label, onchange: (e) => go({ [key]: e.target.value }) }, opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t))));
  const kinds = [['', 'any'], ...Object.entries(KIND_NAME).filter(([k]) => all.some((c) => c.kind === k))];
  const sources = q.sources(store, id);
  const toggle = (label, on, patch) => h('button', { class: `chip-s${on ? ' on' : ''}`, onclick: () => go(on ? Object.fromEntries(Object.keys(patch).map((k) => [k, ''])) : patch) }, label);
  const search = liveSearch(input({ class: 'inp search', type: 'search', placeholder: 'Search cards', value: f.q }), 'cards', (v) => { history.replaceState(null, '', `#/l/${id}/cards?${params({ c: '', q: v })}`); app.rerender(); });
  // Counted by the practice query itself, so it never promises cards practice leaves out
  // (mistakes unless picked by kind, retired ones, paused cards, known words).
  const studyN = !f.state && !f.q && list.length ? q.practiceCards(store, id, { kind: f.kind, src: f.src, limit: list.length }, now).length : 0;
  const canStudy = studyN > 0;
  const studyHref = `#/review?${new URLSearchParams(Object.entries({ lang: id, practice: '1', from: 'study', kind: f.kind, src: f.src, limit: String(studyN) }).filter(([, v]) => v))}`;

  const bar = h('div', { class: 'selbar' });
  const drawBar = () => {
    const picked = list.filter((c) => selected.has(c.id));
    const sched = picked.filter(q.isScheduled); // pausing or starting over means nothing for a mistake
    const allPaused = sched.every((c) => c.suspended);
    fill(bar, !picked.length
      ? h('span', { class: 'small muted' }, `${plural(list.length, 'card')}${list.length !== all.length ? ` of ${all.length}` : ''}`)
      : [h('b', { class: 'small' }, `${picked.length} picked`),
        sched.length > 0 && smallButton(allPaused ? 'Resume' : 'Pause', { onclick: () => { q.patchCards(store, sched, () => ({ suspended: !allPaused, pausedByDrill: false })); toast(allPaused ? 'Resumed.' : 'Paused.'); } }),
        sched.length > 0 && smallButton('Start over', { title: 'Back to new: they come up as new cards again', onclick: () => undoToast(`${plural(sched.length, 'card')} start over as new.`, store, () => q.resetCards(store, sched)) }),
        smallButton('Delete', { onclick: () => { undoToast(`${plural(picked.length, 'card')} deleted. Their words stay.`, store, () => picked.forEach((c) => store.remove(`card:${c.id}`))); selected.clear(); } }),
        h('button', { class: 'btn-link small', onclick: () => { selected.clear(); app.rerender(); } }, 'Clear')]);
  };
  drawBar();
  const tick = (c) => h('input', { type: 'checkbox', class: 'tick', 'aria-label': `Pick ${lemmaOf(c)}`, checked: selected.has(c.id) || null, onclick: (e) => e.stopPropagation(), onchange: (e) => { e.target.checked ? selected.add(c.id) : selected.delete(c.id); drawBar(); } });
  const open = (c) => (wide ? (history.replaceState(null, '', `#/l/${id}/cards?${params({ c: c.id })}`), app.rerender()) : editCard(app, c));
  const dueText = (c) => (c.kind === 'fix' ? (isResolved(q.mistakeOf(store, c)) ? 'Resolved' : 'Practice only') : c.suspended ? 'Paused' : q.isCardResting(store, c) ? 'Resting' : c.fsrs.state === 'new' ? 'New' : c.fsrs.due <= now ? 'Today' : q.whenText(c.fsrs.due, now).replace(/^in /, '').replace(/^on /, ''));

  // Marks before the front instead of words: ⚑ forgotten 4+ times, pause icon for paused. A legend explains them.
  const slipping = (c) => lapsesOf(c) >= 4;
  const paused = (c) => c.suspended && q.isScheduled(c);
  const marks = (c) => [slipping(c) && h('b', { class: 'cmark slip', title: 'Keeps slipping: forgotten 4 or more times. Try a new hint (a picture, a mnemonic, your own sentence).' }, '⚑'), paused(c) && h('b', { class: 'cmark', title: 'Paused' }, icon('pause', 12))].filter(Boolean);
  const legend = shown.some((c) => slipping(c) || paused(c)) && h('span', { class: 'tiny muted clegend' }, h('b', { class: 'cmark slip' }, '⚑'), ' keeps slipping · ', h('b', { class: 'cmark' }, icon('pause', 12)), ' paused');
  const frontCell = (c) => h('span', { class: 'cfront-in' }, ...marks(c), h('span', { class: 'ellipsis' }, frontText(store, c, caps, words)));

  const table = wide ? h('table', { class: 'ctable' },
    h('thead', null, h('tr', null, h('th', { class: 'tcol' }), h('th', null, 'Front'), h('th', null, 'Kind'), h('th', null, 'Due'), h('th', { class: 'num' }, 'Forgot'), h('th', null, 'Word'))),
    h('tbody', null, shown.map((c) => {
      const lemma = lemmaOf(c);
      return h('tr', { class: `crow${chosen && c.id === chosen.id ? ' on' : ''}`, tabindex: '0', onclick: () => open(c), onkeydown: (e) => e.key === 'Enter' && open(c) },
        h('td', { class: 'tcol' }, tick(c)),
        h('td', { class: 'cfront' }, frontCell(c)),
        h('td', { class: 'small' }, KIND_NAME[c.kind] || c.kind),
        h('td', { class: 'small' }, dueText(c)),
        h('td', { class: 'small num' }, q.isScheduled(c) ? lapsesOf(c) : ''),
        h('td', { class: 'small' }, c.kind === 'fix' ? '' : c.patternKey ? patternOf(store, c)?.name || '' : l.signed ? lemma.toUpperCase() : lemma));
    })))
    // Phones: rows. Line 1 the front, line 2 "kind · due"; the tick box has a 44 px target.
    : h('div', { class: 'crows' }, shown.map((c) => h('div', { class: 'crow crow-m', tabindex: '0', onclick: () => open(c), onkeydown: (e) => e.key === 'Enter' && open(c) },
      h('label', { class: 'tick-hit', onclick: (e) => e.stopPropagation() }, tick(c)),
      h('div', { class: 'crow-txt' },
        h('span', { class: 'crow-f' }, frontCell(c)),
        h('span', { class: 'tiny muted ellipsis' }, `${KIND_NAME[c.kind] || c.kind} · ${dueText(c)}`)))));

  const saveGroupHref = () => {
    const pickedIds = [...selected];
    if (pickedIds.length) return `#/l/${id}/study/pick?${new URLSearchParams({ ids: pickedIds.join(',') })}`;
    return `#/l/${id}/study/pick?${new URLSearchParams(Object.entries({ kind: f.kind, src: f.src }).filter(([, v]) => v))}`;
  };
  const listPane = h('section', { class: 'card pad stack cards-list' },
    h('div', { class: 'row wrap', style: { gap: '8px' } },
      h('div', { class: 'grow' }, search),
      smallButton(wide ? 'Save as study group…' : 'Save group…', { onclick: () => app.go(saveGroupHref()) }),
      wide && canStudy && h('a', { class: 'btn-sky', style: { height: '36px', padding: '0 14px', fontSize: '13px' }, href: studyHref }, `Study these ${studyN.toLocaleString()} →`)),
    h('div', { class: 'chips cfilters' },
      sel(kinds, f.kind, 'kind', 'Kind:'),
      sel([['', 'any'], ['due', 'due now'], ['new', 'new'], ['learning', 'learning'], ['review', 'in review']], ['due', 'new', 'learning', 'review'].includes(f.state) ? f.state : '', 'state', 'Due:'),
      sources.length > 0 && sel([['', 'anywhere'], ...sources.map((x) => [x.id, x.title])], f.src, 'src', 'From:'),
      sel(SORTS, f.sort, 'sort', 'Sort:'),
      toggle('Keep slipping', f.state === 'slipping', { state: 'slipping' }),
      toggle('Paused', f.state === 'paused', { state: 'paused' }),
      toggle('Mistakes', f.kind === 'fix', { kind: 'fix' }),
      all.some((c) => c.patternKey) && toggle('Patterns', f.kind === PATTERN_Q, { kind: PATTERN_Q })),
    h('div', { class: 'row', style: { gap: '10px' } }, h('input', { type: 'checkbox', class: 'tick', 'aria-label': 'Pick all shown', onchange: (e) => { shown.forEach((c) => (e.target.checked ? selected.add(c.id) : selected.delete(c.id))); table.querySelectorAll('.tick').forEach((t) => (t.checked = e.target.checked)); drawBar(); } }), bar),
    legend,
    shown.length ? (wide ? h('div', { class: 'ctable-wrap' }, table) : table) : h('p', { class: 'muted small', style: { margin: 0 } }, all.length ? 'Nothing matches.' : 'No cards yet. Save words from your Library and they become cards.'),
    f.kind === PATTERN_Q && h('div', { class: 'row wrap', style: { gap: '12px' } }, smallButton('+ Add a pattern', { href: `#/l/${id}/word-new?mode=pattern` }), h('a', { class: 'small', href: `#/l/${id}/words?stage=patterns`, style: { fontWeight: 700 } }, 'Browse common patterns →')),
    f.kind === 'fix' && smallButton('+ Note a mistake', { onclick: () => mistakeSheet(app, l), style: { alignSelf: 'flex-start' } }),
    list.length > shown.length && smallButton(`Show more (${list.length - shown.length})`, { onclick: () => go({ n: String(shown.length + 200) }) }),
    h('span', { class: 'tiny muted' }, wide ? 'Click a card to edit it · tick several to pause, reset or delete them' : 'Tap a card to edit it'),
    !wide && canStudy && h('a', { class: 'study-these glass', href: studyHref }, h('span', null, h('b', null, plural(studyN, 'card')), ' to study'), h('b', null, 'Study these →')));

  return {
    el: screen({
      title: l.signed ? 'Signs' : 'Words', wide: true,
      body: wide ? h('div', { class: 'cards-split' }, listPane, chosen ? h('section', { class: 'card pad stack card-editor' }, cardEditor(app, chosen)) : null) : listPane,
      nav: langNav(id, 'words', () => addSheet(app, l)),
    }),
  };
}

/** Edit what a card shows. Blank front/back fields fall back to the word's own. */
export function editCard(app, c) {
  if (c.kind === 'fix') {
    const m = app.store.get(`mistake:${c.mistakeId}`);
    if (m) return mistakeSheet(app, q.lang(app.store, c.lang), m);
  }
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('span'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    cardEditor(app, c, () => s.close())), { label: 'Edit card' });
  return s;
}

/** The editor itself: a preview of the front, front/back/sentence, and what to do with it. */
export function cardEditor(app, c, done = () => {}) {
  const { store } = app;
  if (c.kind === 'fix') {
    const m = store.get(`mistake:${c.mistakeId}`);
    return h('div', { class: 'stack' },
      h('h2', null, 'Mistake'),
      m
        ? [h('p', { style: { margin: 0 } }, h('s', { class: 'muted' }, m.wrong), ' → ', h('b', null, m.right)),
          smallButton('Edit the mistake', { class: 'btn-small solid', style: { alignSelf: 'flex-start' }, onclick: () => { done(); mistakeSheet(app, q.lang(store, c.lang), m); } })]
        : h('p', { class: 'small muted', style: { margin: 0 } }, 'The mistake behind this card was deleted.'),
      h('div', { class: 'row wrap editor-actions' },
        h('button', { class: 'btn-link', style: { color: 'var(--muted)', textDecoration: 'none' }, onclick: () => { undoToast('Card deleted.', store, () => store.remove(`card:${c.id}`)); done(); } }, 'Delete')));
  }
  if (c.kind === 'conj') {
    const lemma = lemmaOf(c);
    const w = c.wordKey ? store.get(c.wordKey) : null;
    return h('div', { class: 'stack' },
      h('div', { class: 'row between' }, h('h2', null, 'Conjugation'), w ? h('a', { class: 'small muted', href: `#/l/${c.lang}/word/${encodeURIComponent(lemma)}`, onclick: done }, lemma, ' →') : h('span', { class: 'small muted' }, lemma)),
      h('div', { class: 'cpreview' }, h('span', { class: 'tiny muted' }, 'Drilled automatically'), h('b', null, `${lemma} · ${c.tense || 'conjugation'}`), w?.meaning && h('span', { class: 'small muted' }, w.meaning)),
      h('span', { class: 'tiny muted' }, `${plural(c.fsrs.reps || 0, 'review')}${c.fsrs.lapses ? ` · forgotten ${c.fsrs.lapses}×` : ''} · ${cardWhen(c)}${c.fsrs.stability ? ` · holds about ${Math.round(c.fsrs.stability)} days` : ''}`),
      h('div', { class: 'row wrap editor-actions' },
        h('button', { class: 'btn-outline', onclick: () => { q.patchCards(store, [c], (x) => ({ suspended: !x.suspended, pausedByDrill: false })); done(); } }, c.suspended ? 'Resume' : 'Pause'),
        h('button', { class: 'btn-outline', title: 'Back to new: it comes up as a new card again', onclick: () => { undoToast('It starts over as new.', store, () => q.resetCards(store, [c])); done(); } }, 'Start over'),
        h('button', { class: 'btn-link', style: { color: 'var(--muted)', textDecoration: 'none' }, onclick: () => { undoToast('Card deleted. The verb stays.', store, () => store.remove(`card:${c.id}`)); done(); } }, 'Delete')));
  }
  if (c.patternKey) {
    const p = patternOf(store, c) || { name: 'A pattern', examples: [] };
    return h('div', { class: 'stack' },
      h('h2', null, KIND_NAME[c.kind]),
      h('div', { class: 'cpreview' }, h('span', { class: 'tiny muted' }, 'Pattern'), h('b', null, p.name), p.meaning && h('span', { class: 'small muted' }, p.meaning)),
      p.hint && h('p', { class: 'small muted', style: { margin: 0 } }, p.hint),
      h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'Its sentences (a different one each time)'), p.examples.map((e) => h('div', { class: 'small' }, '“', e.text, '”', e.en && h('span', { class: 'muted' }, ' · ', e.en)))),
      h('span', { class: 'tiny muted' }, `Stage: ${['New', 'Seen', 'Recognize', 'Recall', 'Use'][p.stage] || 'Seen'} · ${plural(c.fsrs.reps || 0, 'review')}${c.fsrs.lapses ? ` · forgotten ${c.fsrs.lapses}×` : ''} · ${cardWhen(c)}`),
      h('div', { class: 'row wrap editor-actions' },
        p.key && h('button', { class: 'btn-outline strong', onclick: () => { done(); patternSheet(app, q.lang(store, c.lang), p, { onSaved: () => app.rerender() }); } }, 'Edit the pattern'),
        h('button', { class: 'btn-outline', onclick: () => { q.patchCards(store, [c], (x) => ({ suspended: !x.suspended })); done(); } }, c.suspended ? 'Resume' : 'Pause'),
        h('button', { class: 'btn-outline', title: 'Back to new: it comes up as a new card again', onclick: () => { undoToast('It starts over as new.', store, () => q.resetCards(store, [c])); done(); } }, 'Start over'),
        h('button', { class: 'btn-link', style: { color: 'var(--muted)', textDecoration: 'none' }, onclick: () => { undoToast('Card deleted. The pattern stays.', store, () => store.remove(`card:${c.id}`)); done(); } }, 'Delete')));
  }
  const lemma = lemmaOf(c);
  const w = c.wordKey ? store.get(c.wordKey) : null;
  const canClip = (x) => canClipCapture(x, x.sourceId ? store.get(`source:${x.sourceId}`) : null, x.sourceId ? store.get(`transcript:${x.sourceId}`) : null);
  const caps = q.captures(store, c.lang).filter((x) => x.lemma === lemma && (c.kind === 'cloze' ? (x.sentence && x.span) : c.kind === 'listen' ? canClip(x) : x.sentence));
  const autoFront = { recognize: lemma, produce: w?.meaning, 'sign-produce': w?.meaning || lemma.toUpperCase(), cloze: 'the sentence with a blank' }[c.kind] || '';
  const autoBack = { recognize: w?.meaning, produce: lemma, cloze: lemma, 'sign-recognize': lemma.toUpperCase(), 'sign-produce': lemma.toUpperCase(), listen: lemma }[c.kind] || '';
  const front = input({ value: c.front || '', placeholder: autoFront || 'as it is', disabled: c.kind === 'cloze' || c.kind === 'listen' || c.kind === 'sign-recognize' || c.kind === 'fix' || null });
  const back = input({ value: c.back || '', placeholder: autoBack || 'as it is', disabled: c.kind === 'fix' || null });
  const isSynKind = c.kind === 'produce' || c.kind === 'cloze';
  const cue = isSynKind && input({ value: c.cue || '', placeholder: 'e.g. "neat slice" or "starts with t"' });
  const acceptAlso = isSynKind && input({ value: (c.acceptAlso || []).join(', '), placeholder: 'e.g. pedazo, parte (triggers a retry nudge)' });
  let capId = c.captureId || '';
  const sentenceList = caps.length > 0 && h('div', { class: 'stack s' }, caps.map((x) => h('label', { class: 'pick-sentence' },
    h('input', { type: 'radio', name: 'sentence', checked: x.id === capId || null, onchange: () => (capId = x.id) }),
    h('span', { class: 'small' }, x.sentence ? ['“', marked(x.sentence, x.span), '”'] : `Clip at ${Math.floor(x.t / 60)}:${String(Math.floor(x.t % 60)).padStart(2, '0')}`))),
    c.kind !== 'cloze' && c.kind !== 'listen' && h('label', { class: 'pick-sentence' }, h('input', { type: 'radio', name: 'sentence', checked: !capId || null, onchange: () => (capId = '') }), h('span', { class: 'small muted' }, 'A different one each time')));
  const preview = h('div', { class: 'cpreview' }, h('span', { class: 'tiny muted' }, 'Preview, front'), h('b', null, front.value || autoFront || lemma));
  front.addEventListener('input', () => (preview.lastChild.textContent = front.value || autoFront || lemma));
  const sentenceLabel = c.kind === 'cloze' ? 'Sentence to blank' : c.kind === 'listen' ? 'Clip to play' : 'Shown after answering';
  return h('div', { class: 'stack' },
    h('div', { class: 'row between' }, h('h2', null, KIND_NAME[c.kind] || 'Card'), w ? h('a', { class: 'small muted', href: `#/l/${c.lang}/word/${encodeURIComponent(lemma)}`, onclick: done }, lemma, ' →') : h('span', { class: 'small muted' }, lemma)),
    preview,
    field('Front (blank = the word’s own)', front),
    field('Back', back),
    cue && field('Cue shown under the prompt (optional)', cue),
    acceptAlso && field('Also accept as synonyms (comma-separated)', acceptAlso),
    sentenceList && field(sentenceLabel, sentenceList),
    h('span', { class: 'tiny muted' }, `${plural(c.fsrs.reps || 0, 'review')}${c.fsrs.lapses ? ` · forgotten ${c.fsrs.lapses}×` : ''} · ${cardWhen(c)}${c.fsrs.stability ? ` · holds about ${Math.round(c.fsrs.stability)} days` : ''}`),
    h('div', { class: 'row wrap editor-actions' },
      h('button', { class: 'btn-outline', onclick: () => { q.patchCards(store, [c], (x) => ({ suspended: !x.suspended, pausedByDrill: false })); done(); } }, c.suspended ? 'Resume' : 'Pause'),
      h('button', { class: 'btn-outline', title: 'Back to new: it comes up as a new card again', onclick: () => { undoToast('It starts over as new.', store, () => q.resetCards(store, [c])); done(); } }, 'Start over'),
      h('button', { class: 'btn-link', style: { color: 'var(--muted)', textDecoration: 'none' }, onclick: () => { undoToast('Card deleted. The word stays.', store, () => store.remove(`card:${c.id}`)); done(); } }, 'Delete'),
      h('span', { class: 'grow' }),
      h('button', {
        class: 'btn-outline strong',
        onclick: () => {
          const alts = acceptAlso ? acceptAlso.value.split(/[,;/]+/).map((s) => s.trim()).filter(Boolean) : undefined;
          store.update(`card:${c.id}`, (x) => x && {
            ...x,
            front: front.value.trim() || null,
            back: back.value.trim() || null,
            ...(cue ? { cue: cue.value.trim() || null } : {}),
            ...(acceptAlso ? { acceptAlso: alts.length ? alts : null } : {}),
            captureId: capId || (x.kind === 'cloze' || x.kind === 'listen' ? x.captureId : null),
          });
          done();
          toast('Saved.');
        },
      }, 'Save')));
}
