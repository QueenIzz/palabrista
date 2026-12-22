// Two devices and a fake server that behaves like the Supabase table: per-key rows, a stale
// update is ignored (the LWW trigger), and every accepted write gets a new server time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryBackend } from '../src/data/store.js';
import { syncOnce, pendingCount, safeSignOut } from '../src/sync/engine.js';
import { mergeRecord } from '../src/sync/merge.js';

function fakeServer() {
  const rows = new Map();
  let clock = Date.UTC(2026, 0, 1);
  return {
    rows,
    remote: {
      async upsert(batch) {
        for (const r of batch) {
          const old = rows.get(r.key);
          if (old && Date.parse(r.mtime) < Date.parse(old.mtime)) continue;
          rows.set(r.key, { ...structuredClone(r), server_ts: new Date(++clock).toISOString() });
        }
      },
      async pull(since) {
        return [...rows.values()].filter((r) => r.server_ts > since).sort((a, b) => a.server_ts.localeCompare(b.server_ts)).map((r) => structuredClone(r));
      },
    },
  };
}

function device(name, start) {
  let t = start;
  const backend = memoryBackend();
  const store = createStore({ backend, deviceId: name, now: () => (t += 1000) });
  return { store, backend, tick: (ms) => (t += ms), now: () => t };
}

test('an edit on one device shows up on the other', async () => {
  const srv = fakeServer();
  const a = device('a', 1e12);
  const b = device('b', 1e12);
  a.store.put('lang:es', { id: 'es', name: 'Español' });
  a.store.put('capture:c1', { id: 'c1', text: 'posada', sentence: 'Hacemos una posada.' });
  await syncOnce(a.store, srv.remote, a.now);
  assert.equal(pendingCount(a.store), 0);
  await syncOnce(b.store, srv.remote, b.now);
  assert.equal(b.store.get('capture:c1').text, 'posada');
  assert.equal(b.store.list('lang:').length, 1);
});

test('both devices edit different fields of the same record offline: both edits survive', async () => {
  const srv = fakeServer();
  const a = device('a', 1e12);
  const b = device('b', 1e12);
  a.store.put('word:es:posada', { lemma: 'posada', meaning: '', notes: '' });
  await syncOnce(a.store, srv.remote, a.now);
  await syncOnce(b.store, srv.remote, b.now);

  a.store.update('word:es:posada', (w) => ({ ...w, meaning: 'Christmas party' }));
  b.tick(5000);
  b.store.update('word:es:posada', (w) => ({ ...w, notes: 'Mexico, 16–24 Dec' }));
  await syncOnce(a.store, srv.remote, a.now);
  await syncOnce(b.store, srv.remote, b.now);
  await syncOnce(a.store, srv.remote, a.now);

  for (const d of [a, b]) assert.deepEqual(d.store.get('word:es:posada'), { lemma: 'posada', meaning: 'Christmas party', notes: 'Mexico, 16–24 Dec' });
});

test('a card reviewed on both devices keeps the later review whole', () => {
  const base = { id: 'k', kind: 'cloze', fsrs: { reps: 1, last: 100, stability: 3, due: 500 } };
  const phone = { ...base, fsrs: { reps: 2, last: 300, stability: 9, due: 900 } };
  const laptop = { ...base, suspended: true, fsrs: { reps: 2, last: 200, stability: 2, due: 210 } };
  const m = mergeRecord('card:k', base, laptop, phone, true);
  assert.deepEqual(m.fsrs, phone.fsrs);
  assert.equal(m.suspended, true);
});

test('deletes travel as tombstones', async () => {
  const srv = fakeServer();
  const a = device('a', 1e12);
  const b = device('b', 1e12);
  a.store.put('mistake:m1', { wrong: 'Soy aburrida', right: 'Estoy aburrida' });
  await syncOnce(a.store, srv.remote, a.now);
  await syncOnce(b.store, srv.remote, b.now);
  b.store.remove('mistake:m1');
  await syncOnce(b.store, srv.remote, b.now);
  await syncOnce(a.store, srv.remote, a.now);
  assert.equal(a.store.get('mistake:m1'), undefined);
  assert.equal(srv.rows.get('mistake:m1').deleted, true);
});

test('a stale upload from a device that was offline does not win', async () => {
  const srv = fakeServer();
  const a = device('a', 1e12);
  const b = device('b', 2e12); // b's clock is far ahead: its edit is newer
  a.store.put('source:s1', { title: 'Old title' });
  await syncOnce(a.store, srv.remote, a.now);
  await syncOnce(b.store, srv.remote, b.now);
  b.store.update('source:s1', (s) => ({ ...s, title: 'Valeria' }));
  await syncOnce(b.store, srv.remote, b.now);
  // a edits the same field later in its own (slow) clock, then syncs: merge prefers the newer edit
  a.store.update('source:s1', (s) => ({ ...s, title: 'Valeria S1' }));
  await syncOnce(a.store, srv.remote, a.now);
  await syncOnce(b.store, srv.remote, b.now);
  assert.equal(a.store.get('source:s1').title, b.store.get('source:s1').title);
  assert.equal(b.store.get('source:s1').title, 'Valeria');
});

test('the store comes back from its backend after a reload, with what was not yet synced', async () => {
  const backend = memoryBackend();
  const s1 = createStore({ backend, deviceId: 'x' });
  s1.put('entry:e1', { text: 'Una vez, a las tres de la madrugada…' });
  await s1.flush();
  const s2 = createStore({ backend });
  await s2.load();
  assert.equal(s2.get('entry:e1').text, 'Una vez, a las tres de la madrugada…');
  assert.equal(s2.meta.deviceId, 'x');
  assert.equal(pendingCount(s2), 1);
});

test('forget drops what this device has, without deleting anything from the account', async () => {
  const backend = memoryBackend();
  const s1 = createStore({ backend, deviceId: 'x' });
  s1.put('lang:es', { id: 'es', name: 'Español' });
  s1.put('word:es:tener', { lemma: 'tener' });
  await s1.flush();
  s1.forget();
  await s1.flush();
  assert.equal(s1.keys().length, 0);
  assert.equal(pendingCount(s1), 0); // no tombstones to push
  const s2 = createStore({ backend });
  await s2.load();
  assert.equal(s2.keys().length, 0);
  assert.equal(s2.meta.deviceId, 'x');
});

test('a goal ticked on one device is ticked on the other, and unticking comes back', async () => {
  const srv = fakeServer();
  const a = device('a', 1e12);
  const b = device('b', 1e12);
  const g = { id: 'es-b2.reading.0', lang: 'es', kind: 'can-do', builtin: 'b2.reading.0', text: 'Read a news article', done: false, createdAt: 0 };
  a.store.put(`goal:${g.id}`, { ...g, done: true, doneAt: a.now(), note: 'El País' });
  await syncOnce(a.store, srv.remote, a.now);
  await syncOnce(b.store, srv.remote, b.now);
  assert.equal(b.store.get(`goal:${g.id}`).done, true);
  b.tick(5000);
  b.store.put(`goal:${g.id}`, { ...b.store.get(`goal:${g.id}`), done: false, doneAt: null });
  await syncOnce(b.store, srv.remote, b.now);
  await syncOnce(a.store, srv.remote, a.now);
  assert.equal(a.store.get(`goal:${g.id}`).done, false);
});

test('mergeRecord preserves explicit null clears when base is undefined', () => {
  const local = { lemma: 'casa', knownAt: null, priority: null, meaning: 'house' };
  const remote = { lemma: 'casa', knownAt: 12345, priority: 'first', meaning: 'house' };
  const merged = mergeRecord('word:es:casa', undefined, local, remote, true);
  assert.equal(merged.knownAt, null);
  assert.equal(merged.priority, null);
});

test('store.flush keeps pending writes if backend.save fails and persists on retry', async () => {
  const real = memoryBackend();
  let fail = true;
  const flaky = {
    load: () => real.load(),
    save: async (changed, meta) => {
      if (fail) throw new Error('IDB quota error');
      return real.save(changed, meta);
    },
  };
  const s1 = createStore({ backend: flaky, deviceId: 'x' });
  s1.put('word:es:sol', { lemma: 'sol' });
  await assert.rejects(s1.flush(), /IDB quota error/);
  fail = false;
  await s1.flush();
  const s2 = createStore({ backend: real });
  await s2.load();
  assert.equal(s2.get('word:es:sol')?.lemma, 'sol');
});

test('safeSignOut preserves dirty local records if sync fails, and clears once synced or forced', async () => {
  const s = createStore({ backend: memoryBackend(), deviceId: 'dev1' });
  s.put('word:es:luna', { lemma: 'luna', meaning: 'moon' });
  let signedOut = 0;
  let clearedBlobs = 0;

  // Offline / failed sync: must refuse to wipe dirty records
  const r1 = await safeSignOut({
    store: s,
    sync: async () => { /* run() catches internally and leaves records dirty */ },
    signOutRemote: async () => { signedOut++; },
    clearLocalBlobs: async () => { clearedBlobs++; },
  });
  assert.deepEqual(r1, { ok: false, unsynced: 1 });
  assert.equal(signedOut, 0);
  assert.equal(clearedBlobs, 0);
  assert.equal(s.get('word:es:luna')?.meaning, 'moon');

  // Explicit force: signs out and clears local records & blobs
  const r2 = await safeSignOut({
    store: s,
    sync: async () => {},
    signOutRemote: async () => { signedOut++; },
    clearLocalBlobs: async () => { clearedBlobs++; },
    force: true,
  });
  assert.deepEqual(r2, { ok: true, unsynced: 0 });
  assert.equal(signedOut, 1);
  assert.equal(clearedBlobs, 1);
  assert.equal(s.get('word:es:luna'), undefined);
});
