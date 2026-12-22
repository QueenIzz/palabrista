// Turning a pasted transcript or subtitle file into segments: [{ t, end, text }].
// `t` / `end` are seconds (null when the text has no times, like an article or a book page).
// Formats: SubRip (.srt), WebVTT (.vtt), YouTube's "Show transcript" panel copied as text
// (either "0:14\nline" or "0:14 line"), and plain text (split into sentences, the first of
// each paragraph marked `p: true`).

import { sentences } from './text.js';

const CUE_TIME = /(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}/;
// Stamps may be bare ("0:14") or wrapped by transcript extensions ("(00:14)", "[00:14]").
const YT_STAMP = /^[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?$/;
const YT_STAMP_LINE = /^[([]?((?:\d{1,2}:)?\d{1,2}:\d{2})[)\]]?\s+(.+)$/;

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

export function detectFormat(raw) {
  const s = String(raw).replace(/^﻿/, '').trimStart();
  if (/^WEBVTT/.test(s)) return 'vtt';
  if (CUE_TIME.test(s)) return 'srt';
  const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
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
