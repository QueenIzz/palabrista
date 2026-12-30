// All songs, artists and lyrics here are made up for these tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTrackTitle, buildLrclibGetUrl, buildLrclibSearchUrl, rankLrclibMatches, transcriptFromLrclib } from '../src/model/lyrics.js';

test('cleanTrackTitle drops release notes, not the title', () => {
  for (const t of ['Luna de papel (feat. Ana Luz)', 'Luna de papel (Remastered 2020)', 'Luna de papel - Radio Edit', 'Luna de papel [Live]', 'Luna de papel - 2011 Remaster',
    'Luna de papel - En Vivo', 'Luna de papel (En Vivo en Sevilla)', 'Luna de papel (with Ana Luz) - Remasterizado 2009', 'Luna de papel feat. Ana Luz', 'Luna de papel (Versión Acústica)', ' Luna de papel ']) {
    assert.equal(cleanTrackTitle(t), 'Luna de papel', t);
  }
  for (const t of ['Farol (Live Forever)', 'Vivo - Muero', 'Mar (Parte 2)', '(Live)', 'En Vivo', 'Uno-dos']) assert.equal(cleanTrackTitle(t), t);
  assert.equal(cleanTrackTitle(null), '');
});

test('LRCLIB addresses', () => {
  const get = new URL(buildLrclibGetUrl({ title: 'Año & farol (Live)', artist: 'Los Faroles', album: 'Prueba', durationSec: 181.6 }));
  assert.equal(get.origin + get.pathname, 'https://lrclib.net/api/get');
  assert.deepEqual(Object.fromEntries(get.searchParams), { track_name: 'Año & farol (Live)', artist_name: 'Los Faroles', album_name: 'Prueba', duration: '182' });
  assert.deepEqual([...new URL(buildLrclibGetUrl({ title: 'A', artist: 'B', durationSec: null })).searchParams.keys()], ['track_name', 'artist_name']);
  const search = new URL(buildLrclibSearchUrl({ title: 'Farol', artist: 'Los Faroles' }));
  assert.equal(search.pathname, '/api/search');
  assert.deepEqual(Object.fromEntries(search.searchParams), { track_name: 'Farol', artist_name: 'Los Faroles' });
  assert.deepEqual(Object.fromEntries(new URL(buildLrclibSearchUrl({ title: 'Farol', query: 'farol faroles' })).searchParams), { q: 'farol faroles' });
});

const want = { title: 'Canción del farol', artist: 'Los Faroles', durationSec: 180 };
const cand = (id, over = {}) => ({ id, trackName: want.title, artistName: want.artist, albumName: 'Prueba', duration: 180, instrumental: false, plainLyrics: 'Canta, farol', syncedLyrics: null, ...over });
const SYNC = '[00:01.00]Canta, farol\n[00:04.00]';
const order = (list, w = want) => rankLrclibMatches(list, w).map((m) => m.id);

test('ranking: empty and instrumental answers go, timed lyrics win between equals', () => {
  assert.deepEqual(order([
    cand('empty', { plainLyrics: null }), cand('blank', { plainLyrics: ' ' }), cand('instrumental', { instrumental: true }), null,
    cand('plain'), cand('synced', { syncedLyrics: SYNC }),
  ]), ['synced', 'plain']);
  assert.deepEqual(rankLrclibMatches(null, want), []);
});

test('ranking: the right song and length beat timed lyrics', () => {
  assert.deepEqual(order([cand('otherSong', { trackName: 'Mar', syncedLyrics: SYNC }), cand('right')]), ['right', 'otherSong']);
  assert.deepEqual(order([cand('otherArtist', { artistName: 'Ana Luz', syncedLyrics: SYNC }), cand('right')]), ['right', 'otherArtist']);
  assert.deepEqual(order([cand('longer', { duration: 230, syncedLyrics: SYNC }), cand('near', { duration: 188 }), cand('right', { duration: 183 })]), ['right', 'near', 'longer']);
});

test('ranking ignores case, accents and release notes', () => {
  const [m] = rankLrclibMatches([cand('a', { trackName: 'CANCION DEL FAROL', artistName: 'los faroles', syncedLyrics: SYNC })], { ...want, title: 'Canción del farol - Remastered 2020' });
  assert.ok(m.score > 100, String(m.score));
  assert.deepEqual({ ...m, score: 0 }, { id: 'a', trackName: 'CANCION DEL FAROL', artistName: 'los faroles', albumName: 'Prueba', duration: 180, hasSynced: true, syncedLyrics: SYNC, plainLyrics: 'Canta, farol', score: 0 });
});

test('a match becomes a transcript record', () => {
  const opts = { now: 5, sourceId: 's1' };
  assert.deepEqual(transcriptFromLrclib(cand('a', { syncedLyrics: SYNC }), opts), {
    sourceId: 's1', format: 'lrc', source: 'lrclib', timeline: 'spotify', audioDurationSec: 180, segments: [{ t: 1, end: 4, text: 'Canta, farol' }], addedAt: 5,
  });
  const plain = { sourceId: 's1', format: 'lyrics', source: 'lrclib', timeline: null, audioDurationSec: null, segments: [{ t: null, end: null, text: 'Canta, farol', p: true }], addedAt: 5 };
  assert.deepEqual(transcriptFromLrclib(cand('b', { duration: 0 }), opts), plain);
  assert.deepEqual(transcriptFromLrclib(cand('c', { duration: 0, syncedLyrics: 'sin tiempos' }), opts), plain, 'unreadable times fall back to the plain lyrics');
  assert.equal(transcriptFromLrclib(cand('d', { plainLyrics: '' }), opts), null);
  assert.equal(transcriptFromLrclib(null, opts), null);
});
