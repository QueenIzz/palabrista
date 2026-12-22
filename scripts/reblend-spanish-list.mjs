// Re-blends data/es/frequency.json toward everyday spoken Spanish, lifts/adds missing daily-life
// vocabulary across 9 everyday domains, and adds a separate curated `phrases` array
// (`[{ text, meaning, at }]`) without distorting Zipf coverage or dropping existing forms/meanings.
//
// Usage: node scripts/reblend-spanish-list.mjs <corpora-dir>
import { readFile, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import readline from 'node:readline';
import { fold } from '../src/model/text.js';

const dir = process.argv[2];
if (!dir) {
  console.error('Usage: node scripts/reblend-spanish-list.mjs <corpora-dir>');
  process.exit(1);
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Everyday daily-life vocabulary across the 9 domains in ISSUES.md.
// Words already ranked high stay where they are; words buried deep (#3k–10k) or missing get
// lifted into natural everyday bands (#600–#2,800).
const EVERYDAY_CORE = [
  // 1. Home & chores
  'fregar', 'barrer', 'planchar', 'aspirar', 'escoba', 'trapo', 'fregadero', 'enchufe', 'persiana',
  'almohada', 'sábana', 'manta', 'toalla', 'estantería', 'cajón', 'cubo', 'basura', 'lavadora',
  'lavavajillas', 'secadora', 'horno', 'sartén', 'olla', 'taza', 'cuchara', 'tenedor', 'cuchillo',
  'servilleta', 'mantel', 'grifo', 'bombilla', 'alfombra', 'cortina', 'percha', 'armario', 'pasillo',
  'balcón', 'timbre', 'colchón', 'sofá', 'espejo', 'jabón', 'champú', 'cepillo', 'peine', 'ducha',
  'bañera', 'inodoro', 'nevera', 'congelador', 'microondas', 'tostadora', 'cafetera', 'desorden',
  'ordenar', 'recoger', 'tender', 'doblar', 'limpiar', 'ensuciar', 'reparar', 'desatascar',
  // 2. Food & cooking
  'ajo', 'cebolla', 'zanahoria', 'pimiento', 'pepino', 'calabacín', 'berenjena', 'espinaca', 'lechuga',
  'tomate', 'patata', 'papa', 'lenteja', 'garbanzo', 'frijol', 'arroz', 'harina', 'levadura', 'vinagre',
  'mostaza', 'canela', 'pimienta', 'perejil', 'cilantro', 'aguacate', 'fresa', 'melocotón', 'sandía',
  'piña', 'uva', 'cereza', 'ciruela', 'higo', 'manzana', 'naranja', 'limón', 'plátano', 'pera',
  'almendra', 'nuez', 'avellana', 'cacahuete', 'queso', 'mantequilla', 'yogur', 'huevo', 'pollo',
  'ternera', 'cerdo', 'jamón', 'salchicha', 'pescado', 'atún', 'salmón', 'gamba', 'caldo', 'guiso',
  'estofado', 'asado', 'hervir', 'freír', 'hornear', 'picar', 'rallar', 'batir', 'pelar', 'mezclar',
  'salado', 'amargo', 'agrio', 'picante', 'crujiente', 'tierno', 'maduro', 'crudo', 'merienda',
  'desayuno', 'almuerzo', 'postre', 'receta', 'ingrediente', 'porción', 'ración', 'cucharada', 'pizca',
  // 3. Feelings & relationships
  'alivio', 'ansiedad', 'agobio', 'agobiar', 'ilusionar', 'ilusión', 'decepción', 'decepcionar',
  'frustración', 'frustrar', 'arrepentimiento', 'arrepentir', 'nostalgia', 'ternura', 'cariño',
  'envidia', 'celos', 'celoso', 'rencor', 'orgullo', 'orgulloso', 'vergüenza', 'avergonzar', 'empatía',
  'confianza', 'desconfiar', 'entusiasmo', 'aburrido', 'entusiasmado', 'aliviado', 'decepcionado',
  'agobiado', 'estresado', 'incómodo', 'sensible', 'cariñoso', 'terco', 'tacaño', 'chismoso', 'pareja',
  'novio', 'prometido', 'suegro', 'cuñado', 'sobrino', 'nieto', 'convivir', 'discutir', 'reconciliar',
  'apoyar', 'desahogar', 'consolar', 'animar', 'presumir', 'quejar', 'enfadar', 'enojar',
  // 4. Body & health
  'tobillo', 'muñeca', 'codo', 'hombro', 'rodilla', 'cadera', 'espalda', 'cintura', 'cuello', 'garganta',
  'pecho', 'pulmón', 'hígado', 'riñón', 'estómago', 'mejilla', 'barbilla', 'ceja', 'pestaña', 'párpado',
  'labio', 'encía', 'muela', 'mandíbula', 'uña', 'talón', 'pantorrilla', 'muslo', 'costilla', 'resfriado',
  'gripe', 'fiebre', 'tos', 'toser', 'estornudar', 'mareo', 'marear', 'náusea', 'picor', 'sarpullido',
  'moretón', 'herida', 'cicatriz', 'esguince', 'fractura', 'farmacia', 'pastilla', 'jarabe', 'pomada',
  'tirita', 'venda', 'vacuna', 'síntoma', 'alergia', 'insomnio', 'bostezar', 'roncar', 'sudar', 'temblar',
  // 5. Errands, shopping & money
  'recibo', 'factura', 'devolución', 'reembolso', 'descuento', 'rebaja', 'oferta', 'ganga', 'cajero',
  'efectivo', 'moneda', 'billete', 'propina', 'presupuesto', 'ahorro', 'ahorrar', 'gastar', 'malgastar',
  'préstamo', 'hipoteca', 'alquiler', 'alquilar', 'fianza', 'impuesto', 'sueldo', 'nómina', 'transferencia',
  'cartera', 'bolso', 'bolsa', 'carrito', 'probador', 'talla', 'estrenar', 'envío', 'paquete', 'sello',
  'sobre', 'cola', 'ventanilla', 'trámite', 'papeleo', 'renovar', 'caducar', 'garantía', 'panadería',
  'carnicería', 'frutería', 'ferretería', 'tintorería', 'peluquería',
  // 6. Work & study
  'reunión', 'plazo', 'entrega', 'apunte', 'repasar', 'resumen', 'ensayo', 'beca', 'matrícula',
  'asignatura', 'currículum', 'entrevista', 'contratar', 'ascenso', 'ascender', 'jubilación', 'jubilar',
  'jornada', 'horario', 'descanso', 'compañero', 'autónomo', 'carpeta', 'grapadora', 'subrayar',
  'borrador', 'pizarra', 'bolígrafo', 'lápiz', 'cuaderno', 'libreta', 'calculadora', 'impresora',
  'teclado', 'pantalla', 'ratón', 'cargador', 'contraseña',
  // 7. Travel & getting around
  'equipaje', 'maleta', 'mochila', 'pasaporte', 'aduana', 'embarque', 'asiento', 'escala', 'retraso',
  'cancelación', 'andén', 'taquilla', 'boleto', 'abono', 'transbordo', 'parada', 'estación', 'aeropuerto',
  'carretera', 'autopista', 'peaje', 'gasolinera', 'semáforo', 'cruce', 'rotonda', 'acera', 'esquina',
  'callejón', 'atajo', 'brújula', 'alojamiento', 'albergue', 'hospedaje', 'reserva', 'recepción',
  'itinerario', 'excursión',
  // 8. Time & weather
  'madrugada', 'amanecer', 'atardecer', 'anochecer', 'mediodía', 'medianoche', 'víspera', 'quincena',
  'puntual', 'puntualidad', 'retrasar', 'adelantar', 'aplazar', 'posponer', 'llovizna', 'lloviznar',
  'chaparrón', 'tormenta', 'trueno', 'relámpago', 'granizo', 'granizar', 'niebla', 'neblina', 'brisa',
  'racha', 'helada', 'helar', 'bochorno', 'húmedo', 'humedad', 'seco', 'sequía', 'despejado', 'nublado',
  'soleado', 'paraguas', 'chubasquero', 'abrigo', 'bufanda', 'guante', 'gorro',
  // 9. Small talk, opinions & connectors
  'quizá', 'quizás', 'acaso', 'seguramente', 'probablemente', 'precisamente', 'exactamente', 'obviamente',
  'evidentemente', 'supuestamente', 'aparentemente', 'sinceramente', 'francamente', 'honestamente',
  'personalmente', 'curiosamente', 'afortunadamente', 'desafortunadamente', 'lamentablemente',
  'últimamente', 'actualmente', 'anteriormente', 'posteriormente', 'definitivamente', 'prácticamente',
  'básicamente', 'simplemente', 'únicamente', 'solamente', 'especialmente', 'particularmente',
  'principalmente', 'generalmente', 'habitualmente', 'normalmente', 'frecuentemente', 'raramente',
];

// Curated high-frequency Spanish phrases, stored separately from `words` so they mix naturally
// into Common Words at rank `at` without distorting Zipf coverage or BANDS.
// Every gloss is checked: concise, no self-spoilers, no vos/vosotros.
const CURATED_PHRASES = [
  // Band #1–500 (essential everyday glue & reactions)
  { text: 'por favor', meaning: 'please', at: 60 },
  { text: 'de nada', meaning: "you're welcome", at: 90 },
  { text: 'por supuesto', meaning: 'of course', at: 110 },
  { text: 'de acuerdo', meaning: 'okay, agreed', at: 125 },
  { text: 'sin embargo', meaning: 'however, nevertheless', at: 140 },
  { text: 'o sea', meaning: 'I mean, that is to say', at: 155 },
  { text: 'a lo mejor', meaning: 'maybe, perhaps', at: 170 },
  { text: 'de hecho', meaning: 'in fact, actually', at: 185 },
  { text: 'por cierto', meaning: 'by the way', at: 200 },
  { text: 'es decir', meaning: 'that is to say, namely', at: 215 },
  { text: 'no pasa nada', meaning: "no worries, it's fine", at: 230 },
  { text: '¿qué tal?', meaning: "how's it going?, how are you?", at: 245 },
  { text: 'por fin', meaning: 'at last, finally', at: 260 },
  { text: 'a veces', meaning: 'sometimes', at: 275 },
  { text: 'de repente', meaning: 'suddenly', at: 290 },
  { text: 'en realidad', meaning: 'actually, in reality', at: 305 },
  { text: 'en serio', meaning: 'seriously, really', at: 320 },
  { text: 'ya que', meaning: 'since, seeing that', at: 335 },
  { text: 'así que', meaning: 'so, therefore', at: 350 },
  { text: 'por lo menos', meaning: 'at least', at: 365 },
  { text: 'al menos', meaning: 'at least', at: 380 },
  { text: 'sobre todo', meaning: 'above all, especially', at: 395 },
  { text: 'a pesar de', meaning: 'despite, in spite of', at: 410 },
  { text: 'a través de', meaning: 'through, across', at: 425 },
  { text: 'ni siquiera', meaning: 'not even', at: 440 },
  { text: 'por ejemplo', meaning: 'for example', at: 455 },
  { text: 'en cambio', meaning: 'on the other hand, whereas', at: 470 },
  { text: 'además de', meaning: 'besides, in addition to', at: 485 },

  // Band #501–1000 (high-frequency verbal & conversational chunks)
  { text: 'darse cuenta', meaning: 'to realize, to notice', at: 520 },
  { text: 'hacer falta', meaning: 'to be needed, to be necessary', at: 540 },
  { text: 'tener ganas de', meaning: 'to feel like, to want to', at: 560 },
  { text: 'echar de menos', meaning: 'to miss (someone or something)', at: 580 },
  { text: 'valer la pena', meaning: 'to be worth it', at: 600 },
  { text: 'me da igual', meaning: "I don't care, it's all the same to me", at: 620 },
  { text: 'tener razón', meaning: 'to be right', at: 640 },
  { text: 'tener prisa', meaning: 'to be in a hurry', at: 660 },
  { text: 'tener sentido', meaning: 'to make sense', at: 680 },
  { text: 'tener en cuenta', meaning: 'to keep in mind, to take into account', at: 700 },
  { text: 'acabar de', meaning: 'to have just done something', at: 720 },
  { text: 'ponerse a', meaning: 'to start doing, to set about', at: 740 },
  { text: 'volver a', meaning: 'to do something again', at: 760 },
  { text: 'dejar de', meaning: 'to stop doing something', at: 780 },
  { text: 'llevar a cabo', meaning: 'to carry out', at: 800 },
  { text: 'a menudo', meaning: 'often, frequently', at: 820 },
  { text: 'de vez en cuando', meaning: 'from time to time, once in a while', at: 840 },
  { text: 'al fin y al cabo', meaning: 'after all, in the end', at: 860 },
  { text: 'en fin', meaning: 'anyway, in short', at: 880 },
  { text: 'de todos modos', meaning: 'anyway, in any case', at: 900 },
  { text: 'de todas formas', meaning: 'anyway, in any case', at: 920 },
  { text: 'por otro lado', meaning: 'on the other hand', at: 940 },
  { text: 'en cuanto', meaning: 'as soon as', at: 960 },
  { text: 'en lugar de', meaning: 'instead of', at: 980 },

  // Band #1001–1500 (B1–B2 connectors, idioms & everyday speech)
  { text: 'en vez de', meaning: 'instead of', at: 1020 },
  { text: 'en absoluto', meaning: 'not at all', at: 1045 },
  { text: 'sin duda', meaning: 'without a doubt, certainly', at: 1070 },
  { text: 'por lo tanto', meaning: 'therefore, consequently', at: 1095 },
  { text: 'por lo general', meaning: 'generally, in general', at: 1120 },
  { text: 'a propósito', meaning: 'on purpose; by the way', at: 1145 },
  { text: 'a partir de', meaning: 'starting from, as of', at: 1170 },
  { text: 'en torno a', meaning: 'around, about', at: 1195 },
  { text: 'no obstante', meaning: 'however, nonetheless', at: 1220 },
  { text: 'a continuación', meaning: 'next, following', at: 1245 },
  { text: 'hoy en día', meaning: 'nowadays, these days', at: 1270 },
  { text: 'en la actualidad', meaning: 'currently, nowadays', at: 1295 },
  { text: 'dar igual', meaning: 'to not matter, to be all the same', at: 1320 },
  { text: 'dar una vuelta', meaning: 'to go for a walk or stroll', at: 1345 },
  { text: 'hacer caso', meaning: 'to pay attention, to listen to', at: 1370 },
  { text: 'prestar atención', meaning: 'to pay attention', at: 1395 },
  { text: 'hacer trampa', meaning: 'to cheat', at: 1420 },
  { text: 'hacer gracia', meaning: 'to seem funny, to amuse', at: 1445 },
  { text: 'dar miedo', meaning: 'to be scary, to frighten', at: 1470 },
  { text: 'dar vergüenza', meaning: 'to be embarrassing, to feel ashamed', at: 1490 },

  // Band #1501–2000 (natural conversational expressions & phrasal verbs)
  { text: 'estar a punto de', meaning: 'to be about to', at: 1525 },
  { text: 'estar de acuerdo', meaning: 'to agree', at: 1550 },
  { text: 'estar de buen humor', meaning: 'to be in a good mood', at: 1575 },
  { text: 'estar harto de', meaning: 'to be fed up with', at: 1600 },
  { text: 'llevarse bien', meaning: 'to get along well', at: 1625 },
  { text: 'pasarlo bien', meaning: 'to have a good time', at: 1650 },
  { text: 'quedar en', meaning: 'to agree on, to arrange to', at: 1675 },
  { text: 'contar con', meaning: 'to count on, to have available', at: 1700 },
  { text: 'acordarse de', meaning: 'to remember', at: 1725 },
  { text: 'olvidarse de', meaning: 'to forget about', at: 1750 },
  { text: 'encargarse de', meaning: 'to take charge of, to handle', at: 1775 },
  { text: 'enterarse de', meaning: 'to find out about', at: 1800 },
  { text: 'fijarse en', meaning: 'to notice, to pay attention to', at: 1825 },
  { text: 'acostumbrarse a', meaning: 'to get used to', at: 1850 },
  { text: 'atreverse a', meaning: 'to dare to', at: 1875 },
  { text: 'negarse a', meaning: 'to refuse to', at: 1900 },
  { text: 'conformarse con', meaning: 'to settle for', at: 1925 },
  { text: 'deshacerse de', meaning: 'to get rid of', at: 1950 },
  { text: 'librarse de', meaning: 'to get out of, to escape from', at: 1975 },

  // Band #2001–3000 (B2 precision, discourse markers & everyday idioms)
  { text: 'a primera vista', meaning: 'at first glance', at: 2040 },
  { text: 'a largo plazo', meaning: 'in the long run, long-term', at: 2080 },
  { text: 'a corto plazo', meaning: 'in the short term', at: 2120 },
  { text: 'de antemano', meaning: 'in advance, beforehand', at: 2160 },
  { text: 'de sobra', meaning: 'more than enough, plenty', at: 2200 },
  { text: 'de memoria', meaning: 'by heart', at: 2240 },
  { text: 'de pronto', meaning: 'suddenly, all of a sudden', at: 2280 },
  { text: 'de nuevo', meaning: 'again, once more', at: 2320 },
  { text: 'de verdad', meaning: 'really, truly', at: 2360 },
  { text: 'en seguida', meaning: 'right away, immediately', at: 2400 },
  { text: 'en marcha', meaning: 'underway, running', at: 2440 },
  { text: 'en resumen', meaning: 'in summary, to sum up', at: 2480 },
  { text: 'en concreto', meaning: 'specifically, in particular', at: 2520 },
  { text: 'en efecto', meaning: 'indeed, in fact', at: 2560 },
  { text: 'en principio', meaning: 'in principle, initially', at: 2600 },
  { text: 'por si acaso', meaning: 'just in case', at: 2640 },
  { text: 'por completo', meaning: 'completely, entirely', at: 2680 },
  { text: 'por desgracia', meaning: 'unfortunately', at: 2720 },
  { text: 'por suerte', meaning: 'luckily, fortunately', at: 2760 },
  { text: 'por lo visto', meaning: 'apparently, evidently', at: 2800 },
  { text: 'por supuesto que sí', meaning: 'of course, definitely', at: 2840 },
  { text: 'ni idea', meaning: 'no idea', at: 2880 },
  { text: 'qué va', meaning: 'no way, not at all', at: 2920 },
  { text: 'menos mal', meaning: 'thank goodness, luckily', at: 2960 },

  // Band #3001–4500 (rich B2–C1 expressions)
  { text: 'poco a poco', meaning: 'little by little, gradually', at: 3050 },
  { text: 'cada vez más', meaning: 'more and more', at: 3120 },
  { text: 'cuanto antes', meaning: 'as soon as possible', at: 3190 },
  { text: 'tarde o temprano', meaning: 'sooner or later', at: 3260 },
  { text: 'más bien', meaning: 'rather, instead', at: 3330 },
  { text: 'más o menos', meaning: 'more or less, roughly', at: 3400 },
  { text: 'tal vez', meaning: 'perhaps, maybe', at: 3470 },
  { text: 'con tal de que', meaning: 'provided that, as long as', at: 3540 },
  { text: 'siempre y cuando', meaning: 'as long as, provided that', at: 3610 },
  { text: 'a menos que', meaning: 'unless', at: 3680 },
  { text: 'a no ser que', meaning: 'unless', at: 3750 },
  { text: 'dado que', meaning: 'given that, since', at: 3820 },
  { text: 'puesto que', meaning: 'since, inasmuch as', at: 3890 },
  { text: 'con respecto a', meaning: 'regarding, with respect to', at: 3960 },
  { text: 'en cuanto a', meaning: 'as for, regarding', at: 4030 },
  { text: 'al fin', meaning: 'finally, at last', at: 4100 },
  { text: 'sin embargo', meaning: 'however', at: 4170 }, // deduped below
  { text: 'a fin de cuentas', meaning: 'when all is said and done', at: 4170 },
  { text: 'poner en marcha', meaning: 'to set in motion, to launch', at: 4240 },
  { text: 'dar por hecho', meaning: 'to take for granted', at: 4310 },
  { text: 'salirse con la suya', meaning: 'to get one’s own way', at: 4380 },
  { text: 'no tener nada que ver', meaning: 'to have nothing to do with', at: 4450 },
  { text: 'ir al grano', meaning: 'to get to the point', at: 4520 },
  { text: 'echar una mano', meaning: 'to lend a hand', at: 4590 },
  { text: 'meter la pata', meaning: 'to put one’s foot in it, to mess up', at: 4660 },
  { text: 'tomar el pelo', meaning: 'to pull someone’s leg, to tease', at: 4730 },
  { text: 'costar un ojo de la cara', meaning: 'to cost an arm and a leg', at: 4800 },
  { text: 'quedarse en blanco', meaning: 'to draw a blank', at: 4870 },
  { text: 'hacer la vista gorda', meaning: 'to turn a blind eye', at: 4940 },
];

// Dedupe phrases by folded text
const seenP = new Set();
const phrases = CURATED_PHRASES.filter((p) => {
  const k = fold(p.text);
  if (seenP.has(k)) return false;
  seenP.add(k);
  return true;
});

// Load existing frequency, forms, subs, wiki
const freq = JSON.parse(await readFile(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
const formsObj = JSON.parse(await readFile(new URL('../data/es/forms.json', import.meta.url), 'utf8'));
const formsTable = { ...formsObj.forms };

function loadCounts(text) {
  const map = new Map();
  let total = 0;
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^(\S+)\s+(\d+)$/);
    if (!m) continue;
    const f = fold(m[1]);
    const n = Number(m[2]);
    if (!n) continue;
    const lem = formsTable[f] || f;
    map.set(lem, (map.get(lem) || 0) + n);
    total += n;
  }
  const perM = new Map([...map].map(([k, v]) => [k, (v / total) * 1e6]));
  return perM;
}

const subsPerM = loadCounts(await readFile(join(dir, 'subs.txt'), 'utf8'));
const wikiPerM = loadCounts(await readFile(join(dir, 'wiki.txt'), 'utf8'));

// Find everyday core words that are NOT yet in freq.words (and fetch their Kaikki definition + forms!)
const existingSet = new Set(freq.words.map(fold));
const missingEveryday = [...new Set(EVERYDAY_CORE.map(fold))].filter((w) => !existingSet.has(w));
console.log('Everyday core words already in list:', EVERYDAY_CORE.length - missingEveryday.length, 'missing to add:', missingEveryday.length, missingEveryday);

// Stream Kaikki to extract definitions, POS, and inflected forms ONLY for missingEveryday
const needed = new Set(missingEveryday);
const addedMeta = new Map(); // lemma -> { pos, meaning, forms: [] }
const POS_MAP = { verb: 'verb', noun: 'noun', adj: 'adj', adv: 'adv', prep: 'prep', conj: 'conj', pron: 'pron', det: 'det', num: 'num', intj: 'intj' };
const VOS_RE = /\b(?:vosotros|vosotras|vos|vuestro|vuestra|vuestros|vuestras)\b/i;
const SKIP_RE = /^(?:misspelling|obsolete|archaic|dated|alternative (?:spelling|form)|eye dialect|clipping of|initialism of|acronym of|abbreviation of|plural of|feminine of|masculine of|diminutive of|augmentative of|superlative of|past participle of|present participle of|gerund of|inflection of|ellipsis of|synonym of)/i;

if (needed.size > 0) {
  const rl = readline.createInterface({ input: createReadStream(join(dir, 'kaikki-es.jsonl'), { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    let obj;
    try { obj = JSON.parse(line); } catch { continue; }
    const w = fold(obj.word || '');
    if (!needed.has(w) || obj.word !== w) continue;
    const pos = POS_MAP[obj.pos] || '';
    if (!pos) continue;
    const senses = [];
    for (const s of obj.senses || []) {
      const tags = s.tags || [];
      if (tags.some((t) => ['archaic', 'obsolete', 'dated', 'rare', 'form-of', 'misspelling'].includes(t))) continue;
      if (s.form_of?.length) continue;
      let g = (s.glosses || s.raw_glosses || []).filter(Boolean)[0] || '';
      if (!g || SKIP_RE.test(g) || VOS_RE.test(g) || /:/.test(g)) continue;
      g = g.replace(/^(?:\([^)]{1,45}\)\s*)+/, '').replace(/\s*\([^)]{20,}\)/g, '').replace(/[.,;:\s]+$/, '').trim();
      if (g.length > 55) g = g.split(/[,;]\s*/).slice(0, 2).join(', ').trim();
      if (pos === 'verb' && !/^to\s/i.test(g) && /^[a-z]/.test(g)) g = `to ${g}`;
      if (g && g.length <= 65 && (g.match(/\(/g) || []).length === (g.match(/\)/g) || []).length) senses.push(g);
    }
    const forms = (obj.forms || []).map((f) => fold(f.form || '')).filter((f) => /^[a-záéíóúüñ]+$/.test(f) && f !== w && !f.endsWith('áis') && !f.endsWith('éis') && !f.endsWith('ís') && !f.endsWith('asteis') && !f.endsWith('isteis'));
    if (!addedMeta.has(w) || (senses.length > (addedMeta.get(w).senses?.length || 0))) {
      addedMeta.set(w, { pos, senses: [...new Set(senses)].slice(0, 3), forms });
    }
  }
}

// Curated fallbacks for any newly added everyday words that need crisp learner definitions
const NEW_MEANINGS_OVERRIDE = {
  fregadero: 'kitchen sink',
  lavavajillas: 'dishwasher',
  tostadora: 'toaster',
  desatascar: 'to unclog, to clear a blockage',
  calabacín: 'zucchini, courgette',
  berenjena: 'eggplant, aubergine',
  cilantro: 'cilantro, coriander',
  estornudar: 'to sneeze',
  sarpullido: 'rash',
  moretón: 'bruise',
  esguince: 'sprain',
  tirita: 'band-aid, adhesive bandage',
  bostezar: 'to yawn',
  tintorería: 'dry cleaner',
  ferretería: 'hardware store',
  frutería: 'fruit shop, greengrocer',
  carnicería: 'butcher shop',
  grapadora: 'stapler',
  rotonda: 'roundabout, traffic circle',
  chubasquero: 'raincoat',
  lloviznar: 'to drizzle',
  llovizna: 'drizzle',
  chaparrón: 'downpour, heavy shower',
  granizar: 'to hail',
  bochorno: 'sweltering heat; embarrassment',
  desahogar: 'to vent, to let off steam (refl.)',
  ilusionar: 'to excite, to make hopeful',
  arrepentir: 'to regret, to repent (refl.)',
  reconciliar: 'to reconcile, to make up (refl.)',
  malgastar: 'to waste, to squander',
  papeleo: 'paperwork, red tape',
  reembolso: 'refund, reimbursement',
  agobiar: 'to overwhelm, to stress out',
  agobiado: 'overwhelmed, stressed out',
  estresado: 'stressed, stressed out',
  aliviado: 'relieved',
  decepcionado: 'disappointed',
  entusiasmado: 'excited, enthusiastic',
  chismoso: 'gossipy; gossip',
  encía: 'gum (mouth)',
  párpado: 'eyelid',
  pantorrilla: 'calf (leg)',
  picor: 'itch, itching',
  transbordo: 'transfer (train, bus)',
  planchar: 'to iron (clothes)',
  quincena: 'fortnight, two-week pay period',
};

const meanings = { ...freq.meanings };
const posMap = { ...freq.pos };
const addedWords = [];
let formsAdded = 0;

for (const w of missingEveryday) {
  const m = addedMeta.get(w);
  const meaning = NEW_MEANINGS_OVERRIDE[w] || (m?.senses || []).join('; ');
  if (!meaning) {
    console.warn('Skipping everyday word with no meaning:', w);
    continue;
  }
  addedWords.push(w);
  meanings[w] = meaning;
  posMap[w] = m?.pos || (/(ar|er|ir|ír)$/.test(w) ? 'verb' : 'noun');
  for (const f of m?.forms || []) {
    if (!formsTable[f] && !existingSet.has(f) && !needed.has(f)) {
      formsTable[f] = w;
      formsAdded++;
    }
  }
}

// Re-score all single words toward everyday speech while anchoring in the balanced 3-corpus rank:
// - Existing rank already blends subs (50%) + Leipzig news (30%) + wiki (20%).
// - Penalize words that are heavily Wikipedia/news-skewed (high wiki, very low subs).
// - Gently boost everyday spoken words (high subs, low wiki) + lift everyday-domain words that were buried past #1,500.
const everydaySet = new Set(EVERYDAY_CORE.map(fold));
const origRank = new Map(freq.words.map((w, i) => [fold(w), i + 1]));
const pool = [...freq.words.map(fold), ...addedWords];

const scored = pool.map((w) => {
  const r0 = origRank.get(w) || 9500;
  const s = subsPerM.get(w) || 0;
  const wk = wikiPerM.get(w) || 0;
  // Base score: lower is better (rank-like)
  let effectiveRank = r0;

  // Speech vs Wikipedia skew adjustment (only past top 250 core grammar words)
  if (r0 > 250) {
    if (wk > 8 && s < wk * 0.15) {
      // Heavy Wikipedia/news word with very little everyday speech (e.g. municipio, diputado, legislativo)
      effectiveRank *= 1.65;
    } else if (s > 15 && s > wk * 4) {
      // Strongly spoken everyday word
      effectiveRank *= 0.82;
    }
  }

  // Lift everyday-domain words buried past #1,200 into natural B1–B2 everyday bands (#900–#2,600)
  if (everydaySet.has(w) && effectiveRank > 1200) {
    const liftTarget = 1100 + Math.min(1500, Math.round(Math.log10(Math.max(10, effectiveRank - 1000)) * 420));
    effectiveRank = Math.min(effectiveRank, liftTarget);
  }

  return { w, r0, effectiveRank, s, wk };
});

scored.sort((a, b) => a.effectiveRank - b.effectiveRank || a.r0 - b.r0);
const nextWords = scored.slice(0, 10000).map((x) => x.w);
const droppedByCap = scored.slice(10000).map((x) => x.w);
const retired = [...new Set([...(freq.retired || []), ...droppedByCap])];

// Check top-200 diff & biggest everyday movers
const top200Before = new Set(freq.words.slice(0, 200));
const top200After = new Set(nextWords.slice(0, 200));
const entered200 = [...top200After].filter((w) => !top200Before.has(w));
const left200 = [...top200Before].filter((w) => !top200After.has(w));

const movers = scored
  .map((x, i) => ({ w: x.w, before: x.r0, after: i + 1, delta: x.r0 - (i + 1) }))
  .filter((x) => x.after <= 3000);
const biggestRisers = [...movers].sort((a, b) => b.delta - a.delta).slice(0, 25);
const biggestDroppers = scored
  .map((x, i) => ({ w: x.w, before: x.r0, after: i + 1, delta: (i + 1) - x.r0 }))
  .filter((x) => x.before <= 2500)
  .sort((a, b) => b.delta - a.delta)
  .slice(0, 25);

const outFreq = {
  rev: 2,
  name: 'Everyday Spanish',
  credit: freq.credit,
  words: nextWords,
  retired,
  phrases,
  meanings,
  pos: posMap,
};

await writeFile(new URL('../data/es/frequency.json', import.meta.url), JSON.stringify(outFreq));
await writeFile(new URL('../data/es/forms.json', import.meta.url), JSON.stringify({ forms: formsTable }));

// Update scripts/es-words.tsv & scripts/es-meanings.txt to stay in sync
const oldTsv = new Map();
for (const line of (await readFile(new URL('./es-words.tsv', import.meta.url), 'utf8')).split(/\r?\n/).slice(1)) {
  const [w, , , src] = line.split('\t');
  if (w) oldTsv.set(fold(w), src || 'kaikki');
}
const tsvOut = ['lemma\tpos\tmeaning\tsource', ...nextWords.map((w) => [w, posMap[w] || '', meanings[w] || '', oldTsv.get(w) || 'everyday'].join('\t'))];
await writeFile(new URL('./es-words.tsv', import.meta.url), tsvOut.join('\n') + '\n');
await writeFile(new URL('./es-meanings.txt', import.meta.url), nextWords.map((w) => `${w}:${meanings[w]}`).join('\n') + '\n');

console.log({
  words: nextWords.length,
  phrases: phrases.length,
  addedEveryday: addedWords.length,
  formsAdded,
  totalForms: Object.keys(formsTable).length,
  enteredTop200: entered200.length,
  leftTop200: left200.length,
  sampleRisers: biggestRisers.slice(0, 15).map((x) => `${x.w} (#${x.before}->#${x.after})`),
  sampleDroppers: biggestDroppers.slice(0, 15).map((x) => `${x.w} (#${x.before}->#${x.after})`),
});
