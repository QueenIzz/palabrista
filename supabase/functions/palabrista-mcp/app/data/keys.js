// Everything Palabrista stores is a record: a key and a JSON value. The store, the sync and
// the server all work on these, one record at a time.
//
//   settings                      synced settings
//   lang:<id>                     a language: { id, name, code, signed, goal, order, createdAt, auto? }
//                                 (auto: made by the app, not her; the account's copy wins on a first sync.
//                                  Only Spanish is shown for now, other languages stay stored: model/features.js)
//   source:<id>                   a Library item: { id, lang, type, title, url, youtubeId, status,
//                                   progress, minutes, notes, createdAt }
//                                 type 'song' is a Spotify track. Optional, for audio (model/playable.js):
//                                   artist, showTitle, artwork (an https image), durationSec,
//                                   rss: { feedUrl, guid, audioUrl (https, or null), durationSec } (a podcast episode's own file),
//                                   autoTranscript: false once she removed its transcript (so it isn't fetched again by itself),
//                                   transcriptOffset: { sec, addedAt } (her timing fix, added to each line's time;
//                                   counts only while addedAt matches the transcript's, so new text starts at 0)
//   transcript:<sourceId>         its text: { sourceId, format, segments: [{ t, end, text, p?, page?, speaker? }], addedAt }
//                                 format: 'srt' | 'vtt' | 'youtube' | 'lrc' | 'p2json' | 'lyrics' | 'text' |
//                                   'deepgram' (made from the audio by the palabrista-media function). Optional:
//                                   source ('lrclib' | 'rss' | 'deepgram' | 'paste': where it came from), timeline ('youtube' | 'rss' | 'spotify':
//                                   the recording its times belong to, null when it has none),
//                                   audioDurationSec (how long that recording was, to notice a different cut)
//   capture:<id>                  a word saved in its sentence (model/capture.js). Optional: timeline, the
//                                 recording its `t` counts in (none: YouTube if the source has a video)
//   word:<lang>:<lemma>           a word: { lang, lemma, pos, meaning, notes, contrast, usedAt, stageOverride, createdAt }
//                                 (stageFloor: the stage she set it to, a minimum; skipEarlier: set in the Library,
//                                  so its Recognize card rests. See setWordStage in data/queries.js.
//                                  unusedAt: moved below Use by hand; diario entries up to then don't count. See moveWord)
//   lemmafix:<lang>:<form>        the person's correction: { lang, form, lemma }
//   wordhide:<lang>:<lemma>       hidden from Common Words ("Not useful"): { lang, lemma, at }
//   wordflag:<lang>:<lemma>       flagged bundled definition: { lang, lemma, meaning, note, at }
//   card:<id>                     { id, lang, kind, wordKey, captureId, cue, acceptAlso, dismissAlts, fsrs, suspended, createdAt }
//   review:<cardId>:<at>          one review (never edited): { cardId, lang, at, grade, before, kind, slot?, tier?, tense?, device }
//   entry:<id>                    a diario entry: { id, lang, prompt, text, createdAt, updatedAt }
//   mistake:<id>                  { id, lang, wrong, right, alts?, why, where, captureId, createdAt }
//                                 from the connector also: lemma, category, source ('diario' | 'voice' |
//                                 'chat' | 'class' | 'other'), entryId (diario only), seen (times made), lastSeenAt
//                                 resolvedAt: when she tapped "Got it" (null once reopened, so a sync merge keeps the clear)
//                                 tidiedAt: when Claude reworded it or checked it was clear (update_mistakes)
//                                 (its card `card:fix-<id>`, kind 'fix', is for Past mistakes practice only, never daily
//                                  review: resolvedAt says whether it's active, not the card's fsrs or suspended)
//   mistakecats:<lang>            her table of mistake kinds: { lang, categories: { gender: { status
//                                   ('struggling' Me cuesta | 'improving' Mejorando | 'mastered' Ya lo domino), note, at } } }
//   time:<id>                     minutes spent: { id, lang, activity, minutes, sourceId, at }
//   goal:<id>, note:<id>          can-do goals; notebook pages
//   freq:<lang>                   her frequency list: { lang, words: [most common first], at }
//   capsule:<lang>:<yyyy-mm>      a month's time-capsule recording (the recording itself stays on the device)
//   conjdrill:<lang>              the tenses she drills: { lang, tenses: ['pres', 'pret', …] }
//                                 (conj cards: 1 per verb `card:conj-<lang>-<lemma>`, { …card, kind: 'conj',
//                                   activeTense, tenseLast, tenseReps, tenseMisses }; legacy per-tense cards
//                                   carried `tense` and are migrated/ignored; mistakes may carry `lemma`)
//   pattern:<lang>:<id>           a structure to practise (model/patterns.js): { id, lang, name, meaning,
//                                   hint, match, examples [{ text, en, alts }], starter, usedAt, createdAt }
//                                 (its cards: { …card, kind: 'pattern-recognize' | 'pattern-produce', patternKey, wordKey: null })
//
// Ids are random and made on the device that creates the thing, so two devices never clash.

export const KINDS = ['settings', 'lang', 'source', 'transcript', 'capture', 'word', 'lemmafix', 'wordhide', 'wordflag', 'card', 'review', 'entry', 'mistake', 'time', 'goal', 'note', 'freq', 'capsule', 'conjdrill', 'mistakecats', 'pattern'];

export const kindOf = (key) => key.split(':')[0];

/** A short random id (time-ordered prefix so ids sort roughly by creation). */
export function newId(now = Date.now()) {
  const rand = globalThis.crypto?.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 10) : Math.random().toString(36).slice(2, 12);
  return now.toString(36) + rand;
}

/** Records that are written once and never edited: a conflict can't happen, the server copy is the copy. */
export const immutable = (key) => key.startsWith('review:');
