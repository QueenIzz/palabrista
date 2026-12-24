// Mistakes: what she said, the fix, and the word the fix is about (so it shows on that word).

import { tokenize, fold, loose } from './text.js';

/**
 * The word a mistake is about: the first word of the fix that wasn't in what she said (accents
 * aside), as its base word. "Soy aburrida" → "Estoy aburrida" is about estar. `lemmatize` maps a
 * form to its base word; `isWord(lemma)` says whether she has that word (preferred when given).
 */
export function mistakeLemma(wrong, right, lemmatize = fold, isWord = null) {
  const said = new Set(tokenize(wrong).map((t) => loose(t.text)));
  const all = tokenize(right);
  const changed = all.filter((t) => !said.has(loose(t.text))).map((t) => lemmatize(t.text));
  if (!changed.length) return null;
  // A word of hers that changed; else one of hers in the fix ("la problema" → "el problema" is
  // about problema); else the first word that changed.
  return (isWord && (changed.find(isWord) || all.map((t) => lemmatize(t.text)).find(isWord))) || changed[0];
}

/** A mistake's word: the one she set, else the guess. */
export const lemmaOfMistake = (m, lemmatize, isWord) => m.lemma ?? mistakeLemma(m.wrong || '', m.right || '', lemmatize, isWord);

/**
 * Accepted typed answers for a Mistake card: `right`, any structured `alts`, and `/`-separated
 * options (e.g. "gripe / la gripe" → ["gripe / la gripe", "gripe", "la gripe"]).
 */
export function mistakeAnswers(mistake) {
  if (!mistake) return [];
  const raw = [mistake.right, ...(Array.isArray(mistake.alts) ? mistake.alts : [])]
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  const out = [];
  const add = (s) => {
    const t = s.trim();
    if (t && !out.includes(t)) out.push(t);
  };
  for (const entry of raw) {
    add(entry);
    if (!entry.includes('/')) continue;
    const chunks = /\s+\/\s+/.test(entry) ? entry.split(/\s+\/\s+/) : [entry];
    for (const chunk of chunks) {
      add(chunk);
      if (!chunk.includes('/')) continue;
      if (/[\p{L}]{2,}o\/a(?![\p{L}])/u.test(chunk)) {
        add(chunk.replace(/([\p{L}]{2,})o\/a(?![\p{L}])/gu, '$1o'));
        add(chunk.replace(/([\p{L}]{2,})o\/a(?![\p{L}])/gu, '$1a'));
        continue;
      }
      const parts = chunk.split('/').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2 && (parts.every((p) => p.length >= 2) || (!/\s/.test(chunk) && parts.every((p) => p.length === 1)))) {
        for (const p of parts) add(p);
      }
    }
  }
  return out;
}
