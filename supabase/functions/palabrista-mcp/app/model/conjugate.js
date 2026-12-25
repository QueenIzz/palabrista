// Spanish conjugation: regular endings, stem changes, spelling changes and the irregular verbs
// (with their compounds: obtener, componer, deshacer…). No vosotros, no vos.
// Stem changes can't be told from spelling (pensar → pienso, but cansar → canso), so the caller
// passes `isForm(form)`: whether that form is a real form of this verb (the bundled form table).

import { primaryPos } from './synonyms.js';
import { fold } from './text.js';

export const PERSONS = ['yo', 'tú', 'él / ella / usted', 'nosotros', 'ellos / ustedes'];
export const TENSES = {
  pres: 'Present',
  pret: 'Preterite',
  impf: 'Imperfect',
  fut: 'Future',
  cond: 'Conditional',
  subj: 'Present subjunctive',
};
export const TENSE_ES = { pres: 'presente', pret: 'pretérito', impf: 'imperfecto', fut: 'futuro', cond: 'condicional', subj: 'subjuntivo' };

const END = {
  ar: { pres: ['o', 'as', 'a', 'amos', 'an'], pret: ['é', 'aste', 'ó', 'amos', 'aron'], impf: ['aba', 'abas', 'aba', 'ábamos', 'aban'], subj: ['e', 'es', 'e', 'emos', 'en'] },
  er: { pres: ['o', 'es', 'e', 'emos', 'en'], pret: ['í', 'iste', 'ió', 'imos', 'ieron'], impf: ['ía', 'ías', 'ía', 'íamos', 'ían'], subj: ['a', 'as', 'a', 'amos', 'an'] },
  ir: { pres: ['o', 'es', 'e', 'imos', 'en'], pret: ['í', 'iste', 'ió', 'imos', 'ieron'], impf: ['ía', 'ías', 'ía', 'íamos', 'ían'], subj: ['a', 'as', 'a', 'amos', 'an'] },
};
const FUT = ['é', 'ás', 'á', 'emos', 'án'];
const COND = ['ía', 'ías', 'ía', 'íamos', 'ían'];
const STRONG = ['e', 'iste', 'o', 'imos', 'ieron'];

// Whole verbs that follow no pattern.
const FULL = {
  ser: { pres: ['soy', 'eres', 'es', 'somos', 'son'], pret: ['fui', 'fuiste', 'fue', 'fuimos', 'fueron'], impf: ['era', 'eras', 'era', 'éramos', 'eran'], subj: ['sea', 'seas', 'sea', 'seamos', 'sean'], ger: 'siendo', part: 'sido' },
  ir: { pres: ['voy', 'vas', 'va', 'vamos', 'van'], pret: ['fui', 'fuiste', 'fue', 'fuimos', 'fueron'], impf: ['iba', 'ibas', 'iba', 'íbamos', 'iban'], subj: ['vaya', 'vayas', 'vaya', 'vayamos', 'vayan'], ger: 'yendo', part: 'ido' },
  estar: { pres: ['estoy', 'estás', 'está', 'estamos', 'están'], subj: ['esté', 'estés', 'esté', 'estemos', 'estén'] },
  dar: { pres: ['doy', 'das', 'da', 'damos', 'dan'], pret: ['di', 'diste', 'dio', 'dimos', 'dieron'], subj: ['dé', 'des', 'dé', 'demos', 'den'] },
  ver: { pres: ['veo', 'ves', 've', 'vemos', 'ven'], pret: ['vi', 'viste', 'vio', 'vimos', 'vieron'], impf: ['veía', 'veías', 'veía', 'veíamos', 'veían'], subj: ['vea', 'veas', 'vea', 'veamos', 'vean'], part: 'visto' },
  haber: { pres: ['he', 'has', 'ha', 'hemos', 'han'], subj: ['haya', 'hayas', 'haya', 'hayamos', 'hayan'] },
  saber: { pres: ['sé', 'sabes', 'sabe', 'sabemos', 'saben'], subj: ['sepa', 'sepas', 'sepa', 'sepamos', 'sepan'] },
  caber: { pres: ['quepo', 'cabes', 'cabe', 'cabemos', 'caben'], subj: ['quepa', 'quepas', 'quepa', 'quepamos', 'quepan'] },
  oír: { pres: ['oigo', 'oyes', 'oye', 'oímos', 'oyen'], pret: ['oí', 'oíste', 'oyó', 'oímos', 'oyeron'], impf: ['oía', 'oías', 'oía', 'oíamos', 'oían'], subj: ['oiga', 'oigas', 'oiga', 'oigamos', 'oigan'], ger: 'oyendo', part: 'oído' },
  reír: { pres: ['río', 'ríes', 'ríe', 'reímos', 'ríen'], pret: ['reí', 'reíste', 'rio', 'reímos', 'rieron'], impf: ['reía', 'reías', 'reía', 'reíamos', 'reían'], subj: ['ría', 'rías', 'ría', 'riamos', 'rían'], ger: 'riendo', part: 'reído' },
  sonreír: { pres: ['sonrío', 'sonríes', 'sonríe', 'sonreímos', 'sonríen'], pret: ['sonreí', 'sonreíste', 'sonrió', 'sonreímos', 'sonrieron'], impf: ['sonreía', 'sonreías', 'sonreía', 'sonreíamos', 'sonreían'], subj: ['sonría', 'sonrías', 'sonría', 'sonriamos', 'sonrían'], ger: 'sonriendo', part: 'sonreído' },
  freír: { pres: ['frío', 'fríes', 'fríe', 'freímos', 'fríen'], pret: ['freí', 'freíste', 'frio', 'freímos', 'frieron'], impf: ['freía', 'freías', 'freía', 'freíamos', 'freían'], subj: ['fría', 'frías', 'fría', 'friamos', 'frían'], ger: 'friendo', part: 'frito' },
  prever: { pres: ['preveo', 'prevés', 'prevé', 'prevemos', 'prevén'], pret: ['preví', 'previste', 'previó', 'previmos', 'previeron'], impf: ['preveía', 'preveías', 'preveía', 'preveíamos', 'preveían'], subj: ['prevea', 'preveas', 'prevea', 'preveamos', 'prevean'], part: 'previsto' },
  adquirir: { pres: ['adquiero', 'adquieres', 'adquiere', 'adquirimos', 'adquieren'], subj: ['adquiera', 'adquieras', 'adquiera', 'adquiramos', 'adquieran'] },
  inquirir: { pres: ['inquiero', 'inquieres', 'inquiere', 'inquirimos', 'inquieren'], subj: ['inquiera', 'inquieras', 'inquiera', 'inquiramos', 'inquieran'] },
  oler: { pres: ['huelo', 'hueles', 'huele', 'olemos', 'huelen'], subj: ['huela', 'huelas', 'huela', 'olamos', 'huelan'] },
};

// Irregular pieces, matched on the end of the verb so compounds follow (ob-tener, com-poner).
// Optional 3rd element restricts which verbs match (e.g. estar/andar aren't compounds of contestar/mandar).
// strong: preterite stem; fut: future/conditional stem; yo: present yo form (the subjunctive
// stem comes from it); part: participle.
const PIECES = [
  ['tener', { strong: 'tuv', fut: 'tendr', yo: 'tengo', stem: 'ie' }],
  ['venir', { strong: 'vin', fut: 'vendr', yo: 'vengo', stem: 'ie', ger: 'viniendo' }],
  ['poner', { strong: 'pus', fut: 'pondr', yo: 'pongo', part: 'puesto' }],
  ['satisfacer', { strong: 'satisfic', fut: 'satisfar', yo: 'satisfago', part: 'satisfecho' }],
  ['hacer', { strong: 'hic', fut: 'har', yo: 'hago', part: 'hecho' }],
  ['bendecir', { strong: 'bendij', yo: 'bendigo', stem: 'i', ger: 'bendiciendo' }],
  ['maldecir', { strong: 'maldij', yo: 'maldigo', stem: 'i', ger: 'maldiciendo' }],
  ['decir', { strong: 'dij', fut: 'dir', yo: 'digo', stem: 'i', part: 'dicho', ger: 'diciendo' }],
  ['traer', { strong: 'traj', yo: 'traigo', ger: 'trayendo', part: 'traído' }],
  ['caer', { yo: 'caigo' }],
  ['salir', { fut: 'saldr', yo: 'salgo' }],
  ['valer', { fut: 'valdr', yo: 'valgo' }],
  ['estar', { strong: 'estuv' }, (v) => v === 'estar'],
  ['andar', { strong: 'anduv' }, (v) => v === 'andar' || v === 'desandar'],
  ['poder', { strong: 'pud', fut: 'podr', stem: 'ue', ger: 'pudiendo' }],
  ['saber', { strong: 'sup', fut: 'sabr' }],
  ['caber', { strong: 'cup', fut: 'cabr' }],
  ['haber', { strong: 'hub', fut: 'habr' }],
  ['querer', { strong: 'quis', fut: 'querr', stem: 'ie' }],
  ['ducir', { strong: 'duj' }],
  ['escribir', { part: 'escrito' }],
  ['abrir', { part: 'abierto' }],
  ['cubrir', { part: 'cubierto' }],
  ['volver', { part: 'vuelto' }],
  ['solver', { part: 'suelto' }],
  ['morir', { part: 'muerto' }],
  ['romper', { part: 'roto' }, (v) => v === 'romper'],
  ['freír', { part: 'frito' }],
  ['imprimir', { part: 'impreso' }],
];
// Endings that look like these but aren't them.
const NOT = new Set(['placer', 'yacer', 'nacer', 'renacer', 'acontecer', 'apoder', 'empoderar', 'rehacer_', 'contraer_', 'abstraer_']);

const piecesFor = (v) => {
  if (NOT.has(v)) return {};
  const hit = PIECES.find(([end, , ok]) => v.endsWith(end) && (!ok || ok(v)));
  if (!hit) return {};
  const [end, p] = hit;
  const pre = v.slice(0, -end.length);
  const add = (s) => (s ? pre + s : s);
  return { strong: add(p.strong), fut: add(p.fut), yo: add(p.yo), part: add(p.part), ger: add(p.ger), stem: p.stem };
};

const VOWEL_STEM = (s) => /[aeiouáéíóú]$/.test(s) && !/[gq]u$/.test(s);
const HIATUS_STEM = (s) => /[aeoáéó]$/.test(s);
const strip = (s) => s.normalize('NFD').replace(/[́]/g, '').normalize('NFC');

/** Apply a stem change (ie, i: from e; ue: from o or u; u: from o) to the stem's last vowel.
 * The u of gu/qu is part of the consonant (seguir → sigo). */
function changeStem(stem, kind) {
  const from = kind === 'ue' ? '(o|u)' : kind === 'u' ? '(o)' : '(e)';
  const m = stem.match(new RegExp(`(.*)${from}((?:[gq]u|[^aeiou])*)$`));
  if (!m) return null;
  const [, a, v, c] = m;
  if (kind === 'ue') return a + (a.endsWith('g') && v === 'o' ? 'üe' : 'ue') + c;
  return a + kind + c;
}

/** Spelling fixes before an e (ar verbs: busqué, llegué, empecé) or before a/o (er/ir: cojo, sigo, venzo). */
function spell(stem, type, ending) {
  const first = strip(ending)[0];
  if (type === 'ar' && first === 'e') {
    if (stem.endsWith('c')) return stem.slice(0, -1) + 'qu';
    if (stem.endsWith('gu')) return stem.slice(0, -1) + 'ü';
    if (stem.endsWith('g')) return stem + 'u';
    if (stem.endsWith('z')) return stem.slice(0, -1) + 'c';
  }
  if (type !== 'ar' && (first === 'a' || first === 'o')) {
    if (stem.endsWith('gu')) return stem.slice(0, -1);
    if (stem.endsWith('g')) return stem.slice(0, -1) + 'j';
    if (stem.endsWith('c')) return stem.slice(0, -1) + 'z';
    if (stem.endsWith('qu')) return stem.slice(0, -2) + 'c';
  }
  return stem;
}

/**
 * Every form of a verb: { pres, pret, impf, fut, cond, subj: [5 forms], ger, part }, or null if
 * it isn't an -ar/-er/-ir verb. `isForm(f)` (optional) confirms stem changes.
 */
export function conjugate(verb, isForm = () => false) {
  const v = String(verb).toLowerCase().trim();
  const type = v.match(/(ar|er|ir|ír)$/)?.[1]?.replace('í', 'i');
  if (!type || (v.length < 3 && !FULL[v])) return null;
  const inf = v;
  const stem = v.slice(0, -2);
  const full = FULL[v] || {};
  const p = piecesFor(v);
  const E = END[type];

  // Stem change: known for the irregulars, else tried against the form table (él/ella form).
  let sc = p.stem || null;
  if (!sc && !FULL[v]) {
    // Any of tú, él, ellos (one of them is often also a noun: cuenta, muestra).
    const v3 = type === 'ar' ? ['as', 'a', 'an'] : ['es', 'e', 'en'];
    for (const kind of type === 'ir' ? ['ie', 'ue', 'i'] : ['ie', 'ue']) {
      const s2 = changeStem(stem, kind);
      if (s2 && v3.some((e) => isForm(spell(s2, type, e) + e))) { sc = kind; break; }
    }
    // envío, continúo: the i/u of -iar/-uar verbs takes the stress.
    const acc = stem.match(/(.*[^gq])([iu])$/);
    if (!sc && type === 'ar' && acc && ['as', 'a', 'an'].some((e) => isForm(acc[1] + (acc[2] === 'i' ? 'í' : 'ú') + e))) sc = 'stress';
    if (!sc && stem.endsWith('ug') && v === 'jugar') sc = 'ue';
  }
  const changed = sc === 'stress' ? stem.slice(0, -1) + (stem.endsWith('i') ? 'í' : 'ú') : sc ? changeStem(stem, sc) : stem;
  const narrow = type === 'ir' && sc && sc !== 'stress' ? changeStem(stem, sc === 'ue' ? 'u' : 'i') ?? stem : stem; // pidió, durmió
  const uir = /[^gq]uir$/.test(v) || v.endsWith('üir'); // construir → construyo; excludes -guir/-quir
  const zco = /[aeiou]c(er|ir)$/.test(v) && !p.yo && !['hacer', 'cocer', 'mecer', 'decir'].some((x) => v.endsWith(x));

  const build = (base, ending) => spell(base, type, ending) + ending;
  const out = {};

  // Present
  out.pres = full.pres || E.pres.map((e, i) => {
    if (i === 0 && p.yo) return p.yo;
    const base = i === 3 ? stem : changed;
    if (i === 0 && zco) return stem.slice(0, -1) + 'zco';
    if (uir && i !== 3) return base + 'y' + e;
    return build(base, e);
  });
  if (p.yo && p.stem === 'i' && !full.pres) out.pres = [p.yo, ...out.pres.slice(1)]; // digo, dices

  // Subjunctive: from the yo form (tengo → tenga), with -ir stems narrowed for nosotros.
  const yo = out.pres[0];
  const subjStem = yo.endsWith('o') && !full.subj ? yo.slice(0, -1) : null;
  out.subj = full.subj || E.subj.map((e, i) => {
    if (p.yo || zco || uir) return subjStem + e;
    if (i === 3) return type === 'ir' && sc ? build(narrow, e) : build(stem, e);
    return build(changed, e);
  });

  // Preterite
  if (full.pret) out.pret = full.pret;
  else if (p.strong) {
    out.pret = STRONG.map((e, i) => {
      if (i === 2 && /(?:hic|fic)$/.test(p.strong)) return p.strong.slice(0, -1) + 'zo';
      if (i === 4 && p.strong.endsWith('j')) return p.strong + 'eron';
      return p.strong + e;
    });
  } else {
    out.pret = E.pret.map((e, i) => {
      if (type !== 'ar' && (VOWEL_STEM(stem) || uir) && (i === 2 || i === 4)) return stem + (i === 2 ? 'yó' : 'yeron');
      if (type !== 'ar' && HIATUS_STEM(stem) && i !== 0 && i !== 2) return stem + e.replace(/^i/, 'í').replace('íe', 'ie');
      if (type === 'ir' && sc && (i === 2 || i === 4)) return narrow + e;
      return build(stem, e);
    });
  }

  out.impf = full.impf || E.impf.map((e) => stem + e);
  const futStem = p.fut || inf.replace(/ír$/, 'ir');
  out.fut = FUT.map((e) => futStem + e);
  out.cond = COND.map((e) => futStem + e);
  out.ger = full.ger || p.ger || (type === 'ar' ? stem + 'ando' : (VOWEL_STEM(stem) || uir) ? stem + 'yendo' : (type === 'ir' && sc ? narrow : stem) + 'iendo');
  out.part = full.part || p.part || (type === 'ar' ? stem + 'ado' : VOWEL_STEM(stem) && !stem.endsWith('u') ? stem + 'ído' : stem + 'ido');
  return out;
}

const TENSE_USE = {
  pres: 'What happens now, or usually',
  pret: 'Something that happened and finished',
  impf: 'What used to happen, or was going on',
  fut: '“Will” + verb',
  cond: '“Would” + verb',
  subj: 'After a wish, doubt or feeling (quiero que…, no creo que…)',
};

/**
 * How a tense is built, for the Conjugation answer: { use, from, endings, note }. `row` is the verb's
 * five forms in that tense; `note` says what this verb does differently ('' when it's regular).
 */
export function tenseRule(verb, tense, row) {
  const v = String(verb).toLowerCase().trim().replace(/se$/, '');
  const type = v.match(/(ar|er|ir|ír)$/)?.[1]?.replace('í', 'i');
  if (!type || !TENSE_USE[tense] || row?.length !== 5) return null;
  const forms = row.map((f) => f.split(' ').pop()); // me levanto → levanto
  const whole = tense === 'fut' || tense === 'cond';
  const endings = tense === 'fut' ? FUT : tense === 'cond' ? COND : END[type][tense];
  const base = whole ? v : v.slice(0, -2);
  const rule = { use: TENSE_USE[tense], from: whole ? 'the whole verb' : `drop -${v.slice(-2)}`, endings, note: '' };
  const odd = [...new Set(forms.filter((f, i) => f !== base + endings[i]))];
  if (!odd.length) return rule;
  const stem = forms[0].endsWith(endings[0]) ? forms[0].slice(0, -endings[0].length) : null;
  if (stem && forms.every((f, i) => f === stem + endings[i])) {
    if (strip(stem) !== strip(base)) rule.note = `Here the stem changes: ${v} → ${stem}-`;
  } else if (odd.length >= 4) {
    // tuve, dije, fui: the usual endings don't apply, so don't show them.
    rule.endings = null;
    rule.note = 'This verb is irregular here: learn these forms as they are';
  } else rule.note = `Watch: ${odd.join(', ')}`;
  return rule;
}

/** Whether a word looks like a Spanish infinitive. */
export const isVerb = (w) => /^(?:ir|ser|ver|dar|oír|oir|reír|reir)(?:se)?$|^[a-zñáéíóúü]{2,}(ar|er|ir|ír)(se)?$/.test(String(w));

/** Where a form sits in the table: [{ tense, person }] (a form can sit in more than one place). */
export function findForm(table, form, { exact = false } = {}) {
  const norm = (s) => (exact ? String(s).toLowerCase() : strip(String(s).toLowerCase()));
  const f = norm(form);
  const hits = [];
  for (const t of Object.keys(TENSES)) {
    table[t]?.forEach((x, i) => {
      if (norm(x) === f || (x.includes(' ') && norm(x.split(' ').at(-1)) === f)) hits.push({ tense: t, person: i });
    });
  }
  return hits;
}

const NON_VERB_POS = new Set(['noun', 'adj', 'adv', 'prep', 'conj', 'pron', 'det', 'num', 'intj', 'phrase']);
const REFL_PRON = ['me', 'te', 'se', 'nos', 'se'];

/**
 * The verb's table, or null when the word isn't a Spanish verb.
 * Pure helper shared by `views/conjugation.js` and tests: respects explicit non-verb POS
 * (so an adverb like `ayer` or a noun like `poder` never gets a verb table), while unrecognized
 * verb-like labels (e.g. `-ar`, `transitive`) still fall back to the form table.
 */
export function verbTableFor(l, lemma, pos = '', forms = {}, freqPos = null) {
  if (l?.signed || !/^es/.test(l?.code || 'es') || !isVerb(lemma)) return null;
  const effectivePos = pos || freqPos?.[fold(lemma)] || '';
  const p = primaryPos(effectivePos);
  if (NON_VERB_POS.has(p)) return null;
  const reflexive = lemma.endsWith('se');
  const base = reflexive ? lemma.slice(0, -2) : lemma;
  const t = conjugate(base, (f) => forms[f] === base);
  if (!t) return null;
  // Not every word ending in -ar/-er is a verb (lugar, mujer, ayer): trust "verb", else the form table.
  if (p !== 'verb' && !t.pres.some((f) => forms[f] === base)) return null;
  if (!reflexive) return t;
  const out = { ...t };
  for (const k of Object.keys(TENSES)) out[k] = t[k].map((f, i) => `${REFL_PRON[i]} ${f}`);
  return out;
}
