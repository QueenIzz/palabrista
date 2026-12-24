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

/**
 * Whether `typed` is `right` with accents (or ñ) left off: "camion" for "camión". One way only: an
 * accent she did type has to be there, so "sí" is never "si".
 */
export function accentsLeftOff(typed, right) {
  const a = [...fold(typed)];
  const b = [...fold(right)];
  return a.length === b.length && a.every((c, i) => c === b[i] || c === loose(b[i]));
}

/** Every base word a written word may be: `lem.all` (accents left off) when there is one, else just `lem`. */
export const lemmasOf = (lem, word) => (lem.all ? lem.all(word) : [lem(word)]);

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

const PRONOUNS = new Set(['me', 'te', 'se', 'nos']);
const CLITIC_END = /(?:me|te|se|nos)$/;
const VERB_INF = /(?:ar|er|ir|ír)$/;
const PRON_INF = /(?:ar|er|ir|ír)se$/;
const SENT_BREAK = /[.!?\n]/;

function phraseWordMatches(pw, toks, ti, lem, typed) {
  if (ti >= toks.length) return 0;
  const f = fold(toks[ti].text);
  const same = (w) => f === w || (typed && accentsLeftOff(f, w));
  const isLem = (word, base) => (typed ? lemmasOf(lem, word).includes(base) : lem(word) === base);
  if (pw.length >= 5 && PRON_INF.test(pw)) {
    const base = pw.slice(0, -2);
    if (same(pw)) return 1;
    if (CLITIC_END.test(f)) {
      const stripped = f.replace(CLITIC_END, '');
      if (stripped.length >= 2 && isLem(stripped, base)) return 1;
    }
    if (PRONOUNS.has(f) && ti + 1 < toks.length && isLem(toks[ti + 1].text, base)) return 2;
    return 0;
  }
  if (same(pw)) return 1;
  if (pw !== 'por' && pw.length >= 2 && VERB_INF.test(pw) && isLem(toks[ti].text, pw)) return 1;
  return 0;
}

/**
 * Find saved multi-word phrases inside `text`, including conjugated & pronominal verb forms
 * (e.g. "echar de menos" → "echo de menos", "darse cuenta" → "me di cuenta").
 * Returns non-overlapping longest-first matches: [{ phrase, start, end, startIdx, endIdx }].
 * `typed`: the text is her own writing (the diario), so missing accents are fine.
 */
export function findPhrases(text, phrases, lem = fold, { typed = false } = {}) {
  const list = [...(phrases || [])].filter((p) => p && /\s/.test(p));
  if (!list.length || !text) return [];
  const toks = tokenize(text);
  if (toks.length < 2) return [];
  const parsed = list.map((phrase) => ({ phrase, words: tokenize(phrase).map((t) => fold(t.text)) })).filter((x) => x.words.length >= 2);
  const hits = [];
  for (const { phrase, words } of parsed) {
    for (let i = 0; i < toks.length; i++) {
      let ti = i;
      let ok = true;
      for (let wi = 0; wi < words.length; wi++) {
        const step = phraseWordMatches(words[wi], toks, ti, lem, typed);
        if (!step) { ok = false; break; }
        if (wi > 0 && SENT_BREAK.test(text.slice(toks[ti - 1].end, toks[ti].start))) { ok = false; break; }
        if (step === 2 && SENT_BREAK.test(text.slice(toks[ti].end, toks[ti + 1].start))) { ok = false; break; }
        ti += step;
      }
      if (ok && ti > i) {
        hits.push({ phrase, start: toks[i].start, end: toks[ti - 1].end, startIdx: i, endIdx: ti - 1 });
      }
    }
  }
  hits.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const out = [];
  let lastEnd = -1;
  for (const h of hits) {
    if (h.startIdx > lastEnd) {
      out.push(h);
      lastEnd = h.endIdx;
    }
  }
  return out;
}

/**
 * If a word's gloss mentions a Spanish idiom ("de repente: suddenly", "agreement; de acuerdo: OK")
 * that actually appears around `[start, end]` in `sentence`, return `{ phrase, meaning, start, end }`.
 */
export function suggestIdiom(sentence, start, end, gloss, lem = fold) {
  if (!sentence || !gloss) return null;
  const parts = String(gloss).split(';');
  for (const part of parts) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const cand = part.slice(0, colon).replace(/^[¿¡\s]+|[?!\s]+$/g, '').trim();
    const meaning = part.slice(colon + 1).trim();
    if (!meaning || !/\s/.test(cand)) continue;
    const matches = findPhrases(sentence, [fold(cand)], lem);
    const hit = matches.find((m) => m.start <= start && m.end >= end && (m.start < start || m.end > end));
    if (hit) return { phrase: fold(cand), meaning, start: hit.start, end: hit.end };
  }
  return null;
}

/**
 * Remove target-language leaks from a Recall ("Say it in Español") prompt, e.g.
 * "to make fun of (burlarse de)" → "to make fun of", "de repente: suddenly" → "suddenly".
 * Bare English cognates ("idea", "hospital") are untouched.
 */
export function sanitizeProducePrompt(prompt, answer) {
  const text = String(prompt || '').trim();
  const ans = loose(answer || '');
  if (!text || !ans) return text;
  const targets = new Set([ans]);
  if (ans.length >= 5 && /(?:ar|er|ir)se$/.test(ans)) targets.add(ans.slice(0, -2));
  const mentionsTarget = (chunk) => {
    const words = loose(chunk).split(' ').filter(Boolean);
    return words.some((w) => targets.has(w) || (w.length >= 5 && /(?:ar|er|ir)se$/.test(w) && targets.has(w.slice(0, -2))));
  };
  // 1. Strip parentheticals containing the target word: "to make fun of (burlarse de)" → "to make fun of"
  let out = text.replace(/\s*\(([^)]+)\)/g, (full, inner) => (mentionsTarget(inner) ? '' : full));
  // 2. Strip "<spanish phrase>: " prefixes in semicolon clauses when the prefix mentions the target
  out = out.split(';').map((part) => {
    const trimmed = part.trim();
    const colon = trimmed.indexOf(':');
    if (colon > 0 && mentionsTarget(trimmed.slice(0, colon))) {
      return trimmed.slice(colon + 1).trim();
    }
    return trimmed;
  }).filter(Boolean).join('; ');
  out = out.replace(/\s{2,}/g, ' ').replace(/^[,;\s]+|[,;\s]+$/g, '').trim();
  return out || text;
}
