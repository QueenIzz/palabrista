import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, fold, sentences, sentenceAround, neighbors, findPhrases, suggestIdiom, sanitizeProducePrompt } from '../src/model/text.js';
import { parseTranscript, detectFormat, parseTime, formatTime, paragraphs, isPlaceNote, placeStart, placeNote, activeSegmentIndex, followScrollTop } from '../src/model/transcript.js';
import { makeLemmatizer, wordKey, guessSpanish } from '../src/model/lemma.js';

test('tokenize keeps accents, ñ and inner hyphens, drops ¿¡ and digits', () => {
  const t = tokenize('¿Qué año? ¡Ojalá! 25 niños, hasta-luego.');
  assert.deepEqual(t.map((x) => x.text), ['Qué', 'año', 'Ojalá', 'niños', 'hasta-luego']);
  assert.equal('¿Qué año?'.slice(t[1].start, t[1].end), 'año');
});

test('fold lowercases but keeps accents', () => {
  assert.equal(fold('Ojalá'), 'ojalá');
  assert.notEqual(fold('Sí'), fold('si'));
});

test('sentences split on end marks followed by space, keep closing quotes', () => {
  const s = sentences('Hola. ¿Qué tal? «Bien», dijo. Y ya…');
  assert.deepEqual(s.map((x) => x.text), ['Hola.', '¿Qué tal?', '«Bien», dijo.', 'Y ya…']);
  const text = 'Uno dos. Tres cuatro! Cinco';
  assert.equal(sentenceAround(text, text.indexOf('cuatro')).text, 'Tres cuatro!');
  assert.deepEqual(neighbors(text, text.indexOf('cuatro')), { before: 'Uno dos.', after: 'Cinco' });
});

test('times parse and format', () => {
  assert.equal(parseTime('01:02:03,500'), 3723.5);
  assert.equal(parseTime('2:03'), 123);
  assert.equal(formatTime(1112), '18:32');
  assert.equal(formatTime(3723), '1:02:03');
});

test('SRT', () => {
  const srt = '1\n00:00:01,000 --> 00:00:03,200\n<i>Hola</i> a todos.\n\n2\n00:00:03,200 --> 00:00:06,000\nHoy hablamos\nde la Navidad.\n';
  const { format, segments } = parseTranscript(srt);
  assert.equal(format, 'srt');
  assert.deepEqual(segments, [
    { t: 1, end: 3.2, text: 'Hola a todos.' },
    { t: 3.2, end: 6, text: 'Hoy hablamos de la Navidad.' },
  ]);
});

test('VTT from YouTube drops the repeated rolling line', () => {
  const vtt = 'WEBVTT\nKind: captions\nLanguage: es\n\n00:00:01.000 --> 00:00:03.000 align:start position:0%\nen mi familia la<00:00:01.500><c> Navidad</c>\n\n00:00:03.000 --> 00:00:05.000 align:start position:0%\nen mi familia la Navidad\nempieza en diciembre\n';
  assert.equal(detectFormat(vtt), 'vtt');
  assert.deepEqual(parseTranscript(vtt).segments.map((s) => s.text), ['en mi familia la Navidad', 'empieza en diciembre']);
  const ent = 'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n&quot;No s&#39;est&apos;a&quot; &amp; &lt;2&gt;&nbsp;aquí\n';
  assert.equal(parseTranscript(ent).segments[0].text, '"No s\'est\'a" & <2> aquí');
});

test("YouTube's Show transcript panel, both copy shapes", () => {
  const twoLine = 'Transcript\n0:00\nBueno, hola.\n0:04\nHoy vamos a hablar\nde la Navidad.\n1:02:10\nAdiós.';
  const a = parseTranscript(twoLine);
  assert.equal(a.format, 'youtube');
  assert.deepEqual(a.segments, [
    { t: 0, end: 4, text: 'Bueno, hola.' },
    { t: 4, end: 3730, text: 'Hoy vamos a hablar de la Navidad.' },
    { t: 3730, end: null, text: 'Adiós.' },
  ]);
  const oneLine = '0:14 mis tíos llegan\n0:18 de madrugada';
  assert.deepEqual(parseTranscript(oneLine).segments.map((s) => [s.t, s.text]), [[14, 'mis tíos llegan'], [18, 'de madrugada']]);
});

test('transcript-extension export: "(00:24) text" stamps and a title header', () => {
  const ext = '(39) Pupusa - YouTube\n\nTranscripts:\n(00:00) Me encuentro aquí.\n(00:24)  Bienvenidos.\n(1:02:05) Adiós.';
  const { format, segments } = parseTranscript(ext);
  assert.equal(format, 'youtube');
  assert.deepEqual(segments.map((s) => [s.t, s.end, s.text]), [[0, 24, 'Me encuentro aquí.'], [24, 3725, 'Bienvenidos.'], [3725, null, 'Adiós.']]);
});

test('plain text becomes sentences with no times', () => {
  const { format, segments } = parseTranscript('Era una noche fría. Tita lloraba.\n\nLa cocina olía a canela.');
  assert.equal(format, 'text');
  assert.deepEqual(segments.map((s) => s.text), ['Era una noche fría.', 'Tita lloraba.', 'La cocina olía a canela.']);
  assert.equal(segments[0].t, null);
});

test('plain text keeps its paragraphs, and every sentence stays its own segment', () => {
  const { segments } = parseTranscript('Era una noche fría. Tita lloraba.\n\nLa cocina olía a canela.\nY a chocolate.\n\n\nFin.');
  assert.deepEqual(segments.map((s) => s.text), ['Era una noche fría.', 'Tita lloraba.', 'La cocina olía a canela. Y a chocolate.'.split(' Y')[0], 'Y a chocolate.', 'Fin.']);
  assert.deepEqual(paragraphs(segments), [[0, 1], [2, 3], [4]]);
  assert.deepEqual(paragraphs(segments, 2, 4), [[2, 3]]);
});

test('texts saved before paragraphs read in groups of four sentences', () => {
  const segs = Array.from({ length: 6 }, (_, i) => ({ t: null, end: null, text: `Frase ${i}.` }));
  assert.deepEqual(paragraphs(segs), [[0, 1, 2, 3], [4, 5]]);
});

test('Spanish forms find her words, and only her words', () => {
  const known = new Set(['aprovechar', 'llegar', 'poder', 'querer', 'pedir', 'buscar', 'empezar', 'conocer', 'vivir', 'comer', 'canción', 'luz', 'bonito', 'tío', 'hablar']);
  const cases = {
    aproveché: 'aprovechar', aprovechamos: 'aprovechar', aprovechando: 'aprovechar', aprovecharemos: 'aprovechar', aprovecharía: 'aprovechar',
    llegué: 'llegar', busqué: 'buscar', empecé: 'empezar', puedo: 'poder', quieren: 'querer', pidió: 'pedir', conozco: 'conocer',
    vivíamos: 'vivir', comieron: 'comer', luces: 'luz', bonitas: 'bonito', tías: 'tío', hablaban: 'hablar',
  };
  for (const [form, lemma] of Object.entries(cases)) assert.equal(guessSpanish(form, known), lemma, form);
  assert.equal(guessSpanish('casas', known), null, 'not one of her words: no guess');
  const lem = makeLemmatizer({}, {}, { known, lang: 'es' });
  assert.equal(lem('Aproveché'), 'aprovechar');
  assert.equal(lem('hablar'), 'hablar');
});

test('lemmatizer: fixes beat the table, unknown words are their own lemma', () => {
  const lem = makeLemmatizer({ aprovechamos: 'aprovechar', fue: 'ir' }, { fue: 'ser' });
  assert.equal(lem('Aprovechamos'), 'aprovechar');
  assert.equal(lem('fue'), 'ser');
  assert.equal(lem('posada'), 'posada');
  assert.equal(wordKey('es', 'Posada'), 'word:es:posada');
});

test('typed answers ignore accents, ñ, case and punctuation', async () => {
  const { answerMatches } = await import('../src/model/text.js');
  assert.equal(answerMatches('tuvimos', ['tuvimos']), true);
  assert.equal(answerMatches('Mama', ['mamá']), true);
  assert.equal(answerMatches('nino', ['niño']), true);
  assert.equal(answerMatches('esta bien!', ['está bien']), true);
  assert.equal(answerMatches('tenemos', ['tuvimos']), false);
  assert.equal(answerMatches('', ['algo']), false);
});

test('a mistake is about the first word the fix changed, as its base word', async () => {
  const { mistakeLemma } = await import('../src/model/mistakes.js');
  const lem = (w) => ({ estoy: 'estar', fui: 'ir' }[fold(w)] || fold(w));
  assert.equal(mistakeLemma('Soy aburrida', 'Estoy aburrida', lem), 'estar');
  assert.equal(mistakeLemma('Yo fue a la playa', 'Yo fui a la playa', lem), 'ir');
  assert.equal(mistakeLemma('esta bien', 'está bien', lem), null, 'accents alone are not a mistake about a word');
  assert.equal(mistakeLemma('la problema', 'el problema', lem, (w) => w === 'problema'), 'problema', 'a word of hers in the fix');
  assert.equal(mistakeLemma('la problema', 'el problema', lem), 'el');
  assert.equal(mistakeLemma('Tengo frio', 'Tengo frío y hambre', lem, (w) => w === 'hambre'), 'hambre', 'prefers a word she has');
});

test('a video place: written as "m:ss of m:ss", read back, and her own notes left alone', () => {
  assert.equal(placeNote(1120, 2520), '18:40 of 42:00');
  assert.equal(placeStart('18:40 of 42:00'), 1120);
  assert.equal(placeStart('1:02:03'), 3723);
  assert.equal(placeStart('S1 E3'), null);
  assert.equal(placeStart('p. 112'), null);
  assert.equal(isPlaceNote(''), true);
  assert.equal(isPlaceNote('18:40 / 42:00'), true);
  assert.equal(isPlaceNote('S1 E3, 18:40'), false);
});

test('activeSegmentIndex tracks playback time and ignores buffering / pre-play 0 glitches', () => {
  const segs = [
    { t: 0, text: 'Hola.' },
    { t: 10, text: 'Primera línea.' },
    { t: 25, text: 'Segunda línea.' },
    { t: 60, text: 'Tercera línea.' },
  ];
  assert.equal(activeSegmentIndex(segs, 0, { state: 1 }), 0);
  assert.equal(activeSegmentIndex(segs, 9.9, { state: 1 }), 1, '0.15s lead highlights slightly ahead');
  assert.equal(activeSegmentIndex(segs, 26, { state: 1 }), 2);
  // Buffering (state 3) never jumps the active line
  assert.equal(activeSegmentIndex(segs, 0, { prev: 2, state: 3, startAt: 25 }), 2);
  // Cued / unstarted / paused t=0 never snaps back to line 0 when resuming mid-video
  assert.equal(activeSegmentIndex(segs, 0, { prev: 2, state: 5, startAt: 25 }), 2);
  assert.equal(activeSegmentIndex(segs, 0, { prev: -1, state: -1, startAt: 25 }), -1);
  // Seeking while paused (state 2) to a real non-zero timestamp updates normally
  assert.equal(activeSegmentIndex(segs, 61, { prev: 2, state: 2, startAt: 25 }), 3);
  // Playing from 0 intentionally still works
  assert.equal(activeSegmentIndex(segs, 0, { prev: 2, state: 1, startAt: 25 }), 0);
});

test('followScrollTop keeps active line inside container without unnecessary jumps', () => {
  // Already comfortably inside viewport -> null (no scroll)
  assert.equal(followScrollTop({ lineTop: 120, lineHeight: 36, scrollTop: 50, clientHeight: 300, scrollHeight: 1200 }), null);
  // Below comfortable lower edge -> scrolls so line lands near 28% from top
  assert.equal(followScrollTop({ lineTop: 320, lineHeight: 36, scrollTop: 50, clientHeight: 300, scrollHeight: 1200 }), 236);
  // Above comfortable top edge -> scrolls up to ~28% anchor
  assert.equal(followScrollTop({ lineTop: 60, lineHeight: 36, scrollTop: 200, clientHeight: 300, scrollHeight: 1200 }), 0);
  // Clamps to maxScroll at the bottom of the transcript
  assert.equal(followScrollTop({ lineTop: 1140, lineHeight: 36, scrollTop: 500, clientHeight: 300, scrollHeight: 1200 }), 900);
  // Non-scrollable container -> null
  assert.equal(followScrollTop({ lineTop: 100, lineHeight: 36, scrollTop: 0, clientHeight: 400, scrollHeight: 300 }), null);
});

test('findPhrases matches fixed phrases, conjugated verbs, and pronominal phrases without crossing sentences', () => {
  const lem = makeLemmatizer({ echo: 'echar', di: 'dar', dio: 'dar', burles: 'burlarse' });
  const lemBase = (w) => ({ echo: 'echar', di: 'dar', dio: 'dar', burles: 'burlar' }[fold(w)] || lem(w));
  const phrases = ['de repente', 'echar de menos', 'darse cuenta', 'burlarse de', 'a punto de', 'a punto'];

  const s1 = 'Mateo se levantó de repente. Echo de menos a mi familia.';
  const h1 = findPhrases(s1, phrases, lemBase);
  assert.deepEqual(h1.map((m) => [m.phrase, s1.slice(m.start, m.end)]), [
    ['de repente', 'de repente'],
    ['echar de menos', 'Echo de menos'],
  ]);

  const s2 = 'Me di cuenta ayer y no te burles de él.';
  const h2 = findPhrases(s2, phrases, lemBase);
  assert.deepEqual(h2.map((m) => [m.phrase, s2.slice(m.start, m.end)]), [
    ['darse cuenta', 'Me di cuenta'],
    ['burlarse de', 'te burles de'],
  ]);

  // Longest phrase wins over shorter overlapping phrase
  const s3 = 'Estaba a punto de salir.';
  assert.deepEqual(findPhrases(s3, phrases, lemBase).map((m) => m.phrase), ['a punto de']);

  // Never matches across sentence boundaries
  assert.deepEqual(findPhrases('Habló de. Repente llegó.', phrases, lemBase), []);
});

test('suggestIdiom detects known phrase around the tapped word from gloss', () => {
  const s = 'Mateo se levantó de repente.';
  const at = s.indexOf('repente');
  const hit = suggestIdiom(s, at, at + 7, 'de repente: suddenly');
  assert.deepEqual(hit, { phrase: 'de repente', meaning: 'suddenly', start: s.indexOf('de repente'), end: s.indexOf('de repente') + 10 });

  const s2 = 'Estoy de acuerdo contigo.';
  const a2 = s2.indexOf('acuerdo');
  const hit2 = suggestIdiom(s2, a2, a2 + 7, 'agreement; de acuerdo: OK, agreed');
  assert.equal(hit2.phrase, 'de acuerdo');
  assert.equal(hit2.meaning, 'OK, agreed');

  assert.equal(suggestIdiom('Un acuerdo justo.', 3, 10, 'agreement; de acuerdo: OK, agreed'), null);
});

test('sanitizeProducePrompt strips leaked Spanish target without harming English cognates', () => {
  assert.equal(sanitizeProducePrompt('to make fun of (burlarse de)', 'burlarse'), 'to make fun of');
  assert.equal(sanitizeProducePrompt('de repente: suddenly', 'repente'), 'suddenly');
  assert.equal(sanitizeProducePrompt('to finish; acabar de: to have just', 'acabar'), 'to finish; to have just');
  assert.equal(sanitizeProducePrompt('to bring closer; acercarse: to approach', 'acercar'), 'to bring closer; to approach');
  assert.equal(sanitizeProducePrompt('idea', 'idea'), 'idea');
  assert.equal(sanitizeProducePrompt('to miss (someone)', 'extrañar'), 'to miss (someone)');
});

test('findPhrases does not overlap shorter phrases and spans exact token indices for Diario/Reader marking', () => {
  const lem = makeLemmatizer({ echo: 'echar', di: 'dar' });
  const text = 'De repente me di cuenta de algo.';
  const toks = tokenize(text);
  const hits = findPhrases(text, ['de repente', 'darse cuenta', 'cuenta'], lem);
  assert.deepEqual(hits.map((h) => [h.phrase, h.startIdx, h.endIdx, text.slice(h.start, h.end)]), [
    ['de repente', 0, 1, 'De repente'],
    ['darse cuenta', 2, 4, 'me di cuenta'],
  ]);
  // Token indices align with tokenize() so marking loops can skip covered single words cleanly
  assert.equal(toks[hits[0].startIdx].start, hits[0].start);
  assert.equal(toks[hits[0].endIdx].end, hits[0].end);
  assert.equal(toks[hits[1].startIdx].start, hits[1].start);
  assert.equal(toks[hits[1].endIdx].end, hits[1].end);
});

test('the diario hint: recent mistakes she has not retired, struggling kinds first, one a day', async () => {
  const { pickDiarioMistake, applyMistakeEdit } = await import('../src/model/mistakes.js');
  const list = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: `m${n}`, createdAt: n, category: n === 1 ? 'gender' : 'article' }));
  const week = (ms, opts) => [...new Set(Array.from({ length: 10 }, (_, day) => pickDiarioMistake(ms, { ...opts, day }).id))].sort();

  assert.deepEqual(week(list), ['m3', 'm4', 'm5', 'm6', 'm7'], 'rotates through the 5 newest');
  assert.notEqual(pickDiarioMistake(list, { day: 1 }).id, pickDiarioMistake(list, { day: 2 }).id);
  assert.deepEqual(week(list.map((m) => (m.id === 'm2' ? { ...m, lastSeenAt: 99 } : m))), ['m2', 'm4', 'm5', 'm6', 'm7'], 'a repeat is recent again');
  assert.deepEqual(week(list.map((m) => (m.id === 'm7' ? { ...m, resolvedAt: 50 } : m))), ['m2', 'm3', 'm4', 'm5', 'm6'], 'a retired one makes room');
  assert.deepEqual(week(list, { categories: { gender: { status: 'struggling' }, article: { status: 'improving' } } }), ['m1', 'm4', 'm5', 'm6', 'm7'], 'an old one of a struggling kind gets in');
  assert.equal(pickDiarioMistake([{ id: 'a', resolvedAt: 5 }], { day: 3 }), null);
  assert.equal(pickDiarioMistake([], { day: 3 }), null);
  assert.equal(pickDiarioMistake([{ id: 'a', createdAt: 1, resolvedAt: null }], { day: 3 }).id, 'a', 'null means reopened');

  const edited = applyMistakeEdit({ id: 'a', lang: 'es', wrong: 'x', right: 'y', resolvedAt: 5 }, { wrong: 'x', right: 'z' }, 9);
  assert.equal(edited.resolvedAt, 5, 'editing leaves it retired');
});

test('mistakeAnswers accepts structured alts, slash-separated options, and inline/gender slashes without accepting fragments', async () => {
  const { mistakeAnswers, applyMistakeEdit } = await import('../src/model/mistakes.js');
  const { answerMatches } = await import('../src/model/text.js');

  const slash = mistakeAnswers({ right: 'gripe / la gripe' });
  assert.equal(answerMatches('gripe', slash), true);
  assert.equal(answerMatches('la gripe', slash), true);
  assert.equal(answerMatches('una gripe', slash), false);

  const structured = mistakeAnswers({ right: 'tengo gripe', alts: ['tengo la gripe'] });
  assert.equal(answerMatches('tengo gripe', structured), true);
  assert.equal(answerMatches('tengo la gripe', structured), true);

  const gender = mistakeAnswers({ right: 'estoy cansado/a' });
  assert.equal(answerMatches('estoy cansado', gender), true);
  assert.equal(answerMatches('estoy cansada', gender), true);
  assert.equal(answerMatches('a', gender), false);

  const genderPlural = mistakeAnswers({ right: 'cansados/as' });
  assert.equal(answerMatches('cansados', genderPlural), true);
  assert.equal(answerMatches('cansadas', genderPlural), true);
  assert.equal(answerMatches('as', genderPlural), false);

  const inlineArt = mistakeAnswers({ right: 'el/la estudiante' });
  assert.equal(answerMatches('el estudiante', inlineArt), true);
  assert.equal(answerMatches('la estudiante', inlineArt), true);
  assert.equal(answerMatches('el', inlineArt), false);

  const inlinePrep = mistakeAnswers({ right: 'voy a/al cine' });
  assert.equal(answerMatches('voy al cine', inlinePrep), true);
  assert.equal(answerMatches('voy a', inlinePrep), false);
  assert.equal(answerMatches('al cine', inlinePrep), false);

  const combined = mistakeAnswers({ right: 'estoy cansado/a / me siento cansado/a' });
  assert.equal(answerMatches('estoy cansada', combined), true);
  assert.equal(answerMatches('me siento cansado', combined), true);

  const unspaced = mistakeAnswers({ right: 'gripe/la gripe' });
  assert.equal(answerMatches('gripe', unspaced), true);
  assert.equal(answerMatches('la gripe', unspaced), true);

  const singleLetters = mistakeAnswers({ right: 'y/e' });
  assert.equal(answerMatches('y', singleLetters), true);
  assert.equal(answerMatches('e', singleLetters), true);

  assert.deepEqual(mistakeAnswers(null), []);

  // [the fix, what counts, what doesn't]
  for (const [right, yes, no] of [
    ['un amigo/una amiga', ['un amigo', 'una amiga'], ['un amigo amiga', 'un una amiga']],
    ['el profesor/la profesora', ['el profesor', 'la profesora'], ['el la profesora']],
    ['es bueno/está bien', ['es bueno', 'está bien'], ['es', 'bien']],
    ['tengo gripe/tengo la gripe', ['tengo gripe', 'tengo la gripe'], ['tengo gripe la gripe']],
    ['gripe/ la gripe', ['gripe', 'la gripe'], ['una gripe']],
    ['profesor/a', ['profesor', 'profesora'], ['a']],
    ['soy inglés/a', ['soy inglés', 'soy inglesa'], ['soy a']],
    ['los profesores/as', ['los profesores', 'los profesoras'], ['as']],
    ['el/la chico/a', ['el chico', 'la chica'], ['el chica', 'la chico', 'el la chico']],
    ['el/la niño/niña', ['el niño', 'la niña'], ['el niña', 'la niño']],
    ['estoy aburrido/aburrida', ['estoy aburrido', 'estoy aburrida'], ['aburrida']],
    ['estoy muy cansado/agotado hoy', ['estoy muy cansado hoy', 'estoy muy agotado hoy'], ['hoy']],
    ['fui/estuve en Madrid', ['fui en Madrid', 'estuve en Madrid'], ['fui']],
    ['por/para ti', ['por ti', 'para ti'], ['por']],
  ]) {
    const rights = mistakeAnswers({ right });
    for (const a of yes) assert.equal(answerMatches(a, rights), true, `${right}: "${a}" counts`);
    for (const a of no) assert.equal(answerMatches(a, rights), false, `${right}: "${a}" doesn't`);
  }

  // Editing a mistake clears hidden alts when wrong/right changes, preserves them when only why/lemma changes
  const orig = { id: 'm1', lang: 'es', wrong: 'tengo un gripe', right: 'tengo gripe', alts: ['tengo la gripe'], why: 'old', lemma: 'gripe', createdAt: 1 };
  const whyOnly = applyMistakeEdit(orig, { id: 'm1', lang: 'es', wrong: 'tengo un gripe', right: 'tengo gripe', why: 'updated', lemma: 'gripe' }, 2);
  assert.deepEqual(whyOnly.alts, ['tengo la gripe']);
  const fixChanged = applyMistakeEdit(orig, { id: 'm1', lang: 'es', wrong: 'tengo un gripe', right: 'tengo resfriado', why: 'updated', lemma: 'resfriado' }, 3);
  assert.equal(fixChanged.alts, null);
  assert.equal(answerMatches('tengo la gripe', mistakeAnswers(fixChanged)), false);

  // The sheet shows the other right answers, so what it sends is what's kept
  const sheet = (alts, right = 'tengo gripe') => applyMistakeEdit(orig, { wrong: 'tengo un gripe', right, alts }, 4).alts;
  assert.deepEqual(sheet(['tengo la gripe', ' ', 'Tengo gripe', 'estoy con gripe', 'tengo la gripe']), ['tengo la gripe', 'estoy con gripe']);
  assert.deepEqual(sheet(['tengo la gripe'], 'tengo una gripe'), ['tengo la gripe'], 'a changed fix keeps the ones still listed');
  assert.equal(sheet(['']), null, 'emptied: an explicit null for sync');
  assert.equal('alts' in applyMistakeEdit(null, { id: 'n', lang: 'es', wrong: 'a', right: 'b', alts: [] }, 5), false);
});
