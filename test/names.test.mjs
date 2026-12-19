import test from 'node:test';
import assert from 'node:assert/strict';
import { nameFinder } from '../src/model/names.js';

const at = (text, word) => text.indexOf(word);
const check = (isName, text, word) => isName(word, text, at(text, word));

test('a capital mid-sentence is a name', () => {
  const isName = nameFinder(['Fuimos a Puebla en coche.']);
  assert.equal(check(isName, 'Fuimos a Puebla en coche.', 'Puebla'), true);
  assert.equal(check(isName, 'Fuimos a Puebla en coche.', 'Fuimos'), false);
  assert.equal(check(isName, 'Fuimos a Puebla en coche.', 'coche'), false);
});

test('a name met mid-sentence is a name at a sentence start too', () => {
  const lines = ['Marta abrió la puerta.', 'Luego vio a Marta otra vez.'];
  const isName = nameFinder(lines);
  assert.equal(check(isName, lines[0], 'Marta'), true);
  assert.equal(check(isName, lines[1], 'Luego'), false);
});

test('a word also written in lower case is an ordinary word at a sentence start', () => {
  // "Casa" capitalized in a title mid-sentence, but "casa" in lower case elsewhere.
  const lines = ['Casa grande, dijo.', 'Vimos La Casa de Papel.', 'Volvió a casa.'];
  const isName = nameFinder(lines);
  assert.equal(check(isName, lines[0], 'Casa'), false);
});

test('a sentence-start word the dictionary does not know is likely a name', () => {
  const dict = new Set(['pero', 'abrir', 'la', 'puerta', 'luego']);
  const isKnown = (w) => dict.has(w.toLowerCase());
  const lines = ['Itziar abrió la puerta.', 'Pero luego no.'];
  const isName = nameFinder(lines, isKnown);
  assert.equal(check(isName, lines[0], 'Itziar'), true);
  assert.equal(check(isName, lines[1], 'Pero'), false);
});

test('an unknown word that also appears in lower case is not a name', () => {
  const isKnown = () => false;
  const lines = ['Desgraciadamente, llovió.', 'Y desgraciadamente otra vez.'];
  const isName = nameFinder(lines, isKnown);
  assert.equal(check(isName, lines[0], 'Desgraciadamente'), false);
});

test('without the word lists, sentence starts stay words', () => {
  const isName = nameFinder(['Itziar abrió la puerta.']);
  assert.equal(check(isName, 'Itziar abrió la puerta.', 'Itziar'), false);
});

test('after ¿ ¡ : or a dash a capital starts a sentence', () => {
  const lines = ['Y dijo: Vamos.', '¿Quieres venir?', '—Claro, respondió.'];
  const isName = nameFinder(lines, () => true);
  assert.equal(check(isName, lines[0], 'Vamos'), false);
  assert.equal(check(isName, lines[1], 'Quieres'), false);
  assert.equal(check(isName, lines[2], 'Claro'), false);
});

test('all-caps headings and shouting are never names', () => {
  const lines = ['CAPÍTULO UNO', 'Te dije que NO lo hicieras.'];
  const isName = nameFinder(lines, () => false);
  assert.equal(check(isName, lines[0], 'CAPÍTULO'), false);
  assert.equal(check(isName, lines[1], 'NO'), false);
});
