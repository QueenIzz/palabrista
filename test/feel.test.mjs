import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pentatonicHz, soundsEnabled, isReducedMotion, tap, flip, grade, check, stageUp, complete, animateCount } from '../src/app/feel.js';
import { createStore } from '../src/data/store.js';

test('pentatonicHz rises along a warm pentatonic scale and caps softly at E5', () => {
  assert.equal(pentatonicHz(0), 392.0);
  assert.equal(pentatonicHz(1), 440.0);
  assert.equal(pentatonicHz(2), 493.88);
  assert.equal(pentatonicHz(3), 587.33);
  assert.equal(pentatonicHz(4), 659.25);
  assert.equal(pentatonicHz(99), 659.25);
  assert.equal(pentatonicHz(-3), 392.0);
});

test('soundsEnabled defaults to true and respects settings.sounds === false on both store and object', () => {
  assert.equal(soundsEnabled(null), true);
  assert.equal(soundsEnabled({}), true);
  assert.equal(soundsEnabled({ sounds: true }), true);
  assert.equal(soundsEnabled({ sounds: false }), false);

  const store = createStore();
  assert.equal(soundsEnabled(store), true);
  store.put('settings', { sounds: false });
  assert.equal(soundsEnabled(store), false);
  store.put('settings', { sounds: true });
  assert.equal(soundsEnabled(store), true);
});

test('tactile feedback helpers degrade gracefully without Web Audio / DOM (Node environment)', () => {
  const store = createStore();
  assert.equal(isReducedMotion(), false);
  assert.doesNotThrow(() => {
    tap(store);
    flip(store);
    grade(store, 1, 0);
    grade(store, 2, 0);
    grade(store, 3, 2);
    grade(store, 4, 5);
    check(store);
    stageUp(store);
    complete(store);
  });
  const el = { textContent: '' };
  animateCount(el, 87, { suffix: '%' });
  assert.equal(el.textContent, '87%');
});
