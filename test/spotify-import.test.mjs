// Import from Spotify: a song or episode becomes one Library item, and adding something she already
// has (even under an old /intl-xx/ address) never loses what she did with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSourceForMedia, hashId, parseMediaUrl, sourceFromSpotifyItem, sourceIdForUrl } from '../src/model/media.js';
import { normalizeSpotifyItem } from '../src/app/spotifyAuth.js';

const NOW = Date.UTC(2026, 11, 30, 15);
const TRACK = '4uLU6hMCjMI75M1A2tKUQC';
const EPISODE = '512ojhOuo1ktJprKbVcKyQ';
const TRACK_URL = `https://open.spotify.com/track/${TRACK}`;
const EPISODE_URL = `https://open.spotify.com/episode/${EPISODE}`;

const track = normalizeSpotifyItem({ id: TRACK, type: 'track', name: 'La playa', artists: [{ name: 'Ana' }, { name: 'Luz' }], album: { name: 'Mar', images: [{ url: 'https://i.scdn.co/a' }] }, duration_ms: 201400 });
const episode = normalizeSpotifyItem({ id: EPISODE, type: 'episode', name: 'Hoy hablamos', show: { name: 'Hoy' }, images: [{ url: 'https://i.scdn.co/e' }], duration_ms: 900000 });

test('a track becomes a song with its artist, artwork, length, plain address and that address’s id', () => {
  assert.deepEqual(sourceFromSpotifyItem(track, { lang: 'es', now: NOW }), {
    id: sourceIdForUrl(parseMediaUrl(TRACK_URL)), lang: 'es', type: 'song', title: 'La playa', url: TRACK_URL, youtubeId: null,
    artist: 'Ana, Luz', showTitle: '', artwork: 'https://i.scdn.co/a', durationSec: 201, status: 'using', createdAt: NOW, touchedAt: NOW,
  });
  assert.equal(sourceIdForUrl(parseMediaUrl(TRACK_URL)), 'u' + hashId(`spotify:${TRACK_URL}`));
});

test('an episode becomes audio with its show, artwork and length', () => {
  const src = sourceFromSpotifyItem(episode, { lang: 'es', now: NOW });
  assert.equal(src.type, 'audio');
  assert.equal(src.showTitle, 'Hoy');
  assert.equal(src.artist, '');
  assert.equal(src.artwork, 'https://i.scdn.co/e');
  assert.equal(src.durationSec, 900);
  assert.equal(src.url, EPISODE_URL);
});

test('adding an episode saved under an old /intl-xx/ address keeps everything of hers and fills the gaps', () => {
  const url = `https://open.spotify.com/intl-es/episode/${EPISODE}`;
  const old = { id: 'u' + hashId(`spotify:${url}`), lang: 'es', type: 'audio', title: 'Mi episodio', url, status: 'done', progress: '4:10 of 15:00', notes: 'de Marta', rss: { audioUrl: 'https://x.test/a.mp3' }, transcriptOffset: 2, createdAt: 5, touchedAt: 6 };
  const existing = findSourceForMedia([old], parseMediaUrl(episode.url));
  assert.equal(existing, old);
  assert.deepEqual(sourceFromSpotifyItem(episode, { lang: 'es', existing, now: NOW }), {
    ...old, url: EPISODE_URL, youtubeId: null, artist: '', showTitle: 'Hoy', artwork: 'https://i.scdn.co/e', durationSec: 900, touchedAt: NOW,
  });
});

test('an old song filed as audio becomes a song, and a title that was only its link gets the real one', () => {
  const old = { id: 'old', lang: 'es', type: 'audio', title: TRACK_URL, url: TRACK_URL, artwork: 'https://mine.test/a', createdAt: 5 };
  const src = sourceFromSpotifyItem(track, { lang: 'es', existing: old, now: NOW });
  assert.equal(src.id, 'old');
  assert.equal(src.type, 'song');
  assert.equal(src.title, 'La playa');
  assert.equal(src.artwork, 'https://mine.test/a', 'what was there stays');
  assert.equal(sourceFromSpotifyItem(track, { lang: 'es', existing: { ...old, title: 'Verano: la playa' }, now: NOW }).title, 'Verano: la playa');
});

test('an id already taken by another language can be replaced', () => {
  assert.equal(sourceFromSpotifyItem(track, { lang: 'es', id: 'fresh', now: NOW }).id, 'fresh');
});
