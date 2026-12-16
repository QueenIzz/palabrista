// Bringing in words from elsewhere: a pasted list, CSV / TSV (Google Sheets, Quizlet export),
// Anki's "Notes in Plain Text" export, a markdown table or list. Everything becomes rows of
// { front, back, extra } (front: the word / phrase in the language, back: its meaning).

const SEPARATORS = ['\t', ' | ', ' — ', ' – ', ' - ', ' = ', ': ', ';', ','];

/** Split one CSV line, honoring quotes ("a, b",c). */
export function splitCsv(line, sep = ',') {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"' && cur.trim() === '') {
      q = true;
      cur = '';
    } else if (line.startsWith(sep, i)) {
      out.push(cur);
      cur = '';
      i += sep.length - 1;
    } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

const stripHtml = (s) => s.replace(/<br\s*\/?>/gi, ' / ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();
const unmark = (s) => s.replace(/\*\*|__|`/g, '').replace(/^\*(.*)\*$/, '$1').trim();

/** Which separator splits most lines into 2+ parts. */
function guessSeparator(lines) {
  let best = null;
  let bestScore = 0;
  for (const sep of SEPARATORS) {
    const hits = lines.filter((l) => (sep === ',' || sep === ';' ? splitCsv(l, sep).length >= 2 : l.includes(sep))).length;
    // the earlier (more specific) separators win ties
    if (hits > bestScore * 1.2 || (hits === lines.length && bestScore < lines.length)) {
      best = sep;
      bestScore = hits;
    }
  }
  return bestScore >= Math.max(1, lines.length * 0.5) ? best : null;
}

/**
 * Parse anything pasted or loaded. Returns { rows, format, skipped } where `skipped` counts lines
 * that had no meaning (those still come in, with an empty back, for Claude or her to fill).
 */
export function parseImport(raw) {
  let lines = String(raw).replace(/^﻿/, '').replace(/\r/g, '').split('\n');
  let format = 'list';
  // Anki plain-text export: "#separator:tab", "#html:true" headers
  const ankiHeader = lines.filter((l) => l.startsWith('#') && l.includes(':'));
  let sep = null;
  if (ankiHeader.length) {
    format = 'anki';
    const s = ankiHeader.find((l) => l.startsWith('#separator:'));
    if (s) sep = { tab: '\t', comma: ',', semicolon: ';', pipe: '|', space: ' ' }[s.split(':')[1].trim().toLowerCase()] || '\t';
    lines = lines.filter((l) => !l.startsWith('#'));
  }
  lines = lines.map((l) => l.trim()).filter(Boolean);

  // Markdown table
  if (lines.length >= 2 && lines.every((l) => l.startsWith('|'))) {
    format = 'markdown';
    const cells = lines.filter((l) => !/^\|[\s:|-]+\|?$/.test(l)).map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => unmark(c.trim())));
    const header = /^(word|palabra|front|term|spanish|español|sign|gloss)$/i.test(cells[0]?.[0] || '');
    return finish(cells.slice(header ? 1 : 0), format);
  }
  // Markdown / bulleted list
  if (lines.some((l) => /^([-*+]|\d+[.)])\s+/.test(l))) {
    format = format === 'anki' ? format : 'markdown';
    lines = lines.map((l) => l.replace(/^([-*+]|\d+[.)])\s+/, ''));
  }
  sep ||= guessSeparator(lines);
  if (sep === '\t' && format === 'list') format = 'tsv';
  if ((sep === ',' || sep === ';') && format === 'list') format = 'csv';
  const cells = lines.map((l) => (!sep ? [l] : sep === ',' || sep === ';' || sep === '\t' ? splitCsv(l, sep) : splitOnce(l, sep)));
  const header = /^(word|palabra|front|term|spanish|español|sign|gloss)$/i.test(cells[0]?.[0] || '');
  return finish(cells.slice(header ? 1 : 0), format);
}

const splitOnce = (l, sep) => {
  const i = l.indexOf(sep);
  return i < 0 ? [l] : [l.slice(0, i), l.slice(i + sep.length)];
};

function finish(cells, format) {
  const rows = cells
    .map((c) => c.map((x) => unmark(stripHtml(x))))
    .filter((c) => c[0])
    .map(([front, back = '', ...rest]) => ({ front, back, extra: rest.filter(Boolean).join(' · ') }));
  return { rows, format, skipped: rows.filter((r) => !r.back).length };
}
