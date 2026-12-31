// Daily practice queue: word-based budgets, settled follow-up gate, resting recognize,
// fresh/backlog alternation, due-sibling holding, session interleaving, mistakes kept to practice,
// and 1-per-verb conjugation migration & round-robin tense engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/data/store.js';
import * as q from '../src/data/queries.js';
import { newSchedule } from '../src/model/fsrs.js';
import { STARTERS } from '../src/model/patterns.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 16, 15);

function setup() {
  let t = T0;
  const store = createStore({ deviceId: 'test', now: () => t++ });
  store.put('lang:es', { id: 'es', name: 'Español', code: 'es', createdAt: 1 });
  return store;
}

test('word slots & settled gate: follow-ups never starve brand-new words and Easy unlocks right away', () => {
  const store = setup();
  store.put('settings', { newPerDay: 2, newPatternsPerDay: 0 });
  for (let i = 0; i < 6; i++) q.addWordCards(store, 'es', `w${i}`, ['recognize', 'produce'], T0);

  // Day 1: 2 brand-new words (w0, w1). Grade w0 Easy (settled immediately), w1 Good (not settled yet).
  const day1 = q.dueQueue(store, 'es', T0);
  assert.deepEqual(day1.map((c) => `${c.wordKey}:${c.kind}`), ['word:es:w0:recognize', 'word:es:w1:recognize']);
  q.recordReview(store, day1[0], 4, T0 + 1); // Easy -> S = 15.69 -> settled!
  q.recordReview(store, day1[1], 3, T0 + 2); // Good -> S = 3.173 -> NOT settled yet
  assert.equal(q.isSettled(store.get(`card:${day1[0].id}`)), true);
  assert.equal(q.isSettled(store.get(`card:${day1[1].id}`)), false);

  // Day 2: 2 brand-new words (w2, w3) PLUS w0's unlocked produce card (outside newPerDay!). w1's produce waits.
  const day2 = q.dueQueue(store, 'es', T0 + DAY);
  const bd2 = q.queueSummary(store, 'es', T0 + DAY);
  assert.equal(bd2.newWords, 2);
  assert.equal(bd2.unlocks, 1);
  assert.ok(day2.some((c) => c.wordKey === 'word:es:w2' && c.kind === 'recognize'));
  assert.ok(day2.some((c) => c.wordKey === 'word:es:w3' && c.kind === 'recognize'));
  assert.ok(day2.some((c) => c.wordKey === 'word:es:w0' && c.kind === 'produce'));
  assert.ok(!day2.some((c) => c.wordKey === 'word:es:w1' && c.kind === 'produce'));

  // Reviewing w0's produce unlock does NOT consume a new-word slot today.
  const w0Prod = day2.find((c) => c.wordKey === 'word:es:w0' && c.kind === 'produce');
  q.recordReview(store, w0Prod, 3, T0 + DAY + 10);
  assert.equal(q.newStartedToday(store, 'es', T0 + DAY + 20), 0);
});

test('resting recognize: rests automatically once produce is settled and wakes back up on lapse', () => {
  const store = setup();
  store.put('settings', { newPerDay: 5 });
  const [rec, prod] = q.addWordCards(store, 'es', 'lograr', ['recognize', 'produce'], T0);

  // Set both cards in review: rec due now, prod settled and due in 15 days.
  store.put(`card:${rec.id}`, { ...rec, fsrs: { state: 'review', due: T0 - 1000, stability: 5, difficulty: 5, reps: 2, lapses: 0, last: T0 - 5 * DAY } });
  store.put(`card:${prod.id}`, { ...prod, fsrs: { state: 'review', due: T0 + 15 * DAY, stability: 15, difficulty: 5, reps: 2, lapses: 0, last: T0 - 2 * DAY } });

  assert.equal(q.isCardResting(store, store.get(`card:${rec.id}`)), true);
  assert.equal(q.dueQueue(store, 'es', T0).length, 0, 'resting recognize stays out of dueQueue');
  assert.equal(store.get(`card:${rec.id}`).suspended, false, 'not mutated/suspended');

  // Produce lapses -> no longer settled -> once relearning finishes with low stability, recognize wakes back up!
  q.recordReview(store, store.get(`card:${prod.id}`), 1, T0 + 1000);
  assert.equal(q.isCardResting(store, store.get(`card:${rec.id}`)), false);
  // Complete relearning step so produce goes back to review (stability still below SETTLED_S, due in days)
  q.recordReview(store, store.get(`card:${prod.id}`), 3, T0 + 15 * 60_000);
  assert.equal(q.isCardResting(store, store.get(`card:${rec.id}`)), false);
  // Next day (once sibling isn't seen today), recognize is due again
  const nextDay = q.dueQueue(store, 'es', T0 + DAY);
  assert.ok(nextDay.some((c) => c.id === rec.id), 'recognize wakes up when produce lapses');
});

test('fresh captures alternate with oldest backlog; re-capturing an old word promotes it; parity survives recomputes', () => {
  const store = setup();
  store.put('settings', { newPerDay: 4 });
  // 4 backlog words (no captures — e.g. from Common Words / import)
  for (let i = 0; i < 4; i++) q.addWordCards(store, 'es', `old${i}`, ['recognize'], T0 + i);
  // 2 freshly captured words (with capture: records)
  q.saveCapture(store, { id: 'cap1', lang: 'es', text: 'fresco1', lemma: 'fresco1', sentence: 'Un fresco1.', span: [3, 10], createdAt: T0 + 100 }, ['recognize'], { now: T0 + 100 });
  q.saveCapture(store, { id: 'cap2', lang: 'es', text: 'fresco2', lemma: 'fresco2', sentence: 'Un fresco2.', span: [3, 10], createdAt: T0 + 200 }, ['recognize'], { now: T0 + 200 });

  // Re-capturing old3 (no new cards) bumps it to the VERY front of the fresh pool!
  q.saveCapture(store, { id: 'cap3', lang: 'es', text: 'old3', lemma: 'old3', sentence: 'Vi old3 hoy.', span: [3, 7], createdAt: T0 + 300 }, [], { now: T0 + 300 });

  const line0 = q.newWordLine(store, 'es', T0 + 400);
  const first4 = line0.slice(0, 4).map((x) => x.wordKey.split(':').pop());
  // Must contain a 2+2 mix of fresh (old3, fresco2) and oldest backlog (old0, old1)
  assert.equal(first4.filter((w) => ['old3', 'fresco2', 'fresco1'].includes(w)).length, 2);
  assert.equal(first4.filter((w) => ['old0', 'old1', 'old2'].includes(w)).length, 2);
  assert.ok(first4.includes('old3'), 're-captured old word jumped to the fresh end');
  assert.ok(first4.includes('old0'), 'oldest backlog word still advances');

  // Grading position 0 keeps positions 1..3 in the exact same order (parity invariance!)
  const q0 = q.dueQueue(store, 'es', T0 + 400);
  const expectedRest = q0.slice(1).map((c) => c.wordKey);
  q.recordReview(store, q0[0], 3, T0 + 401);
  const q1 = q.dueQueue(store, 'es', T0 + 402);
  assert.deepEqual(q1.map((c) => c.wordKey), expectedRest);
});

test('newPerDay === 0 pauses estimates cleanly while Start today still bypasses it', () => {
  const store = setup();
  store.put('settings', { newPerDay: 0 });
  q.addWordCards(store, 'es', 'esperar', ['recognize'], T0);
  assert.equal(q.dueQueue(store, 'es', T0).length, 0);
  assert.equal(q.newCardsStart(store, 'es', T0).paused, true);
  assert.equal(q.newCardsStart(store, 'es', T0).offset, Infinity);
  assert.equal(q.wordStart(store, 'es', 'esperar', T0).paused, true);
  assert.equal(q.dayText(Infinity, T0), 'paused');

  q.startSooner(store, 'es', 'esperar', 'today', T0);
  assert.equal(q.dueQueue(store, 'es', T0 + 10).length, 1, 'Start today bypasses newPerDay = 0');
});

test('due-sibling holding: lower stability wins today, sibling waits until tomorrow and appears in dueByDay[1] and reviewStatus.next', () => {
  const store = setup();
  store.put('settings', { newPerDay: 0 });
  const [listen, prod] = q.addWordCards(store, 'es', 'aprovechar', ['listen', 'produce'], T0);
  store.put(`card:${listen.id}`, { ...listen, fsrs: { state: 'review', due: T0 - 2000, stability: 4, difficulty: 5, reps: 2, lapses: 0, last: T0 - 5 * DAY } });
  store.put(`card:${prod.id}`, { ...prod, fsrs: { state: 'review', due: T0 - 5000, stability: 12, difficulty: 5, reps: 3, lapses: 0, last: T0 - 12 * DAY } });

  const qNow = q.dueQueue(store, 'es', T0);
  assert.deepEqual(qNow.map((c) => c.id), [listen.id], 'lower-stability due sibling shown today');

  const week = q.dueByDay(store, 'es', T0);
  assert.equal(week[0].n, 1);
  assert.equal(week[1].n, 1, 'held due sibling counted in tomorrow bar');

  // After reviewing it today, reviewStatus.next points to tomorrow for the held sibling
  q.recordReview(store, qNow[0], 3, T0 + 100);
  const rs = q.reviewStatus(store, 'es', T0 + 200);
  assert.equal(rs.done, true);
  assert.equal(q.whenText(rs.next, T0 + 200), 'tomorrow');
});

test('session interleaving: learning steps stay first; fresh cards spread evenly through due reviews with invariance', () => {
  const store = setup();
  store.put('settings', { newPerDay: 2, newPatternsPerDay: 0 });
  // 8 due review words
  for (let i = 0; i < 8; i++) {
    const [c] = q.addWordCards(store, 'es', `due${i}`, ['recognize'], T0 - 10 * DAY + i);
    store.put(`card:${c.id}`, { ...c, fsrs: { state: 'review', due: T0 - 1000 * (8 - i), stability: 6, difficulty: 5, reps: 2, lapses: 0, last: T0 - 6 * DAY } });
  }
  // 2 new words
  q.addWordCards(store, 'es', 'new0', ['recognize'], T0);
  q.addWordCards(store, 'es', 'new1', ['recognize'], T0 + 1);

  const initial = q.dueQueue(store, 'es', T0);
  assert.equal(initial.length, 10);
  const firstNewIdx = initial.findIndex((c) => c.fsrs.state === 'new');
  assert.ok(firstNewIdx > 0 && firstNewIdx < 8, `new card should be interleaved inside due reviews (got index ${firstNewIdx})`);

  // Walk the session grading Good one by one: the remaining order stays identical on every recompute
  const observed = [];
  let t = T0 + 10;
  for (let step = 0; step < 10; step++) {
    const cur = q.dueQueue(store, 'es', t);
    observed.push(cur[0].id);
    q.recordReview(store, cur[0], 3, t);
    t += 1000;
  }
  assert.deepEqual(observed, initial.map((c) => c.id), 'interleaving order is 100% invariant across grades');
});

/** A mistake and its card, as mistakeCard and the connector make them. */
function addMistake(store, id, { mistake = {}, card = {}, fsrs = {} } = {}) {
  store.put(`mistake:${id}`, { id, lang: 'es', wrong: `mal ${id}`, right: `bien ${id}`, createdAt: T0, ...mistake });
  store.put(`card:fix-${id}`, { id: `fix-${id}`, lang: 'es', kind: 'fix', wordKey: null, mistakeId: id, suspended: false, createdAt: T0, ...card, fsrs: { ...newSchedule(T0), ...fsrs } });
}
const idsOf = (list) => list.map((c) => c.id).sort();
const DUE = { state: 'review', due: T0 - 1000, stability: 2, difficulty: 6, reps: 4, lapses: 5, last: T0 - 5 * DAY };

test('mistakes stay out of daily review: new, due, learning and coming-up fix cards are never queued or counted', () => {
  const store = setup();
  store.put('settings', { newPerDay: 1, newPatternsPerDay: 0 });
  addMistake(store, 'new');
  addMistake(store, 'due', { fsrs: DUE });
  addMistake(store, 'step', { fsrs: { ...DUE, state: 'learning', due: T0 - 10 } });
  addMistake(store, 'soon', { fsrs: { ...DUE, state: 'relearning', due: T0 + 10 * 60_000 } });
  addMistake(store, 'later', { fsrs: { ...DUE, due: T0 + 3 * DAY } });

  assert.deepEqual(q.dueQueue(store, 'es', T0), []);
  assert.deepEqual(q.queueSummary(store, 'es', T0), { total: 0, due: 0, newWords: 0, patterns: 0, unlocks: 0, overflowCount: 0, doneToday: 0, dailyCards: 25, capReached: false, newWordsPaused: false });
  const rs = q.reviewStatus(store, 'es', T0);
  assert.deepEqual([rs.due.length, rs.next, rs.nextCount, rs.later], [0, null, 0, 0]);
  assert.ok(q.dueByDay(store, 'es', T0).every((d) => d.n === 0));
  assert.equal(store.get('card:fix-due').fsrs.lapses, 5, 'the record itself is left as it was');

  // A mistake reviewed earlier today, before this change, takes no slot from her new words.
  q.addWordCards(store, 'es', 'casa', ['recognize'], T0);
  q.recordReview(store, store.get('card:fix-new'), 3, T0 + 1);
  store.put('review:fix-gone:1', { cardId: 'fix-gone', lang: 'es', at: T0 + 2, grade: 3, before: 'new', slot: 'fix' });
  const slots = q.todaySlots(store, 'es', T0 + 3);
  assert.deepEqual([slots.word, slots.unlock, slots.freshDone, slots.dueReviewDone], [0, 0, 0, 0]);
  assert.equal(q.dueQueue(store, 'es', T0 + 3).length, 1);
});

test('a mistake never holds back or buries its word\'s own card', () => {
  const store = setup();
  store.put('settings', { newPerDay: 5, newPatternsPerDay: 0 });
  const [rec] = q.addWordCards(store, 'es', 'estar', ['recognize'], T0 - 9 * DAY);
  store.put(`card:${rec.id}`, { ...rec, fsrs: { ...DUE, stability: 9, lapses: 0 } });
  addMistake(store, 'm1', { card: { wordKey: 'word:es:estar' }, fsrs: DUE }); // due, and weaker
  addMistake(store, 'm2', { card: { wordKey: 'word:es:estar' }, fsrs: { ...DUE, last: T0 - 60_000 } }); // seen today
  addMistake(store, 'm3', { card: { wordKey: 'word:es:estar' }, fsrs: { ...DUE, state: 'learning' } });
  assert.deepEqual(q.dueQueue(store, 'es', T0).map((c) => c.id), [rec.id]);
  assert.equal(q.dueByDay(store, 'es', T0)[1].n, 0, 'nothing held for tomorrow');

  // The same for a brand-new word.
  const [fresh] = q.addWordCards(store, 'es', 'gripe', ['recognize'], T0);
  addMistake(store, 'm4', { card: { wordKey: 'word:es:gripe' }, fsrs: { ...DUE, last: T0 - 60_000 } });
  assert.ok(q.dueQueue(store, 'es', T0).some((c) => c.id === fresh.id));
});

test('practiceCards: mistakes only when asked for by kind or id', () => {
  const store = setup();
  const [rec] = q.addWordCards(store, 'es', 'casa', ['recognize'], T0);
  store.put(`card:${rec.id}`, { ...rec, fsrs: { ...DUE, lapses: 1 } });
  addMistake(store, 'm1', { card: { wordKey: 'word:es:casa' }, fsrs: DUE });
  addMistake(store, 'done', { mistake: { resolvedAt: T0 } });
  const pick = (f) => idsOf(q.practiceCards(store, 'es', f, T0 + 1));

  for (const f of [{}, { hardest: '1' }, { recent: 7 }, { word: 'casa' }, { kind: 'recognize' }, { limit: 9999 }]) {
    assert.deepEqual(pick(f), [rec.id], JSON.stringify(f));
  }
  assert.deepEqual(pick({ kind: 'fix' }), ['fix-m1'], 'resolved ones stay out by default');
  assert.deepEqual(pick({ kind: 'recognize,fix' }), idsOf([rec, { id: 'fix-m1' }]));
  assert.deepEqual(pick({ ids: ['fix-m1', 'fix-done'] }), ['fix-done', 'fix-m1'], 'picked by hand: retired ones too');
  store.put('mix:g', { id: 'g', lang: 'es', name: 'Group', cardIds: ['fix-m1', rec.id] });
  assert.deepEqual(pick({ mix: 'g' }), idsOf([rec, { id: 'fix-m1' }]));

  store.update('mistake:done', (m) => ({ ...m, resolvedAt: null }));
  assert.deepEqual(pick({ kind: 'fix' }), ['fix-done', 'fix-m1'], 'brought back');
  store.remove('mistake:m1');
  assert.deepEqual(pick({ ids: 'fix-m1' }), [], 'a card whose mistake is gone has nothing to ask');
});

test('practiceCards: a mistake about a known word, or on an old paused card, still comes up', () => {
  const store = setup();
  const [rec] = q.addWordCards(store, 'es', 'estar', ['recognize'], T0);
  q.markKnown(store, 'es', 'estar', T0);
  addMistake(store, 'known', { card: { wordKey: 'word:es:estar' } });
  addMistake(store, 'paused', { card: { suspended: true } });
  assert.deepEqual(idsOf(q.practiceCards(store, 'es', { kind: 'fix' })), ['fix-known', 'fix-paused']);
  assert.deepEqual(idsOf(q.practiceCards(store, 'es', { ids: [rec.id, 'fix-known', 'fix-paused'] })), ['fix-known', 'fix-paused'], 'the known word\'s own card stays out');
});

test('deleting a word keeps its mistakes and their cards, still practised', () => {
  const store = setup();
  q.addWordCards(store, 'es', 'estar', ['recognize', 'produce'], T0);
  const [other] = q.addWordCards(store, 'es', 'casa', ['recognize'], T0);
  store.put('capture:c1', { id: 'c1', lang: 'es', lemma: 'estar', text: 'estoy', createdAt: T0 });
  addMistake(store, 'm1', { mistake: { lemma: 'estar' }, card: { wordKey: 'word:es:estar' } });
  q.deleteWord(store, 'es', 'estar');
  assert.ok(!store.get('word:es:estar') && !store.get('capture:c1'));
  assert.deepEqual(idsOf(q.cards(store, 'es')), idsOf([other, { id: 'fix-m1' }]));
  assert.ok(store.get('mistake:m1'));
  assert.deepEqual(idsOf(q.practiceCards(store, 'es', { kind: 'fix' })), ['fix-m1']);
  assert.ok(!q.words(store, 'es').some((w) => w.lemma === 'estar'), 'the word does not come back');
});

test('practiceCards: Past mistakes takes the most recently made, a repeat counting as recent', () => {
  const store = setup();
  for (let i = 0; i < 6; i++) addMistake(store, `m${i}`, { mistake: { createdAt: T0 + i * DAY } });
  store.update('mistake:m0', (m) => ({ ...m, seen: 2, lastSeenAt: T0 + 10 * DAY }));
  assert.deepEqual(q.activeFixCards(store, 'es').map((c) => c.id), ['fix-m0', 'fix-m5', 'fix-m4', 'fix-m3', 'fix-m2', 'fix-m1']);
  for (let i = 0; i < 10; i++) assert.deepEqual(idsOf(q.practiceCards(store, 'es', { kind: 'fix', limit: 3 })), ['fix-m0', 'fix-m4', 'fix-m5']);
});

test('conjugation migration, unlock after recognize settled, global round-robin, Again pinning, and per-tense person cycling', () => {
  const store = setup();
  store.put('settings', { newPerDay: 5, newPatternsPerDay: 0 });
  store.put('conjdrill:es', { lang: 'es', tenses: ['pres', 'pret', 'impf', 'fut', 'subj'] });

  // Untouched Common Words verb (stageFloor 2, 0 reviews) with legacy per-tense conj cards
  q.ensureWord(store, 'es', 'comer', { meaning: 'to eat' });
  store.update('word:es:comer', (w) => ({ ...w, stageFloor: 2 }));
  q.addWordCards(store, 'es', 'comer', ['produce'], T0);
  store.put('card:conj-comer-pres-old', { id: 'conj-comer-pres-old', lang: 'es', kind: 'conj', tense: 'pres', wordKey: 'word:es:comer', fsrs: newSchedule(T0), suspended: false, createdAt: T0 });
  store.put('card:conj-comer-pret-old', { id: 'conj-comer-pret-old', lang: 'es', kind: 'conj', tense: 'pret', wordKey: 'word:es:comer', fsrs: newSchedule(T0), suspended: false, createdAt: T0 });

  // Reviewed verb (hablar) with legacy conj cards + custom study mix referencing a legacy ID
  const [hRec, hProd] = q.addWordCards(store, 'es', 'hablar', ['recognize', 'produce'], T0);
  store.put(`card:${hRec.id}`, { ...hRec, fsrs: { state: 'review', due: T0 + 10 * DAY, stability: 10, difficulty: 5, reps: 2, lapses: 0, last: T0 - DAY } });
  store.put('card:conj-hablar-pres-old', { id: 'conj-hablar-pres-old', lang: 'es', kind: 'conj', tense: 'pres', wordKey: 'word:es:hablar', fsrs: newSchedule(T0), suspended: false, createdAt: T0 });
  store.put('card:conj-hablar-subj-old', { id: 'conj-hablar-subj-old', lang: 'es', kind: 'conj', tense: 'subj', wordKey: 'word:es:hablar', fsrs: { state: 'review', due: T0 + 5 * DAY, stability: 6, difficulty: 6, reps: 3, lapses: 2, last: T0 - 2 * DAY }, suspended: false, createdAt: T0 });
  store.put('mix:m1', { id: 'm1', lang: 'es', name: 'Verbs', cardIds: ['conj-hablar-pres-old', 'conj-hablar-subj-old'], createdAt: T0 });

  // Legacy conj cards are ignored by dueQueue even BEFORE migration runs
  assert.ok(!q.dueQueue(store, 'es', T0 + 10).some((c) => q.isLegacyConj(c)));

  const res = q.migrateConjCards(store, 'es', () => true, T0 + 20);
  assert.equal(res.removedLegacy, 4);
  assert.equal(res.migrated, 1);
  // Untouched comer got NO conj card
  assert.equal(store.get('card:conj-es-comer'), undefined);
  // Reviewed hablar got 1 unified conj card with preserved schedule & subj misses
  const hConj = store.get('card:conj-es-hablar');
  assert.ok(hConj && !hConj.tense);
  assert.equal(hConj.fsrs.reps, 3);
  assert.equal(hConj.tenseMisses.subj, 2);
  // Mix cardIds remapped and deduplicated
  assert.deepEqual(store.get('mix:m1').cardIds, ['conj-es-hablar']);

  // Brand-new verb (vivir): conj unlocks as soon as recognize is settled (even while produce is still unstarted/unsettled!)
  const [vRec, vProd] = q.addWordCards(store, 'es', 'vivir', ['recognize', 'produce'], T0);
  store.put(`card:${vRec.id}`, { ...vRec, fsrs: { state: 'review', due: T0 + 10 * DAY, stability: 12, difficulty: 5, reps: 2, lapses: 0, last: T0 - 2 * DAY } });
  // Start produce (Day 1 Good: NOT settled yet!)
  store.put(`card:${vProd.id}`, { ...vProd, fsrs: { state: 'review', due: T0 + 2 * DAY, stability: 3.173, difficulty: 5, reps: 1, lapses: 0, last: T0 - DAY } });
  q.migrateConjCards(store, 'es', () => true, T0 + 30);
  const vConj = store.get('card:conj-es-vivir');
  assert.ok(vConj, 'reviewed verb gets unified conj card');
  assert.ok(q.dueQueue(store, 'es', T0 + 40).some((c) => c.id === 'conj-es-vivir'), 'conj unlocks once recognize is settled even before produce settles');

  // Again pins activeTense; graduating to review advances round-robin & increments per-tense reps
  const t1 = q.pickConjTense(store, vConj, { mode: 'review' });
  const p1 = q.conjPersonFor(vConj, t1);
  q.recordReview(store, vConj, 1, T0 + 50, { tense: t1 }); // Again
  const afterAgain = store.get('card:conj-es-vivir');
  assert.equal(afterAgain.activeTense, t1);
  assert.equal(afterAgain.tenseMisses[t1], 1);
  assert.equal(q.pickConjTense(store, afterAgain, { mode: 'review' }), t1, 'Again brings back the exact same tense');
  assert.equal(q.pickConjTense(store, afterAgain, { mode: 'hardest' }), t1, 'Hardest mode targets missed tense');

  // Graduate back to review -> activeTense clears, tenseReps increments, next review picks a DIFFERENT tense
  q.recordReview(store, afterAgain, 3, T0 + 120_000, { tense: t1 });
  const afterGrad = store.get('card:conj-es-vivir');
  assert.equal(afterGrad.activeTense, null);
  assert.equal(afterGrad.tenseReps[t1], 1);
  assert.notEqual(q.conjPersonFor(afterGrad, t1), p1, 'person advances for that tense even with 5 active tenses');
  const t2 = q.pickConjTense(store, afterGrad, { mode: 'review' });
  assert.notEqual(t2, t1, 'round-robin moves to a different active tense');

  // Pattern-produce also gates on pattern-recognize being settled
  const pk = q.addPattern(store, 'es', STARTERS.es[0], T0);
  const patRec = q.cards(store, 'es').find((c) => c.patternKey === pk && c.kind === 'pattern-recognize');
  q.recordReview(store, patRec, 3, T0 + 60); // Day-1 Good (not settled)
  assert.ok(!q.dueQueue(store, 'es', T0 + DAY).some((c) => c.patternKey === pk && c.kind === 'pattern-produce'), 'pattern-produce waits until pattern-recognize settles');
});

test('migration safety: preserves reviewed history when isVerbFn is false or word is known, merges into existing blank unified card, and keeps manual/connector pauses', () => {
  const store = setup();
  store.put('conjdrill:es', { lang: 'es', tenses: ['pres', 'pret'] });

  // 1. Reviewed verb where isVerbFn returns false (e.g. lists not ready or ambiguous POS): must NOT delete reviewed legacy card!
  q.ensureWord(store, 'es', 'andar', { meaning: 'to walk' });
  store.put('card:conj-andar-pres-old', { id: 'conj-andar-pres-old', lang: 'es', kind: 'conj', tense: 'pres', wordKey: 'word:es:andar', fsrs: { state: 'review', due: T0 + 4 * DAY, stability: 4, difficulty: 5, reps: 2, lapses: 1, last: T0 - DAY }, suspended: false, createdAt: T0 });
  store.put('card:conj-andar-pret-old', { id: 'conj-andar-pret-old', lang: 'es', kind: 'conj', tense: 'pret', wordKey: 'word:es:andar', fsrs: newSchedule(T0), suspended: false, createdAt: T0 });

  // 2. Known verb with reviewed legacy card: must survive so un-knowing keeps history
  q.markKnown(store, 'es', 'ser', T0);
  store.put('card:conj-ser-pres-old', { id: 'conj-ser-pres-old', lang: 'es', kind: 'conj', tense: 'pres', wordKey: 'word:es:ser', fsrs: { state: 'review', due: T0 + 5 * DAY, stability: 5, difficulty: 5, reps: 3, lapses: 0, last: T0 - DAY }, suspended: false, createdAt: T0 });

  // 3. Existing blank unified card (e.g. made by connector) beside reviewed legacy card: stats & schedule must merge!
  q.ensureWord(store, 'es', 'tener', { meaning: 'to have', pos: 'verb' });
  store.put('card:conj-es-tener', { id: 'conj-es-tener', lang: 'es', kind: 'conj', wordKey: 'word:es:tener', fsrs: newSchedule(T0 + 50), suspended: false, createdAt: T0 + 50, activeTense: null, tenseLast: {}, tenseReps: {}, tenseMisses: {} });
  store.put('card:conj-tener-subj-old', { id: 'conj-tener-subj-old', lang: 'es', kind: 'conj', tense: 'subj', wordKey: 'word:es:tener', fsrs: { state: 'review', due: T0 + 7 * DAY, stability: 7, difficulty: 5, reps: 4, lapses: 2, last: T0 - DAY }, suspended: false, createdAt: T0 });

  // 4. Connector-paused legacy card (suspended: true, no pausedByDrill): must stay manually paused with pausedByDrill: false
  q.ensureWord(store, 'es', 'salir', { meaning: 'to leave', pos: 'verb' });
  store.put('card:conj-salir-pres-old', { id: 'conj-salir-pres-old', lang: 'es', kind: 'conj', tense: 'pres', wordKey: 'word:es:salir', fsrs: { state: 'review', due: T0 + 3 * DAY, stability: 4, difficulty: 5, reps: 2, lapses: 0, last: T0 - DAY }, suspended: true, createdAt: T0 });

  q.migrateConjCards(store, 'es', (w) => w.pos === 'verb', T0 + 100);

  assert.ok(store.get('card:conj-andar-pres-old'), 'reviewed legacy card survives when isVerbFn is false');
  assert.equal(store.get('card:conj-andar-pret-old'), undefined, 'unreviewed legacy card cleaned up');
  assert.ok(store.get('card:conj-ser-pres-old'), 'reviewed legacy card of known verb survives');

  const tener = store.get('card:conj-es-tener');
  assert.equal(tener.fsrs.reps, 4, 'legacy schedule merged into blank unified card');
  assert.equal(tener.tenseMisses.subj, 2);
  assert.equal(tener.tenseReps.subj, 4);
  assert.equal(store.get('card:conj-tener-subj-old'), undefined);

  const salir = store.get('card:conj-es-salir');
  assert.equal(salir.suspended, true, 'connector-paused verb stays paused');
  assert.equal(salir.pausedByDrill, false, 'marked as manual pause so toggling a tense will not auto-resume it');
});

test('paused started card does not strand follow-up cards (words or patterns)', () => {
  const store = setup();
  store.put('settings', { newPerDay: 3, newPatternsPerDay: 1 });
  const [rec, prod] = q.addWordCards(store, 'es', 'lograr', ['recognize', 'produce'], T0);
  // Start recognize (not settled yet), then pause it
  q.recordReview(store, rec, 3, T0);
  q.patchCards(store, [store.get(`card:${rec.id}`)], () => ({ suspended: true }));
  const nextDay = q.dueQueue(store, 'es', T0 + DAY);
  assert.ok(nextDay.some((c) => c.id === prod.id), 'produce unlocks when started recognize is paused');

  const pk = q.addPattern(store, 'es', STARTERS.es[0], T0);
  const patRec = q.cards(store, 'es').find((c) => c.patternKey === pk && c.kind === 'pattern-recognize');
  const patProd = q.cards(store, 'es').find((c) => c.patternKey === pk && c.kind === 'pattern-produce');
  q.recordReview(store, patRec, 3, T0 + 10);
  q.patchCards(store, [store.get(`card:${patRec.id}`)], () => ({ suspended: true }));
  const nextDay2 = q.dueQueue(store, 'es', T0 + DAY);
  assert.ok(nextDay2.some((c) => c.id === patProd.id), 'pattern-produce unlocks when started pattern-recognize is paused');
});

test('grading a Start-today or First word preserves normal word budget and fresh/backlog parity', () => {
  const store = setup();
  store.put('settings', { newPerDay: 2, newPatternsPerDay: 0 });
  for (let i = 0; i < 4; i++) q.addWordCards(store, 'es', `old${i}`, ['recognize'], T0 + i);
  q.saveCapture(store, { id: 'c1', lang: 'es', text: 'fresh1', lemma: 'fresh1', sentence: 'Un fresh1.', span: [3, 9], createdAt: T0 + 100 }, ['recognize'], { now: T0 + 100 });
  q.saveCapture(store, { id: 'c2', lang: 'es', text: 'fresh2', lemma: 'fresh2', sentence: 'Un fresh2.', span: [3, 9], createdAt: T0 + 200 }, ['recognize'], { now: T0 + 200 });
  q.addWordCards(store, 'es', 'urgent', ['recognize'], T0 + 300);
  q.startSooner(store, 'es', 'urgent', 'today', T0 + 300);
  q.addWordCards(store, 'es', 'vip', ['recognize'], T0 + 301);
  q.startSooner(store, 'es', 'vip', 'week', T0 + 301);

  const q0 = q.dueQueue(store, 'es', T0 + 400);
  // Expect urgent (Start today, outside cap) + vip (First, 1 of 2) + 1 normal word (2 of 2) = 3 cards
  assert.equal(q0.length, 3);
  assert.equal(q0[0].wordKey, 'word:es:urgent');
  assert.equal(q0[1].wordKey, 'word:es:vip');
  const expectedAfterUrgent = q0.slice(1).map((c) => c.wordKey);

  // Grading Start-today does NOT consume normal budget or swap the remaining normal word
  q.recordReview(store, q0[0], 3, T0 + 401);
  const q1 = q.dueQueue(store, 'es', T0 + 402);
  assert.deepEqual(q1.map((c) => c.wordKey), expectedAfterUrgent);

  // Grading First-priority word does NOT flip fresh/backlog parity for the remaining normal word
  const expectedAfterVip = q1.slice(1).map((c) => c.wordKey);
  q.recordReview(store, q1[0], 3, T0 + 403);
  const q2 = q.dueQueue(store, 'es', T0 + 404);
  assert.deepEqual(q2.map((c) => c.wordKey), expectedAfterVip);
});

test('a new word is met first: Learn it holds its turn, and it is asked the same day', () => {
  const store = setup();
  store.put('settings', { newPerDay: 3, newPatternsPerDay: 0 });
  for (let i = 0; i < 5; i++) q.addWordCards(store, 'es', `w${i}`, ['recognize', 'produce'], T0 + i);
  const before = q.dueQueue(store, 'es', T0 + 10);
  const first = before[0];
  assert.equal(q.needsMeeting(store, first, T0 + 10), true);
  q.meetWord(store, first.wordKey, T0 + 11);
  assert.equal(q.needsMeeting(store, first, T0 + 12), false);
  assert.deepEqual(q.dueQueue(store, 'es', T0 + 12).map((c) => c.id), before.map((c) => c.id), 'meeting a word reorders nothing');
  assert.equal(q.newStartedToday(store, 'es', T0 + 12), 0, 'meeting is not a review');
  assert.equal(q.needsMeeting(store, first, T0 + DAY + 12), true, 'left untried: shown again another day');
  q.recordReview(store, first, 3, T0 + 13);
  const produce = store.list('card:').find((c) => c.wordKey === first.wordKey && c.kind === 'produce');
  assert.equal(q.needsMeeting(store, produce, T0 + DAY + 12), false, 'a started word is never met again');
});

test('needsMeeting: not for signs, conjugation, patterns or cards without a word', () => {
  const store = setup();
  store.put('lang:asl', { id: 'asl', name: 'ASL', signed: true });
  store.put('word:asl:dog', { lang: 'asl', lemma: 'dog' });
  const fsrs = newSchedule(T0);
  assert.equal(q.needsMeeting(store, { lang: 'asl', kind: 'sign-recognize', wordKey: 'word:asl:dog', fsrs }, T0), false);
  assert.equal(q.needsMeeting(store, { lang: 'es', kind: 'conj', wordKey: 'word:es:x', fsrs }, T0), false);
  assert.equal(q.needsMeeting(store, { lang: 'es', kind: 'recognize', wordKey: 'word:es:gone', fsrs }, T0), false);
  assert.equal(q.needsMeeting(store, null, T0), false);
});

test('Not now: back of the line, another word takes its place, and saving it again brings it back', () => {
  const store = setup();
  store.put('settings', { newPerDay: 2, newPatternsPerDay: 0 });
  for (let i = 0; i < 4; i++) q.addWordCards(store, 'es', `w${i}`, ['recognize'], T0 + i);
  q.startSooner(store, 'es', 'w0', 'today', T0 + 5);
  assert.equal(q.dueQueue(store, 'es', T0 + 6)[0].wordKey, 'word:es:w0');
  const n = q.dueQueue(store, 'es', T0 + 6).length;
  q.bumpWord(store, 'word:es:w0', T0 + 7);
  assert.ok(!q.newWordLine(store, 'es', T0 + 8).some((x) => x.wordKey === 'word:es:w0'), 'not again today');
  assert.equal(q.wordStart(store, 'es', 'w0', T0 + 8).offset >= 1, true);
  assert.ok(n >= 2 && q.dueQueue(store, 'es', T0 + 8).length === 2, 'the day still has its new words');
  assert.equal(q.newWordLine(store, 'es', T0 + DAY).at(-1).wordKey, 'word:es:w0', 'tomorrow it is last');
  q.addWordCards(store, 'es', 'w9', ['recognize'], T0 + DAY);
  assert.equal(q.newWordLine(store, 'es', T0 + DAY + 1).at(-1).wordKey, 'word:es:w0', 'newer words go ahead of it');
  q.saveCapture(store, { id: 'c0', lang: 'es', text: 'w0', lemma: 'w0', sentence: 'Vi w0 hoy.', span: [3, 5], createdAt: T0 + DAY + 2 }, [], { now: T0 + DAY + 2 });
  assert.notEqual(q.newWordLine(store, 'es', T0 + DAY + 3).at(-1).wordKey, 'word:es:w0');
  q.bumpWord(store, 'word:es:w0', T0 + DAY + 4);
  q.startSooner(store, 'es', 'w0', 'week', T0 + DAY + 5);
  assert.equal(q.newWordLine(store, 'es', T0 + DAY + 6)[0].wordKey, 'word:es:w0', 'First in line undoes Not now');
});
