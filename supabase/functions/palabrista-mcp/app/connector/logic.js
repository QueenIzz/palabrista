// The AI assistant connector's tools (supabase/functions/palabrista-mcp): the assistant reads her
// words, fills in example sentences, grammar notes and pictures, adds new words and cards, sets a
// word's status (known / learning / paused), fixes words filed under the wrong base word, saves
// mistakes from her diario or a conversation (with a category, counted when repeated), reads them
// back by category, rewords old ones she OKs (update_mistakes), lists the words she keeps missing, adds and changes patterns (structures with
// their own cards), and saves and reads her level.
// Every write returns what changed; bulk writes take dry_run. Nothing is ever deleted except by
// refile_word (the misfiled word and a duplicate card).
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
//   contrast: optional one-line note vs a near-synonym or confusable in her bank
//   image:    { url, thumb, credit, page }  nouns only; shown instead of English on Recall cards
//   region:   'spain' | 'latam' | 'any' (also on each example)
//   conjExamples: { pres|pret|impf|fut|cond|subj: { text, en, form } }  verbs: the sentence shown in
//             the Conjugation answer for that tense
//   filledAt: when Claude last filled it
// Words it adds carry addedVia: 'connector', cards it makes via: 'connector'.
// Patterns (pattern:<lang>:<id>, model/patterns.js): structures with their own two cards; Claude
// adds them, edits their sentences, and can mark one used (usedAt: the Use stage).

import { fold, tokenize } from '../model/text.js';
import { primaryPos } from '../model/synonyms.js';
import { newSchedule } from '../model/fsrs.js';
import { cleanAlts } from '../model/mistakes.js';
import { newId } from '../data/keys.js';
import { STARTERS, PATTERN_KINDS, makePattern, patternKey, findPattern, matchFromName } from '../model/patterns.js';

export class ToolError extends Error {}

const WORD_KINDS = new Set(['recognize', 'produce', 'sign-recognize', 'sign-produce']);
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const nowIso = (after) => new Date(Math.max(Date.now(), after ? Date.parse(after) + 1 : 0)).toISOString();
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const SKILLS = ['listening', 'reading', 'speaking', 'writing'];
const str = (x, max = 2000) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
const DAY_MS = 86_400_000;
const STATUSES = ['known', 'learning', 'paused'];
// Where a word or an example is said this way: Spain, Latin America, or anywhere (grifo / llave).
const REGIONS = ['spain', 'latam', 'any'];
// Conjugation tenses (model/conjugate.js TENSES).
const TENSE_IDS = ['pres', 'pret', 'impf', 'fut', 'cond', 'subj'];
// What a mistake is about. A fixed list, so counts add up instead of drifting ("preposition" vs "prepositions").
export const MISTAKE_CATEGORIES = ['gender', 'agreement', 'article', 'ser-estar', 'por-para', 'preposition', 'verb-tense', 'subjunctive', 'conjugation', 'pronoun', 'word-choice', 'word-order', 'false-friend', 'other'];
// Her own table of how each kind of mistake is going.
export const CATEGORY_STATUS = { struggling: 'Me cuesta', improving: 'Mejorando', mastered: 'Ya lo domino' };
// Where a mistake was made; `where` is what the app shows.
const SOURCES = { diario: 'Diario', voice: 'Voice chat', chat: 'Chat', class: 'Class', other: 'Other' };
// Claude's fields it may clear (never her meaning, notes or kind of word).
const CLEARABLE = ['examples', 'conj_examples', 'grammar', 'contrast', 'image', 'region'];
const WORD_FIELDS = ['meaning', 'pos', 'grammar', 'contrast', 'examples', 'conjExamples', 'image', 'region'];

export const INSTRUCTIONS = `Palabrista is one person's language-learning app (Spanish and ASL so far). These tools read and change her real words.

What a word is: a base word (lemma) she is learning, with her meaning, her notes, and review cards. She meets words in videos and books; "met_as" lists the exact forms and sentences she saved. Each word has a status: learning (cards in review), known (she knew it already: its cards stay out of review), paused (every card paused) or no_cards.

Finding words (list_words): which: "needs_fill" (the default) finds words to fill. To look a word up, pass lemmas: ["lo", "hermoso"] or search with exact: true (search alone matches any part of the word or its meaning). status: "known", "learning", "paused" or "no_cards" filters by status.

Filling words (fill_words), the main job:
- Find words to fill with list_words (which: "needs_fill"). Do them in batches of 10-20.
- examples: exactly 3 short, natural sentences a native speaker would say (at most ~12 words), everyday topics, intermediate level. Each has "text", an English "en", and "form": the word exactly as written in that sentence.
- Verbs: the FIRST example uses the form she met (the first entry in met_as, if any); the other two use other common forms (another person or tense), so she sees the pattern. Other words: three different everyday uses.
- conj_examples (verbs with a conj card; list_words which: "needs_conj" finds them, "conj_missing" says which tenses): one sentence per tense, { pres, pret, impf, fut, cond, subj }, each { text, en, form } like examples. It is shown in the answer when that tense is practised, so make the tense clearly needed (ayer… for pret, a real "would" for cond, quiero que… for subj), vary the person, and never use vos or vosotros. Tenses you leave out are kept.
- grammar: one or two short lines, only what helps: gender and article for nouns (el/la), irregular or stem-changing forms for verbs, a common set phrase. No grammar lecture.
- contrast: optional one-line note ONLY when a word collides with a near-synonym or confusable in her bank (e.g. pedir vs preguntar). "No meaningful difference in everyday speech" is completely valid for pairs like trozo/pedazo — never invent fake distinctions.
- image: only for concrete, picturable nouns (perro, cuchara, playa), never for verbs, adjectives or abstract nouns. Use find_images, pick a clear photo of the thing itself, and pass its url, thumb, credit and page. If nothing clear comes up, leave it out.
- region: "spain" or "latam" when a word or an example is said mostly in one place (grifo / llave, tarta / pay); leave it out when it is said everywhere. She lives in Texas and visits Madrid, so mention the other region's word in grammar when there is one.
- Fill meaning or pos only when they are empty (her own are never replaced). Never put the Spanish word itself inside meaning (e.g. write "to make fun of", not "to make fun of (burlarse de)"); put reflexive/preposition usage in grammar instead.
- To undo your own work, pass clear: ["examples", "conj_examples", "grammar", "contrast", "image", "region"] (any of them). Her meaning, notes and kind of word are hers and can't be cleared.
- Sign languages (ASL): skip examples and images; grammar notes only if truly useful.

Adding words and cards, when she asks to learn something new or "put it in the app":
- add_words makes new words (with meaning, pos, examples, grammar) and, by default, a recognize and a produce card each. Pass cards: [] for a word with no cards. A word that already exists is skipped: use fill_words and add_cards on it.
- add_cards gives an existing word cards: recognize (word → meaning), produce (meaning → word), conj (one conjugation card per verb, rotating through her active tenses).
- New cards join her new-card line (a few new words a day), so tell her they start soon, not today.

Status (set_status): known, learning or paused, for up to 100 words at once. learning on a known word takes it back into review and gives it a recognize and a produce card if it has none. paused pauses its cards; known keeps its cards out of review. Ask her which words before changing more than a handful.

Mistakes, from her diario or from a conversation:
- From the diario (get_diario, then save_corrections with entry_id), when she asks you to "correct today's diario" or similar: get_diario gives the entry (today's or the latest by default; pass entry_id for another one from "recent"). First show her a rewrite the way a native speaker would say it, keeping her meaning and level.
- From a voice session or a chat: save_corrections with source: "voice" or "chat" (no entry_id), at the end of the session or when she asks.
- She has no Spanish keyboard: never count missing or wrong accents or ñ as mistakes (but write them correctly yourself).
- Save each real mistake (not style choices): wrong (what she said or wrote — include enough surrounding words so it is unambiguous on its own, e.g. "tengo un gripe" rather than bare "un gripe" when the rule depends on tener), right (one clean fix — never put "a / b" alternatives in right; put any other equally right fix in alts), alts (optional list of other equally right fixes), why (the rule in one short English sentence), word (the base word it is about, e.g. "estar" for soy→estoy aburrida) and category (gender, agreement, article, ser-estar, por-para, preposition, verb-tense, subjunctive, conjugation, pronoun, word-choice, word-order, false-friend, other). Each is saved on that word. The same mistake again is counted on the one she has, not saved twice.
- Where they go: not into daily review. The app shows one a day as a hint while she writes her diario ("Get this one right today", recent ones and struggling categories first), and she can drill them whenever she likes under Past mistakes. When she has one down she taps "Got it" and it is resolved: kept, but no longer shown or drilled. If she makes it again, save_corrections reopens it by itself.
- get_mistakes reads them back by category: how many times, when last seen, how many are active or resolved, and her status for it. update_mistake_categories tags older mistakes with a category and sets a category's status: struggling (Me cuesta), improving (Mejorando) or mastered (Ya lo domino). Change a status when she says so, or suggest one from the counts and ask.
- Tidying old mistakes, when she asks ("clean up my old mistakes"): get_mistakes with needs_cleanup: true lists the ones with "a / b" in the fix or too few words to make sense alone, with the diario sentence each came from when there is one. Work in small batches: show her each one before → after and save only those she OKs, with update_mistakes. Take missing words from the diario sentence; with no sentence, ask her or leave it, never invent what she said. Keep the mistake itself the same (same slip, same rule). For one that is clear as it is, pass just its mistake_id, so it leaves the list. Never use save_corrections for this: it would count the mistake again.
- When several mistakes share the same grammar structure (not just a category: e.g. three about "ojalá + subjunctive"), check list_patterns and offer to add a Pattern for it, or to work on the one she has. Patterns are in daily review, mistakes are not. Only offer: never add one unless she says yes.
- Then tell her in a line how many you saved; they show in the app at its next sync.

Patterns: a structure rather than one word ("lo + adjective + que", "acabar de + infinitive", "ojalá + subjunctive"). Each has two cards (pattern-recognize: a Spanish sentence → its meaning; pattern-produce: English → say it with the pattern) and climbs Seen → Recognize → Recall → Use, showing a different example sentence each review. The app finds a pattern in her diario by its match steps and moves it to Use.
- list_patterns shows hers with their stage and cards, and the common starters she hasn't added. When a structure keeps tripping her up, or she asks to practise one, offer to add it: add_patterns with starter (one of the starters) or your own: name ("tan … como"), meaning ("as … as"), hint (one short line, shown only when she asks), 3-5 examples ({ text, en }, short, natural, everyday, each using the pattern), and match (optional: left out, the app reads it from the name the way she writes one, e.g. "tan … como", "acabar de + infinitive", "ojalá + subjunctive").
- match: the steps that find the pattern in her writing, so it reaches Use. Each step is a word ("que"), alternatives ("me|te|se"), any form of a word ("@acabar"), "*" (any one word), "~" (0-3 words), "+" (1-3 words), "INF" (infinitive), "GER" (gerund) or "SUBJ" (subjunctive). E.g. ["@acabar", "de", "INF"], ["ojalá", "~", "SUBJ"], ["tan", "*", "como"]. Keep it tight enough not to match ordinary sentences.
- Gender: the app doesn't know her gender. When the English doesn't say who (I, you), give the other form in alts (text "¡Qué cansada estoy!", alts ["¡Qué cansado estoy!"]), so both count.
- update_pattern changes a pattern's meaning, hint, examples or match, pauses or resumes its cards, or marks it used (mark_used: true) when she uses it correctly and unprompted in a conversation.
- get_weak_words also lists the patterns she keeps missing.

Aiming practice: get_weak_words lists the words she keeps missing (lapses, misses lately, when last reviewed, when due). In a conversation, work a few of them in naturally, and the categories she struggles with from get_mistakes.

Finding her level (save_level), when she asks you to place her or "find my level": talk with her in the language about everyday things, a few turns, harder as it goes; ask what she can read, watch and say. Then save one CEFR level (A1-C2) per skill she showed (listening, reading, speaking, writing), a two-line summary, and the next thing to work on. Say what you saved. get_level reads it back, with the levels saved before.

Safety: every write returns what changed (before and after). For a bulk change (more than a few words), run it first with dry_run: true, show her the summary, and save only when she agrees.

Manners: after a batch, say in a line or two what you filled or fixed. Never delete her words, cards, notes or diario: pausing, set_status and clear cover what is needed.`

const DRY = { type: 'boolean', description: 'true: check and show what would change, save nothing.' };
const EXAMPLE = { type: 'object', properties: { text: { type: 'string' }, en: { type: 'string' }, form: { type: 'string' }, region: { type: 'string', enum: REGIONS } }, required: ['text', 'en', 'form'] };
const PEXAMPLE = { type: 'object', properties: { text: { type: 'string' }, en: { type: 'string' }, alts: { type: 'array', items: { type: 'string' }, description: 'Other right ways to say it (the other gender).' } }, required: ['text', 'en'] };
const IMAGE = { type: 'object', properties: { url: { type: 'string' }, thumb: { type: 'string' }, credit: { type: 'string' }, page: { type: 'string' } }, required: ['url'] };
const CATEGORY = { type: 'string', enum: MISTAKE_CATEGORIES };
const RO = { readOnlyHint: true, openWorldHint: false };
const RW = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const TOOLS = [
  {
    name: 'get_overview',
    title: 'Overview',
    description: 'Her languages and, for each, how many words there are, how many have cards, and how many still need filling (no example sentences yet).',
    inputSchema: { type: 'object', properties: {} },
    annotations: RO,
  },
  {
    name: 'list_words',
    title: 'List words',
    description: 'Her words in one language, newest first, with meaning, notes, grammar, examples, picture, status, cards and the forms/sentences she met them in. which: "needs_fill" (has cards, no examples yet; the default when nothing else is asked), "needs_conj" (verbs with a conjugation card and no sentence for some tense), "carded" (has cards), "all". To look words up use lemmas, or search with exact: true.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string', description: 'Language id from get_overview, e.g. "es".' },
        which: { type: 'string', enum: ['needs_fill', 'needs_conj', 'carded', 'all'] },
        lemmas: { type: 'array', items: { type: 'string' }, description: 'Exactly these base words.' },
        search: { type: 'string', description: 'Words whose base word or meaning contains this (exact matches first).' },
        exact: { type: 'boolean', description: 'With search: only the base word that is exactly this.' },
        status: { type: 'string', enum: ['known', 'learning', 'paused', 'no_cards'] },
        limit: { type: 'number', default: 20, description: 'At most 100.' },
        offset: { type: 'number', default: 0 },
      },
      required: ['lang'],
    },
    annotations: RO,
  },
  {
    name: 'fill_words',
    title: 'Fill words',
    description: 'Add example sentences, grammar notes, a region and (nouns only) a picture to words, or clear your own. Fills meaning/pos only where empty. Fields left out are kept as they are. Returns before/after for each change.',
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
              examples: { type: 'array', items: EXAMPLE },
              conj_examples: { type: 'object', description: 'Verbs only: one sentence per tense, shown in that tense\'s Conjugation answer. Tenses left out are kept.', properties: Object.fromEntries(TENSE_IDS.map((t) => [t, EXAMPLE])) },
              grammar: { type: 'string' },
              contrast: { type: 'string', description: 'Optional one-line contrast with a near-synonym or confusable in her bank. Leave empty if none.' },
              meaning: { type: 'string', description: 'Only used if the word has no meaning yet.' },
              pos: { type: 'string', description: 'Kind of word, e.g. "verb, -er, irregular" or "noun, m.". Only used if empty.' },
              image: IMAGE,
              region: { type: 'string', enum: REGIONS, description: 'Where the word is said: spain, latam, or any.' },
              clear: { type: 'array', items: { type: 'string', enum: CLEARABLE }, description: 'Your fields to empty (never hers).' },
              remove_image: { type: 'boolean' },
            },
            required: ['lemma'],
          },
        },
        dry_run: DRY,
      },
      required: ['lang', 'words'],
    },
    annotations: RW,
  },
  {
    name: 'add_words',
    title: 'Add words',
    description: 'Add new words she wants to learn, with meaning and (optionally) examples, grammar, region and a picture, and their cards (recognize and produce by default; cards: [] for none). Words that exist are skipped. A form she has filed under another word goes to that word.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        words: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              lemma: { type: 'string', description: 'The base word: infinitive for verbs, masculine singular for adjectives.' },
              meaning: { type: 'string' },
              pos: { type: 'string', description: 'e.g. "verb, -ar" or "noun, f.".' },
              examples: { type: 'array', items: EXAMPLE },
              grammar: { type: 'string' },
              contrast: { type: 'string', description: 'Optional one-line contrast with a near-synonym or confusable in her bank. Leave empty if none.' },
              image: IMAGE,
              region: { type: 'string', enum: REGIONS },
              cards: { type: 'array', items: { type: 'string', enum: ['recognize', 'produce', 'conj'] }, description: 'Default recognize and produce. conj makes one rotating conjugation card per verb (enters daily review after the verb is started and at least one tense is active in Study).' },
            },
            required: ['lemma', 'meaning'],
          },
        },
        dry_run: DRY,
      },
      required: ['lang', 'words'],
    },
    annotations: RW,
  },
  {
    name: 'add_cards',
    title: 'Add cards',
    description: 'Give existing words review cards: recognize (word → meaning), produce (meaning → word), conj (one conjugation card per verb, rotating through her active tenses). Cards a word already has are not made twice.',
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
              kinds: { type: 'array', items: { type: 'string', enum: ['recognize', 'produce', 'conj'] }, description: 'conj makes one rotating conjugation card per verb (enters daily review once the verb is started and at least one tense is active in Study).' },
            },
            required: ['lemma', 'kinds'],
          },
        },
        dry_run: DRY,
      },
      required: ['lang', 'words'],
    },
    annotations: RW,
  },
  {
    name: 'set_status',
    title: 'Set status',
    description: 'Mark words known (she already knows them: cards out of review), learning (back into review; makes recognize and produce cards if it has none) or paused (cards paused). Up to 100 at once. Returns each word\'s status before and after.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        status: { type: 'string', enum: STATUSES },
        lemmas: { type: 'array', items: { type: 'string' } },
        dry_run: DRY,
      },
      required: ['lang', 'status', 'lemmas'],
    },
    annotations: RW,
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
    annotations: RO,
  },
  {
    name: 'save_corrections',
    title: 'Save corrections',
    description: 'Save her real mistakes, from a diario entry (entry_id) or a conversation (source: "voice" or "chat"). Each is saved on its word, for hints while she writes her diario and optional Past mistakes practice (not daily review). The same mistake again (same wrong and right) is counted on the one she has instead of saved twice, and reopened if she had resolved it.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        entry_id: { type: 'string', description: 'From get_diario, for diario corrections.' },
        source: { type: 'string', enum: Object.keys(SOURCES), description: 'Where the mistakes were made; "diario" when entry_id is given.' },
        mistakes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              wrong: { type: 'string', description: 'What she said or wrote, with enough surrounding words so it is unambiguous on its own (e.g. "tengo un gripe", not bare "un gripe").' },
              right: { type: 'string', description: 'One clean fix. Do not put "a / b" alternatives here; use alts instead.' },
              alts: { type: 'array', items: { type: 'string' }, description: 'Optional other equally right fixes.' },
              why: { type: 'string', description: 'The rule, one short English sentence.' },
              word: { type: 'string', description: 'The base word the mistake is about, e.g. "estar".' },
              category: CATEGORY,
            },
            required: ['wrong', 'right'],
          },
        },
        dry_run: DRY,
      },
      required: ['lang', 'mistakes'],
    },
    annotations: RW,
  },
  {
    name: 'get_mistakes',
    title: 'Read her mistakes',
    description: 'Her mistakes grouped by category, most frequent first: how many times, first and last seen, where (diario, voice, chat), how many are active or resolved (she tapped "Got it"), her status for the category (Me cuesta / Mejorando / Ya lo domino) and the latest few.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        category: { type: 'string', description: 'Only this category ("uncategorized" for untagged ones).' },
        since: { type: 'string', description: 'Only mistakes seen since this day, YYYY-MM-DD.' },
        examples: { type: 'number', default: 3, description: 'How many recent mistakes per category, at most 10.' },
        needs_cleanup: { type: 'boolean', description: 'true: instead of categories, list the old mistakes that may need rewording (a slash in the fix, or very few words) and why, for update_mistakes.' },
        limit: { type: 'number', default: 20, description: 'With needs_cleanup: how many, at most 50.' },
        offset: { type: 'number', default: 0, description: 'With needs_cleanup: skip this many.' },
      },
      required: ['lang'],
    },
    annotations: RO,
  },
  {
    name: 'update_mistakes',
    title: 'Reword mistakes',
    description: 'Reword mistakes she already has (mistake_id from get_mistakes), in place: its card, times made, dates and resolved state stay as they are. Pass only the fields that change. Show her before → after and get her OK first. A mistake_id with no fields marks it as checked and fine. One that would become the same as another of her mistakes is left alone (conflicts).',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        mistakes: {
          type: 'array',
          maxItems: 50,
          items: {
            type: 'object',
            properties: {
              mistake_id: { type: 'string' },
              wrong: { type: 'string', description: 'What she said, with enough words to be clear on its own.' },
              right: { type: 'string', description: 'One clean fix, no "a / b".' },
              alts: { type: 'array', items: { type: 'string' }, description: 'Every other equally right fix (replaces the old list; [] clears it).' },
              why: { type: 'string', description: 'The rule, one short English sentence.' },
              word: { type: 'string', description: 'The base word it is about.' },
            },
            required: ['mistake_id'],
          },
        },
        dry_run: DRY,
      },
      required: ['lang', 'mistakes'],
    },
    annotations: RW,
  },
  {
    name: 'update_mistake_categories',
    title: 'Update mistake categories',
    description: 'Tag mistakes with a category (mistake_id from get_mistakes) and/or set her status for a category: struggling (Me cuesta), improving (Mejorando), mastered (Ya lo domino), with an optional short note.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        tag: { type: 'array', items: { type: 'object', properties: { mistake_id: { type: 'string' }, category: CATEGORY }, required: ['mistake_id', 'category'] } },
        statuses: { type: 'array', items: { type: 'object', properties: { category: CATEGORY, status: { type: 'string', enum: Object.keys(CATEGORY_STATUS) }, note: { type: 'string' } }, required: ['category', 'status'] } },
        dry_run: DRY,
      },
      required: ['lang'],
    },
    annotations: RW,
  },
  {
    name: 'list_patterns',
    title: 'List patterns',
    description: 'Her patterns (structures she practises, like "lo + adjective + que") with meaning, hint, example sentences, match steps, stage (seen / recognize / recall / use) and cards; and the common starter patterns she has not added yet.',
    inputSchema: { type: 'object', properties: { lang: { type: 'string' } }, required: ['lang'] },
    annotations: RO,
  },
  {
    name: 'add_patterns',
    title: 'Add patterns',
    description: 'Add patterns, each with its two cards (pattern-recognize, pattern-produce). Pass starter: the id of a common one from list_patterns, or your own: name, meaning, hint, 3-5 examples and match. A pattern already there (same starter or name) is skipped.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        patterns: { type: 'array', maxItems: 30, items: { type: 'object', properties: {
          starter: { type: 'string', description: 'A starter id from list_patterns; nothing else needed.' },
          name: { type: 'string' }, meaning: { type: 'string' }, hint: { type: 'string' },
          examples: { type: 'array', items: PEXAMPLE },
          match: { type: 'array', items: { type: 'string' }, description: 'Steps: a word, "a|b", "@lemma", "*", "~", "+", "INF", "GER", "SUBJ".' },
        } } },
        dry_run: DRY,
      },
      required: ['lang', 'patterns'],
    },
    annotations: RW,
  },
  {
    name: 'update_pattern',
    title: 'Change a pattern',
    description: 'Change one pattern: meaning, hint, examples (replaces them all) or add_examples, match; paused (true pauses its cards, false resumes); mark_used: true when she used it correctly on her own (it reaches Use), false to undo that.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' }, id: { type: 'string', description: 'The pattern id from list_patterns.' },
        meaning: { type: 'string' }, hint: { type: 'string' },
        examples: { type: 'array', items: PEXAMPLE }, add_examples: { type: 'array', items: PEXAMPLE },
        match: { type: 'array', items: { type: 'string' } },
        paused: { type: 'boolean' }, mark_used: { type: 'boolean' },
        dry_run: DRY,
      },
      required: ['lang', 'id'],
    },
    annotations: RW,
  },
  {
    name: 'get_weak_words',
    title: 'Words she keeps missing',
    description: 'The words whose cards she keeps forgetting, weakest first: lapses, misses in the last `days` days, last reviewed, when due, and how many days each card holds. For steering a conversation toward what she is actually forgetting.',
    inputSchema: {
      type: 'object',
      properties: {
        lang: { type: 'string' },
        limit: { type: 'number', default: 15, description: 'At most 50.' },
        days: { type: 'number', default: 30 },
      },
      required: ['lang'],
    },
    annotations: RO,
  },
  {
    name: 'save_level',
    title: 'Save her level',
    description: 'Save her CEFR level per skill (A1-C2) after a placement chat, with a short summary and the next thing to work on. Skills left out keep their level; the levels it replaces go into the history.',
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
    annotations: RW,
  },
  {
    name: 'get_level',
    title: 'Read her level',
    description: 'Her saved CEFR level per skill, the summary and next step from the last placement, and the levels saved before (newest first).',
    inputSchema: { type: 'object', properties: { lang: { type: 'string' } }, required: ['lang'] },
    annotations: RO,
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
    // Mistake cards are practice only (never in daily review), so they say nothing about a word's
    // status, whether it needs filling, or how well she remembers it. Nor do retired Fill-in cards.
    if (!c.value || c.value.lang !== lang || !c.value.wordKey || c.value.kind === 'fix' || c.value.kind === 'cloze') continue;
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

const isKnown = (w) => w.stageOverride === 5 || (!!w.knownAt && !w.usedAt);
const dateOf = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');

/** known (she knew it already), learning (cards in review), paused (every card paused) or no_cards. */
function statusOf(w, cards) {
  if (isKnown(w)) return 'known';
  if (!cards.length) return 'no_cards';
  if (cards.every((c) => c.suspended)) return 'paused';
  return 'learning';
}

/** The tenses a verb has no sentence for yet. */
const conjMissing = (w) => TENSE_IDS.filter((t) => !w.conjExamples?.[t]?.text);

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
    ...(w.contrast ? { contrast: w.contrast } : {}),
    examples: w.examples || [],
    ...(w.conjExamples && Object.keys(w.conjExamples).length ? { conj_examples: w.conjExamples } : {}),
    ...(cards.some((c) => c.kind === 'conj') && conjMissing(w).length ? { conj_missing: conjMissing(w) } : {}),
    image: w.image || null,
    region: w.region || undefined,
    status: statusOf(w, cards),
    known: isKnown(w),
    cards: cards.map((c) => ({ kind: c.kind, ...(c.tense ? { tense: c.tense } : {}), reviews: c.fsrs?.reps || 0, lapses: c.fsrs?.lapses || 0, state: c.fsrs?.state || 'new', paused: !!c.suspended })),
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
      patterns: (await db.list(`pattern:${l.id}:`)).filter((r) => r.value).length,
    });
  }
  return { languages: out };
}

async function listWords(db, args) {
  const lang = str(args.lang, 40);
  await loadLang(db, lang);
  const { words, cardsBy, capsBy } = await wordData(db, lang);
  const search = fold(str(args.search, 100));
  const lemmas = Array.isArray(args.lemmas) ? new Set(args.lemmas.map((x) => fold(str(x, 100))).filter(Boolean)) : null;
  const status = args.status ? str(args.status, 20) : null;
  if (status && !['known', 'learning', 'paused', 'no_cards'].includes(status)) throw new ToolError('status must be known, learning, paused or no_cards.');
  // Looking something up searches every word unless `which` says otherwise.
  const which = args.which || (search || lemmas || status ? 'all' : 'needs_fill');
  const exact = !!args.exact;
  const limit = Math.max(1, Math.min(100, Number(args.limit) || 20));
  const offset = Math.max(0, Number(args.offset) || 0);
  const rank = (w) => (w.lemma === search ? 0 : w.lemma.startsWith(search) ? 1 : 2);
  const picked = words
    .filter((r) => r.value)
    .filter((r) => which === 'all' || (cardsBy.has(r.key) && (which === 'carded' || (which === 'needs_conj' ? cardsBy.get(r.key).some((c) => c.kind === 'conj') && conjMissing(r.value).length > 0 : !r.value.examples?.length))))
    .filter((r) => !lemmas || lemmas.has(r.value.lemma))
    .filter((r) => !search || (exact ? r.value.lemma === search : r.value.lemma.includes(search) || (r.value.meaning || '').toLowerCase().includes(search)))
    .filter((r) => !status || statusOf(r.value, cardsBy.get(r.key) || []) === status)
    .sort((a, b) => (search ? rank(a.value) - rank(b.value) : 0) || (b.value.createdAt || 0) - (a.value.createdAt || 0));
  return {
    total: picked.length,
    offset,
    words: picked.slice(offset, offset + limit).map((r) => describe(r, cardsBy, capsBy)),
    more: offset + limit < picked.length,
  };
}

/* ── writing ─────────────────────────────────────────────────────────────────────────────── */

/** Read, change, write back only if nobody changed it meanwhile; a few tries. */
async function update(db, key, change, dry = false) {
  for (let i = 0; i < 4; i++) {
    const row = await db.get(key);
    const live = row && !row.deleted ? row.value : null;
    const next = change(live);
    if (next === undefined) return live;
    if (dry) return next;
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

function cleanRegion(x, lemma) {
  if (x === undefined || x === null || x === '') return undefined;
  const v = str(x, 10).toLowerCase();
  if (!REGIONS.includes(v)) throw new ToolError(`"${lemma}": region must be one of ${REGIONS.join(', ')}.`);
  return v;
}

function cleanExamples(list, lemma) {
  if (!Array.isArray(list)) throw new ToolError(`examples for "${lemma}" must be a list.`);
  const out = list.slice(0, 5).map((e) => {
    const region = cleanRegion(e?.region, lemma);
    return { text: str(e?.text, 300), en: str(e?.en, 300), form: str(e?.form, 60), ...(region ? { region } : {}) };
  }).filter((e) => e.text);
  for (const e of out) {
    if (e.form && !e.text.toLocaleLowerCase('es').includes(e.form.toLocaleLowerCase('es'))) throw new ToolError(`"${lemma}": form "${e.form}" isn't in the sentence "${e.text}". "form" must be written exactly as in the sentence.`);
  }
  return out;
}

/** { tense: { text, en, form } }: every tense must be one the app drills, with its form in the sentence. */
function cleanConjExamples(map, lemma) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) throw new ToolError(`conj_examples for "${lemma}" must be an object like { "cond": { text, en, form } }.`);
  if (!/(ar|er|ir|ír)(se)?$/.test(lemma)) throw new ToolError(`"${lemma}": conj_examples are for verbs.`);
  const out = {};
  for (const [tense, e] of Object.entries(map)) {
    if (!TENSE_IDS.includes(tense)) throw new ToolError(`"${lemma}": "${tense}" isn't a tense here; use ${TENSE_IDS.join(', ')}.`);
    const [ex] = cleanExamples([e], lemma);
    if (!ex?.form) throw new ToolError(`"${lemma}" (${tense}): needs text, en and form.`);
    out[tense] = ex;
  }
  return out;
}

function cleanImage(img, lemma) {
  const url = str(img?.url, 1000);
  if (!/^https:\/\//.test(url)) throw new ToolError(`"${lemma}": the picture needs an https url.`);
  const thumb = str(img.thumb, 1000);
  return { url, thumb: /^https:\/\//.test(thumb) ? thumb : url, credit: str(img.credit, 300), page: str(img.page, 1000) };
}

/** A field as a diff shows it: examples as their sentences, a picture as its url, empty as null. */
const shown = (k, v) => {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return null;
  if (k === 'examples') return v.map((e) => e.text);
  if (k === 'conjExamples') return Object.keys(v).length ? Object.fromEntries(TENSE_IDS.filter((t) => v[t]).map((t) => [t, v[t].text])) : null;
  if (k === 'image') return v.url || null;
  return v;
};

/** What changed between two versions of a record: [{ field, before, after }]. */
function diff(before, after, fields) {
  const out = [];
  for (const f of fields) {
    const a = shown(f, before?.[f]), b = shown(f, after?.[f]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ field: f, before: a, after: b });
  }
  return out;
}

/** Check one word's fill before anything is written. */
function readFill(item, lemma, l) {
  const examples = item.examples !== undefined ? cleanExamples(item.examples, lemma) : undefined;
  const conjExamples = item.conj_examples ? cleanConjExamples(item.conj_examples, lemma) : undefined;
  const image = item.image ? cleanImage(item.image, lemma) : undefined;
  const region = cleanRegion(item.region, lemma);
  if (l.signed && image) throw new ToolError('Pictures are for spoken-language nouns only.');
  const clear = new Set(Array.isArray(item.clear) ? item.clear.map((c) => str(c, 20)) : []);
  for (const c of clear) if (!CLEARABLE.includes(c)) throw new ToolError(`"${lemma}": clear takes only ${CLEARABLE.join(', ')}. Her meaning, notes and kind of word are hers: never cleared.`);
  if (item.remove_image) clear.add('image');
  return { examples, conjExamples, image, region, clear };
}

/** Apply a fill to a copy of the word: clear first, then set; meaning and pos only when empty. */
function applyFill(w, item, { examples, conjExamples, image, region, clear }) {
  const next = { ...w };
  for (const c of clear) if (c === 'conj_examples') next.conjExamples = null; else next[c] = c === 'examples' ? [] : (c === 'grammar' || c === 'contrast') ? '' : null;
  if (examples) next.examples = examples;
  if (conjExamples) next.conjExamples = { ...(next.conjExamples || {}), ...conjExamples };
  if (item.grammar !== undefined && !clear.has('grammar')) next.grammar = str(item.grammar, 600);
  if (item.contrast !== undefined && !clear.has('contrast')) next.contrast = str(item.contrast, 300);
  if (image) next.image = image;
  if (region) next.region = region;
  if (str(item.meaning, 300) && !next.meaning) {
    next.meaning = str(item.meaning, 300);
    next.meaningFrom = null;
    delete next.meaningRev;
  }
  if (str(item.pos, 80) && !next.pos) next.pos = str(item.pos, 80);
  return next;
}

const dryNote = 'Dry run: nothing was saved. Call again without dry_run to save.';

async function fillWords(db, args) {
  const lang = str(args.lang, 40);
  const l = await loadLang(db, lang);
  if (!Array.isArray(args.words) || !args.words.length) throw new ToolError('words is empty.');
  if (args.words.length > 50) throw new ToolError('At most 50 words at a time.');
  const dry = !!args.dry_run;
  // check everything before writing anything
  const items = args.words.map((item) => {
    const lemma = fold(str(item?.lemma, 100));
    return lemma && { item, lemma, fill: readFill(item, lemma, l) };
  }).filter(Boolean);
  const done = [];
  const missing = [];
  for (const { item, lemma, fill } of items) {
    let before = null;
    const saved = await update(db, `word:${lang}:${lemma}`, (w) => {
      if (!w) return undefined;
      before = w;
      const next = applyFill(w, item, fill);
      return diff(w, next, WORD_FIELDS).length ? { ...next, filledAt: Date.now() } : undefined;
    }, dry);
    if (!saved) missing.push(lemma);
    else {
      const changes = diff(before, saved, WORD_FIELDS);
      done.push({ lemma, changes: changes.length ? changes : 'nothing new' });
    }
  }
  return {
    ...(dry ? { dry_run: true } : {}),
    filled: done,
    not_found: missing.length ? missing : undefined,
    note: [dry && dryNote, missing.length && 'Words not found were skipped: check the spelling with list_words, or add them with add_words.'].filter(Boolean).join(' ') || undefined,
  };
}

/* ── new words and cards ─────────────────────────────────────────────────────────────────── */

/** `${wordKey}|${kind}` for her word cards and `${wordKey}|conj` for unified conjugation cards. */
async function cardIndex(db, lang) {
  const have = new Set();
  for (const r of await db.list('card:')) {
    const c = r.value;
    if (!c || c.lang !== lang || !c.wordKey) continue;
    if (WORD_KINDS.has(c.kind)) have.add(`${c.wordKey}|${c.kind}`);
    if (c.kind === 'conj' && !c.tense) have.add(`${c.wordKey}|conj`);
  }
  return have;
}

const defaultKinds = (l) => (l.signed ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce']);
const cardLabel = (s) => s.kind;

/** The cards asked for, checked: [{ kind }]. Conjugation cards need a verb whose pos says so (1 card per verb). */
function cardSpecs(l, lemma, pos, kinds, tenses) {
  if (!Array.isArray(kinds)) throw new ToolError(`"${lemma}": cards must be a list of kinds.`);
  const out = [];
  for (const k0 of kinds) {
    const k = str(k0, 20);
    if (l.signed) {
      const kk = k.startsWith('sign-') ? k : `sign-${k}`;
      if (kk !== 'sign-recognize' && kk !== 'sign-produce') throw new ToolError(`"${lemma}": sign cards are recognize or produce.`);
      out.push({ kind: kk });
    } else if (k === 'recognize' || k === 'produce') out.push({ kind: k });
    else if (k === 'conj') {
      if (!/(ar|er|ir|ír)$/.test(lemma) || primaryPos(pos) !== 'verb') throw new ToolError(`"${lemma}": conj cards are for verbs, and the word's pos must say "verb" (set it with fill_words pos, e.g. "verb, -ar"; it only fills an empty pos).`);
      if (Array.isArray(tenses)) {
        for (const t of tenses.map((x) => str(x, 8))) {
          if (!TENSE_IDS.includes(t)) throw new ToolError(`"${lemma}": tense "${t}" isn't one of ${TENSE_IDS.join(', ')}.`);
        }
      }
      out.push({ kind: 'conj' });
    } else throw new ToolError(`"${lemma}": card kinds are recognize (word → meaning), produce (meaning → word) and conj (conjugation).`);
  }
  return out;
}

/** Make the cards a word doesn't have yet. Returns { made, had } as labels. */
async function makeCards(db, lang, lemma, specs, have, now, dry) {
  const wk = `word:${lang}:${lemma}`;
  const made = [], had = [];
  for (const s of specs) {
    const sig = `${wk}|${s.kind}`;
    if (have.has(sig)) { had.push(cardLabel(s)); continue; }
    have.add(sig);
    const id = s.kind === 'conj' ? `conj-${lang}-${lemma}` : newId(now);
    const extra = s.kind === 'conj' ? { activeTense: null, tenseLast: {}, tenseReps: {}, tenseMisses: {} } : {};
    const card = { id, lang, kind: s.kind, wordKey: wk, captureId: null, fsrs: newSchedule(now), suspended: false, createdAt: now, via: 'connector', ...extra };
    await update(db, `card:${id}`, (c) => c || card, dry);
    made.push(cardLabel(s));
  }
  return { made, had };
}

const drilledTenses = async (db, lang) => (await db.get(`conjdrill:${lang}`))?.value?.tenses || null;

async function addWords(db, args) {
  const lang = str(args.lang, 40);
  const l = await loadLang(db, lang);
  if (!Array.isArray(args.words) || !args.words.length) throw new ToolError('words is empty.');
  if (args.words.length > 50) throw new ToolError('At most 50 words at a time.');
  const dry = !!args.dry_run;
  const now = Date.now();
  const drilled = await drilledTenses(db, lang);
  // check everything first, and follow her fixes (a form she filed under another word)
  const items = [];
  for (const item of args.words) {
    let lemma = fold(str(item?.lemma, 100));
    if (!lemma) continue;
    const fix = await db.get(`lemmafix:${lang}:${lemma}`);
    const filedFrom = fix && !fix.deleted && fix.value?.lemma && fix.value.lemma !== lemma ? lemma : undefined;
    if (filedFrom) lemma = fix.value.lemma;
    const fill = readFill(item, lemma, l);
    const specs = cardSpecs(l, lemma, str(item.pos, 80), item.cards ?? defaultKinds(l), item.tenses ?? drilled);
    items.push({ item, lemma, fill, specs, filedFrom });
  }
  const have = await cardIndex(db, lang);
  const added = [], skipped = [];
  const notes = [];
  let madeConj = false;
  let conjOnly = false;
  for (const { item, lemma, fill, specs, filedFrom } of items) {
    let existed = null;
    const saved = await update(db, `word:${lang}:${lemma}`, (w) => {
      if (w) { existed = w; return undefined; }
      const next = applyFill({ lang, lemma, pos: '', meaning: '', notes: '', createdAt: now, addedVia: 'connector' }, item, fill);
      return next.examples?.length || next.grammar || next.contrast || next.image ? { ...next, filledAt: now } : next;
    }, dry);
    if (existed) { skipped.push({ lemma, why: 'already there: fill_words adds to it, add_cards gives it cards, set_status changes its status' }); continue; }
    const { made } = await makeCards(db, lang, lemma, specs, have, now, dry);
    if (made.includes('conj')) {
      madeConj = true;
      if (!specs.some((s) => s.kind !== 'conj')) conjOnly = true;
    }
    added.push({ lemma, ...(filedFrom ? { filed_from: filedFrom } : {}), fields: diff(null, saved, WORD_FIELDS), cards: made });
  }
  if (dry) notes.push(dryNote);
  else if (added.length) notes.push('New words join her daily new-word line, so they may not come up today.');
  if (madeConj && !drilled?.length) notes.push('Conjugation cards wait until at least one tense is turned on in Study → Conjugation tenses.');
  if (conjOnly) notes.push('A verb with only a conj card needs a recognize or produce card to enter daily review.');
  return {
    ...(dry ? { dry_run: true } : {}),
    added,
    skipped: skipped.length ? skipped : undefined,
    note: notes.join(' ') || undefined,
  };
}

async function addCards(db, args) {
  const lang = str(args.lang, 40);
  const l = await loadLang(db, lang);
  if (!Array.isArray(args.words) || !args.words.length) throw new ToolError('words is empty.');
  if (args.words.length > 50) throw new ToolError('At most 50 words at a time.');
  const dry = !!args.dry_run;
  const now = Date.now();
  const drilled = await drilledTenses(db, lang);
  const { words, cardsBy } = await wordData(db, lang);
  const byLemma = new Map(words.filter((r) => r.value).map((r) => [r.value.lemma, r]));
  // check everything first
  const items = [], missing = [];
  for (const item of args.words) {
    const lemma = fold(str(item?.lemma, 100));
    if (!lemma) continue;
    const r = byLemma.get(lemma);
    if (!r) { missing.push(lemma); continue; }
    items.push({ r, lemma, specs: cardSpecs(l, lemma, r.value.pos, item.kinds ?? defaultKinds(l), item.tenses ?? drilled) });
  }
  const have = await cardIndex(db, lang);
  const out = [];
  let madeConj = false;
  let conjWithoutVocab = false;
  for (const { r, lemma, specs } of items) {
    const { made, had } = await makeCards(db, lang, lemma, specs, have, now, dry);
    const existing = cardsBy.get(r.key) || [];
    const status = statusOf(r.value, existing);
    const hasVocab = existing.some((c) => WORD_KINDS.has(c.kind) || c.kind === 'listen')
      || made.some((k) => k === 'recognize' || k === 'produce' || k === 'sign-recognize' || k === 'sign-produce');
    if (made.includes('conj')) {
      madeConj = true;
      if (!hasVocab) conjWithoutVocab = true;
    }
    out.push({ lemma, made, ...(had.length ? { already_had: had } : {}), ...(status === 'known' && made.length ? { note: 'marked known, so these stay out of review until set_status learning' } : {}) });
  }
  const notes = [
    dry && dryNote,
    missing.length && 'Words not found: add them with add_words.',
    madeConj && !drilled?.length && 'Conjugation cards wait until at least one tense is turned on in Study → Conjugation tenses.',
    conjWithoutVocab && 'A verb with only a conj card needs a recognize or produce card to enter daily review.',
  ].filter(Boolean);
  return {
    ...(dry ? { dry_run: true } : {}),
    words: out,
    not_found: missing.length ? missing : undefined,
    note: notes.join(' ') || undefined,
  };
}

/* ── status ───────────────────────────────────────────────────────────────────────────────── */

async function setStatus(db, args) {
  const lang = str(args.lang, 40);
  const l = await loadLang(db, lang);
  const status = str(args.status, 20);
  if (!STATUSES.includes(status)) throw new ToolError(`status must be one of ${STATUSES.join(', ')}.`);
  const lemmas = [...new Set((Array.isArray(args.lemmas) ? args.lemmas : []).map((x) => fold(str(x, 100))).filter(Boolean))];
  if (!lemmas.length) throw new ToolError('lemmas is empty.');
  if (lemmas.length > 100) throw new ToolError('At most 100 words at a time.');
  const dry = !!args.dry_run;
  const now = Date.now();
  const { words, cardsBy } = await wordData(db, lang);
  const byLemma = new Map(words.filter((r) => r.value).map((r) => [r.value.lemma, r]));
  const have = await cardIndex(db, lang);
  const out = [], missing = [];
  for (const lemma of lemmas) {
    const r = byLemma.get(lemma);
    if (!r) { missing.push(lemma); continue; }
    let w = r.value;
    let cards = cardsBy.get(r.key) || [];
    const before = statusOf(w, cards);
    const did = [];
    const setCards = async (paused) => {
      const list = cards.filter((c) => !!c.suspended !== paused);
      for (const c of list) await update(db, `card:${c.id}`, (x) => x && { ...x, suspended: paused, pausedByDrill: false }, dry);
      if (list.length) did.push(`${list.length} card${list.length > 1 ? 's' : ''} ${paused ? 'paused' : 'resumed'}`);
      cards = cards.map((c) => ({ ...c, suspended: paused }));
    };
    if (status === 'known' && before !== 'known') {
      w = await update(db, r.key, (x) => x && { ...x, stageOverride: null, knownAt: now }, dry);
    } else if (status === 'learning') {
      if (isKnown(w)) w = await update(db, r.key, (x) => x && { ...x, knownAt: null, stageOverride: x.stageOverride === 4 || x.stageOverride === 5 ? null : x.stageOverride }, dry);
      await setCards(false);
      if (!cards.length) {
        const { made } = await makeCards(db, lang, lemma, cardSpecs(l, lemma, w.pos, defaultKinds(l)), have, now, dry);
        if (made.length) did.push(`cards made: ${made.join(', ')}`);
        cards = made.map((kind) => ({ kind, suspended: false }));
      }
    } else if (status === 'paused') {
      if (!cards.length) did.push('no cards to pause');
      else {
        if (isKnown(w)) w = await update(db, r.key, (x) => x && { ...x, knownAt: null, stageOverride: x.stageOverride === 5 ? null : x.stageOverride }, dry);
        await setCards(true);
      }
    }
    const after = statusOf(w, cards);
    out.push({ lemma, before, after, ...(did.length ? { did: did.join('; ') } : {}) });
  }
  return {
    ...(dry ? { dry_run: true } : {}),
    words: out,
    not_found: missing.length ? missing : undefined,
    note: [dry && dryNote, missing.length && 'Words not found were skipped.'].filter(Boolean).join(' ') || undefined,
  };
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
  const KEEP = ['meaning', 'pos', 'notes', 'grammar', 'contrast', 'examples', 'conjExamples', 'image', 'usedAt', 'stageOverride', 'knownAt'];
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

  // 2. cards: move, and merge any duplicate word or conjugation card that the right word already has
  const cards = (await db.list('card:')).filter((r) => r.value && r.value.lang === lang);
  const cardSig = (c) => (c.kind === 'conj' ? (c.tense ? `conj|${c.tense}` : 'conj') : WORD_KINDS.has(c.kind) ? c.kind : null);
  const there = new Map();
  for (const r of cards) {
    if (r.value.wordKey !== toKey) continue;
    const sig = cardSig(r.value);
    if (sig) there.set(sig, r);
  }
  const mergeConjStats = (a, b) => {
    const tenseLast = { ...(a.tenseLast || {}) };
    const tenseReps = { ...(a.tenseReps || {}) };
    const tenseMisses = { ...(a.tenseMisses || {}) };
    for (const [t, at] of Object.entries(b.tenseLast || {})) tenseLast[t] = Math.max(tenseLast[t] || 0, at);
    for (const [t, n] of Object.entries(b.tenseReps || {})) tenseReps[t] = (tenseReps[t] || 0) + n;
    for (const [t, n] of Object.entries(b.tenseMisses || {})) tenseMisses[t] = (tenseMisses[t] || 0) + n;
    return { tenseLast, tenseReps, tenseMisses };
  };
  let moved = 0;
  let merged = 0;
  for (const r of cards.filter((x) => x.value.wordKey === fromKey)) {
    const sig = cardSig(r.value);
    const dup = sig ? there.get(sig) : null;
    const isUnifiedConj = r.value.kind === 'conj' && !r.value.tense;
    if (dup) {
      const keepMine = (r.value.fsrs?.reps || 0) > (dup.value.fsrs?.reps || 0);
      if (isUnifiedConj) {
        const winner = keepMine ? r.value : dup.value;
        const loser = keepMine ? dup.value : r.value;
        const targetId = `conj-${lang}-${to}`;
        const targetKey = `card:${targetId}`;
        const combined = { ...winner, id: targetId, wordKey: toKey, ...mergeConjStats(winner, loser) };
        await update(db, targetKey, () => combined);
        if (r.key !== targetKey) await remove(db, r.key);
        if (dup.key !== targetKey) await remove(db, dup.key);
        there.set(sig, { key: targetKey, value: combined });
        merged++;
        if (keepMine) moved++;
        continue;
      }
      await remove(db, keepMine ? dup.key : r.key);
      merged++;
      if (!keepMine) continue;
    }
    if (isUnifiedConj) {
      const targetId = `conj-${lang}-${to}`;
      const targetKey = `card:${targetId}`;
      const movedCard = { ...r.value, id: targetId, wordKey: toKey };
      await update(db, targetKey, () => movedCard);
      if (r.key !== targetKey) await remove(db, r.key);
      if (sig) there.set(sig, { key: targetKey, value: movedCard });
      moved++;
      continue;
    }
    await update(db, r.key, (c) => (c ? { ...c, wordKey: toKey } : undefined));
    if (sig) there.set(sig, { ...r, value: { ...r.value, wordKey: toKey } });
    moved++;
  }

  // 3. saved sentences, mistakes, and existing lemma fixes pointing to `from`
  let sentences = 0;
  for (const r of await db.list('capture:')) {
    if (r.value?.lang !== lang || r.value.lemma !== from) continue;
    await update(db, r.key, (c) => (c ? { ...c, lemma: to } : undefined));
    sentences++;
  }
  let mistakes = 0;
  for (const r of await db.list('mistake:')) {
    if (r.value?.lang !== lang || r.value.lemma !== from) continue;
    await update(db, r.key, (m) => (m ? { ...m, lemma: to } : undefined));
    mistakes++;
  }
  for (const r of await db.list(`lemmafix:${lang}:`)) {
    if (r.value?.lemma !== from) continue;
    await update(db, r.key, (f) => (f ? { ...f, lemma: to } : undefined));
  }

  // 4. remember the form, so the next capture of it files under the right word
  await update(db, `lemmafix:${lang}:${from}`, (f) => (f?.lemma === to ? undefined : { lang, form: from, lemma: to }));

  // 5. the wrong word goes
  await remove(db, fromKey);
  return { refiled: `${from} → ${to}`, cards_moved: moved, duplicate_cards_merged: merged, sentences_moved: sentences, ...(mistakes ? { mistakes_moved: mistakes } : {}), reason: str(args.reason, 300) || undefined };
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

const fixSig = (m) => `${fold(m.wrong || '')}|${fold(m.right || '')}`;

/** A category from the fixed list; "ser/estar", "Prepositions" and the like are understood. */
function cleanCategory(x) {
  let v = str(x, 40).toLowerCase().replace(/[\s_/]+/g, '-');
  if (!v) return undefined;
  if (!MISTAKE_CATEGORIES.includes(v) && MISTAKE_CATEGORIES.includes(v.replace(/s$/, ''))) v = v.replace(/s$/, '');
  if (!MISTAKE_CATEGORIES.includes(v)) throw new ToolError(`category "${x}" isn't one of: ${MISTAKE_CATEGORIES.join(', ')}.`);
  return v;
}

const sourceOf = (m) => m.source || (m.entryId || m.where === 'Diario' ? 'diario' : 'app');

async function saveCorrections(db, args) {
  const lang = str(args.lang, 20);
  await loadLang(db, lang);
  const entryId = str(args.entry_id, 80) || null;
  const source = str(args.source, 10).toLowerCase() || (entryId ? 'diario' : '');
  if (!entryId && !source) throw new ToolError('Pass entry_id (a diario entry, from get_diario) or source: "voice", "chat", "class" or "other".');
  if (!SOURCES[source]) throw new ToolError(`source must be one of ${Object.keys(SOURCES).join(', ')}.`);
  if (source === 'diario' && !entryId) throw new ToolError('A diario correction needs its entry_id: use get_diario first.');
  if (entryId) {
    const entry = await db.get(`entry:${entryId}`);
    if (!entry?.value || entry.deleted || entry.value.lang !== lang) throw new ToolError('No diario entry with that entry_id. Use get_diario first.');
  }
  const list = Array.isArray(args.mistakes) ? args.mistakes : [];
  if (!list.length) throw new ToolError('mistakes is empty: pass each real mistake as { wrong, right, why, word, category }.');
  const dry = !!args.dry_run;
  // check every category before saving anything
  const cats = list.slice(0, 40).map((m) => cleanCategory(m?.category));
  const all = (await db.list('mistake:')).filter((r) => r.value && r.value.lang === lang);
  const earlier = new Map(all.map((r) => [fixSig(r.value), r]));
  const here = new Set(entryId ? all.filter((r) => r.value.entryId === entryId).map((r) => fixSig(r.value)) : []);
  const now = Date.now();
  let skipped = 0;
  const saved = [], repeats = [];
  for (const [i, m] of list.slice(0, 40).entries()) {
    const wrong = str(m?.wrong, 300), right = str(m?.right, 300);
    const sig = fixSig({ wrong, right });
    if (!wrong || !right || here.has(sig)) { skipped++; continue; }
    here.add(sig);
    const category = cats[i];
    const lemma = str(m?.word, 60) ? fold(str(m.word, 60)) : undefined;
    const alts = Array.isArray(m?.alts) ? [...new Set(m.alts.map((a) => str(a, 300)).filter((a) => a && fold(a) !== fold(right)))].slice(0, 4) : [];
    const old = earlier.get(sig);
    if (old) {
      // The same slip again: count it on the one she has (no second card), and note when it was seen.
      // One she had retired reopens: `null`, not a missing field, so the app's sync merge keeps the clear.
      const next = await update(db, old.key, (x) => {
        if (!x) return undefined;
        const mergedAlts = alts.length ? [...new Set([...(x.alts || []), ...alts])].slice(0, 4) : x.alts;
        return { ...x, seen: (x.seen || 1) + 1, lastSeenAt: now, resolvedAt: null, ...(category && !x.category ? { category } : {}), ...(mergedAlts?.length ? { alts: mergedAlts } : {}), updatedAt: now };
      }, dry);
      // Its card may be gone (deleted by itself, or with its word by an older version): it needs one to be practised.
      if (next) await update(db, `card:fix-${next.id}`, (c) => (c ? undefined : { id: `fix-${next.id}`, lang, kind: 'fix', wordKey: (next.lemma || lemma) ? `word:${lang}:${next.lemma || lemma}` : null, captureId: null, mistakeId: next.id, fsrs: newSchedule(now), suspended: false, createdAt: now }), dry);
      repeats.push({ wrong, right, times: next?.seen || 2, first_seen: dateOf(old.value.createdAt), ...(old.value.resolvedAt ? { reopened: true } : {}) });
      continue;
    }
    const id = newId(now + saved.length);
    await update(db, `mistake:${id}`, () => ({ id, lang, wrong, right, ...(alts.length ? { alts } : {}), why: str(m?.why, 300), ...(lemma ? { lemma } : {}), ...(category ? { category } : {}), where: SOURCES[source], source, ...(entryId ? { entryId } : {}), via: 'connector', carded: true, createdAt: now }), dry);
    const cid = `fix-${id}`;
    await update(db, `card:${cid}`, (c) => c || { id: cid, lang, kind: 'fix', wordKey: lemma ? `word:${lang}:${lemma}` : null, captureId: null, mistakeId: id, fsrs: newSchedule(now), suspended: false, createdAt: now }, dry);
    saved.push({ wrong, right, ...(alts.length ? { alts } : {}), ...(lemma ? { word: lemma } : {}), ...(category ? { category } : {}) });
  }
  if (entryId && !dry) await update(db, `entry:${entryId}`, (e) => e && { ...e, correctedAt: now });
  return {
    ...(dry ? { dry_run: true } : {}),
    saved: saved.length,
    new_mistakes: saved.length ? saved : undefined,
    repeats: repeats.length ? repeats : undefined,
    skipped,
    note: dry ? dryNote : saved.length || repeats.length ? 'They show in the app at its next sync: on each word, as diario hints and in Past mistakes practice (not in daily review). Repeats were counted on the mistake she already has, and reopened if she had resolved it.' : 'Nothing new to save.',
  };
}

async function getMistakes(db, args) {
  const lang = str(args.lang, 20);
  await loadLang(db, lang);
  const only = !args.category ? null : str(args.category, 40).toLowerCase() === 'uncategorized' ? 'uncategorized' : cleanCategory(args.category);
  const since = args.since ? Date.parse(str(args.since, 10)) : 0;
  if (Number.isNaN(since)) throw new ToolError('since must be a day, YYYY-MM-DD.');
  const per = Math.max(0, Math.min(10, Number(args.examples ?? 3)));
  const ms = (await db.list('mistake:')).map((r) => r.value).filter((m) => m && m.lang === lang && (m.lastSeenAt || m.createdAt || 0) >= since);
  if (args.needs_cleanup) return mistakesToTidy(db, only ? ms.filter((m) => (m.category || 'uncategorized') === only) : ms, args);
  const table = (await db.get(`mistakecats:${lang}`))?.value?.categories || {};
  const groups = new Map();
  const group = (cat) => {
    if (!groups.has(cat)) groups.set(cat, { category: cat, times: 0, mistakes: 0, first: Infinity, last: 0, sources: {}, active: 0, resolved: 0, list: [] });
    return groups.get(cat);
  };
  for (const m of ms) {
    const g = group(m.category || 'uncategorized');
    const times = m.seen || 1;
    g.times += times;
    g.mistakes++;
    g.first = Math.min(g.first, m.createdAt || 0);
    g.last = Math.max(g.last, m.lastSeenAt || m.createdAt || 0);
    const src = sourceOf(m);
    g.sources[src] = (g.sources[src] || 0) + times;
    if (m.resolvedAt) g.resolved++;
    else g.active++;
    g.list.push(m);
  }
  for (const cat of Object.keys(table)) group(cat);
  const out = [...groups.values()]
    .filter((g) => !only || g.category === only)
    .sort((a, b) => b.times - a.times || b.last - a.last)
    .map((g) => {
      const t = table[g.category];
      return {
        category: g.category,
        ...(t ? { status: t.status, label: CATEGORY_STATUS[t.status], ...(t.note ? { note: t.note } : {}), status_set: dateOf(t.at) } : {}),
        times: g.times,
        mistakes: g.mistakes,
        first_seen: g.mistakes ? dateOf(g.first) : undefined,
        last_seen: g.mistakes ? dateOf(g.last) : undefined,
        sources: g.sources,
        active: g.active,
        resolved: g.resolved,
        recent: g.list.sort((a, b) => (b.lastSeenAt || b.createdAt || 0) - (a.lastSeenAt || a.createdAt || 0)).slice(0, per).map((m) => ({
          mistake_id: m.id, wrong: m.wrong, right: m.right, ...(m.alts?.length ? { alts: m.alts } : {}), why: m.why || '', ...(m.lemma ? { word: m.lemma } : {}), source: sourceOf(m), date: dateOf(m.lastSeenAt || m.createdAt), ...(m.seen > 1 ? { times: m.seen } : {}), ...(m.resolvedAt ? { resolved: true } : {}),
        })),
      };
    });
  const untagged = groups.get('uncategorized')?.mistakes || 0;
  return {
    categories: out,
    total_mistakes: ms.length,
    note: untagged ? `${untagged} mistakes have no category: tag them with update_mistake_categories (tag) so the counts mean something.` : undefined,
    categories_allowed: MISTAKE_CATEGORIES,
  };
}

/** Why a mistake may need rewording to work on its own ([] when it's fine, or was already checked). */
function tidyReasons(m) {
  if (m.tidiedAt) return [];
  return [
    /\//.test(m.right || '') && 'slash in the fix',
    tokenize(m.wrong || '').length <= 2 && 'very few words',
  ].filter(Boolean);
}

/** The sentence of a diario entry that has `wrong` in it, as whole words. */
function sentenceWith(text, wrong) {
  const words = (s) => ` ${tokenize(s).map((t) => fold(t.text)).join(' ')} `;
  const want = words(wrong);
  return want.trim() ? (text.match(/[^.!?\n]+[.!?]*/g) || []).find((s) => words(s).includes(want))?.trim() : undefined;
}

async function mistakesToTidy(db, ms, args) {
  const limit = Math.max(1, Math.min(50, Number(args.limit) || 20));
  const offset = Math.max(0, Number(args.offset) || 0);
  const list = ms.map((m) => ({ m, reasons: tidyReasons(m) })).filter((x) => x.reasons.length)
    .sort((a, b) => (b.m.lastSeenAt || b.m.createdAt || 0) - (a.m.lastSeenAt || a.m.createdAt || 0));
  const page = list.slice(offset, offset + limit);
  const texts = new Map();
  for (const id of new Set(page.map(({ m }) => m.entryId).filter(Boolean))) {
    const row = await db.get(`entry:${id}`);
    if (row?.value && !row.deleted) texts.set(id, str(row.value.text, 20_000));
  }
  return {
    needs_cleanup: list.length,
    mistakes: page.map(({ m, reasons }) => {
      const sentence = texts.has(m.entryId) ? sentenceWith(texts.get(m.entryId), m.wrong || '') : undefined;
      return {
        mistake_id: m.id, reasons, wrong: m.wrong, right: m.right, ...(m.alts?.length ? { alts: m.alts } : {}), why: m.why || '', ...(m.lemma ? { word: m.lemma } : {}),
        source: sourceOf(m), ...(m.entryId && texts.has(m.entryId) ? { entry_id: m.entryId } : {}), ...(sentence ? { diario_sentence: sentence } : {}), ...(m.resolvedAt ? { resolved: true } : {}),
      };
    }),
    more: offset + limit < list.length || undefined,
    note: list.length ? 'Show her before → after and save only what she OKs (update_mistakes). Saved ones leave this list, so start again from offset 0 after saving.' : 'Every mistake is clear on its own.',
  };
}

/** Reword mistakes in place. Never a new one, never counted again: only the words (and the card's word) change. */
async function updateMistakes(db, args) {
  const lang = str(args.lang, 20);
  await loadLang(db, lang);
  const dry = !!args.dry_run;
  const now = Date.now();
  const list = Array.isArray(args.mistakes) ? args.mistakes : [];
  if (!list.length) throw new ToolError('mistakes is empty: pass [{ mistake_id, and the fields to change }].');
  if (list.length > 50) throw new ToolError('At most 50 mistakes at a time.');
  // check everything before saving anything
  const ids = new Set();
  const edits = list.map((x) => {
    const id = str(x?.mistake_id, 80);
    if (!id) throw new ToolError('Each one needs a mistake_id (from get_mistakes).');
    if (ids.has(id)) throw new ToolError(`"${id}" is in the list twice.`);
    ids.add(id);
    const e = { id };
    for (const k of ['wrong', 'right', 'word']) {
      if (x[k] === undefined || x[k] === null) continue;
      e[k] = str(x[k], k === 'word' ? 60 : 300);
      if (!e[k]) throw new ToolError(`${k} can't be empty (${id}). Leave it out to keep it.`);
    }
    if (e.right?.includes('/')) throw new ToolError(`right must be one clean fix, without "/" (${id}). Put the others in alts.`);
    if (typeof x.why === 'string') e.why = str(x.why, 300);
    if (Array.isArray(x.alts)) e.alts = x.alts.map((a) => str(a, 300));
    return e;
  });
  const sigs = new Map((await db.list('mistake:')).filter((r) => r.value?.lang === lang).map((r) => [r.value.id, fixSig(r.value)]));
  const shown = (m) => ({ wrong: m.wrong, right: m.right, alts: m.alts || [], why: m.why || '', word: m.lemma || null });
  const updated = [], checked = [], missing = [], conflicts = [];
  for (const e of edits) {
    if (!sigs.has(e.id)) { missing.push(e.id); continue; }
    let before, clash;
    const next = await update(db, `mistake:${e.id}`, (m) => {
      before = clash = undefined;
      if (!m || m.lang !== lang) return undefined;
      before = m;
      const right = e.right ?? m.right;
      const alts = cleanAlts(e.alts ?? m.alts, right);
      const to = {
        ...m, wrong: e.wrong ?? m.wrong, right,
        ...(alts.length ? { alts } : m.alts ? { alts: null } : {}), // null, not missing, so a sync merge keeps the clear
        ...(e.why !== undefined ? { why: e.why } : {}),
        ...(e.word ? { lemma: fold(e.word) } : {}),
        tidiedAt: now, updatedAt: now,
      };
      const sig = fixSig(to);
      clash = sig !== fixSig(m) && [...sigs].find(([id, s]) => id !== e.id && s === sig)?.[0];
      return clash ? undefined : to;
    }, dry);
    if (!before) { missing.push(e.id); continue; }
    if (clash) { conflicts.push({ mistake_id: e.id, same_as: clash }); continue; }
    sigs.set(e.id, fixSig(next));
    if (e.word) {
      const wordKey = `word:${lang}:${next.lemma}`;
      await update(db, `card:fix-${e.id}`, (c) => (c && c.wordKey !== wordKey ? { ...c, wordKey } : undefined), dry);
    }
    const was = shown(before), is = shown(next);
    if (JSON.stringify(was) === JSON.stringify(is)) checked.push(e.id);
    else updated.push({ mistake_id: e.id, before: was, after: is });
  }
  return {
    ...(dry ? { dry_run: true } : {}),
    updated,
    checked: checked.length ? checked : undefined,
    not_found: missing.length ? missing : undefined,
    conflicts: conflicts.length ? conflicts : undefined,
    note: dry ? dryNote : updated.length ? 'They show in the app at its next sync. To take one back, pass its "before" values.' : undefined,
  };
}

const STATUS_WORDS = { struggling: 'struggling', 'me cuesta': 'struggling', improving: 'improving', mejorando: 'improving', mastered: 'mastered', 'ya lo domino': 'mastered' };

async function updateMistakeCategories(db, args) {
  const lang = str(args.lang, 20);
  await loadLang(db, lang);
  const dry = !!args.dry_run;
  const now = Date.now();
  const tags = Array.isArray(args.tag) ? args.tag.slice(0, 100) : [];
  const statuses = Array.isArray(args.statuses) ? args.statuses.slice(0, 30) : [];
  if (!tags.length && !statuses.length) throw new ToolError('Pass tag ([{ mistake_id, category }]) and/or statuses ([{ category, status, note }]).');
  // check everything first
  const tagList = tags.map((t) => ({ id: str(t?.mistake_id, 80), category: cleanCategory(t?.category) }));
  for (const t of tagList) if (!t.id || !t.category) throw new ToolError('Each tag needs a mistake_id (from get_mistakes) and a category.');
  const statusList = statuses.map((s) => {
    const category = cleanCategory(s?.category);
    const status = STATUS_WORDS[str(s?.status, 20).toLowerCase()];
    if (!category) throw new ToolError('Each status needs a category.');
    if (!status) throw new ToolError(`status must be struggling (Me cuesta), improving (Mejorando) or mastered (Ya lo domino).`);
    return { category, status, note: str(s?.note, 300) };
  });
  const tagged = [], missing = [];
  for (const t of tagList) {
    let before;
    const next = await update(db, `mistake:${t.id}`, (m) => {
      if (!m || m.lang !== lang) return undefined;
      before = m.category || null;
      return before === t.category ? undefined : { ...m, category: t.category, updatedAt: now };
    }, dry);
    if (!next || next.lang !== lang) missing.push(t.id);
    else tagged.push({ mistake_id: t.id, wrong: next.wrong, before, after: t.category });
  }
  const changed = [];
  if (statusList.length) {
    let was = {};
    await update(db, `mistakecats:${lang}`, (r) => {
      was = r?.categories || {};
      const cats = { ...was };
      for (const s of statusList) cats[s.category] = { status: s.status, ...(s.note ? { note: s.note } : {}), at: now };
      return { lang, categories: cats };
    }, dry);
    for (const s of statusList) changed.push({ category: s.category, before: was[s.category]?.status || null, after: s.status, label: CATEGORY_STATUS[s.status] });
  }
  return {
    ...(dry ? { dry_run: true } : {}),
    tagged: tagged.length ? tagged : undefined,
    statuses: changed.length ? changed : undefined,
    not_found: missing.length ? missing : undefined,
    note: dry ? dryNote : undefined,
  };
}

/* ── review data ──────────────────────────────────────────────────────────────────────────── */

async function getWeakWords(db, args) {
  const lang = str(args.lang, 20);
  await loadLang(db, lang);
  const limit = Math.max(1, Math.min(50, Number(args.limit) || 15));
  const days = Math.max(1, Math.min(365, Number(args.days) || 30));
  const now = Date.now();
  const since = now - days * DAY_MS;
  const { words, cardsBy } = await wordData(db, lang);
  const recent = new Map();
  for (const r of await db.list('review:')) {
    const v = r.value;
    if (!v || (v.lang && v.lang !== lang) || (v.at || 0) < since) continue;
    const x = recent.get(v.cardId) || { n: 0, missed: 0 };
    x.n++;
    if (v.grade === 1) x.missed++;
    recent.set(v.cardId, x);
  }
  const out = [];
  for (const r of words) {
    const w = r.value;
    if (!w || isKnown(w)) continue;
    const cards = (cardsBy.get(r.key) || []).filter((c) => !c.suspended && c.fsrs && c.fsrs.state !== 'new');
    const rows = cards.map((c) => {
      const f = c.fsrs;
      const missed = recent.get(c.id)?.missed || 0;
      return {
        kind: c.kind, ...(c.tense ? { tense: c.tense } : {}),
        lapses: f.lapses || 0, reviews: f.reps || 0, [`missed_last_${days}_days`]: missed,
        last_reviewed: dateOf(f.last), due: f.due <= now ? 'now' : dateOf(f.due), holds_days: Math.round(f.stability || 0),
        score: (f.lapses || 0) + 2 * missed + (f.state === 'relearning' ? 2 : 0),
      };
    }).filter((x) => x.score > 0);
    if (!rows.length) continue;
    out.push({ lemma: w.lemma, meaning: w.meaning || '', score: Math.max(...rows.map((x) => x.score)), keeps_slipping: rows.some((x) => x.lapses >= 4), cards: rows.map(({ score, ...x }) => x) });
  }
  out.sort((a, b) => b.score - a.score);
  // Patterns: the same score, from their own cards.
  const pats = new Map((await db.list(`pattern:${lang}:`)).filter((r) => r.value).map((r) => [r.key, r.value]));
  const weakPats = [];
  const pcards = pats.size ? (await db.list('card:')).map((r) => r.value).filter((c) => c?.patternKey) : [];
  for (const [key, p] of pats) {
    const rows = pcards.filter((c) => c.patternKey === key && !c.suspended && c.fsrs && c.fsrs.state !== 'new')
      .map((c) => ({ kind: c.kind, lapses: c.fsrs.lapses || 0, missed: recent.get(c.id)?.missed || 0, last_reviewed: dateOf(c.fsrs.last), due: c.fsrs.due <= now ? 'now' : dateOf(c.fsrs.due), score: (c.fsrs.lapses || 0) + 2 * (recent.get(c.id)?.missed || 0) + (c.fsrs.state === 'relearning' ? 2 : 0) }))
      .filter((x) => x.score > 0);
    if (rows.length) weakPats.push({ id: p.id, name: p.name, meaning: p.meaning || '', score: Math.max(...rows.map((x) => x.score)), cards: rows.map(({ score, missed, ...x }) => ({ ...x, [`missed_last_${days}_days`]: missed })) });
  }
  weakPats.sort((a, b) => b.score - a.score);
  return {
    words: out.slice(0, limit).map(({ score, ...x }) => x),
    patterns: weakPats.length ? weakPats.slice(0, limit).map(({ score, ...x }) => x) : undefined,
    total_weak: out.length,
    note: out.length ? undefined : `No struggling cards in the last ${days} days.`,
  };
}

/* ── patterns ─────────────────────────────────────────────────────────────────────────────── */

const MATCH_STEP = /^(\*|~|\+|INF|GER|SUBJ|@?[\p{L}]+(\|@?[\p{L}]+)*)$/u;
function cleanMatch(m, name) {
  if (m == null) return null;
  if (!Array.isArray(m) || !m.length || m.length > 10) throw new ToolError(`"${name}": match must be 1-10 steps.`);
  const steps = m.map((x) => str(x, 200));
  const bad = steps.find((x) => !MATCH_STEP.test(x));
  if (bad != null) throw new ToolError(`"${name}": "${bad}" isn't a match step (a word, "a|b", "@lemma", "*", "~", "+", "INF", "GER", "SUBJ").`);
  if (['~', '+'].includes(steps[0]) || ['~', '+'].includes(steps.at(-1))) throw new ToolError(`"${name}": match can't start or end with a gap.`);
  return steps;
}
function cleanPExamples(list, name) {
  if (list == null) return null;
  if (!Array.isArray(list)) throw new ToolError(`"${name}": examples must be a list.`);
  return list.map((e) => ({ text: str(e?.text, 300), en: str(e?.en, 300), alts: Array.isArray(e?.alts) ? e.alts.map((a) => str(a, 300)).filter(Boolean).slice(0, 4) : [] }))
    .filter((e) => e.text).map(({ alts, ...e }) => (alts.length ? { ...e, alts } : e)).slice(0, 8);
}
// Without the app's form table a step like "@acabar" or "SUBJ" can't be checked here; plain words can.
const checkable = (m) => m && m.every((x) => !x.includes('@') && x !== 'SUBJ');
const pStage = (p, cards) => {
  const hold = (k) => cards.some((c) => c.kind === k && !c.suspended && c.fsrs?.state === 'review' && (c.fsrs.stability || 0) >= 3);
  return p.usedAt ? 'use' : hold('pattern-produce') ? 'recall' : hold('pattern-recognize') ? 'recognize' : 'seen';
};
const pCards = (cards) => cards.map((c) => ({ kind: c.kind, reviews: c.fsrs?.reps || 0, lapses: c.fsrs?.lapses || 0, state: c.fsrs?.state || 'new', due: c.fsrs?.due ? dateOf(c.fsrs.due) : '', paused: !!c.suspended }));

async function patternData(db, lang) {
  const [rows, cards] = await Promise.all([db.list(`pattern:${lang}:`), db.list('card:')]);
  const by = new Map();
  for (const r of cards) if (r.value?.patternKey) (by.get(r.value.patternKey) || by.set(r.value.patternKey, []).get(r.value.patternKey)).push(r.value);
  return { rows: rows.filter((r) => r.value), by };
}

async function listPatterns(db, args) {
  const lang = str(args.lang, 40);
  const l = await loadLang(db, lang);
  const { rows, by } = await patternData(db, lang);
  const have = new Set(rows.map((r) => r.value.starter).filter(Boolean));
  return {
    patterns: rows.sort((a, b) => (b.value.createdAt || 0) - (a.value.createdAt || 0)).map((r) => {
      const p = r.value, cs = by.get(r.key) || [];
      return { id: p.id, name: p.name, meaning: p.meaning || '', hint: p.hint || '', examples: p.examples || [], match: p.match || null, starter: p.starter || undefined, stage: pStage(p, cs), used_at: p.usedAt ? dateOf(p.usedAt) : undefined, cards: pCards(cs), added: dateOf(p.createdAt) };
    }),
    starters_not_added: (l.signed ? [] : STARTERS[l.code] || []).filter((s) => !have.has(s.starter)).map((s) => ({ starter: s.starter, name: s.name, meaning: s.meaning })),
  };
}

async function addPatterns(db, args) {
  const lang = str(args.lang, 40);
  const l = await loadLang(db, lang);
  if (!Array.isArray(args.patterns) || !args.patterns.length) throw new ToolError('patterns is empty.');
  if (args.patterns.length > 30) throw new ToolError('At most 30 patterns at a time.');
  const dry = !!args.dry_run;
  const now = Date.now();
  const starters = new Map((STARTERS[l.code] || []).map((s) => [s.starter, s]));
  const { rows } = await patternData(db, lang);
  const haveStarter = new Set(rows.map((r) => r.value.starter).filter(Boolean));
  const haveName = new Set(rows.map((r) => fold(r.value.name || '')));
  const added = [], skipped = [];
  for (const item of args.patterns) {
    let spec;
    if (item?.starter) {
      spec = starters.get(str(item.starter, 60));
      if (!spec) throw new ToolError(`No starter "${item.starter}". list_patterns lists them.`);
    } else {
      const name = str(item?.name, 120);
      if (!name) throw new ToolError('Each pattern needs a starter, or a name.');
      const examples = cleanPExamples(item.examples, name) || [];
      if (examples.length < 2) throw new ToolError(`"${name}": give at least 2 examples (3-5 is best).`);
      // No match given: the app's own rule from the name (tan … como → tan, a gap, como).
      const match = cleanMatch(item.match, name) ?? matchFromName(name);
      if (checkable(match)) {
        const miss = examples.find((e) => !findPattern(match, e.text));
        if (miss) throw new ToolError(`"${name}": the match steps don't find the pattern in "${miss.text}".`);
      }
      spec = { name, meaning: str(item.meaning, 200), hint: str(item.hint, 300), examples, match };
    }
    if ((spec.starter && haveStarter.has(spec.starter)) || haveName.has(fold(spec.name))) { skipped.push({ name: spec.name, why: 'already there: update_pattern changes it' }); continue; }
    haveName.add(fold(spec.name));
    if (spec.starter) haveStarter.add(spec.starter);
    const id = newId(now);
    const key = patternKey(lang, id);
    const rec = { ...makePattern(lang, spec, { id, now }), addedVia: 'connector' };
    await update(db, key, (p) => (p ? undefined : rec), dry);
    for (const kind of PATTERN_KINDS) {
      const cid = newId(now);
      await update(db, `card:${cid}`, (c) => c || { id: cid, lang, kind, wordKey: null, patternKey: key, captureId: null, fsrs: newSchedule(now), suspended: false, createdAt: now, via: 'connector' }, dry);
    }
    added.push({ id, name: rec.name, meaning: rec.meaning, examples: rec.examples.length, cards: [...PATTERN_KINDS] });
  }
  return {
    ...(dry ? { dry_run: true } : {}),
    added, skipped: skipped.length ? skipped : undefined,
    note: dry ? dryNote : added.length ? 'They show under Study › Patterns, and their cards join her new-card line.' : undefined,
  };
}

async function updatePattern(db, args) {
  const lang = str(args.lang, 40);
  await loadLang(db, lang);
  const id = str(args.id, 80);
  const key = patternKey(lang, id);
  const dry = !!args.dry_run;
  const before = (await db.get(key))?.value;
  if (!before) throw new ToolError(`No pattern "${id}". list_patterns lists them.`);
  const examples = cleanPExamples(args.examples, before.name);
  const more = cleanPExamples(args.add_examples, before.name);
  const match = args.match !== undefined ? cleanMatch(args.match, before.name) : undefined;
  const next = { ...before };
  if (args.meaning !== undefined) next.meaning = str(args.meaning, 200);
  if (args.hint !== undefined) next.hint = str(args.hint, 300);
  if (examples) next.examples = examples;
  if (more) next.examples = [...(next.examples || []), ...more].slice(0, 8);
  if (match !== undefined) next.match = match;
  if (args.mark_used !== undefined) next.usedAt = args.mark_used ? before.usedAt || Date.now() : null;
  if (!(next.examples || []).length) throw new ToolError('A pattern needs at least one example.');
  if (checkable(next.match)) {
    const miss = next.examples.find((e) => !findPattern(next.match, e.text));
    if (miss) throw new ToolError(`The match steps don't find the pattern in "${miss.text}".`);
  }
  const changed = ['meaning', 'hint', 'examples', 'match', 'usedAt'].filter((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(next[k] ?? null));
  if (changed.length) await update(db, key, (p) => (p ? { ...p, ...Object.fromEntries(changed.map((k) => [k, next[k]])) } : undefined), dry);
  let cards;
  if (typeof args.paused === 'boolean') {
    const rows = (await db.list('card:')).filter((r) => r.value?.patternKey === key && !!r.value.suspended !== args.paused);
    for (const r of rows) await update(db, r.key, (c) => (c ? { ...c, suspended: args.paused } : undefined), dry);
    cards = `${rows.length} card${rows.length === 1 ? '' : 's'} ${args.paused ? 'paused' : 'resumed'}`;
  }
  return {
    ...(dry ? { dry_run: true } : {}),
    id, name: before.name,
    changes: Object.fromEntries(changed.map((k) => [k === 'usedAt' ? 'used' : k, { before: k === 'usedAt' ? !!before.usedAt : before[k] ?? null, after: k === 'usedAt' ? !!next.usedAt : next[k] ?? null }])),
    cards,
    note: dry ? dryNote : !changed.length && !cards ? 'Nothing to change.' : undefined,
  };
}

/* ── level ────────────────────────────────────────────────────────────────────────────────── */

async function getLevel(db, args) {
  const l = await loadLang(db, str(args.lang, 20));
  const p = l.placement || {};
  return {
    levels: l.levels || {},
    summary: p.summary || '',
    next: p.next || [],
    saved: dateOf(p.at),
    history: (l.levelHistory || []).slice().reverse().map((h) => ({ date: dateOf(h.at), levels: h.levels, ...(h.summary ? { summary: h.summary } : {}) })),
    note: Object.keys(l.levels || {}).length ? undefined : 'No level saved yet: save_level after a placement chat.',
  };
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
  let before = {};
  const next = await update(db, `lang:${lang}`, (l) => {
    before = l?.levels || {};
    // the level it replaces goes into the history (the last 20)
    const history = Object.keys(before).length ? [...(l.levelHistory || []), { levels: before, summary: l.placement?.summary || '', at: l.placement?.at || now }].slice(-20) : l?.levelHistory;
    return { ...l, levels: { ...before, ...levels }, ...(history ? { levelHistory: history } : {}), placement: { summary: str(args.summary, 600), next: str(args.next, 300) ? [str(args.next, 300)] : [], at: now, via: 'connector' } };
  });
  const changes = SKILLS.filter((k) => (before[k] || null) !== (next.levels[k] || null)).map((k) => ({ skill: k, before: before[k] || null, after: next.levels[k] }));
  return { levels: next.levels, changes, note: 'Saved; it shows on Goals at the next sync.' };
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
    case 'get_level': return getLevel(db, args);
    case 'add_words': return addWords(db, args);
    case 'add_cards': return addCards(db, args);
    case 'set_status': return setStatus(db, args);
    case 'get_mistakes': return getMistakes(db, args);
    case 'update_mistakes': return updateMistakes(db, args);
    case 'update_mistake_categories': return updateMistakeCategories(db, args);
    case 'get_weak_words': return getWeakWords(db, args);
    case 'list_patterns': return listPatterns(db, args);
    case 'add_patterns': return addPatterns(db, args);
    case 'update_pattern': return updatePattern(db, args);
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
