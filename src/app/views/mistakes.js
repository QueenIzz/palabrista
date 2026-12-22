// Mistakes live with their words: one sheet to note one down or edit it, from Add, a word's page,
// the card browser and review. Each mistake gets a "Fix it" card.

import { h, undoToast, sheet, focusSoon, field, input, smallButton, icon, toast, ago } from '../ui.js';
import * as q from '../../data/queries.js';
import { newSchedule } from '../../model/fsrs.js';
import { lemmaOfMistake } from '../../model/mistakes.js';
import { fold } from '../../model/text.js';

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

/** Note a mistake down (no `m`), or edit one. `lemma` pre-fills the word it's about. */
export function mistakeSheet(app, l, m = null, { lemma = '' } = {}) {
  const { store } = app;
  const raw = m ? store.get(`mistake:${m.id}`) : null;
  const wrong = input({ value: m?.wrong || '', placeholder: 'Soy aburrida' });
  const right = input({ value: m?.right || '', placeholder: 'Estoy aburrida' });
  const why = input({ value: m?.why || '', placeholder: 'optional: estar for how you feel now' });
  const about = input({ value: m ? (raw?.lemma ?? '') : lemma, placeholder: 'worked out from the fix', 'aria-label': 'The word it is about' });
  const save = () => {
    if (!wrong.value.trim() || !right.value.trim()) return (wrong.value.trim() ? right : wrong).focus();
    const now = Date.now();
    const id = m?.id || newId();
    const existing = m ? store.get(`mistake:${m.id}`) : null;
    if (m && !existing) { s.close(); toast('This mistake was already deleted.'); return; }
    const rec = { ...(existing || { id, lang: l.id, where: '', createdAt: now }), wrong: wrong.value.trim(), right: right.value.trim(), why: why.value.trim(), lemma: about.value.trim() ? fold(about.value) : null, updatedAt: now };
    store.put(`mistake:${id}`, rec);
    const [full] = mistakesOf(store, l.id).filter((x) => x.id === id);
    if (full) {
      mistakeCard(store, full, now);
      store.update(`card:fix-${id}`, (c) => c && { ...c, wordKey: full.lemma ? `word:${l.id}:${full.lemma}` : null });
    }
    s.close();
    toast(m ? 'Saved.' : 'Added, with a card to practice the fix.');
  };
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, m ? 'Edit the mistake' : 'Note a mistake'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    field('What you said', wrong), field('The fix', right), field('Why', why),
    field('The word it’s about', about, 'It shows on that word’s page. Leave blank to work it out from the fix.'),
    h('div', { class: 'row wrap' },
      smallButton(m ? 'Save' : 'Add it', { class: 'btn-small solid', onclick: save }),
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
      m.why && h('span', { class: 'small muted' }, m.why),
      h('span', { class: 'tiny muted' }, [m.where, ago(m.createdAt)].filter(Boolean).join(' · ')))) : h('p', { class: 'small muted', style: { margin: 0 } }, 'None yet. Slip-ups with this word from your diario corrections land here.'));
}
