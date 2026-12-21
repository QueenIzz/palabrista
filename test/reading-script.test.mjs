// Bundled reading converter (scripts/add-reading.mjs): .txt/.md and .epub → clean JSON ready for
// fromChapters() and reader.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { convertReading, slugify, textToChapters, parseChapterRange, parseArgs } from '../scripts/add-reading.mjs';
import { fromChapters } from '../src/model/transcript.js';

function makeZip(entries) {
  const enc = new TextEncoder();
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, text, deflate] of entries) {
    const nameB = enc.encode(name);
    const raw = enc.encode(text);
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const lh = new Uint8Array(30 + nameB.length);
    const dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(8, deflate ? 8 : 0, true);
    dv.setUint32(18, data.length, true);
    dv.setUint32(22, raw.length, true);
    dv.setUint16(26, nameB.length, true);
    lh.set(nameB, 30);
    const ch = new Uint8Array(46 + nameB.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, deflate ? 8 : 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameB.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameB, 46);
    locals.push(lh, data);
    central.push(ch);
    offset += lh.length + data.length;
  }
  const cdSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const parts = [...locals, ...central, end];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const xhtml = (body) => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><body>${body}</body></html>`;

test('convertReading turns a markdown/txt story into chapters compatible with fromChapters()', async () => {
  const md = '# Capítulo 1\n\nHabía una vez un patio azul.\n\nLlovía despacio.\n\n# Capítulo 2\n\nAl día siguiente salió el sol.';
  const reading = await convertReading(new TextEncoder().encode(md), 'el_patio.md', {
    title: 'El patio azul',
    author: 'Autora Prueba',
    level: 'b1',
    to: 'b2',
    canDo: ['B1.reading.1'],
    source: 'https://es.wikisource.org/wiki/ejemplo',
  });
  assert.equal(reading.id, 'el-patio-azul');
  assert.equal(reading.level, 'B1');
  assert.equal(reading.to, 'B2');
  assert.deepEqual(reading.canDo, ['B1.reading.1']);
  assert.equal(reading.chapters.length, 2);
  assert.deepEqual(reading.chapters[0], { title: 'Capítulo 1', paragraphs: ['Había una vez un patio azul.', 'Llovía despacio.'] });

  const tr = fromChapters(reading.chapters);
  assert.equal(tr.chapters.length, 2);
  assert.equal(tr.segments.length, 3);
});

test('convertReading converts an EPUB and supports --chapters slicing', async () => {
  const epub = makeZip([
    ['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', '<container><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['content.opf', '<package><metadata><dc:title>Cuentos breves</dc:title><dc:creator>Horacio Prueba</dc:creator></metadata><manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="c2.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/><itemref idref="c2"/></spine></package>'],
    ['c1.xhtml', xhtml('<h1>Uno</h1><p>Cuando Marta abrió la caja antigua, encontró un cuaderno azul.</p>'), true],
    ['c2.xhtml', xhtml('<h1>Dos</h1><p>Afuera seguía lloviendo despacio sobre el jardín del pueblo.</p>'), true],
  ]);
  const reading = await convertReading(epub, 'cuentos.epub', { chapters: '2', level: 'B2' });
  assert.equal(reading.title, 'Cuentos breves');
  assert.equal(reading.author, 'Horacio Prueba');
  assert.equal(reading.chapters.length, 1);
  assert.equal(reading.chapters[0].title, 'Dos');
});

test('slugify, parseChapterRange and parseArgs handle accents and flags cleanly', () => {
  assert.equal(slugify('Platero y yo: capítulo ñ'), 'platero-y-yo-capitulo-n');
  assert.deepEqual([...parseChapterRange('1,3-4', 5)], [0, 2, 3]);
  const { input, opts } = parseArgs(['libro.epub', '--level', 'B2', '--cando', 'B2.reading.0,B2.reading.1']);
  assert.equal(input, 'libro.epub');
  assert.equal(opts.level, 'B2');
  assert.deepEqual(opts.canDo, ['B2.reading.0', 'B2.reading.1']);
  assert.equal(textToChapters('Solo un párrafo.').length, 1);
});
