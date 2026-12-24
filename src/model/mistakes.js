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

const GENDER_SLASH_RE = /([\p{L}]{2,})(o\/a|os\/as)(?![\p{L}])/gu;

function expandSlashChunk(chunk) {
  if (!chunk.includes('/')) return [chunk];
  // Gender suffix shorthand: "cansado/a" → "cansado", "cansada"; "cansados/as" → "cansados", "cansadas".
  if (GENDER_SLASH_RE.test(chunk)) {
    GENDER_SLASH_RE.lastIndex = 0;
    const masc = chunk.replace(GENDER_SLASH_RE, (_, stem, suf) => (suf === 'os/as' ? `${stem}os` : `${stem}o`));
    const fem = chunk.replace(GENDER_SLASH_RE, (_, stem, suf) => (suf === 'os/as' ? `${stem}as` : `${stem}a`));
    return [chunk, masc, fem];
  }
  // Single-token slash (no spaces): "fui/estuve", "y/e".
  if (!/\s/.test(chunk)) {
    const parts = chunk.split('/').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2 && (parts.every((p) => p.length >= 2) || parts.every((p) => p.length === 1))) {
      return [chunk, ...parts];
    }
    return [chunk];
  }
  // Inline single-token slash inside a phrase: "el/la estudiante" → "el estudiante", "la estudiante";
  // "voy a/al cine" → "voy a cine", "voy al cine".
  const tokens = chunk.split(/\s+/);
  const slashIdx = tokens.reduce((acc, t, i) => (t.includes('/') ? [...acc, i] : acc), []);
  if (slashIdx.length === 1) {
    const i = slashIdx[0];
    const parts = tokens[i].split('/').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const prev = i > 0 ? fold(tokens[i - 1]) : '';
      const next = i + 1 < tokens.length ? fold(tokens[i + 1]) : '';
      const createsDup = parts.some((p) => {
        const fp = fold(p);
        return (prev && fp === prev) || (next && fp === next);
      });
      if (!createsDup) {
        return [chunk, ...parts.map((p) => [...tokens.slice(0, i), p, ...tokens.slice(i + 1)].join(' '))];
      }
      // Unspaced clause-level slash where the first option repeats the next word ("gripe/la gripe").
      const clauses = chunk.split('/').map((p) => p.trim()).filter(Boolean);
      if (clauses.length >= 2 && clauses.every((p) => p.length >= 2)) return [chunk, ...clauses];
    }
  }
  return [chunk];
}

/**
 * Accepted typed answers for a Mistake card: `right`, any structured `alts`, and `/`-separated
 * options (e.g. "gripe / la gripe" → ["gripe / la gripe", "gripe", "la gripe"],
 * "el/la estudiante" → ["el/la estudiante", "el estudiante", "la estudiante"]).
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
      for (const expanded of expandSlashChunk(chunk)) add(expanded);
    }
  }
  return out;
}

/**
 * Build the saved mistake record after a Mistake-sheet edit. Clears hidden `alts` (explicit `null`
 * so sync merges keep the clear) whenever `wrong` or `right` changed.
 */
export function applyMistakeEdit(existing, { id, lang, wrong, right, why, lemma }, now = Date.now()) {
  const nextWrong = String(wrong || '').trim();
  const nextRight = String(right || '').trim();
  const base = existing ? { ...existing } : { id, lang, where: '', createdAt: now };
  const textChanged = existing && (nextWrong !== String(existing.wrong || '').trim() || nextRight !== String(existing.right || '').trim());
  return {
    ...base,
    ...(textChanged && existing.alts ? { alts: null } : {}),
    wrong: nextWrong,
    right: nextRight,
    why: String(why || '').trim(),
    lemma: String(lemma || '').trim() ? fold(lemma) : null,
    updatedAt: now,
  };
}
