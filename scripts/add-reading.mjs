#!/usr/bin/env node
// Convert a local public-domain or CC-licensed .epub, .pdf, or .txt/.md file into a lightweight
// bundled reading JSON under data/<lang>/readings/<slug>.json (lazy-loaded on demand; never
// precached in sw.js). Only bundle public-domain or permissively licensed texts in this public repo
// and credit each one in data/README.md.
//
// Usage:
//   node scripts/add-reading.mjs <input-file> [--slug name] [--lang es] [--title "..."]
//     [--author "..."] [--level B1] [--to B2] [--cando B1.reading.1] [--chapters 1-3]
//     [--source https://...] [--license "Public domain"] [--out path/to/out.json]

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename, dirname, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEpub } from '../src/model/epub.js';
import { pageParagraphs, pdfChapters } from '../src/model/pdftext.js';
import { tokenize } from '../src/model/text.js';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const PDFJS_URL = pathToFileURL(resolve(ROOT, 'vendor/pdfjs/pdf.min.mjs')).href;

export function slugify(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'reading';
}

export function splitParagraphs(text) {
  return String(text)
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

/** Split plain text or markdown by `# ` / `## ` headings when 2+ headings exist; else one chapter. */
export function textToChapters(raw, fallbackTitle = '') {
  const clean = String(raw).replace(/^\uFEFF/, '').replace(/\r/g, '');
  const lines = clean.split('\n');
  const sections = [];
  let cur = { title: fallbackTitle, buf: [] };
  let headings = 0;
  for (const line of lines) {
    const m = line.match(/^#{1,2}\s+(.+?)\s*#*$/);
    if (m) {
      headings++;
      if (cur.buf.join('\n').trim()) sections.push(cur);
      cur = { title: m[1].trim(), buf: [] };
    } else {
      cur.buf.push(line);
    }
  }
  if (cur.buf.join('\n').trim()) sections.push(cur);
  if (headings < 2) {
    return [{ title: fallbackTitle, paragraphs: splitParagraphs(clean) }].filter((c) => c.paragraphs.length);
  }
  return sections
    .map((s) => ({ title: s.title, paragraphs: splitParagraphs(s.buf.join('\n')) }))
    .filter((c) => c.paragraphs.length);
}

/** Parse a 1-based chapter filter like "1", "1-3", or "1,3,5-6" into a Set of 0-based indexes. */
export function parseChapterRange(spec, total) {
  if (!spec) return null;
  const out = new Set();
  for (const part of String(spec).split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error(`Invalid --chapters range "${part}" (expected e.g. 1-3 or 1,2,5).`);
    const a = Math.max(1, Number(m[1]));
    const b = Math.min(total, Number(m[2] ?? m[1]));
    for (let i = a; i <= b; i++) out.add(i - 1);
  }
  return out;
}

export function parseArgs(argv) {
  const opts = { lang: 'es', license: 'Public domain', canDo: [] };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const key = a.slice(2);
    if (key === 'help') { opts.help = true; continue; }
    const val = argv[++i];
    if (val == null) throw new Error(`Missing value for --${key}`);
    if (key === 'cando') opts.canDo.push(...val.split(',').map((s) => s.trim()).filter(Boolean));
    else opts[key] = val;
  }
  return { input: positional[0] || '', opts };
}

async function readPdf(bytes) {
  const pdfjs = await import(PDFJS_URL);
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false });
  const doc = await task.promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    pages.push(pageParagraphs((await page.getTextContent()).items));
    page.cleanup();
  }
  const info = (await doc.getMetadata().catch(() => null))?.info || {};
  const rawOutline = await doc.getOutline().catch(() => null);
  let outline = null;
  if (Array.isArray(rawOutline) && rawOutline.length) {
    const entries = rawOutline.length === 1 && rawOutline[0].items?.length >= 2 ? rawOutline[0].items : rawOutline;
    const resolved = [];
    for (const item of entries) {
      if (!item?.title || !item.dest) continue;
      try {
        const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
        if (!Array.isArray(dest) || !dest[0]) continue;
        const idx = await doc.getPageIndex(dest[0]);
        if (Number.isInteger(idx) && idx >= 0) resolved.push({ title: item.title, page: idx + 1 });
      } catch { /* skip broken bookmark */ }
    }
    if (resolved.length) outline = resolved;
  }
  await task.destroy();
  const chapters = pdfChapters(pages, 10, outline);
  if (!chapters.length) throw new Error('This PDF has no extractable text (it may be scanned pages).');
  return { title: (info.Title || '').trim(), author: (info.Author || '').trim(), chapters, pages: pages.length };
}

/**
 * Convert raw file bytes + filename into the bundled reading JSON object.
 * Pure apart from optional PDF loading; testable directly in Node.
 */
export async function convertReading(bytes, filename, opts = {}) {
  const ext = extname(filename).toLowerCase();
  const baseTitle = basename(filename, ext).replace(/[_-]+/g, ' ').trim();
  let parsed;
  if (ext === '.epub') {
    parsed = await parseEpub(new Uint8Array(bytes));
  } else if (ext === '.pdf') {
    parsed = await readPdf(bytes);
  } else if (ext === '.txt' || ext === '.md') {
    const text = new TextDecoder().decode(bytes);
    parsed = { title: baseTitle, author: '', chapters: textToChapters(text, opts.title || baseTitle) };
  } else {
    throw new Error(`Unsupported file type "${ext}": expected .epub, .pdf, .txt, or .md.`);
  }

  let chapters = parsed.chapters || [];
  if (opts.chapters) {
    const keep = parseChapterRange(opts.chapters, chapters.length);
    chapters = chapters.filter((_, i) => keep.has(i));
  }
  if (!chapters.length) throw new Error('No chapters or paragraphs left to write.');

  const title = (opts.title || parsed.title || baseTitle).trim();
  const author = (opts.author ?? parsed.author ?? '').trim();
  const id = slugify(opts.slug || title);
  const reading = {
    id,
    title,
    ...(author ? { author } : {}),
    lang: opts.lang || 'es',
    ...(opts.level ? { level: opts.level.toUpperCase() } : {}),
    ...(opts.to ? { to: opts.to.toUpperCase() } : {}),
    ...(opts.canDo?.length ? { canDo: opts.canDo } : {}),
    ...(opts.source ? { sourceUrl: opts.source } : {}),
    license: opts.license || 'Public domain',
    ...(parsed.pages ? { pages: parsed.pages } : {}),
    chapters: chapters.map((c) => ({
      title: c.title || '',
      paragraphs: c.paragraphs,
      ...(c.pages?.length === c.paragraphs.length ? { pages: c.pages } : {}),
    })),
  };
  return reading;
}

async function main() {
  const { input, opts } = parseArgs(process.argv.slice(2));
  if (opts.help || !input) {
    console.log('Usage: node scripts/add-reading.mjs <file.epub|pdf|txt|md> [--slug name] [--lang es] [--title "..."] [--author "..."] [--level B1] [--to B2] [--cando B1.reading.1] [--chapters 1-3] [--source url] [--license "Public domain"] [--out path]');
    process.exit(opts.help ? 0 : 1);
  }
  const bytes = await readFile(resolve(input));
  const reading = await convertReading(bytes, basename(input), opts);
  const outPath = opts.out
    ? resolve(opts.out)
    : resolve(ROOT, 'data', reading.lang, 'readings', `${reading.id}.json`);
  await mkdir(dirname(outPath), { recursive: true });
  const json = JSON.stringify(reading, null, 2) + '\n';
  await writeFile(outPath, json, 'utf8');

  let words = 0;
  for (const ch of reading.chapters) for (const p of ch.paragraphs) words += tokenize(p).length;
  const rel = `data/${reading.lang}/readings/${reading.id}.json`;
  console.log(`Wrote ${outPath}`);
  console.log(`  ${reading.title}${reading.author ? ` — ${reading.author}` : ''}`);
  console.log(`  ${reading.chapters.length} chapter(s), ${words.toLocaleString()} words, ${(Buffer.byteLength(json) / 1024).toFixed(1)} KB`);
  console.log('\nEntry for src/data/discover.js:');
  console.log(`  { title: ${JSON.stringify(reading.title)}, type: 'story', file: ${JSON.stringify(rel)}, from: ${JSON.stringify(reading.level || 'B1')}, to: ${JSON.stringify(reading.to || 'B2')}, note: ${JSON.stringify(`${reading.author ? `${reading.author} · ` : ''}read in Palabrista`)}, t: true${reading.canDo?.length ? `, canDo: ${JSON.stringify(reading.canDo)}` : ''} },`);
  console.log('\nRemember: only commit public-domain or permissively licensed texts, and credit the source in data/README.md.');
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}
