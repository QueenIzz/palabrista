// Spanish only for now (why: src/model/features.js): other languages are hidden, never lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/data/store.js';
import * as q from '../src/data/queries.js';
import { newSchedule } from '../src/model/fsrs.js';
import { syncOnce } from '../src/sync/engine.js';

const T0 = Date.UTC(2026, 11, 23, 15);
const make = () => { let t = T0; return createStore({ deviceId: 'test', now: () => t++ }); };
function both() {
  const store = make();
  store.put('lang:asl', { id: 'asl', name: 'ASL', code: 'ase', signed: true, order: 0, createdAt: 1 });
  store.put('lang:es', { id: 'es', name: 'Español', code: 'es', order: 1, createdAt: 2 });
  return store;
}

test('only Spanish is listed; the switch off lists everything', () => {
  const store = both();
  assert.deepEqual(q.langs(store).map((l) => l.id), ['es']);
  assert.deepEqual(q.langs(store, null).map((l) => l.id), ['asl', 'es']);
  assert.deepEqual(q.allLangs(store).map((l) => l.id), ['asl', 'es']);
});

test('Spanish is found by its code when its id is a random one, and never made twice', () => {
  const store = make();
  store.put('lang:abc123', { id: 'abc123', name: 'Spanish', code: 'es-MX', createdAt: 1 });
  assert.equal(q.langs(store)[0].id, 'abc123');
  assert.equal(q.ensureOnlyLang(store), false);
  assert.equal(store.has('lang:es'), false);
});

test('mixed review leaves hidden languages out', () => {
  const store = both();
  for (const lang of ['es', 'asl']) {
    store.put(`word:${lang}:agua`, { lang, lemma: 'agua', meaning: 'water', createdAt: T0 });
    store.put(`card:${lang}1`, { id: `${lang}1`, lang, kind: lang === 'es' ? 'recognize' : 'sign-recognize', wordKey: `word:${lang}:agua`, fsrs: newSchedule(T0), createdAt: T0 });
  }
  assert.deepEqual(q.dueQueue(store, null, T0 + 1000).map((c) => c.lang), ['es']);
});

test('captures for a hidden language wait untouched, then file once it is back', () => {
  const store = both();
  const raw = { id: 'x1', arrived: true, lang: 'asl', heard: 'FINISH', word: 'finish', createdAt: T0 };
  store.put('capture:x1', raw);
  store.put('capture:x2', { id: 'x2', arrived: true, lang: 'es', heard: 'de madrugada', word: 'madrugada', createdAt: T0 });
  assert.equal(q.fileArrivals(store, T0), 1);
  assert.deepEqual(store.get('capture:x1'), raw);
  assert.equal(q.fileArrivals(store, T0, null), 1);
  assert.equal(store.get('capture:x1').lang, 'asl');
});

test('an ASL capture waits even when there is no ASL language record', () => {
  const store = make();
  q.ensureOnlyLang(store, T0);
  store.put('capture:x1', { id: 'x1', arrived: true, lang: 'asl', heard: 'FINISH', word: 'finish', createdAt: T0 });
  assert.equal(q.fileArrivals(store, T0), 0);
});

test('a Spanish record the app made never overwrites the account copy on a first sync', async () => {
  const account = { id: 'es', name: 'Español', code: 'es', goal: 'Watch Valeria', levels: { listening: 'B2' }, createdAt: 5 };
  const rows = [{ key: 'lang:es', value: account, deleted: false, mtime: new Date(T0 - 1e6).toISOString(), server_ts: new Date(T0).toISOString() }];
  const sent = [];
  const store = make();
  assert.equal(q.ensureOnlyLang(store, T0), true);
  await syncOnce(store, { pull: async () => rows, upsert: async (r) => sent.push(...r) }, () => T0 + 5000);
  const got = store.get('lang:es');
  assert.equal(got.goal, 'Watch Valeria');
  assert.deepEqual(got.levels, { listening: 'B2' });
  assert.equal(got.createdAt, 5);
});
