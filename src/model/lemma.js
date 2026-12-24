// Filing every form of a word under one entry: "aproveché", "aprovechando" → "aprovechar".
// The app loads a form → lemma table per language (an open list, bundled later as data; check
// its license before shipping). On top of it sit the person's own fixes: when a capture's
// suggested lemma is corrected, that form is remembered (a `lemmafix:<lang>:<form>` record) and
// wins from then on. With neither, the word is its own lemma.

import { fold, tokenize, accentsLeftOff } from './text.js';

// Accents and ñ off an already folded form. Remembered: the form table is indexed again after each save.
const bareForms = new Map();
function bareForm(f) {
  let b = bareForms.get(f);
  if (b === undefined) bareForms.set(f, b = f.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  return b;
}

/**
 * `table`: { form: lemma } (folded). `fixes`: same shape, the person's corrections.
 * `known` + `lang`: her words, for guessing (Spanish): a form maps to one of HER words when
 * taking off a common ending gets there, and never to a word she doesn't have.
 * `dict`: optional Set of folded base words (from the bundled dictionary) so a real base word
 * like `casa` or `puerta` is never guessed to an unrelated saved word like `caso` or `puerto`.
 *
 * `.all(word)` is for her own typing (no Spanish keyboard): the base word, plus any it could be with
 * accents left off. Her saved words always count ("camion" → camión); an accented form ("comi" →
 * comí → comer) counts only when what she typed isn't a word itself, so "el trabajo" isn't trabajó.
 */
export function makeLemmatizer(table = {}, fixes = {}, { known = null, lang = null, dict = null } = {}) {
  const memo = new Map();
  let bare = null; // accents taken off → [accented spelling, its lemma]; built on first use
  const accented = () => {
    if (bare) return bare;
    bare = new Map();
    const add = (form, lemma, own) => {
      if (!/[^\x00-\x7f]/.test(form)) return;
      const k = bareForm(form);
      if (!bare.has(k)) bare.set(k, []);
      bare.get(k).push({ form, lemma, own });
    };
    for (const w of known || []) add(w, w, true);
    for (const t of [table, fixes]) for (const f of Object.keys(t)) add(f, fixes[f] || t[f], false);
    return bare;
  };
  const lem = (word) => {
    const f = fold(word);
    if (fixes[f] || table[f]) return fixes[f] || table[f];
    if (!known || known.has(f) || dict?.has(f) || lang !== 'es') return f;
    if (!memo.has(f)) memo.set(f, guessSpanish(f, known) || f);
    return memo.get(f);
  };
  lem.all = (word) => {
    const f = fold(word);
    const isWord = !!(fixes[f] || table[f] || known?.has(f) || dict?.has(f));
    const out = new Set([lem(f)]);
    for (const x of accented().get(bareForm(f)) || []) if ((x.own || !isWord) && accentsLeftOff(f, x.form)) out.add(x.lemma);
    return [...out];
  };
  return lem;
}

// Regular endings, longest first. Future and conditional are handled apart (infinitive + ending).
const VERB_ENDINGS = [
  'áramos', 'iéramos', 'ábamos', 'ásemos', 'iésemos', 'asteis', 'isteis', 'ieron', 'ierais', 'ieran', 'ieras', 'iendo', 'yendo', 'aron', 'arais', 'aran', 'aras', 'abais', 'aban', 'abas', 'íamos', 'íais', 'ían', 'ías', 'iera', 'aste', 'iste', 'amos', 'emos', 'imos', 'áis', 'éis', 'ando', 'ados', 'adas', 'idos', 'idas', 'aba', 'ara', 'ase', 'ado', 'ada', 'ido', 'ida', 'ía', 'ió', 'ís', 'as', 'es', 'an', 'en', 'é', 'ó', 'í', 'o', 'a', 'e',
];
const FUT = ['éis', 'emos', 'íamos', 'íais', 'ían', 'ías', 'ía', 'ás', 'án', 'é', 'á'];

/** Spelling changes and stem changes to undo before adding the infinitive ending. */
function stems(stem) {
  const out = new Set([stem]);
  if (stem.endsWith('qu')) out.add(stem.slice(0, -2) + 'c'); // busqué → busc-ar
  if (stem.endsWith('gu')) out.add(stem.slice(0, -2) + 'g'); // llegué → lleg-ar
  if (stem.endsWith('c')) out.add(stem.slice(0, -1) + 'z'); // empecé → empez-ar
  if (stem.endsWith('j')) out.add(stem.slice(0, -1) + 'g'); // cojo → coger
  if (stem.endsWith('zc')) out.add(stem.slice(0, -2) + 'c'); // conozco → conocer
  for (const s of [...out]) {
    const m = s.match(/^(.*)(ue|ie|i)([^aeiouáéíóú]*)$/); // puedo → pod-er, quiero → quer-er, pido → ped-ir
    if (m) out.add(m[1] + (m[2] === 'ue' ? 'o' : 'e') + m[3]);
  }
  return out;
}

export function guessSpanish(f, known) {
  const hit = (w) => (known.has(w) ? w : null);
  // nouns and adjectives: plural, feminine
  for (const [end, repl] of [['ces', 'z'], ['es', ''], ['s', ''], ['as', 'o'], ['a', 'o'], ['os', 'o']]) {
    if (f.endsWith(end) && f.length > end.length + 1) {
      const w = hit(f.slice(0, -end.length) + repl);
      if (w) return w;
    }
  }
  // future / conditional: the infinitive plus an ending
  for (const end of FUT) {
    if (f.endsWith(end)) {
      const inf = f.slice(0, -end.length);
      if (/(ar|er|ir)$/.test(inf) && hit(inf)) return inf;
    }
  }
  for (const end of VERB_ENDINGS) {
    if (!f.endsWith(end) || f.length - end.length < 2) continue;
    for (const s of stems(f.slice(0, -end.length))) {
      for (const inf of ['ar', 'er', 'ir']) {
        const w = hit(s + inf);
        if (w) return w;
      }
    }
  }
  return null;
}

/** Record key for one word of one language: every form of it points here. */
export const wordKey = (lang, lemma) => `word:${lang}:${fold(lemma)}`;

/** The person's lemma fixes for a language, from `lemmafix:` records ({ form, lemma }). */
export function fixesFrom(records, lang) {
  const out = {};
  for (const r of records) if (r.lang === lang) out[fold(r.form)] = fold(r.lemma);
  return out;
}

// Strong Spanish context cues for ambiguous homographs (e.g. "el camino" vs "yo camino",
// "un vino" vs "él vino", "mi traje" vs "no traje"). Weak clitics like `la`, `me`, `te`, `se`
// are intentionally excluded ("la visita" can be noun or verb): when unsure, keep defaultLemma.
const STRONG_NOUN_BEFORE = new Set([
  'el', 'un', 'una', 'unos', 'unas', 'del', 'al',
  'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'nuestro', 'nuestra', 'nuestros', 'nuestras',
  'este', 'esta', 'estos', 'estas', 'ese', 'esa', 'esos', 'esas', 'aquel', 'aquella', 'aquellos', 'aquellas',
  'otro', 'otra', 'otros', 'otras', 'mucho', 'mucha', 'muchos', 'muchas', 'poco', 'poca', 'pocos', 'pocas',
  'todo', 'toda', 'todos', 'todas', 'cada', 'algún', 'alguna', 'ningún', 'ninguna',
  'qué', 'cuánto', 'cuánta', 'buen', 'gran', 'mal', 'primer', 'tercer',
  'sin', 'con', 'en', 'por', 'para', 'de', 'sobre', 'hacia', 'entre', 'durante', 'tras', 'mediante',
]);
const STRONG_VERB_BEFORE = new Set([
  'yo', 'tú', 'él', 'ella', 'usted', 'nosotros', 'nosotras', 'ellos', 'ellas', 'ustedes',
  'quien', 'quién', 'nadie', 'alguien',
  'no', 'nunca', 'jamás', 'siempre', 'ya', 'todavía', 'aún', 'también', 'tampoco', 'casi', 'apenas',
  'ahora', 'hoy', 'ayer', 'mañana', 'luego', 'después', 'entonces',
  'que', 'cuando', 'si', 'porque', 'aunque', 'mientras', 'donde',
]);

/**
 * Pick the most likely candidate from `options` (`[{ lemma, pos }]`) for an ambiguous surface form
 * in `sentence` at character offset `start`, using only strong preceding cues. Falls back to
 * `defaultLemma` whenever the sentence context is weak or neutral.
 */
export function disambiguateInSentence(form, sentence, start, options, defaultLemma) {
  if (!Array.isArray(options) || options.length < 2) {
    return { lemma: defaultLemma || fold(form), pos: options?.[0]?.pos || '' };
  }
  const def = options.find((o) => o.lemma === fold(defaultLemma)) || options[0];
  // Only apply POS-based cues when options actually differ in POS (e.g. noun vs verb, not verb vs verb like ir/ver).
  const distinctPos = new Set(options.map((o) => o.pos).filter(Boolean));
  if (distinctPos.size < 2) return def;
  const uniqueByPos = (p) => {
    const hits = options.filter((o) => o.pos === p);
    return hits.length === 1 ? hits[0] : null;
  };
  if (sentence && typeof start === 'number' && start > 0) {
    const before = tokenize(sentence.slice(0, start));
    const prev = before.length ? fold(before[before.length - 1].text) : '';
    if (prev) {
      if (STRONG_NOUN_BEFORE.has(prev) && uniqueByPos('noun')) return uniqueByPos('noun');
      if (STRONG_VERB_BEFORE.has(prev) && uniqueByPos('verb')) return uniqueByPos('verb');
    }
  }
  return def;
}
