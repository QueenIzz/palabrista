// Which capitalized words in a text are names (Marta, Puebla), so they never show as new words.
//
// 1. Capitalized mid-sentence: a name (the old rule).
// 2. A word capitalized mid-sentence anywhere in the text is a name at sentence starts too.
// 3. A capitalized word the dictionary doesn't know (not in the frequency list, the form table or
//    her words) is likely a name, wherever it sits.
// 2 and 3 step back when the same word also appears in lower case in the text ("Pero" and
// "pero"): then it's an ordinary word that happens to start a sentence. All-caps words (headings,
// shouting) are never names.

import { fold, tokenize } from './text.js';

const SENTENCE_END = /[.!?…¿¡:"«“—-]$/;

const capitalized = (w) => w[0] !== w[0].toLocaleLowerCase();
const allCaps = (w) => w.length > 1 && w === w.toLocaleUpperCase() && w !== w.toLocaleLowerCase();
/** Not the first word of a sentence. */
export const midSentence = (text, start) => {
  const before = text.slice(0, start).trimEnd();
  return before.length > 0 && !SENTENCE_END.test(before);
};

/**
 * `texts`: every line of the text (a transcript's segments, a book). `isKnown(word)`: true when
 * the dictionary knows the word; leave it out (or null) while the word lists aren't loaded.
 * Returns isName(word, line, start).
 */
export function nameFinder(texts, isKnown = null) {
  const midCaps = new Set();
  const lower = new Set();
  for (const text of texts) {
    for (const t of tokenize(text)) {
      if (!capitalized(t.text)) lower.add(fold(t.text));
      else if (!allCaps(t.text) && midSentence(text, t.start)) midCaps.add(fold(t.text));
    }
  }
  return (word, text, start) => {
    if (!word || !capitalized(word) || allCaps(word)) return false;
    if (midSentence(text, start)) return true;
    const f = fold(word);
    if (lower.has(f)) return false;
    if (midCaps.has(f)) return true;
    return !!isKnown && !isKnown(word);
  };
}
