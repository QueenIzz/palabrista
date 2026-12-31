// A lighter day: the `dailyCards` limit and reviews-first rule, "Review 10 more", the best remembered
// first under a backlog, what counts as done today, resting pattern cards, the week's forecast, and
// the two one-time migrations (85% recall timing, retired Fill-in cards).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/data/store.js';
import * as q from '../src/data/queries.js';
import { newSchedule, intervalDays, retrievability, RETENTION } from '../src/model/fsrs.js';
import { defaultPracticeKinds, practicePrefs } from '../src/model/capture.js';
import { STARTERS } from '../src/model/patterns.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 16, 15);

function setup(settings = {}) {
  let t = T0;
  const store = createStore({ deviceId: 'test', now: () => t++ });
  store.put('lang:es', { id: 'es', name: 'Español', code: 'es', createdAt: 1 });
  store.put('settings', { newPatternsPerDay: 0, ...settings });
  return store;
}

const inReview = (over = {}) => ({ state: 'review', due: T0 - 1000, stability: 6, difficulty: 5, reps: 2, lapses: 0, last: T0 - 10 * DAY, ...over });

/** Words with one Recognize card each, already in review (due now unless `over` says otherwise). */
function addReviews(store, n, over = () => ({}), prefix = 'due') {
  return Array.from({ length: n }, (_, i) => {
    const [c] = q.addWordCards(store, 'es', `${prefix}${i}`, ['recognize'], T0 - 20 * DAY + i);
    store.put(`card:${c.id}`, { ...c, fsrs: inReview(over(i)) });
    return c.id;
  });
}
const addNew = (store, n) => { for (let i = 0; i < n; i++) q.addWordCards(store, 'es', `new${i}`, ['recognize'], T0 + i); };
const news = (list) => list.filter((c) => c.fsrs.state === 'new');
/** Grade the first `n` cards of the queue Good, one second apart. Returns the time after. */
function grade(store, n, t, opts) {
  for (let i = 0; i < n; i++, t += 1000) q.recordReview(store, q.dueQueue(store, 'es', t, opts)[0], 3, t);
  return t;
}
const counts = (store, t) => q.dueByDay(store, 'es', t).map((d) => d.n);

// The daily limit

test('dailyCards: a full day of reviews holds new words back, and the rest wait for tomorrow', () => {
  const store = setup({ dailyCards: 5, newPerDay: 3 });
  addReviews(store, 8);
  addNew(store, 4);
  const queue = q.dueQueue(store, 'es', T0);
  assert.equal(queue.length, 5);
  assert.equal(news(queue).length, 0, 'reviews first');
  assert.deepEqual(q.queueSummary(store, 'es', T0), { total: 5, due: 5, newWords: 0, patterns: 0, unlocks: 0, overflowCount: 3, doneToday: 0, dailyCards: 5, capReached: false, newWordsPaused: true });
  assert.equal(q.newCardsStart(store, 'es', T0).catchingUp, true);

  const t = grade(store, 5, T0 + 1000);
  const rs = q.reviewStatus(store, 'es', t);
  assert.deepEqual([rs.due.length, rs.doneToday, rs.capReached, rs.overflowCount, rs.done], [0, 5, true, 3, true]);
  assert.equal(q.whenText(rs.next, t), 'tomorrow');
});

test('dailyCards: new words fill only the room the reviews leave, and none are paused when there is some', () => {
  const store = setup({ dailyCards: 5, newPerDay: 3 });
  addReviews(store, 3);
  addNew(store, 4);
  const first = q.dueQueue(store, 'es', T0);
  assert.deepEqual([first.length, news(first).length], [5, 2]);
  assert.equal(q.queueSummary(store, 'es', T0).newWordsPaused, false);

  // Working through the day never hands out more than it started with.
  const t = grade(store, 4, T0 + 1000);
  assert.deepEqual(q.dueQueue(store, 'es', t).map((c) => c.id), [first[4].id]);
  const end = grade(store, 1, t);
  assert.equal(q.dueQueue(store, 'es', end).length, 0);
  assert.equal(q.queueSummary(store, 'es', end).capReached, true);
});

test('dailyCards: a review coming due later today already keeps its place from new words', () => {
  const store = setup({ dailyCards: 3, newPerDay: 3 });
  addReviews(store, 2, () => ({ due: T0 + 60_000 }));
  addNew(store, 3);
  assert.equal(news(q.dueQueue(store, 'es', T0)).length, 1);
  assert.equal(q.reviewStatus(store, 'es', T0).later, 2);
});

test('newWordsPaused is about new words she is still owed: not once they are done, nor at 0 a day', () => {
  const store = setup({ dailyCards: 2, newPerDay: 0 });
  addReviews(store, 3);
  assert.equal(q.queueSummary(store, 'es', T0).newWordsPaused, false);

  const other = setup({ dailyCards: 1, newPerDay: 1 });
  addNew(other, 2);
  const t = grade(other, 1, T0 + 10);
  const s = q.queueSummary(other, 'es', t);
  assert.deepEqual([s.capReached, s.newWordsPaused], [true, false]);
});

test('extra ("Review 10 more") brings due reviews only, never new words', () => {
  const store = setup({ dailyCards: 3, newPerDay: 3 });
  addReviews(store, 5);
  addNew(store, 3);
  let t = grade(store, 3, T0 + 1000);
  assert.equal(q.dueQueue(store, 'es', t).length, 0);
  assert.equal(q.dueQueue(store, 'es', t, { extra: 1 }).length, 1, 'no more than asked for');
  const more = q.dueQueue(store, 'es', t, { extra: 10 });
  assert.deepEqual([more.length, news(more).length], [2, 0]);
  assert.equal(q.reviewStatus(store, 'es', t, { extra: 10 }).overflowCount, 0);

  t = grade(store, 2, t, { extra: 10 });
  assert.equal(q.dueQueue(store, 'es', t, { extra: 10 }).length, 0, 'room left over is not given to new words');
  assert.equal(q.queueSummary(store, 'es', t).doneToday, 5);
});

test('backlog: the best remembered cards come first and the most forgotten wait, whatever their due dates', () => {
  const store = setup({ dailyCards: 3, newPerDay: 0 });
  // Same last review; the weakest is the most overdue, so sorting by due date would give the opposite order.
  const s = [2, 30, 5, 12, 20];
  const ids = addReviews(store, 5, (i) => ({ stability: s[i], due: T0 - (40 - s[i]) * 60_000 }));
  const queue = q.dueQueue(store, 'es', T0);
  assert.deepEqual(queue.map((c) => c.id), [ids[1], ids[4], ids[3]]);
  const r = queue.map((c) => retrievability(c.fsrs, T0));
  assert.deepEqual(r, [...r].sort((a, b) => b - a));
  assert.deepEqual(q.dueQueue(store, 'es', T0, { extra: 2 }).slice(3).map((c) => c.id), [ids[2], ids[0]]);
});

// What counts as done today

test('doneToday counts each card once: coming back after Again is free, and Undo gives the place back', () => {
  const store = setup({ dailyCards: 2, newPerDay: 0 });
  addReviews(store, 3);
  const [a, b] = q.dueQueue(store, 'es', T0);
  q.recordReview(store, a, 1, T0 + 1000);
  const back = T0 + 11 * 60_000;
  assert.equal(q.dueQueue(store, 'es', back)[0].id, a.id);
  q.recordReview(store, store.get(`card:${a.id}`), 1, back);
  assert.equal(q.queueSummary(store, 'es', back + 1).doneToday, 1);

  q.recordReview(store, b, 3, back + 1000);
  assert.equal(q.queueSummary(store, 'es', back + 1001).capReached, true);
  const again = back + 11 * 60_000;
  assert.deepEqual(q.dueQueue(store, 'es', again).map((c) => c.id), [a.id], 'a learning step still comes back past the limit');

  // Undo, as the review screen does it.
  store.put(`card:${b.id}`, b);
  store.remove(`review:${b.id}:${back + 1000}`);
  const s = q.queueSummary(store, 'es', back + 2000);
  assert.deepEqual([s.doneToday, s.capReached], [1, false]);
  assert.deepEqual(q.dueQueue(store, 'es', back + 2000).map((c) => c.id), [b.id]);
});

test('Start today goes past a full day and never uses a place, on any of its reviews', () => {
  const store = setup({ dailyCards: 2, newPerDay: 1 });
  addReviews(store, 4);
  addNew(store, 1);
  q.startSooner(store, 'es', 'new0', 'today', T0);
  const queue = q.dueQueue(store, 'es', T0 + 10);
  assert.equal(queue.length, 3);
  assert.equal(queue[0].wordKey, 'word:es:new0');
  q.recordReview(store, queue[0], 1, T0 + 20);
  q.recordReview(store, store.get(`card:${queue[0].id}`), 3, T0 + 2 * 60_000);
  assert.equal(q.queueSummary(store, 'es', T0 + 3 * 60_000).doneToday, 0);
  assert.equal(q.dueQueue(store, 'es', T0 + 3 * 60_000).length, 2, 'the day\'s own cards are all still there');

  const t = grade(store, 2, T0 + 4 * 60_000);
  q.addWordCards(store, 'es', 'urgente', ['recognize'], t);
  q.startSooner(store, 'es', 'urgente', 'today', t);
  assert.equal(q.queueSummary(store, 'es', t).capReached, true);
  assert.deepEqual(q.dueQueue(store, 'es', t).map((c) => c.wordKey), ['word:es:urgente']);
});

// Resting pattern cards

test('pattern-recognize rests once pattern-produce settles, and wakes if it lapses or is paused', () => {
  const store = setup({ newPerDay: 3, newPatternsPerDay: 1 });
  const pk = q.addPattern(store, 'es', STARTERS.es[0], T0 - 20 * DAY);
  const of = (kind) => q.cards(store, 'es').find((c) => c.patternKey === pk && c.kind === kind);
  const rec = of('pattern-recognize');
  const prod = of('pattern-produce');
  const setProd = (over, card = {}) => store.put(`card:${prod.id}`, { ...prod, ...card, fsrs: inReview({ due: T0 + 9 * DAY, last: T0 - 2 * DAY, ...over }) });
  const asked = () => q.dueQueue(store, 'es', T0).some((c) => c.id === rec.id);
  store.put(`card:${rec.id}`, { ...rec, fsrs: inReview() });

  setProd({ stability: 3.1 });
  assert.deepEqual([q.isCardResting(store, of('pattern-recognize')), asked()], [false, true], 'not settled yet');
  setProd({ stability: 12 });
  assert.deepEqual([q.isCardResting(store, of('pattern-recognize')), asked()], [true, false]);
  assert.equal(of('pattern-recognize').suspended, false, 'worked out, never stored');
  setProd({ stability: 12 }, { suspended: true });
  assert.deepEqual([q.isCardResting(store, of('pattern-recognize')), asked()], [false, true]);
  setProd({ stability: 12, state: 'relearning' });
  assert.deepEqual([q.isCardResting(store, of('pattern-recognize')), asked()], [false, true]);

  // One that never started isn't handed out as a follow-up either.
  store.put(`card:${rec.id}`, rec);
  setProd({ stability: 12 });
  assert.equal(asked(), false);
});

// The week ahead

test('dueByDay: what is over the limit moves on, day by day', () => {
  const store = setup({ dailyCards: 5, newPerDay: 0 });
  addReviews(store, 12);
  assert.deepEqual(counts(store, T0), [5, 5, 2, 0, 0, 0, 0]);
  addReviews(store, 4, () => ({ due: T0 + DAY }), 'manana');
  assert.deepEqual(counts(store, T0), [5, 5, 5, 1, 0, 0, 0], '7 carried + 4 due tomorrow');

  const t = grade(store, 5, T0 + 1000);
  assert.equal(counts(store, t)[0], 0);
  assert.equal(counts(store, t)[1], 5);
});

test('dueByDay: a big backlog is the limit every day of the week, never more', () => {
  const store = setup({ dailyCards: 5, newPerDay: 3 });
  addReviews(store, 60);
  assert.deepEqual(counts(store, T0), [5, 5, 5, 5, 5, 5, 5]);
});

// 85% recall timing

test('migrateRetention85: only later, only cards in review, once', () => {
  const store = setup({ newPerDay: 4 });
  store.put('lang:asl', { id: 'asl', name: 'ASL', signed: true, createdAt: 2 });
  const last = T0 - 5 * DAY;
  const put = (id, fsrs, over = {}) => store.put(`card:${id}`, { id, lang: 'es', kind: 'recognize', wordKey: `word:es:${id}`, suspended: false, createdAt: T0, ...over, fsrs });
  put('early', inReview({ stability: 10, last, due: last + 10 * DAY }));
  const still = {
    late: [inReview({ stability: 10, last, due: last + 90 * DAY })],
    exact: [inReview({ stability: 10, last, due: last + intervalDays(10) * DAY })],
    fresh: [newSchedule(T0)],
    step: [inReview({ state: 'learning', last })],
    lapsed: [inReview({ state: 'relearning', last })],
    nolast: [inReview({ last: null })],
    nostab: [inReview({ stability: 0 })],
    old: [inReview({ last }), { kind: 'cloze' }],
    mistake: [inReview({ last }), { kind: 'fix', wordKey: null }],
    hidden: [inReview({ last }), { lang: 'asl', kind: 'sign-recognize', wordKey: 'word:asl:hidden' }],
  };
  for (const [id, args] of Object.entries(still)) put(id, ...args);
  const before = Object.fromEntries(Object.keys(still).map((id) => [id, store.get(`card:${id}`)]));

  assert.equal(q.migrateRetention85(store), 1);
  const early = store.get('card:early').fsrs;
  assert.equal(early.due, last + intervalDays(10) * DAY);
  assert.ok(early.due > last + 10 * DAY);
  assert.deepEqual([early.stability, early.last, early.reps], [10, last, 2], 'only the date moves');
  for (const id of Object.keys(still)) assert.deepEqual(store.get(`card:${id}`), before[id], id);
  assert.equal(store.get('settings').retentionMigrated, RETENTION);
  assert.equal(store.get('settings').newPerDay, 4, 'her settings stay');

  put('after', inReview({ stability: 10, last, due: last + 10 * DAY }));
  assert.equal(q.migrateRetention85(store), 0);
  assert.equal(store.get('card:after').fsrs.due, last + 10 * DAY);
});

test('migrateRetention85 waits for a language: nothing is marked done on an empty device', () => {
  const store = createStore({ deviceId: 'test' });
  assert.equal(q.migrateRetention85(store), 0);
  assert.equal(store.get('settings'), undefined);
});

// Retired Fill-in cards

const STRONG = inReview({ stability: 15, reps: 6, due: T0 + 8 * DAY });
function word(store, lemma, meaning, cardsBy) {
  q.ensureWord(store, 'es', lemma, { meaning, now: T0 });
  for (const [id, [kind, fsrs, over = {}]] of Object.entries(cardsBy)) {
    store.put(`card:${id}`, { id, lang: 'es', kind, wordKey: `word:es:${lemma}`, captureId: null, suspended: false, createdAt: T0 - 30 * DAY, ...over, fsrs });
  }
}
const kindsOf = (store, lemma) => q.cards(store, 'es').filter((c) => c.wordKey === `word:es:${lemma}`).map((c) => c.kind).sort();
/** Run it, checking on the way that no word loses a stage and no Fill-in card is deleted or rescheduled. */
function retire(store, now = T0) {
  const before = new Map(q.stageMap(store, 'es'));
  const clozes = q.cards(store, 'es').filter((c) => c.kind === 'cloze');
  const out = q.migrateRetiredCloze(store, 'es', now);
  for (const [lemma, stage] of before) assert.ok(q.stageMap(store, 'es').get(lemma) >= stage, `${lemma} dropped a stage`);
  for (const c of clozes) assert.deepEqual(store.get(`card:${c.id}`).fsrs, c.fsrs);
  return out;
}

test('migrateRetiredCloze: only a Fill-in card becomes Recall with a meaning, Recognize without one', () => {
  const store = setup();
  word(store, 'lograr', 'to achieve', { c1: ['cloze', STRONG] });
  word(store, 'ojalá', '', { c2: ['cloze', STRONG] });
  word(store, 'brote', 'shoot', { c3: ['cloze', newSchedule(T0 - 30 * DAY)] });
  assert.deepEqual(retire(store), { made: 3, moved: 0 });
  assert.deepEqual(kindsOf(store, 'lograr'), ['cloze', 'produce']);
  assert.deepEqual(kindsOf(store, 'ojalá'), ['cloze', 'recognize']);
  assert.deepEqual(store.get('card:produce-es-lograr').fsrs, STRONG);
  assert.equal(q.stageMap(store, 'es').get('lograr'), 3);
  assert.equal(q.stageMap(store, 'es').get('ojalá'), 3, 'Recall was reached with the Fill-in, so it stays');
  assert.equal(store.get('card:produce-es-brote').fsrs.state, 'new', 'one never started starts new');
  assert.ok(!q.dueQueue(store, 'es', T0 + 30 * DAY).some((c) => c.kind === 'cloze'), 'never asked again');
});

test('migrateRetiredCloze: a meaning written on a capture counts', () => {
  const store = setup();
  word(store, 'posada', '', { c1: ['cloze', STRONG] });
  store.put('capture:k', { id: 'k', lang: 'es', lemma: 'posada', text: 'posada', meaning: 'inn', createdAt: T0 });
  retire(store);
  assert.deepEqual(kindsOf(store, 'posada'), ['cloze', 'produce']);
});

test('migrateRetiredCloze: an unstarted Recall card takes over the schedule, a started one keeps its own', () => {
  const store = setup();
  const hers = inReview({ stability: 4, reps: 3 });
  word(store, 'lograr', 'to achieve', { c1: ['cloze', STRONG], p1: ['produce', newSchedule(T0)] });
  word(store, 'casa', 'house', { c2: ['cloze', STRONG], p2: ['produce', hers] });
  assert.deepEqual(retire(store), { made: 0, moved: 1 });
  assert.deepEqual(store.get('card:p1').fsrs, STRONG);
  assert.deepEqual(store.get('card:p2').fsrs, hers);
  assert.deepEqual([store.get('card:c1').retiredAt, store.get('card:c2').retiredAt], [T0, T0]);
  assert.deepEqual(kindsOf(store, 'casa'), ['cloze', 'produce'], 'no second Recall card');
});

test('migrateRetiredCloze: of several Fill-ins the most stable unpaused one is used', () => {
  const store = setup();
  word(store, 'lograr', 'to achieve', {
    weak: ['cloze', inReview({ stability: 2, reps: 9 })],
    best: ['cloze', STRONG],
    paused: ['cloze', inReview({ stability: 80 }), { suspended: true }],
  });
  assert.deepEqual(retire(store), { made: 1, moved: 0 });
  assert.deepEqual(store.get('card:produce-es-lograr').fsrs, STRONG);
  assert.equal(store.get('card:paused').retiredAt, undefined);
});

test('migrateRetiredCloze: paused Fill-ins and known words get no new card', () => {
  const store = setup();
  word(store, 'pausa', 'pause', { c1: ['cloze', STRONG, { suspended: true }] });
  word(store, 'pan', 'bread', { c2: ['cloze', STRONG] });
  q.markKnown(store, 'es', 'pan', T0);
  assert.deepEqual(retire(store), { made: 0, moved: 0 });
  assert.deepEqual([kindsOf(store, 'pausa'), kindsOf(store, 'pan')], [['cloze'], ['cloze']]);
});

test('migrateRetiredCloze: hand-picked groups point at the new cards, without repeats', () => {
  const store = setup();
  word(store, 'lograr', 'to achieve', { c1: ['cloze', STRONG], c2: ['cloze', inReview()] });
  word(store, 'casa', 'house', { c3: ['cloze', STRONG], p3: ['produce', inReview()] });
  word(store, 'ojalá', '', { c4: ['cloze', STRONG], r4: ['recognize', inReview()] });
  store.put('mix:g', { id: 'g', lang: 'es', name: 'Group', cardIds: ['c1', 'p3', 'c2', 'c3', 'c4'] });
  store.put('mix:other', { id: 'other', lang: 'es', name: 'Other', cardIds: ['p3'] });
  const other = store.get('mix:other');
  retire(store);
  assert.deepEqual(store.get('mix:g').cardIds, ['produce-es-lograr', 'p3', 'r4']);
  assert.deepEqual(store.get('mix:other'), other);
});

test('migrateRetiredCloze: safe to repeat, the same on two devices, and a card she deletes stays deleted', () => {
  const make = () => { const s = setup(); word(s, 'lograr', 'to achieve', { c1: ['cloze', STRONG] }); return s; };
  const a = make();
  const b = make();
  retire(a);
  retire(b, T0 + DAY);
  assert.deepEqual(a.get('card:produce-es-lograr'), b.get('card:produce-es-lograr'));
  const made = a.get('card:produce-es-lograr');
  assert.deepEqual(retire(a, T0 + DAY), { made: 0, moved: 0 });
  assert.deepEqual(a.get('card:produce-es-lograr'), made);
  a.put('card:produce-es-lograr', { ...made, fsrs: newSchedule(T0) });
  assert.deepEqual(retire(a, T0 + DAY), { made: 0, moved: 0 }, 'started over: left as she put it');
  a.remove('card:produce-es-lograr');
  assert.deepEqual(retire(a, T0 + 2 * DAY), { made: 0, moved: 0 });
  assert.deepEqual(kindsOf(a, 'lograr'), ['cloze']);
});

// Practice settings

test('defaultPracticeKinds: Fill-in is ignored, and a setting with only Fill-in on means both word cards', () => {
  for (const cloze of [true, false]) {
    assert.deepEqual(defaultPracticeKinds({ prefs: { cloze } }), ['recognize', 'produce']);
    assert.deepEqual(defaultPracticeKinds({ prefs: { cloze, recognize: true, produce: false } }), ['recognize']);
  }
  const only = { cloze: true, recognize: false, produce: false, listen: false };
  assert.deepEqual(defaultPracticeKinds({ prefs: only }), ['recognize', 'produce']);
  assert.deepEqual(defaultPracticeKinds({ prefs: only, stage: 2 }), ['produce']);
  assert.deepEqual(practicePrefs(only), { recognize: true, produce: true, listen: false });
  assert.deepEqual(defaultPracticeKinds({ prefs: { ...only, cloze: false } }), [], 'everything off stays off');
});
