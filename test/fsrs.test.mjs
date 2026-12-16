import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSchedule, schedule, review, retrievability, intervalDays, whenLabel, forgetting } from '../src/model/fsrs.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 16, 9);
const days = (c, now) => Math.round((c.due - now) / DAY);

test('recall is 90% when the elapsed time equals stability', () => {
  assert.ok(Math.abs(forgetting(10, 10) - 0.9) < 1e-9);
  assert.equal(intervalDays(10), 10);
  assert.equal(intervalDays(0.2), 1);
});

test('a new card: Again and Hard stay today, Good and Easy go to days, in order', () => {
  const s = schedule(newSchedule(T0), T0);
  assert.equal(s[1].state, 'learning');
  assert.equal(s[1].due - T0, 60_000);
  assert.equal(s[2].due - T0, 6 * 60_000);
  assert.equal(s[3].state, 'review');
  assert.equal(days(s[3], T0), 3);
  assert.equal(days(s[4], T0), 16);
});

test('Good again and again: intervals grow', () => {
  let c = review(newSchedule(T0), 3, T0);
  let now = T0;
  const seen = [];
  for (let i = 0; i < 5; i++) {
    now = c.due;
    c = review(c, 3, now);
    seen.push(days(c, now));
  }
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] > seen[i - 1], `intervals ${seen}`);
  assert.equal(c.reps, 6);
});

test('forgetting a review card: relearning in 10 min, lower stability, a lapse', () => {
  let c = review(newSchedule(T0), 3, T0);
  const now = c.due + 2 * DAY;
  const r = retrievability(c, now);
  assert.ok(r < 0.9 && r > 0.5);
  const lapsed = review(c, 1, now);
  assert.equal(lapsed.state, 'relearning');
  assert.equal(lapsed.due - now, 10 * 60_000);
  assert.equal(lapsed.lapses, 1);
  assert.ok(lapsed.stability < c.stability);
  const back = review(lapsed, 3, lapsed.due);
  assert.equal(back.state, 'review');
  assert.ok(days(back, lapsed.due) >= 1);
});

test('buttons stay in order for a review card', () => {
  let c = review(newSchedule(T0), 3, T0);
  const now = c.due;
  const s = schedule(c, now);
  assert.ok(days(s[2], now) <= days(s[3], now));
  assert.ok(days(s[3], now) < days(s[4], now));
  assert.ok(s[3].difficulty < s[2].difficulty);
});

test('labels', () => {
  assert.equal(whenLabel(T0 + 20_000, T0), '< 1 min');
  assert.equal(whenLabel(T0 + 6 * 60_000, T0), '6 min');
  assert.equal(whenLabel(T0 + DAY, T0), '1 day');
  assert.equal(whenLabel(T0 + 6 * DAY, T0), '6 days');
  assert.equal(whenLabel(T0 + 14 * DAY, T0), '2 wks');
});
