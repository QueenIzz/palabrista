import test from 'node:test';
import assert from 'node:assert/strict';
import { callTool, handleRpc } from '../src/connector/logic.js';

/** A fake palabrista_records table with the same conditional-write rule as index.ts. */
function fakeDb(seed) {
  const rows = new Map(Object.entries(seed).map(([key, value]) => [key, { key, value, deleted: false, mtime: '2026-01-01T00:00:00.000Z' }]));
  return {
    rows,
    list: async (prefix) => [...rows.values()].filter((r) => !r.deleted && r.key.startsWith(prefix)).map((r) => ({ ...r })),
    get: async (key) => (rows.has(key) ? { ...rows.get(key) } : null),
    put: async (key, value, expect, deleted, mtime) => {
      const cur = rows.get(key);
      if (expect === null ? cur : !cur || cur.mtime !== expect) return false;
      rows.set(key, { key, value, deleted, mtime });
      return true;
    },
  };
}

const seed = () => ({
  'lang:es': { id: 'es', name: 'Spanish', code: 'es' },
  'word:es:tienes': { lang: 'es', lemma: 'tienes', meaning: 'you have', notes: 'met in a song', createdAt: 1 },
  'word:es:tener': { lang: 'es', lemma: 'tener', meaning: '', createdAt: 5 },
  'word:es:perro': { lang: 'es', lemma: 'perro', meaning: 'dog', createdAt: 3 },
  'card:a': { id: 'a', lang: 'es', kind: 'recognize', wordKey: 'word:es:tienes', fsrs: { reps: 4, state: 'review' } },
  'card:b': { id: 'b', lang: 'es', kind: 'recognize', wordKey: 'word:es:tener', fsrs: { reps: 1, state: 'learning' } },
  'card:c': { id: 'c', lang: 'es', kind: 'produce', wordKey: 'word:es:tienes', fsrs: { reps: 0, state: 'new' } },
  'card:d': { id: 'd', lang: 'es', kind: 'recognize', wordKey: 'word:es:perro', fsrs: { reps: 0, state: 'new' } },
  'capture:x': { id: 'x', lang: 'es', lemma: 'tienes', text: 'tienes', sentence: '¿Tienes hambre?', createdAt: 2 },
});

test('list_words: needs_fill shows carded words without examples, with the forms she met', async () => {
  const db = fakeDb(seed());
  const out = await callTool(db, 'list_words', { lang: 'es' });
  assert.deepEqual(out.words.map((w) => w.lemma), ['tener', 'perro', 'tienes']);
  const t = out.words.find((w) => w.lemma === 'tienes');
  assert.deepEqual(t.met_as, [{ form: 'tienes', sentence: '¿Tienes hambre?' }]);
  assert.equal(t.cards.length, 2);
});

test('fill_words: adds examples, grammar, picture; never replaces her meaning', async () => {
  const db = fakeDb(seed());
  const out = await callTool(db, 'fill_words', {
    lang: 'es',
    words: [{
      lemma: 'perro', meaning: 'hound', grammar: 'el perro (m.)',
      examples: [{ text: 'Mi perro duerme mucho.', en: 'My dog sleeps a lot.', form: 'perro' }],
      image: { url: 'https://upload.wikimedia.org/dog.jpg', credit: 'Someone, CC BY 4.0' },
    }, { lemma: 'gato', grammar: 'x' }],
  });
  const w = db.rows.get('word:es:perro').value;
  assert.equal(w.meaning, 'dog');
  assert.equal(w.grammar, 'el perro (m.)');
  assert.equal(w.examples[0].form, 'perro');
  assert.equal(w.image.thumb, 'https://upload.wikimedia.org/dog.jpg');
  assert.deepEqual(out.not_found, ['gato']);
  const again = await callTool(db, 'list_words', { lang: 'es' });
  assert.ok(!again.words.some((x) => x.lemma === 'perro'));
});

test('fill_words: a form that is not in its sentence is refused before anything is written', async () => {
  const db = fakeDb(seed());
  await assert.rejects(callTool(db, 'fill_words', { lang: 'es', words: [{ lemma: 'perro', examples: [{ text: 'Los perros ladran.', en: 'Dogs bark.', form: 'perro ' }, { text: 'Hola.', en: 'Hi.', form: 'gato' }] }] }), /isn't in the sentence/);
  assert.equal(db.rows.get('word:es:perro').value.examples, undefined);
});

test('refile_word: moves cards and sentences, merges the duplicate card, remembers the form', async () => {
  const db = fakeDb(seed());
  const out = await callTool(db, 'refile_word', { lang: 'es', from: 'tienes', to: 'tener' });
  assert.equal(out.duplicate_cards_merged, 1);
  assert.ok(db.rows.get('word:es:tienes').deleted);
  const tener = db.rows.get('word:es:tener').value;
  assert.equal(tener.meaning, 'you have');
  assert.equal(tener.notes, 'met in a song');
  assert.equal(tener.createdAt, 1);
  // the recognize card with more reviews (a, 4) stays and moves; b (1) goes
  assert.equal(db.rows.get('card:a').value.wordKey, 'word:es:tener');
  assert.ok(db.rows.get('card:b').deleted);
  assert.equal(db.rows.get('card:c').value.wordKey, 'word:es:tener');
  assert.equal(db.rows.get('capture:x').value.lemma, 'tener');
  assert.deepEqual(db.rows.get('lemmafix:es:tienes').value, { lang: 'es', form: 'tienes', lemma: 'tener' });
});

test('handleRpc speaks MCP and turns tool errors into isError results', async () => {
  const db = fakeDb(seed());
  const call = (n, a) => callTool(db, n, a);
  const init = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, call);
  assert.equal(init.result.serverInfo.name, 'palabrista');
  const list = await handleRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, call);
  assert.ok(list.result.tools.some((t) => t.name === 'fill_words'));
  const bad = await handleRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_words', arguments: { lang: 'xx' } } }, call);
  assert.equal(bad.result.isError, true);
  assert.equal(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, call), null);
});

test('get_diario + save_corrections: mistakes land on their words with cards, once', async () => {
  const db = fakeDb({ ...seed(),
    'entry:e1': { id: 'e1', lang: 'es', prompt: 'Cuenta tu día', text: 'Hoy tienes un perro. Soy aburrida.', createdAt: Date.UTC(2026, 11, 17, 18) },
    'entry:e2': { id: 'e2', lang: 'es', text: 'Ayer fue bien.', createdAt: Date.UTC(2026, 11, 16, 18) } });
  const d = await callTool(db, 'get_diario', { lang: 'es' });
  assert.equal(d.entry_id, 'e1');
  assert.deepEqual(d.learning_words_used.sort(), ['perro', 'tienes']);
  assert.equal(d.recent.length, 2);
  assert.equal((await callTool(db, 'get_diario', { lang: 'es', date: '2026-12-16' })).entry_id, 'e2');

  const fix = { wrong: 'Soy aburrida', right: 'Estoy aburrida', why: 'estar for how you feel now', word: 'Estar' };
  const r = await callTool(db, 'save_corrections', { lang: 'es', entry_id: 'e1', mistakes: [fix, { wrong: '', right: 'x' }] });
  assert.deepEqual([r.saved, r.skipped], [1, 1]);
  const m = [...db.rows.values()].find((x) => x.key.startsWith('mistake:')).value;
  assert.equal(m.lemma, 'estar');
  assert.equal(m.entryId, 'e1');
  const card = db.rows.get(`card:fix-${m.id}`).value;
  assert.equal(card.kind, 'fix');
  assert.equal(card.wordKey, 'word:es:estar');
  assert.equal(card.fsrs.state, 'new');
  assert.ok(db.rows.get('entry:e1').value.correctedAt);
  assert.equal((await callTool(db, 'save_corrections', { lang: 'es', entry_id: 'e1', mistakes: [fix] })).saved, 0, 'the same fix twice is skipped');
  assert.equal((await callTool(db, 'get_diario', { lang: 'es' })).corrections_saved.length, 1);
  await assert.rejects(callTool(db, 'save_corrections', { lang: 'es', entry_id: 'nope', mistakes: [fix] }), /get_diario/);
});

test('save_level: keeps skills left out, refuses a made-up level', async () => {
  const db = fakeDb({ ...seed(), 'lang:es': { id: 'es', name: 'Spanish', code: 'es', levels: { writing: 'B1' } } });
  const r = await callTool(db, 'save_level', { lang: 'es', levels: { listening: 'b2', speaking: 'B1' }, summary: 'Understands most TV.', next: 'Past tenses when speaking' });
  assert.deepEqual(r.levels, { writing: 'B1', listening: 'B2', speaking: 'B1' });
  assert.deepEqual(db.rows.get('lang:es').value.placement.next, ['Past tenses when speaking']);
  await assert.rejects(callTool(db, 'save_level', { lang: 'es', levels: { reading: 'B5' } }), /not a level/);
});

/* ── round 2: creating, status, mistakes from conversations, review data ─────────────────── */

const cardsOf = (db, key) => [...db.rows.values()].filter((r) => !r.deleted && r.key.startsWith('card:') && r.value.wordKey === key).map((r) => r.value);

test('list_words: lemmas and exact search find just that word; status filters', async () => {
  const db = fakeDb({ ...seed(), 'word:es:lo': { lang: 'es', lemma: 'lo', createdAt: 9 }, 'word:es:solo': { lang: 'es', lemma: 'solo', createdAt: 8 }, 'word:es:hermoso': { lang: 'es', lemma: 'hermoso', knownAt: 4, createdAt: 7 } });
  assert.deepEqual((await callTool(db, 'list_words', { lang: 'es', search: 'lo', exact: true })).words.map((w) => w.lemma), ['lo']);
  assert.deepEqual((await callTool(db, 'list_words', { lang: 'es', search: 'lo' })).words.map((w) => w.lemma), ['lo', 'solo'], 'exact match first, and search looks at every word');
  assert.deepEqual((await callTool(db, 'list_words', { lang: 'es', lemmas: ['Hermoso', 'perro'] })).words.map((w) => w.lemma).sort(), ['hermoso', 'perro']);
  assert.deepEqual((await callTool(db, 'list_words', { lang: 'es', status: 'no_cards' })).words.map((w) => w.lemma), ['lo', 'solo']);
  assert.deepEqual((await callTool(db, 'list_words', { lang: 'es', status: 'known' })).words.map((w) => w.lemma), ['hermoso']);
});

test('fill_words: clear empties only Claude\'s fields, returns a diff, dry_run saves nothing', async () => {
  const db = fakeDb({ ...seed(), 'word:es:hermoso': { lang: 'es', lemma: 'hermoso', meaning: 'beautiful', notes: 'mine', grammar: 'adj.', examples: [{ text: 'Qué día hermoso.', en: 'What a lovely day.', form: 'hermoso' }], createdAt: 1 } });
  const dry = await callTool(db, 'fill_words', { lang: 'es', dry_run: true, words: [{ lemma: 'hermoso', clear: ['examples', 'grammar'] }] });
  assert.equal(dry.dry_run, true);
  assert.deepEqual(dry.filled[0].changes.map((c) => c.field), ['grammar', 'examples']);
  assert.equal(db.rows.get('word:es:hermoso').value.grammar, 'adj.', 'dry run wrote nothing');
  await callTool(db, 'fill_words', { lang: 'es', words: [{ lemma: 'hermoso', clear: ['examples', 'grammar'], region: 'any' }] });
  const w = db.rows.get('word:es:hermoso').value;
  assert.deepEqual([w.examples, w.grammar, w.meaning, w.notes, w.region], [[], '', 'beautiful', 'mine', 'any']);
  await assert.rejects(callTool(db, 'fill_words', { lang: 'es', words: [{ lemma: 'hermoso', clear: ['notes'] }] }), /hers/);
});

test('add_words: new words with cards; existing ones skipped; her fixes followed', async () => {
  const db = fakeDb({ ...seed(), 'lemmafix:es:grifos': { lang: 'es', form: 'grifos', lemma: 'grifo' } });
  const out = await callTool(db, 'add_words', { lang: 'es', words: [
    { lemma: 'grifos', meaning: 'tap, faucet', pos: 'noun, m.', region: 'spain', grammar: 'el grifo; in Latin America la llave' },
    { lemma: 'perro', meaning: 'dog' },
    { lemma: 'aprovechar', meaning: 'to make the most of', pos: 'verb, -ar', cards: ['recognize', 'conj'], tenses: ['pres', 'pret'] },
  ] });
  assert.deepEqual(out.added.map((a) => a.lemma), ['grifo', 'aprovechar']);
  assert.equal(out.added[0].filed_from, 'grifos');
  assert.deepEqual(out.skipped.map((s) => s.lemma), ['perro']);
  const g = db.rows.get('word:es:grifo').value;
  assert.deepEqual([g.meaning, g.region, g.addedVia], ['tap, faucet', 'spain', 'connector']);
  assert.deepEqual(cardsOf(db, 'word:es:grifo').map((c) => c.kind).sort(), ['produce', 'recognize']);
  assert.deepEqual(cardsOf(db, 'word:es:aprovechar').map((c) => c.tense || c.kind).sort(), ['conj', 'recognize']);
  assert.equal(cardsOf(db, 'word:es:aprovechar')[0].fsrs.state, 'new');
  await assert.rejects(callTool(db, 'add_words', { lang: 'es', words: [{ lemma: 'mesa', meaning: 'table', pos: 'noun', cards: ['conj'] }] }), /verbs/);
  assert.equal(db.rows.get('word:es:mesa'), undefined, 'checked before writing');
});

test('add_cards: makes only the cards a word lacks; dry run makes none', async () => {
  const db = fakeDb({ ...seed(), 'word:es:tener': { lang: 'es', lemma: 'tener', pos: 'verb, -er', createdAt: 5 }, 'conjdrill:es': { lang: 'es', tenses: ['impf'] } });
  const dry = await callTool(db, 'add_cards', { lang: 'es', dry_run: true, words: [{ lemma: 'tener', kinds: ['recognize', 'produce', 'conj'] }] });
  assert.deepEqual(dry.words[0], { lemma: 'tener', made: ['produce', 'conj'], already_had: ['recognize'] });
  assert.equal(cardsOf(db, 'word:es:tener').length, 1);
  await callTool(db, 'add_cards', { lang: 'es', words: [{ lemma: 'tener', kinds: ['recognize', 'produce', 'conj'] }] });
  assert.equal(cardsOf(db, 'word:es:tener').length, 3);
  const again = await callTool(db, 'add_cards', { lang: 'es', words: [{ lemma: 'tener', kinds: ['produce'] }, { lemma: 'nada', kinds: ['produce'] }] });
  assert.deepEqual([again.words[0].made, again.not_found], [[], ['nada']]);

  // conj with no drilled tenses and conj-only verb both surface clear notes
  const db2 = fakeDb({ ...seed(), 'word:es:hablar': { lang: 'es', lemma: 'hablar', pos: 'verb, -ar', createdAt: 5 } });
  const conjRes = await callTool(db2, 'add_cards', { lang: 'es', words: [{ lemma: 'hablar', kinds: ['conj'] }] });
  assert.match(conjRes.note, /Conjugation tenses/);
  assert.match(conjRes.note, /recognize or produce/);
});

test('set_status: learning brings a known word back with cards; paused and known', async () => {
  const db = fakeDb({ ...seed(), 'word:es:hermoso': { lang: 'es', lemma: 'hermoso', knownAt: 4, stageOverride: 4, createdAt: 7 } });
  const dry = await callTool(db, 'set_status', { lang: 'es', status: 'learning', lemmas: ['hermoso'], dry_run: true });
  assert.deepEqual([dry.words[0].before, dry.words[0].after], ['known', 'learning']);
  assert.equal(db.rows.get('word:es:hermoso').value.knownAt, 4);
  const r = await callTool(db, 'set_status', { lang: 'es', status: 'learning', lemmas: ['hermoso', 'gato'] });
  assert.equal(r.words[0].after, 'learning');
  assert.deepEqual(r.not_found, ['gato']);
  const w = db.rows.get('word:es:hermoso').value;
  assert.deepEqual([w.knownAt, w.stageOverride], [null, null]);
  assert.equal(cardsOf(db, 'word:es:hermoso').length, 2);
  const p = await callTool(db, 'set_status', { lang: 'es', status: 'paused', lemmas: ['tienes'] });
  assert.equal(p.words[0].after, 'paused');
  assert.ok(cardsOf(db, 'word:es:tienes').every((c) => c.suspended));
  await callTool(db, 'set_status', { lang: 'es', status: 'known', lemmas: ['perro'] });
  assert.ok(db.rows.get('word:es:perro').value.knownAt);
});

test('save_corrections from a voice session: no entry, categories, a repeat is counted not duplicated', async () => {
  const db = fakeDb(seed());
  const fix = { wrong: 'la problema', right: 'el problema', why: 'problema is masculine', word: 'problema', category: 'Gender' };
  await assert.rejects(callTool(db, 'save_corrections', { lang: 'es', mistakes: [fix] }), /source/);
  await assert.rejects(callTool(db, 'save_corrections', { lang: 'es', source: 'voice', mistakes: [{ ...fix, category: 'vibes' }] }), /isn't one of/);
  const r = await callTool(db, 'save_corrections', { lang: 'es', source: 'voice', mistakes: [fix, { wrong: 'pienso en ir', right: 'pienso ir', category: 'preposition' }] });
  assert.equal(r.saved, 2);
  const m = [...db.rows.values()].map((x) => x.value).find((v) => v?.wrong === 'la problema');
  assert.deepEqual([m.category, m.source, m.where, m.entryId], ['gender', 'voice', 'Voice chat', undefined]);
  const again = await callTool(db, 'save_corrections', { lang: 'es', source: 'chat', mistakes: [fix] });
  assert.deepEqual([again.saved, again.repeats[0].times], [0, 2]);
  assert.equal([...db.rows.keys()].filter((k) => k.startsWith('card:fix-')).length, 2, 'no second card for a repeat');

  const g = await callTool(db, 'get_mistakes', { lang: 'es' });
  assert.deepEqual(g.categories.map((c) => [c.category, c.times]), [['gender', 2], ['preposition', 1]]);
  assert.deepEqual(g.categories[0].sources, { voice: 2 });
  assert.deepEqual([g.categories[0].active, g.categories[0].resolved, g.categories[0].practice], [1, 0, undefined]);

  const u = await callTool(db, 'update_mistake_categories', { lang: 'es', statuses: [{ category: 'gender', status: 'Me cuesta', note: 'la/el with -ma words' }] });
  assert.deepEqual(u.statuses[0], { category: 'gender', before: null, after: 'struggling', label: 'Me cuesta' });
  const g2 = await callTool(db, 'get_mistakes', { lang: 'es', category: 'gender' });
  assert.deepEqual([g2.categories.length, g2.categories[0].label], [1, 'Me cuesta']);
});

test('a resolved mistake reopens when she makes it again; get_mistakes counts active and resolved', async () => {
  const mk = (id, extra) => ({ id, lang: 'es', wrong: `mal ${id}`, right: `bien ${id}`, category: 'gender', createdAt: 1, ...extra });
  const db = fakeDb({ ...seed(), 'mistake:m1': mk('m1', { resolvedAt: 5 }), 'mistake:m2': mk('m2'), 'mistake:m3': mk('m3', { resolvedAt: null }) });
  const read = async () => (await callTool(db, 'get_mistakes', { lang: 'es' })).categories[0];
  const g = await read();
  assert.deepEqual([g.active, g.resolved, g.mistakes], [2, 1, 3]);
  assert.deepEqual(g.recent.filter((m) => m.resolved).map((m) => m.mistake_id), ['m1']);

  const again = { lang: 'es', source: 'chat', mistakes: [{ wrong: 'mal m1', right: 'bien m1' }, { wrong: 'mal m2', right: 'bien m2' }] };
  await callTool(db, 'save_corrections', { ...again, dry_run: true });
  assert.equal(db.rows.get('mistake:m1').value.resolvedAt, 5, 'a dry run reopens nothing');
  const r = await callTool(db, 'save_corrections', again);
  assert.deepEqual(r.repeats.map((x) => [x.times, x.reopened]), [[2, true], [2, undefined]]);
  const m = db.rows.get('mistake:m1').value;
  assert.equal(m.resolvedAt, null, 'an explicit null, so a sync merge keeps the clear');
  assert.ok(m.seen === 2 && m.lastSeenAt > 5 && m.updatedAt > 5);
  assert.deepEqual([(await read()).active, (await read()).resolved], [3, 0]);

  // m1 had lost its card: the repeat gives it one, and a card that's there is left alone.
  assert.equal(db.rows.get('card:fix-m1').value.mistakeId, 'm1');
  db.rows.get('card:fix-m1').value.mark = 'hers';
  await callTool(db, 'save_corrections', again);
  assert.equal(db.rows.get('card:fix-m1').value.mark, 'hers');
});

test('mistake cards say nothing about a word: not its status, filling, pausing or weakness', async () => {
  const now = Date.now();
  const db = fakeDb({ ...seed(),
    'word:es:problema': { lang: 'es', lemma: 'problema', meaning: 'problem', createdAt: 9 },
    'card:fix-m1': { id: 'fix-m1', lang: 'es', kind: 'fix', mistakeId: 'm1', wordKey: 'word:es:problema', suspended: false, fsrs: { state: 'review', reps: 9, lapses: 7, stability: 1, due: now - 1000, last: now - 86_400_000 } },
  });
  const [w] = (await callTool(db, 'list_words', { lang: 'es', lemmas: ['problema'] })).words;
  assert.deepEqual([w.status, w.cards], ['no_cards', []]);
  assert.ok(!(await callTool(db, 'list_words', { lang: 'es' })).words.some((x) => x.lemma === 'problema'), 'not in needs_fill');
  const [es] = (await callTool(db, 'get_overview')).languages;
  assert.deepEqual([es.words, es.with_cards, es.need_filling], [4, 3, 3]);
  assert.deepEqual((await callTool(db, 'get_weak_words', { lang: 'es' })).words, []);
  await callTool(db, 'set_status', { lang: 'es', status: 'paused', lemmas: ['problema'] });
  assert.equal(db.rows.get('card:fix-m1').value.suspended, false);
});

test('update_mistake_categories: tags an old diario mistake', async () => {
  const db = fakeDb({ ...seed(), 'mistake:m1': { id: 'm1', lang: 'es', wrong: 'soy aburrida', right: 'estoy aburrida', where: 'Diario', entryId: 'e1', createdAt: 1 } });
  assert.equal((await callTool(db, 'get_mistakes', { lang: 'es' })).categories[0].category, 'uncategorized');
  const r = await callTool(db, 'update_mistake_categories', { lang: 'es', tag: [{ mistake_id: 'm1', category: 'ser/estar' }, { mistake_id: 'nope', category: 'gender' }] });
  assert.deepEqual([r.tagged[0].after, r.not_found], ['ser-estar', ['nope']]);
  const g = await callTool(db, 'get_mistakes', { lang: 'es' });
  assert.deepEqual([g.categories[0].category, g.categories[0].sources], ['ser-estar', { diario: 1 }]);
});

test('get_weak_words: lapses and recent misses, weakest first; known and new cards left out', async () => {
  const now = Date.now();
  const sched = (lapses, extra = {}) => ({ state: 'review', reps: 6, lapses, stability: 2, due: now - 1000, last: now - 86_400_000, ...extra });
  const db = fakeDb({ ...seed(),
    'card:a': { id: 'a', lang: 'es', kind: 'recognize', wordKey: 'word:es:tienes', fsrs: sched(1) },
    'card:d': { id: 'd', lang: 'es', kind: 'recognize', wordKey: 'word:es:perro', fsrs: sched(6) },
    'card:b': { id: 'b', lang: 'es', kind: 'recognize', wordKey: 'word:es:tener', fsrs: sched(0) },
    [`review:a:${now - 5000}`]: { cardId: 'a', lang: 'es', at: now - 5000, grade: 1 },
    [`review:a:${now - 9000}`]: { cardId: 'a', lang: 'es', at: now - 9000, grade: 1 },
    [`review:b:${now - 9000}`]: { cardId: 'b', lang: 'es', at: now - 9000, grade: 3 },
  });
  const r = await callTool(db, 'get_weak_words', { lang: 'es' });
  assert.deepEqual(r.words.map((w) => w.lemma), ['perro', 'tienes']);
  assert.equal(r.words[0].keeps_slipping, true);
  assert.equal(r.words[1].cards[0].missed_last_30_days, 2);
  assert.equal(r.words[1].cards[0].due, 'now');
});

test('get_level reads back what save_level saved, with the history', async () => {
  const db = fakeDb(seed());
  assert.match((await callTool(db, 'get_level', { lang: 'es' })).note, /No level/);
  await callTool(db, 'save_level', { lang: 'es', levels: { speaking: 'B1' }, summary: 'first' });
  const r = await callTool(db, 'save_level', { lang: 'es', levels: { speaking: 'B2' }, summary: 'second' });
  assert.deepEqual(r.changes, [{ skill: 'speaking', before: 'B1', after: 'B2' }]);
  const l = await callTool(db, 'get_level', { lang: 'es' });
  assert.deepEqual([l.levels.speaking, l.summary, l.history.length, l.history[0].levels.speaking, l.history[0].summary], ['B2', 'second', 1, 'B1', 'first']);
});

test('patterns: list the starters, add one and one of her own, skip repeats, change and mark used', async () => {
  const db = fakeDb(seed());
  const first = await callTool(db, 'list_patterns', { lang: 'es' });
  assert.equal(first.patterns.length, 0);
  assert.ok(first.starters_not_added.some((s) => s.starter === 'acabar-de'));
  const dry = await callTool(db, 'add_patterns', { lang: 'es', patterns: [{ starter: 'acabar-de' }], dry_run: true });
  assert.equal(dry.added.length, 1);
  assert.equal((await db.list('pattern:es:')).length, 0);
  const mine = { name: 'tan … como', meaning: 'as … as', hint: 'tan + adjective + como', match: ['tan', '*', 'como'], examples: [{ text: 'Es tan alto como yo.', en: 'He is as tall as me.' }, { text: 'No es tan fácil como parece.', en: 'It isn’t as easy as it looks.' }] };
  const r = await callTool(db, 'add_patterns', { lang: 'es', patterns: [{ starter: 'acabar-de' }, mine] });
  assert.equal(r.added.length, 2);
  const cards = (await db.list('card:')).map((x) => x.value).filter((c) => c.patternKey);
  assert.equal(cards.length, 4);
  assert.ok(cards.every((c) => c.wordKey === null && ['pattern-recognize', 'pattern-produce'].includes(c.kind)));
  const again = await callTool(db, 'add_patterns', { lang: 'es', patterns: [{ starter: 'acabar-de' }, mine] });
  assert.equal(again.added.length, 0);
  assert.equal(again.skipped.length, 2);
  await assert.rejects(callTool(db, 'add_patterns', { lang: 'es', patterns: [{ ...mine, name: 'otro', match: ['tan', 'como'] }] }), /don't find/);
  await assert.rejects(callTool(db, 'add_patterns', { lang: 'es', patterns: [{ ...mine, name: 'otro2', match: ['~', 'tan'] }] }), /gap/);
  const list = await callTool(db, 'list_patterns', { lang: 'es' });
  const tan = list.patterns.find((p) => p.name === 'tan … como');
  assert.equal(tan.stage, 'seen');
  assert.ok(!list.starters_not_added.some((s) => s.starter === 'acabar-de'));
  const up = await callTool(db, 'update_pattern', { lang: 'es', id: tan.id, add_examples: [{ text: '¡Qué cansada estoy!', en: 'I’m so tired!', alts: ['¡Qué cansado estoy!'] }], mark_used: true, paused: true }).catch((e) => e);
  assert.match(String(up.message), /don't find/); // the new example doesn't use tan … como
  const ok = await callTool(db, 'update_pattern', { lang: 'es', id: tan.id, add_examples: [{ text: 'Corre tan rápido como su hermano.', en: 'He runs as fast as his brother.' }], mark_used: true, paused: true });
  assert.equal(ok.changes.used.after, true);
  assert.equal(ok.cards, '2 cards paused');
  assert.equal((await callTool(db, 'list_patterns', { lang: 'es' })).patterns.find((p) => p.id === tan.id).stage, 'use');
  assert.equal((await callTool(db, 'get_overview', {})).languages[0].patterns, 2);
});

test('get_weak_words lists the patterns she keeps missing', async () => {
  const db = fakeDb({ ...seed(),
    'pattern:es:p1': { id: 'p1', lang: 'es', name: 'ojalá + subjunctive', meaning: 'I hope', examples: [{ text: 'Ojalá llueva.', en: 'I hope it rains.' }], createdAt: 1 },
    'card:p1r': { id: 'p1r', lang: 'es', kind: 'pattern-recognize', wordKey: null, patternKey: 'pattern:es:p1', fsrs: { state: 'relearning', reps: 6, lapses: 3, due: Date.now() - 1000, last: Date.now() - 86400000 } },
  });
  const r = await callTool(db, 'get_weak_words', { lang: 'es' });
  assert.equal(r.patterns[0].name, 'ojalá + subjunctive');
  assert.equal(r.patterns[0].cards[0].lapses, 3);
});

test('contrast: fill_words, clear, list_words, add_words, and refile_word handle contrast cleanly', async () => {
  const db = fakeDb({
    ...seed(),
    'word:es:trozo': { lang: 'es', lemma: 'trozo', meaning: 'piece', notes: 'hers', createdAt: 6 },
    'word:es:pedazo': { lang: 'es', lemma: 'pedazo', meaning: 'piece', createdAt: 7 },
    'word:es:trozos': { lang: 'es', lemma: 'trozos', meaning: 'pieces', contrast: 'Same as pedazo in everyday speech.', createdAt: 2 },
  });

  // 1. fill_words sets contrast and list_words returns it (omitted when absent)
  const fill = await callTool(db, 'fill_words', {
    lang: 'es',
    words: [{ lemma: 'pedazo', contrast: 'Interchangeable with trozo in everyday speech.' }],
  });
  assert.deepEqual(fill.filled[0].changes, [{ field: 'contrast', before: null, after: 'Interchangeable with trozo in everyday speech.' }]);
  const listed = await callTool(db, 'list_words', { lang: 'es', lemmas: ['pedazo', 'trozo'] });
  const pedazo = listed.words.find((w) => w.lemma === 'pedazo');
  const trozo = listed.words.find((w) => w.lemma === 'trozo');
  assert.equal(pedazo.contrast, 'Interchangeable with trozo in everyday speech.');
  assert.equal('contrast' in trozo, false);

  // 2. clear: ['contrast'] supports dry_run and clears only contrast, preserving her fields
  const dry = await callTool(db, 'fill_words', { lang: 'es', dry_run: true, words: [{ lemma: 'pedazo', clear: ['contrast'] }] });
  assert.deepEqual(dry.filled[0].changes, [{ field: 'contrast', before: 'Interchangeable with trozo in everyday speech.', after: null }]);
  assert.equal(db.rows.get('word:es:pedazo').value.contrast, 'Interchangeable with trozo in everyday speech.');
  await callTool(db, 'fill_words', { lang: 'es', words: [{ lemma: 'pedazo', clear: ['contrast'] }] });
  assert.equal(db.rows.get('word:es:pedazo').value.contrast, '');
  assert.equal(db.rows.get('word:es:pedazo').value.meaning, 'piece');

  // 3. add_words accepts contrast and marks filledAt
  const added = await callTool(db, 'add_words', {
    lang: 'es',
    words: [{ lemma: 'pedir', meaning: 'to ask for', contrast: 'pedir = ask for; preguntar = ask a question.' }],
  });
  assert.equal(added.added[0].lemma, 'pedir');
  const pedir = db.rows.get('word:es:pedir').value;
  assert.equal(pedir.contrast, 'pedir = ask for; preguntar = ask a question.');
  assert.ok(pedir.filledAt);

  // 4. refile_word carries contrast over when the target word lacks one
  await callTool(db, 'refile_word', { lang: 'es', from: 'trozos', to: 'trozo' });
  assert.equal(db.rows.get('word:es:trozo').value.contrast, 'Same as pedazo in everyday speech.');
  assert.equal(db.rows.get('word:es:trozo').value.notes, 'hers');
});

test('connector: stageOverride 4 is Use (not known), stageOverride 5 is known, pausing known clears known, refile moves mistakes/lemmafix and dedupes conj', async () => {
  const db = fakeDb({
    ...seed(),
    'word:es:usado': { lang: 'es', lemma: 'usado', stageOverride: 4, createdAt: 10 },
    'word:es:sabido': { lang: 'es', lemma: 'sabido', stageOverride: 5, createdAt: 11 },
    'card:u1': { id: 'u1', lang: 'es', kind: 'recognize', wordKey: 'word:es:usado', fsrs: { state: 'review', reps: 4, lapses: 3, stability: 2, due: Date.now() - 1000, last: Date.now() - 86_400_000 } },
    'card:s1': { id: 's1', lang: 'es', kind: 'recognize', wordKey: 'word:es:sabido', fsrs: { state: 'review', reps: 4, lapses: 3, stability: 2, due: Date.now() - 1000, last: Date.now() - 86_400_000 } },
    'card:cj1': { id: 'cj1', lang: 'es', kind: 'conj', tense: 'pres', wordKey: 'word:es:tienes', fsrs: { reps: 5, state: 'review' } },
    'card:cj2': { id: 'cj2', lang: 'es', kind: 'conj', tense: 'pres', wordKey: 'word:es:tener', fsrs: { reps: 1, state: 'learning' } },
    'mistake:m9': { id: 'm9', lang: 'es', lemma: 'tienes', wrong: 'tienes razón', right: 'tengo razón', createdAt: 3 },
    'lemmafix:es:tenes': { lang: 'es', form: 'tenes', lemma: 'tienes' },
  });

  // stageOverride 4 is NOT known; stageOverride 5 IS known
  const known = await callTool(db, 'list_words', { lang: 'es', status: 'known' });
  assert.deepEqual(known.words.map((w) => w.lemma), ['sabido']);
  const weak = await callTool(db, 'get_weak_words', { lang: 'es' });
  assert.ok(weak.words.some((w) => w.lemma === 'usado'));
  assert.ok(!weak.words.some((w) => w.lemma === 'sabido'));

  // set_status('paused') on a known word clears known status so it becomes paused
  const p = await callTool(db, 'set_status', { lang: 'es', status: 'paused', lemmas: ['sabido'] });
  assert.deepEqual([p.words[0].before, p.words[0].after], ['known', 'paused']);
  assert.equal(db.rows.get('word:es:sabido').value.stageOverride, null);

  // refile_word updates mistakes, lemmafixes, and dedupes conj cards by tense
  const ref = await callTool(db, 'refile_word', { lang: 'es', from: 'tienes', to: 'tener' });
  assert.equal(ref.mistakes_moved, 1);
  assert.equal(db.rows.get('mistake:m9').value.lemma, 'tener');
  assert.equal(db.rows.get('lemmafix:es:tenes').value.lemma, 'tener');
  assert.equal(db.rows.get('card:cj1').value.wordKey, 'word:es:tener');
  assert.ok(db.rows.get('card:cj2').deleted);
});

test('save_corrections stores optional alts, deduplicates against right, merges on repeat, and returns in get_mistakes', async () => {
  const db = fakeDb(seed());
  const r = await callTool(db, 'save_corrections', {
    lang: 'es',
    source: 'voice',
    mistakes: [{
      wrong: 'tengo un gripe',
      right: 'tengo gripe',
      alts: ['tengo la gripe', 'tengo gripe', 'tengo la gripe'],
      why: "'Gripe' is feminine, and after 'tener' it usually goes without an article.",
      word: 'gripe',
      category: 'article',
    }],
  });
  assert.equal(r.saved, 1);
  assert.deepEqual(r.new_mistakes[0].alts, ['tengo la gripe']);
  const m = [...db.rows.values()].map((x) => x.value).find((v) => v?.wrong === 'tengo un gripe');
  assert.deepEqual(m.alts, ['tengo la gripe']);

  // Repeat merges any new alts without creating a duplicate card
  const r2 = await callTool(db, 'save_corrections', {
    lang: 'es',
    source: 'chat',
    mistakes: [{ wrong: 'tengo un gripe', right: 'tengo gripe', alts: ['tengo una gripe fuerte'], category: 'article' }],
  });
  assert.equal(r2.saved, 0);
  assert.equal(r2.repeats[0].times, 2);
  const m2 = [...db.rows.values()].map((x) => x.value).find((v) => v?.wrong === 'tengo un gripe');
  assert.deepEqual(m2.alts, ['tengo la gripe', 'tengo una gripe fuerte']);

  const g = await callTool(db, 'get_mistakes', { lang: 'es', category: 'article' });
  assert.deepEqual(g.categories[0].recent[0].alts, ['tengo la gripe', 'tengo una gripe fuerte']);
});

test('tidying old mistakes: needs_cleanup lists them with their sentence, update_mistakes rewords in place', async () => {
  const mk = (id, wrong, right, extra) => ({ id, lang: 'es', wrong, right, why: 'rule', lemma: 'gripe', createdAt: 1, ...extra });
  const card = { id: 'fix-m1', lang: 'es', kind: 'fix', mistakeId: 'm1', wordKey: 'word:es:gripe', fsrs: { reps: 3 } };
  const db = fakeDb({ ...seed(),
    'entry:e1': { id: 'e1', lang: 'es', text: 'Hoy no salí. Tengo un gripe muy fuerte. Mañana veo.', createdAt: 1 },
    'mistake:m1': mk('m1', 'un gripe', 'gripe / la gripe', { entryId: 'e1', seen: 3, lastSeenAt: 9, resolvedAt: 7, category: 'article' }),
    'mistake:m2': mk('m2', 'la problema', 'el problema', { createdAt: 2 }),
    'mistake:m3': mk('m3', 'pienso en ir mañana', 'pienso ir mañana', { alts: ['voy a ir mañana'] }),
    'mistake:fr': { ...mk('fr', 'x', 'a / b'), lang: 'fr' },
    'card:fix-m1': card,
  });
  const todo = async (extra) => callTool(db, 'get_mistakes', { lang: 'es', needs_cleanup: true, ...extra });
  const list = await todo();
  assert.deepEqual(list.mistakes.map((m) => [m.mistake_id, m.reasons.length]), [['m1', 2], ['m2', 1]]);
  assert.equal(list.mistakes[0].diario_sentence, 'Tengo un gripe muy fuerte.');
  assert.deepEqual((await todo({ category: 'article' })).mistakes.map((m) => m.mistake_id), ['m1']);
  const p1 = await todo({ limit: 1 });
  assert.deepEqual([p1.needs_cleanup, p1.mistakes.length, p1.more], [2, 1, true]);

  const save = (mistakes, extra) => callTool(db, 'update_mistakes', { lang: 'es', mistakes, ...extra });
  const m1 = { mistake_id: 'm1', wrong: 'tengo un gripe', right: 'tengo gripe', alts: ['tengo la gripe', 'Tengo gripe'], word: 'Tener' };
  const before = structuredClone([...db.rows]);
  await save([m1], { dry_run: true });
  // One bad item: nothing at all is saved.
  await assert.rejects(save([m1, { mistake_id: 'm2', right: 'el / un problema' }]), /one clean fix/);
  await assert.rejects(save([m1, { mistake_id: 'm2', wrong: ' ' }]), /can't be empty/);
  await assert.rejects(save([m1, m1]), /twice/);
  assert.deepEqual([...db.rows], before);

  const r = await save([m1, { mistake_id: 'm2' }, { mistake_id: 'nope', why: 'x' }, { mistake_id: 'fr', why: 'x' }]);
  assert.deepEqual([r.updated.map((u) => u.mistake_id), r.checked, r.not_found], [['m1'], ['m2'], ['nope', 'fr']]);
  assert.equal(r.updated[0].before.right, 'gripe / la gripe');
  const { tidiedAt, updatedAt, ...m } = db.rows.get('mistake:m1').value;
  assert.ok(tidiedAt && updatedAt);
  assert.deepEqual(m, mk('m1', 'tengo un gripe', 'tengo gripe', { entryId: 'e1', seen: 3, lastSeenAt: 9, resolvedAt: 7, category: 'article', alts: ['tengo la gripe'], lemma: 'tener' }));
  assert.deepEqual(db.rows.get('card:fix-m1').value, { ...card, wordKey: 'word:es:tener' });
  assert.equal((await todo()).needs_cleanup, 0);
  assert.equal([...db.rows.keys()].filter((k) => k.startsWith('mistake:')).length, 4, 'no new ones');

  // It can't turn into a copy of another; alts: [] clears them; other fields stay.
  const c = await save([{ mistake_id: 'm3', wrong: 'Tengo un gripe', right: 'tengo gripe' }]);
  assert.deepEqual([c.updated, c.conflicts], [[], [{ mistake_id: 'm3', same_as: 'm1' }]]);
  await save([{ mistake_id: 'm3', alts: [] }]);
  const m3 = db.rows.get('mistake:m3').value;
  assert.deepEqual([m3.alts, m3.wrong, m3.why], [null, 'pienso en ir mañana', 'rule']);
});

test('conj_examples: one sentence per tense, merged, listed as missing, and cleared', async () => {
  const s = seed();
  s['card:e'] = { id: 'e', lang: 'es', kind: 'conj', wordKey: 'word:es:tener', fsrs: { reps: 0, state: 'new' } };
  const db = fakeDb(s);
  const fill = (word) => callTool(db, 'fill_words', { lang: 'es', words: [{ lemma: 'tener', ...word }] });
  const need = () => callTool(db, 'list_words', { lang: 'es', which: 'needs_conj' });
  assert.deepEqual((await need()).words.map((w) => w.lemma), ['tener']);
  const cond = { text: 'Yo tendría más cuidado.', en: 'I would be more careful.', form: 'tendría' };
  await fill({ conj_examples: { cond } });
  await fill({ conj_examples: { pret: { text: 'Ayer tuve suerte.', en: 'I was lucky yesterday.', form: 'tuve' } } });
  assert.deepEqual(db.rows.get('word:es:tener').value.conjExamples.cond, cond, 'the other tense is kept');
  assert.deepEqual((await need()).words[0].conj_missing, ['pres', 'impf', 'fut', 'subj']);
  await assert.rejects(fill({ conj_examples: { cond: { ...cond, form: 'tendrías' } } }), /isn't in the sentence/);
  await assert.rejects(fill({ conj_examples: { past: cond } }), /isn't a tense/);
  await assert.rejects(callTool(db, 'fill_words', { lang: 'es', words: [{ lemma: 'perro', conj_examples: { cond } }] }), /for verbs/);
  await fill({ clear: ['conj_examples'] });
  assert.equal(db.rows.get('word:es:tener').value.conjExamples, null);
});
