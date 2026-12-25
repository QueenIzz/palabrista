import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conjugate, findForm, isVerb, tenseRule } from '../src/model/conjugate.js';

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

test('short verbs, regular -estar/-andar, -guir/-quir, -cer, and irregular edge cases', () => {
  for (const v of ['ir', 'ser', 'ver', 'dar', 'oír', 'reír', 'irse']) assert.equal(isVerb(v), true, v);
  assert.deepEqual(c('contestar').pret, ['contesté', 'contestaste', 'contestó', 'contestamos', 'contestaron']);
  assert.deepEqual(c('molestar').pret.slice(0, 2), ['molesté', 'molestaste']);
  assert.deepEqual(c('mandar').pret, ['mandé', 'mandaste', 'mandó', 'mandamos', 'mandaron']);
  assert.deepEqual(c('seguir').pret, ['seguí', 'seguiste', 'siguió', 'seguimos', 'siguieron']);
  assert.equal(c('seguir').ger, 'siguiendo');
  assert.deepEqual(c('delinquir').pret.slice(0, 3), ['delinquí', 'delinquiste', 'delinquió']);
  assert.deepEqual(c('construir').pret, ['construí', 'construiste', 'construyó', 'construimos', 'construyeron']);
  assert.equal(c('construir').ger, 'construyendo');
  assert.equal(c('mecer').pres[0], 'mezo');
  assert.equal(conjugate('cocer', (f) => f === 'cuece').pres[0], 'cuezo');
  assert.equal(c('freír').pret[2], 'frio');
  assert.equal(c('freír').part, 'frito');
  assert.equal(c('prever').pres[0], 'preveo');
  assert.equal(c('prever').pret[2], 'previó');
  assert.equal(c('adquirir').pres[0], 'adquiero');
  assert.equal(c('satisfacer').pret[2], 'satisfizo');
  assert.equal(c('satisfacer').fut[0], 'satisfaré');
  assert.equal(c('bendecir').fut[0], 'bendeciré');
  assert.equal(c('maldecir').part, 'maldecido');
  assert.equal(c('atener').pres[0], 'atengo');

  // Exact form matching distinguishes hablo (pres) vs habló (pret)
  assert.deepEqual(findForm(c('hablar'), 'hablo', { exact: true }), [{ tense: 'pres', person: 0 }]);
  assert.deepEqual(findForm(c('hablar'), 'habló', { exact: true }), [{ tense: 'pret', person: 2 }]);
  // Matches bare form against reflexive table entries
  assert.deepEqual(findForm({ pres: ['me levanto', 'te levantas', 'se levanta', 'nos levantamos', 'se levantan'] }, 'levanto', { exact: true }), [{ tense: 'pres', person: 0 }]);
});

test('tenseRule: how a tense is built, and what this verb does differently', () => {
  const r = (v, t, isForm) => tenseRule(v, t, conjugate(v.replace(/se$/, ''), isForm)[t]);
  assert.deepEqual(r('hablar', 'cond'), { use: '“Would” + verb', from: 'the whole verb', endings: ['ía', 'ías', 'ía', 'íamos', 'ían'], note: '' });
  assert.equal(r('suponer', 'cond').note, 'Here the stem changes: suponer → supondr-');
  assert.equal(r('tener', 'subj').note, 'Here the stem changes: tener → teng-');
  assert.equal(r('buscar', 'pret').note, 'Watch: busqué');
  assert.equal(r('comer', 'pres').from, 'drop -er');
  assert.equal(r('tener', 'pret').endings, null);
  assert.match(r('ser', 'pres').note, /irregular/);
  assert.equal(r('oír', 'fut').note, '', 'only the accent moves');
  assert.equal(tenseRule('levantarse', 'pres', ['me levanto', 'te levantas', 'se levanta', 'nos levantamos', 'se levantan']).note, '');
  assert.equal(tenseRule('mesa', 'pres', ['a', 'b', 'c', 'd', 'e']), null);
});
