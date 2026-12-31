// A podcast episode's own audio and transcript: what we ask for, what we keep, and what we tell her.
// Pure; the work itself (asking, waiting, saving) is in src/app/podcastJobs.js.

import { parseMediaUrl } from './media.js';
import { parseTranscript, detectFormat } from './transcript.js';

/** A podcast episode we can look up: a Spotify episode, or one whose feed we already know. */
export function isPodcastEpisode(src) {
  if (!src || src.type === 'song' || src.youtubeId) return false;
  if (src.rss?.feedUrl) return true;
  const m = src.type === 'audio' && src.url ? parseMediaUrl(src.url) : null;
  return m?.kind === 'spotify' && m.spotifyType === 'episode';
}

/** Which episode of which feed this is, once we know: enough to skip the search. */
export const knowsEpisode = (src) => !!(src?.rss?.feedUrl && src.rss.guid);

const https = (url) => (typeof url === 'string' && /^https:\/\//i.test(url) ? url : null);

/** What's kept on the source for a feed's episode (a match, or a candidate she picked). */
export const rssOf = (episode, feedUrl = episode?.feedUrl) => ({
  feedUrl: feedUrl || null,
  guid: episode?.guid || null,
  audioUrl: https(episode?.audioUrl),
  durationSec: episode?.durationSec || null,
});

/** The `resolve-podcast` request: for one she picked, that exact episode; otherwise a search by name. */
export function resolveRequest(src, candidate = null) {
  const action = 'resolve-podcast';
  if (!candidate) return { action, showTitle: src.showTitle || '', episodeTitle: src.title || '', durationSec: src.durationSec || null };
  if (candidate.guid) return { action, feedUrl: candidate.feedUrl, guid: candidate.guid };
  return { action, feedUrl: candidate.feedUrl, episodeTitle: candidate.title || '', durationSec: candidate.durationSec || null };
}

/** The transcript the podcast publishes itself, as a record; null when there's none or it can't be read. */
export function transcriptFromRss(res, { sourceId, now = Date.now() }) {
  const text = res?.transcript?.text;
  if (!text) return null;
  const parsed = parseTranscript(text, res.transcript.format || detectFormat(text));
  if (!parsed.segments.length) return null;
  return { sourceId, format: parsed.format, source: 'rss', timeline: 'rss', audioDurationSec: res.match?.durationSec || null, segments: parsed.segments, addedAt: now };
}

/** Her own transcript, pasted or from a file; null when no lines were found. Its times count in whatever plays now. */
export function transcriptFromPaste(text, { sourceId, timeline = null, now = Date.now() }) {
  const { format, segments } = parseTranscript(text);
  if (!segments.length) return null;
  return { sourceId, format, source: 'paste', timeline: segments.some((s) => s.t != null) ? timeline : null, segments, addedAt: now };
}

/** True for a transcript the app got by itself: replacing it loses nothing she made. */
export const isAutoTranscript = (tr) => tr?.source === 'rss' || tr?.source === 'deepgram';

export const round1 = (x) => Math.round(x * 10) / 10 || 0; // `|| 0`: never -0

/** Seconds to add to every line so that the one timed `segSec` is the one playing at `playSec`. Null without both. */
export const computeOffsetSec = (playSec, segSec) => (Number.isFinite(playSec) && Number.isFinite(segSec) ? round1(playSec - segSec) : null);

/** The timing bar's words. */
export function timingLabel({ offset = 0, drifted = false } = {}) {
  if (offset) return `Timing adjusted (${offset > 0 ? '+' : ''}${offset.toFixed(1)}s)`;
  return drifted ? 'Timing looks off (podcast ads)' : 'Adjust transcript timing';
}

/** The short code for a failed request: the function's own, or what the failure looks like from here. */
export function problemCode(e) {
  if (e?.code && Object.hasOwn(PROBLEMS, e.code)) return e.code;
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'timeout';
  if (e?.status === 403) return 'forbidden';
  return e?.status ? 'other' : 'network';
}

// [what she reads, whether trying again could help]
const PROBLEMS = {
  no_audio: ['This episode can’t be transcribed automatically (no public audio feed).', false],
  no_match: ['We couldn’t find this episode’s public audio, so there’s no automatic transcript.', true],
  no_title: ['This episode needs its name before we can look it up. Tap Edit to add it.', true],
  not_found: ['This episode isn’t in the podcast’s feed any more.', false],
  no_speech: ['We couldn’t hear any speech in this episode.', false],
  too_long: ['Episodes over 2 hours are too long to transcribe automatically.', false],
  not_configured: ['Automatic transcripts aren’t set up yet. You can add your own.', false],
  forbidden: ['Automatic transcripts aren’t turned on for this account. You can add your own.', false],
  no_credits: ['Automatic transcripts are paused for now. You can add your own.', true],
  timeout: ['That took too long. Try again in a moment.', true],
  network: ['Couldn’t connect. Check your internet and try again.', true],
  other: ['Something went wrong getting the transcript.', true],
};

/** { message, retry } for a code, in plain words. */
export function problemText(code) {
  const [message, retry] = PROBLEMS[Object.hasOwn(PROBLEMS, code) ? code : 'other'];
  return { message, retry };
}

/** "29 Dec", with the year when it isn't this one. Spotify gives "2026-12-29", or just a year or month for old ones. */
export function episodeDate(date, now = new Date()) {
  const m = String(date || '').match(/^(\d{4})-(\d\d)-(\d\d)$/);
  if (!m) return '';
  const d = new Date(+m[1], m[2] - 1, +m[3]);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
