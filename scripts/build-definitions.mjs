// Builds dictionary-backed Spanish definitions, POS tags, and junk scrubbing for data/es/frequency.json.
// Reads Kaikki Spanish Wiktionary extract (CC BY-SA 4.0) + existing scripts/es-meanings.txt,
// writes scripts/es-words.tsv (single source of truth), updates scripts/es-meanings.txt, and
// updates data/es/frequency.json (preserving retired meanings and keeping forms.json untouched).
//
// Usage: node scripts/build-definitions.mjs <kaikki-10k.json> [doozan.csv] [curated.txt]
import { readFile, writeFile } from 'node:fs/promises';
import { fold } from '../src/model/text.js';

const [kaikkiPath, doozanPath, curatedPath] = process.argv.slice(2);
if (!kaikkiPath) {
  console.error('Usage: node scripts/build-definitions.mjs <kaikki-10k.json> [doozan.csv] [curated.txt]');
  process.exit(1);
}

const DOOZAN_POS = { v: 'verb', n: 'noun', adj: 'adj', adv: 'adv', prep: 'prep', conj: 'conj', pron: 'pron', art: 'det', det: 'det', num: 'num', interj: 'intj' };

function loadDoozanPos(csvText) {
  const out = new Map(); // lemma -> primary pos (from highest-count row)
  const lines = csvText.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n').filter(Boolean);
  for (const line of lines.slice(1)) {
    const c = line.split(',');
    const lemma = fold(c[1] || '');
    const pos = DOOZAN_POS[(c[2] || '').trim()];
    const count = Number(c[3]) || 0;
    if (!lemma || !pos) continue;
    const prev = out.get(lemma);
    if (!prev || count > prev[1]) out.set(lemma, [pos, count]);
  }
  return new Map([...out].map(([k, [p]]) => [k, p]));
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Confirmed junk / non-vocabulary to remove from the ranked Common Words deck.
// Their old forms stay in forms.json, and any retired words with real meanings keep them in
// frequency.json.meanings so existing saved words still work seamlessly.
const DROP_JUNK = new Set([
  // Missing / non-Spanish / typos / foreign leaks
  'bond', 'machine', 'seer', 'della', 'prest', 'car', 'pol', 'still', 'blues', 'ranking', 'et', 'ne',
  'führer', 'reich', 'mclaren', 'disney', 'halloween', 'iphone', 'xbox', 'chi', 'pen', 'ka', 'adema',
  // Abbreviations / acronyms / titles with dots
  'sr.', 'sra.', 'may.', 'jun.', 'cd', 'up', 'dj', 'ram', 'ceo', 'pc', 'gps', 'dvd', 'uci', 'vih',
  'ong', 'ac', 'cv', 'pj', 'usb', 'tc', 'rae', 'iva', 'toc', 'ml', 'ies', 'dni', 'lp', 'arn', 'ela',
  'pr', 'bb', 'av',
  // Unaccented duplicates & old accents
  'mio', 'adios', 'record', 'dolar', 'algun', 'guión',
  // Unlemmatized English/Spanish plurals that duplicated existing singular lemmas
  'fans', 'robots', 'pizzas', 'tickets', 'audiencias', 'granadas', 'marinas', 'coronas', 'villas',
  'sierras', 'conchas', 'correas', 'calderas', 'margaritas', 'chinas', 'gays', 'papas', 'ligas',
]);

// Hand-cleaned replacements for all 86 colon-spoiling glosses and top-3k sense upgrades.
// No gloss here gives away its own Spanish lemma on Recall prompts.
const CURATED_OVERRIDES = {
  acuerdo: 'agreement; OK, agreed',
  tal: "such; how's it going (with qué)",
  favor: 'favor; please (with por)',
  acabar: 'to finish; to have just done (+ de)',
  verdad: 'truth; right?',
  gustar: 'to like, to please',
  fin: 'end; at last (with por)',
  razón: 'reason; to be right (with tener)',
  embargo: 'seizure, embargo; however (with sin)',
  esposo: 'husband, spouse',
  través: 'across, through (with a … de)',
  acercar: 'to bring closer; to approach (refl.)',
  vuelta: 'turn, return; walk, stroll',
  supuesto: 'supposed, assumed; of course (with por)',
  pesar: 'to weigh; regret; despite (with a … de)',
  falta: 'lack; mistake; to be needed (with hacer)',
  debido: 'due, proper; due to (+ a)',
  partir: 'to leave, to split; starting from (with a … de)',
  cumplir: 'to fulfill; to turn (an age)',
  levantar: 'to lift; to get up (refl.)',
  ocupar: 'to occupy; to take care of (refl.)',
  respecto: 'regarding, with respect to',
  cabo: 'end, tip; corporal; after all (in set phrase)',
  casar: 'to marry; to get married (refl.)',
  echar: 'to throw, to pour; to miss (with de menos)',
  siquiera: 'even; not even (with ni)',
  pena: 'pity, sorrow; worth it (in set phrase)',
  marcha: 'march; gear; running, underway',
  sentar: 'to seat; to sit down (refl.)',
  encargar: 'to order; to be in charge of (refl.)',
  prestar: 'to lend; to pay (attention)',
  marchar: 'to march; to leave (refl.)',
  acordar: 'to agree; to remember (refl.)',
  despedir: 'to fire; to say goodbye (refl.)',
  gusto: 'taste, pleasure',
  menudo: 'small, tiny; often (with a)',
  absoluto: 'absolute; not at all (with en)',
  encantar: 'to love, to delight',
  arreglar: 'to fix; to get ready (refl.)',
  permiso: 'permission; excuse me (with con)',
  bastar: 'to be enough',
  perdonar: 'to forgive, to excuse',
  propósito: 'purpose; on purpose, by the way (with a)',
  calor: 'heat, warmth',
  enterar: 'to inform; to find out (refl.)',
  rendir: 'to yield, to perform; to give up (refl.)',
  fijar: 'to fix, to set; to notice (refl.)',
  mudar: 'to change; to move house (refl.)',
  hambre: 'hunger',
  disculpar: 'to excuse; to apologize (refl.)',
  montón: 'pile, heap; a lot',
  callar: 'to silence; to be quiet (refl.)',
  vestir: 'to dress; to get dressed (refl.)',
  conformar: 'to make up; to settle for (refl.)',
  alegrar: 'to cheer up; to be glad (refl.)',
  bordo: "ship's side; on board (with a)",
  gana: 'desire, urge; to feel like (with tener)',
  puesta: 'setting (of the sun); staging',
  continuación: 'continuation; next, below (with a)',
  señorito: 'young gentleman; miss (fem.)',
  enamorar: 'to make fall in love; to fall in love (refl.)',
  trampa: 'trap; cheating',
  divertir: 'to entertain; to have fun (refl.)',
  repente: 'suddenly (with de)',
  atrever: 'to dare (refl.)',
  prisa: 'hurry, rush',
  pico: 'peak; beak; and a bit',
  onda: "wave; vibe; what's up? (Mexico)",
  deshacer: 'to undo; to get rid of (refl.)',
  comprometer: 'to commit; to get engaged (refl.)',
  brujo: 'wizard, sorcerer; witch (fem.)',
  gracia: 'grace; wit, humor',
  portar: 'to carry; to behave (refl.)',
  equivocar: 'to mistake; to be wrong (refl.)',
  obstante: 'however, nevertheless (with no)',
  lamento: 'lament, groan',
  comportar: 'to entail; to behave (refl.)',
  actualidad: 'current affairs; nowadays',
  ánimo: 'spirit, mood; cheer up!',
  torno: 'lathe; around (with en … a)',
  oponer: 'to oppose (refl.)',
  acostar: 'to put to bed; to go to bed (refl.)',
  librar: 'to free; to get out of (refl.)',
  acostumbrar: 'to accustom; to get used to (refl.)',
  suicidar: 'to kill oneself (refl.)',
  ida: 'going, outbound trip',
  // Additional top-3k sense upgrades caught by audit
  estratégico: 'strategic',
  tomado: 'taken; drunk (LatAm)',
  choque: 'crash, collision; clash; shock',
  oficio: 'trade, occupation, craft',
  // Common diminutives / superlatives / forms kept in the list
  poquito: 'a tiny bit, a little bit',
  jovencito: 'young man, youngster',
  hermanito: 'little brother',
  mismísimo: 'very same, the exact',
  abuelito: 'grandpa, grandfather',
  buenísimo: 'really good, delicious, great',
  santísimo: 'most holy, blessed',
  bellísimo: 'gorgeous, very beautiful',
  gordito: 'chubby, plump',
  conejito: 'bunny, little rabbit',
  pequeñito: 'tiny, very small',
  niñito: 'little boy, small child',
  altísimo: 'very tall, very high',
  solito: 'all alone, by oneself',
  pobrecito: 'poor thing',
  bajito: 'short; quietly, softly',
  grandísimo: 'huge, enormous',
  filme: 'film, movie',
  básquet: 'basketball',
  modales: 'manners',
  ende: 'therefore (with por)',
  humar: 'to smoke, to emit smoke',
  antemano: 'in advance, beforehand (with de)',
  cacto: 'cactus',
  temporario: 'temporary',
  bici: 'bike, bicycle',
  sida: 'AIDS',
  logo: 'logo',
  mega: 'megabyte; mega',
  expo: 'expo, exhibition',
  peli: 'movie, flick',
  sexy: 'sexy',
  obsoleto: 'obsolete, outdated',
  cosita: 'little thing',
  chiquillo: 'kid, little boy',
  hackear: 'to hack',
  feriado: 'holiday, public holiday (LatAm)',
  hacker: 'hacker',
  cucharada: 'spoonful, tablespoonful',
  fechado: 'dated (marked with a date)',
  medioambiente: 'environment (natural)',
  gil: 'fool, idiot (colloq., LatAm)',
  medianoche: 'midnight',
  olvido: 'oblivion, forgetting',
  contenedor: 'container; dumpster',
  gama: 'range, lineup; color scale',
  perrito: 'puppy, little dog; hot dog',
  vegetación: 'vegetation, plant life',
  extremidad: 'limb; extremity, end',
  pedófilo: 'pedophile',
  violado: 'violated, broken; raped',
  doméstico: 'domestic, household',
  comensal: 'diner, dining companion',
  borrador: 'draft; eraser',
  as: 'ace (cards, expert)',
};

const POS_MAP = {
  verb: 'verb',
  noun: 'noun',
  adj: 'adj',
  adv: 'adv',
  prep: 'prep',
  conj: 'conj',
  pron: 'pron',
  det: 'det',
  article: 'det',
  num: 'num',
  intj: 'intj',
  contraction: 'prep',
  phrase: 'phrase',
  prep_phrase: 'phrase',
};

const POS_PRIORITY = ['verb', 'noun', 'adj', 'adv', 'prep', 'conj', 'pron', 'det', 'num', 'intj', 'phrase'];

function pickPos(entries, preferredPos = '') {
  const usable = (entries || []).filter((e) => !e.isCap && !e.isFormOnly && POS_MAP[e.pos]);
  const pool = usable.length ? usable : (entries || []).filter((e) => POS_MAP[e.pos]);
  if (preferredPos && pool.some((e) => POS_MAP[e.pos] === preferredPos)) return preferredPos;
  if (!pool.length) return preferredPos || '';
  pool.sort((a, b) => (b.senses?.length || 0) - (a.senses?.length || 0) || POS_PRIORITY.indexOf(POS_MAP[a.pos]) - POS_PRIORITY.indexOf(POS_MAP[b.pos]));
  return POS_MAP[pool[0].pos] || preferredPos || '';
}

const SKIP_SENSE_RE = /^(?:misspelling|obsolete|archaic|dated|alternative (?:spelling|form)|eye dialect|clipping of|initialism of|acronym of|abbreviation of|plural of|feminine of|masculine of|diminutive of|augmentative of|superlative of|past participle of|present participle of|gerund of|inflection of|ellipsis of|apocopic form of|synonym of|contraction of|letter of the|name of the letter)/i;
const VOS_RE = /\b(?:vosotros|vosotras|vos|vuestro|vuestra|vuestros|vuestras)\b/i;

function cleanGloss(raw, pos, lemma) {
  let g = String(raw || '').trim();
  if (!g || SKIP_SENSE_RE.test(g) || VOS_RE.test(g)) return '';
  // Strip any meta-glosses anywhere inside the string
  if (/\b(?:alternative spelling|clipping of|plural of|feminine of|masculine of|ellipsis of|misspelling|obsolete form|inflection of|synonym of|diminutive of|augmentative of)\b/i.test(g)) return '';
  // Strip nested parentheses cleanly first (up to 2 passes)
  for (let i = 0; i < 2; i++) g = g.replace(/\([^()]*\([^()]*\)[^()]*\)/g, '').trim();
  // Remove leading Wiktionary bracketed/parenthetical domain prefixes like "(colloquial) " or "(figurative, Mexico) "
  g = g.replace(/^(?:\([^)]{1,45}\)\s*)+/, '').trim();
  // Remove overly long or verbose explanatory parentheticals
  g = g.replace(/\s*\([^)]{20,}\)/g, '').trim();
  g = g.replace(/\s*\((?:pertaining|relating|literally|lit\.|see|compare|cf\.|from|especially|usually|often|chiefly|mainly|strictly|specifically|in particular|originally|e\.g\.|for example|such as|used|suggesting|normally|colloquial|the\s|a\s|an\s|to\s|of\s)[^)]*\)/gi, '').trim();
  // Remove quotes with Spanish words inside
  g = g.replace(/“[^”]+”/g, '').replace(/\s{2,}/g, ' ').trim();
  // Trim trailing explanation after a semicolon if the first part is already a clear gloss
  const parts = g.split(/;\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length > 1) {
    // Keep up to 2 short parts totaling <= 48 chars
    const kept = [parts[0]];
    if (parts[1].length <= 26 && parts[0].length + parts[1].length <= 46 && !SKIP_SENSE_RE.test(parts[1])) {
      kept.push(parts[1]);
    }
    g = kept.join(', ');
  }
  // If still long with many comma synonyms, keep first 2 concise items
  const cparts = g.split(/,\s*/).map((p) => p.trim()).filter(Boolean);
  if (cparts.length > 2 || g.length > 42) {
    const kept = [];
    let len = 0;
    for (const p of cparts) {
      if (kept.length >= 1 && len + p.length > 34) break;
      if (kept.length >= 2) break;
      kept.push(p);
      len += p.length + 2;
    }
    g = kept.join(', ');
  }
  // Remove any unbalanced parenthesis left behind by splitting inside "(US, Canada)"
  if ((g.match(/\(/g) || []).length !== (g.match(/\)/g) || []).length) {
    g = g.replace(/\s*\([^)]*$/, '').replace(/^[^(]*\)\s*/, '').trim();
  }
  // Remove trailing punctuation / empty parens
  g = g.replace(/\(\s*\)/g, '').replace(/[.,;:\s]+$/, '').replace(/^[.,;:\s]+/, '').trim();
  if (g.length > 52) {
    g = g.split(/\s+(?:which|that|who|where|consisting|characterized|pertaining|similar to|as in)\s+/i)[0].replace(/[.,;:\s]+$/, '').trim();
  }
  if (!g || g.length < 2 || g.length > 68) return '';
  // Ensure verbs start with "to " when concise (unless already starting with "to " or modal/phrase)
  if (pos === 'verb' && !/^to\s/i.test(g) && /^[a-z]/.test(g) && !/^(?:be|have|can|may|must|should|would)\b/i.test(g)) {
    g = `to ${g}`;
  }
  // Reject if still contains Spanish-style "lemma:" spoiler
  if (/:/.test(g)) return '';
  // Reject if gloss is just a metalinguistic reference
  if (/\b(?:verb|noun|adjective|adverb|pronoun|preposition|conjunction|participle|infinitive|subjunctive|indicative|imperative|reflexive pronoun)\b/i.test(g)) {
    // Allow short helpful tags like "(refl.)" or "(adj.)" only if not a grammar definition
    if (g.length > 30) return '';
  }
  return g;
}

function buildGlossFromKaikki(lemma, entries, preferredPos = '') {
  const usable = (entries || []).filter((e) => !e.isCap && !e.isFormOnly && !['name', 'symbol', 'character', 'punct', 'letter', 'affix', 'prefix', 'suffix'].includes(e.pos) && e.senses?.length);
  const pool = usable.length ? usable : (entries || []).filter((e) => !e.isCap && e.senses?.length);
  if (!pool.length) return '';

  // Sort entries: Doozan's most-common POS first, then most senses, then standard POS priority
  const sorted = [...pool].sort((a, b) => {
    const ap = POS_MAP[a.pos] === preferredPos ? 0 : 1;
    const bp = POS_MAP[b.pos] === preferredPos ? 0 : 1;
    return ap - bp || (b.senses.length - a.senses.length) || POS_PRIORITY.indexOf(POS_MAP[a.pos] || 'phrase') - POS_PRIORITY.indexOf(POS_MAP[b.pos] || 'phrase');
  });

  const picked = [];
  const seenNorm = new Set();

  for (const entry of sorted) {
    const pos = POS_MAP[entry.pos] || '';
    for (const s of entry.senses) {
      if (picked.length >= 3) break;
      const tags = s.tags || [];
      if (tags.some((t) => ['archaic', 'obsolete', 'dated', 'rare', 'historical', 'dialectal', 'vulgar', 'derogatory', 'offensive', 'slang'].includes(t)) && picked.length >= 1) continue;
      const c = cleanGloss(s.g, pos, lemma);
      if (!c) continue;
      const cn = norm(c).replace(/^to\s+/, '').replace(/\([^)]*\)/g, '').trim();
      if (!cn || seenNorm.has(cn)) continue;
      // Avoid near-duplicate (one is prefix of another)
      if ([...seenNorm].some((x) => x === cn || (x.length >= 4 && cn.startsWith(x)) || (cn.length >= 4 && x.startsWith(cn)))) continue;
    // Keep joined gloss concise (at most 3 senses, total length <= 78 chars)
    if (picked.length > 0 && picked.join('; ').length + c.length + 2 > 76) continue;
    seenNorm.add(cn);
    picked.push(c);
    }
    if (picked.length >= 3) break;
  }

  // Fallback: if strict cleaner dropped everything, try softer first gloss
  if (!picked.length) {
    for (const entry of sorted) {
      for (const s of entry.senses) {
        let g = String(s.g || '').trim();
        if (!g || VOS_RE.test(g)) continue;
        // Handle "clipping of X: Y" or "alternative spelling of X; Y"
        const mSemi = g.match(/^(?:alternative spelling|clipping|abbreviation|initialism|short form)[^;:(]*[;:(]\s*([^)]+)\)?/i);
        if (mSemi) g = mSemi[1].trim();
        g = g.replace(/“[^”]+”/g, '').replace(/\s*\([^)]{25,}\)/g, '').replace(/[.,;:\s]+$/, '').trim();
        if (g.length > 65) g = g.slice(0, 62).replace(/\s+\S*$/, '').trim();
        if (g && !SKIP_SENSE_RE.test(g) && !/:/.test(g)) {
          picked.push(g);
          break;
        }
      }
      if (picked.length) break;
    }
  }

  return picked.slice(0, 3).join('; ');
}

const freq = JSON.parse(await readFile(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
const kaikki = JSON.parse(await readFile(kaikkiPath, 'utf8'));
const doozanPos = doozanPath ? loadDoozanPos(await readFile(doozanPath, 'utf8')) : new Map();

// Load curated top-3k meanings (from curatedPath if given, else curated-v1 rows in scripts/es-words.tsv).
const existing = new Map();
if (curatedPath) {
  for (const line of (await readFile(curatedPath, 'utf8')).split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) existing.set(fold(line.slice(0, i)), line.slice(i + 1).trim());
  }
} else {
  for (const line of (await readFile(new URL('./es-words.tsv', import.meta.url), 'utf8')).split(/\r?\n/).slice(1)) {
    const [w, , m, src] = line.split('\t');
    if (w && m && src === 'curated-v1') existing.set(fold(w), m.trim());
  }
}

const allInputWords = [...new Set([...freq.words, ...(freq.retired || [])])];
const keptWords = [];
const retiredWords = [];
const meanings = {};
const posMap = {};
const tsvRows = ['lemma\tpos\tmeaning\tsource'];
const stillMissing = [];
const longGlosses = [];

for (const rawW of allInputWords) {
  const w = fold(rawW);
  const kEntries = kaikki[w] || [];
  const prefPos = doozanPos.get(w) || '';
  const pos = pickPos(kEntries, prefPos);

  let meaning = '';
  let source = '';
  if (CURATED_OVERRIDES[w]) {
    meaning = CURATED_OVERRIDES[w];
    source = 'curated';
  } else if (existing.has(w)) {
    meaning = existing.get(w);
    source = 'curated-v1';
  } else {
    meaning = buildGlossFromKaikki(w, kEntries, prefPos);
    source = 'kaikki';
  }

  if (DROP_JUNK.has(w)) {
    retiredWords.push(w);
    if (meaning) meanings[w] = meaning;
    if (pos) posMap[w] = pos;
    continue;
  }

  keptWords.push(w);
  if (meaning) meanings[w] = meaning;
  else stillMissing.push(w);
  if (pos) posMap[w] = pos;
  if (meaning.length > 85) longGlosses.push([w, meaning]);
  tsvRows.push([w, pos, meaning, source].join('\t'));
}

// Keep meanings for any retired words that had existing meanings too (e.g. mio -> mine)
if (!meanings.mio) meanings.mio = 'mine (see mío)';
if (!meanings.adios) meanings.adios = 'goodbye (see adiós)';
if (!meanings.dolar) meanings.dolar = 'dollar (see dólar)';
if (!meanings.record) meanings.record = 'record (see récord)';
if (!meanings.algun) meanings.algun = 'some, any (see algún)';
if (!meanings['guión']) meanings['guión'] = 'script, hyphen (see guion)';

console.log({
  originalCount: freq.words.length,
  keptCount: keptWords.length,
  retiredCount: retiredWords.length,
  totalMeanings: Object.keys(meanings).length,
  totalPos: Object.keys(posMap).length,
  stillMissingCount: stillMissing.length,
  stillMissing: stillMissing.slice(0, 30),
  longGlossesCount: longGlosses.length,
  sampleLong: longGlosses.slice(0, 15),
});

if (stillMissing.length === 0) {
  const credit = 'Spanish frequency: our blend of OpenSubtitles 2018 (hermitdave/FrequencyWords, CC BY-SA 4.0), Leipzig news 2023 (CC BY 4.0) and Spanish Wikipedia (IlyaSemenov/wikipedia-word-frequency, MIT); base words from doozan/spanish_data (CC BY-SA); definitions & POS verified against Wiktionary/Kaikki (CC BY-SA 4.0). Personal use.';
  const outFreq = {
    rev: 2,
    name: freq.name || 'Everyday Spanish',
    credit,
    words: keptWords,
    retired: retiredWords,
    meanings,
    pos: posMap,
  };
  await writeFile(new URL('../data/es/frequency.json', import.meta.url), JSON.stringify(outFreq));
  await writeFile(new URL('./es-words.tsv', import.meta.url), tsvRows.join('\n') + '\n');
  await writeFile(new URL('./es-meanings.txt', import.meta.url), keptWords.map((w) => `${w}:${meanings[w]}`).join('\n') + '\n');
  console.log('Wrote data/es/frequency.json, scripts/es-words.tsv, and scripts/es-meanings.txt');
} else {
  console.log('NOT writing frequency.json yet — fix stillMissing first!');
}
