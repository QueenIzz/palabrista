// Patterns: a structure to practise rather than one word ("lo + adjective + que", "acabar de +
// infinitive"). Pure, no DOM.
//
// pattern:<lang>:<id>   { id, lang, name, meaning, hint, match, examples: [{ text, en, alts }],
//                         starter (the bundled one it came from, or null), usedAt, createdAt }
// Its cards: { …card, kind: 'pattern-recognize' | 'pattern-produce', patternKey, wordKey: null }.
// It climbs the same ladder as a word: Seen (added) → Recognize → Recall (its two cards holding) →
// Use (the app finds it in a diario entry you wrote; text copied from the prompt doesn't count).
//
// `match`: the steps a run of words must follow, so the app can find the pattern in text:
//   "que"        that word (accents and case aside); "me|te|se" one of them
//   "@acabar"    any form of that verb or word (through the lemmatizer); "@caer|@romper"
//   "*"          any one word
//   "~"          0 to 3 words; "+" 1 to 3 words
//   "INF"        an infinitive (clitics allowed: hacerlo); "GER" a gerund (esperando)
//   "SUBJ"       a subjunctive form: present (tengas) or past (tuviera, tuviese)

import { tokenize, loose, fold } from './text.js';
import { conjugate, isVerb } from './conjugate.js';

export const PATTERN_KINDS = ['pattern-recognize', 'pattern-produce'];
/** Both pattern kinds, as a kind filter (practice, All cards). */
export const PATTERN_Q = PATTERN_KINDS.join(',');
export const patternKey = (lang, id) => `pattern:${lang}:${id}`;

const CLITIC = /(?:me|te|se|lo|la|le|nos|los|las|les)+$/;
const SHORT = new Set(['ir', 'ser', 'ver', 'dar', 'oír', 'oir', 'reír', 'reir']);
const stripClitics = (w) => { const s = w.replace(CLITIC, ''); return (s.length >= 3 || SHORT.has(s)) ? s : w; };
const verbish = (w) => isVerb(w) || SHORT.has(w);
const isInf = (w) => verbish(w) || verbish(stripClitics(w));
const isGer = (w) => /(ando|iendo|yendo)$/.test(stripClitics(w));

/** The subjunctive forms of a verb (present + past, or past only), loose spelling. Cached. */
const subjCache = new Map();
const pastSubjCache = new Map();
/** Drop cached subjunctive tables (e.g. once forms.json arrives). */
export function clearSubjCache() { subjCache.clear(); pastSubjCache.clear(); }

function subjForms(verb, isForm, pastOnly = false) {
  const cache = pastOnly ? pastSubjCache : subjCache;
  if (cache.has(verb)) return cache.get(verb);
  const t = conjugate(verb, isForm);
  const out = new Set();
  if (t) {
    if (!pastOnly) for (const f of t.subj || []) out.add(loose(f));
    // Past subjunctive: from the preterite ellos form (tuvieron → tuviera, tuviese).
    const ellos = t.pret?.[4];
    if (ellos && /ron$/.test(ellos)) {
      const base = ellos.slice(0, -3);
      for (const e of ['ra', 'ras', 'ramos', 'ran', 'se', 'ses', 'semos', 'sen']) out.add(loose(base + e));
    }
  }
  cache.set(verb, out);
  return out;
}

/** Whether one word fits one step. `lem`: word → base word. `isForm(form, lemma)`: the form table. */
function fits(step, word, lem, isForm) {
  const w = loose(word);
  if (step === '*') return true;
  if (step === 'INF') return isInf(w);
  if (step === 'GER') return isGer(w);
  if (step === 'SUBJ' || step === 'PSUBJ') {
    const pastOnly = step === 'PSUBJ';
    const base = lem(word);
    // fuera, fuese: ser and ir share them (and "fuera" is also "outside", so the lemmatizer may say so).
    const verbs = base === 'ser' || base === 'ir' || /^fue[rs]/.test(w) ? ['ser', 'ir'] : [base];
    // "des" (tú pres. subj. of dar) may not be in forms.json; "dé" must have its accent so "de" never matches.
    if (!pastOnly && (w === 'des' || fold(word) === 'dé') && !verbs.includes('dar')) verbs.push('dar');
    return verbs.some((v) => verbish(v) && subjForms(v, (f) => isForm(f, v), pastOnly).has(w));
  }
  return step.split('|').some((alt) => {
    if (alt.startsWith('@')) return loose(lem(word)) === loose(alt.slice(1));
    if (alt === 'si' && fold(word) === 'sí') return false;
    return loose(alt) === w;
  });
}

const SENT_BREAK = /[.!?\n]/;

/** Find every non-overlapping match of a pattern in text, never crossing sentence boundaries. */
export function findAllPatterns(match, text, lem = (w) => w, isForm = () => false) {
  if (!Array.isArray(match) || !match.length || match[0] === '~' || match[0] === '+') return [];
  const src = text || '';
  const toks = tokenize(src);
  const hasBreak = (fromIdx, toIdx) => fromIdx >= 0 && SENT_BREAK.test(src.slice(toks[fromIdx].end, toks[toIdx].start));
  const go = (si, ti, prevTi) => {
    if (si === match.length) return ti;
    const step = match[si];
    if (step === '~' || step === '+') {
      for (let skip = step === '+' ? 1 : 0; skip <= 3 && ti + skip <= toks.length; skip++) {
        if (skip > 0 && hasBreak(prevTi, ti + skip - 1)) break;
        const r = go(si + 1, ti + skip, skip > 0 ? ti + skip - 1 : prevTi);
        if (r != null) return r;
      }
      return null;
    }
    if (ti >= toks.length || hasBreak(prevTi, ti) || !fits(step, toks[ti].text, lem, isForm)) return null;
    return go(si + 1, ti + 1, ti);
  };
  const hits = [];
  for (let i = 0; i < toks.length; i++) {
    const end = go(0, i, -1);
    if (end != null && end > i) {
      hits.push({ start: toks[i].start, end: toks[end - 1].end });
      i = end - 1;
    }
  }
  return hits;
}

/**
 * Find a pattern in text. Returns the first match as { start, end } (character span) or null.
 * `lem`: word → base word; `isForm(form, lemma)`: optional, confirms verb forms.
 */
export function findPattern(match, text, lem = (w) => w, isForm = () => false) {
  return findAllPatterns(match, text, lem, isForm)[0] || null;
}

/** Whether a diario entry shows the pattern used: found in what she wrote, not copied from its prompt. */
export function usedIn(pattern, entry, lem, isForm) {
  const hits = findAllPatterns(pattern.match, entry?.text || '', lem, isForm);
  if (!hits.length) return false;
  const prompt = entry?.prompt ? loose(entry.prompt) : '';
  return hits.some((hit) => {
    const said = loose(entry.text.slice(hit.start, hit.end));
    return !(prompt && prompt.includes(said));
  });
}

/** Which example a pattern card shows this time: a different one each review (the two cards offset). */
export function patternExample(card, pattern) {
  const xs = (pattern?.examples || []).filter((e) => e?.text);
  if (!xs.length) return null;
  const shift = card.kind === 'pattern-produce' ? 1 : 0;
  return xs[((card.fsrs?.reps || 0) + shift) % xs.length];
}

/** A pattern record from a starter (or her own fields). */
export function makePattern(lang, spec, { id, now }) {
  return {
    id, lang,
    name: String(spec.name || '').trim(),
    meaning: String(spec.meaning || '').trim(),
    hint: String(spec.hint || '').trim(),
    match: Array.isArray(spec.match) ? spec.match : null,
    examples: (spec.examples || []).filter((e) => e?.text).map((e) => ({ text: e.text, en: e.en || '', ...(e.alts?.length ? { alts: e.alts } : {}) })),
    starter: spec.starter || null,
    usedAt: null, createdAt: now,
  };
}

const ex = (text, en, alts) => ({ text, en, ...(alts ? { alts } : {}) });

/** Common Spanish patterns, ready to add (like the common words list). Roughly B1 to B2. */
export const STARTERS = {
  es: [
    { starter: 'lo-adj-que', name: 'lo + adjective + que', meaning: 'how [adjective] something is', hint: 'The adjective agrees with what it describes.', match: ['lo', '*', 'que'],
      examples: [ex('¡No sabes lo cansada que estoy!', 'You have no idea how tired I am!', ['¡No sabes lo cansado que estoy!']), ex('Me sorprendió lo fácil que fue.', 'It surprised me how easy it was.'), ex('Mira lo bien que baila.', 'Look how well she dances.')] },
    { starter: 'acabar-de', name: 'acabar de + infinitive', meaning: 'to have just done something', hint: 'Present tense for "have just": acabo de…', match: ['@acabar', 'de', 'INF'],
      examples: [ex('Acabo de llegar a casa.', 'I’ve just got home.'), ex('Acabamos de comer.', 'We’ve just eaten.'), ex('Mi hermana acaba de salir.', 'My sister has just left.')] },
    { starter: 'volver-a', name: 'volver a + infinitive', meaning: 'to do something again', hint: 'volver a + infinitive, no "otra vez" needed.', match: ['@volver', 'a', 'INF'],
      examples: [ex('Volví a leer el libro.', 'I read the book again.'), ex('No vuelvas a hacerlo.', 'Don’t do it again.'), ex('Mañana vuelvo a intentarlo.', 'Tomorrow I’ll try again.')] },
    { starter: 'dejar-de', name: 'dejar de + infinitive', meaning: 'to stop doing something', hint: 'dejar de + infinitive.', match: ['@dejar', 'de', 'INF'],
      examples: [ex('Dejé de fumar hace un año.', 'I stopped smoking a year ago.'), ex('Por fin dejó de llover.', 'It finally stopped raining.'), ex('No dejes de llamarme.', 'Don’t forget to call me.')] },
    { starter: 'soler', name: 'soler + infinitive', meaning: 'to usually do something', hint: 'Present for now, imperfect (solía) for "used to".', match: ['suelo|sueles|suele|solemos|suelen|solía|solías|solíamos|solían|@soler', 'INF'],
      examples: [ex('Suelo levantarme temprano.', 'I usually get up early.'), ex('Solíamos ir a la playa.', 'We used to go to the beach.'), ex('¿Qué sueles hacer los domingos?', 'What do you usually do on Sundays?')] },
    { starter: 'estar-a-punto', name: 'estar a punto de + infinitive', meaning: 'to be about to do something', hint: 'estar a punto de + infinitive.', match: ['@estar', 'a', 'punto', 'de', 'INF'],
      examples: [ex('Estoy a punto de salir.', 'I’m about to leave.'), ex('El tren está a punto de llegar.', 'The train is about to arrive.'), ex('Estuve a punto de llorar.', 'I was about to cry.')] },
    { starter: 'ponerse-a', name: 'ponerse a + infinitive', meaning: 'to start doing something (suddenly)', hint: 'me puse, se puso… + a + infinitive.', match: ['me|te|se|nos', '@poner', 'a', 'INF'],
      examples: [ex('Se puso a llover.', 'It started to rain.'), ex('Me puse a estudiar a las ocho.', 'I started studying at eight.'), ex('Nos pusimos a reír.', 'We started laughing.')] },
    { starter: 'llevar-gerundio', name: 'llevar + time + gerund', meaning: 'to have been doing something for (time)', hint: 'llevo tres años + -ando / -iendo.', match: ['@llevar', '~', 'GER'],
      examples: [ex('Llevo tres años estudiando español.', 'I’ve been studying Spanish for three years.'), ex('Llevamos una hora esperando.', 'We’ve been waiting for an hour.'), ex('¿Cuánto tiempo llevas viviendo aquí?', 'How long have you been living here?')] },
    { starter: 'hace-que', name: 'hace + time + que', meaning: 'for (time) / (time) ago', hint: 'hace dos años que + present: still going on.', match: ['hace', '+', 'que'],
      examples: [ex('Hace dos años que vivo aquí.', 'I’ve been living here for two years.'), ex('Hace mucho tiempo que no te veo.', 'I haven’t seen you in a long time.'), ex('Hace una semana que empecé.', 'I started a week ago.')] },
    { starter: 'tan-como', name: 'tan … como', meaning: 'as … as', hint: 'tan + adjective or adverb + como.', match: ['tan', '*', 'como'],
      examples: [ex('Mi hermano es tan alto como mi padre.', 'My brother is as tall as my father.'), ex('No es tan difícil como parece.', 'It isn’t as hard as it looks.'), ex('Habla tan rápido como su madre.', 'She talks as fast as her mother.')] },
    { starter: 'cuanto-mas', name: 'cuanto más …, más …', meaning: 'the more …, the more …', hint: 'cuanto más (or menos), then más (or menos).', match: ['cuanto|cuanta|cuantos|cuantas', 'más|menos', '+', 'más|menos|mejor|peor'],
      examples: [ex('Cuanto más practico, más fácil me resulta.', 'The more I practise, the easier it gets.'), ex('Cuanto más lo pienso, menos me gusta.', 'The more I think about it, the less I like it.'), ex('Cuanto más duermo, más cansada estoy.', 'The more I sleep, the more tired I am.', ['Cuanto más duermo, más cansado estoy.'])] },
    { starter: 'se-me', name: 'se me + verb (it happened to me)', meaning: 'an accident: I forgot it, I dropped it…', hint: 'se + me / te / le + verb agreeing with the thing.', match: ['se', 'me|te|le|nos|les', '@olvidar|@caer|@romper|@perder|@ocurrir|@acabar|@escapar|@quedar|@ir|@pasar'],
      examples: [ex('Se me olvidó la cartera.', 'I forgot my wallet.'), ex('Se le cayó el móvil.', 'He dropped his phone.'), ex('Se nos acabó la leche.', 'We ran out of milk.')] },
    { starter: 'ojala', name: 'ojalá + subjunctive', meaning: 'I hope / if only', hint: 'Present subjunctive to hope; past (pudiera) to wish.', match: ['ojalá', '~', 'SUBJ'],
      examples: [ex('Ojalá haga sol mañana.', 'I hope it’s sunny tomorrow.'), ex('Ojalá tengas razón.', 'I hope you’re right.'), ex('Ojalá pudiera ir contigo.', 'I wish I could go with you.')] },
    { starter: 'querer-que', name: 'querer que + subjunctive', meaning: 'to want someone else to do something', hint: 'Two people: quiero que + subjunctive.', match: ['@querer', 'que', '~', 'SUBJ'],
      examples: [ex('Quiero que vengas a la fiesta.', 'I want you to come to the party.'), ex('Mi madre quiere que la llame.', 'My mother wants me to call her.'), ex('¿Quieres que te ayude?', 'Do you want me to help you?')] },
    { starter: 'para-que', name: 'para que + subjunctive', meaning: 'so that', hint: 'para que always takes the subjunctive.', match: ['para', 'que', '~', 'SUBJ'],
      examples: [ex('Te lo digo para que lo sepas.', 'I’m telling you so that you know.'), ex('Habla despacio para que te entiendan.', 'Speak slowly so they understand you.'), ex('Lo dejo aquí para que no se me olvide.', 'I’ll leave it here so I don’t forget it.')] },
    { starter: 'cuando-subj', name: 'cuando + subjunctive (the future)', meaning: 'when (it hasn’t happened yet)', hint: 'Future "when": cuando llegues, not cuando llegarás.', match: ['cuando', '~', 'SUBJ'],
      examples: [ex('Llámame cuando llegues.', 'Call me when you arrive.'), ex('Cuando tenga dinero, me compraré un coche.', 'When I have money, I’ll buy a car.'), ex('Te lo cuento cuando nos veamos.', 'I’ll tell you when we see each other.')] },
    { starter: 'es-adj-que', name: 'es + adjective + que + subjunctive', meaning: 'it’s [important, normal…] that', hint: 'Opinion or need + que + subjunctive.', match: ['es', '*', 'que', '~', 'SUBJ'],
      examples: [ex('Es importante que descanses.', 'It’s important that you rest.'), ex('Es normal que estés nervioso.', 'It’s normal for you to be nervous.', ['Es normal que estés nerviosa.']), ex('Es mejor que lo hagamos hoy.', 'It’s better if we do it today.')] },
    { starter: 'aunque-subj', name: 'aunque + subjunctive', meaning: 'even if', hint: 'Subjunctive for "even if"; indicative for "although" (a fact).', match: ['aunque', '~', 'SUBJ'],
      examples: [ex('Aunque llueva, iré.', 'Even if it rains, I’ll go.'), ex('Aunque no te guste, tienes que hacerlo.', 'Even if you don’t like it, you have to do it.'), ex('Aunque sea tarde, llámame.', 'Even if it’s late, call me.')] },
    { starter: 'sin-que', name: 'sin que + subjunctive', meaning: 'without someone doing something', hint: 'sin que always takes the subjunctive.', match: ['sin', 'que', '~', 'SUBJ'],
      examples: [ex('Salió sin que nadie lo viera.', 'He left without anyone seeing him.'), ex('Lo hice sin que me lo pidieras.', 'I did it without you asking me.'), ex('Entra sin que te oigan.', 'Go in without them hearing you.')] },
    { starter: 'por-mucho-que', name: 'por mucho que + subjunctive', meaning: 'however much / no matter how much', hint: 'por mucho (or más) que + subjunctive.', match: ['por', 'mucho|mucha|muchos|muchas|más', 'que', '~', 'SUBJ'],
      examples: [ex('Por mucho que lo intente, no me sale.', 'However hard I try, I can’t do it.'), ex('Por mucho que llueva, saldremos.', 'No matter how much it rains, we’ll go out.'), ex('Por más que insistas, no voy a ir.', 'No matter how much you insist, I’m not going.')] },
    { starter: 'si-pasado', name: 'si + past subjunctive, conditional', meaning: 'if I were / had…, I would…', hint: 'si tuviera…, viajaría…', match: ['si', '~', 'PSUBJ'],
      examples: [ex('Si tuviera tiempo, viajaría más.', 'If I had time, I’d travel more.'), ex('Si fuera tú, no lo haría.', 'If I were you, I wouldn’t do it.'), ex('Si pudiera, me mudaría a la playa.', 'If I could, I’d move to the beach.')] },
    { starter: 'como-si', name: 'como si + past subjunctive', meaning: 'as if', hint: 'como si always takes the past subjunctive.', match: ['como', 'si', '~', 'PSUBJ'],
      examples: [ex('Habla como si fuera el jefe.', 'He talks as if he were the boss.'), ex('Me miró como si no me conociera.', 'She looked at me as if she didn’t know me.'), ex('Actúa como si nada hubiera pasado.', 'He acts as if nothing had happened.')] },
  ],
};

const SLOT = {
  adjective: '*', adjetivo: '*', adverb: '*', adverbio: '*', noun: '*', sustantivo: '*', word: '*', palabra: '*', adj: '*', verb: '*', verbo: '*',
  infinitive: 'INF', infinitivo: 'INF', inf: 'INF',
  subjunctive: 'SUBJ', subjuntivo: 'SUBJ', subj: 'SUBJ',
  gerund: 'GER', gerundio: 'GER',
  something: '+', someone: '+', time: '+', algo: '+', alguien: '+', tiempo: '+', x: '+',
};
const GLUE = new Set(['+', 'and', 'or', 'then', '/']);
const NOISE = new Set(['conditional', 'condicional', 'indicative', 'indicativo']);

/**
 * The match steps from a pattern written the way she'd write it: "tan … como" → tan, a gap, como;
 * "acabar de + infinitive" → any form of acabar, de, an infinitive; "lo + adjective + que".
 * … (or ...) is a gap of a few words; grammar words (or [algo] slots) become slots; a Spanish verb
 * matches any of its forms. Parenthetical notes are left out. Returns null when nothing usable is left.
 */
export function matchFromName(name) {
  const cleaned = String(name || '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]/g, (_, inner) => {
      const ws = inner.trim().toLocaleLowerCase('es').split(/\s+/).filter(Boolean);
      return ws.length && ws.every((x) => SLOT[x] || x === 'past' || x === 'imperfect') ? ` ${ws.join(' ')} ` : ' ';
    })
    .replace(/\.\.\.|…/g, ' … ')
    .replace(/[,;:!?¡¿.]/g, ' ');
  const raw = cleaned.split(/\s+/).filter(Boolean);
  const steps = [];
  for (let idx = 0; idx < raw.length; idx++) {
    const w = raw[idx].toLocaleLowerCase('es');
    if (GLUE.has(w) || NOISE.has(w)) continue;
    let step;
    const next = raw[idx + 1]?.toLocaleLowerCase('es');
    if ((w === 'past' || w === 'imperfect') && SLOT[next] === 'SUBJ') {
      step = 'PSUBJ';
      idx++;
    } else if (w === '…') {
      step = '+';
    } else if (SLOT[w]) {
      step = SLOT[w];
    } else if (/[|@]/.test(w)) {
      step = w;
    } else if (verbish(w) && w.endsWith('se')) {
      steps.push('me|te|se|nos');
      step = `@${w.slice(0, -2)}`;
    } else if (verbish(w)) {
      step = `@${w}`;
    } else {
      step = w;
    }
    if ((step === '+' || step === '~') && (!steps.length || ['+', '~'].includes(steps.at(-1)))) continue;
    // A subjunctive often comes a word or two later (ojalá que llueva, para que me lo digas).
    if ((step === 'SUBJ' || step === 'PSUBJ') && steps.length && !['+', '~'].includes(steps.at(-1))) steps.push('~');
    steps.push(step);
  }
  while (['+', '~'].includes(steps.at(-1))) steps.pop();
  return steps.length && steps.some((x) => !['*', '+', '~', 'INF', 'SUBJ', 'PSUBJ', 'GER'].includes(x)) ? steps : null;
}

/** The starters for a language (by its code), or []. */
export const startersFor = (l) => (l && !l.signed && STARTERS[l.code]) || [];
