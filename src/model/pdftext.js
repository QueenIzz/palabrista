// Turning a PDF's text (pdf.js getTextContent items, page by page) into paragraphs and chapters
// (from the PDF's own outline/bookmarks when it has one, else page-range groups). Pure, so it's
// tested with made-up items. Text-based PDFs only: a scanned page has no text items, and the caller
// says so.

const ENDS = /[.!?…»”"):;]$/;

/** One page's text items → its paragraphs. A paragraph break is a gap wider than the usual line gap. */
export function pageParagraphs(items) {
  const lines = [];
  let cur = null;
  for (const it of items) {
    const y = it.transform?.[5] ?? 0;
    const h = Math.abs(it.transform?.[3] ?? it.height ?? 10) || 10;
    if (!cur || Math.abs(y - cur.y) > h * 0.5) {
      cur = { y, h, text: '' };
      lines.push(cur);
    }
    cur.text += it.str;
    if (it.hasEOL) cur = null;
  }
  const real = lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
  if (!real.length) return [];
  const gaps = real.slice(1).map((l, i) => Math.abs(real[i].y - l.y)).filter((g) => g > 0).sort((a, b) => a - b);
  const usual = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
  const paras = [[real[0].text]];
  for (let i = 1; i < real.length; i++) {
    const gap = Math.abs(real[i - 1].y - real[i].y);
    if (usual && gap > usual * 1.45) paras.push([]);
    paras.at(-1).push(real[i].text);
  }
  return paras.map(joinLines).filter(Boolean);
}

/** Lines of one paragraph → its text, rejoining words hyphenated across a line break. */
export function joinLines(lines) {
  let out = '';
  for (const line of lines) {
    if (/[a-záéíóúñü]-$/i.test(out)) out = out.slice(0, -1) + line;
    else out = out ? `${out} ${line}` : line;
  }
  return out.trim();
}

/**
 * Turn normalized chapter boundaries [{ title, firstPage }] into chapters with `paragraphs` and a
 * parallel `pages` array (1-based PDF page number per paragraph). Mends paragraphs split across
 * page breaks.
 */
function buildChapters(pages, starts) {
  const chapters = [];
  let si = 0;
  let carry = null;
  for (let p = 0; p < pages.length; p++) {
    const pageNum = p + 1;
    while (si < starts.length && starts[si].firstPage <= pageNum) {
      chapters.push({ title: starts[si].title, paragraphs: [], pages: [], firstPage: pageNum });
      carry = null;
      si++;
    }
    if (!chapters.length) chapters.push({ title: `Page ${pageNum}`, paragraphs: [], pages: [], firstPage: pageNum });
    const paras = [...pages[p]];
    if (carry && paras.length && /^[a-záéíóúñü]/.test(paras[0])) {
      carry.target[carry.index] = joinLines([carry.target[carry.index], paras.shift()]);
    }
    const ch = chapters.at(-1);
    for (const para of paras) {
      ch.paragraphs.push(para);
      ch.pages.push(pageNum);
    }
    const lastPara = ch.paragraphs.at(-1);
    carry = lastPara && !ENDS.test(lastPara) ? { target: ch.paragraphs, index: ch.paragraphs.length - 1 } : null;
  }
  return chapters.filter((c) => c.paragraphs.length);
}

/**
 * Clean a PDF outline ([{ title, page }]) into sorted, deduplicated chapter starts, or null when
 * the outline isn't useful (e.g. empty, or only 1 entry on a multi-section PDF).
 */
export function normalizeOutline(outline, pageCount, per = 10) {
  if (!Array.isArray(outline) || !outline.length || !pageCount) return null;
  const seen = new Set();
  const clean = [];
  for (const item of outline) {
    const page = Number(item?.page);
    const title = String(item?.title || '').replace(/\s+/g, ' ').trim();
    if (!title || !Number.isInteger(page) || page < 1 || page > pageCount) continue;
    clean.push({ title, firstPage: page });
  }
  clean.sort((a, b) => a.firstPage - b.firstPage);
  const starts = clean.filter((x) => !seen.has(x.firstPage) && seen.add(x.firstPage));
  if (starts.length < 2 && pageCount > per) return null;
  if (!starts.length) return null;
  if (starts[0].firstPage > 1) {
    const end = starts[0].firstPage - 1;
    starts.unshift({ title: end > 1 ? `Pages 1–${end}` : 'Page 1', firstPage: 1 });
  }
  return starts;
}

/**
 * Pages of paragraphs → chapters. Uses the PDF's outline ([{ title, page }]) when it has a usable
 * one; otherwise groups pages into `per`-page ranges ("Pages 1–10"). Each chapter carries a
 * parallel `pages` array (1-based page number per paragraph) so captures know their page.
 */
export function pdfChapters(pages, per = 10, outline = null) {
  const fromOutline = normalizeOutline(outline, pages.length, per);
  if (fromOutline) return buildChapters(pages, fromOutline);
  const starts = [];
  for (let p = 0; p < pages.length; p += per) {
    const last = Math.min(pages.length, p + per);
    starts.push({ title: last - p > 1 ? `Pages ${p + 1}–${last}` : `Page ${p + 1}`, firstPage: p + 1 });
  }
  return buildChapters(pages, starts);
}
