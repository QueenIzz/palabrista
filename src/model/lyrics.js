// Lyrics from LRCLIB (https://lrclib.net), a free lyrics database that needs no key. This only builds
// the addresses, picks the best answer and turns it into a transcript; the caller does the fetching.

import { parseTranscript } from './transcript.js';

const API = 'https://lrclib.net/api';

// What gets added to a title to name a release, not the song. Each has to start the "(…)", "[…]" or
// "- …" it's in, so "(Live Forever)" or "- Vive" stay part of the title.
const VERSION_NOTE = new RegExp('^(?:' + [
  '(?:feat|ft|featuring|with)\\b.*',
  '(?:\\d{4}\\s+)?(?:digital(?:ly)?\\s+)?remaster(?:ed|izad[oa])?\\b.*',
  '(?:live|en vivo|en directo)(?:\\s*[-,/].*|\\s+(?:at|from|in|on|en|desde|version|versión|session|sessions|\\d{4})\\b.*)?',
  '(?:radio|single|album|extended|acoustic|original)\\s+(?:edit|version|mix)',
  '(?:versión\\s+)?(?:acústic[oa]|acoustic)',
  'versión\\s+(?:original|álbum|radio|single)',
  'bonus track',
  'explicit',
  '(?:mono|stereo)(?:\\s+(?:version|mix))?',
].join('|') + ')$', 'iu');

/** A title without "(feat. …)", "- Remastered 2020", "[Live]"…, for a second, looser search. */
export function cleanTrackTitle(title) {
  const raw = String(title ?? '').trim();
  let s = raw;
  for (let before = null; before !== s;) {
    before = s;
    const tail = s.match(/^(.*\S)\s*[([]([^()[\]]*)[)\]]$/u) || s.match(/^(.*\S)\s+[-–—]\s+(.+)$/u);
    if (tail && VERSION_NOTE.test(tail[2].trim())) s = tail[1].trim();
    s = s.replace(/\s+(?:feat|ft)\.\s.*$/iu, '').trim();
  }
  return s || raw;
}

function address(path, params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && String(v).trim()) q.set(k, String(v).trim());
  return `${API}/${path}?${q}`;
}

/** One exact track (answers 404 when LRCLIB doesn't have it). It matches on length to about 2 s. */
export const buildLrclibGetUrl = ({ title, artist, album, durationSec } = {}) => address('get', {
  track_name: title, artist_name: artist, album_name: album,
  duration: durationSec > 0 && Number.isFinite(durationSec) ? Math.round(durationSec) : null,
});

/** A list of possible tracks: by title and artist, or by a free `query` in place of both. */
export const buildLrclibSearchUrl = ({ title, artist, query } = {}) => address('search', String(query ?? '').trim()
  ? { q: query }
  : { track_name: title, artist_name: artist });

const hasText = (s) => typeof s === 'string' && s.trim() !== '';
const wordsOf = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

/** 0 to 1: how much two names share, ignoring case, accents and punctuation. */
function likeness(a, b) {
  const x = wordsOf(a);
  const y = wordsOf(b);
  if (!x.length || !y.length) return 0;
  if (x.join(' ') === y.join(' ')) return 1;
  const A = new Set(x);
  const B = new Set(y);
  const shared = [...A].filter((w) => B.has(w)).length;
  // One inside the other ("Los Faroles" / "Los Faroles, Ana Luz") is nearly the same name.
  return Math.max((2 * shared) / (A.size + B.size), shared === Math.min(A.size, B.size) ? 0.8 : 0) * 0.95;
}

function durationScore(a, b) {
  if (!(a > 0) || !(b > 0)) return 0;
  const off = Math.abs(a - b);
  return off <= 3 ? 20 : off <= 10 ? 5 : -10;
}

/**
 * LRCLIB's answers, best first, without the empty and instrumental ones. Title counts most, then
 * artist, then length; timed lyrics only decide between answers that match about as well.
 */
export function rankLrclibMatches(candidates, { title, artist, durationSec } = {}) {
  const wanted = cleanTrackTitle(title);
  return (Array.isArray(candidates) ? candidates : [])
    .filter((c) => c && !c.instrumental && (hasText(c.syncedLyrics) || hasText(c.plainLyrics)))
    .map((c) => {
      const hasSynced = hasText(c.syncedLyrics);
      const titleLike = Math.max(likeness(c.trackName, title), 0.97 * likeness(cleanTrackTitle(c.trackName), wanted));
      const score = 50 * titleLike + 30 * likeness(c.artistName, artist) + durationScore(c.duration, durationSec) + (hasSynced ? 8 : 0);
      return {
        id: c.id, trackName: c.trackName || '', artistName: c.artistName || '', albumName: c.albumName || '',
        duration: c.duration || null, hasSynced,
        syncedLyrics: hasSynced ? c.syncedLyrics : null, plainLyrics: hasText(c.plainLyrics) ? c.plainLyrics : null,
        score: Math.round(score * 100) / 100,
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** The `transcript:<sourceId>` record for a match: timed when its times can be read, else plain lines, else null. */
export function transcriptFromLrclib(match, { now = Date.now(), sourceId } = {}) {
  if (!match) return null;
  const record = (format, timeline, segments) => ({
    sourceId, format, source: 'lrclib', timeline, audioDurationSec: match.duration || null, segments, addedAt: now,
  });
  const timed = hasText(match.syncedLyrics) ? parseTranscript(match.syncedLyrics, 'lrc').segments : [];
  if (timed.length) return record('lrc', 'spotify', timed);
  const plain = hasText(match.plainLyrics) ? parseTranscript(match.plainLyrics, 'lyrics').segments : [];
  return plain.length ? record('lyrics', null, plain) : null;
}
