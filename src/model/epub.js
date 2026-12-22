// An EPUB is a zip of XHTML chapters. container.xml points at the OPF, whose spine gives the
// reading order; the nav (EPUB 3) or toc.ncx (EPUB 2) gives chapter titles. Each chapter's
// block elements (<p>, headings, list items) become paragraphs. Plain string work, no DOM, so it
// runs the same in the browser and in tests.

import { readZip } from './zip.js';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', laquo: '«', raquo: '»', iexcl: '¡', iquest: '¿', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü', ordm: 'º', ordf: 'ª', shy: '' };

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n >= 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : m;
    }
    return NAMED[e] ?? m;
  });
}

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'))?.slice(2, 4).find((x) => x != null) ?? null;
const textOf = (html) => decodeEntities(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

function resolve(base, href) {
  const parts = base.split('/').slice(0, -1);
  const raw = href.split('#')[0];
  let decoded = raw;
  try { decoded = decodeURIComponent(raw); } catch { /* literal % in href */ }
  for (const p of decoded.split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}

/** XHTML → { heading, paragraphs } (the first heading, and every block's text in order). */
export function xhtmlParagraphs(html) {
  const body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const heading = body.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  const blocks = body
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|h[1-6]|li|div|blockquote|section|tr|dd|dt)>/gi, '\u0000')
    .replace(/<(p|h[1-6]|li|div|blockquote|section|tr|dd|dt)(\s[^>]*)?>/gi, '\u0000')
    .split('\u0000')
    .map(textOf)
    .filter(Boolean);
  return { heading: heading ? textOf(heading[1]) : '', paragraphs: blocks };
}

/** Chapter titles by file, from the EPUB 3 nav or the EPUB 2 toc.ncx. */
async function tocTitles(files, opfPath, manifest, opf) {
  const out = new Map();
  const nav = [...manifest.values()].find((m) => /\bnav\b/.test(m.props || ''));
  const ncxId = attr(opf.match(/<spine[^>]*>/i)?.[0] || '', 'toc');
  const ncx = (ncxId && manifest.get(ncxId)) || [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml');
  if (nav && files.has(nav.path)) {
    const html = new TextDecoder().decode(await files.get(nav.path)());
    const toc = html.match(/<nav[^>]*epub:type\s*=\s*["']toc["'][^>]*>([\s\S]*?)<\/nav>/i)?.[1] || html;
    for (const m of toc.matchAll(/<a\s[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const path = resolve(nav.path, m[1]);
      if (!out.has(path)) out.set(path, textOf(m[2]));
    }
  } else if (ncx && files.has(ncx.path)) {
    const xml = new TextDecoder().decode(await files.get(ncx.path)());
    for (const m of xml.matchAll(/<navPoint[\s\S]*?<text>([\s\S]*?)<\/text>[\s\S]*?<content\s[^>]*src\s*=\s*["']([^"']+)["']/gi)) {
      const path = resolve(ncx.path, m[2]);
      if (!out.has(path)) out.set(path, textOf(m[1]));
    }
  }
  return out;
}

/** An .epub's bytes → { title, author, chapters: [{ title, paragraphs }] }, in reading order. */
export async function parseEpub(bytes) {
  const files = readZip(bytes);
  const read = async (name) => new TextDecoder().decode(await files.get(name)());
  if (!files.has('META-INF/container.xml')) throw new Error('This file isn’t an EPUB (no container.xml).');
  const container = await read('META-INF/container.xml');
  const opfPath = attr(container.match(/<rootfile\s[^>]*>/i)?.[0] || '', 'full-path');
  if (!opfPath || !files.has(opfPath)) throw new Error('This EPUB has no package file.');
  const opf = await read(opfPath);
  const meta = (tag) => textOf(opf.match(new RegExp(`<dc:${tag}[^>]*>([\\s\\S]*?)</dc:${tag}>`, 'i'))?.[1] || '');
  const manifest = new Map();
  for (const m of opf.matchAll(/<item\s[^>]*>/gi)) {
    const id = attr(m[0], 'id');
    const href = attr(m[0], 'href');
    if (id && href) manifest.set(id, { path: resolve(opfPath, href), type: attr(m[0], 'media-type') || '', props: attr(m[0], 'properties') || '' });
  }
  const spine = [...opf.matchAll(/<itemref\s[^>]*>/gi)]
    .filter((m) => attr(m[0], 'linear') !== 'no')
    .map((m) => manifest.get(attr(m[0], 'idref')))
    .filter((m) => m && files.has(m.path) && /html|xml/.test(m.type || 'html'));
  const titles = await tocTitles(files, opfPath, manifest, opf);

  const chapters = [];
  for (const item of spine) {
    const { heading, paragraphs } = xhtmlParagraphs(await read(item.path));
    const title = titles.get(item.path) || heading || '';
    const body = paragraphs[0] === heading || paragraphs[0] === title ? paragraphs.slice(1) : paragraphs;
    // Covers, title pages and blank pages hold a line or two: they're not chapters.
    if (body.join(' ').length < 40) continue;
    chapters.push({ title, paragraphs: body });
  }
  return { title: meta('title'), author: meta('creator'), chapters };
}
