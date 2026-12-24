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

/** She tapped "Got it" (`resolvedAt`): kept and searchable, but out of the hint and Past mistakes. */
export const isResolved = (m) => !!m?.resolvedAt;

/** When a mistake was last made (a repeat counts), else when it was noted. */
export const mistakeSeenAt = (m) => m?.lastSeenAt || m?.createdAt || 0;

/**
 * The diario's "Get this one right today": one of the `size` most recently made mistakes she hasn't
 * retired, a different one each `day`. Kinds she marked struggling (`categories` of mistakecats) go first.
 */
export function pickDiarioMistake(list, { day = 0, categories = {}, size = 5 } = {}) {
  const struggling = (m) => (categories?.[m.category]?.status === 'struggling' ? 1 : 0);
  const pool = list.filter((m) => !isResolved(m))
    .sort((a, b) => struggling(b) - struggling(a) || mistakeSeenAt(b) - mistakeSeenAt(a))
    .slice(0, size);
  return pool.length ? pool[((day % pool.length) + pool.length) % pool.length] : null;
}

// Gender shorthand: "cansado/a", "cansados/as", "profesor/a", "inglés/a", "profesores/as".
const GENDER_O_RE = /(\p{L}{2,})(o\/a|os\/as)(?!\p{L})/gu;
const GENDER_CONS_RE = /(\p{L}{2,}(?:or|és|án|ón|ín|ol))\/a(?!\p{L})/gu;
const GENDER_CONS_PL_RE = /(\p{L}{2,}(?:or|es|an|on|in|ol))es\/as(?!\p{L})/gu;
const PLAIN = { á: 'a', é: 'e', í: 'i', ó: 'o' };
const spellOutGender = (text) => text
  .replace(GENDER_O_RE, (_, stem, suf) => (suf === 'os/as' ? `${stem}os/${stem}as` : `${stem}o/${stem}a`))
  .replace(GENDER_CONS_PL_RE, '$1es/$1as')
  .replace(GENDER_CONS_RE, (all, m) => ([...m].length < 5 ? all : `${m}/${m.replace(/[áéíó](?=[sn]$)/, (v) => PLAIN[v])}a`));

// Small words that swap for each other in one spot ("el/la estudiante", "voy a/al cine").
const SMALL = new Set(('el la los las lo le les un una unos unas al del a ante con contra de desde en entre hacia hasta para por según sin sobre tras '
  + 'y e o u ni que si me te se nos mi mis tu tus su sus yo tú él ella usted nosotros nosotras ellos ellas ustedes '
  + 'este esta estos estas ese esa esos esas aquel aquella').split(' ').map(loose));
const isSmall = (w) => SMALL.has(loose(w));
const ARTICLES = [['el', 'la'], ['los', 'las'], ['un', 'una'], ['unos', 'unas'], ['este', 'esta'], ['ese', 'esa'], ['estos', 'estas'], ['esos', 'esas'], ['lo', 'la']];
/** "niño/niña", "el/la": the masculine and the feminine of one word, in that order. */
const isGenderPair = (parts) => {
  if (parts.length !== 2) return false;
  const [m, f] = parts.map(loose);
  return ARTICLES.some(([x, y]) => x === m && y === f) || f === `${m}a` || f === m.replace(/o(s?)$/, 'a$1') || f === m.replace(/es$/, 'as');
};
const alike = (a, b) => loose(a).slice(0, 3) === loose(b).slice(0, 3) && loose(a).length > 3;

/** One slash-separated piece, spelled out as each full answer it stands for. */
function expandSlashChunk(raw) {
  const chunk = spellOutGender(raw);
  if (!chunk.includes('/')) return [chunk];
  const sides = chunk.split('/').map((p) => p.trim()).filter(Boolean);
  if (sides.length < 2) return [];
  const tokens = chunk.split(/\s+/);
  // One word on each side: "fui/estuve", "y/e".
  if (tokens.length === 1) {
    return sides.every((p) => p.length >= 2) || sides.every((p) => p.length === 1) || sides.every(isSmall) ? sides : [];
  }
  const slots = tokens.map((t) => t.split('/').filter(Boolean));
  const swaps = slots.filter((p) => p.length > 1);

  // Whole phrases: they start alike ("tengo gripe/tengo la gripe"), or the slash sits between a small
  // word and a full one, which can't trade places ("un amigo/una amiga", "gripe/la gripe").
  const firsts = sides.map((p) => loose(p.split(/\s+/)[0]));
  const startAlike = tokens[0].split('/').length === 1 && firsts.every((w) => w === firsts[0]);
  const mixed = swaps.some((p) => p.some(isSmall) && !p.every(isSmall));
  if (startAlike || mixed) return sides;

  // Otherwise the words at the slash trade places. Gendered ones agree, so "el/la niño/niña" is never "el niña".
  let inline;
  if (swaps.length > 1 && swaps.every(isGenderPair)) inline = [0, 1].map((i) => slots.map((p) => p[i] ?? p[0]).join(' '));
  else inline = slots.reduce((acc, p) => acc.flatMap((head) => p.map((w) => [...head, w])), [[]]).slice(0, 16).map((ws) => ws.join(' '));

  // Two full words with more words on both sides can be read either way ("es bueno/está bien",
  // "estoy muy cansado/agotado hoy"). Take both: better than marking a right answer wrong.
  const eitherWay = swaps.length === 1 && !swaps[0].every(isSmall) && !alike(swaps[0][0], swaps[0][1]) && sides.every((p) => /\s/.test(p));
  return eitherWay ? [...inline, ...sides] : inline;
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
    const chunks = entry.split(/\s+\/\s*|\s*\/\s+/).filter(Boolean); // a space on either side is enough
    for (const chunk of chunks) {
      for (const expanded of expandSlashChunk(chunk)) add(expanded);
    }
  }
  return out;
}

/** A list of other right answers, tidied: no blanks, no repeats, none that is just `right` again; 4 at most. */
export function cleanAlts(alts, right = '') {
  const seen = new Set([loose(right)]);
  return (Array.isArray(alts) ? alts : []).map((a) => String(a || '').trim())
    .filter((a) => loose(a) && !seen.has(loose(a)) && seen.add(loose(a))).slice(0, MAX_ALTS);
}
export const MAX_ALTS = 4;

/**
 * Build the saved mistake record after a Mistake-sheet edit. `alts` is what the sheet shows; without
 * it, a changed `wrong` or `right` clears the old ones. Cleared is an explicit `null`, so sync merges
 * keep it. `resolvedAt` stays as it was.
 */
export function applyMistakeEdit(existing, { id, lang, wrong, right, why, lemma, alts }, now = Date.now()) {
  const nextWrong = String(wrong || '').trim();
  const nextRight = String(right || '').trim();
  const base = existing ? { ...existing } : { id, lang, where: '', createdAt: now };
  const textChanged = existing && (nextWrong !== String(existing.wrong || '').trim() || nextRight !== String(existing.right || '').trim());
  const nextAlts = alts ? cleanAlts(alts, nextRight) : textChanged ? [] : base.alts || [];
  return {
    ...base,
    ...(nextAlts.length ? { alts: nextAlts } : base.alts ? { alts: null } : {}),
    wrong: nextWrong,
    right: nextRight,
    why: String(why || '').trim(),
    lemma: String(lemma || '').trim() ? fold(lemma) : null,
    updatedAt: now,
  };
}
