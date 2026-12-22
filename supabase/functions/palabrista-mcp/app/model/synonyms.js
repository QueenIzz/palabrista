// Synonym & overlapping-definition helpers for Review and Words.
// Pure, DOM-free (shared by Review, Words, Claude MCP, and tests).
// Overlap detection only *suggests* candidates — confirmed acceptance is always card-scoped
// (`card.acceptAlso`) so multi-sense words and Cloze sentences never falsely accept wrong forms.

import { fold, loose, answerMatches } from './text.js';

const LEAD_RE = /^(?:to|a|an|the)\s+/;

/** Primary part-of-speech bucket ('verb' | 'noun' | 'adj' | 'adv' | ''), if present. */
export function primaryPos(pos) {
  const s = fold(pos || '');
  if (!s) return '';
  if (/\b(?:verb|verbo)\b|^v\b/.test(s)) return 'verb';
  if (/\b(?:noun|sustantivo)\b|^n\b/.test(s)) return 'noun';
  if (/\b(?:adj|adjective|adjetivo)\b/.test(s)) return 'adj';
  if (/\b(?:adv|adverb|adverbio)\b/.test(s)) return 'adv';
  return s.split(/[,;/\s]+/)[0] || '';
}

/**
 * Split an English meaning into normalized whole gloss phrases:
 * "to make the most of, take advantage of (something)" -> Set(["make the most of", "take advantage of"]).
 * Comparing whole phrases prevents "to make" from false-matching "to make up".
 */
export function glossesOf(meaning) {
  const out = new Set();
  if (!meaning) return out;
  const cleaned = String(meaning).replace(/\([^)]*\)/g, ' ');
  for (const part of cleaned.split(/[,;/]+/)) {
    const g = loose(part).replace(LEAD_RE, '').trim();
    if (g.length >= 2) out.add(g);
  }
  return out;
}

/**
 * Find other words in the same language whose normalized glosses intersect `word.meaning`.
 * Respects POS when both words carry one, and skips self and any `dismissAlts` lemmas.
 */
export function findOverlapCandidates(word, allWords, dismissAlts = []) {
  if (!word?.lemma || !word?.meaning) return [];
  const mine = glossesOf(word.meaning);
  if (!mine.size) return [];
  const myLemma = fold(word.lemma);
  const myPos = primaryPos(word.pos);
  const dismissed = new Set((dismissAlts || []).map((x) => fold(x)));
  const out = [];
  for (const other of allWords || []) {
    if (!other?.lemma || !other?.meaning) continue;
    const oLemma = fold(other.lemma);
    if (oLemma === myLemma || dismissed.has(oLemma)) continue;
    if (word.lang && other.lang && other.lang !== word.lang) continue;
    const oPos = primaryPos(other.pos);
    if (myPos && oPos && myPos !== oPos) continue;
    const theirs = glossesOf(other.meaning);
    let shared = null;
    for (const g of mine) {
      if (theirs.has(g)) { shared = g; break; }
    }
    if (shared) out.push({ word: other, shared });
  }
  return out;
}

/**
 * Classify a typed answer on Recall (`produce`) or Cloze (`cloze`):
 * - { status: 'target' }           matches the card's right answer(s)
 * - { status: 'wrong-form', lemma } typed bare lemma in a Cloze blank that wants an inflected form
 * - { status: 'alt', matched }     matches a confirmed card-level alternative (`card.acceptAlso`)
 * - { status: 'candidate', word, shared } matches an unconfirmed overlapping bank word
 * - { status: 'wrong' }            ordinary miss
 */
export function classifyAnswer({ typed, rights, kind, word, clozeAnswer, acceptAlso = [], candidates = [], lemmatizer = null }) {
  const clean = loose(typed);
  if (!clean) return { status: 'wrong' };

  // Cloze: if the blank requires an inflected form distinct from word.lemma, don't pass bare lemma silently.
  if (kind === 'cloze' && clozeAnswer) {
    const exactRights = (rights || []).filter((r) => r && loose(r) !== loose(word?.lemma || '') || loose(r) === loose(clozeAnswer));
    if (answerMatches(typed, exactRights.length ? exactRights : [clozeAnswer])) {
      return { status: 'target' };
    }
    if (word?.lemma && loose(clozeAnswer) !== loose(word.lemma) && clean === loose(word.lemma)) {
      return { status: 'wrong-form', lemma: word.lemma };
    }
  } else if (answerMatches(typed, rights || [])) {
    return { status: 'target' };
  }

  const typedLemma = lemmatizer ? loose(lemmatizer(typed)) : clean;

  // Confirmed card-level alternatives (no transitive chaining).
  for (const alt of acceptAlso || []) {
    const a = loose(alt);
    if (!a) continue;
    if (clean === a || (kind === 'produce' && typedLemma === a)) {
      return { status: 'alt', matched: alt };
    }
  }

  // Unconfirmed bank overlap candidate -> lets Review offer a one-tap post-miss confirmation.
  for (const c of candidates || []) {
    const cLemma = loose(c.word?.lemma || '');
    if (!cLemma) continue;
    if (clean === cLemma || typedLemma === cLemma) {
      return { status: 'candidate', word: c.word, shared: c.shared };
    }
  }

  return { status: 'wrong' };
}
