// Turning a PDF's text (pdf.js getTextContent items, page by page) into paragraphs and page-range
// chapters. Pure, so it's tested with made-up items. Text-based PDFs only: a scanned page has no
// text items, and the caller says so.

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
 * Pages of paragraphs → chapters of `per` pages ("Pages 1–10"). A paragraph cut by a page break
 * (no closing punctuation, next page starts lowercase) is joined back together.
 */
export function pdfChapters(pages, per = 10) {
  const chapters = [];
  let carry = null;
  for (let p = 0; p < pages.length; p++) {
    if (p % per === 0) {
      const last = Math.min(pages.length, p + per);
      chapters.push({ title: last - p > 1 ? `Pages ${p + 1}–${last}` : `Page ${p + 1}`, paragraphs: [], firstPage: p + 1 });
    }
    const paras = [...pages[p]];
    if (carry && paras.length && /^[a-záéíóúñü]/.test(paras[0])) {
      carry.target[carry.index] = joinLines([carry.target[carry.index], paras.shift()]);
    }
    const ch = chapters.at(-1);
    ch.paragraphs.push(...paras);
    const lastPara = ch.paragraphs.at(-1);
    carry = lastPara && !ENDS.test(lastPara) ? { target: ch.paragraphs, index: ch.paragraphs.length - 1 } : null;
  }
  return chapters.filter((c) => c.paragraphs.length);
}
