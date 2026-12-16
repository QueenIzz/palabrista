// Cards: every card in a language in one list. Search, filter, sort, tick several and pause,
// reset or delete them; tap one to edit what it shows (front, back, which sentence).

import { h, fill, screen, langNav, smallButton, sheet, field, input, icon, toast, plural, marked } from '../ui.js';
import * as q from '../../data/queries.js';
import { fold } from '../../model/text.js';
import { addSheet } from './add.js';
import { mistakeSheet } from './mistakes.js';

export const KIND_NAME = { recognize: 'Word → meaning', produce: 'Meaning → word', cloze: 'Fill-in', listen: 'Listening', 'sign-recognize': 'Sign → meaning', 'sign-produce': 'Meaning → sign', fix: 'Mistake (fix it)', conj: 'Conjugation' };
const STATES = [['', 'Any state'], ['due', 'Due now'], ['new', 'New'], ['learning', 'Learning'], ['review', 'In review'], ['paused', 'Paused'], ['slipping', 'Keep slipping']];
const SORTS = [['due', 'Due first'], ['added', 'Newest'], ['lapses', 'Most forgotten'], ['az', 'A–Z']];

const lemmaOf = (c) => (c.wordKey ? c.wordKey.split(':').slice(2).join(':') : '');
const dateShort = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const cardWhen = (c, now = Date.now()) => (c.suspended ? 'paused' : c.fsrs.state === 'new' ? 'new' : c.fsrs.due <= now ? 'due now' : `next ${dateShort(c.fsrs.due)}`);

export function cardsView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const now = Date.now();
  const f = { q: query.q || '', kind: query.kind || '', state: query.state || '', sort: query.sort || 'due', src: query.src || '' };
  const selected = new Set();
  const go = (patch) => app.go(`#/l/${id}/cards?${new URLSearchParams(Object.entries({ ...f, ...patch }).filter(([, v]) => v))}`);

  const caps = new Map(q.captures(store, id).map((c) => [c.id, c]));
  const words = new Map(q.words(store, id).map((w) => [w.key, w]));
  const fromSource = f.src ? new Set(q.captures(store, id).filter((c) => c.sourceId === f.src).map((c) => `word:${id}:${c.lemma}`)) : null;
  const all = q.cards(store, id);
  const match = (c) => {
    const lemma = lemmaOf(c);
    if (f.kind && c.kind !== f.kind) return false;
    if (fromSource && !fromSource.has(c.wordKey)) return false;
    if (f.state === 'due' && (c.suspended || c.fsrs.state === 'new' || c.fsrs.due > now)) return false;
    if (f.state === 'paused' && !c.suspended) return false;
    if (f.state === 'slipping' && (c.fsrs.lapses || 0) < 4) return false;
    if (['new', 'learning', 'review'].includes(f.state) && (c.suspended || (f.state === 'learning' ? !/learning/.test(c.fsrs.state) : c.fsrs.state !== f.state))) return false;
    if (f.q) {
      const s = fold(f.q);
      const w = words.get(c.wordKey);
      const hay = [lemma, w?.meaning, c.front, c.back, caps.get(c.captureId)?.sentence].filter(Boolean).map((x) => fold(x));
      if (!hay.some((x) => x.includes(s))) return false;
    }
    return true;
  };
  const sorter = {
    due: (a, b) => (a.suspended - b.suspended) || ((a.fsrs.state === 'new') - (b.fsrs.state === 'new')) || a.fsrs.due - b.fsrs.due,
    added: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
    lapses: (a, b) => (b.fsrs.lapses || 0) - (a.fsrs.lapses || 0),
    az: (a, b) => lemmaOf(a).localeCompare(lemmaOf(b), l.code || 'es'),
  }[f.sort] || ((a, b) => a.fsrs.due - b.fsrs.due);
  const list = all.filter(match).sort(sorter);
  const shown = list.slice(0, Number(query.n) || 200);

  const select = (opts, value, key) => h('select', { class: 'inp', 'aria-label': key, onchange: (e) => go({ [key]: e.target.value }) }, opts.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
  const kinds = [['', 'Any kind'], ...Object.entries(KIND_NAME).filter(([k]) => all.some((c) => c.kind === k))];
  const sources = q.sources(store, id);
  const search = input({ type: 'search', placeholder: 'Search words, meanings, sentences', value: f.q, onchange: (e) => go({ q: e.target.value }) });

  const bar = h('div', { class: 'selbar' });
  const drawBar = () => {
    const picked = list.filter((c) => selected.has(c.id));
    fill(bar, !picked.length
      ? h('span', { class: 'small muted' }, `${plural(list.length, 'card')}${list.length !== all.length ? ` of ${all.length}` : ''}`)
      : [h('b', { class: 'small' }, `${picked.length} picked`),
        smallButton(picked.every((c) => c.suspended) ? 'Resume' : 'Pause', { onclick: () => { const to = !picked.every((c) => c.suspended); q.patchCards(store, picked, () => ({ suspended: to })); toast(to ? 'Paused.' : 'Resumed.'); } }),
        smallButton('Start over', { title: 'Back to new: they come up as new cards again', onclick: () => { q.resetCards(store, picked); toast(`${plural(picked.length, 'card')} start over.`); } }),
        smallButton('Delete', { onclick: () => { if (confirm(`Delete ${plural(picked.length, 'card')}? Their words stay.`)) { picked.forEach((c) => store.remove(`card:${c.id}`)); toast('Deleted.'); } } }),
        h('button', { class: 'btn-link small', onclick: () => { selected.clear(); app.rerender(); } }, 'Clear')]);
  };
  drawBar();
  const tick = (c) => h('input', { type: 'checkbox', class: 'tick', 'aria-label': `Pick ${lemmaOf(c)}`, checked: selected.has(c.id) || null, onclick: (e) => e.stopPropagation(), onchange: (e) => { e.target.checked ? selected.add(c.id) : selected.delete(c.id); drawBar(); } });
  const pickAll = h('input', { type: 'checkbox', class: 'tick', 'aria-label': 'Pick all shown', onchange: (e) => { shown.forEach((c) => (e.target.checked ? selected.add(c.id) : selected.delete(c.id))); rows.querySelectorAll('.tick').forEach((t) => (t.checked = e.target.checked)); drawBar(); } });

  const rows = h('div', null, shown.map((c) => {
    const lemma = lemmaOf(c);
    const w = words.get(c.wordKey);
    return h('div', { class: 'word-row card-row', role: 'button', tabindex: '0', onclick: () => editCard(app, c), onkeydown: (e) => e.key === 'Enter' && editCard(app, c) },
      tick(c),
      h('b', { style: { flex: 'none' } }, c.kind === 'fix' ? (store.get(`mistake:${c.mistakeId}`)?.right || 'mistake') : l.signed ? lemma.toUpperCase() : lemma),
      h('span', { class: 'small muted grow ellipsis' }, KIND_NAME[c.kind] || c.kind, w?.meaning ? ` · ${w.meaning}` : '', c.front || c.back ? ' · edited' : ''),
      (c.fsrs.lapses || 0) >= 4 && h('span', { class: 'tiny', title: 'Forgotten 4+ times' }, '⚑'),
      h('span', { class: 'tiny muted', style: { flex: 'none' } }, cardWhen(c, now)));
  }));

  return {
    el: screen({
      back: { href: `#/l/${id}/words`, label: 'Words' }, tag: l.name, title: 'Cards',
      body: h('section', { class: 'card pad stack' },
        search,
        h('div', { class: 'filters' }, select(kinds, f.kind, 'kind'), select(STATES, f.state, 'state'), sources.length > 0 && select([['', 'Any source'], ...sources.map((s) => [s.id, s.title])], f.src, 'src'), select(SORTS, f.sort, 'sort')),
        h('div', { class: 'row', style: { gap: '10px' } }, pickAll, bar),
        shown.length ? rows : h('p', { class: 'muted small', style: { margin: 0 } }, all.length ? 'Nothing matches.' : 'No cards yet. Save words from your Library and they become cards.'),
        f.kind === 'fix' && smallButton('+ Note a mistake', { onclick: () => mistakeSheet(app, l), style: { alignSelf: 'flex-start' } }),
        list.length > shown.length && smallButton(`Show more (${list.length - shown.length})`, { onclick: () => go({ n: String(shown.length + 200) }) })),
      nav: langNav(id, 'study', () => addSheet(app, l)),
    }),
  };
}

/** Edit what a card shows. Blank front/back fields fall back to the word's own. */
export function editCard(app, c) {
  const { store } = app;
  if (c.kind === 'fix') {
    const m = store.get(`mistake:${c.mistakeId}`);
    if (m) return mistakeSheet(app, q.lang(store, c.lang), m);
  }
  const lemma = lemmaOf(c);
  const w = c.wordKey ? store.get(c.wordKey) : null;
  const caps = q.captures(store, c.lang).filter((x) => x.lemma === lemma && x.sentence);
  const autoFront = { recognize: lemma, produce: w?.meaning, 'sign-produce': w?.meaning || lemma.toUpperCase(), cloze: 'the sentence with a blank' }[c.kind] || '';
  const autoBack = { recognize: w?.meaning, produce: lemma, cloze: lemma, 'sign-recognize': lemma.toUpperCase(), 'sign-produce': lemma.toUpperCase(), listen: lemma }[c.kind] || '';
  const front = input({ value: c.front || '', placeholder: autoFront || 'as it is', disabled: c.kind === 'cloze' || c.kind === 'listen' || c.kind === 'sign-recognize' || c.kind === 'fix' || null });
  const back = input({ value: c.back || '', placeholder: autoBack || 'as it is', disabled: c.kind === 'fix' || null });
  let capId = c.captureId || '';
  const sentenceList = caps.length > 0 && h('div', { class: 'stack s' }, caps.map((x) => h('label', { class: 'pick-sentence' },
    h('input', { type: 'radio', name: 'sentence', checked: x.id === capId || null, onchange: () => (capId = x.id) }),
    h('span', { class: 'small' }, '“', marked(x.sentence, x.span), '”'))),
    c.kind !== 'cloze' && h('label', { class: 'pick-sentence' }, h('input', { type: 'radio', name: 'sentence', checked: !capId || null, onchange: () => (capId = '') }), h('span', { class: 'small muted' }, 'A different one each time')));
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, `${KIND_NAME[c.kind] || 'Card'} · ${lemma}`), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    h('p', { class: 'small muted', style: { margin: 0 } }, `${cardWhen(c)} · ${plural(c.fsrs.reps || 0, 'review')}${c.fsrs.lapses ? ` · forgotten ${c.fsrs.lapses}×` : ''}. Leave a field blank to use the word's own.`),
    field('Front (the question)', front),
    field('Back (the answer)', back),
    sentenceList && field('Sentence', sentenceList),
    h('div', { class: 'row wrap' },
      smallButton('Save', { class: 'btn-small solid', onclick: () => { store.update(`card:${c.id}`, (x) => x && { ...x, front: front.value.trim() || null, back: back.value.trim() || null, captureId: capId || (x.kind === 'cloze' ? x.captureId : null) }); s.close(); toast('Saved.'); } }),
      smallButton(c.suspended ? 'Resume' : 'Pause', { onclick: () => { q.patchCards(store, [c], (x) => ({ suspended: !x.suspended })); s.close(); } }),
      smallButton('Start over', { onclick: () => { q.resetCards(store, [c]); s.close(); toast('It starts over as new.'); } }),
      h('span', { class: 'grow' }),
      w && h('a', { class: 'btn-link small', href: `#/l/${c.lang}/word/${encodeURIComponent(lemma)}`, onclick: () => s.close() }, 'Word page →'))), { label: 'Edit card' });
  return s;
}
