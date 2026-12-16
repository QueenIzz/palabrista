// Builds the bundled word lists in data/ from the downloaded source files (see data/README.md).
//   node scripts/build-wordlists.mjs <frequency.csv> <signdata.csv>
// frequency.csv: github.com/doozan/spanish_data (lemmas from the OpenSubtitles counts of
//   github.com/hermitdave/FrequencyWords). signdata.csv: ASL-LEX 2.0 (osf.io/zpha4).
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const [esPath, aslPath] = process.argv.slice(2);
const out = new URL('../data/', import.meta.url);
const TOP = 10000;
const MIN_FORM = 20;

// A tiny CSV reader (quoted fields, no embedded newlines in these files).
function parseCsv(text) {
  const lines = text.replace(/^﻿/, '').replace(/\r/g, '').split('\n').filter(Boolean);
  const split = (l) => {
    const cells = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) {
        if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { cells.push(cur); cur = ''; } else cur += c;
    }
    cells.push(cur);
    return cells;
  };
  const head = split(lines[0]);
  return lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [head[i], v])));
}

async function spanish() {
  const rows = parseCsv(await readFile(esPath, 'utf8'));
  const counts = new Map();
  const forms = new Map(); // form → [lemma, count] (the lemma the form is most often)
  for (const r of rows) {
    const lemma = r.spanish.trim().toLowerCase();
    const flags = r.flags || '';
    // names, English words, abbreviations and typos are flagged NOUSAGE; "a" is the one real word among them
    if ((flags.includes('NOUSAGE') && lemma !== 'a') || ['prop', 'letter'].includes(r.pos)) continue;
    if (!/^[a-záéíóúüñ]+(?:[ -][a-záéíóúüñ]+)*$/.test(lemma)) continue;
    if (lemma.length === 1 && !'aeouy'.includes(lemma)) continue; // stray letters ("r")
    counts.set(lemma, (counts.get(lemma) || 0) + Number(r.count));
    for (const part of (r.usage || '').split('|')) {
      const [n, form] = part.split(':');
      if (!form || Number(n) < MIN_FORM || form === lemma || !/^[a-záéíóúüñ]+$/.test(form)) continue;
      const prev = forms.get(form);
      if (!prev || prev[1] < Number(n)) forms.set(form, [lemma, Number(n)]);
    }
  }
  const words = [...counts].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([w]) => w);
  const kept = new Set(words);
  const table = {};
  for (const [form, [lemma]] of forms) if (kept.has(lemma) && !kept.has(form)) table[form] = lemma;
  // The source files the article "la/las" under the pronoun; for a learner it's "el".
  Object.assign(table, { la: 'el', las: 'el', una: 'uno', unos: 'uno', unas: 'uno' });
  const credit = 'Spanish frequency: doozan/spanish_data (lemmas) from hermitdave/FrequencyWords (OpenSubtitles 2018), CC BY-SA. Personal use.';
  await mkdir(new URL('es/', out), { recursive: true });
  await writeFile(new URL('es/frequency.json', out), JSON.stringify({ name: 'Everyday Spanish (subtitles)', credit, words }));
  await writeFile(new URL('es/forms.json', out), JSON.stringify({ credit, forms: table }));
  console.log(`es: ${words.length} lemmas, ${Object.keys(table).length} forms`);
}

async function asl() {
  const rows = parseCsv(await readFile(aslPath, 'utf8'));
  const best = new Map();
  for (const r of rows) {
    const f = Number(r['SignFrequency(M)']);
    if (!Number.isFinite(f)) continue;
    // "want_2" → "want", "look_at" → "look-at", "I_love_you" → "i-love-you": the app's gloss style, lower-cased
    const gloss = r.LemmaID.toLowerCase().replace(/_\d+$/, '').replace(/_/g, '-');
    if (!best.has(gloss) || best.get(gloss) < f) best.set(gloss, f);
  }
  const words = [...best].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  const credit = 'ASL-LEX 2.0 (Sehyr, Caselli, Cohen-Goldberg & Emmorey 2021), subjective frequency from deaf signers, CC BY 4.0. Personal use.';
  await mkdir(new URL('asl/', out), { recursive: true });
  await writeFile(new URL('asl/frequency.json', out), JSON.stringify({ name: 'Common ASL signs (ASL-LEX)', credit, ranked: 'rating', words }));
  console.log(`asl: ${words.length} signs`);
}

if (esPath) await spanish();
if (aslPath) await asl();
