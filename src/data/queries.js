// What the screens ask of the records, and the actions that change several records at once.
// Pure apart from the store, so the tests run it against the memory store.

import { makeLemmatizer, wordKey, fixesFrom, disambiguateInSentence } from '../model/lemma.js';
import { stageOf, usedInEntry, patternStage } from '../model/stages.js';
import { usedIn, makePattern, patternKey, findPattern, PATTERN_KINDS } from '../model/patterns.js';
import { cardsFromCapture, WORD_KINDS } from '../model/capture.js';
import { review as fsrsReview, newSchedule } from '../model/fsrs.js';
import { normalizeArrival } from '../model/arrival.js';
import { fold } from '../model/text.js';
import { nameFinder } from '../model/names.js';
import { newId } from './keys.js';
import { builtInForms, builtInFrequency, builtInAmbiguous } from './wordlists.js';

const DAY = 86_400_000;
// Easier kinds first: recognizing a word before producing it.
const KINDS_EASY_FIRST = ['recognize', 'sign-recognize', 'pattern-recognize', 'listen', 'cloze', 'produce', 'sign-produce', 'pattern-produce', 'fix'];
// Cards of one word (or one pattern) are siblings: one a day, so one doesn't give the other away.
const sib = (c) => c.wordKey || c.patternKey || null;
const KIND_ORDER = (c) => KINDS_EASY_FIRST.indexOf(c.kind);

// Everything below is computed from the records; cache it until the store changes.
function cached(store, name, fn) {
  const c = (store._cache ||= { rev: -1, v: new Map() });
  if (c.rev !== store.rev) {
    c.rev = store.rev;
    c.v.clear();
  }
  if (!c.v.has(name)) c.v.set(name, fn());
  return c.v.get(name);
}

export const settings = (store) => ({ name: '', newPerDay: 15, newPatternsPerDay: 2, dailyMinutes: 20, ...(store.get('settings') || {}) });

export const langs = (store) => cached(store, 'langs', () => store.list('lang:').sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt)));
export const lang = (store, id) => store.get(`lang:${id}`);

/** Form → lemma for a language: her fixes, then every form she has already filed a capture under. */
export function lemmatizer(store, langId) {
  return cached(store, `lem:${langId}`, () => {
    const l = store.get(`lang:${langId}`);
    const ambig = builtInAmbiguous(l);
    // the bundled form table, then the forms she has filed herself (hers win — except ambiguous
    // homographs like camino/caminar or vino/venir, whose choice stays per-capture!)
    const table = { ...builtInForms(l) };
    for (const c of captures(store, langId)) {
      if (c.text && c.lemma && !/\s/.test(c.text.trim())) {
        const f = fold(c.text);
        if (!ambig[f]) table[f] = c.lemma;
      }
    }
    const known = new Set(store.keys(`word:${langId}:`).map((k) => k.slice(`word:${langId}:`.length)));
    const freq = builtInFrequency(l)?.words;
    let dict = null;
    if (freq?.length) {
      if (!freqWordSets.has(freq)) freqWordSets.set(freq, new Set(freq.map(fold)));
      dict = freqWordSets.get(freq);
    }
    const code = l?.code || langId;
    return makeLemmatizer(table, fixesFrom(store.list(`lemmafix:${langId}:`), langId), { known, lang: code, dict });
  });
}

/**
 * Lemma resolver for entries of `frequencyList(store, langId)`:
 * entries of the bundled list are already base words (so running the suffix guesser on them would
 * falsely collapse unsaved words like `casa` → `caso` or `puerta` → `puerto`). Imported custom
 * lists still pass through the lemmatizer.
 */
export function listLemma(store, langId) {
  const mine = store.get(`freq:${langId}`);
  if (mine?.words?.length) return lemmatizer(store, langId);
  return fold;
}

/** Bundled part-of-speech tag for a lemma, if present in the frequency list (read-only fallback). */
export function bundledPos(store, langId, lemma) {
  return builtInFrequency(store.get(`lang:${langId}`))?.pos?.[fold(lemma)] || '';
}

/** Bundled meaning for a word or curated phrase, if present in the frequency list. */
export function bundledMeaning(store, langId, text) {
  const list = builtInFrequency(store.get(`lang:${langId}`));
  if (!list) return '';
  const k = fold(text);
  if (list.meanings?.[k]) return list.meanings[k];
  const hit = (list.phrases || []).find((p) => fold(p.text) === k);
  return hit?.meaning || '';
}

/** Candidate lemmas `[{ lemma, pos }]` for an ambiguous homograph surface form, or null. */
export function ambiguousOptions(store, langId, form) {
  const f = fold(form);
  if (!f || /\s/.test(f)) return null;
  const opts = builtInAmbiguous(store.get(`lang:${langId}`))?.[f];
  return Array.isArray(opts) && opts.length >= 2 ? opts : null;
}

/**
 * Context-aware lemma suggestion for tapping a single word in a sentence:
 * uses strong preceding cues when `form` is an ambiguous homograph, otherwise the normal lemmatizer.
 */
export function suggestLemmaInContext(store, langId, form, sentence, start) {
  const def = lemmatizer(store, langId)(form);
  const options = ambiguousOptions(store, langId, form);
  if (!options) return { lemma: def, pos: bundledPos(store, langId, def), options: null };
  const picked = disambiguateInSentence(form, sentence, start, options, def);
  return { lemma: picked.lemma, pos: picked.pos, options };
}

/** Folded lemmas hidden from Common Words ("Not useful") for one language. */
export function hiddenWords(store, langId) {
  return cached(store, `hidden:${langId}`, () => new Set(store.list(`wordhide:${langId}:`).map((r) => fold(r.lemma))));
}

/** Hide a word/phrase from Common Words (synced per-word record). */
export function hideWord(store, langId, lemma, now = Date.now()) {
  const f = fold(lemma);
  store.put(`wordhide:${langId}:${f}`, { lang: langId, lemma: f, at: now });
}

/** Restore a hidden word/phrase to Common Words. */
export function unhideWord(store, langId, lemma) {
  store.remove(`wordhide:${langId}:${fold(lemma)}`);
}

/** Record a flagged bundled definition (synced per-word record). */
export function flagMeaning(store, langId, lemma, { meaning = '', note = '', now = Date.now() } = {}) {
  const f = fold(lemma);
  store.put(`wordflag:${langId}:${f}`, { lang: langId, lemma: f, meaning, note: String(note || '').trim(), at: now });
}

/** Remove a flagged-definition record. */
export function unflagMeaning(store, langId, lemma) {
  store.remove(`wordflag:${langId}:${fold(lemma)}`);
}

const nameCache = new WeakMap(); // segments → { lem, isName }
const freqWordSets = new WeakMap(); // bundled freq.words → Set of folded active words (for lemmatizer)
const freqDictSets = new WeakMap(); // bundled freq.words → Set of folded active + retired words (for namesIn)
/**
 * isName(word, line, start) for one text, given its segments ([{ text }]): see model/names.js.
 * The dictionary is the bundled frequency list and form table plus her own words.
 */
export function namesIn(store, langId, segments) {
  const lem = lemmatizer(store, langId);
  const hit = nameCache.get(segments);
  if (hit && hit.lem === lem) return hit.isName;
  const l = store.get(`lang:${langId}`);
  const freqObj = builtInFrequency(l);
  const freq = freqObj?.words;
  let isKnown = null;
  if (freq?.length) {
    if (!freqDictSets.has(freq)) freqDictSets.set(freq, new Set([...freq, ...(freqObj.retired || [])].map(fold)));
    const dict = freqDictSets.get(freq);
    const forms = builtInForms(l);
    const mine = new Set(store.keys(`word:${langId}:`).map((k) => k.slice(`word:${langId}:`.length)));
    isKnown = (w) => { const f = fold(w); const b = lem(w); return dict.has(f) || f in forms || dict.has(b) || mine.has(f) || mine.has(b); };
  }
  const isName = nameFinder(segments.map((s) => s.text), isKnown);
  nameCache.set(segments, { lem, isName });
  return isName;
}

export const captures = (store, langId) => cached(store, `caps:${langId}`, () => store.list('capture:').filter((c) => c.lang === langId && !c.arrived));
/** The frequency list for the word map: one she imported, or the bundled one. */
export function frequencyList(store, langId) {
  const mine = store.get(`freq:${langId}`);
  if (mine?.words?.length) return { name: 'Your list', credit: '', words: mine.words };
  return builtInFrequency(store.get(`lang:${langId}`));
}

export const sources = (store, langId) => cached(store, `src:${langId}`, () => store.list('source:').filter((s) => s.lang === langId).sort((a, b) => (b.touchedAt || b.createdAt) - (a.touchedAt || a.createdAt)));
export const cards = (store, langId) => cached(store, `cards:${langId}`, () => store.list('card:').filter((c) => !langId || c.lang === langId));
export const entries = (store, langId) => cached(store, `entries:${langId}`, () => store.list('entry:').filter((e) => e.lang === langId).sort((a, b) => b.createdAt - a.createdAt));
export const inbox = (store, langId) => captures(store, langId).filter((c) => c.inbox).sort((a, b) => b.createdAt - a.createdAt);

/** Lemmas written in the diario (any form): these words are at the Use stage. */
export function usedLemmas(store, langId) {
  return cached(store, `used:${langId}`, () => {
    const lem = lemmatizer(store, langId);
    const prefix = `word:${langId}:`;
    const phrases = store.keys(prefix).map((k) => k.slice(prefix.length)).filter((w) => /\s/.test(w));
    const out = new Set();
    for (const e of entries(store, langId)) for (const l of usedInEntry(e, lem, phrases)) out.add(l);
    return out;
  });
}

/** Her patterns with their cards and stage: [{ key, ...pattern, cards, stage }], newest first. */
export function patterns(store, langId) {
  return cached(store, `patterns:${langId}`, () => {
    const byKey = new Map();
    for (const c of cards(store, langId)) if (c.patternKey) (byKey.get(c.patternKey) || byKey.set(c.patternKey, []).get(c.patternKey)).push(c);
    const lem = lemmatizer(store, langId);
    const forms = builtInForms(lang(store, langId));
    const isForm = (f, v) => forms[f] === v;
    const ents = entries(store, langId);
    return store.keys(`pattern:${langId}:`).map((key) => {
      const p = store.get(key);
      const cs = byKey.get(key) || [];
      const used = !!p.match && ents.some((e) => usedIn(p, e, lem, isForm));
      return { key, ...p, cards: cs, used, stage: patternStage(p, cs, used) };
    }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  });
}

/** Where a pattern sits in a sentence: { start, end } or null. */
export function patternSpan(store, langId, pattern, text) {
  const forms = builtInForms(lang(store, langId));
  return findPattern(pattern?.match, text, lemmatizer(store, langId), (f, v) => forms[f] === v);
}

/** Add a pattern (a starter or her own) with its two cards. Returns its key; an added starter isn't added twice. */
export function addPattern(store, langId, spec, now = Date.now()) {
  if (spec.starter) {
    const had = store.list(`pattern:${langId}:`).find((p) => p.starter === spec.starter);
    if (had) return patternKey(langId, had.id);
  }
  const id = newId(now);
  const key = patternKey(langId, id);
  store.put(key, makePattern(langId, spec, { id, now }));
  for (const kind of PATTERN_KINDS) {
    const cid = newId(now);
    store.put(`card:${cid}`, { id: cid, lang: langId, kind, wordKey: null, patternKey: key, captureId: null, fsrs: newSchedule(now), suspended: false, createdAt: now });
  }
  return key;
}

/** Every word of a language with its stage: [{ key, ...word, stage, cards }]. */
export function words(store, langId) {
  return cached(store, `words:${langId}`, () => {
    const byWord = new Map();
    for (const c of cards(store, langId)) {
      if (!byWord.has(c.wordKey)) byWord.set(c.wordKey, []);
      byWord.get(c.wordKey).push(c);
    }
    const used = usedLemmas(store, langId);
    return store.keys(`word:${langId}:`).map((key) => {
      const w = store.get(key);
      const cs = byWord.get(key) || [];
      return { key, ...w, cards: cs, stage: stageOf(w, cs, used.has(w.lemma)) };
    });
  });
}

/** lemma → stage (0 = never met) for tinting text. */
export function stageMap(store, langId) {
  return cached(store, `stages:${langId}`, () => new Map(words(store, langId).map((w) => [w.lemma, w.stage])));
}

export function stageCounts(store, langId) {
  const n = [0, 0, 0, 0, 0, 0];
  for (const w of words(store, langId)) n[w.stage]++;
  return n;
}

const startOfDay = (now) => {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** New cards already started today (they count against the daily limit). */
export function newStartedToday(store, langId, now) {
  const from = startOfDay(now);
  return store.list('review:').filter((r) => r.at >= from && r.before === 'new' && (!langId || r.lang === langId)).length;
}

/** New pattern cards already started today. */
export function newPatternsStartedToday(store, langId, now) {
  const from = startOfDay(now);
  return store.list('review:').filter((r) => r.at >= from && r.before === 'new' && (!langId || r.lang === langId) && store.get(`card:${r.cardId}`)?.patternKey).length;
}

/**
 * Today's review queue for one language (or all when `langId` is null): due cards first, the most
 * overdue first, then new cards up to the daily limit, in the order they were made (with a small
 * daily slice reserved for new patterns so a word backlog doesn't starve them).
 */
export function knownKeys(store, langId) {
  return new Set(store.list('word:').filter((w) => (w.knownAt || w.stageOverride === 5) && (!langId || w.lang === langId)).map((w) => wordKey(w.lang, w.lemma)));
}

export function dueQueue(store, langId, now = Date.now()) {
  // Words she marked as already known stay out of review (their cards wait, untouched).
  const known = knownKeys(store, langId);
  const all = cards(store, langId).filter((c) => !c.suspended && !(c.wordKey && known.has(c.wordKey)));
  const due = all.filter((c) => c.fsrs.state !== 'new' && c.fsrs.due <= now).sort((a, b) => a.fsrs.due - b.fsrs.due);
  const ids = langId ? [langId] : langs(store).map((l) => l.id);
  const { newPerDay: limit, newPatternsPerDay: patLimit } = settings(store);
  // A word's other cards wait for another day once one of them has been seen today, so the
  // reverse card doesn't give away the answer (Anki calls this burying siblings).
  const from = startOfDay(now);
  const seenToday = new Set(all.filter((c) => c.fsrs.last && c.fsrs.last >= from && sib(c)).map(sib));
  const fresh = [];
  const reserved = new Set();
  // Priority (word page / Common words): "first" jumps the new-card line; "later" waits behind every
  // other new card and never before its laterUntil (two months after she chose it).
  const prio = new Map(store.list('word:').filter((w) => (w.priority || w.startOn) && (!langId || w.lang === langId)).map((w) => [wordKey(w.lang, w.lemma), w]));
  // "Start today" (startOn, a day stamp) goes before everything and past the daily limit: it's a promise.
  const startNow = (c) => { const w = prio.get(c.wordKey); return !!w?.startOn && w.startOn <= from; };
  const rankOf = (c) => (startNow(c) ? -1 : ({ first: 0, later: 2 })[prio.get(c.wordKey)?.priority] ?? 1);
  const waitingLater = (c) => { const w = prio.get(c.wordKey); return w?.priority === 'later' && (w.laterUntil || 0) > now; };
  for (const id of ids) {
    let left = Math.max(0, limit - newStartedToday(store, id, now));
    const taken = new Set(seenToday);
    const candidates = all.filter((c) => c.lang === id && c.fsrs.state === 'new' && !waitingLater(c)).sort((a, b) => rankOf(a) - rankOf(b) || a.createdAt - b.createdAt || KIND_ORDER(a) - KIND_ORDER(b));
    let patLeft = Math.min(left, Math.max(0, patLimit - newPatternsStartedToday(store, id, now)));
    for (const c of candidates) {
      if (patLeft <= 0) break;
      if (!c.patternKey || taken.has(c.patternKey)) continue;
      taken.add(c.patternKey);
      reserved.add(c.id);
      fresh.push(c);
      patLeft--;
      left--;
    }
    for (const c of candidates) {
      if (reserved.has(c.id)) continue;
      if (left <= 0 && !startNow(c)) break;
      if (sib(c) && taken.has(sib(c))) continue;
      if (sib(c)) taken.add(sib(c));
      fresh.push(c);
      left--;
    }
  }
  const orderOf = (c) => (reserved.has(c.id) ? 0.5 : rankOf(c));
  return [...due, ...fresh.sort((a, b) => orderOf(a) - orderOf(b) || a.createdAt - b.createdAt || KIND_ORDER(a) - KIND_ORDER(b))];
}

/**
 * Where today's review stands for one language. `fresh`: due cards not yet seen today (the day's
 * real work). `again`: cards already reviewed today that came back (learning steps). The review
 * counts as done once she reviewed today and nothing fresh is left, so a card coming back a few
 * minutes later no longer unticks it. `next`: when the next card comes due (when nothing is due).
 */
export function reviewStatus(store, langId, now = Date.now()) {
  const from = startOfDay(now);
  const due = dueQueue(store, langId, now);
  const fresh = due.filter((c) => !(c.fsrs.last && c.fsrs.last >= from));
  const again = due.length - fresh.length;
  const reviewedToday = store.list('review:').some((r) => (!langId || r.lang === langId) && r.at >= from);
  const known = knownKeys(store, langId);
  const upcoming = cards(store, langId).filter((c) => !c.suspended && !(c.wordKey && known.has(c.wordKey)) && c.fsrs.state !== 'new' && c.fsrs.due > now);
  const next = upcoming.length ? Math.min(...upcoming.map((c) => c.fsrs.due)) : null;
  const nextCount = next == null ? 0 : upcoming.filter((c) => c.fsrs.due < startOfDay(next) + DAY).length;
  return { due, fresh, again, reviewedToday, done: reviewedToday && !fresh.length, next, nextCount, later: laterToday(store, langId, now) };
}

/** "in 3 h", "in 12 min", "tomorrow", "on Fri": when a time comes, in plain words. */
export function whenText(at, now = Date.now()) {
  const mins = Math.round((at - now) / 60000);
  if (mins < 60) return `in ${Math.max(1, mins)} min`;
  if (at < startOfDay(now) + DAY) return `in ${Math.round(mins / 60)} h`;
  if (at < startOfDay(now) + 2 * DAY) return 'tomorrow';
  if (at < startOfDay(now) + 7 * DAY) return `on ${new Date(at).toLocaleDateString('en-US', { weekday: 'short' })}`;
  return `on ${new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

/** Cards that come back later today (learning steps), for "3 more in 10 min". */
export const laterToday = (store, langId, now = Date.now()) => {
  const known = knownKeys(store, langId);
  return cards(store, langId).filter((c) => !c.suspended && !(c.wordKey && known.has(c.wordKey)) && c.fsrs.state !== 'new' && c.fsrs.due > now && c.fsrs.due < startOfDay(now) + DAY).length;
};

/** Make sure a word record exists (and fill its meaning if it had none). Returns its key. */
export function ensureWord(store, langId, lemma, { meaning = '', pos = '', now = Date.now() } = {}) {
  const key = wordKey(langId, lemma);
  const w = store.get(key);
  const list = builtInFrequency(store.get(`lang:${langId}`));
  const rev = list?.rev || 1;
  const cur = String(w?.meaning || '').trim();
  const supplied = String(meaning || '').trim();
  // No meaning given: the bundled list's short meaning (word or curated phrase), marked so it's known not to be hers.
  const listed = !supplied && !cur && w?.meaningFrom !== 'user' ? bundledMeaning(store, langId, lemma) : '';
  const finalMeaning = supplied || listed;
  if (!w) {
    const meta = listed ? { meaningFrom: 'list', meaningRev: rev } : {};
    store.put(key, { lang: langId, lemma: fold(lemma), pos, meaning: finalMeaning, notes: '', createdAt: now, ...meta });
  } else {
    // A user-supplied meaning replaces a blank or different list-provided meaning (never claiming an unchanged list meaning as hers).
    const replaceMeaning = (!!supplied && (!cur || (w.meaningFrom === 'list' && supplied !== cur))) || (!!listed && !cur);
    const nextPos = w.pos || pos;
    if (replaceMeaning || nextPos !== w.pos) {
      const next = { ...w, meaning: replaceMeaning ? finalMeaning : w.meaning, pos: nextPos };
      if (replaceMeaning) {
        if (supplied) {
          next.meaningFrom = null;
          delete next.meaningRev;
        } else {
          next.meaningFrom = 'list';
          next.meaningRev = rev;
        }
      }
      store.put(key, next);
    }
  }
  return key;
}

/**
 * Safe-auto backfill & upgrade of bundled definitions for saved words in one language:
 * - Blank meanings (`!w.meaning`) are always filled from the bundled list (marked `meaningFrom: 'list'`).
 * - List-sourced meanings (`w.meaningFrom === 'list'`) with `(w.meaningRev || 0) < rev` upgrade
 *   monotonically when `upgradeStudied` is true, or only for unstudied words when `upgradeStudied` is false.
 * - User-edited and connector-filled meanings (`w.meaning && w.meaningFrom !== 'list'`) are NEVER touched.
 * Returns the number of word records updated.
 */
export function syncBundledMeanings(store, langId, { upgradeStudied = true } = {}) {
  const list = builtInFrequency(store.get(`lang:${langId}`));
  const meanings = list?.meanings;
  if (!meanings) return 0;
  const rev = list.rev || 1;
  let reviewedCards = null;
  let cardsByWord = null;
  const isStudied = (key, w) => {
    if (w.knownAt || w.filledAt || w.stageFloor || w.stageOverride != null) return true;
    if (!cardsByWord) {
      cardsByWord = new Map();
      for (const c of cards(store, langId)) {
        if (!c.wordKey) continue;
        if (!cardsByWord.has(c.wordKey)) cardsByWord.set(c.wordKey, []);
        cardsByWord.get(c.wordKey).push(c);
      }
    }
    const cs = cardsByWord.get(key) || [];
    if (cs.some((c) => (c.fsrs?.reps || 0) > 0)) return true;
    if (!reviewedCards) {
      reviewedCards = new Set(store.list('review:').filter((r) => r.lang === langId).map((r) => r.cardId));
    }
    return cs.some((c) => reviewedCards.has(c.id));
  };
  let updated = 0;
  for (const key of store.keys(`word:${langId}:`)) {
    const w = store.get(key);
    if (!w?.lemma || w.meaningFrom === 'user') continue;
    const fresh = bundledMeaning(store, langId, w.lemma);
    if (!fresh) continue;
    const cur = String(w.meaning || '').trim();
    if (!cur) {
      store.put(key, { ...w, meaning: fresh, meaningFrom: 'list', meaningRev: rev });
      updated++;
      continue;
    }
    if (w.meaningFrom === 'list' && (Number(w.meaningRev) || 0) < rev && cur !== fresh) {
      if (!upgradeStudied && isStudied(key, w)) continue;
      store.put(key, { ...w, meaning: fresh, meaningFrom: 'list', meaningRev: rev });
      updated++;
    }
  }
  return updated;
}

const existingWordCards = (store) => new Set(store.list('card:').filter((c) => WORD_KINDS.includes(c.kind)).map((c) => `${c.wordKey}|${c.kind}`));

/**
 * Save a capture with its word and the cards she ticked. When the lemma was corrected from what was
 * suggested, the fix is remembered for that form. Returns the cards made.
 */
export function saveCapture(store, capture, kinds = [], { suggested = null, pos = '', now = Date.now() } = {}) {
  const c = { ...capture, lemma: fold(capture.lemma || capture.text) };
  ensureWord(store, c.lang, c.lemma, { meaning: c.meaning, pos, now });
  if (suggested && fold(suggested) !== c.lemma && !/\s/.test(c.text.trim()) && !ambiguousOptions(store, c.lang, c.text)) {
    store.put(`lemmafix:${c.lang}:${fold(c.text)}`, { lang: c.lang, form: fold(c.text), lemma: c.lemma });
  }
  const made = cardsFromCapture(c, kinds, { now, newId: () => newId(now), existing: existingWordCards(store) });
  if (made.length) c.inbox = false;
  store.put(`capture:${c.id}`, c);
  for (const card of made) store.put(`card:${card.id}`, card);
  if (c.sourceId) store.update(`source:${c.sourceId}`, (s) => s && { ...s, touchedAt: now });
  return made;
}

/** Make cards for a word that has none of these kinds yet (from the word page, or an import). */
export function addWordCards(store, langId, lemma, kinds, now = Date.now()) {
  const key = ensureWord(store, langId, lemma, { now });
  const have = existingWordCards(store);
  const out = [];
  for (const kind of kinds) {
    if (have.has(`${key}|${kind}`)) continue;
    const id = newId(now);
    const card = { id, lang: langId, kind, wordKey: key, captureId: null, fsrs: { state: 'new', due: now, stability: 0, difficulty: 0, reps: 0, lapses: 0, last: null }, suspended: false, createdAt: now };
    store.put(`card:${id}`, card);
    out.push(card);
  }
  return out;
}

/** "I already knew this": the word is Known (beside the ladder) and its cards leave review. */
export function markKnown(store, langId, lemma, now = Date.now()) {
  const key = ensureWord(store, langId, lemma, { now });
  store.update(key, (w) => ({ ...w, stageOverride: null, knownAt: now }));
}

export const LATER_DAYS = 60;

/** A word's place in the new-card line: 'first', 'normal' or 'later' (low priority, back no sooner than 2 months). */
export function setPriority(store, langId, lemma, priority, now = Date.now()) {
  const key = ensureWord(store, langId, lemma, { now });
  store.update(key, (w) => ({ ...w, priority: priority === 'normal' ? null : priority, laterUntil: priority === 'later' ? now + LATER_DAYS * DAY : null }));
}

/** A new card whose word she set to "Later": review tags it "Low priority". */
export const isLowPriority = (store, card) => card.fsrs?.state === 'new' && !!card.wordKey && store.get(card.wordKey)?.priority === 'later';

/**
 * Practice: cards picked by a filter, for a session that doesn't touch the schedule.
 * `f`: { src (source id), stage (1-4), kind, hardest (true: most forgotten / hardest first),
 * recent (days: words added in the last N days), word (one lemma), ids (explicit card ids),
 * mix (saved mix id), patterns ('0' to exclude patterns), limit }. Paused cards and known words stay out.
 */
export function practiceCards(store, langId, f = {}, now = Date.now()) {
  if (f.mix) {
    const m = store.get(`mix:${f.mix}`);
    if (!m) return [];
    if (m.cardIds?.length) return practiceCards(store, langId, { ids: m.cardIds, limit: f.limit || m.cardIds.length }, now);
    return practiceCards(store, langId, { ...(m.f || {}), ...(f.limit ? { limit: f.limit } : {}) }, now);
  }
  const known = knownKeys(store, langId);
  if (f.ids) {
    const idList = Array.isArray(f.ids) ? f.ids : String(f.ids).split(',').filter(Boolean);
    const idSet = new Set(idList);
    const picked = cards(store, langId).filter((c) => idSet.has(c.id) && !c.suspended && !(c.wordKey && known.has(c.wordKey)));
    return shuffle(picked).slice(0, f.limit || picked.length || 20);
  }
  // src, stage and kind may each be several, comma-separated ("s1,s2", "2,3").
  const many = (v) => (v == null || v === '' ? null : new Set(String(v).split(',').filter(Boolean)));
  const stage = stageMap(store, langId);
  const srcs = many(f.src);
  const stages = many(f.stage);
  const kinds = many(f.kind);
  const fromSrc = srcs ? new Set(captures(store, langId).filter((c) => srcs.has(c.sourceId)).map((c) => wordKey(langId, c.lemma))) : null;
  const since = f.recent ? now - f.recent * 864e5 : null;
  const wordsBy = new Map(words(store, langId).map((w) => [w.key, w]));
  const pstage = new Map(patterns(store, langId).map((p) => [p.key, p.stage]));
  let list = cards(store, langId).filter((c) => {
    if (c.suspended || (c.wordKey && known.has(c.wordKey))) return false;
    if (c.patternKey) {
      if (f.patterns === '0') return false;
      if (f.word || fromSrc) return false;
      // When "Test patterns too" is ON (patterns === '1'), include patterns alongside selected Card types.
      if (kinds && f.patterns !== '1' && !kinds.has(c.kind)) return false;
    } else {
      if (kinds && !kinds.has(c.kind)) return false;
      if (f.word && c.wordKey !== wordKey(langId, f.word)) return false;
      if (fromSrc && !fromSrc.has(c.wordKey)) return false;
    }
    const lemma = c.wordKey?.split(':').slice(2).join(':');
    if (stages && !stages.has(String((c.patternKey ? pstage.get(c.patternKey) : stage.get(lemma)) ?? 1))) return false;
    if (since && (wordsBy.get(c.wordKey)?.createdAt || 0) < since) return false;
    if (f.hardest && c.fsrs.state === 'new') return false;
    return true;
  });
  if (f.hardest) list.sort((a, b) => (b.fsrs.lapses || 0) - (a.fsrs.lapses || 0) || b.fsrs.difficulty - a.fsrs.difficulty);
  else list = shuffle(list);
  return list.slice(0, f.limit || 20);
}

const shuffle = (xs) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** The last 7 days: reviews, how many she remembered (Hard or better), new words, days studied. */
export function weekRecap(store, langId, now = Date.now()) {
  const from = now - 7 * 864e5;
  const revs = store.list('review:').filter((r) => r.lang === langId && r.at >= from);
  const days = new Set(revs.map((r) => new Date(r.at).toDateString()));
  return {
    reviews: revs.length,
    remembered: revs.filter((r) => r.grade >= 2).length,
    days: days.size,
    newWords: words(store, langId).filter((w) => (w.createdAt || 0) >= from).length,
    entries: entries(store, langId).filter((e) => (e.createdAt || 0) >= from).length,
  };
}

/** Change several cards at once: `patch(card)` returns the fields to change. */
export function patchCards(store, list, patch) {
  for (const c of list) store.update(`card:${c.id}`, (x) => x && { ...x, ...patch(x) });
}

/** Cards start over: back to new, their review history kept. */
export function resetCards(store, list, now = Date.now()) {
  patchCards(store, list, () => ({ fsrs: newSchedule(now), suspended: false }));
}

/** Grade a card: updates its schedule and logs the review. */
export function recordReview(store, card, grade, now = Date.now()) {
  const next = fsrsReview(card.fsrs, grade, now);
  // Its first card has started: "Start today" has done its job.
  if (card.fsrs.state === 'new' && card.wordKey && store.get(card.wordKey)?.startOn) store.update(card.wordKey, (w) => ({ ...w, startOn: null }));
  store.put(`card:${card.id}`, { ...card, fsrs: next });
  store.put(`review:${card.id}:${now}`, { cardId: card.id, lang: card.lang, at: now, grade, before: card.fsrs.state, device: store.meta.deviceId });
  return next;
}

/** File captures that arrived from the extension or the phone. Returns how many. */
export function fileArrivals(store, now = Date.now()) {
  const ids = langs(store).map((l) => l.id);
  if (!ids.length) return 0;
  let n = 0;
  for (const key of store.keys('capture:')) {
    const raw = store.get(key);
    if (!raw?.arrived) continue;
    const langId = ids.includes(raw.lang) ? raw.lang : ids[0];
    const { capture, source } = normalizeArrival(raw, { lemmatize: lemmatizer(store, langId), langs: ids, fallbackLang: ids[0], now });
    if (source && !store.has(`source:${source.id}`)) store.put(`source:${source.id}`, source);
    if (capture.lemma) ensureWord(store, capture.lang, capture.lemma, { now });
    store.put(key, capture);
    n++;
  }
  return n;
}

/** Minutes logged per language for the last `days` days (Today's time card). */
/**
 * Time the app measured itself (review, watching, writing): added to that day's record for the
 * same activity and source, so the log doesn't fill with one line per session. Only whole minutes
 * are logged; the seconds left over wait in `carry` (a Map, or the app's localStorage-backed one)
 * and join the next save, so short visits add up instead of vanishing. Returns the minutes added.
 */
const carryMem = new Map();
export function logAutoTime(store, langId, activity, seconds, { sourceId = null, now = Date.now(), carry = carryMem } = {}) {
  if (!langId || !(seconds > 0)) return 0;
  const k = `${langId}|${activity}|${sourceId || ''}`;
  const total = (carry.get(k) || 0) + seconds;
  const add = Math.floor(total / 60);
  carry.set(k, total - add * 60);
  if (!add) return 0;
  const from = startOfDay(now);
  const same = store.list('time:').find((t) => t.auto && t.lang === langId && t.activity === activity && (t.sourceId || null) === sourceId && t.at >= from);
  if (same) store.put(`time:${same.id}`, { ...same, minutes: (same.minutes || 0) + add, at: now });
  else {
    const id = newId(now);
    store.put(`time:${id}`, { id, lang: langId, activity, minutes: add, sourceId, at: now, auto: true });
  }
  return add;
}

export function minutesSince(store, langId, since) {
  return store.list('time:').filter((t) => t.lang === langId && t.at >= since).reduce((a, t) => a + (t.minutes || 0), 0);
}

export { startOfDay, DAY };
/**
 * Run `fn` (anything that writes to the store) and return an undo: a function that puts every
 * record it touched back the way it was (a record it made is removed again). The undo is a newer
 * write, so on sync it wins over the change it undoes.
 */
export function withUndo(store, fn) {
  const before = new Map();
  const orig = { put: store.put, update: store.update, remove: store.remove };
  const note = (k) => { if (!before.has(k)) before.set(k, store.get(k)); };
  store.put = (k, v) => { note(k); return orig.put.call(store, k, v); };
  store.update = (k, f) => { note(k); return orig.update.call(store, k, f); };
  store.remove = (k) => { note(k); return orig.remove.call(store, k); };
  try { fn(); } finally { Object.assign(store, orig); }
  return () => { for (const [k, v] of before) v === undefined ? store.remove(k) : store.put(k, v); };
}

/** Her AI assistant has used the connector (filled a word, saved corrections or a level): the app can then ask her to just tell it. */
export function connectorUsed(store) {
  return store.list('word:').some((w) => w.filledAt) || store.list('mistake:').some((m) => m.via === 'connector') || store.list('lang:').some((l) => l.placement?.via === 'connector');
}

/** "This week" everywhere: Monday (local) to now. */
export function weekStart(now = Date.now()) {
  const d0 = new Date(startOfDay(now));
  return d0.getTime() - ((d0.getDay() + 6) % 7) * DAY;
}

/**
 * When `count` new cards made now would start: they wait behind the new cards already queued.
 * Words show one card a day (siblings wait), so the queue is counted in words. Returns
 * { waiting, offset } where offset is days from today (0 = today).
 */
export function newCardsStart(store, langId, now = Date.now()) {
  const perDay = Math.max(1, settings(store).newPerDay);
  const known = new Set(store.list('word:').filter((w) => w.knownAt && w.lang === langId).map((w) => wordKey(w.lang, w.lemma)));
  const queued = new Set();
  const resting = new Set(store.list('word:').filter((w) => w.lang === langId && w.priority === 'later' && (w.laterUntil || 0) > now).map((w) => wordKey(w.lang, w.lemma)));
  for (const c of cards(store, langId)) {
    if (c.suspended || c.fsrs.state !== 'new' || (c.wordKey && (known.has(c.wordKey) || resting.has(c.wordKey)))) continue;
    queued.add(sib(c) || c.id);
  }
  // A word with a card already under way isn't waiting as new.
  for (const c of cards(store, langId)) if (c.fsrs.state !== 'new' && sib(c)) queued.delete(sib(c));
  const waiting = queued.size;
  const leftToday = Math.max(0, perDay - newStartedToday(store, langId, now));
  const offset = waiting < leftToday ? 0 : 1 + Math.floor((waiting - leftToday) / perDay);
  return { waiting, offset };
}

/**
 * One word's place in the new-card line: { n (its new cards), ahead (words before it), offset (days
 * until it starts), today (Start today is set), first (This week: first in line) }, or null when it
 * has no new cards waiting (or one of its cards has started).
 */
export function wordStart(store, langId, lemma, now = Date.now()) {
  const key = wordKey(langId, lemma);
  const mine = cards(store, langId).filter((c) => c.wordKey === key && !c.suspended);
  if (!mine.length || mine.some((c) => c.fsrs.state !== 'new')) return null;
  const w = store.get(key) || {};
  if (w.knownAt || w.stageOverride === 5) return null;
  if (w.priority === 'later' && (w.laterUntil || 0) > now) {
    const restDays = Math.max(1, Math.ceil((w.laterUntil - startOfDay(now)) / DAY));
    return { n: mine.length, ahead: 0, offset: restDays, today: false, first: false, later: true };
  }
  const from = startOfDay(now);
  const perDay = Math.max(1, settings(store).newPerDay);
  const words = new Map(store.list('word:').filter((x) => x.lang === langId).map((x) => [wordKey(x.lang, x.lemma), x]));
  const rank = (k) => { const x = words.get(k) || {}; return x.startOn && x.startOn <= from ? -1 : ({ first: 0, later: 2 })[x.priority] ?? 1; };
  const firstAt = new Map();
  const started = new Set();
  for (const c of cards(store, langId)) {
    if (!c.wordKey) continue;
    if (c.fsrs.state !== 'new') { started.add(c.wordKey); continue; }
    const x = words.get(c.wordKey);
    if (c.suspended || x?.knownAt || (x?.priority === 'later' && (x.laterUntil || 0) > now)) continue;
    firstAt.set(c.wordKey, Math.min(firstAt.get(c.wordKey) ?? Infinity, c.createdAt || 0));
  }
  const line = [...firstAt.keys()].filter((k) => !started.has(k)).sort((a, b) => rank(a) - rank(b) || firstAt.get(a) - firstAt.get(b));
  const ahead = Math.max(0, line.indexOf(key));
  const today = !!w.startOn && w.startOn <= from;
  const leftToday = Math.max(0, perDay - newStartedToday(store, langId, now));
  const offset = today || ahead < leftToday ? 0 : 1 + Math.floor((ahead - leftToday) / perDay);
  return { n: mine.length, ahead, offset, today, first: w.priority === 'first' };
}

/** Start a word sooner: 'today' (first today, past the daily limit), 'week' (first in line), or null (undo both). */
export function startSooner(store, langId, lemma, when, now = Date.now()) {
  const key = ensureWord(store, langId, lemma, { now });
  store.update(key, (w) => ({ ...w, startOn: when === 'today' ? startOfDay(now) : null, priority: when === 'week' || when === 'today' ? 'first' : w.priority === 'first' ? null : w.priority, laterUntil: when ? null : w.laterUntil }));
}

/** "today", "tomorrow", "Thursday", "Jan 3": a day `offset` days from now. */
export function dayText(offset, now = Date.now()) {
  if (offset <= 0) return 'today';
  if (offset === 1) return 'tomorrow';
  const d = new Date(startOfDay(now) + offset * DAY + 12 * 3600_000);
  return offset < 7 ? d.toLocaleDateString('en', { weekday: 'long' }) : d.toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

/** Cards coming due on each of the next `days` days (today counts everything overdue too). */
export function dueByDay(store, langId, now = Date.now(), days = 7) {
  const from = startOfDay(now);
  const known = knownKeys(store, langId);
  const out = Array.from({ length: days }, (_, i) => ({ at: from + i * DAY, n: 0 }));
  out[0].n = dueQueue(store, langId, now).length;
  for (const c of cards(store, langId)) {
    if (c.suspended || (c.wordKey && known.has(c.wordKey)) || c.fsrs.state === 'new' || c.fsrs.due <= now) continue;
    const i = Math.floor((c.fsrs.due - from) / DAY);
    if (i >= 0 && i < days) out[i].n++;
  }
  return out;
}

/** For a toast after adding words: "18 already waiting, so these start Thursday." Call it before adding. */
export function paceText(store, langId, now = Date.now()) {
  const { waiting, offset } = newCardsStart(store, langId, now);
  const when = dayText(offset, now);
  if (!waiting) return `They start ${when}, ${settings(store).newPerDay} new a day.`;
  return `${waiting} already waiting, so these start ${offset ? (offset < 7 ? `on ${when}` : `around ${when}`) : 'today'}.`.replace('on tomorrow', 'tomorrow');
}
