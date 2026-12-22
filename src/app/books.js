// Reading a file she adds to the Library: .txt, EPUB or a text-based PDF → { title, author,
// chapters: [{ title, paragraphs, firstPage? }], kind, pages? }. pdf.js loads only when a PDF is
// chosen (it's big).

import { parseEpub } from '../model/epub.js';
import { pageParagraphs, pdfChapters } from '../model/pdftext.js';

const PDFJS = new URL('../../vendor/pdfjs/pdf.min.mjs', import.meta.url).href;
const WORKER = new URL('../../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const baseName = (name) => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
export const splitParagraphs = (text) => String(text).replace(/\r/g, '').split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);

export function fileKind(file) {
  const n = file.name.toLowerCase();
  if (n.endsWith('.epub') || file.type === 'application/epub+zip') return 'epub';
  if (n.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (n.endsWith('.txt') || n.endsWith('.md') || file.type.startsWith('text/')) return 'txt';
  return null;
}

export async function readBookFile(file, onProgress = () => {}) {
  const kind = fileKind(file);
  if (!kind) throw new Error('That file type isn’t one Palabrista reads: choose a .txt, PDF or EPUB.');
  if (kind === 'txt') {
    const paragraphs = splitParagraphs(await file.text());
    if (!paragraphs.length) throw new Error('No text found in this file.');
    return { kind, title: baseName(file.name), author: '', chapters: [{ title: '', paragraphs }] };
  }
  if (kind === 'epub') {
    const book = await parseEpub(new Uint8Array(await file.arrayBuffer()));
    if (!book.chapters.length) throw new Error('No text found in this EPUB.');
    return { kind, ...book, title: book.title || baseName(file.name) };
  }
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const pages = [];
  let info = {};
  let outline = null;
  try {
    const doc = await task.promise;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      pages.push(pageParagraphs((await page.getTextContent()).items));
      page.cleanup();
      onProgress(p, doc.numPages);
    }
    info = (await doc.getMetadata().catch(() => null))?.info || {};
    outline = await readPdfOutline(doc);
  } finally {
    await task.destroy().catch(() => {});
  }
  const chapters = pdfChapters(pages, 10, outline);
  if (!chapters.length) throw new Error('This PDF has no text in it: it may be scanned pages, which need a photo-to-text step.');
  return { kind, title: (info.Title || '').trim() || baseName(file.name), author: (info.Author || '').trim(), chapters, pages: pages.length };
}

/** Resolve a pdf.js outline (bookmarks) into [{ title, page }] (1-based page numbers). */
async function readPdfOutline(doc) {
  const raw = await doc.getOutline().catch(() => null);
  if (!Array.isArray(raw) || !raw.length) return null;
  // Many PDFs wrap every chapter under one root book-title bookmark: unwrap that level.
  const entries = raw.length === 1 && raw[0].items?.length >= 2 ? raw[0].items : raw;
  const out = [];
  for (const item of entries) {
    if (!item?.title || !item.dest) continue;
    try {
      const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest;
      if (!Array.isArray(dest) || !dest[0]) continue;
      const idx = await doc.getPageIndex(dest[0]);
      if (Number.isInteger(idx) && idx >= 0) out.push({ title: item.title, page: idx + 1 });
    } catch { /* skip broken bookmark */ }
  }
  return out.length ? out : null;
}
