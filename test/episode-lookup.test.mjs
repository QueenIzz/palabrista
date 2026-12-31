// Naming the podcast of each search result without tripping Spotify's limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEpisodeLookup } from '../src/app/episodeLookup.js';
import { episodeDate } from '../src/model/podcast.js';

const tick = () => new Promise((r) => setTimeout(r, 2));
const ids = (n) => Array.from({ length: n }, (_, i) => `e${i}`);

test('two at a time, each asked once, and kept', async () => {
  let now = 0, most = 0;
  const asked = [];
  const look = createEpisodeLookup(async (id) => { asked.push(id); most = Math.max(most, ++now); await tick(); now--; return { id }; }, { gapMs: 0 });
  const seen = [];
  await look.fill(ids(10), { onEach: (x) => seen.push(x.id) });
  await look.fill(ids(10));
  assert.equal(most, 2);
  assert.deepEqual(asked, ids(10));
  assert.equal(seen.length, 10);
  assert.equal(look.peek('e3').id, 'e3');
});

test('a rate limit stops the rest until the break is over', async () => {
  let clock = 0;
  const asked = [];
  const look = createEpisodeLookup(async (id) => {
    asked.push(id);
    if (id === 'e2') throw Object.assign(new Error('slow down'), { code: 'rate_limited', retryAfterSec: 30 });
    return { id };
  }, { atOnce: 1, gapMs: 0, now: () => clock });
  await look.fill(ids(10));
  assert.deepEqual(asked, ['e0', 'e1', 'e2']);
  await look.fill(ids(10));
  assert.equal(asked.length, 3, 'still resting');
  clock = 30_000;
  await look.fill(ids(5));
  assert.deepEqual(asked.slice(3), ['e3', 'e4'], 'the one that failed is not retried by itself');
});

test('stops when she has moved on, and + Add shares a request already on its way', async () => {
  let live = true;
  const asked = [];
  const look = createEpisodeLookup(async (id) => { asked.push(id); await tick(); return { id }; }, { atOnce: 1, gapMs: 0 });
  const filling = look.fill(ids(10), { live: () => live });
  await Promise.resolve();
  const added = look.get('e0');
  live = false;
  assert.equal((await added).id, 'e0');
  await filling;
  assert.deepEqual(asked, ['e0']);
});

test('episodeDate: day and month, the year only when it is another one, nothing for a bare year', () => {
  const now = new Date(2026, 11, 30);
  assert.match(episodeDate('2026-12-29', now), /29/);
  assert.doesNotMatch(episodeDate('2026-12-29', now), /2026/);
  assert.match(episodeDate('2024-03-05', now), /2024/);
  for (const x of ['2024', '2024-03', '', null, undefined]) assert.equal(episodeDate(x, now), '');
});
