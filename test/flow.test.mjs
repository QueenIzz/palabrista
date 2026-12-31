// The main path end to end on the memory store: a word tapped in a transcript becomes a capture,
// a word and cards; reviews move it up the stages; captures from the extension and the phone get filed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/data/store.js';
import * as q from '../src/data/queries.js';
import { captureFromSegment } from '../src/model/capture.js';
import { parseTranscript } from '../src/model/transcript.js';
import { parseMediaUrl, sourceIdForUrl } from '../src/model/media.js';
import { parseImport } from '../src/model/importer.js';
import { snapToWords } from '../src/model/arrival.js';
import { meaningsPrompt, parseMeanings, parsePlacement, placementPrompt } from '../src/model/claude.js';
import { skillLevels } from '../src/model/cefr.js';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 16, 15);

function setup() {
  let t = T0;
  const store = createStore({ deviceId: 'test', now: () => t++ });
  store.put('lang:es', { id: 'es', name: 'Español', code: 'es', createdAt: 1 });
  store.put('lang:asl', { id: 'asl', name: 'ASL', code: 'ase', signed: true, createdAt: 2 });
  return store;
}

test('tap → capture → word + cards; the fix to the lemma is remembered', () => {
  const store = setup();
  const segs = parseTranscript('18:26\nMis tíos llegan de madrugada.\n18:32\nSiempre aprovechamos para hacer una posada.').segments;
  const seg = segs[1].text;
  const at = seg.indexOf('aprovechamos');
  const cap = captureFromSegment({ id: 'c1', lang: 'es', sourceId: 's1', segments: segs, segIndex: 1, start: at, end: at + 12, lemma: 'aprovechar', meaning: 'to make the most of', now: T0 });
  const made = q.saveCapture(store, cap, ['cloze', 'listen', 'recognize'], { suggested: 'aprovechamos', now: T0 });
  assert.deepEqual(made.map((c) => c.kind), ['listen', 'recognize'], 'no Fill-in card any more');
  assert.equal(store.get('word:es:aprovechar').meaning, 'to make the most of');
  assert.equal(q.lemmatizer(store, 'es')('Aprovechamos'), 'aprovechar');
  assert.equal(store.get('lemmafix:es:aprovechamos').lemma, 'aprovechar');
  assert.equal(q.stageMap(store, 'es').get('aprovechar'), 1);
  assert.deepEqual(q.stageCounts(store, 'es'), [0, 1, 0, 0, 0, 0]);
});

test('review queue: due first, new cards capped per day; good reviews move the stage up', () => {
  const store = setup();
  store.put('settings', { newPerDay: 2 });
  for (const w of ['uno', 'dos', 'tres']) q.addWordCards(store, 'es', w, ['recognize'], T0);
  let queue = q.dueQueue(store, 'es', T0);
  assert.equal(queue.length, 2);
  q.recordReview(store, queue[0], 3, T0);
  queue = q.dueQueue(store, 'es', T0 + 1000);
  assert.equal(queue.length, 1, 'one new card left today');

  // later: keep getting "uno" right until it holds
  let card = store.list('card:').find((c) => c.fsrs.reps === 1);
  let now = T0;
  for (let i = 0; i < 2; i++) {
    now = card.fsrs.due + 1;
    q.recordReview(store, card, 3, now);
    card = store.get(`card:${card.id}`);
  }
  assert.ok(card.fsrs.stability >= 3);
  assert.equal(q.stageMap(store, 'es').get('uno'), 2);
});

test('diario use puts a word at Use; known is its own mark, old pins read as known', () => {
  const store = setup();
  q.ensureWord(store, 'es', 'madrugada');
  q.ensureWord(store, 'es', 'ponche');
  store.put('entry:e1', { id: 'e1', lang: 'es', text: 'Me levanté de madrugada.', createdAt: T0 });
  q.markKnown(store, 'es', 'ponche');
  const m = q.stageMap(store, 'es');
  assert.equal(m.get('madrugada'), 4);
  assert.equal(m.get('ponche'), 5, 'known, not Use');
  store.put('word:es:pan', { lang: 'es', lemma: 'pan', stageOverride: 4, knownAt: T0, createdAt: T0 });
  assert.equal(q.stageMap(store, 'es').get('pan'), 5, 'an older "I know it" pin reads as known');
  store.put('entry:e2', { id: 'e2', lang: 'es', text: 'Compré ponche.', createdAt: T0 });
  assert.equal(q.stageMap(store, 'es').get('ponche'), 4, 'writing a known word in the diario makes it Use');
});

test('arrivals from the extension and the phone get filed under a Library item for their link', () => {
  const store = setup();
  store.put('capture:x1', { id: 'x1', arrived: true, lang: 'es', kind: 'text', text: 'El ponche lleva guayaba y canela. Se sirve caliente.', selStart: 16, selEnd: 23, url: 'https://example.org/receta?utm_source=x', title: 'Ponche navideño', createdAt: T0 });
  store.put('capture:x2', { id: 'x2', arrived: true, lang: 'zz', heard: 'llegué de madrugada', word: 'madrugada', url: 'https://youtu.be/abc123XYZ?t=90', createdAt: T0 });
  assert.equal(q.fileArrivals(store, T0), 2);
  const a = store.get('capture:x1');
  assert.equal(a.text, 'guayaba');
  assert.equal(a.sentence, 'El ponche lleva guayaba y canela.');
  assert.equal(a.inbox, true);
  assert.equal(store.get(`source:${a.sourceId}`).url, 'https://example.org/receta');
  const b = store.get('capture:x2');
  assert.equal(b.lang, 'es', 'unknown language falls back to the first');
  assert.equal(b.t, 90);
  assert.equal(store.get(`source:${b.sourceId}`).youtubeId, 'abc123XYZ');
  assert.equal(b.sourceId, sourceIdForUrl(parseMediaUrl('https://www.youtube.com/watch?v=abc123XYZ')));
  assert.equal(q.inbox(store, 'es').length, 2);
  store.put('capture:x3', { id: 'x3', arrived: true, lang: 'es', heard: 'https://www.instagram.com/reel/Cx1_ab/', word: 'chido', url: 'https://www.instagram.com/reel/Cx1_ab/', createdAt: T0 });
  q.fileArrivals(store, T0);
  assert.equal(store.get('capture:x3').sentence, 'chido', 'a shared link is not the line heard');
  assert.equal(q.fileArrivals(store, T0), 0, 'filed once');
  assert.equal(q.inbox(store, 'es').length, 3);
});

test('a sloppy browser selection snaps to whole words', () => {
  const t = 'El ponche lleva tejocotes, guayaba y caña.';
  const at = t.indexOf('tejocotes');
  assert.equal(t.slice(...snapToWords(t, at + 1, at + 10)), 'tejocotes');
  assert.equal(t.slice(...snapToWords(t, at - 1, at + 11)), 'tejocotes');
  assert.equal(t.slice(...snapToWords(t, at, t.indexOf('guayaba') + 3)), 'tejocotes, guayaba');
});

test('new cards: one per word per day, recognition first; produce unlocks once recognize is settled', () => {
  const store = setup();
  q.addWordCards(store, 'es', 'lograr', ['produce', 'recognize'], T0);
  const queue = q.dueQueue(store, 'es', T0);
  assert.deepEqual(queue.map((c) => c.kind), ['recognize']);
  q.recordReview(store, queue[0], 3, T0);
  assert.equal(q.dueQueue(store, 'es', T0 + 1000).length, 0, 'the reverse card waits for another day');
  assert.equal(q.dueQueue(store, 'es', T0 + DAY).filter((c) => c.kind === 'produce').length, 0, 'Day-1 Good is not settled yet');
  // Pass recognize again when due (3+ days later) -> now settled -> produce unlocks the next day
  const rec = store.get(`card:${queue[0].id}`);
  const dueAt = rec.fsrs.due + 1000;
  q.recordReview(store, rec, 3, dueAt);
  assert.equal(q.dueQueue(store, 'es', dueAt + DAY).filter((c) => c.kind === 'produce').length, 1);
});

test('links', () => {
  assert.deepEqual(parseMediaUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s'), { kind: 'youtube', id: 'dQw4w9WgXcQ', t: 90, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  assert.equal(parseMediaUrl('https://youtube.com/shorts/abcdefgh').id, 'abcdefgh');
  assert.equal(parseMediaUrl('https://www.instagram.com/reel/Cx1_ab/?igsh=1').kind, 'instagram');
  assert.equal(parseMediaUrl('not a link'), null);
});

test('imports: tab, dash, csv with quotes, anki export, markdown table and list', () => {
  assert.deepEqual(parseImport('posada\tChristmas party\nponche\tpunch').rows.map((r) => r.back), ['Christmas party', 'punch']);
  assert.deepEqual(parseImport('la madrugada - the small hours\naprovechar - to make the most of').rows[0], { front: 'la madrugada', back: 'the small hours', extra: '' });
  const csv = parseImport('word,meaning,example\n"ojalá","hopefully, I hope","Ojalá que llueva."');
  assert.equal(csv.format, 'csv');
  assert.deepEqual(csv.rows, [{ front: 'ojalá', back: 'hopefully, I hope', extra: 'Ojalá que llueva.' }]);
  const anki = parseImport('#separator:tab\n#html:true\n<b>guayaba</b>\tguava<br>fruit');
  assert.equal(anki.format, 'anki');
  assert.deepEqual(anki.rows[0], { front: 'guayaba', back: 'guava / fruit', extra: '' });
  const md = parseImport('| Palabra | Meaning |\n|---|---|\n| **canela** | cinnamon |');
  assert.deepEqual(md.rows, [{ front: 'canela', back: 'cinnamon', extra: '' }]);
  const list = parseImport('- ojalá\n- sin embargo: however');
  assert.deepEqual(list.rows.map((r) => [r.front, r.back]), [['ojalá', ''], ['sin embargo', 'however']]);
  assert.equal(list.skipped, 1);
});

test('Claude round trip: prompt carries the sentences, replies parse in JSON or loose lines', () => {
  const caps = [{ text: 'aprovechamos', lemma: 'aprovechamos', sentence: 'Siempre aprovechamos.' }, { text: 'posada', lemma: 'posada', sentence: '' }];
  const p = meaningsPrompt(caps, 'Spanish');
  assert.match(p, /Siempre aprovechamos/);
  const reply = 'Here you go:\n```json\n[{"n":1,"meaning":"we make the most of","lemma":"aprovechar","pos":"verb"},{"n":2,"meaning":"Christmas party"}]\n```';
  const m = parseMeanings(reply, 2);
  assert.equal(m[0].lemma, 'aprovechar');
  assert.equal(m[1].meaning, 'Christmas party');
  assert.deepEqual(parseMeanings('1. aprovechamos — we take advantage\n2. posada: inn; Christmas party', 2).map((x) => x.meaning), ['we take advantage', 'inn; Christmas party']);
  assert.match(placementPrompt('Spanish', false), /known_words/);
  const pl = parsePlacement('```json\n{"level":"A2","can_do":["I can order food"],"known_words":["casa","comer"],"learning_words":[{"word":"lograr","meaning":"to achieve"}]}\n```');
  assert.equal(pl.level, 'A2');
  assert.deepEqual(pl.levels, { listening: 'A2', reading: 'A2', speaking: 'A2', writing: 'A2' }, 'an older one-level reply fills every skill');
  assert.deepEqual(pl.known, ['casa', 'comer']);
  assert.equal(pl.learning[0].meaning, 'to achieve');
});

test('placement: a level per skill, the overall one the lowest, odd spellings forgiven', () => {
  assert.match(placementPrompt('Spanish', false), /"listening"/);
  const pl = parsePlacement('Done!\n```json\n{"levels":{"listening":"B1+","reading":"b2","speaking":"A2 (elementary)","writing":"Z9"},"summary":"Good ear.","next":["Speak more"]}\n```');
  assert.deepEqual(pl.levels, { listening: 'B1', reading: 'B2', speaking: 'A2' });
  assert.equal(pl.level, 'A2');
  assert.deepEqual(pl.next, ['Speak more']);
  assert.equal(parsePlacement('no json here'), null);
  assert.deepEqual(skillLevels({ level: 'B1' }), { listening: 'B1', reading: 'B1', speaking: 'B1', writing: 'B1' });
  assert.deepEqual(skillLevels({ level: 'B1', levels: { reading: 'C1' } }), { reading: 'C1' });
  assert.deepEqual(skillLevels({}), {});
});

test("the extension's copy of the sync config matches the app's", async () => {
  const { readFile } = await import('node:fs/promises');
  const app = await readFile(new URL('../src/sync/config.js', import.meta.url), 'utf8');
  const ext = await readFile(new URL('../extension/config.js', import.meta.url), 'utf8');
  assert.equal(ext, app, 'copy src/sync/config.js to extension/config.js');
  const manifest = JSON.parse(await readFile(new URL('../extension/manifest.json', import.meta.url), 'utf8'));
  const url = app.match(/SUPABASE_URL = '([^']+)'/)[1];
  assert.ok(manifest.host_permissions.includes(`${url}/*`));
});

test('the bundled lists: Spanish forms find base words, the word map has a list for each language', async () => {
  const { readFile } = await import('node:fs/promises');
  const { setLists, folderFor } = await import('../src/data/wordlists.js');
  const es = JSON.parse(await readFile(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
  const forms = JSON.parse(await readFile(new URL('../data/es/forms.json', import.meta.url), 'utf8'));
  const asl = JSON.parse(await readFile(new URL('../data/asl/frequency.json', import.meta.url), 'utf8'));
  assert.ok(es.words.length >= 9000 && es.words.slice(0, 20).includes('ser'));
  assert.ok(asl.words.length > 2000 && asl.words.slice(0, 10).includes('water'));
  assert.match(es.credit, /CC BY-SA/);
  assert.match(asl.credit, /CC BY 4\.0/);
  setLists('es', { frequency: es, forms });
  setLists('asl', { frequency: asl, forms: null });

  const store = setup();
  assert.equal(folderFor(store.get('lang:asl')), 'asl');
  const lem = q.lemmatizer(store, 'es');
  assert.equal(lem('Aproveché'), 'aprovechar');
  assert.equal(lem('tuvimos'), 'tener');
  assert.equal(lem('madrugadas'), 'madrugada');
  assert.equal(q.frequencyList(store, 'es').words[0], 'de');
  store.put('freq:es', { words: ['hola', 'adiós'] });
  assert.equal(q.frequencyList(store, 'es').name, 'Your list', 'her own import wins');
  assert.equal(q.frequencyList(store, 'asl').words[0], 'water');
});

test('review status: done once the day\'s cards are reviewed, and a card coming back keeps it done', () => {
  const store = setup();
  q.addWordCards(store, 'es', 'gato', ['recognize'], T0);
  let rs = q.reviewStatus(store, 'es', T0);
  assert.equal(rs.fresh.length, 1);
  assert.equal(rs.done, false);
  const card = rs.due[0];
  q.recordReview(store, card, 1, T0); // Again: back in a minute or so
  rs = q.reviewStatus(store, 'es', T0 + 10 * 60_000);
  assert.equal(rs.done, true, 'reviewed today, nothing fresh left');
  assert.equal(rs.again, 1, 'the card came back');
  assert.equal(rs.fresh.length, 0);
  rs = q.reviewStatus(store, 'es', T0 + 1000);
  assert.equal(rs.done, true);
  assert.ok(rs.next > T0, 'when nothing is due, says when the next card comes');
});

test('whenText says when in plain words', () => {
  const now = new Date(2026, 11, 16, 9).getTime();
  assert.equal(q.whenText(now + 12 * 60_000, now), 'in 12 min');
  assert.equal(q.whenText(now + 3 * 3_600_000, now), 'in 3 h');
  assert.equal(q.whenText(now + DAY, now), 'tomorrow');
});

test('cards of a word marked known leave the review queue', () => {
  const store = setup();
  q.addWordCards(store, 'es', 'casa', ['recognize'], T0);
  assert.equal(q.dueQueue(store, 'es', T0).length, 1);
  q.markKnown(store, 'es', 'casa', T0);
  assert.equal(q.dueQueue(store, 'es', T0).length, 0);
});

test('practice picks cards by source and never by known words; the week recap counts reviews', () => {
  const store = setup();
  store.put('capture:a', { id: 'a', lang: 'es', lemma: 'casa', text: 'casa', sourceId: 's1', createdAt: T0 });
  q.addWordCards(store, 'es', 'casa', ['recognize'], T0);
  q.addWordCards(store, 'es', 'perro', ['recognize'], T0);
  assert.equal(q.practiceCards(store, 'es', {}, T0).length, 2);
  assert.equal(q.practiceCards(store, 'es', { src: 's1' }, T0).length, 1);
  q.markKnown(store, 'es', 'perro', T0);
  assert.equal(q.practiceCards(store, 'es', {}, T0).length, 1);
  const card = q.cards(store, 'es').find((c) => c.wordKey.endsWith(':casa'));
  q.recordReview(store, card, 3, T0);
  const r = q.weekRecap(store, 'es', T0 + 1000);
  assert.equal(r.reviews, 1);
  assert.equal(r.remembered, 1);
  assert.equal(r.days, 1);
});

test('measured time adds up per day and activity, and skips a few seconds', () => {
  const store = setup();
  assert.equal(q.logAutoTime(store, 'es', 'Review', 20, { now: T0 }), 0);
  q.logAutoTime(store, 'es', 'Review', 300, { now: T0 });
  q.logAutoTime(store, 'es', 'Review', 120, { now: T0 + 60_000 });
  q.logAutoTime(store, 'es', 'Watching', 600, { sourceId: 's1', now: T0 });
  const logs = store.list('time:');
  assert.equal(logs.length, 2);
  assert.equal(logs.find((t) => t.activity === 'Review').minutes, 7);
  assert.equal(q.minutesSince(store, 'es', T0 - 1), 17);
});

test('pacing: new cards wait behind the ones already queued, one slot per word a day', () => {
  const store = setup();
  store.put('settings', { newPerDay: 5 });
  assert.deepEqual(q.newCardsStart(store, 'es', T0), { waiting: 0, offset: 0, paused: false, catchingUp: false });
  for (let i = 0; i < 12; i++) q.addWordCards(store, 'es', `palabra${i}`, ['recognize', 'produce'], T0);
  // 12 words waiting, 5 a day: today takes 5, tomorrow 5, the day after 2, so new ones start in 2 days.
  assert.deepEqual(q.newCardsStart(store, 'es', T0), { waiting: 12, offset: 2, paused: false, catchingUp: false });
  assert.equal(q.dayText(0, T0), 'today');
  assert.equal(q.dayText(1, T0), 'tomorrow');
  const week = q.dueByDay(store, 'es', T0);
  assert.equal(week.length, 7);
  assert.equal(week[0].n, 5);
});

test('practice filters take several values at once', () => {
  const store = setup();
  q.addWordCards(store, 'es', 'tener', ['recognize', 'produce'], T0);
  q.addWordCards(store, 'es', 'saber', ['recognize'], T0);
  assert.equal(q.practiceCards(store, 'es', { kind: 'recognize,produce', limit: 99 }, T0).length, 3);
  assert.equal(q.practiceCards(store, 'es', { kind: 'produce', limit: 99 }, T0).length, 1);
  assert.equal(q.practiceCards(store, 'es', { word: 'saber', limit: 99 }, T0).length, 1);
});

test('a new word takes the bundled list meaning, and hers always wins', async () => {
  const { setLists } = await import('../src/data/wordlists.js');
  setLists('es', { frequency: { words: ['casa', 'perro'], meanings: { casa: 'house, home', perro: 'dog' } }, forms: { forms: {} } });
  const store = createStore({ deviceId: 'test' });
  store.put('lang:es', { id: 'es', code: 'es', name: 'Español' });
  q.ensureWord(store, 'es', 'casa');
  assert.equal(store.get('word:es:casa').meaning, 'house, home');
  assert.equal(store.get('word:es:casa').meaningFrom, 'list');
  q.ensureWord(store, 'es', 'perro', { meaning: 'doggo' });
  assert.equal(store.get('word:es:perro').meaning, 'doggo');
  assert.equal(store.get('word:es:perro').meaningFrom, undefined);
  setLists('es', undefined);
});

test('priority: First jumps the new-card line, Later waits two months and then goes last', () => {
  const store = setup();
  const now = T0 + 1000;
  for (const w of ['uno', 'dos', 'tres']) { q.ensureWord(store, 'es', w, { meaning: w }); q.addWordCards(store, 'es', w, ['recognize'], now); }
  q.setPriority(store, 'es', 'tres', 'first', now);
  q.setPriority(store, 'es', 'uno', 'later', now);
  const lemmas = (t) => q.dueQueue(store, 'es', t).map((c) => c.wordKey.split(':').pop());
  assert.deepEqual(lemmas(now), ['tres', 'dos']);
  assert.deepEqual(lemmas(now + 61 * 864e5), ['tres', 'dos', 'uno']);
  q.setPriority(store, 'es', 'uno', 'normal', now);
  assert.equal(store.get('word:es:uno').priority, null);
});

test('ticking off every can-do of a level moves that skill up', async () => {
  const { skillProgress, CAN_DO } = await import('../src/model/cefr.js');
  const a1 = new Set(CAN_DO.A1.speaking.map((_, i) => `A1.speaking.${i}`));
  const p = skillProgress('speaking', null, (k) => a1.has(k));
  assert.equal(p.level, 'A1');
  assert.equal(p.next, 'A2');
  assert.equal(skillProgress('speaking', 'B1', () => false).next, 'B2');
});

test('a stage she sorts a word into is a floor: cards can only take it higher', async () => {
  const { stageOf } = await import('../src/model/stages.js');
  assert.equal(stageOf({ lemma: 'x', stageFloor: 3 }, []), 3);
  assert.equal(stageOf({ lemma: 'x', stageFloor: 2 }, [], true), 4);
  assert.equal(stageOf({ lemma: 'x', stageFloor: 4, knownAt: 1 }, []), 5);
});

test('review tags a new card of a "Later" word as low priority, from the card itself', () => {
  const store = setup();
  q.addWordCards(store, 'es', 'luego', ['recognize'], T0);
  q.addWordCards(store, 'es', 'ahora', ['recognize'], T0);
  q.setPriority(store, 'es', 'luego', 'later', T0);
  const [later] = store.list('card:').filter((c) => c.wordKey === 'word:es:luego');
  const [normal] = store.list('card:').filter((c) => c.wordKey === 'word:es:ahora');
  assert.equal(q.isLowPriority(store, later), true);
  assert.equal(q.isLowPriority(store, normal), false);
  q.recordReview(store, later, 3, T0);
  assert.equal(q.isLowPriority(store, store.get(`card:${later.id}`)), false, 'once started it is just a card');
});

test('undo: deleting, starting over and marking known all put the store back exactly', () => {
  const store = setup();
  q.addWordCards(store, 'es', 'casa', ['recognize', 'cloze'], T0);
  const cards = store.list('card:');
  q.recordReview(store, cards[0], 3, T0);
  const snap = () => JSON.stringify(store.keys('').sort().map((k) => [k, store.get(k)]));
  const before = snap();

  // delete a word with its cards
  let undo = q.withUndo(store, () => { store.list('card:').forEach((c) => store.remove(`card:${c.id}`)); store.remove('word:es:casa'); });
  assert.equal(store.list('card:').length, 0);
  undo();
  assert.equal(snap(), before);

  // start over
  undo = q.withUndo(store, () => q.resetCards(store, store.list('card:')));
  assert.ok(store.list('card:').every((c) => c.fsrs.state === 'new'));
  undo();
  assert.equal(snap(), before);

  // mark known (it makes a word that didn't exist: undo removes it again)
  undo = q.withUndo(store, () => q.markKnown(store, 'es', 'perro', T0));
  assert.ok(store.get('word:es:perro'));
  undo();
  assert.equal(store.get('word:es:perro'), undefined);
  assert.equal(snap(), before);

  // a goal and a time log
  store.put('goal:g1', { id: 'g1', lang: 'es', text: 'Order at a café' });
  const withGoal = snap();
  undo = q.withUndo(store, () => store.remove('goal:g1'));
  undo();
  assert.equal(snap(), withGoal);
});

test('Start today: comes up today even past the daily limit; This week goes first; undo clears both', () => {
  const store = setup();
  store.put('settings', { newPerDay: 2 });
  for (const [i, w] of ['uno', 'dos', 'tres', 'cuatro', 'cinco'].entries()) q.addWordCards(store, 'es', w, ['recognize'], T0 + i);
  // use up today's limit
  for (const c of q.dueQueue(store, 'es', T0 + 10)) q.recordReview(store, c, 3, T0 + 10);
  assert.equal(q.dueQueue(store, 'es', T0 + 20).filter((c) => c.fsrs.state === 'new').length, 0);
  const st = q.wordStart(store, 'es', 'cinco', T0 + 20);
  assert.equal(st.ahead, 2, 'tres and cuatro are ahead');
  assert.equal(st.offset, 2);

  q.startSooner(store, 'es', 'cinco', 'today', T0 + 20);
  const queue = q.dueQueue(store, 'es', T0 + 30);
  assert.deepEqual(queue.filter((c) => c.fsrs.state === 'new').map((c) => c.wordKey), ['word:es:cinco']);
  assert.equal(q.wordStart(store, 'es', 'cinco', T0 + 30).today, true);

  q.startSooner(store, 'es', 'cinco', null, T0 + 30);
  assert.equal(q.dueQueue(store, 'es', T0 + 40).filter((c) => c.fsrs.state === 'new').length, 0, 'undo: back behind the limit');
  assert.equal(store.get('word:es:cinco').priority, null);

  q.startSooner(store, 'es', 'cinco', 'week', T0 + 40);
  assert.equal(q.wordStart(store, 'es', 'cinco', T0 + 40).ahead, 0, 'This week: first in line');
  assert.equal(q.dueQueue(store, 'es', T0 + DAY)[0].wordKey, 'word:es:cinco');

  // once a card starts, the box goes and startOn clears
  q.startSooner(store, 'es', 'cinco', 'today', T0 + DAY);
  const [c5] = store.list('card:').filter((c) => c.wordKey === 'word:es:cinco');
  q.recordReview(store, c5, 3, T0 + DAY + 5);
  assert.equal(q.wordStart(store, 'es', 'cinco', T0 + DAY + 6), null);
  assert.equal(store.get('word:es:cinco').startOn, null);
});

test('practiceCards supports custom card-ID groups (mix/ids) and excluding patterns', () => {
  const store = setup();
  const [c1] = q.addWordCards(store, 'es', 'uno', ['recognize'], T0);
  const [c2] = q.addWordCards(store, 'es', 'dos', ['recognize'], T0 + 1);
  const [c3] = q.addWordCards(store, 'es', 'tres', ['recognize'], T0 + 2);
  q.addPattern(store, 'es', { name: 'acabar de + infinitive', meaning: 'to have just', examples: [{ text: 'Acabo de llegar.', en: 'I just arrived.' }] }, T0 + 3);

  store.put('mix:m1', { id: 'm1', lang: 'es', name: 'Hand-picked', cardIds: [c1.id, c3.id], createdAt: T0 + 4 });
  const picked = q.practiceCards(store, 'es', { mix: 'm1' }, T0 + 10);
  assert.deepEqual(picked.map((c) => c.id).sort(), [c1.id, c3.id].sort());

  // paused card leaves the custom group gracefully
  q.patchCards(store, [c3], () => ({ suspended: true }));
  assert.deepEqual(q.practiceCards(store, 'es', { mix: 'm1' }, T0 + 11).map((c) => c.id), [c1.id]);

  // patterns: '0' excludes pattern cards when kind isn't explicitly set
  const withPats = q.practiceCards(store, 'es', { limit: 99 }, T0 + 12);
  const withoutPats = q.practiceCards(store, 'es', { patterns: '0', limit: 99 }, T0 + 12);
  assert.ok(withPats.some((c) => c.patternKey));
  assert.ok(withoutPats.every((c) => !c.patternKey));
  assert.equal(withPats.length - withoutPats.length, 2);

  // patterns: '1' with kind filter includes patterns alongside selected word kinds, but src filter skips patterns
  const withKindAndPats = q.practiceCards(store, 'es', { kind: 'recognize', patterns: '1', limit: 99 }, T0 + 13);
  assert.ok(withKindAndPats.some((c) => c.kind === 'recognize'));
  assert.ok(withKindAndPats.some((c) => c.patternKey));
  store.put('capture:s1c', { id: 's1c', lang: 'es', lemma: 'uno', text: 'uno', sourceId: 's1', createdAt: T0 });
  const withSrcAndPats = q.practiceCards(store, 'es', { src: 's1', patterns: '1', limit: 99 }, T0 + 14);
  assert.ok(withSrcAndPats.every((c) => !c.patternKey));
});

test('extractJson handles object with nested array, C2 is reachable, Later wordStart reports rest days, and stageOverride 5 is known', async () => {
  const pl = parsePlacement('Here is your result: {"levels":{"reading":"B2"},"next":["Read novels"]} Hope that helps!');
  assert.equal(pl.levels.reading, 'B2');
  assert.deepEqual(pl.next, ['Read novels']);

  const { skillProgress, CAN_DO } = await import('../src/model/cefr.js');
  const allC2 = new Set(CAN_DO.C2.reading.map((_, i) => `C2.reading.${i}`));
  assert.equal(skillProgress('reading', 'C1', (k) => allC2.has(k)).level, 'C2');

  const store = setup();
  q.addWordCards(store, 'es', 'despues', ['recognize'], T0);
  q.setPriority(store, 'es', 'despues', 'later', T0);
  const ws = q.wordStart(store, 'es', 'despues', T0 + 1000);
  assert.equal(ws.later, true);
  assert.ok(ws.offset >= 59, `expected ~60 days offset, got ${ws.offset}`);

  q.addWordCards(store, 'es', 'sabido', ['recognize'], T0);
  store.update('word:es:sabido', (w) => ({ ...w, stageOverride: 5 }));
  assert.equal(q.dueQueue(store, 'es', T0 + 1000).some((c) => c.wordKey === 'word:es:sabido'), false);
  assert.equal(q.dueByDay(store, 'es', T0 + 1000)[0].n, 0);
});
