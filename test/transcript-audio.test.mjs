// All lyrics here are made up for these tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTranscript, detectFormat, paragraphs } from '../src/model/transcript.js';

const rows = (segs) => segs.map((s) => [s.t, s.end, s.text]);

test('LRC: tags ignored, repeated lines, ends, and an instrumental break', () => {
  const lrc = '\uFEFF[ar:Los Faroles]\r\n[ti:Luna de papel]\r\n[al:Prueba]\r\n[by:nadie]\r\n[length:02:00]\r\n[00:12.34]La luna de papel\r\n[00:15.00][01:20.50] Canta, canta, farol\r\n[00:20.5]Se duerme el mar\r\n[00:45.00]\r\n[1:02.345]Vuelve la luz\r\n';
  const { format, segments } = parseTranscript(lrc);
  assert.equal(format, 'lrc');
  assert.deepEqual(segments, [
    { t: 12.34, end: 15, text: 'La luna de papel' },
    { t: 15, end: 20.5, text: 'Canta, canta, farol' },
    { t: 20.5, end: 45, text: 'Se duerme el mar' },
    { t: 62.345, end: 80.5, text: 'Vuelve la luz' },
    { t: 80.5, end: null, text: 'Canta, canta, farol' },
  ]);
});

test('LRC: a closing empty stamp ends the last line, a line of notes is a break too', () => {
  assert.deepEqual(rows(parseTranscript('[00:01.00]Uno\n[00:03.00]♪\n[00:09.00]Dos\n[00:12.00]').segments), [[1, 3, 'Uno'], [9, 12, 'Dos']]);
});

test('LRC: a positive offset brings the lyrics sooner, never below 0', () => {
  const body = '\n[00:00.20]Uno\n[00:12.50]Dos';
  assert.deepEqual(rows(parseTranscript('[offset:+500]' + body).segments), [[0, 12, 'Uno'], [12, null, 'Dos']]);
  assert.deepEqual(rows(parseTranscript('[offset:-500]' + body).segments), [[0.7, 13, 'Uno'], [13, null, 'Dos']]);
  assert.equal(parseTranscript('[offset:500]' + body).segments[1].t, 12);
});

test('LRC: lines sharing a stamp end together, word stamps are cleaned out', () => {
  assert.deepEqual(rows(parseTranscript('[00:01.00]Canta el río\n[00:01.00]The river sings\n[00:04.00]<00:04.00>Y <00:04.50>calla').segments),
    [[1, 4, 'Canta el río'], [1, 4, 'The river sings'], [4, null, 'Y calla']]);
});

test('whole-second brackets: LRC when every row is stamped, a transcript panel when the text wraps', () => {
  assert.equal(detectFormat('[ar:X]\n[00:12] Uno\n[00:15] Dos'), 'lrc');
  const wrapped = parseTranscript('[00:14]\nmis tíos llegan\n[00:18]\nde madrugada');
  assert.equal(wrapped.format, 'youtube');
  assert.deepEqual(rows(wrapped.segments), [[14, 18, 'mis tíos llegan'], [18, null, 'de madrugada']]);
  assert.equal(detectFormat('[00:12.00] solo una línea'), 'text');
});

test('Podcasting 2.0 JSON', () => {
  const raw = JSON.stringify({ version: '1.0.0', segments: [
    { speaker: 'Ana', startTime: 0.5, endTime: 3, body: ' Hola   a todos. ' },
    { startTime: 3, body: '¿Qué tal?' },
    { startTime: 5, endTime: 6, body: '  ' },
    { startTime: 'x', body: 'mal' },
    null,
  ] }, null, 2);
  const { format, segments } = parseTranscript(raw);
  assert.equal(format, 'p2json');
  assert.deepEqual(segments, [{ t: 0.5, end: 3, text: 'Hola a todos.', speaker: 'Ana' }, { t: 3, end: null, text: '¿Qué tal?' }]);
  for (const other of ['{ no es json', '{"segments":[]}', '{"segments":"x"}', '{"a":1}']) assert.equal(detectFormat(other), 'text', other);
  assert.deepEqual(parseTranscript('nada', 'p2json').segments, []);
});

test('plain lyrics: a segment per line, stanzas marked, only when asked for', () => {
  const raw = '\n\nLa luna de papel\r\nse moja en el café.  Y ríe.\r\n\r\n\r\nCanta, farol\r\n';
  const { format, segments } = parseTranscript(raw, 'lyrics');
  assert.equal(format, 'lyrics');
  assert.deepEqual(segments, [
    { t: null, end: null, text: 'La luna de papel', p: true },
    { t: null, end: null, text: 'se moja en el café. Y ríe.' },
    { t: null, end: null, text: 'Canta, farol', p: true },
  ]);
  assert.deepEqual(paragraphs(segments), [[0, 1], [2]]);
  assert.equal(detectFormat(raw), 'text');
  assert.deepEqual(parseTranscript('', 'lyrics').segments, []);
});

test('the older formats are still told apart', () => {
  assert.equal(detectFormat('WEBVTT\n\n00:01.000 --> 00:02.000\nHola'), 'vtt');
  assert.equal(detectFormat('1\n00:00:01,000 --> 00:00:02,000\nHola'), 'srt');
  assert.equal(detectFormat('0:01 Hola\n0:04 Adiós'), 'youtube');
  assert.equal(detectFormat('(00:01) Hola\n(00:04) Adiós'), 'youtube');
});
