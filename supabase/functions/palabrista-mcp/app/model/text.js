// Words and sentences in running text. Pure, DOM-free (the tests, the app and the extension share it).

// A word: letters and combining marks (á, ñ, ü), allowing inner apostrophes and hyphens
// ("hasta-luego" stays one token, "¿Qué?" gives "Qué"). Digits are not words.
const WORD_RE = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu;

/** Every word in `text` with its character span: [{ text, start, end }]. */
export function tokenize(text) {
  const out = [];
  for (const m of String(text).matchAll(WORD_RE)) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

/** The form words are compared and filed by: NFC, lower case. Accents are kept (si ≠ sí). */
export const fold = (word) => String(word).normalize('NFC').toLocaleLowerCase('es').trim();

/** For typed answers: no accents or ñ (no Spanish keyboard needed), no punctuation, one space. */
export const loose = (text) => fold(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();

/** Whether a typed answer matches any of the right ones, accents and case aside. */
export const answerMatches = (typed, rights) => !!loose(typed) && rights.filter(Boolean).some((r) => loose(r) === loose(typed));

const END = /[.!?…]/;
const CLOSERS = /["'»”’)\]]/;

/**
 * Split text into sentences: [{ text, start, end }] (spans into `text`, trimmed).
 * A sentence ends at . ! ? … (plus any closing quotes) followed by a space, or at a line break.
 * Abbreviations ("Sr.") can split early; that only shortens the saved context a little.
 */
export function sentences(text) {
  const s = String(text);
  const out = [];
  let from = 0;
  const push = (to) => {
    let a = from;
    let b = to;
    while (a < b && /\s/.test(s[a])) a++;
    while (b > a && /\s/.test(s[b - 1])) b--;
    if (b > a) out.push({ text: s.slice(a, b), start: a, end: b });
    from = to;
  };
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\n') {
      push(i + 1);
      continue;
    }
    if (!END.test(s[i])) continue;
    let j = i + 1;
    while (j < s.length && (END.test(s[j]) || CLOSERS.test(s[j]))) j++;
    if (j >= s.length || /\s/.test(s[j])) {
      push(j);
      i = j - 1;
    }
  }
  push(s.length);
  return out;
}

/** The sentence containing character `index` (the last one if `index` is past the end). */
export function sentenceAround(text, index) {
  const all = sentences(text);
  return all.find((x) => index >= x.start && index < x.end) || all.find((x) => index < x.start) || all[all.length - 1] || { text: '', start: 0, end: 0 };
}

/** The sentences right before and after the one containing `index` (for a capture's context). */
export function neighbors(text, index) {
  const all = sentences(text);
  const i = all.findIndex((x) => index >= x.start && index < x.end);
  if (i < 0) return { before: '', after: '' };
  return { before: all[i - 1]?.text || '', after: all[i + 1]?.text || '' };
}
