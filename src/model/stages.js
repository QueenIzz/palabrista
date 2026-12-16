// A word's stage: Seen → Recognize → Recall → Use. Worked out from what's stored (its cards'
// schedules, diario entries), never stored itself, so two devices can't disagree about it.
// One exception: the person can pin a stage by hand (`word.stageOverride`).
//
//   Seen       the word exists (captured or added)
//   Recognize  a recognition card (word → meaning, listening, sign → meaning) is holding:
//              graduated to review with stability of HOLD days or more
//   Recall     a production card (meaning → word, fill-in, meaning → sign) is holding
//   Use        written in a diario entry (any form of it), or marked "I've used this" (`word.usedAt`)

import { RECOGNITION, PRODUCTION } from './capture.js';
import { tokenize } from './text.js';

export const STAGES = ['New', 'Seen', 'Recognize', 'Recall', 'Use'];
export const HOLD = 3;

const holding = (card) => !card.suspended && card.fsrs?.state === 'review' && card.fsrs.stability >= HOLD;

/** `cards`: this word's cards. `used`: whether a diario entry contains it. Returns 0..4. */
export function stageOf(word, cards = [], used = false) {
  if (!word) return 0;
  if (Number.isInteger(word.stageOverride)) return word.stageOverride;
  if (used || word.usedAt) return 4;
  if (cards.some((c) => PRODUCTION.has(c.kind) && holding(c))) return 3;
  if (cards.some((c) => RECOGNITION.has(c.kind) && holding(c))) return 2;
  return 1;
}

/** Every lemma written in a piece of text (a diario entry). */
export function lemmasIn(text, lemmatize) {
  return new Set(tokenize(text).map((t) => lemmatize(t.text)));
}
