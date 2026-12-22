// Conjugation: the verb table on a verb's page (the forms she met highlighted), the tenses she
// drills, and the Conjugation cards those make for her verbs (one per verb and tense; each
// review asks a different person).

import { h, fill, toast } from '../ui.js';
import * as q from '../../data/queries.js';
import { builtInForms } from '../../data/wordlists.js';
import { conjugate, isVerb, findForm, PERSONS, TENSES, TENSE_ES } from '../../model/conjugate.js';
import { newSchedule } from '../../model/fsrs.js';
import { fold } from '../../model/text.js';

const REFL = ['me', 'te', 'se', 'nos', 'se'];

/** The verb's table, or null when the word isn't a Spanish verb. */
export function verbTable(l, lemma, pos = '') {
  if (l.signed || !/^es/.test(l.code || 'es') || !isVerb(lemma)) return null;
  const forms = builtInForms(l);
  const reflexive = lemma.endsWith('se');
  const base = reflexive ? lemma.slice(0, -2) : lemma;
  const t = conjugate(base, (f) => forms[f] === base);
  if (!t) return null;
  // Not every word ending in -ar is a verb (lugar, mujer): trust her "verb", else the form table.
  if (!/verb|verbo/i.test(pos) && !t.pres.some((f) => forms[f] === base)) return null;
  if (!reflexive) return t;
  const out = { ...t };
  for (const k of Object.keys(TENSES)) out[k] = t[k].map((f, i) => `${REFL[i]} ${f}`);
  return out;
}

export const drilled = (store, langId) => store.get(`conjdrill:${langId}`)?.tenses || [];

/** Make the missing Conjugation cards: her verbs (known when she sees them, or further) × the tenses she drills. */
export function ensureConjCards(store, l, now = Date.now()) {
  const tenses = drilled(store, l.id);
  if (!tenses.length) return 0;
  const have = new Set(q.cards(store, l.id).filter((c) => c.kind === 'conj').map((c) => `${c.wordKey}|${c.tense}`));
  let made = 0;
  for (const w of q.words(store, l.id)) {
    if (w.stage < 2 || w.stage === 5 || !verbTable(l, w.lemma, w.pos)) continue;
    for (const tense of tenses) {
      if (have.has(`${w.key}|${tense}`)) continue;
      const id = `conj-${w.lemma}-${tense}-${now.toString(36)}`;
      store.put(`card:${id}`, { id, lang: l.id, kind: 'conj', wordKey: w.key, tense, captureId: null, fsrs: newSchedule(now), suspended: false, createdAt: now });
      made++;
    }
  }
  return made;
}

/** Which person a Conjugation card asks this time: a different one each review (or practice run). */
export const conjPerson = (card, offset = 0) => ((card.fsrs.reps || 0) * 2 + card.id.length + offset) % 5;

/** Tense toggles: which tenses to drill. Turning one on makes its cards for her verbs. */
export function tenseToggles(app, l) {
  const { store } = app;
  const box = h('div', { class: 'toggles' });
  const draw = () => {
    const on = new Set(drilled(store, l.id));
    fill(box, Object.entries(TENSES).map(([k, name]) => h('button', { type: 'button', class: `tog${on.has(k) ? ' on' : ''}`, 'aria-pressed': String(on.has(k)), onclick: () => {
      on.has(k) ? on.delete(k) : on.add(k);
      store.put(`conjdrill:${l.id}`, { lang: l.id, tenses: [...on] });
      if (!on.has(k)) {
        q.patchCards(store, q.cards(store, l.id).filter((c) => c.kind === 'conj' && c.tense === k && !c.suspended), () => ({ suspended: true, pausedByDrill: true }));
        toast(`${name} paused. Its cards keep their progress.`);
      } else {
        const toResume = q.cards(store, l.id).filter((c) => c.kind === 'conj' && c.tense === k && c.suspended && c.pausedByDrill !== false);
        q.patchCards(store, toResume, () => ({ suspended: false, pausedByDrill: false }));
        const n = ensureConjCards(store, l);
        const resumed = toResume.length;
        if (n && resumed) toast(`${resumed} resumed and ${n} new ${name.toLowerCase()} ${n === 1 ? 'card' : 'cards'} made.`);
        else if (n) toast(`${n} ${name.toLowerCase()} ${n === 1 ? 'card' : 'cards'} made for your verbs.`);
        else if (resumed) toast(`${name} resumed (${resumed} ${resumed === 1 ? 'card' : 'cards'}).`);
        else toast(`Drilling the ${name.toLowerCase()}. Cards come as your verbs reach Recognize.`);
      }
      draw();
    } }, name)));
  };
  draw();
  return box;
}

/** The table on a verb's page. `met`: forms she saved (highlighted). */
export function verbSection(app, l, w, met = [], { compact = false } = {}) {
  const t = verbTable(l, w.lemma, w.pos);
  if (!t) return null;
  const metSet = new Set(met.map((m) => fold(m)));
  const hits = new Set(met.flatMap((m) => findForm(t, m, { exact: true }).map((x) => `${x.tense}${x.person}`)));
  const cell = (tense, i) => h('td', { class: hits.has(`${tense}${i}`) || metSet.has(fold(t[tense][i])) ? 'met' : '' }, t[tense][i]);
  const block = (tenses) => h('table', { class: 'conj' },
    h('thead', null, h('tr', null, h('th'), tenses.map((k) => h('th', null, TENSES[k], h('span', { class: 'tiny muted' }, ` ${TENSE_ES[k]}`))))),
    h('tbody', null, PERSONS.map((p, i) => h('tr', null, h('th', { class: 'tiny muted' }, p), tenses.map((k) => cell(k, i))))));
  const drill = [
    h('span', { class: 'small muted' }, 'Drill these tenses with Conjugation cards for all your verbs:'),
    tenseToggles(app, l),
    h('p', { class: 'tiny muted', style: { margin: 0 } }, 'Worked out by rule, so a rare verb can come out wrong. No vosotros.'),
  ];
  if (compact) {
    // The word page: present and preterite, the rest (and the drill) one tap away.
    return h('section', { class: 'card pad stack s' },
      h('h2', null, 'Forms · present and preterite'),
      h('div', { class: 'conj-wrap' }, block(['pres', 'pret'])),
      h('span', { class: 'tiny muted' }, metSet.size > 0 ? [h('span', { class: 'met-key' }, 'Highlighted'), ': forms you met · '] : '', 'gerund ', h('b', null, t.ger), ' · participle ', h('b', null, t.part)),
      h('details', { class: 'conj-more' }, h('summary', null, 'More tenses ▾'), h('div', { class: 'stack s' }, h('div', { class: 'conj-wrap' }, block(['impf', 'fut']), block(['cond', 'subj'])), drill)));
  }
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'row between wrap' }, h('h2', null, 'Conjugation'), h('span', { class: 'small muted' }, 'gerund ', h('b', null, t.ger), ' · participle ', h('b', null, t.part))),
    metSet.size > 0 && h('p', { class: 'small muted', style: { margin: 0 } }, h('span', { class: 'met-key' }, 'Highlighted'), ': forms you met.'),
    h('div', { class: 'conj-wrap' }, block(['pres', 'pret', 'impf']), block(['fut', 'cond', 'subj'])),
    ...drill);
}
