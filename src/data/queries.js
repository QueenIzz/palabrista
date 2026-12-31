// What the screens ask of the records, and the actions that change several records at once.
// Pure apart from the store, so the tests run it against the memory store.

import { makeLemmatizer, wordKey, fixesFrom, disambiguateInSentence } from '../model/lemma.js';
import { stageOf, usedInEntry, patternStage, KNOWN } from '../model/stages.js';
import { usedIn, makePattern, patternKey, findPattern, PATTERN_KINDS } from '../model/patterns.js';
import { cardsFromCapture, defaultPracticeKinds, WORD_KINDS, PRODUCTION, RECOGNITION } from '../model/capture.js';
import { review as fsrsReview, newSchedule, retrievability, intervalDays, RETENTION, W as FSRS_W } from '../model/fsrs.js';
import { normalizeArrival } from '../model/arrival.js';
import { findSourceForMedia } from '../model/media.js';
import { fold } from '../model/text.js';
import { nameFinder } from '../model/names.js';
import { isResolved, mistakeSeenAt } from '../model/mistakes.js';
import { newId } from './keys.js';
import { ONLY_LANG, matchesLang } from '../model/features.js';
import { builtInForms, builtInFrequency, builtInAmbiguous } from './wordlists.js';

const DAY = 86_400_000;
// Easier kinds first: recognizing a word before producing it; conjugation after vocab.
const KINDS_EASY_FIRST = ['recognize', 'sign-recognize', 'pattern-recognize', 'listen', 'cloze', 'produce', 'sign-produce', 'pattern-produce', 'conj'];
const VOCAB_KINDS = new Set(['recognize', 'sign-recognize', 'listen', 'cloze', 'produce', 'sign-produce']);
// Cards of one word (or one pattern) are siblings: one a day, so one doesn't give the other away.
const sib = (c) => c.wordKey || c.patternKey || null;
const KIND_ORDER = (c) => {
  const i = KINDS_EASY_FIRST.indexOf(c.kind);
  return i < 0 ? 99 : i;
};

// A card is "settled" once passed on a later day (or graded Easy on Day 1):
// FSRS-5's Day-1 Good gives exactly W[2] (~3.173), so requiring > W[2] + epsilon avoids unlocking
// follow-ups after a single first-day Good while still unlocking immediately on Day-1 Easy.
export const SETTLED_S = FSRS_W[2] + 0.01;
export const isSettled = (c) => !!c && !c.suspended && c.fsrs?.state === 'review' && (c.fsrs.stability || 0) >= SETTLED_S;
export const isLegacyConj = (c) => c?.kind === 'conj' && !!c.tense;
/** Fill-in cards: retired. Kept (with their reviews) as history, never asked, listed or made. */
export const isRetired = (c) => c?.kind === 'cloze';
/**
 * Whether a card belongs to daily review at all. Mistake (`fix`) cards don't: they're for the diario
 * hint and Past mistakes practice, so whatever schedule an older one still carries is ignored.
 * Legacy per-tense conj cards and retired Fill-in cards don't either. Every queue, due count and "keeps slipping" uses this.
 */
export const isScheduled = (c) => !!c && c.kind !== 'fix' && !isLegacyConj(c) && !isRetired(c);
export const conjCardId = (langId, lemma) => `conj-${langId}-${fold(lemma)}`;
export const drilledTenses = (store, langId) => store.get(`conjdrill:${langId}`)?.tenses || [];
const totalTenseMisses = (c) => Object.values(c?.tenseMisses || {}).reduce((a, b) => a + (Number(b) || 0), 0);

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

export const settings = (store) => ({ name: '', dailyCards: 25, newPerDay: 3, newPatternsPerDay: 1, dailyMinutes: 20, ...(store.get('settings') || {}) });

/** Every language with records here, hidden ones too. For data safety only: screens use `langs`. */
export const allLangs = (store) => cached(store, 'allLangs', () => store.list('lang:').sort((a, b) => (a.order ?? a.createdAt) - (b.order ?? b.createdAt)));
/** The languages the app shows: just Spanish while `ONLY_LANG` is set (why: model/features.js). */
export const langs = (store, only = ONLY_LANG) => (only ? cached(store, `langs:${only}`, () => allLangs(store).filter((l) => matchesLang(l, only)).slice(0, 1)) : allLangs(store));

/**
 * Spanish-only: make the Spanish record if there is none, since nobody picks a language any more.
 * On a signed-in device call it only after a first sync. `auto` marks it as a blank default, so the
 * account's own copy (goal, levels) wins if they ever meet (sync/engine.js).
 */
export function ensureOnlyLang(store, now = Date.now()) {
  if (!ONLY_LANG || langs(store).length) return false;
  store.put(`lang:${ONLY_LANG}`, { id: ONLY_LANG, name: 'Español', code: ONLY_LANG, signed: false, band: '#5FAFBF', order: 0, createdAt: now, auto: true });
  return true;
}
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
    // unusedAt: she moved the word below Use by hand, so only entries written since then count.
    for (const e of entries(store, langId)) for (const l of usedInEntry(e, lem, phrases)) if (!((store.get(prefix + l)?.unusedAt || 0) >= (e.createdAt || 0))) out.add(l);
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

/**
 * Pick which active tense a unified per-verb `conj` card asks next:
 * - 'review': keeps `activeTense` pinned while in learning/relearning so Again asks the same tense;
 *   otherwise picks the verb's least-recently-practised active tense, breaking ties by the
 *   least-recently-practised tense across ALL verbs so no tense starves across sessions.
 * - 'hardest': prioritizes the tenses missed most on this verb.
 * - 'practice': prioritizes missed active tenses first, then cycles through all active tenses.
 */
export function pickConjTense(store, card, { mode = 'review', offset = 0 } = {}) {
  if (card?.tense) return card.tense;
  const active = drilledTenses(store, card?.lang);
  const pool = active.length ? active : ['pres'];
  if (mode === 'review') {
    if (card?.activeTense && pool.includes(card.activeTense)) return card.activeTense;
    const globalLast = {};
    for (const c of cards(store, card?.lang)) {
      if (c.kind !== 'conj' || isLegacyConj(c) || !c.tenseLast) continue;
      for (const [t, at] of Object.entries(c.tenseLast)) {
        if ((at || 0) > (globalLast[t] || 0)) globalLast[t] = at;
      }
    }
    let h = 0;
    const idStr = String(card?.id || '');
    for (let i = 0; i < idStr.length; i++) h = (h * 31 + idStr.charCodeAt(i)) >>> 0;
    const ranked = [...pool].sort((a, b) =>
      (card?.tenseLast?.[a] || 0) - (card?.tenseLast?.[b] || 0)
      || (globalLast[a] || 0) - (globalLast[b] || 0)
      || ((pool.indexOf(a) + h) % pool.length) - ((pool.indexOf(b) + h) % pool.length));
    return ranked[0];
  }
  const misses = (t) => card?.tenseMisses?.[t] || 0;
  if (mode === 'hardest') {
    const missed = pool.filter((t) => misses(t) > 0).sort((a, b) => misses(b) - misses(a) || (card?.tenseLast?.[a] || 0) - (card?.tenseLast?.[b] || 0));
    const list = missed.length ? missed : pool;
    return list[offset % list.length];
  }
  const ordered = [...pool].sort((a, b) => misses(b) - misses(a) || (card?.tenseLast?.[a] || 0) - (card?.tenseLast?.[b] || 0));
  return ordered[offset % ordered.length];
}

/** Which person (0..4) a Conjugation card asks: uses per-tense rep count so 5 active tenses never lock to 1 person. */
export function conjPersonFor(card, tense, offset = 0) {
  const reps = (tense && card?.tenseReps?.[tense]) || 0;
  const tSeed = tense ? tense.charCodeAt(0) + tense.charCodeAt(tense.length - 1) : 0;
  return (reps * 2 + String(card?.id || '').length + tSeed + offset) % 5;
}

/** Point hand-picked groups at the cards that replaced theirs (`remap`: old id → new id), without repeats. */
function remapMixes(store, langId, remap, now) {
  if (!remap.size) return;
  for (const m of store.list('mix:').filter((x) => x.lang === langId && Array.isArray(x.cardIds))) {
    if (!m.cardIds.some((cid) => remap.has(cid))) continue;
    store.put(`mix:${m.id}`, { ...m, cardIds: [...new Set(m.cardIds.map((cid) => remap.get(cid) || cid))], updatedAt: now });
  }
}

/**
 * Migrate legacy per-tense `conj` cards to 1 unified card per verb (`conj-<lang>-<lemma>`) and
 * create missing unified `conj` cards ONLY for verbs that have actually been reviewed at least once.
 * Safe and idempotent across devices.
 */
export function migrateConjCards(store, langId, isVerbFn = null, now = Date.now()) {
  const tenses = drilledTenses(store, langId);
  const allLangCards = cards(store, langId);
  const known = knownKeys(store, langId);
  const legacyByWord = new Map();
  const unifiedByWord = new Map();
  const reviewedWords = new Set();

  for (const c of allLangCards) {
    if (!c.wordKey) continue;
    if (c.kind === 'conj') {
      if (isLegacyConj(c)) {
        if (!legacyByWord.has(c.wordKey)) legacyByWord.set(c.wordKey, []);
        legacyByWord.get(c.wordKey).push(c);
        if ((c.fsrs?.reps || 0) > 0 || c.fsrs?.state !== 'new') reviewedWords.add(c.wordKey);
      } else {
        unifiedByWord.set(c.wordKey, c);
      }
    } else if (VOCAB_KINDS.has(c.kind) && ((c.fsrs?.reps || 0) > 0 || c.fsrs?.state !== 'new')) {
      reviewedWords.add(c.wordKey);
    }
  }

  let migrated = 0;
  let removedLegacy = 0;
  const remap = new Map();
  const hasLegacyHistory = (lc) => (lc.fsrs?.reps || 0) > 0 || lc.fsrs?.state !== 'new';

  for (const [wk, legList] of legacyByWord) {
    const w = store.get(wk);
    const lemma = w?.lemma || wk.split(':').slice(2).join(':');
    const uid = conjCardId(langId, lemma);
    let unified = unifiedByWord.get(wk) || store.get(`card:${uid}`);
    const isKnownWord = known.has(wk);
    const eligible = !!w && !isKnownWord && reviewedWords.has(wk) && (!isVerbFn || isVerbFn(w));

    const best = [...legList].sort((a, b) =>
      (b.fsrs?.reps || 0) - (a.fsrs?.reps || 0)
      || (b.fsrs?.stability || 0) - (a.fsrs?.stability || 0)
      || (a.createdAt || 0) - (b.createdAt || 0))[0];
    const legTenseLast = {};
    const legTenseReps = {};
    const legTenseMisses = {};
    for (const lc of legList) {
      if (!lc.tense) continue;
      if ((lc.fsrs?.reps || 0) > 0) legTenseReps[lc.tense] = (legTenseReps[lc.tense] || 0) + lc.fsrs.reps;
      if (lc.fsrs?.last) legTenseLast[lc.tense] = Math.max(legTenseLast[lc.tense] || 0, lc.fsrs.last);
      if ((lc.fsrs?.lapses || 0) > 0) legTenseMisses[lc.tense] = (legTenseMisses[lc.tense] || 0) + lc.fsrs.lapses;
    }
    const allManuallyPaused = legList.every((c) => c.suspended && c.pausedByDrill !== true);
    const allDrillPaused = !allManuallyPaused && !tenses.length && legList.every((c) => c.suspended && c.pausedByDrill === true);
    const earliestCreated = Math.min(...legList.map((c) => c.createdAt || now));

    if (eligible && !unified) {
      unified = {
        id: uid, lang: langId, kind: 'conj', wordKey: wk, captureId: null,
        fsrs: best?.fsrs?.state && best.fsrs.state !== 'new' ? { ...best.fsrs } : newSchedule(now),
        suspended: allManuallyPaused || allDrillPaused,
        ...(allManuallyPaused ? { pausedByDrill: false } : allDrillPaused ? { pausedByDrill: true } : {}),
        createdAt: earliestCreated,
        activeTense: null, tenseLast: legTenseLast, tenseReps: legTenseReps, tenseMisses: legTenseMisses,
      };
      store.put(`card:${uid}`, unified);
      unifiedByWord.set(wk, unified);
      migrated++;
    } else if (unified && legList.some(hasLegacyHistory)) {
      // Merge reviewed legacy stats into an existing unified card (e.g., blank card made by connector).
      const mergedLast = { ...(unified.tenseLast || {}) };
      const mergedReps = { ...(unified.tenseReps || {}) };
      const mergedMisses = { ...(unified.tenseMisses || {}) };
      for (const [t, at] of Object.entries(legTenseLast)) mergedLast[t] = Math.max(mergedLast[t] || 0, at);
      for (const [t, n] of Object.entries(legTenseReps)) mergedReps[t] = (mergedReps[t] || 0) + n;
      for (const [t, n] of Object.entries(legTenseMisses)) mergedMisses[t] = (mergedMisses[t] || 0) + n;
      const adoptSchedule = best?.fsrs?.state && best.fsrs.state !== 'new'
        && (unified.fsrs?.state === 'new' || (best.fsrs.reps || 0) > (unified.fsrs?.reps || 0));
      const nextUnified = {
        ...unified,
        ...(adoptSchedule ? { fsrs: { ...best.fsrs } } : {}),
        ...(unified.fsrs?.state === 'new' && allManuallyPaused ? { suspended: true, pausedByDrill: false } : {}),
        createdAt: Math.min(unified.createdAt || now, earliestCreated),
        tenseLast: mergedLast,
        tenseReps: mergedReps,
        tenseMisses: mergedMisses,
      };
      store.put(`card:${unified.id}`, nextUnified);
      unified = nextUnified;
      unifiedByWord.set(wk, unified);
      migrated++;
    }

    if (unified) {
      for (const lc of legList) remap.set(lc.id, unified.id);
    }
    // Never delete a reviewed legacy card unless it was actually migrated/merged into a unified card.
    for (const lc of legList) {
      if (!unified && hasLegacyHistory(lc)) continue;
      store.remove(`card:${lc.id}`);
      removedLegacy++;
    }
  }

  remapMixes(store, langId, remap, now);

  let made = 0;
  if (tenses.length > 0) {
    for (const w of words(store, langId)) {
      if (known.has(w.key) || w.stage === 5 || !reviewedWords.has(w.key)) continue;
      if (isVerbFn && !isVerbFn(w)) continue;
      if (unifiedByWord.has(w.key)) continue;
      const uid = conjCardId(langId, w.lemma);
      if (store.get(`card:${uid}`)) continue;
      store.put(`card:${uid}`, {
        id: uid, lang: langId, kind: 'conj', wordKey: w.key, captureId: null,
        fsrs: newSchedule(now), suspended: false, createdAt: now,
        activeTense: null, tenseLast: {}, tenseReps: {}, tenseMisses: {},
      });
      made++;
    }
  }

  return { made, migrated, removedLegacy };
}

/**
 * Hand each word's Fill-in progress to its Recall card, now that Fill-in is retired. The strongest
 * unpaused Fill-in's schedule goes to a Recall card that hasn't started, or to a new one (a Recognize
 * card when there's no meaning to ask from). Fill-in cards and their reviews are never deleted.
 * Safe to repeat on any device: new cards have fixed ids, and each word is done once (`retiredAt` on
 * its Fill-in cards), so a Recall card she later deletes or starts over is left as she put it.
 */
export function migrateRetiredCloze(store, langId, now = Date.now()) {
  const all = cards(store, langId);
  const clozeByWord = new Map();
  for (const c of all) {
    if (!isRetired(c) || !c.wordKey) continue;
    if (!clozeByWord.has(c.wordKey)) clozeByWord.set(c.wordKey, []);
    clozeByWord.get(c.wordKey).push(c);
  }
  const out = { made: 0, moved: 0 };
  if (!clozeByWord.size) return out;
  const known = knownKeys(store, langId);
  const caps = captures(store, langId);
  const started = (c) => c.fsrs?.state !== 'new' || (c.fsrs?.reps || 0) > 0;
  const siblings = new Map();
  for (const c of all) {
    if (!clozeByWord.has(c.wordKey) || (c.kind !== 'produce' && c.kind !== 'recognize')) continue;
    if (!siblings.has(c.wordKey)) siblings.set(c.wordKey, []);
    siblings.get(c.wordKey).push(c);
  }
  const remap = new Map();

  for (const [wk, list] of clozeByWord) {
    const w = store.get(wk);
    const pick = (kind) => {
      const of = (siblings.get(wk) || []).filter((c) => c.kind === kind);
      return of.find(started) || of[0] || null;
    };
    let produce = pick('produce');
    let recognize = pick('recognize');
    const open = list.filter((c) => !c.suspended);
    if (w && !known.has(wk) && open.length && !list.some((c) => c.retiredAt)) {
      const best = [...open].sort((a, b) =>
        (b.fsrs?.stability || 0) - (a.fsrs?.stability || 0)
        || (b.fsrs?.reps || 0) - (a.fsrs?.reps || 0)
        || (a.createdAt || 0) - (b.createdAt || 0))[0];
      const lemma = w.lemma || wk.split(':').slice(2).join(':');
      const make = (kind) => {
        const id = `${kind}-${langId}-${fold(lemma)}`;
        const card = {
          id, lang: langId, kind, wordKey: wk, captureId: null,
          fsrs: started(best) ? { ...best.fsrs } : newSchedule(now), suspended: false, createdAt: best.createdAt || now,
        };
        store.put(`card:${id}`, card);
        out.made++;
        return card;
      };
      if (produce) {
        if (!started(produce) && started(best)) {
          store.update(`card:${produce.id}`, (c) => c && { ...c, fsrs: { ...best.fsrs } });
          out.moved++;
        }
      } else if ((w.meaning || '').trim() || caps.some((c) => c.lemma === w.lemma && (c.meaning || '').trim())) produce = make('produce');
      else if (!recognize) recognize = make('recognize');
      for (const c of open) store.update(`card:${c.id}`, (x) => x && { ...x, retiredAt: now });
    }
    const target = produce || recognize;
    if (target) for (const c of list) remap.set(c.id, target.id);
  }
  remapMixes(store, langId, remap, now);
  return out;
}

/**
 * Once per account: space cards already in review for the 85% recall target (they were timed for 90%).
 * Only ever later, never sooner; new and learning cards are left alone, and so are hidden languages'.
 * Returns how many moved.
 */
export function migrateRetention85(store) {
  const ids = new Set(langs(store).map((l) => l.id));
  if (!ids.size || store.get('settings')?.retentionMigrated === RETENTION) return 0;
  let moved = 0;
  for (const c of store.list('card:')) {
    if (!ids.has(c.lang) || !isScheduled(c) || c.fsrs?.state !== 'review' || !(c.fsrs.last > 0) || !(c.fsrs.stability > 0)) continue;
    const due = c.fsrs.last + intervalDays(c.fsrs.stability) * DAY;
    if (due <= (c.fsrs.due || 0)) continue;
    store.put(`card:${c.id}`, { ...c, fsrs: { ...c.fsrs, due } });
    moved++;
  }
  store.put('settings', { ...(store.get('settings') || {}), retentionMigrated: RETENTION });
  return moved;
}

const isRecognize = (c) => c.kind === 'recognize' || c.kind === 'sign-recognize';
/** She set this word past Seen (setWordStage), and it has a harder card to practise instead. */
const skipsRecognize = (store, c) => !isRetired(c) && PRODUCTION.has(c.kind) && !c.suspended && !!c.wordKey && !!store.get(c.wordKey)?.skipEarlier;

/**
 * Sets of wordKeys whose `recognize` (or `sign-recognize`) card rests: because its production card is
 * settled, or (`skipped`) because she set the word past Seen. `patterns`: the same for a pattern whose
 * `pattern-produce` is settled. Worked out, never stored on the card, so its schedule is untouched
 * and it comes back if her recall card is paused.
 */
function restingRecognizeSets(store, allCards) {
  const skipped = new Set(allCards.filter((c) => skipsRecognize(store, c)).map((c) => c.wordKey));
  const spoken = new Set();
  const signed = new Set();
  const pats = new Set();
  for (const c of allCards) {
    if (!isSettled(c)) continue;
    if (c.kind === 'pattern-produce' && c.patternKey) pats.add(c.patternKey);
    else if (!c.wordKey) continue;
    else if (c.kind === 'produce') spoken.add(c.wordKey);
    else if (c.kind === 'sign-produce') signed.add(c.wordKey);
  }
  return { spoken, signed, skipped, patterns: pats };
}

function isRestingIn(c, sets) {
  if (c?.kind === 'pattern-recognize') return sets.patterns.has(c.patternKey);
  if (!c?.wordKey) return false;
  if (isRecognize(c) && sets.skipped.has(c.wordKey)) return true;
  if (c.kind === 'recognize') return sets.spoken.has(c.wordKey);
  if (c.kind === 'sign-recognize') return sets.signed.has(c.wordKey);
  return false;
}

/** True when a Recognize card is resting: its word's or pattern's Recall card is settled, or she set the word past Seen. */
export function isCardResting(store, card) {
  if (card?.kind === 'pattern-recognize') return !!card.patternKey && cards(store, card.lang).some((c) => c.patternKey === card.patternKey && c.kind === 'pattern-produce' && isSettled(c));
  if (!card?.wordKey || (card.kind !== 'recognize' && card.kind !== 'sign-recognize')) return false;
  const prodKind = card.kind === 'sign-recognize' ? 'sign-produce' : 'produce';
  return cards(store, card.lang).some((c) => c.wordKey === card.wordKey && ((c.kind === prodKind && isSettled(c)) || skipsRecognize(store, c)));
}

function inferReviewSlot(store, r) {
  if (r.slot) return r.slot;
  const c = store.get(`card:${r.cardId}`);
  if (!c) {
    const cid = String(r.cardId || '');
    if (cid.startsWith('conj-')) return 'unlock';
    return 'word';
  }
  if (c.kind === 'conj') return 'unlock';
  if (c.patternKey) return c.kind === 'pattern-recognize' ? 'pattern' : 'unlock';
  if (c.kind === 'recognize' || c.kind === 'sign-recognize') return 'word';
  if (c.wordKey && VOCAB_KINDS.has(c.kind)) {
    const easier = cards(store, c.lang).some((o) =>
      o.wordKey === c.wordKey && !o.suspended && VOCAB_KINDS.has(o.kind) && KIND_ORDER(o) < KIND_ORDER(c));
    return easier ? 'unlock' : 'word';
  }
  return 'word';
}

function inferWordTier(store, r) {
  if (r.tier) return r.tier;
  const c = store.get(`card:${r.cardId}`);
  const w = c?.wordKey ? store.get(c.wordKey) : null;
  if (!w) return 'normal';
  if (w.priority === 'first') return 'first';
  if (w.priority === 'later') return 'later';
  return 'normal';
}

/** Mistake cards reviewed before they left daily review: they count toward nothing. */
const isFixReview = (r) => r.kind === 'fix' || String(r.cardId || '').startsWith('fix-');

/** Breakdown of today's completed reviews for one language (or all when langId is null). */
export function todaySlots(store, langId, now = Date.now()) {
  const from = startOfDay(now);
  const out = { word: 0, normalWord: 0, firstWord: 0, startNow: 0, pattern: 0, unlock: 0, dueReviewDone: 0, freshDone: 0 };
  for (const r of store.list('review:')) {
    if (r.at < from || (langId && r.lang !== langId) || isFixReview(r)) continue;
    if (r.before === 'new') {
      const slot = inferReviewSlot(store, r);
      if (slot === 'startNow') {
        out.startNow++;
      } else if (slot === 'word') {
        out.word++;
        const tier = inferWordTier(store, r);
        if (tier === 'normal') out.normalWord++;
        else if (tier === 'first') out.firstWord++;
      } else if (slot in out) {
        out[slot]++;
      }
      out.freshDone++;
    } else if (r.before === 'review') {
      out.dueReviewDone++;
    }
  }
  return out;
}

/** New words already started today (they count against `newPerDay`). */
export function newStartedToday(store, langId, now) {
  return todaySlots(store, langId, now).word;
}

/** New patterns already started today (they count against `newPatternsPerDay`). */
export function newPatternsStartedToday(store, langId, now) {
  return todaySlots(store, langId, now).pattern;
}

/**
 * Single source of truth for the untouched-word introduction line for one language:
 * `startOn` ("Start today") → `priority: 'first'` → normal words alternating between
 * most-recently-met captures and longest-waiting backlog words → expired `later` words → words she
 * sent back with "Not now" (not again the same day). A word she met today ("Learn it") but hasn't
 * tried yet goes ahead of the other normal words, and holds its turn in the alternation.
 * Each entry: `{ wordKey, card, tier, fresh, createdAt }`.
 */
export function newWordLine(store, langId, now = Date.now()) {
  const known = knownKeys(store, langId);
  const from = startOfDay(now);
  const allLang = cards(store, langId).filter((c) => isScheduled(c) || isRetired(c));
  const restSets = restingRecognizeSets(store, allLang);

  // A word is "started" once any of its vocab cards has left `new` (excluding conj). A retired Fill-in
  // counts, so a word she only practised that way never looks brand new again.
  const startedVocab = new Set();
  const vocabByWord = new Map();
  for (const c of allLang) {
    if (!c.wordKey || !VOCAB_KINDS.has(c.kind)) continue;
    if (c.fsrs.state !== 'new') startedVocab.add(c.wordKey);
    if (c.suspended || isRetired(c) || known.has(c.wordKey) || isRestingIn(c, restSets)) continue;
    if (!vocabByWord.has(c.wordKey)) vocabByWord.set(c.wordKey, []);
    vocabByWord.get(c.wordKey).push(c);
  }

  const latestCap = new Map();
  for (const cap of captures(store, langId)) {
    if (!cap.lemma) continue;
    const wk = wordKey(langId, cap.lemma);
    const at = cap.createdAt || 0;
    if (at > (latestCap.get(wk) || 0)) latestCap.set(wk, at);
  }

  const startNowList = [];
  const firstList = [];
  const normalItems = [];
  const laterList = [];
  const metList = [];
  const bumpedList = [];

  for (const [wk, list] of vocabByWord) {
    if (startedVocab.has(wk)) continue;
    const newCards = list.filter((c) => c.fsrs.state === 'new');
    if (!newCards.length) continue;
    const w = store.get(wk) || {};
    if (w.priority === 'later' && (w.laterUntil || 0) > now) continue;
    newCards.sort((a, b) => KIND_ORDER(a) - KIND_ORDER(b) || (a.createdAt || 0) - (b.createdAt || 0));
    const entryCard = newCards[0];
    const createdAt = Math.min(...newCards.map((c) => c.createdAt || 0));
    const capAt = latestCap.get(wk) || 0;
    const item = { wordKey: wk, card: entryCard, createdAt, capAt };
    if (w.startOn && w.startOn <= from) startNowList.push({ ...item, tier: 'startNow', fresh: capAt > 0 });
    else if (w.priority === 'first') firstList.push({ ...item, tier: 'first', fresh: capAt > 0 });
    else if (w.priority === 'later') laterList.push({ ...item, tier: 'later', fresh: capAt > 0 });
    else if (w.bumpedAt && capAt <= w.bumpedAt) { // saving it again brings it back
      if (w.bumpedAt < from) bumpedList.push({ ...item, tier: 'normal', fresh: false, bumpedAt: w.bumpedAt });
    } else if (w.metAt >= from) metList.push({ ...item, tier: 'normal', fresh: capAt > 0, metAt: w.metAt });
    else normalItems.push(item);
  }

  const byOldest = (a, b) => a.createdAt - b.createdAt;
  startNowList.sort(byOldest);
  firstList.sort(byOldest);
  laterList.sort(byOldest);
  metList.sort((a, b) => a.metAt - b.metAt);
  bumpedList.sort((a, b) => a.bumpedAt - b.bumpedAt);

  const freshPool = normalItems.filter((x) => x.capAt > 0).sort((a, b) => b.capAt - a.capAt);
  const backlogPool = [...normalItems].sort(byOldest);
  const picked = new Set();
  const normalMixed = [];
  let fi = 0;
  let bi = 0;
  const normalWordsDone = todaySlots(store, langId, now).normalWord;
  // Alternate fresh capture vs. oldest backlog using ONLY normal-tier introductions so grading
  // Start-today or First-priority words never flips normal fresh/backlog parity mid-session.
  let side = (Math.floor(from / DAY) + normalWordsDone + metList.length) % 2;

  while (normalMixed.length < normalItems.length) {
    const takeFresh = () => {
      while (fi < freshPool.length && picked.has(freshPool[fi].wordKey)) fi++;
      if (fi >= freshPool.length) return false;
      const it = freshPool[fi++];
      picked.add(it.wordKey);
      normalMixed.push({ ...it, tier: 'normal', fresh: true });
      return true;
    };
    const takeBacklog = () => {
      while (bi < backlogPool.length && picked.has(backlogPool[bi].wordKey)) bi++;
      if (bi >= backlogPool.length) return false;
      const it = backlogPool[bi++];
      picked.add(it.wordKey);
      normalMixed.push({ ...it, tier: 'normal', fresh: false });
      return true;
    };
    const ok = side === 0 ? (takeFresh() || takeBacklog()) : (takeBacklog() || takeFresh());
    if (!ok) break;
    side = 1 - side;
  }

  return [...startNowList, ...firstList, ...metList, ...normalMixed, ...laterList, ...bumpedList];
}

/**
 * Whether a card's word should be shown (word, sentence, meaning) before it's ever asked: none of its
 * word cards has started, and she hasn't met it today. Spoken languages only.
 */
export function needsMeeting(store, card, now = Date.now()) {
  if (!card?.wordKey || card.fsrs?.state !== 'new' || !VOCAB_KINDS.has(card.kind)) return false;
  const w = store.get(card.wordKey);
  if (!w || w.metAt >= startOfDay(now) || store.get(`lang:${card.lang}`)?.signed) return false;
  return !cards(store, card.lang).some((c) => c.wordKey === card.wordKey && VOCAB_KINDS.has(c.kind) && c.fsrs.state !== 'new');
}

/** "Learn it" on a new word: she has seen what it means, so its card can ask her today. */
export function meetWord(store, key, now = Date.now()) {
  store.update(key, (w) => w && { ...w, metAt: now });
}

/** "Not now" on a new word: to the very back of the new-word line. Her cards for it stay as they are. */
export function bumpWord(store, key, now = Date.now()) {
  store.update(key, (w) => w && { ...w, bumpedAt: now, metAt: null, startOn: null, priority: null, laterUntil: null });
}

export function knownKeys(store, langId) {
  return new Set(store.list('word:').filter((w) => (w.knownAt || w.stageOverride === 5) && (!langId || w.lang === langId)).map((w) => wordKey(w.lang, w.lemma)));
}

/**
 * Internal queue builder for one language (or all languages when langId is null):
 * 1. Due learning/relearning cards come first (never buried by themselves).
 * 2. Due review cards (one per word/pattern per day; lower-stability card wins, siblings held for tomorrow),
 *    the best remembered first, up to `dailyCards` a day. The rest wait (`overflowDue`). `extra` raises
 *    today's limit for these only ("Review 10 more"), never for new words.
 * 3. Fresh lanes (all respecting 1 card per word/pattern per day), in whatever room the day's reviews
 *    leave under `dailyCards`, filled in this order:
 *    - Unlocks: next ladder card of already-started words/patterns once gating card is `settled`,
 *      capped at `newPerDay` as a burst guard (`conj` unlocks once `recognize` is settled).
 *    - Word introductions: up to `newPerDay` from `newWordLine` (alternating fresh capture & oldest backlog)
 *    - Pattern introductions: up to `newPatternsPerDay` (default 1), separate from `newPerDay`
 *    Start-today promises come on top, past every limit.
 * 4. Fresh cards are interleaved evenly through `dueReview` using today's completed counts so
 *    stopping early still delivers new words and grading/Undo causes zero jitter.
 * Mistake (`fix`) cards are never here (see `isScheduled`), so one can't hold back its word's own cards.
 */
function buildQueue(store, langId, now = Date.now(), { extra = 0 } = {}) {
  const known = knownKeys(store, langId);
  const ids = langId ? [langId] : langs(store).map((l) => l.id);
  const { newPerDay: limit, newPatternsPerDay: patLimit, dailyCards: perDay } = settings(store);
  const dailyCards = Math.max(1, Number(perDay) || 25);
  const from = startOfDay(now);
  const doneToday = cardsDoneToday(store, ids, from);

  const dueLearning = [];
  const dueReviewAll = [];
  const heldDue = [];
  const laterReview = new Set(); // words/patterns with a review still coming due before midnight
  const startNow = [];
  const freshAll = [];
  const breakdown = { due: 0, newWords: 0, patterns: 0, unlocks: 0 };
  let totalDueDone = 0;
  let totalFreshDone = 0;

  // First the reviews of every language: what they leave of the day's cards is the room for new ones.
  const perLang = ids.map((id) => {
    // Retired Fill-in cards stay in `rawLang` as history, the way paused cards do.
    const rawLang = cards(store, id).filter((c) => isScheduled(c) || isRetired(c));
    const restSets = restingRecognizeSets(store, rawLang);
    const active = rawLang.filter((c) => !c.suspended && !isRetired(c) && !(c.wordKey && known.has(c.wordKey)) && !isRestingIn(c, restSets));
    const slots = todaySlots(store, id, now);
    totalDueDone += slots.dueReviewDone;
    totalFreshDone += slots.freshDone;

    // Track which card IDs of each word/pattern have already been reviewed today.
    const seenToday = new Map();
    for (const c of rawLang) {
      if (c.fsrs.last && c.fsrs.last >= from && sib(c)) {
        if (!seenToday.has(sib(c))) seenToday.set(sib(c), new Set());
        seenToday.get(sib(c)).add(c.id);
      }
    }
    const otherSeenToday = (c) => {
      const k = sib(c);
      if (!k) return false;
      const set = seenToday.get(k);
      if (!set || !set.size) return false;
      return set.size > 1 || !set.has(c.id);
    };
    const anySeenToday = (k) => !!(k && seenToday.get(k)?.size);

    const taken = new Set();

    // 1a. Learning / relearning cards due now (return immediately, never buried by themselves).
    const learningDue = active
      .filter((c) => (c.fsrs.state === 'learning' || c.fsrs.state === 'relearning') && c.fsrs.due <= now)
      .sort((a, b) => a.fsrs.due - b.fsrs.due);
    for (const c of learningDue) {
      const k = sib(c);
      if (k && taken.has(k)) {
        heldDue.push(c);
        continue;
      }
      if (k) taken.add(k);
      dueLearning.push(c);
    }

    // 1b. Review cards due now (one per word/pattern per day; lower stability first; siblings held for tomorrow).
    const revDue = active.filter((c) => c.fsrs.state === 'review' && c.fsrs.due <= now);
    const bySib = new Map();
    for (const c of revDue) {
      const k = sib(c) || c.id;
      if (!bySib.has(k)) bySib.set(k, []);
      bySib.get(k).push(c);
    }
    const langDueRev = [];
    for (const [, group] of bySib) {
      const k = sib(group[0]);
      if (k && taken.has(k)) {
        for (const c of group) heldDue.push(c);
        continue;
      }
      const eligible = [];
      for (const c of group) {
        if (otherSeenToday(c)) heldDue.push(c);
        else eligible.push(c);
      }
      if (!eligible.length) continue;
      eligible.sort((a, b) => (a.fsrs.stability || 0) - (b.fsrs.stability || 0) || a.fsrs.due - b.fsrs.due || KIND_ORDER(a) - KIND_ORDER(b));
      langDueRev.push(eligible[0]);
      if (k) taken.add(k);
      for (let i = 1; i < eligible.length; i++) heldDue.push(eligible[i]);
    }
    dueReviewAll.push(...langDueRev);

    for (const c of active) {
      if (c.fsrs.state !== 'review' || c.fsrs.due <= now || c.fsrs.due > from + DAY || c.fsrs.last >= from) continue;
      const k = sib(c) || c.id;
      if (!taken.has(k) && !otherSeenToday(c)) laterReview.add(k);
    }
    return { id, rawLang, restSets, slots, taken, anySeenToday };
  });

  dueReviewAll.sort((a, b) => retrievability(b.fsrs, now) - retrievability(a.fsrs, now) || a.fsrs.due - b.fsrs.due);
  const reviewBudget = Math.max(0, dailyCards + extra - doneToday);
  const cappedDueReview = dueReviewAll.slice(0, reviewBudget);
  const overflowDue = dueReviewAll.slice(reviewBudget);
  const freshRoom = Math.max(0, dailyCards - doneToday - dueReviewAll.length - laterReview.size);
  let room = freshRoom;
  let wordRoom = 0;
  let wordsOwed = false;

  for (const { id, rawLang, restSets, slots, taken, anySeenToday } of perLang) {
    // Group active cards by wordKey & patternKey for unlock / pattern checks.
    const byWord = new Map();
    const byPat = new Map();
    for (const c of rawLang) {
      if (c.wordKey && !known.has(c.wordKey)) {
        if (!byWord.has(c.wordKey)) byWord.set(c.wordKey, []);
        byWord.get(c.wordKey).push(c);
      }
      if (c.patternKey) {
        if (!byPat.has(c.patternKey)) byPat.set(c.patternKey, []);
        byPat.get(c.patternKey).push(c);
      }
    }

    // 2. Unlocks: next ladder card of already-started words & patterns once gating card is `settled`,
    // capped at `newPerDay` purely as a burst guard. `conj` unlocks as soon as `recognize` is settled.
    let unlockLeft = Math.min(Math.max(0, limit - slots.unlock), room);
    const langUnlocks = [];
    if (unlockLeft > 0) {
      const unlockCands = [];
      const hasDrilledTenses = drilledTenses(store, id).length > 0;

      for (const [wk, list] of byWord) {
        if (taken.has(wk) || anySeenToday(wk)) continue;
        const vocab = list.filter((c) => VOCAB_KINDS.has(c.kind) && !c.suspended && !isRetired(c) && !isRestingIn(c, restSets));
        const startedVocab = list.filter((c) => VOCAB_KINDS.has(c.kind) && c.fsrs.state !== 'new');
        if (!startedVocab.length) continue;

        // Next vocab follow-up card (listen / produce): requires the furthest active started vocab card
        // to be settled, OR lets the next card through when every started vocab card has been paused.
        const unstartedVocab = vocab.filter((c) => c.fsrs.state === 'new').sort((a, b) => KIND_ORDER(a) - KIND_ORDER(b) || (a.createdAt || 0) - (b.createdAt || 0));
        // A Recognize card she skipped doesn't gate anything: it rests, so it would never settle.
        const skippedRec = (c) => isRecognize(c) && restSets.skipped.has(wk);
        const activeStartedVocab = startedVocab.filter((c) => !c.suspended && !isRetired(c) && !skippedRec(c)).sort((a, b) => KIND_ORDER(b) - KIND_ORDER(a));
        let vocabCand = null;
        if (unstartedVocab.length) {
          // An unstarted Recognize card doesn't wait for a harder one (a known word she starts again at
          // Seen): once that one settled, Recognize would rest, and never be shown at all.
          // Only Recognize: a new listening card still waits its turn.
          if (activeStartedVocab.length && (isSettled(activeStartedVocab[0]) || isRecognize(unstartedVocab[0]))) {
            vocabCand = { card: unstartedVocab[0], since: activeStartedVocab[0].fsrs.last || 0 };
          } else if (!activeStartedVocab.length) {
            vocabCand = { card: unstartedVocab[0], since: Math.max(...startedVocab.map((c) => c.fsrs.last || c.createdAt || 0)) };
          }
        }

        // Conjugation unlock: once `recognize` is settled (or for words without active recognize, once another active started vocab card is settled).
        let conjCand = null;
        const conjNew = hasDrilledTenses ? list.find((c) => c.kind === 'conj' && !c.suspended && c.fsrs.state === 'new') : null;
        if (conjNew) {
          const recCard = list.find((c) => c.kind === 'recognize' && !c.suspended && !skippedRec(c));
          const prodCard = list.find((c) => c.kind === 'produce' && !c.suspended);
          const gate = recCard
            ? (isSettled(recCard) ? recCard : (isSettled(prodCard) ? prodCard : null))
            : activeStartedVocab.find((c) => isSettled(c)) || null;
          if (gate) conjCand = { card: conjNew, since: gate.fsrs.last || 0 };
        }

        // At most one card per word per day: vocab follow-up goes ahead of conj when both become eligible on the same day.
        const chosen = vocabCand || conjCand;
        if (chosen) unlockCands.push({ key: wk, ...chosen });
      }

      for (const [pk, list] of byPat) {
        if (taken.has(pk) || anySeenToday(pk)) continue;
        const started = list.filter((c) => c.fsrs.state !== 'new');
        if (!started.length) continue;
        const unstarted = list.filter((c) => !c.suspended && c.fsrs.state === 'new' && !isRestingIn(c, restSets)).sort((a, b) => KIND_ORDER(a) - KIND_ORDER(b));
        if (!unstarted.length) continue;
        const activeStarted = started.filter((c) => !c.suspended);
        const gate = activeStarted.find((c) => isSettled(c));
        if (gate) unlockCands.push({ key: pk, card: unstarted[0], since: gate.fsrs.last || 0 });
        else if (!activeStarted.length) unlockCands.push({ key: pk, card: unstarted[0], since: Math.max(...started.map((c) => c.fsrs.last || c.createdAt || 0)) });
      }

      unlockCands.sort((a, b) => a.since - b.since || KIND_ORDER(a.card) - KIND_ORDER(b.card) || (a.card.createdAt || 0) - (b.card.createdAt || 0));
      for (const u of unlockCands) {
        if (unlockLeft <= 0) break;
        if (taken.has(u.key)) continue;
        taken.add(u.key);
        langUnlocks.push(u.card);
        unlockLeft--;
        room--;
        breakdown.unlocks++;
      }
    }

    // 3. Word introductions (from newWordLine — Start-today promises & First-priority words first, then up to `newPerDay`).
    const line = newWordLine(store, id, now);
    const wordSlots = Math.min(Math.max(0, limit - slots.word), room);
    let wordLeft = wordSlots;
    wordRoom += wordSlots;
    wordsOwed ||= limit > slots.word;
    const langFirstWords = [];
    const langWordIntros = [];
    for (const item of line) {
      const isStartNow = item.tier === 'startNow';
      if (!isStartNow && wordLeft <= 0) break;
      if (taken.has(item.wordKey) || anySeenToday(item.wordKey)) continue;
      taken.add(item.wordKey);
      if (isStartNow) {
        startNow.push(item.card);
      } else {
        (item.tier === 'first' ? langFirstWords : langWordIntros).push(item.card);
        wordLeft--;
        room--;
      }
      breakdown.newWords++;
    }

    // 4. Pattern introductions: up to `newPatternsPerDay` (default 1), separate from `newPerDay`.
    let patLeft = Math.min(Math.max(0, patLimit - slots.pattern), room);
    const langPats = [];
    if (patLeft > 0) {
      const untouchedPats = [];
      for (const [pk, list] of byPat) {
        if (taken.has(pk) || anySeenToday(pk)) continue;
        if (list.some((c) => c.fsrs.state !== 'new')) continue;
        const avail = list.filter((c) => !c.suspended && c.fsrs.state === 'new').sort((a, b) => KIND_ORDER(a) - KIND_ORDER(b) || (a.createdAt || 0) - (b.createdAt || 0));
        if (!avail.length) continue;
        untouchedPats.push({ pk, card: avail[0], createdAt: Math.min(...avail.map((c) => c.createdAt || 0)) });
      }
      untouchedPats.sort((a, b) => a.createdAt - b.createdAt || a.pk.localeCompare(b.pk));
      for (const item of untouchedPats) {
        if (patLeft <= 0) break;
        taken.add(item.pk);
        langPats.push(item.card);
        patLeft--;
        room--;
        breakdown.patterns++;
      }
    }

    // New words and follow-ups take turns, so "¡Palabra nueva!" cards don't bunch up.
    freshAll.push(...langFirstWords, ...langPats, ...weave(langWordIntros, slots.word - slots.firstWord, langUnlocks, slots.unlock));
  }

  dueLearning.sort((a, b) => a.fsrs.due - b.fsrs.due);
  breakdown.due = dueLearning.length + cappedDueReview.length;

  // Interleave fresh cards evenly through the day's reviews using today's completed counts (invariant across grades & Undo).
  const queue = [...dueLearning, ...startNow, ...weave(cappedDueReview, totalDueDone, freshAll, totalFreshDone + startNow.length)];
  return {
    queue, heldDue, overflowDue, breakdown, doneToday, dailyCards, wordRoom,
    capReached: doneToday >= dailyCards,
    // The day's reviews leave no room for the new words she still has coming today.
    newWordsPaused: wordsOwed && freshRoom === 0,
    laterReview: laterReview.size,
    // Cards still allowed today once the queue is done, for reviews coming due later on.
    laterRoom: Math.max(0, dailyCards - doneToday - cappedDueReview.length - freshAll.length),
  };
}

/** Two lists spread evenly through each other, given how many of each are already done today. */
function weave(a, aDone, b, bDone) {
  const out = [];
  const aTotal = aDone + a.length;
  const bTotal = bDone + b.length;
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const takeA = j >= b.length || (i < a.length && (aDone + i + 1) / aTotal <= (bDone + j + 1) / bTotal);
    out.push(takeA ? a[i++] : b[j++]);
  }
  return out;
}

/**
 * How many of today's `dailyCards` are used up: each card counts once, however often it came back.
 * "Start today" cards are past the limit, so they never count, on any of their reviews that day.
 */
function cardsDoneToday(store, ids, from) {
  const today = store.list('review:').filter((r) => r.at >= from && ids.includes(r.lang) && !isFixReview(r));
  const startNow = new Set(today.filter((r) => r.slot === 'startNow').map((r) => r.cardId));
  return new Set(today.map((r) => r.cardId).filter((id) => !startNow.has(id))).size;
}

/** Today's cards in order. `opts.extra`: how many due reviews to allow past the daily limit. */
export function dueQueue(store, langId, now = Date.now(), opts = {}) {
  return buildQueue(store, langId, now, opts).queue;
}

/** Ids of the cards in today's queue: a due card outside it is waiting for another day. */
export const todayIds = (store, langId, now = Date.now()) =>
  cached(store, `today:${langId}:${Math.floor(now / 60_000)}`, () => new Set(dueQueue(store, langId, now).map((c) => c.id)));

/** Accurate counts of today's review queue (separating brand-new words from follow-ups and patterns). */
export function queueSummary(store, langId, now = Date.now()) {
  const { queue, breakdown, overflowDue, doneToday, dailyCards, capReached, newWordsPaused } = buildQueue(store, langId, now);
  return { total: queue.length, ...breakdown, overflowCount: overflowDue.length, doneToday, dailyCards, capReached, newWordsPaused };
}

/** Started cards that come due after `now` (not paused, resting, retired, or of known words). */
function comingUp(store, langId, now) {
  const known = knownKeys(store, langId);
  const allLang = cards(store, langId).filter(isScheduled);
  const restSets = restingRecognizeSets(store, allLang);
  return allLang.filter((c) => !c.suspended && !(c.wordKey && known.has(c.wordKey)) && !isRestingIn(c, restSets) && c.fsrs.state !== 'new' && c.fsrs.due > now);
}

/**
 * Where today's review stands for one language. `fresh`: due cards not yet seen today (the day's
 * real work). `again`: cards already reviewed today that came back (learning steps). The review
 * counts as done once she reviewed today and nothing fresh is left, so a card coming back a few
 * minutes later no longer unticks it. `next`: when the next card comes due (when nothing is due);
 * reviews over the daily limit (`overflowCount`) come tomorrow. `later`: cards coming back today.
 */
export function reviewStatus(store, langId, now = Date.now(), opts = {}) {
  const from = startOfDay(now);
  const { queue: due, heldDue, overflowDue, breakdown, doneToday, dailyCards, capReached, newWordsPaused, laterReview, laterRoom } = buildQueue(store, langId, now, opts);
  const fresh = due.filter((c) => !(c.fsrs.last && c.fsrs.last >= from));
  const again = due.length - fresh.length;
  const reviewedToday = store.list('review:').some((r) => (!langId || r.lang === langId) && r.at >= from);
  const tomorrow = from + DAY;
  const coming = comingUp(store, langId, now);
  const upcoming = [
    ...coming.map((c) => (c.fsrs.state === 'review' && !laterRoom ? Math.max(c.fsrs.due, tomorrow) : c.fsrs.due)),
    ...[...heldDue, ...overflowDue].map(() => tomorrow),
  ];
  const next = upcoming.length ? Math.min(...upcoming) : null;
  const nextCount = next == null ? 0 : Math.min(dailyCards, upcoming.filter((d) => d < startOfDay(next) + DAY).length);
  const steps = coming.filter((c) => c.fsrs.state !== 'review' && c.fsrs.due < tomorrow).length;
  return {
    due, fresh, again, reviewedToday, done: reviewedToday && !fresh.length, next, nextCount, breakdown,
    later: steps + Math.min(laterRoom, laterReview),
    overflowCount: overflowDue.length, doneToday, dailyCards, capReached, newWordsPaused,
  };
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

/**
 * Delete a word with its cards and saved sentences. Its mistakes stay, and so do their cards: they're
 * hers to retire or delete, and still practised under Past mistakes.
 */
export function deleteWord(store, langId, lemma) {
  const key = wordKey(langId, lemma);
  cards(store, langId).filter((c) => c.wordKey === key && c.kind !== 'fix').forEach((c) => store.remove(`card:${c.id}`));
  captures(store, langId).filter((c) => c.lemma === lemma).forEach((c) => store.remove(`capture:${c.id}`));
  store.remove(key);
}

/** The stage a word has earned by itself (cards holding, diario, "I've used it"), whatever she set by hand. */
export function earnedStage(store, langId, lemma) {
  const w = words(store, langId).find((x) => x.key === wordKey(langId, lemma));
  return w ? stageOf({ ...w, stageFloor: null, stageOverride: null, knownAt: null }, w.cards, usedLemmas(store, langId).has(w.lemma)) : 0;
}

/**
 * She says where a word is: 1 Seen, 2 Recognize, 3 Recall (the Library's save sheet). It's a floor, so
 * reviews and the diario still take it higher. Past Seen, its Recognize card rests; no card is paused,
 * reset or deleted. Up only (her decision, 2026-12-23): a word she's learning never moves down, and only
 * Undo takes a move back. A word marked known can start again at any stage. A card is only added when
 * the word would have nothing to practise at that stage, and never to a word whose cards she paused.
 */
export function setWordStage(store, langId, lemma, stage, now = Date.now()) {
  const key = ensureWord(store, langId, lemma, { now });
  const at = stageMap(store, langId).get(store.get(key).lemma) ?? 1;
  if (at < KNOWN && stage < at) return;
  store.update(key, (w) => ({ ...w, stageFloor: stage > 1 ? stage : null, skipEarlier: stage > 1, stageOverride: null, knownAt: null }));
  const mine = cards(store, langId).filter((c) => c.wordKey === key && VOCAB_KINDS.has(c.kind) && !isRetired(c));
  if (mine.length && mine.every((c) => c.suspended)) return;
  const signed = !!store.get(`lang:${langId}`)?.signed;
  const [rec, prod] = signed ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce'];
  const askable = signed || !!store.get(key).meaning;
  let add = [];
  if (stage > 1) {
    if (!mine.some((c) => PRODUCTION.has(c.kind))) add = askable ? [prod] : mine.length ? [] : [rec];
  } else {
    add = defaultPracticeKinds({ signed, stage, prefs: settings(store).practice }).filter((k) => k === rec || (k === prod && askable));
    if (!add.length && !mine.length) add = [rec];
  }
  addWordCards(store, langId, lemma, add, now);
}

const MOVED_DOWN_S = 1; // days: below stages.js HOLD, so the card has to hold again

/**
 * She moves a word to any level by hand, up or down (the level tiles on its page): 1 Seen, 2 Recognize,
 * 3 Recall, 4 Use, 5 Known. Moving down, the cards that had earned a higher level come due now and must
 * hold again (their reviews are kept), and earlier diario entries stop counting as Use. It isn't pinned:
 * from there it climbs as usual.
 */
export function moveWord(store, langId, lemma, stage, now = Date.now()) {
  const key = ensureWord(store, langId, lemma, { now });
  const clear = { stageOverride: null, stageFloor: null, skipEarlier: false, knownAt: null, usedAt: null };
  if (stage === 4) return void store.update(key, (w) => ({ ...w, ...clear, usedAt: now }));
  store.update(key, (w) => ({ ...w, ...clear, unusedAt: now }));
  if (stage === KNOWN) return void markKnown(store, langId, lemma, now);
  const above = cards(store, langId).filter((c) => c.wordKey === key && c.fsrs?.state === 'review' && c.fsrs.stability > MOVED_DOWN_S
    && ((stage < 3 && PRODUCTION.has(c.kind)) || (stage < 2 && RECOGNITION.has(c.kind))));
  patchCards(store, above, (c) => ({ fsrs: { ...c.fsrs, stability: MOVED_DOWN_S, due: Math.min(c.fsrs.due, now) } }));
  setWordStage(store, langId, lemma, stage, now);
}

export const LATER_DAYS = 60;

/** A word's place in the new-card line: 'first', 'normal' or 'later' (low priority, back no sooner than 2 months). */
export function setPriority(store, langId, lemma, priority, now = Date.now()) {
  const key = ensureWord(store, langId, lemma, { now });
  store.update(key, (w) => ({ ...w, priority: priority === 'normal' ? null : priority, laterUntil: priority === 'later' ? now + LATER_DAYS * DAY : null, ...(w.bumpedAt ? { bumpedAt: null } : {}) }));
}

/** A new card whose word she set to "Later": review tags it "Low priority". */
export const isLowPriority = (store, card) => card.fsrs?.state === 'new' && !!card.wordKey && store.get(card.wordKey)?.priority === 'later';

/** The mistake behind a `fix` card (undefined when it was deleted). */
export const mistakeOf = (store, c) => (c?.kind === 'fix' ? store.get(`mistake:${c.mistakeId}`) : undefined);

/**
 * Whether a card can be practised or hand-picked. Paused and retired cards and cards of known words can't; a
 * mistake card can as long as its mistake exists, whatever its word's status or an old pause says.
 */
export function canPractise(store, c, known) {
  if (c.kind === 'fix') return !!mistakeOf(store, c);
  return !c.suspended && !isRetired(c) && !(c.wordKey && known.has(c.wordKey));
}

/** Her mistake cards still to get right (not retired with "Got it"), the most recently made first. */
export function activeFixCards(store, langId) {
  return cards(store, langId)
    .filter((c) => c.kind === 'fix')
    .map((c) => ({ c, m: mistakeOf(store, c) }))
    .filter(({ m }) => m && !isResolved(m))
    .map(({ c, m }) => ({ c, at: mistakeSeenAt(m) || c.createdAt || 0 }))
    .sort((a, b) => b.at - a.at)
    .map(({ c }) => c);
}

/**
 * Practice: cards picked by a filter, for a session that doesn't touch the schedule.
 * `f`: { src (source id), stage (1-4), kind, hardest (true: most forgotten / hardest first),
 * recent (days: words added in the last N days), word (one lemma), ids (explicit card ids),
 * mix (saved mix id), patterns ('0' to exclude patterns), limit }. Paused cards and known words stay out.
 * Mistakes come only when asked for: `kind` naming 'fix' (the newest `limit` she hasn't retired, in
 * any order) or explicit ids (retired ones too).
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
    const picked = cards(store, langId).filter((c) => idSet.has(c.id) && canPractise(store, c, known));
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
  const limit = f.limit || 20;
  const matches = (c) => {
    if (isLegacyConj(c) || !canPractise(store, c, known)) return false;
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
    if (f.hardest && c.fsrs.state === 'new' && totalTenseMisses(c) === 0) return false;
    return true;
  };
  const list = cards(store, langId).filter((c) => c.kind !== 'fix' && matches(c));
  if (f.hardest) {
    const score = (c) => Math.max(c.fsrs.lapses || 0, totalTenseMisses(c));
    list.sort((a, b) => score(b) - score(a) || (b.fsrs.difficulty || 0) - (a.fsrs.difficulty || 0));
    return list.slice(0, limit);
  }
  const fixes = kinds?.has('fix') ? activeFixCards(store, langId).filter(matches).slice(0, limit) : [];
  return shuffle([...list, ...fixes]).slice(0, limit);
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

/** Grade a card: updates its schedule (plus per-tense conjugation stats) and logs the review with its daily slot. */
export function recordReview(store, card, grade, now = Date.now(), { tense = null } = {}) {
  const next = fsrsReview(card.fsrs, grade, now);
  const from = startOfDay(now);
  let slot = null;
  let tier = null;
  if (card.fsrs.state === 'new' && card.kind !== 'fix') {
    if (card.kind === 'conj') slot = 'unlock';
    else if (card.patternKey) {
      const patStarted = cards(store, card.lang).some((c) => c.patternKey === card.patternKey && c.id !== card.id && c.fsrs.state !== 'new');
      slot = patStarted ? 'unlock' : 'pattern';
    } else if (card.wordKey && VOCAB_KINDS.has(card.kind)) {
      const wordStarted = cards(store, card.lang).some((c) => c.wordKey === card.wordKey && c.id !== card.id && VOCAB_KINDS.has(c.kind) && c.fsrs.state !== 'new');
      if (wordStarted) {
        slot = 'unlock';
      } else {
        const w = store.get(card.wordKey) || {};
        if (w.startOn && w.startOn <= from) {
          slot = 'startNow';
          tier = 'startNow';
        } else {
          slot = 'word';
          tier = w.priority === 'first' ? 'first' : w.priority === 'later' ? 'later' : 'normal';
        }
      }
    } else {
      slot = 'word';
    }
  }
  // Its first card has started: "Start today" has done its job.
  if (card.fsrs.state === 'new' && card.wordKey && store.get(card.wordKey)?.startOn) store.update(card.wordKey, (w) => ({ ...w, startOn: null }));

  let updatedCard = { ...card, fsrs: next };
  if (card.kind === 'conj' && !card.tense && tense) {
    const tenseMisses = { ...(card.tenseMisses || {}) };
    const tenseReps = { ...(card.tenseReps || {}) };
    const tenseLast = { ...(card.tenseLast || {}) };
    if (grade === 1) tenseMisses[tense] = (tenseMisses[tense] || 0) + 1;
    let activeTense = card.activeTense || null;
    if (next.state === 'review') {
      // Only advance round-robin once the card graduates / returns to review.
      tenseLast[tense] = now;
      tenseReps[tense] = (tenseReps[tense] || 0) + 1;
      activeTense = null;
    } else {
      // Pin the missed/hard tense so its learning step asks the exact same tense minutes later.
      activeTense = tense;
    }
    updatedCard = { ...updatedCard, activeTense, tenseLast, tenseReps, tenseMisses };
  }

  store.put(`card:${card.id}`, updatedCard);
  store.put(`review:${card.id}:${now}`, {
    cardId: card.id, lang: card.lang, at: now, grade, before: card.fsrs.state,
    kind: card.kind, ...(slot ? { slot } : {}), ...(tier ? { tier } : {}), ...(tense ? { tense } : {}),
    device: store.meta.deviceId,
  });
  return next;
}

/**
 * File captures that arrived from the extension or the phone. Returns how many.
 * One tagged with a hidden language waits as it is: filing it would turn a sign into a Spanish word.
 */
export function fileArrivals(store, now = Date.now(), only = ONLY_LANG) {
  const ids = langs(store, only).map((l) => l.id);
  if (!ids.length) return 0;
  const parked = new Set(only ? ['asl', ...allLangs(store).map((l) => l.id)].filter((id) => !ids.includes(id)) : []);
  let n = 0;
  for (const key of store.keys('capture:')) {
    const raw = store.get(key);
    if (!raw?.arrived || parked.has(raw.lang)) continue;
    const langId = ids.includes(raw.lang) ? raw.lang : ids[0];
    // An item saved before Spotify links were normalized is found by where its link points, not its id.
    const findSource = (m) => findSourceForMedia(store.list('source:').filter((s) => s.lang === langId), m);
    const { capture, source } = normalizeArrival(raw, { lemmatize: lemmatizer(store, langId), langs: ids, fallbackLang: ids[0], now, findSource });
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
 * How many untouched words are waiting in line (from `newWordLine`) and around when a newly added
 * list word (no capture) would start. Captured words join the fresh side and start much sooner.
 * `catchingUp`: reviews fill today's cards, so a date would be a promise it can't keep.
 */
export function newCardsStart(store, langId, now = Date.now(), { captured = false } = {}) {
  const perDay = settings(store).newPerDay;
  const line = newWordLine(store, langId, now);
  const waiting = line.length;
  if (perDay <= 0) return { waiting, offset: Infinity, paused: true, catchingUp: false };
  const { wordRoom: leftToday, newWordsPaused } = buildQueue(store, langId, now);
  // A fresh capture jumps to the front of the fresh side (behind only Start-today / First words).
  const ahead = captured
    ? line.filter((x) => x.tier === 'startNow' || x.tier === 'first').length
    : waiting;
  const offset = ahead < leftToday ? 0 : 1 + Math.floor((ahead - leftToday) / perDay);
  return { waiting, offset, paused: false, catchingUp: newWordsPaused };
}

/**
 * One word's place in `newWordLine`: { n (its new vocab cards), ahead (words before it), offset (days
 * until it starts, or Infinity when newPerDay === 0), paused, catchingUp (reviews fill today's cards), today
 * (Start today is set), first (First in line) }, or null when it has no untouched vocab cards waiting (or has already started).
 */
export function wordStart(store, langId, lemma, now = Date.now()) {
  const key = wordKey(langId, lemma);
  const mine = cards(store, langId).filter((c) => c.wordKey === key && VOCAB_KINDS.has(c.kind));
  const vocab = mine.filter((c) => !c.suspended && !isRetired(c));
  if (!vocab.length || mine.some((c) => c.fsrs.state !== 'new')) return null;
  const w = store.get(key) || {};
  if (w.knownAt || w.stageOverride === 5) return null;
  if (w.priority === 'later' && (w.laterUntil || 0) > now) {
    const restDays = Math.max(1, Math.ceil((w.laterUntil - startOfDay(now)) / DAY));
    return { n: vocab.length, ahead: 0, offset: restDays, today: false, first: false, later: true, paused: false, catchingUp: false };
  }
  const from = startOfDay(now);
  const perDay = settings(store).newPerDay;
  const line = newWordLine(store, langId, now);
  const idx = line.findIndex((x) => x.wordKey === key);
  const ahead = idx >= 0 ? idx : line.length;
  const today = !!w.startOn && w.startOn <= from;
  if (perDay <= 0 && !today) {
    return { n: vocab.length, ahead, offset: Infinity, today: false, first: w.priority === 'first', paused: true, catchingUp: false };
  }
  const { wordRoom: leftToday, newWordsPaused } = buildQueue(store, langId, now);
  const soonest = today || ahead < leftToday ? 0 : 1 + Math.floor((ahead - leftToday) / Math.max(1, perDay));
  const offset = idx < 0 && w.bumpedAt >= from ? Math.max(1, soonest) : soonest; // "Not now" today: not again today
  return { n: vocab.length, ahead, offset, today, first: w.priority === 'first', paused: false, catchingUp: newWordsPaused && !today };
}

/** Start a word sooner: 'today' (first today, past the daily limit), 'week' (first in line), or null (undo both). */
export function startSooner(store, langId, lemma, when, now = Date.now()) {
  const key = ensureWord(store, langId, lemma, { now });
  store.update(key, (w) => ({ ...w, startOn: when === 'today' ? startOfDay(now) : null, priority: when === 'week' || when === 'today' ? 'first' : w.priority === 'first' ? null : w.priority, laterUntil: when ? null : w.laterUntil, ...(when && w.bumpedAt ? { bumpedAt: null } : {}) }));
}

/** "today", "tomorrow", "Thursday", "Jan 3": a day `offset` days from now. */
export function dayText(offset, now = Date.now()) {
  if (!Number.isFinite(offset)) return 'paused';
  if (offset <= 0) return 'today';
  if (offset === 1) return 'tomorrow';
  const d = new Date(startOfDay(now) + offset * DAY + 12 * 3600_000);
  return offset < 7 ? d.toLocaleDateString('en', { weekday: 'long' }) : d.toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

/**
 * Cards to do on each of the next `days` days, at most `dailyCards` a day: what doesn't fit moves on to
 * the next day, as it will in review. Today is its queue plus what still comes back or comes due later;
 * its held siblings and overflow start tomorrow.
 */
export function dueByDay(store, langId, now = Date.now(), days = 7) {
  const from = startOfDay(now);
  const out = Array.from({ length: days }, (_, i) => ({ at: from + i * DAY, n: 0 }));
  const { queue, heldDue, overflowDue, dailyCards, laterRoom } = buildQueue(store, langId, now);
  let steps = 0; // learning steps back today: past the limit, like in review
  for (const c of comingUp(store, langId, now)) {
    const i = Math.floor((c.fsrs.due - from) / DAY);
    if (i === 0 && c.fsrs.state !== 'review') steps++;
    else if (i < days) out[i].n++;
  }
  let carry = heldDue.length + overflowDue.length;
  out.forEach((d, i) => {
    const all = d.n + (i ? carry : 0);
    const n = Math.min(all, i ? dailyCards : laterRoom);
    carry = (i ? 0 : carry) + all - n;
    d.n = n;
  });
  out[0].n += queue.length + steps;
  return out;
}

/** For a toast after adding words: "18 already waiting, so these start around Thursday." Call it before adding. */
export function paceText(store, langId, now = Date.now(), opts = {}) {
  const { waiting, offset, paused, catchingUp } = newCardsStart(store, langId, now, opts);
  if (paused) return 'New words per day is set to 0 in Settings.';
  const when = catchingUp ? 'after you catch up on reviews' : dayText(offset, now);
  if (!waiting) return `They start ${when}, ${settings(store).newPerDay} new a day.`;
  if (catchingUp) return `${waiting} ${waiting === 1 ? 'word' : 'words'} waiting, so these start ${when}.`;
  if (offset <= 0) return `${waiting} waiting, and these start today.`;
  return `${waiting} words waiting, so these start ${offset === 1 ? 'tomorrow' : `around ${when}`}.`;
}
