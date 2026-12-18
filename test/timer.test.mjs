// Time that counts itself: the timer saves as it goes (every minute, on hide), seconds carry over
// between saves, and the Start timer on a Library item survives a reload. A fake page stands in
// for the browser (document, events, localStorage); time is node's mock clock.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/data/store.js';
import * as q from '../src/data/queries.js';

const listeners = new Map();
const on = (t, f) => listeners.set(t, [...(listeners.get(t) || []), f]);
const off = (t, f) => listeners.set(t, (listeners.get(t) || []).filter((x) => x !== f));
const fire = (t) => (listeners.get(t) || []).forEach((f) => f());
const ls = new Map();
globalThis.document = { visibilityState: 'visible', addEventListener: on, removeEventListener: off };
globalThis.addEventListener = on;
globalThis.removeEventListener = off;
globalThis.localStorage = { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };

mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.UTC(2026, 11, 18, 15) });
const timer = await import('../src/app/timer.js');

const setup = () => { const s = createStore(); s.put('lang:es', { id: 'es', name: 'Español', code: 'es' }); return s; };
const logged = (s) => s.list('time:').reduce((a, t) => a + t.minutes, 0);

test('short visits add up instead of vanishing', () => {
  const s = setup();
  const carry = new Map();
  for (let i = 0; i < 3; i++) q.logAutoTime(s, 'es', 'Review', 25, { carry });
  assert.equal(logged(s), 1, '75 s of short visits = 1 minute');
  assert.equal(carry.get('es|Review|'), 15);
});

test('saves every minute and on hide, once each, with nothing lost or doubled', () => {
  const s = setup();
  const carry = new Map();
  const clock = timer.activeTimer(() => true, (sec) => { q.logAutoTime(s, 'es', 'Writing', sec, { carry }); });
  mock.timers.tick(60_000);
  assert.equal(logged(s), 1, 'a minute in, a minute logged');
  mock.timers.tick(45_000);
  document.visibilityState = 'hidden';
  fire('visibilitychange');
  fire('pagehide');
  assert.equal(carry.get('es|Writing|'), 45, 'the 45 s since are saved on hide, once');
  mock.timers.tick(10 * 60_000);
  assert.equal(logged(s), 1, 'nothing counts while hidden');
  document.visibilityState = 'visible';
  mock.timers.tick(15_000);
  clock.stop();
  assert.equal(logged(s), 2, '45 s + 15 s on stop = the second minute');
  assert.equal(carry.get('es|Writing|'), 0);
});

test('save can wait: review keeps its seconds until it knows the language', () => {
  const s = setup();
  let lang = null;
  const clock = timer.activeTimer(() => true, (sec) => { if (!lang) return false; q.logAutoTime(s, lang, 'Review', sec, { carry: new Map() }); });
  mock.timers.tick(60_000);
  assert.equal(logged(s), 0);
  lang = 'es';
  mock.timers.tick(60_000);
  assert.equal(logged(s), 2, 'both minutes, none lost');
  clock.stop();
});

test('the Start timer survives a reload and counts while the phone is locked', async () => {
  timer.startSourceTimer({ sid: 's1', lang: 'es', activity: 'Watching' });
  mock.timers.tick(25 * 60_000);
  const again = await import(`../src/app/timer.js?reload=${Date.now()}`);
  assert.equal(again.sourceTimer().sid, 's1');
  const done = again.stopSourceTimer();
  assert.equal(Math.round(done.seconds), 25 * 60);
  assert.equal(again.sourceTimer(), null);
});
