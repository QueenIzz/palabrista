// Pattern cards: the starters are all found in their own sentences, a pattern climbs the ladder
// through its two cards and reaches Use from the diario, and review handles its cards like the rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStore } from '../src/data/store.js';
import * as q from '../src/data/queries.js';
import { setLists } from '../src/data/wordlists.js';
import { makeLemmatizer } from '../src/model/lemma.js';
import { STARTERS, findPattern, usedIn, patternExample } from '../src/model/patterns.js';

const forms = JSON.parse(readFileSync(new URL('../data/es/forms.json', import.meta.url), 'utf8')).forms;
const lem = makeLemmatizer(forms, {}, { lang: 'es' });
const isForm = (f, v) => forms[f] === v;
const T0 = Date.UTC(2026, 11, 19, 15);
const DAY = 86_400_000;

function setup() {
  let t = T0;
  setLists('es', { frequency: null, forms: { forms } });
  const store = createStore({ deviceId: 'test', now: () => t++ });
  store.put('lang:es', { id: 'es', name: 'Español', code: 'es', createdAt: 1 });
  return store;
}

test('every starter pattern is found in each of its own example sentences', () => {
  for (const s of STARTERS.es) for (const e of s.examples) assert.ok(findPattern(s.match, e.text, lem, isForm), `${s.starter}: ${e.text}`);
});

test('patterns are not found where they are not', () => {
  const by = Object.fromEntries(STARTERS.es.map((s) => [s.starter, s.match]));
  for (const [id, text] of [['lo-adj-que', 'Lo que dices es verdad.'], ['cuando-subj', 'Cuando llego a casa, ceno.'], ['aunque-subj', 'Aunque llueve, salgo.'], ['si-pasado', 'Si tengo tiempo, voy.'], ['acabar-de', 'Acabo el trabajo.']]) {
    assert.equal(findPattern(by[id], text, lem, isForm), null, `${id}: ${text}`);
  }
});

test('the match span covers the pattern, accents aside', () => {
  const lo = STARTERS.es.find((s) => s.starter === 'lo-adj-que');
  const text = 'No sabes lo cansada que estoy';
  const hit = findPattern(lo.match, text, lem, isForm);
  assert.equal(text.slice(hit.start, hit.end), 'lo cansada que');
  assert.ok(findPattern(STARTERS.es.find((s) => s.starter === 'ojala').match, 'ojala tengas razon', lem, isForm));
});

test('a starter added once makes two cards; adding it again does nothing', () => {
  const store = setup();
  const lo = STARTERS.es[0];
  const key = q.addPattern(store, 'es', lo, T0);
  assert.equal(q.addPattern(store, 'es', lo, T0), key);
  const cards = q.cards(store, 'es').filter((c) => c.patternKey === key);
  assert.deepEqual(cards.map((c) => c.kind).sort(), ['pattern-produce', 'pattern-recognize']);
  assert.ok(cards.every((c) => c.wordKey === null));
  assert.equal(q.patterns(store, 'es')[0].stage, 1);
});

test('one card of a pattern a day: its sibling waits, like a word’s', () => {
  const store = setup();
  const key = q.addPattern(store, 'es', STARTERS.es[0], T0);
  const queue = q.dueQueue(store, 'es', T0 + 1000).filter((c) => c.patternKey === key);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].kind, 'pattern-recognize');
});

test('daily review gives patterns their own lane separate from newPerDay', () => {
  const store = setup();
  store.put('settings', { newPerDay: 5, newPatternsPerDay: 2 });
  // 10 older words ahead of the patterns
  for (let i = 0; i < 10; i++) q.addWordCards(store, 'es', `palabra${i}`, ['recognize'], T0 + i);
  // one word marked "first" still goes ahead of patterns
  q.setPriority(store, 'es', 'palabra9', 'first', T0 + 20);
  // 3 patterns added later
  const p0 = q.addPattern(store, 'es', STARTERS.es[0], T0 + 100);
  const p1 = q.addPattern(store, 'es', STARTERS.es[1], T0 + 101);
  q.addPattern(store, 'es', STARTERS.es[2], T0 + 102);

  let queue = q.dueQueue(store, 'es', T0 + 200);
  assert.equal(queue.length, 7, '5 new words + 2 separate new patterns');
  assert.equal(queue[0].wordKey, 'word:es:palabra9', 'first-priority word still leads');
  assert.deepEqual(queue.slice(1, 3).map((c) => c.patternKey), [p0, p1], '2 patterns follow without stealing word slots');
  assert.ok(queue.slice(1, 3).every((c) => c.kind === 'pattern-recognize'));

  // review both patterns; the 3rd pattern waits for tomorrow, and all 5 word slots remain intact
  q.recordReview(store, queue[1], 3, T0 + 201);
  q.recordReview(store, queue[2], 3, T0 + 202);
  queue = q.dueQueue(store, 'es', T0 + 210);
  assert.equal(queue.length, 5, 'all 5 new-word slots stay available today');
  assert.ok(queue.every((c) => !c.patternKey), 'no more patterns enter today');

  // setting newPatternsPerDay: 0 turns off pattern introductions
  store.put('settings', { newPerDay: 5, newPatternsPerDay: 0 });
  const offQueue = q.dueQueue(store, 'es', T0 + DAY);
  assert.equal(offQueue.length, 5);
  assert.ok(offQueue.every((c) => !c.patternKey), 'with 0 patterns/day, only words enter');
});

test('cards holding move a pattern to Recognize and Recall; the diario moves it to Use', () => {
  const store = setup();
  const key = q.addPattern(store, 'es', STARTERS.es[0], T0);
  const hold = (kind) => { const c = q.cards(store, 'es').find((x) => x.patternKey === key && x.kind === kind); store.put(`card:${c.id}`, { ...c, fsrs: { ...c.fsrs, state: 'review', stability: 10, due: T0 + 10 * DAY, reps: 3 } }); };
  hold('pattern-recognize');
  assert.equal(q.patterns(store, 'es')[0].stage, 2);
  hold('pattern-produce');
  assert.equal(q.patterns(store, 'es')[0].stage, 3);
  // Copied from the prompt: not Use.
  store.put('entry:e1', { id: 'e1', lang: 'es', prompt: '¿Qué te sorprendió lo bueno que fue?', text: 'Me sorprendió lo bueno que fue.', createdAt: T0 });
  assert.equal(q.patterns(store, 'es')[0].stage, 3);
  store.put('entry:e2', { id: 'e2', lang: 'es', prompt: '¿Cómo estás?', text: 'Hoy no sabes lo cansada que estoy.', createdAt: T0 + 1 });
  assert.equal(q.patterns(store, 'es')[0].stage, 4);
});

test('practice can pick pattern cards by kind and by stage', () => {
  const store = setup();
  q.addPattern(store, 'es', STARTERS.es[0], T0);
  q.addPattern(store, 'es', STARTERS.es[1], T0);
  assert.equal(q.practiceCards(store, 'es', { kind: 'pattern-recognize,pattern-produce', limit: 99 }, T0).length, 4);
  assert.equal(q.practiceCards(store, 'es', { stage: '1', kind: 'pattern-produce', limit: 99 }, T0).length, 2);
});

test('each review shows another sentence; the two cards start on different ones', () => {
  const p = { examples: STARTERS.es[0].examples };
  const a = patternExample({ kind: 'pattern-recognize', fsrs: { reps: 0 } }, p);
  const b = patternExample({ kind: 'pattern-produce', fsrs: { reps: 0 } }, p);
  const c = patternExample({ kind: 'pattern-recognize', fsrs: { reps: 1 } }, p);
  assert.notEqual(a.text, b.text);
  assert.equal(c.text, b.text);
});

test('usedIn ignores a pattern copied from the prompt', () => {
  const lo = STARTERS.es[0];
  assert.equal(usedIn(lo, { prompt: 'Mira lo bien que baila.', text: 'Mira lo bien que baila.' }, lem, isForm), false);
  assert.equal(usedIn(lo, { prompt: '', text: 'Mira lo bien que baila.' }, lem, isForm), true);
});

test('her own pattern: the way she writes it becomes the rule that finds it', async () => {
  const { matchFromName } = await import('../src/model/patterns.js');
  assert.deepEqual(matchFromName('tan … como'), ['tan', '+', 'como']);
  assert.deepEqual(matchFromName('acabar de + infinitive'), ['@acabar', 'de', 'INF']);
  assert.deepEqual(matchFromName('lo + adjective + que'), ['lo', '*', 'que']);
  assert.deepEqual(matchFromName('ojalá + subjunctive'), ['ojalá', '~', 'SUBJ']);
  assert.equal(matchFromName('adjective + infinitive'), null);
  for (const [name, text] of [['tan … como', 'Es tan alto como su padre.'], ['acabar de + infinitive', 'Acabamos de comer.'], ['ojalá + subjunctive', 'Ojalá que llueva mañana.']]) {
    assert.ok(findPattern(matchFromName(name), text, lem, isForm), `${name}: ${text}`);
  }
});

test('pattern edge cases: [algo] slot, PSUBJ, si vs sí, sentence boundary, clitics, des, and repeated match in diario', async () => {
  const { matchFromName, clearSubjCache } = await import('../src/model/patterns.js');
  assert.deepEqual(matchFromName('poner [algo] en marcha'), ['@poner', '+', 'en', 'marcha']);
  assert.deepEqual(matchFromName('como si + past subjunctive'), ['como', 'si', '~', 'PSUBJ']);
  assert.deepEqual(matchFromName('ponerse + adjective'), ['me|te|se|nos', '@poner', '*']);
  assert.deepEqual(matchFromName('si + past subjunctive, conditional'), ['si', '~', 'PSUBJ']);

  const siPasado = STARTERS.es.find((s) => s.starter === 'si-pasado');
  const comoSi = STARTERS.es.find((s) => s.starter === 'como-si');
  // Present subjunctive must NOT match PSUBJ
  assert.equal(findPattern(siPasado.match, 'Si tengas tiempo, ven.', lem, isForm), null);
  assert.equal(findPattern(comoSi.match, 'Habla como si sea verdad.', lem, isForm), null);
  // Sentence boundary and sí (accented) must NOT match si-pasado
  assert.equal(findPattern(siPasado.match, 'Me dijo que sí. Que tuvieras suerte.', lem, isForm), null);
  assert.equal(findPattern(siPasado.match, 'Dijo que sí tuviera cuidado.', lem, isForm), null);
  // Short reflexive infinitive irme matches INF
  const acabar = STARTERS.es.find((s) => s.starter === 'acabar-de');
  assert.ok(findPattern(acabar.match, 'Acabo de irme a casa.', lem, isForm));
  // des (dar) matches SUBJ even though forms.json maps des -> de
  const ojala = STARTERS.es.find((s) => s.starter === 'ojala');
  assert.ok(findPattern(ojala.match, 'Ojalá me des una oportunidad.', lem, isForm));
  // clearSubjCache resets cached forms cleanly
  clearSubjCache();
  assert.ok(findPattern(ojala.match, 'Ojalá duermas bien.', lem, isForm));
  // usedIn still counts when the prompt echoed the pattern once and the entry used it a second time differently
  const lo = STARTERS.es.find((s) => s.starter === 'lo-adj-que');
  assert.equal(usedIn(lo, { prompt: 'Cuenta lo fácil que fue.', text: 'Lo fácil que fue me gustó, y no sabes lo feliz que estuve.' }, lem, isForm), true);
});
