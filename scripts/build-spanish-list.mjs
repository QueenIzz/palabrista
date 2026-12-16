// Builds our own Spanish word list (data/es/frequency.json and forms.json) from three corpora,
// so no single one skews it: what people say (subtitles), what news writes, and Wikipedia.
//   node scripts/build-spanish-list.mjs <dir>
// <dir> holds (see data/README.md for where each comes from):
//   subs.txt    hermitdave/FrequencyWords, OpenSubtitles 2018, es_50k.txt ("form count")
//   news.txt    Leipzig Corpora Collection, spa_news_2023_300K-words.txt ("id\tform\tcount")
//   wiki.txt    IlyaSemenov/wikipedia-word-frequency, eswiki-2022-08-29.txt ("form count")
//   doozan.csv  doozan/spanish_data frequency.csv: which base word each form belongs to
// Also writes <dir>/review.tsv: the top 3,000 with each corpus's rank and any flags, to read by eye.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir = process.argv[2];
const out = new URL('../data/es/', import.meta.url);
const TOP = 10000;
const WORD = /^[a-záéíóúüñ]+$/;

// Small words stay themselves (her rule): the source files "su" under suyo, "la" under él/ella,
// "eso" under ése. These are what a learner looks up.
const SELF = 'el la lo los las un una unos unas su sus mi mis tu tus me te se nos os le les eso esto esa esta ese este esos esas estos estas aquel aquella aquello aquellos aquellas al del mí ti sí'.split(' ');
// Old accented spellings (ése, éste, aquél, sólo) are written without the accent now.
const OLD = { 'ése': 'ese', 'éste': 'este', 'aquél': 'aquel', 'ésa': 'esa', 'ésta': 'esta', 'aquélla': 'aquella', 'sólo': 'solo' };
// Noise that is common on screen but isn't vocabulary.
// Read by eye: names, acronyms and English that slip through, and vosotros (she learns Latin
// American Spanish: no vosotros forms anywhere in the app).
const DROP = new Set('timar vos top aforar profundar rock maría jesús tony charles ramón ia adn to do man tour junior pro mas vosotros vuestro os'.split(' '));
// Forms the source files as their own word.
const FOLD = { 'mía': 'mío', 'tuya': 'tuyo', 'suya': 'suyo', 'francesa': 'francés', autos: 'auto', videos: 'video', rica: 'rico', buena: 'bueno', cuarta: 'cuarto', damas: 'dama', mama: 'mamá', quinta: 'quinto', ocupada: 'ocupado', pantalones: 'pantalón' };
const NOISE = new Set('ja jaja jajaja je ah oh eh uh mm mmm hmm hm ay uy bla oye_ ey ehh ahh ohh ok okay wow guau sr sra dr st mr ms cc km etc ee uu vs ii iii iv vi vii viii ix xi xii xiii xiv xv xvi xvii xviii xix xx xxi'.split(' '));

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

// 1. Which base word each form belongs to, and what each base word is (pos, flags).
const rows = parseCsv(await readFile(join(dir, 'doozan.csv'), 'utf8'));
const info = new Map(); // lemma → { pos, junk }
const formOf = new Map(); // form → [lemma, n]
for (const r of rows) {
  let lemma = r.spanish.trim().toLowerCase();
  lemma = OLD[lemma] || lemma;
  const junk = ((r.flags || '').includes('NOUSAGE') && lemma !== 'a') || ['prop', 'letter'].includes(r.pos);
  const was = info.get(lemma);
  if (!was || (was.junk && !junk)) info.set(lemma, { pos: r.pos, junk });
  if (junk) continue;
  for (const part of (r.usage || '').split('|')) {
    const [n, form] = part.split(':');
    if (!form || !WORD.test(form)) continue;
    const prev = formOf.get(form);
    if (!prev || prev[1] < Number(n)) formOf.set(form, [lemma, Number(n)]);
  }
}
for (const w of SELF) formOf.set(w, [w, Infinity]);
const lemmaOf = (form) => { const l = OLD[form] || formOf.get(form)?.[0] || form; return FOLD[l] || l; };

// 2. Each corpus, folded to base words. News is case-sensitive: a word written with a capital
// most of the time is a name.
async function corpus(file, parse) {
  const forms = new Map();
  const caps = new Map();
  for (const line of (await readFile(join(dir, file), 'utf8')).split('\n')) {
    const p = parse(line);
    if (!p) continue;
    const [raw, n] = p;
    const f = raw.toLowerCase();
    if (!WORD.test(f) || !n) continue;
    forms.set(f, (forms.get(f) || 0) + n);
    if (raw !== f) caps.set(f, (caps.get(f) || 0) + n);
  }
  const lemmas = new Map();
  let total = 0;
  for (const [f, n] of forms) {
    const l = lemmaOf(f);
    lemmas.set(l, (lemmas.get(l) || 0) + n);
    total += n;
  }
  const perM = new Map([...lemmas].map(([l, n]) => [l, (n / total) * 1e6]));
  const rank = new Map([...lemmas].sort((a, b) => b[1] - a[1]).map(([l], i) => [l, i + 1]));
  return { perM, rank, forms, caps };
}
const space = (line) => { const m = line.trim().match(/^(\S+)\s+(\d+)$/); return m && [m[1], Number(m[2])]; };
const subs = await corpus('subs.txt', space);
const wiki = await corpus('wiki.txt', space);
const news = await corpus('news.txt', (line) => { const c = line.split('\t'); return c.length >= 3 && [c[1], Number(c[2])]; });

// Names: capitalised in most of their news uses (counted over the forms of the base word).
const capAll = new Map();
for (const [f, n] of news.forms) {
  const l = lemmaOf(f);
  const [a, c] = capAll.get(l) || [0, 0];
  capAll.set(l, [a + n, c + (news.caps.get(f) || 0)]);
}
const capShare = (lemma) => { const [a, c] = capAll.get(lemma) || [0, 0]; return a ? c / a : 0; };

// 3. Blend: a weighted geometric mean of how often each corpus uses it (per million), leaning on
// speech. A word missing from one corpus sinks, so one-corpus words (TV slang, "municipio") fall.
const EPS = 0.05;
const W = { subs: 0.5, news: 0.3, wiki: 0.2 };
const all = new Set([...subs.perM.keys(), ...news.perM.keys()]);
const scored = [];
for (const l of all) {
  const i = info.get(l);
  if (i?.junk || NOISE.has(l) || DROP.has(l) || (l.length === 1 && !'aeouy'.includes(l))) continue;
  const s = subs.perM.get(l) || 0;
  const n = news.perM.get(l) || 0;
  const w = wiki.perM.get(l) || 0;
  const score = W.subs * Math.log(s + EPS) + W.news * Math.log(n + EPS) + W.wiki * Math.log(w + EPS);
  scored.push({ l, score, s, n, w, pos: i?.pos || '?' });
}
scored.sort((a, b) => b.score - a.score);

const written = new Map();
for (const line of (await readFile(new URL('es-meanings.txt', import.meta.url), 'utf8')).split('\n')) {
  const i = line.indexOf(':');
  if (i > 0) written.set(line.slice(0, i), line.slice(i + 1).trim());
}

// 4. Names and flags for reading by eye.
const words = [];
const review = [];
for (const x of scored) {
  if (words.length >= TOP) break;
  const cap = capShare(x.l);
  if (cap > 0.6 && !info.has(x.l)) continue; // a name, and not a dictionary word
  words.push(x.l);
  if (words.length <= 3000) {
    const flags = [];
    if (cap > 0.6) flags.push('often capitalised');
    if (!info.has(x.l)) flags.push('not in the form table');
    const v = [x.s, x.n, x.w].filter((y) => y > 0);
    if (v.length < 3 || Math.max(...v) / Math.min(...v) > 25) flags.push(x.s > x.n * 5 ? 'mostly spoken' : x.n > x.s * 5 ? 'mostly news' : 'uneven');
    review.push([words.length, x.l, x.pos, written.get(x.l) || '', subs.rank.get(x.l) || '', news.rank.get(x.l) || '', wiki.rank.get(x.l) || '', flags.join('; ')].join('\t'));
  }
}

// The form table for the app's lemmatizer: every form we saw whose base word is in the list.
const kept = new Set(words);
const table = {};
for (const [form, [lemma]] of formOf) if (kept.has(lemma) && form !== lemma && !kept.has(form)) table[form] = lemma;
for (const [old, now] of Object.entries({ ...OLD, ...FOLD })) table[old] = now;

const credit = 'Spanish frequency: our blend of OpenSubtitles 2018 (hermitdave/FrequencyWords, CC BY-SA 4.0), Leipzig news 2023 (CC BY 4.0) and Spanish Wikipedia (IlyaSemenov/wikipedia-word-frequency, MIT); base words from doozan/spanish_data (CC BY-SA). Personal use.';
// Short English meanings for the top 3,000, written by Claude and read by eye (scripts/es-meanings.txt,
// "word:meaning" per line). Her own meaning always wins in the app.
const meanings = {};
for (const [w, m] of written) if (kept.has(w)) meanings[w] = m;
await writeFile(new URL('frequency.json', out), JSON.stringify({ name: 'Everyday Spanish', credit, words, meanings }));
await writeFile(new URL('forms.json', out), JSON.stringify({ forms: table }));
await writeFile(join(dir, 'review.tsv'), ['rank\tword\tpos\tmeaning\tsubs\tnews\twiki\tflags', ...review].join('\n'));
console.log(`${words.length} words, ${Object.keys(table).length} forms; top 3,000 in review.tsv`);
