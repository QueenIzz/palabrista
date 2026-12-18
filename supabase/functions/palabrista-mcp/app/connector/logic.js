// The AI assistant connector's tools (supabase/functions/palabrista-mcp): the assistant reads her
// words, fills in example sentences, grammar notes and pictures, fixes words filed under the wrong
// base word, corrects her diario into Mistake cards, and saves her level from Find my level.
// DOM-free, so the tests run it against a fake database.
//
// `db` is what the function gives it (index.ts recordsDb):
//   list(prefix)              → [{ key, value, mtime (ISO), deleted }] (live rows only)
//   get(key)                  → that row or null
//   put(key, value, expect, deleted, mtime) → true when written; `expect` is the mtime it was read
//                               at (null = must not exist yet). false = someone changed it first.
//
// Fields Claude owns on a word record (her own `notes`, `meaning` and `pos` are never overwritten,
// only filled when empty):
//   examples: [{ text, en, form }]   `form` is the word as it is written in `text` (highlighted)
//   grammar:  short notes (gender, irregular forms, set phrases)
//   image:    { url, thumb, credit, page }  nouns only; shown instead of English on Recall cards
//   filledAt: when Claude last filled it

import { fold, tokenize } from '../model/text.js';
import { newSchedule } from '../model/fsrs.js';
import { newId } from '../data/keys.js';

export class ToolError extends Error {}

const WORD_KINDS = new Set(['recognize', 'produce', 'sign-recognize', 'sign-produce']);
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const nowIso = (after) => new Date(Math.max(Date.now(), after ? Date.parse(after) + 1 : 0)).toISOString();
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const SKILLS = ['listening', 'reading', 'speaking', 'writing'];
const str = (x, max = 2000) => (typeof x === 'string' ? x.trim().slice(0, max) : '');

export const INSTRUCTIONS = `Palabrista is one person's language-learning app (Spanish and ASL so far). These tools read and change her real words.

What a word is: a base word (lemma) she is learning, with her meaning, her notes, and review cards. She meets words in videos and books; "met_as" lists the exact forms and sentences she saved.

Filling words (fill_words), the main job:
- Find words to fill with list_words (which: "needs_fill"). Do them in batches of 10-20.
- examples: exactly 3 short, natural sentences a native speaker would say (at most ~12 words), everyday topics, intermediate level. Each has "text", an English "en", and "form": the word exactly as written in that sentence.
- Verbs: the FIRST example uses the form she met (the first entry in met_as, if any); the other two use other common forms (another person or tense), so she sees the pattern. Other words: three different everyday uses.
- grammar: one or two short lines, only what helps: gender and article for nouns (el/la), irregular or stem-changing forms for verbs, a common set phrase. No grammar lecture.
- image: only for concrete, picturable nouns (perro, cuchara, playa), never for verbs, adjectives or abstract nouns. Use find_images, pick a clear photo of the thing itself, and pass its url, thumb, credit and page. If nothing clear comes up, leave it out.
- Fill meaning or pos only when they are empty (her own are never replaced).
- Sign languages (ASL): skip examples and images; grammar notes only if truly useful.

Fixing words (refile_word): when a word is filed under an inflected form or a misspelling (e.g. "tienes" instead of "tener", "esta" for "estar"), move it to the right base word. Its cards and saved sentences move along, duplicate cards are merged, and the form is remembered so it files right next time. Say what you moved and why. Ask her before refiling anything you are unsure about (e.g. "esta" the demonstrative vs "está" from estar).

Correcting her diario (get_diario, then save_corrections), when she asks you to "correct today's diario" or similar:
- get_diario gives the entry (today's or the latest by default; pass entry_id for another one from "recent").
- First show her a rewrite the way a native speaker would say it, keeping her meaning and level.
- She has no Spanish keyboard: never count missing or wrong accents or ñ as mistakes (but write them correctly yourself).
- Save each real mistake (not style choices) with save_corrections: wrong (what she wrote), right (the fix), why (the rule in one short English sentence), and word: the base word it is about (e.g. "estar" for soy→estoy aburrida). Each becomes a Mistake card on that word.
- Then tell her in a line how many you saved; they show in the app at its next sync.

Finding her level (save_level), when she asks you to place her or "find my level": talk with her in the language about everyday things, a few turns, harder as it goes; ask what she can read, watch and say. Then save one CEFR level (A1-C2) per skill she showed (listening, reading, speaking, writing), a two-line summary, and the next thing to work on. Say what you saved.

Manners: after a batch, say in a line or two what you filled or fixed. Never delete her words, cards, notes or diario.`

const TOOLS = [
  {
    name: 'get_overview',
    title: 'Overview',
    description: 'Her languages and, for each, how many words there are, how many have cards, and how many still need filling (no example sentences yet).',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'list_words',
    title: 'List words',
    description: 'Her words in one language, newest first, with meaning, notes, grammar, examples, picture, cards and the forms/sentences she met them in. which: "needs_fill" (has cards, no examples yet), "carded" (has cards), "all".',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string', description: 'Language id from get_overview, e.g. "es".' },
        which: { type: 'string', enum: ['needs_fill', 'carded', 'all'], default: 'needs_fill' },
        search: { type: 'string', description: 'Only words whose base word or meaning contains this.' },
        limit: { type: 'number', default: 20, description: 'At most 100.' },
        offset: { type: 'number', default: 0 },
      },
      required: ['lang'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'fill_words',
    title: 'Fill words',
    description: 'Add example sentences, grammar notes and (nouns only) a picture to words. Fills meaning/pos only where empty. Fields left out are kept as they are.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        words: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              lemma: { type: 'string' },
              examples: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, en: { type: 'string' }, form: { type: 'string' } }, required: ['text', 'en', 'form'] } },
              grammar: { type: 'string' },
              meaning: { type: 'string', description: 'Only used if the word has no meaning yet.' },
              pos: { type: 'string', description: 'Kind of word, e.g. "verb, -er, irregular" or "noun, m.". Only used if empty.' },
              image: { type: 'object', properties: { url: { type: 'string' }, thumb: { type: 'string' }, credit: { type: 'string' }, page: { type: 'string' } }, required: ['url'] },
              remove_image: { type: 'boolean' },
            },
            required: ['lemma'],
          },
        },
      },
      required: ['lang', 'words'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'find_images',
    title: 'Find pictures',
    description: 'Search Wikimedia Commons for freely licensed photos of a thing (search in English for better results, e.g. "spoon", "beach"). Returns url, thumb, credit and page for each.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number', default: 6 } }, required: ['query'] },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'refile_word',
    title: 'Refile a word',
    description: 'Move a word filed under the wrong base word (an inflected form or misspelling) to the right one: its cards and saved sentences move, duplicate cards are merged (the one with more reviews stays), her meaning/notes are kept, and the form is remembered for next time.',
    inputSchema: {
      type: 'object',
      properties: { lang: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, reason: { type: 'string' } },
      required: ['lang', 'from', 'to'],
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  {
    name: 'get_diario',
    title: 'Read a diario entry',
    description: 'One diario entry: its text, the prompt she wrote to, the words she is learning that it uses, and corrections already saved. Defaults to the latest entry. Also lists her recent entries (entry_id, date, first words).',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string', description: 'Language id from get_overview, e.g. "es".' },
        entry_id: { type: 'string', description: 'An entry from "recent". Leave out for the latest.' },
        date: { type: 'string', description: 'Or a day, YYYY-MM-DD: the latest entry written that day.' },
      },
      required: ['lang'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'save_corrections',
    title: 'Save diario corrections',
    description: 'Save the real mistakes in a diario entry. Each becomes a Mistake on its word, with a card to practise the fix. A mistake already saved for the entry (same wrong and right) is skipped.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        entry_id: { type: 'string', description: 'From get_diario.' },
        mistakes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              wrong: { type: 'string', description: 'What she wrote.' },
              right: { type: 'string', description: 'The fix.' },
              why: { type: 'string', description: 'The rule, one short English sentence.' },
              word: { type: 'string', description: 'The base word the mistake is about, e.g. "estar".' },
            },
            required: ['wrong', 'right'],
          },
        },
      },
      required: ['lang', 'entry_id', 'mistakes'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: 'save_level',
    title: 'Save her level',
    description: 'Save her CEFR level per skill (A1-C2) after a placement chat, with a short summary and the next thing to work on. Skills left out keep their level.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        levels: { type: 'object', properties: Object.fromEntries(SKILLS.map((k) => [k, { type: 'string', enum: LEVELS }])) },
        summary: { type: 'string', description: 'Two lines: where she is.' },
        next: { type: 'string', description: 'The next thing to work on.' },
      },
      required: ['lang', 'levels'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

/* ── reading ─────────────────────────────────────────────────────────────────────────────── */

async function loadLang(db, lang) {
  const l = await db.get(`lang:${lang}`);
  if (!l || l.deleted || !l.value) throw new ToolError(`No language "${lang}". get_overview lists them.`);
  return l.value;
}

async function wordData(db, lang) {
  const [words, cards, caps] = await Promise.all([db.list(`word:${lang}:`), db.list('card:'), db.list('capture:')]);
  const cardsBy = new Map();
  for (const c of cards) {
    if (!c.value || c.value.lang !== lang || !c.value.wordKey) continue;
    if (!cardsBy.has(c.value.wordKey)) cardsBy.set(c.value.wordKey, []);
    cardsBy.get(c.value.wordKey).push(c.value);
  }
  const capsBy = new Map();
  for (const c of caps) {
    const v = c.value;
    if (!v || v.lang !== lang || v.arrived || !v.lemma) continue;
    if (!capsBy.has(v.lemma)) capsBy.set(v.lemma, []);
    capsBy.get(v.lemma).push(v);
  }
  return { words, cardsBy, capsBy };
}

const describe = (row, cardsBy, capsBy) => {
  const w = row.value;
  const cards = cardsBy.get(row.key) || [];
  const caps = (capsBy.get(w.lemma) || []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  return {
    lemma: w.lemma,
    meaning: w.meaning || '',
    pos: w.pos || '',
    her_notes: w.notes || '',
    grammar: w.grammar || '',
    examples: w.examples || [],
    image: w.image || null,
    known: w.stageOverride === 4 || !!w.knownAt,
    cards: cards.map((c) => ({ kind: c.kind, reviews: c.fsrs?.reps || 0, state: c.fsrs?.state || 'new', paused: !!c.suspended })),
    met_as: caps.slice(0, 4).map((c) => ({ form: c.text || '', sentence: c.sentence || '' })),
    added: w.createdAt ? new Date(w.createdAt).toISOString().slice(0, 10) : '',
  };
};

async function getOverview(db) {
  const langs = (await db.list('lang:')).map((r) => r.value).filter(Boolean).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const out = [];
  for (const l of langs) {
    const { words, cardsBy } = await wordData(db, l.id);
    const carded = words.filter((r) => cardsBy.has(r.key));
    out.push({
      id: l.id, name: l.name, signed: !!l.signed,
      words: words.length,
      with_cards: carded.length,
      need_filling: carded.filter((r) => !r.value?.examples?.length).length,
      no_meaning: words.filter((r) => !r.value?.meaning).length,
    });
  }
  return { languages: out };
}

async function listWords(db, args) {
  const lang = str(args.lang, 40);
  await loadLang(db, lang);
  const { words, cardsBy, capsBy } = await wordData(db, lang);
  const which = args.which || 'needs_fill';
  const search = fold(str(args.search, 100));
  const limit = Math.max(1, Math.min(100, Number(args.limit) || 20));
  const offset = Math.max(0, Number(args.offset) || 0);
  const picked = words
    .filter((r) => r.value)
    .filter((r) => which === 'all' || (cardsBy.has(r.key) && (which === 'carded' || !r.value.examples?.length)))
    .filter((r) => !search || r.value.lemma.includes(search) || (r.value.meaning || '').toLowerCase().includes(search))
    .sort((a, b) => (b.value.createdAt || 0) - (a.value.createdAt || 0));
  return {
    total: picked.length,
    offset,
    words: picked.slice(offset, offset + limit).map((r) => describe(r, cardsBy, capsBy)),
    more: offset + limit < picked.length,
  };
}

/* ── writing ─────────────────────────────────────────────────────────────────────────────── */

/** Read, change, write back only if nobody changed it meanwhile; a few tries. */
async function update(db, key, change) {
  for (let i = 0; i < 4; i++) {
    const row = await db.get(key);
    const live = row && !row.deleted ? row.value : null;
    const next = change(live);
    if (next === undefined) return live;
    if (await db.put(key, next, row ? row.mtime : null, false, nowIso(row?.mtime))) return next;
  }
  throw new ToolError(`"${key}" kept changing while saving; try again in a moment.`);
}

async function remove(db, key) {
  for (let i = 0; i < 4; i++) {
    const row = await db.get(key);
    if (!row || row.deleted) return;
    if (await db.put(key, null, row.mtime, true, nowIso(row.mtime))) return;
  }
  throw new ToolError(`Couldn't remove "${key}"; try again.`);
}

function cleanExamples(list, lemma) {
  if (!Array.isArray(list)) throw new ToolError(`examples for "${lemma}" must be a list.`);
  const out = list.slice(0, 5).map((e) => ({ text: str(e?.text, 300), en: str(e?.en, 300), form: str(e?.form, 60) })).filter((e) => e.text);
  for (const e of out) {
    if (e.form && !e.text.toLocaleLowerCase('es').includes(e.form.toLocaleLowerCase('es'))) throw new ToolError(`"${lemma}": form "${e.form}" isn't in the sentence "${e.text}". "form" must be written exactly as in the sentence.`);
  }
  return out;
}

function cleanImage(img, lemma) {
  const url = str(img?.url, 1000);
  if (!/^https:\/\//.test(url)) throw new ToolError(`"${lemma}": the picture needs an https url.`);
  const thumb = str(img.thumb, 1000);
  return { url, thumb: /^https:\/\//.test(thumb) ? thumb : url, credit: str(img.credit, 300), page: str(img.page, 1000) };
}

async function fillWords(db, args) {
  const lang = str(args.lang, 40);
  const l = await loadLang(db, lang);
  if (!Array.isArray(args.words) || !args.words.length) throw new ToolError('words is empty.');
  if (args.words.length > 50) throw new ToolError('At most 50 words at a time.');
  const done = [];
  const missing = [];
  for (const item of args.words) {
    const lemma = fold(str(item?.lemma, 100));
    if (!lemma) continue;
    // check everything before writing anything for this word
    const examples = item.examples !== undefined ? cleanExamples(item.examples, lemma) : undefined;
    const image = item.image ? cleanImage(item.image, lemma) : undefined;
    if (l.signed && image) throw new ToolError('Pictures are for spoken-language nouns only.');
    const changed = [];
    const saved = await update(db, `word:${lang}:${lemma}`, (w) => {
      if (!w) return undefined;
      const next = { ...w };
      changed.length = 0;
      if (examples) (next.examples = examples), changed.push(`${examples.length} examples`);
      if (item.grammar !== undefined) (next.grammar = str(item.grammar, 600)), changed.push('grammar');
      if (image) (next.image = image), changed.push('picture');
      if (item.remove_image && w.image) (next.image = null), changed.push('picture removed');
      if (str(item.meaning, 300) && !w.meaning) (next.meaning = str(item.meaning, 300)), changed.push('meaning');
      if (str(item.pos, 80) && !w.pos) (next.pos = str(item.pos, 80)), changed.push('kind of word');
      if (!changed.length) return undefined;
      next.filledAt = Date.now();
      return next;
    });
    if (!saved) missing.push(lemma);
    else done.push({ lemma, changed: changed.join(', ') || 'nothing new' });
  }
  return { filled: done, not_found: missing.length ? missing : undefined, note: missing.length ? 'Words not found were skipped: check the spelling with list_words.' : undefined };
}

async function refileWord(db, args) {
  const lang = str(args.lang, 40);
  await loadLang(db, lang);
  const from = fold(str(args.from, 100));
  const to = fold(str(args.to, 100));
  if (!from || !to || from === to) throw new ToolError('from and to must be two different words.');
  const fromKey = `word:${lang}:${from}`;
  const toKey = `word:${lang}:${to}`;
  const src = await db.get(fromKey);
  if (!src || src.deleted || !src.value) throw new ToolError(`No word "${from}" in ${lang}.`);
  const w = src.value;

  // 1. the right word: create it, or fill its empty fields from the old one
  const KEEP = ['meaning', 'pos', 'notes', 'grammar', 'examples', 'image', 'usedAt', 'stageOverride', 'knownAt'];
  await update(db, toKey, (t) => {
    if (!t) return { ...w, lemma: to, createdAt: w.createdAt || Date.now() };
    const next = { ...t };
    let any = false;
    for (const k of KEEP) {
      const empty = next[k] == null || next[k] === '' || (Array.isArray(next[k]) && !next[k].length);
      if (empty && w[k] != null && w[k] !== '') (next[k] = w[k]), (any = true);
    }
    if (w.notes && t.notes && !t.notes.includes(w.notes)) (next.notes = `${t.notes}\n${w.notes}`), (any = true);
    if ((w.createdAt || Infinity) < (t.createdAt || Infinity)) (next.createdAt = w.createdAt), (any = true);
    return any ? next : undefined;
  });

  // 2. cards: move, and merge a word card that the right word already has
  const cards = (await db.list('card:')).filter((r) => r.value && r.value.lang === lang);
  const there = new Map(cards.filter((r) => r.value.wordKey === toKey && WORD_KINDS.has(r.value.kind)).map((r) => [r.value.kind, r]));
  let moved = 0;
  let merged = 0;
  for (const r of cards.filter((x) => x.value.wordKey === fromKey)) {
    const dup = WORD_KINDS.has(r.value.kind) ? there.get(r.value.kind) : null;
    if (dup) {
      const keepMine = (r.value.fsrs?.reps || 0) > (dup.value.fsrs?.reps || 0);
      await remove(db, keepMine ? dup.key : r.key);
      merged++;
      if (!keepMine) continue;
    }
    await update(db, r.key, (c) => (c ? { ...c, wordKey: toKey } : undefined));
    moved++;
  }

  // 3. saved sentences
  let sentences = 0;
  for (const r of await db.list('capture:')) {
    if (r.value?.lang !== lang || r.value.lemma !== from) continue;
    await update(db, r.key, (c) => (c ? { ...c, lemma: to } : undefined));
    sentences++;
  }

  // 4. remember the form, so the next capture of it files under the right word
  await update(db, `lemmafix:${lang}:${from}`, (f) => (f?.lemma === to ? undefined : { lang, form: from, lemma: to }));

  // 5. the wrong word goes
  await remove(db, fromKey);
  return { refiled: `${from} → ${to}`, cards_moved: moved, duplicate_cards_merged: merged, sentences_moved: sentences, reason: str(args.reason, 300) || undefined };
}

/* ── pictures ─────────────────────────────────────────────────────────────────────────────── */

const plain = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

async function findImages(args, fetchFn) {
  const query = str(args.query, 100);
  if (!query) throw new ToolError('query is empty.');
  const limit = Math.max(1, Math.min(12, Number(args.limit) || 6));
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  Object.entries({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6',
    gsrlimit: String(limit), prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '480',
  }).forEach(([k, v]) => u.searchParams.set(k, v));
  const res = await fetchFn(u, { headers: { 'user-agent': 'palabrista-connector/1.0' } });
  if (!res.ok) throw new ToolError(`Wikimedia Commons answered ${res.status}; try again.`);
  const data = await res.json();
  const pages = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  return {
    images: pages.map((p) => {
      const ii = p.imageinfo?.[0] || {};
      const m = ii.extmetadata || {};
      return {
        title: p.title.replace(/^File:/, ''),
        description: plain(m.ImageDescription?.value).slice(0, 160),
        url: ii.url, thumb: ii.thumburl || ii.url, page: ii.descriptionurl,
        credit: [plain(m.Artist?.value), plain(m.LicenseShortName?.value)].filter(Boolean).join(', ').slice(0, 200),
      };
    }).filter((x) => x.url),
  };
}

/* ── diario and level ───────────────────────────────────────────────────────────────────── */

const day = (ms) => new Date(ms).toISOString().slice(0, 10);

async function getDiario(db, args) {
  const lang = str(args.lang, 20);
  await loadLang(db, lang);
  const entries = (await db.list('entry:')).map((r) => r.value).filter((e) => e && e.lang === lang && str(e.text, 1)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (!entries.length) throw new ToolError('She has no diario entries in this language yet.');
  let e = entries[0];
  if (args.entry_id) e = entries.find((x) => x.id === str(args.entry_id, 80)) || null;
  else if (args.date) e = entries.find((x) => day(x.createdAt || 0) === str(args.date, 10)) || null;
  if (!e) throw new ToolError('No entry like that. "recent" in get_diario lists them.');
  const { words, cardsBy } = await wordData(db, lang);
  const learning = new Map(words.filter((r) => r.value && cardsBy.has(r.key) && !r.value.knownAt).map((r) => [fold(r.value.lemma), r.value.lemma]));
  const used = [...new Set(tokenize(e.text).map((t) => fold(t.text)))].filter((t) => learning.has(t)).map((t) => learning.get(t));
  const saved = (await db.list('mistake:')).map((r) => r.value).filter((m) => m && m.entryId === e.id);
  return {
    entry_id: e.id,
    written: day(e.createdAt || 0),
    prompt: e.prompt || '',
    text: e.text,
    learning_words_used: used,
    corrections_saved: saved.map((m) => ({ wrong: m.wrong, right: m.right, why: m.why || '' })),
    recent: entries.slice(0, 10).map((x) => ({ entry_id: x.id, date: day(x.createdAt || 0), start: x.text.slice(0, 60) })),
  };
}

async function saveCorrections(db, args) {
  const lang = str(args.lang, 20);
  await loadLang(db, lang);
  const entryId = str(args.entry_id, 80);
  const entry = await db.get(`entry:${entryId}`);
  if (!entry?.value || entry.deleted || entry.value.lang !== lang) throw new ToolError('No diario entry with that entry_id. Use get_diario first.');
  const list = Array.isArray(args.mistakes) ? args.mistakes : [];
  if (!list.length) throw new ToolError('mistakes is empty: pass each real mistake as { wrong, right, why, word }.');
  const have = new Set((await db.list('mistake:')).map((r) => r.value).filter((m) => m && m.entryId === entryId).map((m) => `${fold(m.wrong)}|${fold(m.right)}`));
  const now = Date.now();
  let saved = 0, skipped = 0;
  for (const m of list.slice(0, 40)) {
    const wrong = str(m?.wrong, 300), right = str(m?.right, 300);
    if (!wrong || !right || have.has(`${fold(wrong)}|${fold(right)}`)) { skipped++; continue; }
    have.add(`${fold(wrong)}|${fold(right)}`);
    const id = newId(now + saved);
    const lemma = str(m?.word, 60) ? fold(str(m.word, 60)) : undefined;
    await update(db, `mistake:${id}`, () => ({ id, lang, wrong, right, why: str(m?.why, 300), ...(lemma ? { lemma } : {}), where: 'Diario', entryId, via: 'connector', carded: true, createdAt: now }));
    const cid = `fix-${id}`;
    await update(db, `card:${cid}`, (c) => c || { id: cid, lang, kind: 'fix', wordKey: lemma ? `word:${lang}:${lemma}` : null, captureId: null, mistakeId: id, fsrs: newSchedule(now), suspended: false, createdAt: now });
    saved++;
  }
  await update(db, `entry:${entryId}`, (e) => e && { ...e, correctedAt: now });
  return { saved, skipped, note: saved ? 'They show in the app, on each word and as Mistake cards, at its next sync.' : 'Nothing new to save.' };
}

async function saveLevel(db, args) {
  const lang = str(args.lang, 20);
  await loadLang(db, lang);
  const levels = {};
  for (const k of SKILLS) {
    const v = str(args.levels?.[k], 2).toUpperCase();
    if (v && !LEVELS.includes(v)) throw new ToolError(`${k}: "${args.levels[k]}" is not a level. Use one of ${LEVELS.join(', ')}.`);
    if (v) levels[k] = v;
  }
  if (!Object.keys(levels).length) throw new ToolError('levels is empty: give at least one of listening, reading, speaking, writing.');
  const now = Date.now();
  const next = await update(db, `lang:${lang}`, (l) => ({ ...l, levels: { ...(l?.levels || {}), ...levels }, placement: { summary: str(args.summary, 600), next: str(args.next, 300) ? [str(args.next, 300)] : [], at: now, via: 'connector' } }));
  return { levels: next.levels, note: 'Saved; it shows on Goals at the next sync.' };
}

/* ── MCP plumbing ─────────────────────────────────────────────────────────────────────────── */

export async function callTool(db, name, args = {}, { fetchFn = globalThis.fetch } = {}) {
  switch (name) {
    case 'get_overview': return getOverview(db);
    case 'list_words': return listWords(db, args);
    case 'fill_words': return fillWords(db, args);
    case 'find_images': return findImages(args, fetchFn);
    case 'refile_word': return refileWord(db, args);
    case 'get_diario': return getDiario(db, args);
    case 'save_corrections': return saveCorrections(db, args);
    case 'save_level': return saveLevel(db, args);
    default: throw new ToolError(`No tool "${name}".`);
  }
}

export async function handleRpc(msg, call) {
  if (!msg || typeof msg !== 'object' || msg.id === undefined || msg.id === null) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id: msg.id, result });
  const params = msg.params ?? {};
  switch (msg.method) {
    case 'initialize': {
      const asked = String(params.protocolVersion ?? '');
      return ok({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'palabrista', title: 'Palabrista', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call':
      try {
        const out = await call(String(params.name ?? ''), params.arguments ?? {});
        return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }] });
      } catch (e) {
        if (!(e instanceof ToolError)) console.error('palabrista-mcp tool failed', e);
        const text = e instanceof ToolError ? e.message : 'Palabrista could not do that just now. Try again in a moment, and check with list_words what was saved.';
        return ok({ content: [{ type: 'text', text }], isError: true });
      }
    default:
      return { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not found: ${String(msg.method)}` } };
  }
}
