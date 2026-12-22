import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glossesOf, primaryPos, findOverlapCandidates, classifyAnswer } from '../src/model/synonyms.js';

test('glossesOf splits meanings, strips parentheticals and leading articles/to, and avoids substring false matches', () => {
  assert.deepEqual([...glossesOf('piece, slice (of cake)')], ['piece', 'slice']);
  assert.deepEqual([...glossesOf('to start; to begin / a start')], ['start', 'begin']);
  assert.deepEqual([...glossesOf('to make')], ['make']);
  assert.deepEqual([...glossesOf('to make up')], ['make up']);

  const a = glossesOf('to make');
  const b = glossesOf('to make up');
  assert.equal([...a].some((g) => b.has(g)), false);
});

test('primaryPos normalizes Spanish/English POS labels', () => {
  assert.equal(primaryPos('noun, m.'), 'noun');
  assert.equal(primaryPos('verb, -ar, irregular'), 'verb');
  assert.equal(primaryPos('adjective'), 'adj');
  assert.equal(primaryPos(''), '');
});

test('findOverlapCandidates finds trozo/pedazo, respects POS and language, and honors dismissAlts', () => {
  const trozo = { lang: 'es', lemma: 'trozo', pos: 'noun, m.', meaning: 'piece, slice' };
  const pedazo = { lang: 'es', lemma: 'pedazo', pos: 'noun, m.', meaning: 'piece, chunk' };
  const cortar = { lang: 'es', lemma: 'cortar', pos: 'verb', meaning: 'to slice, cut' };
  const make = { lang: 'es', lemma: 'hacer', pos: 'verb', meaning: 'to make' };
  const makeUp = { lang: 'es', lemma: 'inventar', pos: 'verb', meaning: 'to make up' };
  const french = { lang: 'fr', lemma: 'morceau', pos: 'noun', meaning: 'piece' };
  const all = [trozo, pedazo, cortar, make, makeUp, french];

  const hits = findOverlapCandidates(trozo, all);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].word.lemma, 'pedazo');
  assert.equal(hits[0].shared, 'piece');

  // Dismissed lemma is excluded
  assert.equal(findOverlapCandidates(trozo, all, ['pedazo']).length, 0);

  // "to make" never collides with "to make up"
  assert.equal(findOverlapCandidates(make, all).length, 0);
});

test('classifyAnswer distinguishes target, alt, candidate, wrong-form, and wrong without transitive chaining', () => {
  const trozo = { lang: 'es', lemma: 'trozo', pos: 'noun, m.', meaning: 'piece, slice' };
  const pedazo = { lang: 'es', lemma: 'pedazo', pos: 'noun, m.', meaning: 'piece, chunk' };
  const pieza = { lang: 'es', lemma: 'pieza', pos: 'noun, f.', meaning: 'part, piece' };
  const candidates = findOverlapCandidates(trozo, [trozo, pedazo, pieza]);

  // Exact target
  assert.deepEqual(classifyAnswer({ typed: 'trozo', rights: ['trozo'], kind: 'produce', word: trozo, acceptAlso: ['pedazo'], candidates }), { status: 'target' });

  // Confirmed alternative
  assert.deepEqual(classifyAnswer({ typed: 'pedazo', rights: ['trozo'], kind: 'produce', word: trozo, acceptAlso: ['pedazo'], candidates }), { status: 'alt', matched: 'pedazo' });

  // Unconfirmed bank overlap candidate (pieza not in acceptAlso)
  const cand = classifyAnswer({ typed: 'pieza', rights: ['trozo'], kind: 'produce', word: trozo, acceptAlso: ['pedazo'], candidates });
  assert.equal(cand.status, 'candidate');
  assert.equal(cand.word.lemma, 'pieza');

  // Ordinary miss
  assert.deepEqual(classifyAnswer({ typed: 'perro', rights: ['trozo'], kind: 'produce', word: trozo, acceptAlso: ['pedazo'], candidates }), { status: 'wrong' });

  // Cloze inflected blank: bare lemma returns wrong-form instead of silently passing
  const empezar = { lang: 'es', lemma: 'empezar', pos: 'verb', meaning: 'to start' };
  assert.deepEqual(
    classifyAnswer({ typed: 'empezar', rights: ['empezó', 'empezar'], kind: 'cloze', word: empezar, clozeAnswer: 'empezó' }),
    { status: 'wrong-form', lemma: 'empezar' },
  );
  assert.deepEqual(
    classifyAnswer({ typed: 'empezo', rights: ['empezó', 'empezar'], kind: 'cloze', word: empezar, clozeAnswer: 'empezó' }),
    { status: 'target' },
  );
});
