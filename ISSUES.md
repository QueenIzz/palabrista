# Palabrista: what's frustrating, and what's fixed

Started 2026-12-16. Isabel's issues first, then what Claude found reading the app. Each item says
why it happens. Tick an item ([x]) when the fix is deployed.

## Decided with Isabel (2026-12-16)
- Review tick: done once every card due at the start of the day is reviewed; it stays ticked.
  Cards back in a few minutes show as a small "a few more later today" line.
- Stages: each word shows its next step and a one-tap way to take it; a short first-time
  explainer ("how words grow here"), reachable again later.
- Mistakes: no separate page. They fold into Review (a filter) and the Diario (corrections feed
  them; old mistakes are suggested to use in a later entry).
- Home: open on the last language's Today. Language switcher and Settings in the header everywhere.
- Sign-in: full-screen and required on a new device, in the Palabrista look (sign up, forgot password).
- Goals: CEFR can-do lists per level, a level per skill (listening, reading, speaking, writing),
  progress toward the level, and a note or recording when she ticks a goal off.
- Capsule: monthly nudge on Today; recordings sync to her account.
- Cards: Recognize shows the bare word first (sentence after answering). Optional typed answers
  that ignore accents (no Spanish keyboard). Diario correction prompt: don't count missing accents.
- Conjugation: all of it (verb table on the word page, blanked verb forms in her sentences, a drill
  session, per-verb conjugation cards), easy to fill in (no typing tables) and woven into
  review/words/diario rather than a separate corner. No vos or vosotros anywhere.
- Study: a study builder (filters, practice without touching the schedule), leech handling, and a
  cute styled weekly recap.
- Browsing: anything she can do in Anki or Quizlet should be as smooth here: card browser,
  editable cards, better word list, clickable charts.
- Frequency list: blend several everyday-speech sources and fold them to base words ourselves,
  so no one film or genre skews it ("spy movie" words); no vos/vosotros. Show her a few options.
- Desktop: two panes and a dashboard Today, layout B (the plan as a vertical checklist card that
  grows with any number of items, a two-column grid of words, goals, recap, due chart and quick
  study beside it; cards sized to content), with a phone version that stacks the same pieces. Review: layout C for every card (prompt left, answer
  panel right; on a phone the answer panel sits at the bottom of the card). Flashcards flip into
  the same panel; typed cards answer in it. Every card shows the word's stage track (Seen ·
  Recognize · Recall · Use, current one dark). Phone: check the on-screen keyboard never covers
  the answer field or grades on typed cards (visualViewport resize, scroll the field into view,
  test on iPhone Safari). Replaces the earlier "A by default" pick
  (conjugation, fill-in, recall with typing on).
- Buttons (decided): every button is glass (frosted white, slate rim, dark text; on white cards,
  the soft tile fill). Rose only for emphasis marks: due badges, Again, streak, stars, progress.
  In the design system; app gets it in step 1 with the stronger glass.
- ? guide: two pages. Page 1 "The daily loop" (watch, tap a word, study, words grow); page 2
  "Making it yours" (diario, meaningful goals, monthly recording + CEFR link). Plus a Shortcuts
  and tips page (keyboard, capture, five tips). Mocked up on the canvas.
- Meaningful goals (step 11): goals in her own words ("watch Valeria without subtitles") next to
  the CEFR levels; Palabrista suggests words, drills and diario prompts for each. The guide
  promises this, so build it.
- Light abstract cloud motif (her idea): flat white cumulus shapes, soft and see-through, behind
  the cards, on every screen (approved; in the design system). Subtle extra uses on the canvas
  (cloud speech-bubble wordmark, app icon, cloud sync icon, "clear skies" empty states). All four
  approved: wordmark (header, sign-in, guide), app icon + favicon (replace icons/), cloud sync
  icon in the header, "Clear skies" empty states.
- Phone nav: five equal tabs with icons (Today, Words, Study, Diario, Library), current tab on a
  white pill; + is a separate round white button beside the bar.
- Add button (desktop): a quiet white "+ Add ▼" pill that opens a dropdown (watch/read/listen,
  quick capture, word by hand, import, diario entry, a mistake, time away from the app). Rose
  stays for each screen's one main action.
- Contrast: stronger glass, same look (72% white, slate rim, deeper shadow; already in the
  design system's glass, glass-edge and shadow-glass tokens).
- Integration: time logs itself (review, watching in the app, diario). The diario already links in.
- Rollout: small deploys, one area at a time, ticking this file as they go.

## Build order (one deploy each; tests for logic, sw.js VERSION bump every time)
1. ~~**Quick fixes.**~~ Deployed 2026-12-16 (also: glass buttons, rose only as small marks, clouds). Review tick by the new rule (plus "3 more later today" line); stronger glass
   (also in the design system's glass tokens); "next review in 3 h" instead of "Nothing due yet";
   bands and map open their words; diario correction prompt ignores accents; custom scrollbars
   everywhere (thin rounded slate thumb, inset track) so rounded cards and sheets don't get a
   square bar (also written into the design system).
2. ~~**Sign-in gate and home.**~~ Deployed 2026-12-16 (with the header, phone nav, cloud mark + app icon, the ? guide and keyboard shortcuts; Settings redesign deployed later the same day). Full-screen sign-in on a new device; open on the last language's
   Today; header with language switcher and Settings on every screen; Languages becomes the switcher.
3. **Frequency list.** Build 2–3 blends from everyday-speech sources, preferring ones that count
   how many different films/shows a word appears in (e.g. SUBTLEX-ESP's contextual diversity),
   so one spy movie can't push words up. Fold forms with our own table: su, mi, tu, la, eso stay
   themselves, no old accents, no vos/vosotros. Show her the top 200 of each side by side; ship her
   pick. Then fix words already filed under suyo, ése and the like.
4. ~~**Stages and help.**~~ Deployed 2026-12-16 (the ? guide shipped with step 2; "Show me around" tour still to do). Known becomes its own mark (not Use); each word shows its next step with a
   one-tap action. A "?" button in every header opens "How Palabrista works" (five steps, a
   "Show me around" tour of the real screens, shortcuts and tips); it opens by itself the first
   time. Mocked up on the layouts canvas.
5. ~~**Review.**~~ Deployed 2026-12-16 (layout C with the stage track; phone keyboard handled with visualViewport, still to test on her iPhone). Bare word on Recognize fronts ("need context?" tap); optional typed answers,
   accent-insensitive, typed-right suggests Good; end-of-session summary; leeches flagged with a
   hint suggestion; Z to undo.
6. ~~**Browse and edit.**~~ Deployed 2026-12-16. Card browser (search, filters, sort, multi-select, pause, reset, delete);
   cards editable (front, back, sentence shown); word list without the 300 cap, sort by frequency,
   stage, added or due, filter by source. In Library transcripts, words she's studying get a
   star, and a tap adds that line to "Where you met it".
7. ~~**Desktop layout,**~~ Deployed 2026-12-16 (header on every screen, Today dashboard, Words in two panes; review layout C shipped in step 5), from her picks on the canvas: top nav, two-pane Words and Cards, dashboard Today,
   the review layout she chooses.
8. ~~**Study.**~~ Deployed 2026-12-16. Study builder (any filter → a practice session that doesn't move the schedule),
   ready-made sessions (an episode's words, hardest 20, past mistakes), the weekly recap.
9. ~~**Mistakes folded in.**~~ Deployed 2026-12-16. Each mistake linked to its word; edited in place (word page, card
   browser, review); "Mistakes" as a study filter; the diario suggests one past mistake to use.
   The mistake page goes; its link redirects to the filter.
10. ~~**Conjugation.**~~ Deployed 2026-12-16 (a rule-based conjugator checked against the form table, instead of a dataset: no license to worry about). A Spanish verb table (from a conjugation dataset, no vosotros) on each verb's
    page with met forms highlighted; Conjugation cards made for her verbs automatically, with
    tense toggles instead of typing; fill-in cards that blank the verb form and hint the base verb;
    a drill in the study builder; the diario suggests a tense she's drilling.
11. ~~**Goals.**~~ Deployed 2026-12-16 (note when ticking off; a recording comes with step 12). A plain-words explanation of the CEFR scale (A1 to C2, what you can do at each)
    on the Goals page, linked from the ? guide. CEFR level per skill; built-in can-do lists per level plus her own; a progress
    estimate; a note or recording when she ticks one off.
12. **Capsule and recordings.** Monthly Today row; recordings (capsule and signs) sync to her
    account. Needs a Supabase Storage bucket: one SQL paste for her.
13. ~~**Time logs itself:**~~ Deployed 2026-12-16 (merged into one line per day and activity, marked "auto"). review sessions, watching in the app, diario writing.

## Today
- [x] The review checkmark goes back and forth, with no explanation.
  Why: "done" = nothing due right now AND reviewed today. New cards come back after minutes
  (learning steps), so it unticks each time one comes due, then ticks again.
- [x] Languages is the welcome screen, and Settings is only reachable from it (gear on Languages).
- [ ] The time capsule is never prompted or explained, and there is no reason to do it.
  Why: it lives only under More, with no reminder on Today and no "it's been a month" nudge.

## Stages and progress
- [x] It's unclear what Seen → Recognize → Recall → Use mean, or how a word moves up.
  Why: they're computed from card stability (3+ days on a recognition / recall card) and diario
  use. Only the word page explains it, in tiny text.
- [x] (Claude) "I already know this one" pins a word at **Use**, the top stage, so known words
  and words she actually uses count as the same thing ("you know or use").
- [ ] (Claude) ASL has no diario, so a sign can only reach Use with the "I've used it" button.

## Review and cards
- [x] Example sentences make it too easy to remember the meaning.
  Why: Recognize cards show the saved sentence on the front, and Fill-in cards show the English
  meaning as a "hint" under the blank.
- [x] No way to test different conjugations of a word.
  Why: every form is filed under its base word; cards only ask about the base word or the one
  form she met.
- [x] (Claude) No way to study outside the due queue: no extra practice, no filter by source,
  stage, card kind, or "words from this episode".
- [x] (Claude) Hard to find a card: there is no card list anywhere, only the cards section on
  each word page. Cards can be paused or deleted there, never edited.
- [x] (Claude) Words that keep failing (leeches) are never flagged or handled.
- [x] (Claude) The review screen gives no feedback after a session: no count of right/wrong,
  no words to look at again.

## Mistake bank
- [x] Doesn't feel part of the app: it's under More and a small tile on Today.
- [x] Unclear what "Make a card" makes. (It makes a "Fix it" card: the wrong sentence on the
  front, the right one on the back.)
- [x] No way to edit a mistake or its card.
- [x] (Claude) Mistakes aren't linked to words, so a mistake about "estar" doesn't show on
  estar's page or affect its stage.

## Words vs cards
- [ ] (Isabel, canvas comment) The difference between Words and Cards is confusing.
  Decided: cards move into Study (tabs: Review, Build a session, All cards); Words stays her
  vocabulary. Nav: Today · Words · Study · Diario · Library.

## Library
- [ ] (Isabel, canvas comment) In a transcript, words she's studying (Seen to Recall, not yet Use)
  should stand out differently from new words, e.g. a star. The point is recognizing words in the
  wild: a tap opens a small preview card (word, stage, the line, "do you remember what it means?"
  with the meaning hidden until tapped), then "Add to Where you met it" (no new cards) or
  "Open the word". Mocked up on the layouts canvas. Decided: a right answer counts as a light
  review (nudges the recognition card's schedule a little, never as much as a real review); a
  miss, or a word still at Seen, brings its card up within the next day or two to keep it fresh.
  Why: the transcript colors words by stage, but studying words look like any colored word, and
  tapping one opens the full save sheet.
  Partly done (step 6): the star, and "Add this line to …" in the save sheet. Still to do: the
  small preview card with the meaning hidden, and the light review.
- [ ] (Isabel) Recommend a YouTube transcript browser extension (Chrome/Brave) for getting
  transcripts, since copying YouTube's own "Show transcript" panel is fiddly. Point to it where
  she adds a transcript (the paste box on a video's page), in the ? tips, and in Settings →
  Save words from anywhere. Pick one that is free, copies plain text or .srt with timestamps,
  and asks for no more permissions than YouTube; Palabrista's paste box already reads .srt/.vtt
  and the YouTube panel's text.
  Why: a video without a transcript can't be read along or tapped, and getting one is the
  hardest step today.

## Diario
- [ ] (Isabel) There isn't a new prompt for the diario each day.
  Why (suspected, to check): the prompt is picked by days since 1970 in UTC, so it changes at
  6 pm her time, not at midnight; a language whose code isn't exactly "es" (e.g. "es-MX" or
  blank) falls back to 5 English prompts; and there are only 28 Spanish ones, none tied to her
  words, her Library or what she did that day. Fix: change at local midnight, match any "es-…"
  code, write many more prompts, and mix in ones built from her week ("Escribe sobre el
  episodio de Valeria que viste ayer", a word she's learning, a tense she drills).

## Words
- [x] The "Known, by thousand" bars look clickable but aren't.
- [x] The white floating UI (glass nav, tags, sheets) blends into the light background.
- [ ] Hard to actually get to words and cards.
  Why (Claude): the list shows only the newest 300, sorted by date added; no sort by frequency,
  due date or stage age; no card browser.
- [ ] Spanish frequency list feels wrong.
  Why: its source (doozan/spanish_data) files forms under odd base words: "la" → el / ella,
  "su" → suyo, "mi" → mío, "eso" → ése (old accented spelling). So "ella" ranks #2, "suyo" and
  "mío" rank in the top 30, and words she taps can be filed under those too (the same form
  table powers the lemmatizer).
  Fix idea (Isabel): take a raw word-form frequency list and fold it to base words ourselves,
  with our own rules for the small words (su, mi, tu, la, eso stay themselves; no old accents).

## Goals
- [x] Goals are free text ("B1 by August"); want CEFR-style choices.
- [x] (Claude) Can-do goals are a flat checklist, not tied to a level.

## Account and settings
- [x] Should be asked to sign in before anything else, with a polished screen.
  Why: sign-in lives in a card in Settings; the app works signed-out with no prompt.

## Desktop
- [x] Desktop doesn't use the space.
  Why: almost every screen is a 560px column; only a couple use the wide layout.
  Layout options go in an artifact first.

## General
- [ ] No real integration: the pieces (Library, words, mistakes, diario, goals, time) don't feed
  each other much, so things feel arbitrary.
- [ ] (Claude) Recordings (capsule, signs) stay on one device and don't sync.

## Found by Claude

- [x] Settings screen redesign (mocked up on the canvas): section list on the left (You, Languages,
  Study, Save words from anywhere, AI assistant connector, Account & sync, Backup, Help), the
  open section on the right; on a phone the list is its own screen. Study holds new cards/day,
  ignore accents, bare word first. Reached from the header everywhere (step 2).
- [x] Settings → "Save words from anywhere": one section explaining the browser extension (install
  steps, Alt+Shift+P) and the iPhone Share Shortcut, with its capture token. The ? tips page links
  both rows there.
- [ ] Library → "Find something new" (her idea): a curated starter list of shows, YouTube
  channels, podcasts and books per language, tagged by level and topic, filtered by her goals
  and level; one tap adds it to the Library. Optionally the AI assistant connector suggests more.
  Linked from the ? tips page. Fits step 6 (Library).
- [ ] Connector naming: call it an "AI assistant connector" (any MCP client), not "Claude
  connector": Settings section, the ? guide tips, the tool instructions' wording. The server
  already speaks plain MCP; only labels and docs change. Settings and the ? tips are renamed (deployed
  2026-12-16); the tool instructions inside the connector still wait for a connector deploy. (more, from the audit)
- [x] Only the Library source screen uses the wide layout; everything else is phone-width.
- [x] The Today "Review" row says "Nothing due yet: save some words" even when she has cards
  that are simply not due; there's no "next review in 3 h / tomorrow: 12".
- [ ] New cards per day is one global number; no per-language setting, and no hint on Today
  how many new cards are waiting beyond today's limit.
- [x] The Words map's tap target is a 10px canvas cell: tiny on a phone, and a tap shows 4 words
  as text instead of opening anything.
- [x] Marking a word known is final-looking: no "known" list to review or undo later except
  the word page's "Unpin the stage".
- [ ] The diario counts any form written anywhere as Use, even a word copied from the prompt.
- [ ] The capsule always asks the same question (on purpose, for comparison), but never plays
  last month's next to this month's.
- [x] Time logging is manual only; review time isn't counted, and the Library to-do doesn't
  log time when she watches inside the app.
- [ ] "More" mixes daily tools (mistakes, notebook) with one-offs (import, placement).
