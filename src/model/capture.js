// Captures: a word saved together with the sentence (and moment) it was met in.
// Every way in (tapping a transcript word, highlighting on a web page, quick capture, an ASL
// clip) makes the same shape, so cards and the word page can always show where a word came from.
//
// Capture: {
//   id, lang, sourceId | null, segIndex | null,
//   text,            the word or phrase as it appeared ("aprovechamos")
//   lemma,           what it's filed under ("aprovechar")
//   sentence, span,  the sentence it sits in, and [start, end] of `text` inside it
//   before, after,   the line / sentence on either side (context)
//   t, end, page, url,   where: seconds into the media, a page number, a web link
//   timeline?,       which recording `t` counts in ('youtube' | 'rss' | 'spotify'); left out when not known
//   meaning, note, inbox (true until sorted), unsure (spelling not checked), createdAt
// }

import { sentenceAround, neighbors, fold } from './text.js';
import { wordKey } from './lemma.js';
import { newSchedule } from './fsrs.js';

/** Tapped a word in a Source's transcript. `start`/`end`: the word's span in that segment's text. */
export function captureFromSegment({ id, lang, sourceId, segments, segIndex, start, end, lemma, meaning = '', url = null, timeline = null, now }) {
  const seg = segments[segIndex];
  const sent = sentenceAround(seg.text, start);
  const inner = neighbors(seg.text, start);
  return {
    id, lang, sourceId, segIndex,
    text: seg.text.slice(start, end),
    lemma: fold(lemma),
    sentence: sent.text,
    span: [start - sent.start, end - sent.start],
    // Inside a long segment (a paragraph) the neighbors are its other sentences; otherwise the lines around it.
    before: inner.before || segments[segIndex - 1]?.text || '',
    after: inner.after || segments[segIndex + 1]?.text || '',
    t: seg.t ?? null, end: seg.end ?? null, page: seg.page ?? null, url,
    ...(timeline != null ? { timeline } : {}),
    meaning, note: '', inbox: false, unsure: false, createdAt: now,
  };
}

/** Highlighted text on a page (the browser extension, a pasted paragraph). */
export function captureFromText({ id, lang, sourceId = null, text, selStart, selEnd, lemma, meaning = '', url = null, t = null, now }) {
  const sent = sentenceAround(text, selStart);
  const ctx = neighbors(text, selStart);
  return {
    id, lang, sourceId, segIndex: null,
    text: text.slice(selStart, selEnd),
    lemma: fold(lemma),
    sentence: sent.text,
    span: [selStart - sent.start, selEnd - sent.start],
    before: ctx.before, after: ctx.after,
    t, end: null, page: null, url,
    meaning, note: '', inbox: false, unsure: false, createdAt: now,
  };
}

/** Heard something with no transcript (TV, class): rough text, sorted later from the inbox. */
export function quickCapture({ id, lang, sourceId = null, heard, word = '', lemma = word, url = null, t = null, unsure = false, now }) {
  const sentence = String(heard || '').trim();
  const at = word ? sentence.toLocaleLowerCase('es').indexOf(word.toLocaleLowerCase('es')) : -1;
  return {
    id, lang, sourceId, segIndex: null,
    text: at >= 0 ? sentence.slice(at, at + word.length) : word,
    lemma: fold(lemma || word),
    sentence,
    span: at >= 0 ? [at, at + word.length] : null,
    before: '', after: '',
    t, end: null, page: null, url,
    meaning: '', note: '', inbox: true, unsure, createdAt: now,
  };
}

/** An ASL sign: a stretch of a video plus its gloss. `recording`: the id of the person's own clip, if any. */
export function captureFromClip({ id, lang, sourceId = null, start, end, gloss, meaning = '', note = '', url = null, recording = null, now }) {
  return {
    id, lang, sourceId, segIndex: null,
    text: String(gloss).toUpperCase(),
    lemma: fold(gloss),
    sentence: '', span: null, before: '', after: '',
    t: start, end, page: null, url, recording,
    meaning, note, inbox: false, unsure: false, createdAt: now,
  };
}

/** The sentence cut around the saved word, so it can be shown with a blank. Null when there's nothing to blank. */
export function clozeParts(c) {
  if (!c.sentence || !c.span) return null;
  const [a, b] = c.span;
  return { before: c.sentence.slice(0, a), answer: c.sentence.slice(a, b), after: c.sentence.slice(b) };
}

// Card kinds. Capture cards belong to one sentence; word cards belong to the word (one of each
// kind per word) and show a different sentence the word was met in each time they come up.
export const CAPTURE_KINDS = ['listen'];
export const WORD_KINDS = ['recognize', 'produce', 'sign-recognize', 'sign-produce'];
export const RECOGNITION = new Set(['recognize', 'listen', 'sign-recognize']);
// Fill-in ('cloze') cards are retired: none are made or asked any more. They still count here so a
// word that reached Recall through one never drops a stage.
export const PRODUCTION = new Set(['produce', 'cloze', 'sign-produce']);

export const DEFAULT_PRACTICE = { recognize: true, produce: true, listen: false };
export const DEFAULT_SIGN_PRACTICE = { 'sign-recognize': true, 'sign-produce': false };

/**
 * Her practice settings for spoken languages, as the ways that still exist. An older setting with
 * only Fill-in on (now retired) means both word cards, so saving a word still gives practice.
 */
export function practicePrefs(prefs) {
  const { cloze, ...rest } = prefs || {};
  const p = { ...DEFAULT_PRACTICE, ...rest };
  return cloze && !p.recognize && !p.produce && !p.listen ? { ...p, recognize: true, produce: true } : p;
}

/**
 * Automatic practice modes for a word, chosen from its stage, context and Settings preferences.
 * Skips modes that don't fit (listening without a timed clip,
 * recognition when she already recognizes the word).
 */
export function defaultPracticeKinds({ signed = false, hasTime = false, stage = 0, prefs = null } = {}) {
  if (signed) {
    const p = { ...DEFAULT_SIGN_PRACTICE, ...(prefs || {}) };
    const out = [];
    if (p['sign-recognize'] && stage < 2) out.push('sign-recognize');
    if (p['sign-produce'] || (stage >= 2 && stage < 3 && !out.length)) out.push('sign-produce');
    return out;
  }
  const p = practicePrefs(prefs);
  const out = [];
  if (p.recognize && stage < 2) out.push('recognize');
  if (p.produce) out.push('produce');
  if (p.listen && hasTime) out.push('listen');
  // Fill-in used to cover this word (say, Listening on but no clip): the word cards do now.
  if (!out.length && prefs?.cloze) return stage < 2 ? ['recognize', 'produce'] : ['produce'];
  return out;
}

/**
 * The cards to make from a capture. `kinds`: what the person ticked. `existing`: a Set of
 * `${wordKey}|${kind}` for word cards that already exist (never duplicated). Kinds that don't
 * fit the capture are skipped (no listening card without a time), and so are retired Fill-in cards.
 */
export function cardsFromCapture(c, kinds, { now, newId, existing = new Set() }) {
  const wk = wordKey(c.lang, c.lemma);
  const out = [];
  for (const kind of kinds) {
    if (kind === 'cloze') continue;
    if (kind === 'listen' && c.t == null) continue;
    if (WORD_KINDS.includes(kind) && existing.has(`${wk}|${kind}`)) continue;
    out.push({
      id: newId(), lang: c.lang, kind, wordKey: wk,
      captureId: CAPTURE_KINDS.includes(kind) ? c.id : null,
      fsrs: newSchedule(now), suspended: false, createdAt: now,
    });
  }
  return out;
}

/**
 * Which sentence a word card shows this time: rotate through the word's captures that have one,
 * by how many times the card has been reviewed, so each review brings a different context.
 */
export function exampleFor(card, captures, word = null) {
  const withSentence = captures.filter((c) => c.sentence).sort((a, b) => a.createdAt - b.createdAt);
  const pool = withSentence.length ? withSentence : wordExamples(word);
  if (!pool.length) return null;
  return pool[(card.fsrs?.reps || 0) % pool.length];
}

/** Claude's example sentences on a word (`word.examples`), shaped like captures so cards can show them. */
export function wordExamples(word) {
  return (word?.examples || []).filter((e) => e?.text).map(asExample);
}

function asExample(e) {
  const at = e.form ? e.text.toLocaleLowerCase().indexOf(e.form.toLocaleLowerCase()) : -1;
  return { sentence: e.text, span: at >= 0 ? [at, at + e.form.length] : null, text: e.form || '', en: e.en || '', example: true };
}

/** A verb's sentence for one tense (`word.conjExamples[tense]`), for that tense's Conjugation answer. */
export function conjExample(word, tense) {
  const e = word?.conjExamples?.[tense];
  return e?.text ? asExample(e) : null;
}
