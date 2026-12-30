// Turning a pasted transcript or subtitle file into segments: [{ t, end, text }].
// `t` / `end` are seconds (null when the text has no times, like an article or a book page).
// Formats: SubRip (.srt), WebVTT (.vtt), YouTube's "Show transcript" panel copied as text
// (either "0:14\nline" or "0:14 line"), LRC timed lyrics ("[00:12.34] line"), Podcasting 2.0 JSON
// (each segment may keep its `speaker`), and plain text (split into sentences, the first of each
// paragraph marked `p: true`). Plain lyrics (one segment per line, the first of each stanza marked
// `p: true`) look like any other text, so they're only parsed when asked for: format 'lyrics'.

import { sentences } from './text.js';

const CUE_TIME = /(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}/;
// Stamps may be bare ("0:14") or wrapped by transcript extensions ("(00:14)", "[00:14]").
const YT_STAMP = /^[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?$/;
const YT_STAMP_LINE = /^[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s+(.+)$/;

// LRC: one or more "[mm:ss]" / "[mm:ss.xx]" stamps, then the line. Tags like "[ar:…]" aren't stamps.
const LRC_LINE = /^((?:\[\d{1,3}:\d{2}(?:\.\d{1,3})?\]\s*)+)(.*)$/;
const LRC_STAMP = /\[(\d{1,3}:\d{2}(?:\.\d{1,3})?)\]/g;
const LRC_TAG = /^\[[a-z#][\w#]*:.*\]$/i;
const LRC_OFFSET = /^\s*\[offset:\s*([+-]?\d+)\s*\]/im;

/** "01:02:03,456", "02:03.4", "2:03" → seconds. */
export function parseTime(s) {
  const [hms, frac = '0'] = String(s).trim().split(/[.,]/);
  const parts = hms.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  const secs = parts.reduce((acc, n) => acc * 60 + n, 0);
  return secs + Number(`0.${frac}`);
}

/** Seconds → "m:ss" or "h:mm:ss" (for showing a capture's time). */
/**
 * Where she is in a video, as the Library's "Where you are" note ("18:40 of 42:00"). `placeStart`
 * reads the time back; both leave her own notes alone ("S1 E3", "p. 112"): null / false.
 */
const PLACE = /^(\d+:\d\d(?::\d\d)?)(?:\s*(?:of|\/|de)\s*\d+:\d\d(?::\d\d)?)?$/i;
export const isPlaceNote = (note) => !String(note ?? '').trim() || PLACE.test(String(note).trim());
export function placeStart(note) {
  const m = String(note ?? '').trim().match(PLACE);
  return m ? parseTime(m[1]) : null;
}
export const placeNote = (t, duration) => `${formatTime(t)} of ${formatTime(duration)}`;

export function formatTime(sec) {
  if (sec == null) return '';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// Subtitle styling: <i>, <c.yellow>, karaoke timestamps <00:00:01.000>, {\an8}, plus common HTML entities.
const clean = (line) => line
  .replace(/<[^>]*>/g, '')
  .replace(/\{\\[^}]*\}/g, '')
  .replace(/&nbsp;/g, ' ')
  .replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ')
  .trim();

const linesOf = (raw) => String(raw).replace(/^\uFEFF/, '').split(/\r\n?|\n/).map((l) => l.trim());

/**
 * Two or more "[mm:ss] line" rows. Transcript extensions also write whole-second "[00:14]" stamps, and
 * wrap the text onto rows of its own: those stay 'youtube', whose parser joins the rows. A fraction
 * ("[00:14.20]") or two stamps on one row only happen in LRC.
 */
function looksLikeLrc(lines) {
  const stamped = lines.filter((l) => LRC_LINE.test(l));
  if (stamped.length < 2) return false;
  if (stamped.some((l) => /^\[\d+:\d+\.\d/.test(l) || /^\[[\d:.]+\]\s*\[\d/.test(l))) return true;
  return lines.every((l) => LRC_LINE.test(l) || LRC_TAG.test(l));
}

/** The usable segments of a Podcasting 2.0 JSON transcript, or null when it isn't one. */
function p2Segments(raw) {
  const s = String(raw).replace(/^\uFEFF/, '').trim();
  if (!s.startsWith('{')) return null;
  let data;
  try {
    data = JSON.parse(s);
  } catch {
    return null;
  }
  if (!Array.isArray(data.segments)) return null;
  const segs = data.segments.filter((x) => typeof x?.body === 'string' && Number.isFinite(x.startTime));
  return segs.length ? segs : null;
}

export function detectFormat(raw) {
  const s = String(raw).replace(/^﻿/, '').trimStart();
  if (/^WEBVTT/.test(s)) return 'vtt';
  if (CUE_TIME.test(s)) return 'srt';
  if (p2Segments(s)) return 'p2json';
  const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (looksLikeLrc(lines)) return 'lrc';
  const stamped = lines.filter((l) => YT_STAMP.test(l) || YT_STAMP_LINE.test(l)).length;
  if (stamped >= 2 && stamped >= lines.length * 0.3) return 'youtube';
  return 'text';
}

function parseCues(raw, isVtt) {
  const blocks = String(raw).replace(/^﻿/, '').replace(/\r/g, '').split(/\n\s*\n/);
  const out = [];
  let prevLines = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => CUE_TIME.test(l));
    if (at < 0) continue; // header, NOTE, STYLE, or a bare number
    const [from, to] = lines[at].split('-->').map((x) => x.trim().split(/\s+/)[0]);
    let text = lines.slice(at + 1).map(clean).filter(Boolean);
    // YouTube's auto-caption .vtt repeats the previous cue's line on top of the new one.
    if (isVtt) text = text.filter((l) => !prevLines.includes(l));
    prevLines = lines.slice(at + 1).map(clean).filter(Boolean);
    const joined = text.join(' ').trim();
    if (joined) out.push({ t: parseTime(from), end: parseTime(to), text: joined });
  }
  return out;
}

function parseYouTube(raw) {
  const lines = String(raw).replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const out = [];
  let cur = null;
  for (const line of lines) {
    const bare = line.match(YT_STAMP);
    const one = bare ? null : line.match(YT_STAMP_LINE);
    if (bare || one) {
      if (cur && cur.text) out.push(cur);
      cur = { t: parseTime(bare ? bare[1] : one[1]), end: null, text: one ? one[2].trim() : '' };
    } else if (cur) {
      cur.text = (cur.text ? cur.text + ' ' : '') + line;
    }
    // lines before the first time stamp (a chapter title, "Transcript") are dropped
  }
  if (cur && cur.text) out.push(cur);
  for (let i = 0; i < out.length - 1; i++) out[i].end = out[i + 1].t;
  return out.map((s) => ({ ...s, text: clean(s.text) })).filter((s) => s.text);
}

// A line of nothing but notes ("♪") is an instrumental break, like an empty one.
const lyricText = (line) => clean(line).replace(/^[♪♫♬♩\s]+$/, '');

/**
 * LRC. `[offset:ms]` follows the usual rule: positive means the lyrics come sooner, so it's taken away
 * from every stamp ("[offset:+500]" moves 0:12.5 to 0:12.0), never below 0. (Our own
 * `transcriptOffset` is the other way round: it's added. See effectiveSegmentTime in playable.js.)
 */
function parseLrc(raw) {
  const offsetMs = Number(String(raw).replace(/^\uFEFF/, '').match(LRC_OFFSET)?.[1]) || 0;
  const all = [];
  for (const line of linesOf(raw)) {
    const m = line.match(LRC_LINE);
    if (!m) continue; // tags, blank rows
    const text = lyricText(m[2]);
    for (const [, stamp] of m[1].matchAll(LRC_STAMP)) {
      all.push({ t: Math.max(0, Math.round(parseTime(stamp) * 1000 - offsetMs) / 1000), end: null, text });
    }
  }
  all.sort((a, b) => a.t - b.t);
  // Each line ends at the next later stamp: an empty one (a guitar solo) counts here, then is dropped,
  // and two lines on the same stamp (a line and its translation) end together.
  for (let i = all.length - 2; i >= 0; i--) all[i].end = all[i + 1].t > all[i].t ? all[i + 1].t : all[i + 1].end;
  return all.filter((s) => s.text);
}

function parseP2Json(raw) {
  return (p2Segments(raw) || []).map((s) => {
    const speaker = typeof s.speaker === 'string' ? clean(s.speaker) : '';
    return { t: s.startTime, end: Number.isFinite(s.endTime) ? s.endTime : null, text: clean(s.body), ...(speaker ? { speaker } : {}) };
  }).filter((s) => s.text);
}

function parseLyrics(raw) {
  const out = [];
  let stanza = true;
  for (const line of linesOf(raw)) {
    const text = lyricText(line);
    if (text) out.push({ t: null, end: null, text, ...(stanza ? { p: true } : {}) });
    stanza = !text;
  }
  return out;
}

function parseText(raw) {
  const out = [];
  for (const para of String(raw).replace(/\r/g, '').split(/\n\s*\n/)) {
    const flat = para.replace(/\s*\n\s*/g, ' ').trim();
    // `p: true` marks the first sentence of a paragraph, so a reading view can keep her paragraphs.
    sentences(flat).forEach((s, k) => out.push(k ? { t: null, end: null, text: s.text } : { t: null, end: null, text: s.text, p: true }));
  }
  return out;
}

/** Parse anything pasted or loaded. Returns { format, segments }. */
export function parseTranscript(raw, format = detectFormat(raw)) {
  const segments =
    format === 'vtt' ? parseCues(raw, true)
      : format === 'srt' ? parseCues(raw, false)
        : format === 'youtube' ? parseYouTube(raw)
          : format === 'lrc' ? parseLrc(raw)
            : format === 'p2json' ? parseP2Json(raw)
              : format === 'lyrics' ? parseLyrics(raw)
                : parseText(raw);
  return { format, segments };
}

/**
 * A book's chapters ([{ title, paragraphs, pages? }], from an EPUB or a PDF) → one transcript:
 * each sentence its own segment, paragraphs marked, optional `page` (1-based PDF page number) kept
 * per segment, and `chapters` [{ title, start }] saying where each chapter begins, for Contents.
 */
export function fromChapters(chapters) {
  const segments = [];
  const marks = [];
  for (const ch of chapters) {
    const start = segments.length;
    ch.paragraphs.forEach((para, pi) => {
      const page = ch.pages?.[pi];
      const pg = page != null ? { page } : {};
      sentences(para.replace(/\s+/g, ' ').trim()).forEach((s, k) => segments.push(k ? { t: null, end: null, text: s.text, ...pg } : { t: null, end: null, text: s.text, p: true, ...pg }));
    });
    if (segments.length > start) marks.push({ title: ch.title || `Part ${marks.length + 1}`, start });
  }
  return { format: 'text', segments, chapters: marks };
}

/** Group a text's segments into paragraphs: arrays of segment indexes. Texts saved before
 * paragraphs were kept have no `p` marks: those read in groups of four sentences. */
export function paragraphs(segments, from = 0, to = segments.length) {
  const marked = segments.some((s) => s.p);
  const out = [];
  for (let i = from; i < to; i++) {
    if (!out.length || (marked ? segments[i].p : (i - from) % 4 === 0)) out.push([]);
    out.at(-1).push(i);
  }
  return out;
}

/**
 * Which timed transcript line is active at playback time `t` (seconds).
 * Ignores YouTube's buffering transients (state 3) and pre-play `t === 0` glitches when
 * resuming mid-video (`startAt > 5` or `prev > 0`) so the highlight never snaps to line 0.
 */
export function activeSegmentIndex(segments, t, { prev = -1, lead = 0.15, state = 1, startAt = 0 } = {}) {
  if (!Array.isArray(segments) || !segments.length || t == null || Number.isNaN(t)) return prev;
  if (state === 3) return prev;
  if (state !== 1 && t < 0.5 && (prev > 0 || startAt > 5)) return prev;
  let i = -1;
  for (let k = 0; k < segments.length; k++) {
    if (segments[k].t != null && segments[k].t <= t + lead) i = k;
  }
  return i;
}

/**
 * Target `scrollTop` inside a scrollable transcript container to keep the active line
 * comfortably visible (~28% from the top) without ever scrolling the outer page.
 * Returns `null` when the line is already inside the comfortable band.
 */
export function followScrollTop({
  lineTop, lineHeight, scrollTop, clientHeight, scrollHeight,
  topPad = 24, bottomPad = 56, anchorRatio = 0.28,
}) {
  if (clientHeight <= 0 || scrollHeight <= clientHeight) return null;
  const lineBottom = lineTop + lineHeight;
  const fits = lineHeight <= Math.max(0, clientHeight - topPad - bottomPad);
  const visible = fits
    ? lineTop >= scrollTop + topPad && lineBottom <= scrollTop + clientHeight - bottomPad
    : lineTop >= scrollTop && lineTop <= scrollTop + topPad * 2;
  if (visible) return null;
  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  const target = Math.max(0, Math.min(maxScroll, Math.round(lineTop - clientHeight * anchorRatio)));
  return Math.abs(target - scrollTop) < 2 ? null : target;
}
