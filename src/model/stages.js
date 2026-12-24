// A word's stage: Seen → Recognize → Recall → Use. Worked out from what's stored (its cards'
// schedules, diario entries), never stored itself, so two devices can't disagree about it.
// One exception: the person can pin a stage by hand (`word.stageOverride`).
//
//   Seen       the word exists (captured or added)
//   Recognize  a recognition card (word → meaning, listening, sign → meaning) is holding:
//              graduated to review with stability of HOLD days or more
//   Recall     a production card (meaning → word, fill-in, meaning → sign) is holding
//   Use        written in a diario entry (any form of it, not just copied from its prompt), or marked "I've used this" (`word.usedAt`)
//   Known      (5, beside the ladder) she already knew it before Palabrista (`word.knownAt`): it
//              counts as known everywhere, but isn't confused with words she has learned to use

import { RECOGNITION, PRODUCTION } from './capture.js';
import { tokenize, findPhrases, lemmasOf } from './text.js';

export const STAGES = ['New', 'Seen', 'Recognize', 'Recall', 'Use', 'Known'];
export const KNOWN = 5;
export const HOLD = 3;

const holding = (card) => !card.suspended && card.fsrs?.state === 'review' && card.fsrs.stability >= HOLD;

/** `cards`: this word's cards. `used`: whether a diario entry contains it. Returns 0..4. */
export function stageOf(word, cards = [], used = false) {
  if (!word) return 0;
  // Older "I know it" marks pinned the word at Use (4) with knownAt: those read as Known now.
  if (Number.isInteger(word.stageOverride) && !(word.knownAt && word.stageOverride === 4)) return word.stageOverride;
  if (word.knownAt && !used && !word.usedAt) return KNOWN;
  // stageFloor: where she sorted it (Common words); the cards can only take it higher.
  const floor = word.stageFloor || 0;
  if (used || word.usedAt) return 4;
  if (cards.some((c) => PRODUCTION.has(c.kind) && holding(c))) return Math.max(3, floor);
  if (cards.some((c) => RECOGNITION.has(c.kind) && holding(c))) return Math.max(2, floor);
  return Math.max(1, floor);
}

/** Every lemma written in a piece of text (a diario entry), missing accents aside. */
export function lemmasIn(text, lemmatize) {
  return new Set(tokenize(text).flatMap((t) => lemmasOf(lemmatize, t.text)));
}

/**
 * The lemmas and saved phrases an entry shows she used: those in its text, less those in its prompt,
 * so a word or phrase copied from the prompt ("¿Qué aprovechaste hoy?") doesn't count as Use.
 */
export function usedInEntry(entry, lemmatize, phrases = []) {
  const text = entry?.text || '';
  const prompt = entry?.prompt || '';
  const out = lemmasIn(text, lemmatize);
  if (prompt) for (const l of lemmasIn(prompt, lemmatize)) out.delete(l);
  if (phrases?.length) {
    const promptHits = prompt ? new Set(findPhrases(prompt, phrases, lemmatize, { typed: true }).map((m) => m.phrase)) : null;
    for (const m of findPhrases(text, phrases, lemmatize, { typed: true })) {
      if (!promptHits?.has(m.phrase)) out.add(m.phrase);
    }
  }
  return out;
}

/**
 * A pattern's stage, on the same ladder: Seen once added, Recognize / Recall when its
 * pattern-recognize / pattern-produce card holds, Use once found in a diario entry (or marked used).
 */
export function patternStage(pattern, cards = [], used = false) {
  if (!pattern) return 0;
  if (used || pattern.usedAt) return 4;
  if (cards.some((c) => c.kind === 'pattern-produce' && holding(c))) return 3;
  if (cards.some((c) => c.kind === 'pattern-recognize' && holding(c))) return 2;
  return 1;
}
