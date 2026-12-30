// Songs and podcasts in the Library: a re-shared Spotify link finds the item already saved for it,
// and a saved moment is only a listening clip on the recording it came from.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/data/store.js';
import * as q from '../src/data/queries.js';
import { hashId, parseMediaUrl, sourceIdForUrl } from '../src/model/media.js';
import { canClipCapture, playableOf } from '../src/model/playable.js';
import { captureFromSegment, defaultPracticeKinds } from '../src/model/capture.js';
import { transcriptFromLrclib } from '../src/model/lyrics.js';

const T0 = Date.UTC(2026, 11, 30, 15);
const TRACK = '4uLU6hMCjMI75M1A2tKUQC';
const URL_NOW = `https://open.spotify.com/track/${TRACK}`;
const URL_OLD = `https://open.spotify.com/intl-es/track/${TRACK}`;
const OLD_ID = 'u' + hashId(`spotify:${URL_OLD}`); // the id it got before links were normalized

function setup() {
  let t = T0;
  const store = createStore({ deviceId: 'test', now: () => t++ });
  store.put('lang:es', { id: 'es', name: 'Español', code: 'es', createdAt: 1 });
  return store;
}
const share = (store, id, url) => store.put(`capture:${id}`, { id, arrived: true, lang: 'es', heard: 'Vamos a la playa', word: 'playa', url, createdAt: T0 });

test('re-sharing a song reuses the item saved under its old /intl-xx/ address', () => {
  for (const url of [URL_NOW, URL_OLD, `${URL_NOW}?si=abc`]) {
    const store = setup();
    store.put(`source:${OLD_ID}`, { id: OLD_ID, lang: 'es', type: 'audio', title: 'La playa', url: URL_OLD, status: 'using', createdAt: T0 });
    share(store, 'c1', url);
    assert.equal(q.fileArrivals(store, T0), 1);
    assert.equal(store.get('capture:c1').sourceId, OLD_ID, url);
    assert.deepEqual(store.list('source:').map((s) => s.id), [OLD_ID]);
    assert.equal(store.get(`source:${OLD_ID}`).title, 'La playa', 'her item is untouched');
  }
});

test('a new song becomes one item, even shared twice at once', () => {
  const store = setup();
  share(store, 'c1', URL_OLD);
  share(store, 'c2', URL_NOW);
  assert.equal(q.fileArrivals(store, T0), 2);
  const [src, ...rest] = store.list('source:');
  assert.equal(rest.length, 0);
  assert.equal(src.id, sourceIdForUrl(parseMediaUrl(URL_NOW)));
  assert.equal(src.type, 'song');
  assert.equal(store.get('capture:c1').sourceId, store.get('capture:c2').sourceId);
});

test("another language's item is not borrowed", () => {
  const store = setup();
  store.put(`source:${OLD_ID}`, { id: OLD_ID, lang: 'asl', type: 'audio', title: 'x', url: URL_OLD, createdAt: T0 });
  share(store, 'c1', URL_NOW);
  q.fileArrivals(store, T0);
  assert.notEqual(store.get('capture:c1').sourceId, OLD_ID);
});

test('a word from a song: its line and time are kept, but it never becomes a listening clip', () => {
  const song = { id: 's1', type: 'song', url: URL_NOW };
  const tr = transcriptFromLrclib({ syncedLyrics: '[00:12.00] Vamos a la playa\n[00:15.00] Hace calor', duration: 200 }, { sourceId: 's1', now: T0 });
  const cap = captureFromSegment({ id: 'c1', lang: 'es', sourceId: 's1', segments: tr.segments, segIndex: 0, start: 11, end: 16, lemma: 'playa', timeline: playableOf(song).timeline, now: T0 });
  assert.equal(cap.text, 'playa');
  assert.equal(cap.t, 12);
  assert.equal(cap.timeline, 'spotify');
  assert.equal(canClipCapture(cap, song, tr), false);
  const kinds = defaultPracticeKinds({ hasSentence: true, hasTime: canClipCapture(cap, song, tr), prefs: { listen: true } });
  assert.ok(!kinds.includes('listen') && kinds.includes('cloze'));
});

test('a podcast clip plays from its own audio, unless the audio went away or was cut differently', () => {
  const pod = { id: 's2', type: 'audio', url: 'https://open.spotify.com/episode/512ojhOuo1ktJprKbVcKyQ', rss: { audioUrl: 'https://cdn.example.com/a.mp3', durationSec: 1800 } };
  const cap = { t: 40, timeline: 'rss' };
  assert.equal(canClipCapture(cap, pod, { audioDurationSec: 1800, addedAt: 1 }), true);
  assert.equal(canClipCapture(cap, pod, { audioDurationSec: 1750, addedAt: 1 }), false, 'another cut');
  assert.equal(canClipCapture(cap, { ...pod, rss: null }), false, 'only the Spotify player is left');
  assert.equal(canClipCapture({ t: 40, timeline: 'spotify' }, pod), false, 'a Spotify time on the RSS audio');
});

test('YouTube clips work as before, with or without a timeline', () => {
  const video = { id: 's3', type: 'video', youtubeId: 'dQw4w9WgXcQ' };
  assert.equal(canClipCapture({ t: 5 }, video), true);
  assert.equal(canClipCapture({ t: 5, timeline: 'youtube' }, video), true);
  assert.equal(canClipCapture({ t: null }, video), false);
  assert.equal(canClipCapture({ t: 5 }, { id: 's4', type: 'show' }), false, 'nothing to play it on');
  assert.equal(canClipCapture({ t: 5 }, null), false);
});
