// Setting a word's stage from the Library (q.setWordStage) must never break practice: the easier
// card rests, nothing is lost, and every word keeps coming up until its cards hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/data/store.js';
import * as q from '../src/data/queries.js';

const DAY = 86_400_000;
const T0 = new Date(2026, 11, 16, 9).getTime();
function setup(lemmas = ['lograr'], kinds = ['recognize', 'produce']) {
  let t = T0;
  const store = createStore({ deviceId: 'test', now: () => t++ });
  store.put('lang:es', { id: 'es', name: 'Español', code: 'es', createdAt: 1 });
  store.put('settings', { newPerDay: 5, newPatternsPerDay: 0 });
  for (const l of lemmas) { q.ensureWord(store, 'es', l, { meaning: `the ${l}`, now: T0 }); q.addWordCards(store, 'es', l, kinds, T0); }
  return store;
}
const stage = (s, l = 'lograr') => q.stageMap(s, 'es').get(l);
const card = (s, kind, l = 'lograr') => q.cards(s, 'es').find((c) => c.kind === kind && c.wordKey === `word:es:${l}`);
const kinds = (s, now, l = 'lograr') => q.dueQueue(s, 'es', now).filter((c) => c.wordKey === `word:es:${l}`).map((c) => c.kind);
const cardsJson = (s) => JSON.stringify(q.cards(s, 'es').map((c) => [c.id, c]).sort());

test('past Seen the word starts at its recall card, and no card or schedule changes', () => {
  const s = setup();
  const before = cardsJson(s);
  assert.deepEqual(kinds(s, T0), ['recognize']);
  for (const st of [2, 3]) {
    q.setWordStage(s, 'es', 'lograr', st, T0);
    assert.equal(stage(s), st);
    assert.deepEqual(kinds(s, T0), ['produce']);
    assert.equal(q.isCardResting(s, card(s, 'recognize')), true);
  }
  assert.equal(cardsJson(s), before);
});

test('a word she is learning never moves down', () => {
  const s = setup();
  q.setWordStage(s, 'es', 'lograr', 3, T0);
  const word = JSON.stringify(s.get('word:es:lograr'));
  for (const st of [1, 2]) q.setWordStage(s, 'es', 'lograr', st, T0);
  assert.equal(JSON.stringify(s.get('word:es:lograr')), word);
  assert.deepEqual([stage(s), kinds(s, T0)], [3, ['produce']]);
});

test('a word part-way through recognize is not stranded when set to Recall', () => {
  const s = setup();
  q.recordReview(s, card(s, 'recognize'), 3, T0); // started, not settled
  assert.deepEqual(kinds(s, T0 + DAY).filter((k) => k === 'produce'), []);
  q.setWordStage(s, 'es', 'lograr', 3, T0 + 1000);
  assert.deepEqual(kinds(s, T0 + DAY), ['produce']);
});

test('conjugation still unlocks for a word that skipped recognize, even with only a fill-in card', () => {
  for (const kind of ['produce', 'cloze']) {
    const s = setup(['lograr'], ['recognize']);
    const base = card(s, 'recognize');
    s.put('card:p', { ...base, id: 'p', kind });
    s.put('card:conj-es-lograr', { ...base, id: 'conj-es-lograr', kind: 'conj' });
    s.put('conjdrill:es', { lang: 'es', tenses: ['pres'] });
    q.setWordStage(s, 'es', 'lograr', 2, T0);
    q.recordReview(s, s.get('card:p'), 4, T0);
    assert.deepEqual(kinds(s, T0 + DAY), ['conj'], kind);
  }
});

test('nothing earned is lowered, and a held word can still climb', () => {
  const s = setup();
  s.update(`card:${card(s, 'produce').id}`, (c) => ({ ...c, fsrs: { ...c.fsrs, state: 'review', stability: 20, reps: 4, last: T0, due: T0 + 20 * DAY } }));
  assert.equal(q.earnedStage(s, 'es', 'lograr'), 3);
  q.setWordStage(s, 'es', 'lograr', 1, T0);
  assert.equal(stage(s), 3);
});

test('a word with nothing to practise gets one card; paused words stay paused; a known word comes back', () => {
  const s = setup(['a'], []);
  q.setWordStage(s, 'es', 'a', 3, T0);
  assert.deepEqual(q.cards(s, 'es').map((c) => c.kind), ['produce']);
  q.markKnown(s, 'es', 'a', T0);
  q.setWordStage(s, 'es', 'a', 1, T0);
  assert.equal(stage(s, 'a'), 1);
  assert.deepEqual(q.cards(s, 'es').map((c) => c.kind).sort(), ['produce', 'recognize']);

  const p = setup(['a'], ['recognize']);
  p.update(`card:${card(p, 'recognize', 'a').id}`, (c) => ({ ...c, suspended: true }));
  q.setWordStage(p, 'es', 'a', 3, T0);
  assert.equal(q.cards(p, 'es').length, 1);
  assert.deepEqual(kinds(p, T0, 'a'), []);

  const k = setup();
  q.markKnown(k, 'es', 'lograr', T0);
  assert.deepEqual(kinds(k, T0), []);
  q.setWordStage(k, 'es', 'lograr', 2, T0);
  assert.deepEqual([stage(k), kinds(k, T0)], [2, ['produce']]);
});

test('if the recall card is paused, recognize practice returns instead of the word vanishing', () => {
  const s = setup();
  q.setWordStage(s, 'es', 'lograr', 3, T0);
  s.update(`card:${card(s, 'produce').id}`, (c) => ({ ...c, suspended: true }));
  assert.deepEqual(kinds(s, T0), ['recognize']);
});

test('a stage set in Common words (stageFloor alone) leaves existing practice as it was', () => {
  const s = setup();
  s.update('word:es:lograr', (w) => ({ ...w, stageFloor: 3 }));
  assert.deepEqual(kinds(s, T0), ['recognize']);
});

test('undo puts the word and its cards back exactly', () => {
  const s = setup(['lograr'], ['recognize']);
  const word = JSON.stringify(s.get('word:es:lograr'));
  const before = cardsJson(s);
  const undo = q.withUndo(s, () => q.setWordStage(s, 'es', 'lograr', 3, T0));
  assert.equal(q.cards(s, 'es').length, 2);
  undo();
  assert.equal(JSON.stringify(s.get('word:es:lograr')), word);
  assert.equal(cardsJson(s), before);
});

test('60 days of practice: moved words all reach Recall, and other words are practised just the same', () => {
  const names = Array.from({ length: 12 }, (_, i) => `w${i}`);
  const run = (move) => {
    const s = setup(names);
    const log = [];
    for (let d = 0; d < 60; d++) {
      const day = T0 + d * DAY;
      if (move && d === 1) for (const [i, w] of ['w0', 'w1', 'w2', 'w3', 'w11'].entries()) q.setWordStage(s, 'es', w, 2 + (i % 2), day);
      for (let i = 0, c; i < 80 && (c = q.dueQueue(s, 'es', day + i * 60_000)[0]); i++) {
        q.recordReview(s, c, (d + i) % 7 === 0 ? 1 : 3, day + i * 60_000);
        log.push(`${c.wordKey}|${c.kind}`);
      }
    }
    return { s, log };
  };
  const a = run(false);
  const b = run(true);
  for (const w of names) {
    assert.ok(b.log.includes(`word:es:${w}|produce`), `${w} got recall practice`);
    assert.ok(q.earnedStage(b.s, 'es', w) >= 3, `${w} earned Recall`);
  }
  assert.ok(!b.log.includes('word:es:w11|recognize'), 'w11 skipped recognize');
  for (const w of names.slice(4, 11)) for (const k of ['recognize', 'produce']) assert.ok(a.log.includes(`word:es:${w}|${k}`) && b.log.includes(`word:es:${w}|${k}`), `${w} ${k}`);
});

test('a known word started again at Seen shows recognize, even with a missed recall card behind it', () => {
  for (const had of [['recognize', 'produce'], []]) {
    const s = setup(['lograr'], had);
    q.setWordStage(s, 'es', 'lograr', 3, T0);
    q.recordReview(s, card(s, 'produce'), 1, T0);
    q.recordReview(s, card(s, 'produce'), 3, T0 + 20 * 60_000);
    assert.equal(q.isSettled(card(s, 'produce')), false);
    q.markKnown(s, 'es', 'lograr', T0 + 30 * 60_000);
    q.setWordStage(s, 'es', 'lograr', 1, T0 + 40 * 60_000);
    const shown = [];
    for (let d = 1; d < 10; d++) for (let i = 0, c; i < 20 && (c = q.dueQueue(s, 'es', T0 + d * DAY + i * 900_000)[0]); i++) {
      shown.push(c.kind);
      q.recordReview(s, c, 3, T0 + d * DAY + i * 900_000);
    }
    assert.ok(shown.includes('recognize') && shown.includes('produce'), `had ${had.length} cards: ${shown}`);
  }
});

test('by hand a word moves to any level, both ways, and stays there until it earns more', () => {
  const hold = (s) => { for (const c of q.cards(s, 'es')) s.update(`card:${c.id}`, (x) => ({ ...x, fsrs: { ...x.fsrs, state: 'review', stability: 20, difficulty: 5, reps: 4, last: T0 - 5 * DAY, due: T0 + 15 * DAY } })); };
  for (const from of [1, 2, 3, 4, 5]) for (const to of [1, 2, 3, 4, 5]) {
    const s = setup();
    hold(s);
    q.moveWord(s, 'es', 'lograr', from, T0);
    q.moveWord(s, 'es', 'lograr', to, T0 + 1);
    assert.equal(stage(s), to, `${from} to ${to}`);
  }
  const s = setup();
  hold(s);
  q.moveWord(s, 'es', 'lograr', 2, T0);
  assert.deepEqual(kinds(s, T0), ['produce']); // back for practice today, reviews kept
  assert.equal(card(s, 'produce').fsrs.reps, 4);
  assert.equal(card(s, 'recognize').fsrs.stability, 20);
  q.recordReview(s, card(s, 'produce'), 3, T0 + 1000);
  for (let d = 1; d < 12; d++) for (const c of q.dueQueue(s, 'es', T0 + d * DAY)) q.recordReview(s, c, 3, T0 + d * DAY);
  assert.equal(stage(s), 3);
});

test('moved below Use, only diario entries written since then count', () => {
  const s = setup();
  s.put('entry:a', { id: 'a', lang: 'es', text: 'lograr', createdAt: T0 });
  assert.equal(stage(s), 4);
  const undo = q.withUndo(s, () => q.moveWord(s, 'es', 'lograr', 2, T0 + 1));
  assert.equal(stage(s), 2);
  undo();
  assert.equal(stage(s), 4);
  q.moveWord(s, 'es', 'lograr', 2, T0 + 1);
  s.put('entry:b', { id: 'b', lang: 'es', text: 'lograr', createdAt: T0 + DAY });
  assert.equal(stage(s), 4);
});

test('a new fill-in from another sentence still waits for an unsettled recall card', () => {
  const s = setup(['lograr'], ['produce']);
  q.recordReview(s, card(s, 'produce'), 3, T0);
  s.put('card:cz', { ...card(s, 'produce'), id: 'cz', kind: 'cloze', fsrs: { state: 'new', due: T0, stability: 0, difficulty: 0, reps: 0, lapses: 0, last: null } });
  assert.deepEqual(kinds(s, T0 + DAY), []);
});
