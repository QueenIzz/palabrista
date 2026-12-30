// What a Library item can play, and what the player can do with it. Pure: the players themselves
// (YouTube, an <audio> element, Spotify's embed) live in src/app/.
//
// `timeline` names the recording a time belongs to. The same episode can be cut differently on
// Spotify and in its RSS feed (ads, intros), so a time from one is never replayed on another.

import { parseMediaUrl } from './media.js';

const seconds = (...values) => values.find((v) => Number.isFinite(v) && v > 0) ?? null;

/**
 * { kind, key, timeline, videoId? | url? | uri? + spotifyType?, title, artist, artwork, durationSec,
 *   canRate, canClip, canProgress, canSeek }, or null when there's nothing to play here (an article, a playlist).
 * `key` only changes when the player has to be mounted again.
 */
export function playableOf(src) {
  if (!src) return null;
  const about = {
    title: src.title || '',
    artist: src.artist || src.showTitle || '',
    artwork: src.artwork || '',
    durationSec: seconds(src.durationSec),
  };
  const full = { canRate: true, canClip: true, canProgress: true, canSeek: true };

  if (src.youtubeId) {
    return { kind: 'youtube', key: `youtube:${src.youtubeId}`, timeline: 'youtube', videoId: src.youtubeId, ...about, ...full };
  }
  const url = src.rss?.audioUrl;
  if (typeof url === 'string' && /^https:\/\//i.test(url)) {
    return { kind: 'audio', key: `rss:${url}`, timeline: 'rss', url, ...about, durationSec: seconds(src.rss.durationSec, src.durationSec), ...full };
  }
  const m = src.url ? parseMediaUrl(src.url) : null;
  if (m?.kind === 'spotify' && (m.spotifyType === 'track' || m.spotifyType === 'episode')) {
    const uri = `spotify:${m.spotifyType}:${m.spotifyId}`;
    return {
      kind: 'spotify', key: uri, timeline: 'spotify', uri, spotifyType: m.spotifyType, ...about,
      canRate: false, canClip: false, canProgress: m.spotifyType === 'episode', canSeek: true,
    };
  }
  return null;
}

/** Her timing fix belongs to the transcript it was made for: new text (another `addedAt`) starts over. */
const offsetMatches = (src, transcript) => src?.transcriptOffset?.addedAt != null
  && transcript?.addedAt != null
  && src.transcriptOffset.addedAt === transcript.addedAt;

/** Seconds to add to each of this transcript's times (0 unless she set a fix for this very text). */
export const transcriptOffsetSec = (src, transcript) => (offsetMatches(src, transcript) ? Number(src.transcriptOffset.sec) || 0 : 0);

/**
 * True when the transcript was timed to a recording of another length (over 2 s apart), so its lines
 * may be off. Once she has set the timing for this text, even to 0, it's settled.
 */
export function hasTimingDrift(src, transcript, actualAudioDurationSec = null) {
  const a = transcript?.audioDurationSec;
  const b = actualAudioDurationSec ?? src?.rss?.durationSec ?? src?.durationSec;
  if (seconds(a) == null || seconds(b) == null) return false;
  return Math.abs(a - b) > 2 && !offsetMatches(src, transcript);
}

/** Can this capture's moment be replayed? Only on the recording its time came from. */
export function canClipCapture(capture, src, transcript = null) {
  if (capture?.t == null) return false;
  const playable = playableOf(src);
  if (!playable?.canClip) return false;
  // Captures made before `timeline` was kept can only have come from the YouTube player.
  const timeline = capture.timeline ?? (src.youtubeId ? 'youtube' : null);
  if (timeline !== playable.timeline) return false;
  return !(timeline === 'rss' && transcript && hasTimingDrift(src, transcript));
}

/** A line's time in the recording, with her timing fix added (never below 0; null when it has no time). */
export const effectiveSegmentTime = (segT, offsetSec = 0) => (segT == null ? null : Math.max(0, segT + (Number(offsetSec) || 0)));
