// Device voice (Web Speech API) fixes for iPhone Safari: never cancel when idle, wait for
// voiceschanged when voices start empty, pick by language prefix, and surface failures cleanly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickVoice, speakWith, SILENT_HINT } from '../src/model/speech.js';

class FakeUtterance {
  constructor(text) {
    this.text = text;
    this.lang = '';
    this.voice = null;
    this.rate = 1;
    this.onerror = null;
  }
}

function fakeSynth({ voices = [], speaking = false, pending = false, paused = false } = {}) {
  const listeners = new Map();
  const s = {
    speaking,
    pending,
    paused,
    canceled: 0,
    resumed: 0,
    spoken: [],
    _voices: voices,
    getVoices() { return this._voices; },
    cancel() { this.canceled++; },
    resume() { this.resumed++; this.paused = false; },
    speak(u) { this.spoken.push(u); },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
    emit(type) { for (const fn of [...(listeners.get(type) || [])]) fn(); },
    listenerCount(type) { return listeners.get(type)?.size || 0; },
  };
  return s;
}

test('pickVoice matches exact locale, then language prefix (including iOS underscore locales)', () => {
  const voices = [
    { name: 'English', lang: 'en-US' },
    { name: 'Paulina', lang: 'es_MX' },
    { name: 'Monica', lang: 'es-ES' },
  ];
  assert.equal(pickVoice(voices, 'es-ES')?.name, 'Monica');
  assert.equal(pickVoice(voices, 'es-MX')?.name, 'Paulina');
  assert.equal(pickVoice(voices, 'es')?.name, 'Paulina');
  assert.equal(pickVoice(voices, 'fr'), null);
});

test('speakWith does not cancel when idle, and speaks synchronously when voices are ready', () => {
  const synth = fakeSynth({ voices: [{ name: 'Paulina', lang: 'es-MX' }] });
  const ok = speakWith(synth, FakeUtterance, 'aprovechar', { id: 'es', code: 'es' });
  assert.equal(ok, true);
  assert.equal(synth.canceled, 0);
  assert.equal(synth.spoken.length, 1);
  assert.equal(synth.spoken[0].voice?.name, 'Paulina');
  assert.equal(synth.spoken[0].lang, 'es');
});

test('speakWith cancels only when already speaking or pending, and resumes if paused', () => {
  const synth = fakeSynth({ voices: [{ name: 'Monica', lang: 'es-ES' }], speaking: true, paused: true });
  speakWith(synth, FakeUtterance, 'madrugada', { id: 'es', code: 'es' });
  assert.equal(synth.canceled, 1);
  assert.equal(synth.resumed, 1);
  assert.equal(synth.spoken.length, 1);
});

test('speakWith waits for voiceschanged when getVoices() starts empty, then cleans up listener', async () => {
  const synth = fakeSynth({ voices: [] });
  speakWith(synth, FakeUtterance, 'lluvia', { id: 'es', code: 'es' }, { timeoutMs: 200 });
  assert.equal(synth.spoken.length, 0);
  assert.equal(synth.listenerCount('voiceschanged'), 1);

  synth._voices = [{ name: 'Paulina', lang: 'es-MX' }];
  synth.emit('voiceschanged');
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(synth.spoken.length, 1);
  assert.equal(synth.spoken[0].voice?.name, 'Paulina');
  assert.equal(synth.listenerCount('voiceschanged'), 0);
});

test('speakWith still speaks after the timeout if voices stay empty', async () => {
  const synth = fakeSynth({ voices: [] });
  speakWith(synth, FakeUtterance, 'lluvia', { id: 'es', code: 'es' }, { timeoutMs: 30 });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(synth.spoken.length, 1);
  assert.equal(synth.spoken[0].lang, 'es');
  assert.equal(synth.spoken[0].voice, null);
});

test('speakWith reports real voice errors with silent-switch hint, ignoring canceled/interrupted', () => {
  const synth = fakeSynth({ voices: [{ name: 'Paulina', lang: 'es-MX' }] });
  const errors = [];
  speakWith(synth, FakeUtterance, 'hola', { id: 'es', code: 'es' }, { onError: (m, e) => errors.push([m, e]) });
  const u = synth.spoken[0];
  u.onerror({ error: 'canceled' });
  u.onerror({ error: 'interrupted' });
  assert.equal(errors.length, 0);
  u.onerror({ error: 'not-allowed' });
  assert.equal(errors.length, 1);
  assert.equal(errors[0][0], SILENT_HINT);
  assert.match(SILENT_HINT, /silent switch/i);
});

test('speakWith skips signed languages', () => {
  const synth = fakeSynth({ voices: [{ name: 'English', lang: 'en-US' }] });
  assert.equal(speakWith(synth, FakeUtterance, 'FINISH', { id: 'asl', code: 'ase', signed: true }), false);
  assert.equal(synth.spoken.length, 0);
});
