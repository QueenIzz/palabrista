import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conjugate, findForm, isVerb } from '../src/model/conjugate.js';

// The stem-changers are confirmed by the form table in the app; here a tiny stand-in.
const real = new Set(['piensa', 'cuenta', 'pide', 'duerme', 'sigue', 'juega', 'envía', 'siente', 'vuelve', 'quiere', 'puede', 'empieza']);
const c = (v) => conjugate(v, (f) => real.has(f));

test('regular -ar, -er, -ir verbs in every tense', () => {
  assert.deepEqual(c('hablar').pres, ['hablo', 'hablas', 'habla', 'hablamos', 'hablan']);
  assert.deepEqual(c('comer').pret, ['comí', 'comiste', 'comió', 'comimos', 'comieron']);
  assert.deepEqual(c('vivir').impf, ['vivía', 'vivías', 'vivía', 'vivíamos', 'vivían']);
  assert.deepEqual(c('hablar').fut, ['hablaré', 'hablarás', 'hablará', 'hablaremos', 'hablarán']);
  assert.deepEqual(c('vivir').cond, ['viviría', 'vivirías', 'viviría', 'viviríamos', 'vivirían']);
  assert.deepEqual(c('comer').subj, ['coma', 'comas', 'coma', 'comamos', 'coman']);
  assert.equal(c('hablar').ger, 'hablando');
  assert.equal(c('vivir').part, 'vivido');
});

test('stem changes, including -ir verbs in the preterite and subjunctive', () => {
  assert.deepEqual(c('pensar').pres, ['pienso', 'piensas', 'piensa', 'pensamos', 'piensan']);
  assert.deepEqual(c('contar').subj, ['cuente', 'cuentes', 'cuente', 'contemos', 'cuenten']);
  assert.deepEqual(c('pedir').pret, ['pedí', 'pediste', 'pidió', 'pedimos', 'pidieron']);
  assert.deepEqual(c('dormir').subj, ['duerma', 'duermas', 'duerma', 'durmamos', 'duerman']);
  assert.equal(c('dormir').ger, 'durmiendo');
  assert.deepEqual(c('seguir').pres, ['sigo', 'sigues', 'sigue', 'seguimos', 'siguen']);
  assert.deepEqual(c('jugar').pres, ['juego', 'juegas', 'juega', 'jugamos', 'juegan']);
  assert.deepEqual(c('enviar').pres, ['envío', 'envías', 'envía', 'enviamos', 'envían']);
  assert.deepEqual(c('empezar').subj, ['empiece', 'empieces', 'empiece', 'empecemos', 'empiecen']);
  assert.deepEqual(c('hablar').pres, ['hablo', 'hablas', 'habla', 'hablamos', 'hablan'], 'no change without proof');
});

test('spelling changes', () => {
  assert.equal(c('buscar').pret[0], 'busqué');
  assert.equal(c('llegar').pret[0], 'llegué');
  assert.equal(c('coger').pres[0], 'cojo');
  assert.deepEqual(c('conocer').subj, ['conozca', 'conozcas', 'conozca', 'conozcamos', 'conozcan']);
  assert.deepEqual(c('construir').pres, ['construyo', 'construyes', 'construye', 'construimos', 'construyen']);
  assert.deepEqual(c('leer').pret, ['leí', 'leíste', 'leyó', 'leímos', 'leyeron']);
  assert.equal(c('leer').ger, 'leyendo');
});

test('irregular verbs and their compounds', () => {
  assert.deepEqual(c('tener').pres, ['tengo', 'tienes', 'tiene', 'tenemos', 'tienen']);
  assert.deepEqual(c('tener').pret, ['tuve', 'tuviste', 'tuvo', 'tuvimos', 'tuvieron']);
  assert.deepEqual(c('obtener').fut.slice(0, 2), ['obtendré', 'obtendrás']);
  assert.deepEqual(c('hacer').pret, ['hice', 'hiciste', 'hizo', 'hicimos', 'hicieron']);
  assert.deepEqual(c('decir').pres, ['digo', 'dices', 'dice', 'decimos', 'dicen']);
  assert.deepEqual(c('decir').pret, ['dije', 'dijiste', 'dijo', 'dijimos', 'dijeron']);
  assert.deepEqual(c('ir').pres, ['voy', 'vas', 'va', 'vamos', 'van']);
  assert.deepEqual(c('ser').impf, ['era', 'eras', 'era', 'éramos', 'eran']);
  assert.deepEqual(c('estar').pret, ['estuve', 'estuviste', 'estuvo', 'estuvimos', 'estuvieron']);
  assert.deepEqual(c('poner').subj, ['ponga', 'pongas', 'ponga', 'pongamos', 'pongan']);
  assert.deepEqual(c('querer').pres, ['quiero', 'quieres', 'quiere', 'queremos', 'quieren']);
  assert.deepEqual(c('poder').pret, ['pude', 'pudiste', 'pudo', 'pudimos', 'pudieron']);
  assert.deepEqual(c('traducir').pret, ['traduje', 'tradujiste', 'tradujo', 'tradujimos', 'tradujeron']);
  assert.equal(c('volver').part, 'vuelto');
  assert.equal(c('escribir').part, 'escrito');
  assert.equal(c('hacer').part, 'hecho');
  assert.equal(c('nacer').pres[0], 'nazco', 'nacer is not hacer');
});

test('finding a form in the table, accents aside', () => {
  assert.deepEqual(findForm(c('tener'), 'tuvimos'), [{ tense: 'pret', person: 3 }]);
  assert.deepEqual(findForm(c('hablar'), 'hable').map((x) => x.tense), ['pret', 'subj', 'subj'], 'hable or hablé: no Spanish keyboard');
  assert.equal(isVerb('hablar'), true);
  assert.equal(isVerb('casa'), false);
});
