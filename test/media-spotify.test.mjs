import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMediaUrl, typeForLink, sourceIdForUrl, isSpotifyCollection, findSourceForMedia, hashId } from '../src/model/media.js';
import { normalizeArrival } from '../src/model/arrival.js';
import { captureFromSegment } from '../src/model/capture.js';

const ID = '1AbCdEfGhIjKlMnOpQrStU';
const TRACK = `https://open.spotify.com/track/${ID}`;

test('every way of writing a Spotify link gives one canonical address', () => {
  for (const raw of [TRACK, `${TRACK}?si=abc`, `${TRACK}/`, `https://open.spotify.com/intl-es/track/${ID}?si=abc`,
    `https://open.spotify.com/intl-pt-BR/track/${ID}`, `https://open.spotify.com/embed/track/${ID}?utm_source=x`, `spotify:track:${ID}`, `  spotify:track:${ID} `]) {
    assert.deepEqual(parseMediaUrl(raw), { kind: 'spotify', spotifyType: 'track', spotifyId: ID, t: null, url: TRACK }, raw);
  }
  assert.equal(parseMediaUrl(`https://open.spotify.com/embed/episode/${ID}`).url, `https://open.spotify.com/episode/${ID}`);
  for (const type of ['track', 'episode', 'album', 'playlist', 'show']) {
    const m = parseMediaUrl(`spotify:${type}:${ID}`);
    assert.equal(m.spotifyType, type);
    assert.equal(m.url, `https://open.spotify.com/${type}/${ID}`);
  }
});

test('Spotify links keep their time', () => {
  const ep = `https://open.spotify.com/episode/${ID}`;
  assert.equal(parseMediaUrl(`${ep}?si=x&t=95`).t, 95);
  assert.equal(parseMediaUrl(`${ep}?start=12`).t, 12);
  assert.equal(parseMediaUrl(`${ep}#t=1m5s`).t, 65);
  assert.equal(parseMediaUrl(`spotify:episode:${ID}?t=30`).t, 30);
  assert.equal(parseMediaUrl(`${ep}?t=95`).url, ep);
});

test('short links and other Spotify pages', () => {
  assert.deepEqual(parseMediaUrl('https://spotify.link/AbC123?si=z'), { kind: 'spotify', spotifyType: 'short', spotifyId: null, t: null, url: 'https://spotify.link/AbC123' });
  const artist = parseMediaUrl(`https://open.spotify.com/artist/${ID}`);
  assert.equal(artist.spotifyType, null);
  assert.equal(artist.url, `https://open.spotify.com/artist/${ID}`);
});

test('a saved Spotify item keeps its Library id', () => {
  const m = parseMediaUrl(TRACK);
  assert.equal('id' in m, false);
  assert.equal(sourceIdForUrl(m), 'u' + hashId(`spotify:${TRACK}`));
});

test('types and collections', () => {
  const type = (raw) => typeForLink(parseMediaUrl(raw));
  assert.equal(type(TRACK), 'song');
  for (const t of ['episode', 'show', 'album', 'playlist']) assert.equal(type(`spotify:${t}:${ID}`), 'audio');
  assert.equal(type('https://spotify.link/AbC123'), 'audio');
  assert.equal(type('https://youtu.be/abc123XYZ'), 'video');
  assert.equal(type('https://www.netflix.com/watch/123'), 'video');
  assert.equal(type('https://www.instagram.com/reel/Cx1_ab/'), 'social');
  assert.equal(type('https://example.org/a'), 'article');
  assert.equal(typeForLink(null), 'other');
  assert.deepEqual(['track', 'episode', 'album', 'playlist', 'show'].map((t) => isSpotifyCollection(parseMediaUrl(`spotify:${t}:${ID}`))), [false, false, true, true, true]);
  assert.equal(isSpotifyCollection(null), false);
  assert.equal(isSpotifyCollection(parseMediaUrl('https://example.org/album/1')), false);
});

const oldUrl = `https://open.spotify.com/intl-es/track/${ID}`;
const legacy = { id: 'u' + hashId(`spotify:${oldUrl}`), url: oldUrl };

test('findSourceForMedia: the exact id first, then an old address for the same thing', () => {
  const m = parseMediaUrl(TRACK);
  const exact = { id: sourceIdForUrl(m), url: TRACK };
  assert.notEqual(legacy.id, exact.id);
  assert.equal(findSourceForMedia([legacy, exact], m), exact);
  assert.equal(findSourceForMedia([{ id: 'a' }, { id: 'b', url: 'nope' }, legacy], m), legacy);
  assert.equal(findSourceForMedia([legacy], parseMediaUrl('spotify:track:other')), null);
  assert.equal(findSourceForMedia([legacy], null), null);
  assert.equal(findSourceForMedia([], m), null);
  const link = 'https://spotify.link/AbC123';
  const short = { id: 'u' + hashId(link), url: link }; // saved back when it counted as a web page
  assert.equal(findSourceForMedia([short], parseMediaUrl(link)), short);
});

test('an arrival reuses the item findSource gives it', () => {
  const raw = { id: 'x', lang: 'es', heard: 'la luna canta', word: 'luna', url: `${TRACK}?si=1` };
  const opts = { lemmatize: (w) => w, langs: ['es'], fallbackLang: 'es', now: 1 };
  const found = normalizeArrival(raw, { ...opts, findSource: (m) => findSourceForMedia([legacy], m) });
  assert.equal(found.capture.sourceId, legacy.id);
  assert.equal(found.source.id, legacy.id);
  const plain = normalizeArrival(raw, opts);
  assert.equal(plain.capture.sourceId, sourceIdForUrl(parseMediaUrl(TRACK)));
  assert.equal(plain.source.type, 'song');
  assert.deepEqual(normalizeArrival(raw, { ...opts, findSource: () => null }), plain);
  let asked = false;
  normalizeArrival({ ...raw, url: null }, { ...opts, findSource: () => { asked = true; } });
  assert.equal(asked, false, 'no link, nothing to look for');
});

test('a capture keeps its timeline only when given one', () => {
  const base = { id: 'c', lang: 'es', sourceId: 's', segments: [{ t: 3, end: 5, text: 'La luna canta.' }], segIndex: 0, start: 3, end: 7, lemma: 'luna', now: 1 };
  assert.equal('timeline' in captureFromSegment(base), false);
  assert.equal(captureFromSegment({ ...base, timeline: 'rss' }).timeline, 'rss');
});
