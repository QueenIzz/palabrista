import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captureFromSegment, captureFromText, quickCapture, captureFromClip, clozeParts, cardsFromCapture, exampleFor, defaultPracticeKinds, practicePrefs } from '../src/model/capture.js';
import { parseTranscript } from '../src/model/transcript.js';
import { stageOf, lemmasIn, usedInEntry, HOLD } from '../src/model/stages.js';
import { makeLemmatizer } from '../src/model/lemma.js';

const NOW = Date.UTC(2026, 11, 16);
let n = 0;
const newId = () => `id${++n}`;

const yt = parseTranscript('18:26\nMis tíos llegan de madrugada desde Puebla.\n18:32\nSiempre aprovechamos para hacer una posada.\n18:38\nHay piñata y mucho ponche.').segments;

test('tapping a transcript word keeps its sentence, the lines around it and the second', () => {
  const seg = yt[1].text;
  const start = seg.indexOf('posada');
  const c = captureFromSegment({ id: 'c1', lang: 'es', sourceId: 's1', segments: yt, segIndex: 1, start, end: start + 6, lemma: 'posada', now: NOW });
  assert.equal(c.text, 'posada');
  assert.equal(c.sentence, 'Siempre aprovechamos para hacer una posada.');
  assert.equal(c.before, 'Mis tíos llegan de madrugada desde Puebla.');
  assert.equal(c.after, 'Hay piñata y mucho ponche.');
  assert.equal(c.t, 18 * 60 + 32);
  assert.deepEqual(clozeParts(c), { before: 'Siempre aprovechamos para hacer una ', answer: 'posada', after: '.' });
});

test('a word inside a long paragraph gets its own sentence and its neighbors', () => {
  const page = parseTranscript('Tita lloraba. Se levantó de madrugada para cocinar. Nadie lo supo.', 'srt').segments; // not srt: no cues
  assert.equal(page.length, 0);
  const segs = [{ t: null, end: null, text: 'Tita lloraba. Se levantó de madrugada para cocinar. Nadie lo supo.' }];
  const at = segs[0].text.indexOf('madrugada');
  const c = captureFromSegment({ id: 'c2', lang: 'es', sourceId: 'b', segments: segs, segIndex: 0, start: at, end: at + 9, lemma: 'madrugada', now: NOW });
  assert.equal(c.sentence, 'Se levantó de madrugada para cocinar.');
  assert.equal(c.before, 'Tita lloraba.');
  assert.equal(c.after, 'Nadie lo supo.');
  assert.equal(c.t, null);
});

test('highlight on a web page', () => {
  const text = 'El ponche lleva guayaba y canela. Se sirve caliente.';
  const s = text.indexOf('guayaba');
  const c = captureFromText({ id: 'c3', lang: 'es', text, selStart: s, selEnd: s + 7, lemma: 'guayaba', url: 'https://example.org', now: NOW });
  assert.equal(c.sentence, 'El ponche lleva guayaba y canela.');
  assert.equal(c.after, 'Se sirve caliente.');
  assert.deepEqual(clozeParts(c).answer, 'guayaba');
});

test('quick capture lands in the inbox; a word not found in the line still saves', () => {
  const a = quickCapture({ id: 'q1', lang: 'es', sourceId: 'tv', heard: 'llegué de Madrugada, como siempre', word: 'madrugada', t: 862, unsure: true, now: NOW });
  assert.equal(a.inbox, true);
  assert.equal(a.text, 'Madrugada');
  assert.deepEqual(a.span, [10, 19]);
  const b = quickCapture({ id: 'q2', lang: 'es', heard: 'algo rápido', word: 'despacio', now: NOW });
  assert.equal(b.span, null);
  assert.equal(clozeParts(b), null);
  const c = quickCapture({ id: 'q3', lang: 'es', heard: '   de repente llovió', word: 'repente', url: 'https://example.org/a', now: NOW });
  assert.equal(c.url, 'https://example.org/a');
  assert.equal(c.sentence.slice(...c.span), 'repente');
});

test('cards: no duplicate word cards, never a retired Fill-in, no listening without a time', () => {
  const seg = yt[1].text;
  const start = seg.indexOf('posada');
  const c = captureFromSegment({ id: 'c1', lang: 'es', sourceId: 's1', segments: yt, segIndex: 1, start, end: start + 6, lemma: 'posada', now: NOW });
  const cards = cardsFromCapture(c, ['cloze', 'listen', 'recognize', 'produce'], { now: NOW, newId, existing: new Set(['word:es:posada|recognize']) });
  assert.deepEqual(cards.map((x) => x.kind), ['listen', 'produce']);
  assert.equal(cards[0].captureId, 'c1');
  assert.equal(cards[1].captureId, null);
  assert.equal(cards[1].wordKey, 'word:es:posada');
  assert.equal(cards[0].fsrs.state, 'new');

  const clip = captureFromClip({ id: 'k1', lang: 'asl', start: 134, end: 137.1, gloss: 'christmas', meaning: 'Christmas', now: NOW });
  assert.equal(clip.text, 'CHRISTMAS');
  assert.deepEqual(cardsFromCapture(clip, ['cloze', 'sign-recognize', 'sign-produce'], { now: NOW, newId }).map((x) => x.kind), ['sign-recognize', 'sign-produce']);
});

test('word cards rotate through the sentences the word was met in', () => {
  const caps = [
    { id: 'b', sentence: 'Dos.', createdAt: 2 },
    { id: 'a', sentence: 'Uno.', createdAt: 1 },
    { id: 'x', sentence: '', createdAt: 3 },
  ];
  assert.equal(exampleFor({ fsrs: { reps: 0 } }, caps).id, 'a');
  assert.equal(exampleFor({ fsrs: { reps: 1 } }, caps).id, 'b');
  assert.equal(exampleFor({ fsrs: { reps: 2 } }, caps).id, 'a');
  assert.equal(exampleFor({ fsrs: { reps: 0 } }, []), null);
});

test('stages come from cards and the diario', () => {
  const word = { lemma: 'posada' };
  const holding = (kind) => ({ kind, fsrs: { state: 'review', stability: HOLD + 1 } });
  const shaky = (kind) => ({ kind, fsrs: { state: 'review', stability: 1 } });
  assert.equal(stageOf(null), 0);
  assert.equal(stageOf(word, []), 1);
  assert.equal(stageOf(word, [shaky('recognize')]), 1);
  assert.equal(stageOf(word, [holding('recognize')]), 2);
  assert.equal(stageOf(word, [holding('recognize'), holding('cloze')]), 3);
  assert.equal(stageOf(word, [{ ...holding('cloze'), suspended: true }]), 1);
  assert.equal(stageOf(word, [], true), 4);
  assert.equal(stageOf({ ...word, stageOverride: 2 }, [], true), 2);

  const lem = makeLemmatizer({ aproveché: 'aprovechar' });
  const used = lemmasIn('Ayer aproveché la madrugada.', lem);
  assert.ok(used.has('aprovechar') && used.has('madrugada'));
});

test('a word copied from the diario prompt is not counted as used', () => {
  const lem = (w) => w.toLowerCase();
  const used = usedInEntry({ prompt: 'Que aprovechaste hoy', text: 'Hoy aproveche el sol y fui a la playa' }, lem);
  assert.ok(!used.has('hoy'), 'hoy is in the prompt');
  assert.ok(used.has('playa'));
  assert.ok(usedInEntry({ text: 'hoy' }, lem).has('hoy'), 'no prompt: everything counts');
});

test('saved phrases count as used in the diario (including conjugated forms), unless copied from prompt', () => {
  const lem = (w) => ({ echo: 'echar', di: 'dar' }[w.toLowerCase()] || w.toLowerCase());
  const phrases = ['de repente', 'echar de menos', 'darse cuenta'];
  const used = usedInEntry({
    prompt: 'Cuenta algo que pasó de repente.',
    text: 'De repente me di cuenta de que echo de menos el mar.',
  }, lem, phrases);
  assert.ok(!used.has('de repente'), 'phrase in prompt is ignored');
  assert.ok(used.has('darse cuenta'), 'pronominal phrase counts');
  assert.ok(used.has('echar de menos'), 'conjugated phrase counts');
});

test('the diario finds words and phrases typed without accents', () => {
  const lem = makeLemmatizer({ comí: 'comer', trabajó: 'trabajar', di: 'dar' }, {}, {
    known: new Set(['camión', 'sueño', 'comer', 'trabajar', 'si', 'quizá', 'a través de', 'darse cuenta']), lang: 'es', dict: new Set(['trabajo']),
  });
  const phrases = ['a través de', 'darse cuenta', 'echar raíces'];
  const used = usedInEntry({ text: 'Comi en el camion con sueno. Me di cuenta a traves de el. Echar raices.' }, lem, phrases);
  for (const w of ['camión', 'sueño', 'comer', ...phrases]) assert.ok(used.has(w), w);
  assert.ok(usedInEntry({ text: 'Comí en el camión' }, lem).has('camión'), 'accents still work');
  assert.ok(!usedInEntry({ text: 'el trabajo' }, lem).has('trabajar'), 'a real word is not a verb form missing its accent');
  assert.ok(!usedInEntry({ text: 'sí' }, lem).has('si'), 'an accent she typed counts');
  assert.ok(!usedInEntry({ prompt: 'Usa «camión».', text: 'camion' }, lem).has('camión'), 'copied from the prompt');
});

test('defaultPracticeKinds picks automatic practice modes from stage, context and Settings prefs', () => {
  assert.deepEqual(defaultPracticeKinds({ hasTime: false, stage: 0 }), ['recognize', 'produce']);
  // Already at Recognize (stage 2): skips word → meaning.
  assert.deepEqual(defaultPracticeKinds({ hasTime: false, stage: 2 }), ['produce']);
  // Respects Settings → Study toggles (e.g. listening on); an old Fill-in setting changes nothing.
  for (const cloze of [true, false]) assert.deepEqual(defaultPracticeKinds({ hasTime: true, stage: 0, prefs: { cloze, listen: true } }), ['recognize', 'produce', 'listen']);
  // Listening is skipped when there is no timed clip.
  assert.deepEqual(defaultPracticeKinds({ hasTime: false, stage: 0, prefs: { listen: true } }), ['recognize', 'produce']);
  // Only Fill-in was on: the word cards take its place, so a save never makes 0 cards.
  const onlyCloze = { cloze: true, recognize: false, produce: false, listen: false };
  assert.deepEqual(defaultPracticeKinds({ stage: 0, prefs: onlyCloze }), ['recognize', 'produce']);
  assert.deepEqual(defaultPracticeKinds({ stage: 2, prefs: onlyCloze }), ['produce']);
  assert.deepEqual(defaultPracticeKinds({ stage: 0, prefs: { ...onlyCloze, listen: true } }), ['recognize', 'produce'], 'Listening on, but no clip');
  assert.deepEqual(defaultPracticeKinds({ stage: 2, prefs: { ...onlyCloze, recognize: true } }), ['produce']);
  // Everything turned off on purpose stays off, and Settings shows what will really happen.
  assert.deepEqual(defaultPracticeKinds({ stage: 0, prefs: { ...onlyCloze, cloze: false } }), []);
  assert.deepEqual(practicePrefs(onlyCloze), { recognize: true, produce: true, listen: false });
});
