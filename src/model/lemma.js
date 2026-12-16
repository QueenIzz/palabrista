// Filing every form of a word under one entry: "aproveché", "aprovechando" → "aprovechar".
// The app loads a form → lemma table per language (an open list, bundled later as data; check
// its license before shipping). On top of it sit the person's own fixes: when a capture's
// suggested lemma is corrected, that form is remembered (a `lemmafix:<lang>:<form>` record) and
// wins from then on. With neither, the word is its own lemma.

import { fold } from './text.js';

/**
 * `table`: { form: lemma } (folded). `fixes`: same shape, the person's corrections.
 * `known` + `lang`: her words, for guessing (Spanish): a form maps to one of HER words when
 * taking off a common ending gets there, and never to a word she doesn't have.
 */
export function makeLemmatizer(table = {}, fixes = {}, { known = null, lang = null } = {}) {
  const memo = new Map();
  return (word) => {
    const f = fold(word);
    if (fixes[f] || table[f]) return fixes[f] || table[f];
    if (!known || known.has(f) || lang !== 'es') return f;
    if (!memo.has(f)) memo.set(f, guessSpanish(f, known) || f);
    return memo.get(f);
  };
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
