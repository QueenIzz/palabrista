// Mistakes live with their words: one sheet to note one down or edit it, from Add, a word's page,
// the card browser and review. Each mistake gets a "Fix it" card.

import { h, undoToast, sheet, focusSoon, field, input, smallButton, icon, toast, ago } from '../ui.js';
import * as q from '../../data/queries.js';
import { newSchedule } from '../../model/fsrs.js';
import { lemmaOfMistake, applyMistakeEdit, cleanAlts, MAX_ALTS, isResolved } from '../../model/mistakes.js';
import * as feel from '../feel.js';

import { newId } from '../../data/keys.js';
import { patternSheet } from './patterns.js';

/** Every mistake in a language, with `lemma` filled in (hers, or the guess). */
export function mistakesOf(store, langId) {
  const lem = q.lemmatizer(store, langId);
  const has = new Set(q.words(store, langId).map((w) => w.lemma));
  return store.list('mistake:').filter((m) => m.lang === langId).map((m) => ({ ...m, lemma: lemmaOfMistake(m, lem, (w) => has.has(w)) })).sort((a, b) => b.createdAt - a.createdAt);
}

export function mistakeCard(store, m, now = Date.now()) {
  const cid = `fix-${m.id}`;
  if (!store.get(`card:${cid}`)) store.put(`card:${cid}`, { id: cid, lang: m.lang, kind: 'fix', wordKey: m.lemma ? `word:${m.lang}:${m.lemma}` : null, captureId: null, mistakeId: m.id, fsrs: newSchedule(now), suspended: false, createdAt: now });
  store.update(`mistake:${m.id}`, (x) => x && { ...x, carded: true });
}

/**
 * "Got it": the mistake retires from the diario hint and Past mistakes. It stays in her list, and
 * comes back with Undo, "Bring back", or by itself when she makes it again. `write` replaces the
 * plain change (the sheet saves her edits with it).
 */
export function gotIt(store, m, write = (patch) => store.update(`mistake:${m.id}`, (x) => x && { ...x, ...patch })) {
  const now = Date.now();
  undoToast('Got it. That mistake is retired.', store, () => write({ resolvedAt: now, updatedAt: now }));
  feel.check(store);
}

/** Undo a "Got it" later on. `null`, not a missing field, so a sync merge keeps the clear. */
export function bringBack(store, m) {
  store.update(`mistake:${m.id}`, (x) => x && { ...x, resolvedAt: null, updatedAt: Date.now() });
  toast('Back in your past mistakes.');
}

export const resolvedPill = () => h('span', { class: 'mistake-pill resolved' }, icon('check', 11), 'Resolved');

/** The other answers that count for a mistake, under its fix (nothing when there are none). */
export const alsoRight = (m) => {
  const alts = cleanAlts(m?.alts, m?.right);
  return alts.length > 0 && h('span', { class: 'small muted' }, 'Also right: ', h('b', { style: { color: 'var(--ink)' } }, alts.join(' · ')));
};

/** Note a mistake down (no `m`), or edit one. `lemma` pre-fills the word it's about. */
export function mistakeSheet(app, l, m = null, { lemma = '' } = {}) {
  const { store } = app;
  const raw = m ? store.get(`mistake:${m.id}`) : null;
  const wrong = input({ value: m?.wrong || '', placeholder: 'Soy aburrida' });
  const right = input({ value: m?.right || '', placeholder: 'Estoy aburrida' });
  const why = input({ value: m?.why || '', placeholder: 'optional: estar for how you feel now' });
  const alts = [];
  const altBox = h('div', { class: 'stack s' });
  const moreAlt = smallButton('+ Another right answer', { class: 'btn-small plain', style: { alignSelf: 'flex-start' }, onclick: () => addAlt().focus() });
  const addAlt = (value = '') => {
    const a = input({ value, placeholder: 'Another right way to say it', 'aria-label': 'Another right answer' });
    alts.push(a);
    altBox.append(a);
    moreAlt.hidden = alts.length >= MAX_ALTS;
    return a;
  };
  cleanAlts(raw?.alts, raw?.right).forEach((a) => addAlt(a));
  const about = input({ value: m ? (raw?.lemma ?? '') : lemma, placeholder: 'worked out from the fix', 'aria-label': 'The word it is about' });
  const resolved = isResolved(raw);
  /** Both sides are filled in, and the mistake is still there. */
  const ready = () => {
    if (!wrong.value.trim() || !right.value.trim()) { (wrong.value.trim() ? right : wrong).focus(); return false; }
    if (m && !store.get(`mistake:${m.id}`)) { s.close(); toast('This mistake was already deleted.'); return false; }
    return true;
  };
  const write = (patch = {}) => {
    const now = Date.now();
    const id = m?.id || newId();
    const existing = m ? store.get(`mistake:${m.id}`) : null;
    const rec = applyMistakeEdit(existing, { id, lang: l.id, wrong: wrong.value, right: right.value, why: why.value, lemma: about.value, alts: alts.map((a) => a.value) }, now);
    store.put(`mistake:${id}`, { ...rec, ...patch });
    const [full] = mistakesOf(store, l.id).filter((x) => x.id === id);
    if (full) {
      mistakeCard(store, full, now);
      store.update(`card:fix-${id}`, (c) => c && { ...c, wordKey: full.lemma ? `word:${l.id}:${full.lemma}` : null });
    }
  };
  const save = () => {
    if (!ready()) return;
    write();
    s.close();
    toast(m ? 'Saved.' : 'Added, with a card to practice the fix.');
  };
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, m ? 'Edit the mistake' : 'Note a mistake'), resolved && resolvedPill(), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    field('What you said', wrong), field('The fix', right), altBox, moreAlt, field('Why', why),
    field('The word it’s about', about, 'It shows on that word’s page. Leave blank to work it out from the fix.'),
    h('div', { class: 'row wrap' },
      smallButton(m ? 'Save' : 'Add it', { class: 'btn-small solid', onclick: save }),
      m && (resolved
        ? smallButton('Bring back', { onclick: () => { if (!ready()) return; write(); bringBack(store, m); s.close(); } })
        : smallButton('Got it', { title: 'Retire this mistake: no more diario hints or practice', onclick: () => { if (!ready()) return; gotIt(store, m, write); s.close(); } })),
      h('span', { class: 'grow' }),
      m && !l.signed && smallButton('Practise the fix as a pattern', { class: 'btn-small plain', onclick: () => { s.close(); patternSheet(app, l, null, { sentence: m.right }); } }),
      m && smallButton('Delete', { class: 'btn-small plain', onclick: () => { undoToast('Mistake and its card deleted.', store, () => { store.remove(`mistake:${m.id}`); store.remove(`card:fix-${m.id}`); }); s.close(); } }))), { label: 'Mistake' });
  focusSoon(m ? right : wrong);
  return s;
}

/** The mistakes about one word, for its page. */
export function wordMistakes(app, l, lemma) {
  const list = mistakesOf(app.store, l.id).filter((m) => m.lemma === lemma);
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'row between' }, h('h2', null, list.length ? `Mistakes · ${list.length}` : 'Mistakes'), smallButton('+ Note one', { class: 'btn-small plain', onclick: () => mistakeSheet(app, l, null, { lemma }) })),
    list.length ? list.map((m) => h('button', { class: 'mistake-row', onclick: () => mistakeSheet(app, l, m) },
      h('div', null, h('s', { class: 'muted' }, m.wrong), ' → ', h('b', null, m.right)),
      alsoRight(m),
      m.why && h('span', { class: 'small muted' }, m.why),
      h('span', { class: 'tiny muted' }, [m.where, ago(m.createdAt), isResolved(m) && 'resolved'].filter(Boolean).join(' · ')))) : h('p', { class: 'small muted', style: { margin: 0 } }, 'None yet. Slip-ups with this word from your diario corrections land here.'));
}
