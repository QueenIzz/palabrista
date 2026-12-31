// Conjugation: the verb table on a verb's page (the forms she met highlighted), the tenses she
// drills, and the Conjugation cards those make for her verbs (one per verb and tense; each
// review asks a different person).

import { h, fill, toast } from '../ui.js';
import * as q from '../../data/queries.js';
import { builtInForms, builtInFrequency, listsReady } from '../../data/wordlists.js';
import { verbTableFor, findForm, PERSONS, TENSES, TENSE_ES } from '../../model/conjugate.js';
import { fold } from '../../model/text.js';

const REFL = ['me', 'te', 'se', 'nos', 'se'];

/** The verb's table, or null when the word isn't a Spanish verb. */
export function verbTable(l, lemma, pos = '') {
  return verbTableFor(l, lemma, pos, builtInForms(l), builtInFrequency(l)?.pos || null);
}

export const drilled = (store, langId) => q.drilledTenses(store, langId);

/**
 * Migrate any legacy per-tense `conj` cards and create 1 unified `conj` card per verb
 * (only for verbs she has actually reviewed at least once).
 */
export function ensureConjCards(store, l, now = Date.now()) {
  if (!l || l.signed || !listsReady(l)) return 0;
  const res = q.migrateConjCards(store, l.id, (w) => !!verbTable(l, w.lemma, w.pos), now);
  return res.made;
}

/** Which person a Conjugation card asks this time (per-tense rep count avoids person/tense lockstep). */
export const conjPerson = (card, tense = null, offset = 0) => q.conjPersonFor(card, tense, offset);

/** Tense toggles: which tenses to drill. Unified per-verb `conj` cards rotate through active tenses. */
export function tenseToggles(app, l) {
  const { store } = app;
  const box = h('div', { class: 'toggles' });
  const draw = () => {
    const on = new Set(drilled(store, l.id));
    fill(box, Object.entries(TENSES).map(([k, name]) => h('button', { type: 'button', class: `tog${on.has(k) ? ' on' : ''}`, 'aria-pressed': String(on.has(k)), onclick: () => {
      const turningOn = !on.has(k);
      turningOn ? on.add(k) : on.delete(k);
      store.put(`conjdrill:${l.id}`, { lang: l.id, tenses: [...on] });
      const activeConjs = q.cards(store, l.id).filter((c) => c.kind === 'conj' && !q.isLegacyConj(c));
      if (!on.size) {
        q.patchCards(store, activeConjs.filter((c) => !c.suspended), () => ({ suspended: true, pausedByDrill: true }));
        toast('All tenses paused. Your conjugation cards keep their progress.');
      } else if (!turningOn) {
        toast(`${name} removed from rotation.`);
      } else {
        const toResume = activeConjs.filter((c) => c.suspended && c.pausedByDrill === true);
        q.patchCards(store, toResume, () => ({ suspended: false, pausedByDrill: false }));
        const n = !app.canMigrate || app.canMigrate(l) ? ensureConjCards(store, l) : 0;
        const resumed = toResume.length;
        if (n && resumed) toast(`${name} added — ${resumed} resumed and ${n} new verb ${n === 1 ? 'card' : 'cards'} ready.`);
        else if (n) toast(`${name} added — ${n} verb ${n === 1 ? 'card' : 'cards'} ready.`);
        else if (resumed) toast(`${name} resumed (${resumed} ${resumed === 1 ? 'card' : 'cards'}).`);
        else toast(`${name} added to your conjugation rotation.`);
      }
      draw();
    } }, name)));
  };
  draw();
  return box;
}

let moreOpen = false; // stays open or closed while she moves between verbs and when the page redraws
function moreTenses(...kids) {
  const box = h('details', { class: 'conj-more', open: moreOpen, ontoggle: () => (moreOpen = box.open) },
    h('summary', null, h('span', { class: 'when-shut' }, 'More tenses ▾'), h('span', { class: 'when-open' }, 'Fewer tenses ▴')),
    h('div', { class: 'stack s' }, kids,
      h('button', { type: 'button', class: 'btn-small', style: { alignSelf: 'flex-start' }, onclick: () => { box.open = false; box.scrollIntoView({ block: 'nearest' }); } }, 'Fewer tenses ▴')));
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
      moreTenses(h('div', { class: 'conj-wrap' }, block(['impf', 'fut']), block(['cond', 'subj'])), drill));
  }
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'row between wrap' }, h('h2', null, 'Conjugation'), h('span', { class: 'small muted' }, 'gerund ', h('b', null, t.ger), ' · participle ', h('b', null, t.part))),
    metSet.size > 0 && h('p', { class: 'small muted', style: { margin: 0 } }, h('span', { class: 'met-key' }, 'Highlighted'), ': forms you met.'),
    h('div', { class: 'conj-wrap' }, block(['pres', 'pret', 'impf']), block(['fut', 'cond', 'subj'])),
    ...drill);
}
