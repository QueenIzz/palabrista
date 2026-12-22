// EPUB, zip and PDF text: made-up samples built here, never real books.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readZip } from '../src/model/zip.js';
import { parseEpub, xhtmlParagraphs, decodeEntities } from '../src/model/epub.js';
import { pageParagraphs, pdfChapters, joinLines, normalizeOutline } from '../src/model/pdftext.js';
import { fromChapters } from '../src/model/transcript.js';
import { captureFromSegment } from '../src/model/capture.js';

// A minimal zip writer: entries stored (method 0) or deflated (method 8). CRCs are left 0; the
// reader doesn't check them.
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

const xhtml = (body) => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>p{}</style></head><body>${body}</body></html>`;

function sampleEpub() {
  return makeZip([
    ['mimetype', 'application/epub+zip'],
    ['META-INF/container.xml', '<container><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'],
    ['OEBPS/content.opf', `<package><metadata><dc:title>El cuaderno azul</dc:title><dc:creator>Ana Prueba</dc:creator></metadata>
      <manifest>
        <item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/>
        <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
        <item id="c1" href="text/cap1.xhtml" media-type="application/xhtml+xml"/>
        <item id="c2" href="text/cap2.xhtml" media-type="application/xhtml+xml"/>
      </manifest>
      <spine><itemref idref="cover"/><itemref idref="c1"/><itemref idref="c2"/></spine></package>`, true],
    ['OEBPS/nav.xhtml', xhtml('<nav epub:type="toc"><ol><li><a href="text/cap1.xhtml">1. La caja</a></li><li><a href="text/cap2.xhtml#top">2. La lluvia</a></li></ol></nav>')],
    ['OEBPS/cover.xhtml', xhtml('<p>El cuaderno azul</p>')],
    ['OEBPS/text/cap1.xhtml', xhtml('<h1>La caja</h1><p>Cuando Marta abrió la caja, encontró un cuaderno.</p><p>Tenía las esquinas <i>dobladas</i> y olía a lluvia.</p>'), true],
    ['OEBPS/text/cap2.xhtml', xhtml('<h2>La lluvia</h2><p>Afuera seguía lloviendo&nbsp;&#8212; no le importaba.</p><div><p>«¿Quién lo escribió?», preguntó.</p></div>')],
  ]);
}

test('a zip lists its files and reads stored and deflated entries', async () => {
  const z = readZip(makeZip([['a.txt', 'hola'], ['dir/b.txt', 'adiós, mundo '.repeat(20), true]]));
  assert.deepEqual([...z.keys()], ['a.txt', 'dir/b.txt']);
  assert.equal(new TextDecoder().decode(await z.get('a.txt')()), 'hola');
  assert.equal(new TextDecoder().decode(await z.get('dir/b.txt')()), 'adiós, mundo '.repeat(20));
  assert.throws(() => readZip(new TextEncoder().encode('not a zip at all, sorry')), /Not a zip/);
});

test('an EPUB gives its title, author and chapters in spine order, with paragraphs', async () => {
  const book = await parseEpub(sampleEpub());
  assert.equal(book.title, 'El cuaderno azul');
  assert.equal(book.author, 'Ana Prueba');
  assert.deepEqual(book.chapters.map((c) => c.title), ['1. La caja', '2. La lluvia']);
  assert.deepEqual(book.chapters[0].paragraphs, ['Cuando Marta abrió la caja, encontró un cuaderno.', 'Tenía las esquinas dobladas y olía a lluvia.']);
  assert.deepEqual(book.chapters[1].paragraphs, ['Afuera seguía lloviendo — no le importaba.', '«¿Quién lo escribió?», preguntó.']);
});

test('a file that isn’t an EPUB says so', async () => {
  await assert.rejects(parseEpub(makeZip([['hola.txt', 'hola']])), /isn’t an EPUB/);
});

test('XHTML blocks become paragraphs; entities decode', () => {
  const { heading, paragraphs } = xhtmlParagraphs(xhtml('<h1>Uno</h1><p>Primera<br/>línea.</p><ul><li>Dos</li></ul><!-- nota --><script>x()</script>'));
  assert.equal(heading, 'Uno');
  assert.deepEqual(paragraphs, ['Uno', 'Primera línea.', 'Dos']);
  assert.equal(decodeEntities('&iquest;S&iacute;? &#xE1; &amp; &unknown;'), '¿Sí? á & &unknown;');
});

// pdf.js text items: str, transform [a, b, c, d, x, y], hasEOL.
const item = (str, y, eol = true) => ({ str, transform: [12, 0, 0, 12, 72, y], hasEOL: eol });

test('a PDF page splits into paragraphs at the wider gaps, rejoining hyphenated words', () => {
  const page = [
    item('Cuando Marta abrió la caja, encon-', 700), item('tró un cuaderno azul.', 686),
    item('Tenía las esquinas ', 660, false), item('dobladas.', 660), item('Olía a lluvia.', 646),
  ];
  assert.deepEqual(pageParagraphs(page), ['Cuando Marta abrió la caja, encontró un cuaderno azul.', 'Tenía las esquinas dobladas. Olía a lluvia.']);
  assert.deepEqual(pageParagraphs([]), []);
  assert.equal(joinLines(['casa-', 'blanca']), 'casablanca');
});

test('PDF pages group into page-range chapters, mending a paragraph cut by a page break', () => {
  const pages = [['Uno.', 'Dos sigue en'], ['la otra página.', 'Tres.'], ['Cuatro.']];
  const ch = pdfChapters(pages, 2);
  assert.deepEqual(ch.map((c) => c.title), ['Pages 1–2', 'Page 3']);
  assert.deepEqual(ch[0].paragraphs, ['Uno.', 'Dos sigue en la otra página.', 'Tres.']);
  assert.equal(ch[1].firstPage, 3);
  assert.deepEqual(pdfChapters([[], []]), []);
});

test('chapters become one tappable transcript, with where each chapter starts', () => {
  const tr = fromChapters([{ title: 'Uno', paragraphs: ['Hola. Adiós.', 'Otra frase.'] }, { title: 'Dos', paragraphs: ['Fin.'] }]);
  assert.deepEqual(tr.segments.map((s) => s.text), ['Hola.', 'Adiós.', 'Otra frase.', 'Fin.']);
  assert.deepEqual(tr.segments.map((s) => !!s.p), [true, false, true, true]);
  assert.deepEqual(tr.chapters, [{ title: 'Uno', start: 0 }, { title: 'Dos', start: 3 }]);
});

test('PDF outline bookmarks split chapters and keep each paragraph’s page number through to capture.page', () => {
  const pages = [
    ['Prólogo breve.'],
    ['Capítulo uno empieza aquí.', 'Sigue en la página dos.'],
    ['La historia continúa en la tres.'],
    ['Capítulo dos llega con lluvia.'],
  ];
  const outline = [
    { title: 'Capítulo 1', page: 2 },
    { title: 'Capítulo 2', page: 4 },
  ];
  const ch = pdfChapters(pages, 10, outline);
  assert.deepEqual(ch.map((c) => c.title), ['Page 1', 'Capítulo 1', 'Capítulo 2']);
  assert.deepEqual(ch[1].pages, [2, 2, 3]);
  assert.deepEqual(ch[2].pages, [4]);

  const tr = fromChapters(ch);
  assert.deepEqual(tr.segments.map((s) => s.page), [1, 2, 2, 3, 4]);
  const cap = captureFromSegment({
    id: 'c1', lang: 'es', sourceId: 's1', segments: tr.segments, segIndex: 4,
    start: 23, end: 29, lemma: 'lluvia', now: 1,
  });
  assert.equal(cap.page, 4);
});

test('a thin PDF outline (only 1 entry on a long PDF) falls back to page-range chapters', () => {
  const pages = Array.from({ length: 15 }, (_, i) => [`Página ${i + 1}.`]);
  assert.equal(normalizeOutline([{ title: 'Portada', page: 1 }], 15, 10), null);
  const ch = pdfChapters(pages, 10, [{ title: 'Portada', page: 1 }]);
  assert.deepEqual(ch.map((c) => c.title), ['Pages 1–10', 'Pages 11–15']);
});

test('decodeEntities tolerates invalid code points and pdfChapters resets carry across chapter boundaries', () => {
  assert.equal(decodeEntities('hola &#99999999; &#x110000; mundo'), 'hola &#99999999; &#x110000; mundo');
  const pages = [
    ['Capítulo uno termina sin punto'],
    ['Capítulo dos empieza limpio.'],
  ];
  const outline = [{ title: 'Uno', page: 1 }, { title: 'Dos', page: 2 }];
  const ch = pdfChapters(pages, 10, outline);
  assert.deepEqual(ch[0].paragraphs, ['Capítulo uno termina sin punto']);
  assert.deepEqual(ch[1].paragraphs, ['Capítulo dos empieza limpio.']);
});
