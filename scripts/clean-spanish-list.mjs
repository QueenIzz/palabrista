// Post-clean & quality-gate script for data/es/frequency.json, data/es/forms.json,
// scripts/es-words.tsv, and scripts/es-meanings.txt.
// Scrubs non-lemmas (enclitic/conjugated verb forms, English leaks, proper names, slang-only
// noise), cleans vulgar/obscene secondary senses on everyday words, deduplicates gloss tokens,
// and ensures every gloss is crisp and non-spoiling.
//
// Usage: node scripts/clean-spanish-list.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { fold } from '../src/model/text.js';

const EXTRA_DROP = new Set([
  // Enclitic & conjugated verb forms / feminine inflection leaks (not standalone lemmas)
  'ponerle', 'pasarlo', 'miro', 'mato', 'grita', 'veras', 'suprema', 'bebe', 'porta', 'ara',
  // English / foreign / proper-name / 2-3 letter noise
  'boy', 'am', 'pm', 'green', 'house', 'set', 'gene', 're', 'jo', 'pa', 'go', 'can', 'oud',
  'rob', 'out', 'so', 'ma', 'bay', 'we', 'co', 'off', 'pai', 'bo', 'sub', 'seo', 'dea', 'fa',
  'non', 'cha', 'po', 'fu', 'ca', 'ace', 'ava', 'ye', 'cas', 'down', 'play', 'light', 'was',
  'run', 'game', 'when', 'party', 'god', 'bit', 'brother', 'bro', 'mai', 'perkin', 'rai',
  'quiqui', 'toto', 'pete', 'mateo', 'mae', 'meca', 'pos', 'abue', 'tata',
  // Vulgar / profane noise better learned from real media than auto-pushed in Common Words
  'polla', 'carajo', 'puto', 'maricón', 'follar', 'coño', 'cojón', 'zorra', 'mear', 'cagar',
  'teta', 'pis', 'caca', 'ano', 'jodido',
]);

// Ensure dropped conjugated/inflected forms still resolve cleanly in forms.json
const ADD_FORMS = {
  miro: 'mirar',
  mato: 'matar',
  grita: 'gritar',
  ponerle: 'poner',
  pasarlo: 'pasar',
  suprema: 'supremo',
  bebe: 'beber',
  porta: 'portar',
};

// Clean, learner-friendly overrides (fixes every Claude review finding + removes awkward
// "(in set phrase)" phrasing where dedicated phrases now live in frequency.json.phrases)
const GLOSS_FIXES = {
  // Specific review findings
  papa: 'potato (LatAm); dad; pope',
  patata: 'potato (Spain)',
  armario: 'closet, wardrobe',
  cuán: 'how (before adj. or adv.)',
  quejar: 'to complain (refl.)',
  embarazado: 'pregnant',
  // Everyday nouns/adjs polluted by vulgar/obscure Wiktionary secondary senses
  pepino: 'cucumber',
  higo: 'fig (fruit)',
  pene: 'penis',
  coco: 'coconut',
  marrón: 'brown',
  motel: 'motel',
  recto: 'straight, upright; rectum',
  empanada: 'empanada, savory pastry',
  tuerca: 'nut (for a bolt)',
  varita: 'wand, little rod',
  manguera: 'hose',
  trompeta: 'trumpet',
  titán: 'titan, giant',
  chiquito: 'small, little',
  venado: 'deer, stag',
  durazno: 'peach',
  mito: 'myth',
  forzar: 'to force, to break through',
  retrasado: 'delayed, late',
  calentar: 'to heat, to warm up',
  anhelar: 'to long for, to yearn for',
  ligue: 'fling, romantic hookup',
  ahorita: 'right now, in a moment (LatAm)',
  mamar: 'to nurse, to suckle',
  ajo: 'garlic',
  lío: 'mess, trouble, hassle',
  trío: 'trio, threesome',
  calabaza: 'pumpkin, squash',
  // Clean single-word meanings (the corresponding idioms are now in frequency.json.phrases!)
  pena: 'pity, sorrow; embarrassment (LatAm)',
  cabo: 'end, tip; cape; corporal',
  favor: 'favor, kindness',
  embargo: 'seizure, embargo',
  supuesto: 'supposed, assumed; assumption',
  menudo: 'small, tiny; trivial',
  través: 'across, through',
  obstante: 'however, nevertheless',
  torno: 'lathe; turnstile',
  repente: 'sudden impulse; suddenly',
  antemano: 'beforehand, in advance',
  bordo: "ship's side; on board",
  ende: 'therefore, hence',
  siquiera: 'even, at least',
  tal: 'such, so',
  fin: 'end, purpose',
  razón: 'reason; sense',
  pesar: 'to weigh; sorrow, regret',
  falta: 'lack; mistake, fault',
  debido: 'due, proper',
  partir: 'to leave; to split, to divide',
  absoluto: 'absolute, complete',
  permiso: 'permission, permit',
  propósito: 'purpose, aim, intention',
  gana: 'desire, urge, appetite',
  continuación: 'continuation, sequel',
  acabar: 'to finish, to end',
  echar: 'to throw, to pour, to cast',
  prestar: 'to lend, to give',
  velar: 'to watch over, to stay awake; to ensure',
};

const VULGAR_SUB_RE = /\b(?:blowjob|handjob|cock|pussy|snatch|cunt|fuck|fucking|whore|slut|dick|penis|vagina|dildo|stripper|rape|raped|sodomy|orgasm|masturbat|faggot|bitch|asshole|arsehole|testicle|scrotum|vulva|clitoris|erection|porn|prostitut|brothel|retarded|moron|retard|buttock|anus|excrement|dung|shit)\b/i;
// Words whose *primary* dictionary meaning is legitimately anatomical/medical/legal
const ALLOW_SENSITIVE = new Set(['pene', 'vagina', 'testículo', 'orgasmo', 'erección', 'genital', 'seno', 'nalga', 'orina', 'excremento', 'burdel', 'porno', 'pedófilo', 'violar', 'violación', 'violado', 'mierda', 'puta', 'bastardo', 'culo', 'recto', 'arrebatar', 'arranque']);

function dedupeGloss(raw, word) {
  let g = String(raw || '').trim();
  // Strip any Wiktionary "see X" or "Said while..." clauses
  g = g.replace(/[,;]\s*see\s+[a-záéíóúüñ]+(?:\s+to)?/gi, '');
  g = g.replace(/[,;]\s*[^,;]*\bsaid while\b[^,;]*/gi, '');
  g = g.replace(/[,;]\s*[^,;]*\baccented form of\b[^,;]*/gi, '');

  const normTok = (s) => s.toLowerCase().replace(/^to\s+/, '').replace(/\([^)]*\)/g, '').replace(/[^a-z\s-]/g, '').trim();
  const seen = new Set();
  const cleanSenses = [];

  for (const sense of g.split(/;\s*/)) {
    const s = sense.trim();
    if (!s) continue;
    // Drop secondary vulgar/slang senses on everyday non-anatomical words
    if (cleanSenses.length > 0 && !ALLOW_SENSITIVE.has(word) && VULGAR_SUB_RE.test(s)) continue;
    const subParts = [];
    for (const part of s.split(/,\s*/)) {
      const p = part.trim();
      if (!p) continue;
      if ((cleanSenses.length > 0 || subParts.length > 0) && !ALLOW_SENSITIVE.has(word) && VULGAR_SUB_RE.test(p)) continue;
      const key = normTok(p);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      subParts.push(p);
    }
    if (subParts.length) cleanSenses.push(subParts.join(', '));
  }

  return cleanSenses.join('; ').replace(/[.,;:\s]+$/, '').trim() || raw.trim();
}

const freq = JSON.parse(await readFile(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
const formsObj = JSON.parse(await readFile(new URL('../data/es/forms.json', import.meta.url), 'utf8'));
const oldTsv = new Map();
for (const line of (await readFile(new URL('./es-words.tsv', import.meta.url), 'utf8')).split(/\r?\n/).slice(1)) {
  const [w, , , src] = line.split('\t');
  if (w) oldTsv.set(fold(w), src || 'kaikki');
}

const nextWords = [];
const retiredSet = new Set(freq.retired || []);
const meanings = { ...freq.meanings };
const pos = { ...freq.pos };
const forms = { ...formsObj.forms };

let dropped = 0;
let cleanedCount = 0;

for (const w of freq.words) {
  if (EXTRA_DROP.has(w)) {
    retiredSet.add(w);
    dropped++;
    continue;
  }
  nextWords.push(w);
  const prev = meanings[w] || '';
  const next = GLOSS_FIXES[w] || dedupeGloss(prev, w);
  if (next !== prev) {
    meanings[w] = next;
    cleanedCount++;
  }
}

// Keep dropped conjugated/inflected forms resolving cleanly in forms.json
for (const [f, target] of Object.entries(ADD_FORMS)) {
  if (!forms[f]) forms[f] = target;
}

const outFreq = {
  ...freq,
  words: nextWords,
  retired: [...retiredSet],
  meanings,
  pos,
};

await writeFile(new URL('../data/es/frequency.json', import.meta.url), JSON.stringify(outFreq));
await writeFile(new URL('../data/es/forms.json', import.meta.url), JSON.stringify({ ...formsObj, forms }));
const tsvRows = ['lemma\tpos\tmeaning\tsource', ...nextWords.map((w) => [w, pos[w] || '', meanings[w] || '', GLOSS_FIXES[w] ? 'curated' : (oldTsv.get(w) || 'kaikki')].join('\t'))];
await writeFile(new URL('./es-words.tsv', import.meta.url), tsvRows.join('\n') + '\n');
await writeFile(new URL('./es-meanings.txt', import.meta.url), nextWords.map((w) => `${w}:${meanings[w]}`).join('\n') + '\n');

console.log({ words: nextWords.length, dropped, cleanedCount, retiredTotal: outFreq.retired.length });
