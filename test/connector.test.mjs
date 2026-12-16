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
