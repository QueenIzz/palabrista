# Palabrista: what's frustrating, and what's fixed

Started 2026-12-16. Isabel's issues first, then what Claude found reading the app. Each item says
why it happens. Tick an item ([x]) when the fix is deployed.

## Word levels and phone fixes (2026-12-30, sw v102; Isabel skipped the mock)
- [x] **Move a word to any level by hand**: tap a level on the word's page, up or down, with Undo (`moveWord`).
  Moving down brings the cards above that level back to review now. The Library's save sheet is still up only.
- [x] **Search closed the phone's keyboard on every letter** (Words): the redraw replaced the box being
  typed in. It now stays put (`keepSearchBox`).
- [x] **"More tenses" ran off the phone's screen and had no clear way to close**: tables fit, and "Fewer tenses" closes it.
- [x] **"↻ Another" on the phone's Diario screen** (v106): swaps today's prompt before she starts writing.
- [x] **Your own goals lined up on a phone** (sw v104): circles and × sit on a goal's first line, and the add box matches the rows. The card is as wide as the others, however short the goals (v105).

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
3. ~~**Frequency list.**~~ Deployed 2026-12-22 (sw v85; see "Word list overhaul" below). Build 2–3 blends from everyday-speech sources, preferring ones that count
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
12. **Capsule and recordings.** Monthly Today row and Time Capsule studio shipped (sw v27, v78); recordings (capsule and signs) syncing to her account is still to do. Needs a Supabase Storage bucket: one SQL paste for her.
13. ~~**Time logs itself:**~~ Deployed 2026-12-16 (merged into one line per day and activity, marked "auto"). review sessions, watching in the app, diario writing.

## Redesign: make the site match the canvas (started 2026-12-16)
Order: foundations, then the everyday screens (Today, Words, Study and cards, Review C, Diario,
Library, Settings, the ? guide and Tips, sign-in), then the word list (step 3), then Common
words and Goals on real data. Fix the "added to today's new cards" pacing early.
- [x] **Foundations** (sw v26):
  - lighter shadow tokens (card .11, glass .10, chips 0 1px 4px .10) and a spacing scale;
  - cumulus SVG clouds at fixed sizes, pinned to the bottom corners (smaller on phones);
  - a Goals tab in the desktop header (phone: five tabs; Goals opens from Today), G then O;
  - Add on desktop is a dropdown (the phone + keeps the sheet);
  - phone nav and + both 62px;
  - no coral mark on the bare sky on phones (glass ?, settings and language instead);
  - the second row of chips is gone: tab pages have none, deep pages get a quiet breadcrumb
    ("← Words"), and the language name isn't repeated;
  - Cards counts as Study in the nav; a proper cog icon for Settings.
- [x] **Today** (sw v27): A's checklist in B's grid (circles, a "Next" ring, done struck
  through, "n of m done" with a bar). Rows: review, diario, Continue <source>, inbox, the next
  can-do (her own goal first), the monthly capsule. Right side: Words (stage bar, four stages
  that open their words, known, cards that keep slipping), Goals (% of everyday speech, next
  can-do), Due this week (7 bars), Quick study chips. Phones: a glass Goals line under the title.
  More is retired: old links land on Goals, which now links Time, Time capsule and Find my
  level; Settings › Languages edits and removes languages. Adding words says when they start
  ("18 already waiting, so these start on Thursday") instead of "added to today's new cards".
  Stage colours now match the design system (Seen #D6EEF4, Recall #5FAFBF).
- [x] **Words** (sw v28), checked against the "Words: list + word" board. List on the left
  (round search with icon, stage chips, Sort/From as inline text menus, rows with dot, word,
  meaning, #rank, ↑ ↓ and Enter), the chosen word on the right (big title, pos · meaning · rank,
  Study this word (a practice session of just that word) and Edit (a sheet), four stage tiles
  with "You are here", the next step in rose, Forms (present and preterite, More tenses folds the
  rest and the drill), Where you met it, Cards as chips that open the editor). Phones: the list,
  and a word opens its own page with the same pieces stacked. Kept beyond the board, on purpose:
  a Hear-it button by the title, "Look it up", I've used it / I already knew it, Note a mistake,
  Delete; Mistakes show only when there are some. The map, holes and bands moved to Goals.
  Content is now 1360px wide like the boards (was 1180).
- [x] **Study and All cards** (sw v29), checked against "Study on a phone" and "Study › All
  cards". Glass tabs Review · n due / Build a session / All cards · n. Study: a Review card with a
  play button ("moves your schedule"), Practice tiles (ready-made, plus saved mixes in rose with
  ★, ✕ to forget), Build your own with chips (From, Stage, Card type, How many; several at once),
  Type the answers, ☆ Save this mix, and a "20 of 46 cards match · Start →" bar (fixed above the
  nav on phones). Desktop: Review and Build on the left, Practice, This week and Conjugation on
  the right. All cards: a table (Front, Kind, Due, Lapses, Word) with filter pills and toggles
  (Keep slipping, Paused, Mistakes), "Study these n →", and the editor beside it (preview of the
  front, Front, Back, Shown after answering, Pause / Reset / Delete / Save); phones open the
  editor as a sheet. Differences, on purpose: the tabs also show on phones (the only way to All
  cards there); empty practice tiles are hidden; the tick boxes stay (picking several to pause,
  reset or delete); "Failed often" is called "Keep slipping" to match the leech wording.
- [x] **Review C** (sw v30), checked against "Review C: typed", "flashcard" and "on a phone". Full
  width; the card fills the screen in two halves, white prompt and pale-sky answer, both centred;
  a huge word (88px); stage track with past stages filled teal and the current one ink; the answer
  in a white box (with Claude's picture when the word has one), the sentence beside it after
  answering; grades grey on sky with their key (1–4), Good outlined; a white "Show answer" button.
  Phones: the white prompt on top, the sky panel at the bottom, no card-type pill and no key
  numbers. Differences, on purpose: Type answers and Undo are small round buttons at the end of
  the progress row (the boards have no place for them, and she uses both); "Practice" shows there
  as a tag in practice sessions; the language tag only shows when a review mixes languages.
- [x] **Diario** (sw v31), checked against "Diario, desktop", "Diario on a phone" and "Writing on
  a phone". Desktop: month calendar (days with entries filled, today rose) and past entries
  (day, word count, two lines, chips of the words she's learning that it used) | the page
  (date, ↻ Another prompt, Write freely, the prompt, a text box that marks the words she's
  learning as she types, saves itself, "n palabras · n min · saved") | hints (Try these words,
  ticked as she uses them, hover for where she met them; Tense to try; Get this one right today;
  When you're done → Ask for corrections; Hide hints · focus mode). A past entry opens in the
  middle (Edit, Ask for corrections, Delete). Phones: week strip, today's prompt with Try words
  and Start writing (Keep writing once begun), This week, Earlier by month (opens that month's
  calendar); writing is a full page with ✕, "Martes 16 · saved", Done, and a hint tray above the
  keyboard. Also fixes the daily prompt (it now changes at local midnight, works for any "es…"
  code, has 50 Spanish prompts, and every third day one is built from her last source or a word
  she's learning). Differences, on purpose: "Start writing" and "Done for today" are soft, not
  rose (her rule: rose only for small emphasis, never a whole button); the small phone "Done"
  stays rose. "All →" on Past entries is left out: the list scrolls and holds every entry.
- [x] **Library** (sw v32), checked against "Library, desktop" and "Library on a phone". Kicker
  "n going · n words saved from here this month", Find something new (glass) and + Add to library
  (white). A Continue card for the last one she opened (rose tile with play and where she left
  off, progress bar from her progress note, "n words saved · ★ n lines with words you're
  learning", word chips, Keep watching/reading/listening →). Type chips | status chips (Going,
  Want, Finished; "Using" is now "Going") and Sort (Last opened, Most saved, A–Z). Cards in a
  grid: tinted tile with icon and type, title, progress, bar, saved · ★, the last saved line.
  Right: inbox (n captures to sort), Find something new (a hand-picked list per level in
  src/data/discover.js, three that fit her level, + adds one to Want, "More ideas, by level"
  opens them all), the YouTube Transcript tip. Phones: the same pieces stacked, rows instead of
  cards, search button opens Find something new. Differences, on purpose: the inbox card shows
  even when empty (it is the only way into the inbox from here); the phone has no "+ Add"
  button, the + in the nav does it.
- [x] **Settings, ? guide, Tips** (sw v33), checked against "Settings", "How it works" (1 and 2)
  and "Shortcuts and tips". Settings: a white section list (You, Languages with a count, Study,
  Save words from anywhere, AI assistant connector, Account & sync with ☁✓ when synced, Backup,
  Help) and one section at a time beside it; on phones the list, then a page per section. Save
  words from anywhere is numbered steps with their buttons (Download ↓, Open the guide →) and a
  Capture token box (Make a new one). The ? guide pages already matched. Tips is wide with two
  columns: Keyboard (now with H to hear it and / to search, both wired up) and Saving words from
  anywhere | Tips (Find something new, Known, Stars, the leech ⚑, levels, AI assistant), each
  with its link. Differences, on purpose: the board's "Capture token · made 3 Dec · used today"
  and "Turn off" need the token's dates from the server, which the app can't read yet, so the
  box explains the token instead; "Copy token" appears once a token is made (it is shown only
  once); Download fetches the whole repo zip (the extension is its "extension" folder) since
  there is no separate extension download; the "Also new in Settings" card was a note on the
  board, not part of the page.
- [x] **Sign-in and first run** (sw v34), checked against "Sign-in, desktop", "on a phone", "New
  account, and a forgotten password", "When things go sideways", "First run" (desktop and phone)
  and "Clouds at any width". Desktop: the brand on a big cloud with three sample word cards
  floating in the sky, the card on the right; phones: the brand on a small cloud above the card,
  one cloud bottom right. Every state is built: Sign in / Create account tabs; Bienvenida de
  vuelta; Empieza aquí (8+ characters, "Sign in with that account"); Mira tu correo (Open mail
  for Gmail, Outlook, iCloud and Yahoo addresses, Send it again, Use a different email, the
  Supabase Auth note); ¿Olvidaste la contraseña? (‹ Back to sign in, Send reset link); Una
  contraseña nueva (the reset link now lands on #/reset, Show password, Save and sign in); a
  wrong password outlines the field and says so; offline shows the rose note and dims Sign in;
  Signing in… spins. "Try it on this device first" skips sign-in on this device; the first run
  ("What are you learning?", Español / ASL / Something else, Start with Español →) shows
  "On this device only · Sign in to sync", which opens #/signin. Signing in after trying it
  asks about the words already here: Add them to my account, or Leave them out (they are
  dropped from this device only, with no deletions sent to the account; store.forget, tested).
  Differences, on purpose: the primary buttons are coral as the boards show (on the white card,
  never on bare sky); the floating word cards are sample words, not hers.
- [x] **Word list (step 3)** (Done, sw v85 — 10k definitions, everyday re-blend, phrases, and homographs shipped; see "Word list overhaul" below): our own list from three corpora
  (subtitles, news, Wikipedia; scripts/build-spanish-list.mjs), with a short meaning for each of
  the top 3,000 that new words take when none is given (marked meaningFrom: 'list', cleared
  when she edits it). Her review page: "Spanish word list: top 3,000 to check"
  (https://claude.ai/artifact/SwdeFnhDkQcuAEjzzmxSFT); comments there feed the next build.
- [x] **Common words and Goals** (sw v38), checked against "Goals and progress" (desktop and
  phone), "Common words: sort them" (desktop and phone), "Later = low priority" and "Where it
  starts". Goals: Everyday Spanish (her top 2,000 words as circles, 1,000 on a phone; her call
  after two rounds of other pictures: the original heatmap, circles instead of squares), % of
  everyday speech and the month's change, the bars by stretch (each opens Common words there), Go
  through the common words, N left to sort; Your level with the next can-dos; Your own goals;
  Time this week by day; the Time capsule. Phones stack goals, level, everyday, time, capsule.
  Common words (#/l/:lang/common?b=501): Jump to, the rows (I know it, Learn, Later, peek; keys ↑ ↓
  K L Space P Z), This session, To learn, Make N cards with the pace note, Put these first. A
  phone shows one word at a time (tap or swipe) and Make cards at the bottom. Priority
  First/Normal/Later on the word page; Later waits two months, then goes behind every other new
  card, and its cards show "Low priority" in review (tested).
  Differences, on purpose: the circles are a picture only (no tapping); the bars count every stage
  as "yours"; Time groups everything but Review and Writing as "Watching & more" (Listening,
  Reading, Class… are logged too); capsule months show the year, not the length (recordings don't
  store it); Later makes its cards right away, as the board's card shows; the list loads as she
  scrolls within a stretch, then links to the next.

## Design pass 2: Today, More, spacing, Words (planned 2026-12-16; built in Redesign above, sw v26–v28)
From her canvas comments ("not what the page looks like in real life; old coral button; spacing
is off; More feels disconnected"; "Words two-pane isn't implemented, is it planned?") and Claude's
screenshots of the live app at 1440 px and 390 px. Plan only: mock up first, then build.

What's wrong now (live app):
- **More ⋯** is a lone chip in its own row above the greeting, on desktop and phone. It pushes
  Today down ~60 px and says nothing about what's inside. Inside: Goals, Time, Time capsule,
  Notebook, Mistakes, Import, Find my level, and edit/remove the language.
- **A second row of navigation under the header.** Words shows "← Today" and "Español · Words"
  chips although the header already has the tabs and the language picker. Same on other screens.
- **Today on desktop uses half the page.** It's the plan card plus three small tiles, with
  mismatched heights (Words is tall; Mistake bank and Goals are short, text-only) and empty space
  below. The canvas board (Today B) shows more than the app has: stage tiles, level, week recap,
  due chart, quick study.
- **The canvas board is out of date too.** It still uses the coral "Write in your diario" button
  from before glass became the default.
- **Spacing has no system.** Gaps are 12, 14, 18, 22 px depending on the screen; card padding and
  title spacing vary too.
- **Words isn't the two-pane design.** The live page is coverage map | list, and a word opens on its
  own page. The design is list | the selected word (stage track, next step, forms, where you met
  it, cards).

The plan:
1. **Retire More.** Each item moves to where you'd look for it:
   - Goals, Time and Time capsule → one "Goals and progress" page (level, own goals, time chart,
     monthly capsule). Reached from the Today tile and from the avatar menu.
   - Mistakes → Study, where they already are as Fix cards; also on each word.
   - Notebook → the Diario tab, as "Entries | Notebook". Both are her own writing.
   - Import words → the + Add menu. Find my level → the Goals page.
   - Edit or remove a language → the "Español ▾" picker menu, next to "Add a language".
   - The capsule also becomes a Today plan row once a month, so it no longer depends on More.
2. **No second navigation row when the header is there.** Drop the back chip and language tag on
   top-level pages. Deep pages (a word, an entry, a source) get a small breadcrumb by the title
   ("Words › aprovechar") instead of chips.
3. **A spacing scale**: 4 / 8 / 12 / 16 / 24 / 32 as CSS variables in app.css, with one value per
   kind of gap: page gutter 24 (phone 16), between cards 16, card padding 20 (phone 16), between
   title and content 16, rows inside a card 12. Then audit every screen against it.
4. **Today, desktop**: re-mock Today B in the current system first (glass buttons, rose only as an
   accent: a check, a badge, the streak dot). Then build it:
   - left, a vertical plan checklist that can grow past 4 items;
   - right, a grid: Words with stage tiles, level and goals, week recap, due in the next 7 days,
     quick study.
   - Phone: the same order in one column.
5. **Words, master-detail on desktop**:
   - left, the list (search, stage chips, sort, source);
   - right, the selected word, using the parts the word page already has;
   - the coverage map becomes a collapsible "How much of everyday Spanish" card above the list, or
     moves to Goals (her call).
   - Phone: unchanged, list → word page.
6. **Deploy order**: spacing scale + no second nav row → More retired → Today → Words. One deploy
   each, with desktop and phone screenshots before each push.

Her answers (2026-12-16):
- **Notebook**: drop it for now. Hide the screen and its links, keep the data.
- **Coverage map**: moves to Goals.
- **"Find something new"** in the Library: a hand-picked list per level.
- Iterate on the canvas before any rebuild.

Frequency list (her ask): she should be able to go through as many common words as she likes, in
a better-designed flow than the 10,000-square grid and the "holes, 10 at a time" sheet. Canvas
row "The common words, sorted":
- the Goals card "Everyday Spanish": bands of the list, with a stage mix and % for each;
- a full page with a band list to jump to, and an endless list by rank (I know it / Learn / Skip,
  keys K / L / Space, peek P, undo Z);
- a "To learn" tray that makes the cards, and a tally for the session;
- on a phone, swipe or two buttons.

From her second round of canvas comments (2026-12-16; boards added: Goals and progress for
desktop and phone, Study on a phone, "Later" in the common words):
- **Clouds**: give them fixed sizes, pinned to the corners. They're sized from the window now and
  look stretched on wide or short windows.
- **Glass has two levels.** Floating bars (header, nav, sheets) keep the deep shadow. Small
  chips and pills get a thin outline and only a hint of shadow (both the canvas and the site are
  too heavy now).
- **Phone header**: no coral logo on the teal sky.
- **Diario**: build it exactly as the board shows ("I love this!!").
- **Review on a phone**: drop the card-type pill; the stage track plus one instruction line is
  enough (board updated).
- **Leech** (keep the word): explain it on the badge (hover or tap), in the review note after
  the 4th miss, and on the Tips page.
- **New cards**: the toast "added to today's new cards" is wrong (15 a day is the cap). Show when
  they'll arrive, and link to the pace setting.
- **"Later"**: hides a word for 2 months (in the common words list, and on a word's page).
- **Study on a phone**: chip-based "Build your own" with a live match count, and saved sessions.
- **Library tip and Settings › Save words from anywhere**: link the YouTube Transcript
  extension, https://chromewebstore.google.com/detail/youtube-transcript/jgibaoklabopileepldnlkbbcibhbgmd
- **Spotify** (yes, planned). Sign in with PKCE and a public client id (works on Pages; no
  secret). Import playlists, liked songs and what's playing as Library items. There are no lyrics
  in the API, so she pastes them.
  - It must work for two people, each with their own Palabrista and Spotify accounts.
  - The Spotify token stays on the device, keyed by Palabrista user id. It's never synced and
    never in records, and it's cleared on sign-out.
  - Songs are normal records of that user.
  - The Spotify app is in development mode, so she adds both Spotify emails in its dashboard.
    She registers the app herself; only the client id goes in config.

Third round (2026-12-16):
- **No target dates.** Goals never says "aiming for B1 by August": progress happens when it
  happens.
- **Goals desktop** has two columns that stack on their own (Everyday Spanish and level on the
  left; goals, time and capsule on the right), so list length never leaves gaps. The capsule
  shows "next in N days".
- **"Later" = low priority.** It waits behind every other new card and never comes before 2
  months. A clock tag "Low priority" shows in the list, on the card and on the word page
  (Priority: First / Normal / Later).
- **New-card note** counts what's already waiting ("18 already waiting… these start
  Thursday"), with "Put these first" and "Change the pace". New cards are first in, first out.
- **Common words on a phone**: one word at a time (big card, swipe or 3 big buttons) plus a
  plain "Up next" list.
- **Study on a phone**: "Save this mix". Saved mixes appear as cards in the Practice row (no
  "Saved sessions" row).
- **Shadows**:
  - glass `0 4px 14px rgba(30,80,96,.10)`;
  - cards `0 10px 28px rgba(30,80,96,.11)`;
  - selected chips `0 1px 4px rgba(30,80,96,.10)`.

  Update the design system too.
- **Phone nav**: the bar and the + are both 62px, with a drawn + icon.
- **Sign-in page** (new boards): the first screen when signed out, with "Try it on this device
  first". Today sign-in only lives in Settings.
  - The canvas now has every state:
    - create account, check your email, forgot password, new password;
    - wrong password, offline, signing in;
    - "12 words on this device: add them to your account?";
    - first run (pick a language).
  - Build: a `welcome.js` view and a `#/welcome` route. A device-only flag lives in local meta.
    It reuses the cloud.js sign-in functions with no backend change. Settings keeps a short
    account section.

Fourth round (2026-12-16):
- **Clouds**: one cumulus SVG outline (uneven puffs, flat base, a soft blue underside, a faint
  back puff), never stacked circles.
  - Fixed px sizes, pinned to the bottom corners and partly off the edge, so they never stretch.
  - The small top cloud only shows at 1100px and wider; a phone gets one cloud. See the "Clouds
    at any width" board.
- **Coral never touches bare sky.** The mark and wordmark sit on a white cloud (sign-in) or a
  glass pill (header, first run).
- **Goals**: a 6th desktop tab. On a phone it opens from a progress line on Today (the phone
  nav is full).
- **Auth emails** say they come from Supabase Auth. Templates are shared with Executive
  Function, so they're left unbranded.
- **Older boards redrawn** (Today desk and phone, Words, Study › All cards, Settings, Review C
  x3) in the new style: cumulus clouds, lighter shadows, Goals tab. Today = A's checklist
  (circles, a "Next" ring, done struck through) in B's grid, plus a Goals card. The phone shows
  no wordmark at the top; under the greeting, a glass line ("58% of everyday Spanish · Goals ›")
  opens Goals. The editor's Save button is a regular button (rose is never a whole button).
  Whether Goals stays off the phone nav is still her call.

**Our own word list with meanings** (her call, 2026-12-16; replaces "bundle Wiktionary"). This
is step 3, the frequency-list source.
1. Combine a few frequency sources so no single corpus skews the list:
   - OpenSubtitles (what we use now);
   - a written or web corpus;
   - maybe SUBTLEX-ESP.

   Check each source's license, and credit them in data/README.md.
2. Reduce every form to its base word with the form table plus the lemma code. Merge the counts
   and rank by a blend.
3. Drop the junk:
   - names and English words;
   - subtitle artefacts, interjections and onomatopoeia;
   - words that are only common in one corpus (e.g. TV-only slang, or "capítulo" from episode
     titles).

   Then read the top ~3,000 by eye.
4. Claude writes a short English meaning (and part of speech) for each, in batches, checking
   against the form table. Her own meaning always wins in the app.

## Today
- [x] The review checkmark goes back and forth, with no explanation.
  Why: "done" = nothing due right now AND reviewed today. New cards come back after minutes
  (learning steps), so it unticks each time one comes due, then ticks again.
- [x] Languages is the welcome screen, and Settings is only reachable from it (gear on Languages).
- [x] The time capsule is never prompted or explained, and there is no reason to do it. (Done: monthly row on Today, upgraded capsule card with inline playback on Goals, and redesigned Time Capsule studio in sw v78; cross-device recording sync is still tracked under General.)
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
- [x] **(Isabel, 2026-12-21) Clicking "I don't know: show me" counts as a right answer.** (Fixed 2026-12-23, sw v88: `reveal(true)` marks `gaveUp = true` in `review.js`, so **Again** is suggested and focused instead of **Good**, and the spoken-only skip link stays hidden.)

## Mistake bank
- [x] Doesn't feel part of the app: it's under More and a small tile on Today.
- [x] Unclear what "Make a card" makes. (It makes a "Fix it" card: the wrong sentence on the
  front, the right one on the back.)
- [x] No way to edit a mistake or its card.
- [x] (Claude) Mistakes aren't linked to words, so a mistake about "estar" doesn't show on
  estar's page or affect its stage.

## Words vs cards
- [x] (Isabel, canvas comment) The difference between Words and Cards is confusing. (Shipped in Study/All cards redesign, sw v29; remaining "cards" wording settled 2026-12-21 below.)
  Decided: cards move into Study (tabs: Review, Build a session, All cards); Words stays her
  vocabulary. Nav: Today · Words · Study · Diario · Library.

## Library
- [x] **URGENT (Isabel, 2026-12-18): adding to Library looks like it only takes a link.**
  - **Built 2026-12-19 (sw v69), as board 1:** Add a link | Paste text | Add a file (`newSourceView`).
    Files: .txt, EPUB (`model/zip.js` + `model/epub.js`, chapters into `transcript.chapters`) and
    text PDFs (pdf.js 6.5 legacy in `vendor/pdfjs`, loaded only for a PDF; 10-page chapters via
    `model/pdftext.js`). The whole book is added; she picks the chapter to start with and checks its
    text. New type: Story. Tests: `test/books.test.mjs` (made-up EPUB and PDF text). Still to do:
    the + menu row and the empty Library's "Add a story" link (they can open `?mode=text`).
  - She wanted to paste a story and couldn't see how.
  - **Mocked 2026-12-18:** board "1 · Add to library: paste a story" on the main canvas (row "Library: paste, read, save"), desktop and phone. Waiting for her OK.
  - **Before building: mock it fully and accurately** (phone and desktop, real content, real sizes)
    on the main canvas "Palabrista desktop layouts" (slug 737fa502-0c5b-436c-acb7-c4b098999ea8),
    and wait for Isabel to look at it and say go.
  - Why: "Add to library" (`newSourceView` in `src/app/views/library.js`) opens on a Link field
    ("Paste a link (YouTube, Instagram, podcast, article)…") and has no place for text. A link
    isn't actually required (a title alone saves), and the item's page then shows "Add the
    words" with a paste box. But nothing says so, and it takes two screens.
  - Fix: on the Add screen, offer "Paste the text" next to "Paste a link". Choosing it shows a big
    text box, and sets the type to Article (with a Book/Story choice). Save makes the item and
    its text in one go, using the same `parseTranscript` → `transcript:` record as the item page,
    so the words are tappable right away. The title comes from the first line if left blank.
    "Load a file" (.txt, and later PDF, see the Goals/PDF plan at the end) goes there too.
  - Also: make "Link" read as optional, and show a "Paste a story or article" entry in Library's
    add menu and empty state.
  - Test: saving with text and no link makes a source plus a transcript with its lines.
  - **Her round 1 comments (2026-12-19):** the choice reads "Add a link | Paste text | Add a file",
    with more contrast. **PDF and EPUB ship with this, not later** (her call): Add a file takes
    .txt, PDF and EPUB from the start. The file's text lands in a box to check before adding; a long
    book comes a chapter (EPUB) or a page range (PDF) at a time. Text-based PDFs only; a scanned
    page is the separate photo-to-text step (MEDIA-PLAN step 8).
    - PDF: Mozilla's pdf.js as a file (no build step), text page by page; page numbers feed the
      book's page progress (`capture.page`).
    - EPUB: it's a zip of XHTML chapters. Unzip in the browser (a small vendored unzip, or
      `DecompressionStream` over the zip entries), read the spine order from the OPF, and take each
      chapter's paragraphs (`<p>`) as paragraphs. Title and author from the OPF metadata.
    - Both are vendored files with their licenses noted in data/README.md (or a vendor/README).
    - Tests: a small sample .epub and a text PDF (made by the test, not real books) give the right
      paragraphs and chapter/page splits.
- [x] **URGENT (Isabel, 2026-12-18, screenshot): a book or story has no proper reading view.**
  - **Built 2026-12-19 (sw v66), as boards 2c and 2b C:** `src/app/views/reader.js`. Paragraphs are
    kept for text pasted from now on (`p: true` on a paragraph's first sentence); texts pasted
    before read in groups of four sentences until she replaces the text. Chapters show once EPUB
    import fills `transcript.chapters` ([{ title, start }]). Checked headless at 390, 1000 and
    1440, Focus view included.
  - Was: a pasted text got the video layout: a left column that only holds Quick capture / Log time /
  Start timer (mostly empty space), and the text squeezed into a scrolling box on the right,
  headed "Transcript".
  - **Mocked 2026-12-18:** board "2 · A reading view for stories and articles" on the main canvas (row "Library: paste, read, save"), desktop and phone. Waiting for her OK.
  - **Before building: mock it fully and accurately** (phone and desktop, real content, real sizes)
    on the main canvas "Palabrista desktop layouts" (slug 737fa502-0c5b-436c-acb7-c4b098999ea8),
    and wait for Isabel to look at it and say go.
  - Why: the source page (`sourceView` in `src/app/views/library.js`) is built around a YouTube
    player plus a transcript. Plain text is cut into one sentence per line (`model/transcript.js`,
    the plain-text path), so a story reads as a list of separate sentences, not paragraphs. The
    "1 new" pills (line ~339) are made for subtitle lines, and break up the prose.
  - Fix, for books, articles and stories (any source without a video):
    - One centred reading column (about 65–70 characters wide), with the page itself scrolling,
      not a box inside it. Comfortable type size and line height. Headed by the title, not
      "Transcript".
    - Keep her paragraphs: store which sentences start a paragraph and draw them as flowing
      text. Sentences stay separate underneath, so a tap still saves the word with its sentence.
    - Timer, Log time and Quick capture go to a slim bar or the header, not a column of their own.
    - Hide the "1 new" pills while reading, or swap them for a light mark in the margin.
    - Show where she is: remember the scroll position, and show progress as % or pages. With the
      PDF upload and long books: chapters or page ranges, with next/previous.
    - Keep the word tints and the ★ for words she's studying (see above). Check phone and
      desktop, and mock both on the main canvas first.
  - Test: pasted text with blank lines between paragraphs keeps its paragraphs, and every
    sentence is still its own segment.
  - **Her round 1 comments (2026-12-19), build exactly as the board shows:**
    - The key sits at the top, under the title: new · seen · recognize · ★ learning. No
      "plain = known".
    - Its spacing: title (40 px desktop / 28 phone, line-height 1.15), 6 px (4 phone), the meta line
      at 14/20 px (13/18 phone), 12 px (10 phone), the key at 13/20 px (12/18 phone, gaps 6×16 /
      4×12), underline offset 3 px in the key; then 16 px (12 phone) and a 1 px #EEF1EF rule; then
      18 px (14 phone) to the first paragraph. The key and meta must not inherit the story's 1.75
      line height.
    - No Quick capture in the reading view's bar (Timer, Log time, Edit). No mark for a line or
      paragraph with one new word, anywhere (her call: "easy to see if it's the only new word").
      The "1 new" pill on video transcripts was removed 2026-12-19 (sw v63).
    - Check in a real browser at 390, 1000 and 1440 px before deploying.
  - **Round 2 (2026-12-19): the layout moved to boards 2b/2c.** The page follows the diario
    redesign (board 2c; she OK'd the desktop and the phone 2026-12-19): the whole chapter in one white card in the middle,
    Contents + Your time on the left, the words she's learning in this text on the right.
    - ⤢ Focus view = version C on board 2b (she picked it): big text on a light sky, the
      paragraph she's on bright, the others faded, a small glass bar (Timer, Log time, Aa). Esc
      or ⤢ goes back; remember the last view. Page lightened and marks deepened there for
      contrast (her note).
    - Chapters only on multi-chapter texts (her call): with one part, no Contents list, no
      "Chapter 1 of 5", no ‹ Back / Chapter › buttons, no phone chapter picker; just progress.
    - No chapters: the left column is This document (her word: it could be an article; progress, minutes left, word count, where it
      came from) + Saved from here (words saved from this text, each with its sentence; tap to
      jump) + Your time; the footer is the word count and % read. Saved from here also goes
      under Contents on books (board 2c, both desktop frames). It never disappears: before anything
      is saved it says "none yet" and how to save (tap a word), so the column doesn't jump. A long list scrolls
      inside its card (about 5 showing), so Your time stays in reach (her call).
    - No bulk "I know the rest" button (her call: "dangerous"). The live "Mark the N new as known"
      on video transcripts was removed too (her call, 2026-12-19, sw v65).
- [x] **URGENT (Isabel, 2026-12-18, screenshot): the "save this word" sheet is confusing.** She
  - **Built 2026-12-19 (sw v67), as board 3:** `captureSheet` in library.js (videos and the reading
    view). Still to do: the Inbox and Quick capture have their own "Make:" toggles; give them the
    same "How to practise it" rows and wording.
  - **Mocked 2026-12-18:** board "3 · Save this word, clearer" on the main canvas (row "Library: paste, read, save"), desktop and phone. Waiting for her OK.
  can't tell what the buttons do, or whether they're what she wants.
  - **Before building: mock it fully and accurately** (phone and desktop, real content, real sizes)
    on the main canvas "Palabrista desktop layouts" (slug 737fa502-0c5b-436c-acb7-c4b098999ea8),
    and wait for Isabel to look at it and say go.
  - What each part does today (`captureSheet` in `src/app/views/library.js`):
    - "Saved under empapado": an editable box for the base word it's filed under. It looks like
      a heading, not something you can change.
    - "← add word before / add word after →": widen the selection to save a phrase (e.g.
      "completamente empapado"). Nothing says that.
    - "Make: Fill-in · Listening · Word → meaning · Meaning → word": which review cards to make.
      Three are on by default. Listening is greyed out because a text has no timings, with no
      reason given. With none picked, Save sends the word to the Inbox instead.
    - "Save with its sentence": adds the word (stage Seen), keeps this sentence, and makes the
      ticked cards.
    - "I already know this one": counts the word as known (Common words, the Goals picture). It
      keeps no sentence and makes no cards. It's the darkest, heaviest button, so it reads as
      the main action.
  - Fix: say the outcome on the buttons, and show less up front.
    - The two answers, each labelled with what happens: "Learn it: saves this sentence and
      3 cards" (rose, the main one) and "I know it: counts as known, no cards" (glass,
      secondary).
    - The word at the top with a small pencil: "filed under empapado · change". On tap it becomes
      editable, with a one-line hint ("the dictionary form, e.g. tener for tienes").
    - Phrase: "Save a phrase instead" opens the ← / → widening, with the phrase shown as it grows.
    - Cards: one line, "3 cards: fill-in, word → meaning, meaning → word ▾", which opens the
      choices with a short line each. Listening says "needs a video or audio with times"
      instead of being greyed out.
    - Meaning: "What it means (optional)" with "look it up" beside it. Drop the batch/AI wording.
    - Mock it on phone and desktop on the main canvas first. The same sheet opens from the
      Inbox and quick capture (check `Make:` near line ~642), so change them together.
  - **Her round 1 comments (2026-12-19):**
    - Phrase: "Save a phrase instead" opens the sentence as word chips; tap each word of the
      phrase (picked ones rose), and "Filed under" fills in. Replaces ← / → (she OK'd: "looks good
      for now").
    - Learn it says "saves the word, with this sentence, to practise"; no card counts or kinds in
      the sheet until the "cards" wording poll (see the POLL item).
    - Tick boxes: the muted grey (#64747A) with a white tick, not black.
  - Test: "I know it" makes no cards; "Learn it" with no cards ticked lands in the Inbox, and
    the button says so.
- [x] **Set a word's stage from the Library (Isabel, 2026-12-19; decided 2026-12-21).** While reading or
  watching, she wants to mark a word she meets as Seen, Recognize, Recall (and so on) right
  there, not only "Learn it" or "I know it".
  - **Decided (2026-12-21):**
    - Reuse Common words' `stageFloor` (not `stageOverride` and not fake FSRS history): setting
      Recognize or Recall starts the word at that stage, skips earlier cards, and still lets
      reviews/diario carry it higher naturally.
    - Lives inside the save sheet (no long-press gesture on the text).
    - Moving a word down clears `stageFloor`/`knownAt` and restores practice cards, backed by
      `undoToast` (`withUndo`).
  - Mock it on the main canvas (phone and desktop) before building. (Isabel waived the mock for this one, 2026-12-23.)
  - **Live in sw v91 (2026-12-23).** The save sheet has Seen · Recognize · Recall: "Start it at" for a new or known word, "Move it up to" (at once, with Undo) for one she's learning.
  - **Up only (Isabel, 2026-12-23, replaces "moving a word down" above):** a word she's learning can't be moved down. Undo takes back a mis-tap; a word marked known can start again at any stage.
  - How practice stays safe (`setWordStage` in `queries.js`, tests in `test/set-stage.test.mjs`): the word gets `stageFloor` + `skipEarlier`, and its Recognize card *rests* (worked out, never paused, reset or deleted) while it has an unpaused recall or fill-in card. A skipped card must never gate unlocks, or a half-started word would vanish from review. An unstarted Recognize card doesn't wait for a harder card to settle (found in the Neon review). Words placed in Common words have no `skipEarlier`, so their practice didn't change.
- [x] **FIGURE IT OUT (Isabel, 2026-12-19): names shouldn't show up as new words.** (Done, sw v75: `model/names.js`, `q.namesIn`, tests in `test/names.test.mjs`. A capital met mid-sentence is a name everywhere in that text, and a capitalized word the frequency list, form table and her words don't know is a likely name; both step back if the word also appears in lower case. All-caps is never a name. Still open below: the "It's a name" button.) Today a capital
  letter mid-sentence counts as a name (`isName` in library.js), but a name at the start of a
  sentence ("Marta abrió…") still shows as new, and so do names the heuristic misses. Ideas to try:
  - A word that appears capitalized mid-sentence anywhere in the same text is a name everywhere in
    that text, sentence starts included.
  - A capitalized word that isn't in the bundled Spanish frequency list or form table is likely a
    name.
  - "It's a name" in the save sheet, remembered per language (like her lemma fixes), so it never
    shows as new again.
  - Check false positives (sentence-start words, titles, all-caps headings) with tests before
    shipping.
- [ ] **"It's a name" in the save sheet** (the last idea from the names item): remembered per language, like her lemma fixes, so a name the rules miss never shows as new again. Mock first.
- [x] **(Isabel, 2026-12-19, canvas comment) The word-colour key is only at the end of a text.** (Done for the reading view in sw v66; video pages still have `.legend` at the bottom and are tracked under "Left over from the Library build" below.)
  It applies to the whole Library: the legend (new · seen · recognize · ★ learning · plain = known)
  sits under the last line of a transcript (`sourceView`, the `.legend` block), so on a long text
  or video she has to scroll to the bottom to read it. Fix: show it at the top, under the title
  (reading view) or in the transcript's header row (videos), and keep it visible while she reads
  (it scrolls with the header on a video's sticky column). Mocked in board 2 for the reading view;
  mock the video page too before building.
- [x] **(Isabel, 2026-12-19, canvas comment) Say what Quick capture is for, the first time it's useful.** (Dropped 2026-12-22, sw v87: Quick capture retired from the UI; Inbox remains for browser extension & iPhone captures.)
  Decided with her: Quick capture leaves the reading view (a tap on a word does its job there) and
  stays on items with nothing to tap: a show on the TV or Netflix, a podcast, a book on paper, a
  video with no transcript. The first time she opens one of those, a small one-time note sits by
  the button: "Heard a word? Type it here and keep going: it waits in your Inbox, with this
  episode and the time, to sort later." Dismissed with "Got it" (remembered per device and synced
  as a setting), and reachable again from the ? tips. **Mock first** (phone and desktop, on a show
  item), then build. Pairs with the + menu rework's rename ("Save a word you heard").
- [x] **How the app talks about "cards" (Isabel, 2026-12-19; decided & built 2026-12-21, sw v79).**
  Her concerns, in her words: "I don't think it makes sense to treat those as different cards from
  a user perspective even if they are from an app perspective. And this info just feels
  unnecessary." Also: "keeps this sentence" makes it sound like the word itself isn't saved.
  - **Decided (2026-12-21):**
    - Keep **"cards"** strictly inside **Study → All cards** (the power-user list/editor).
      Everywhere else, use plain counts ("12 to review") and label the word page's section
      **Practice** (showing the modes she can tap to pause/edit).
    - Drop the "How to practise it" picker from the save sheet, Inbox, and Add a word: let
      Palabrista choose practice modes automatically from the word's stage and context (with
      optional quiet global toggles in Settings → Study, and Pause/Delete on the word page or All
      cards for any single annoying prompt).
  - **Built 2026-12-21 (sw v79; note for Claude):** added `defaultPracticeKinds` + `DEFAULT_PRACTICE`
    in `src/model/capture.js` (tested in `test/capture.test.mjs`), added the quiet "How new words
    are practised" checkboxes in `src/app/views/settings.js` (stored in synced `settings.practice`),
    removed the practice-mode picker from `captureSheet` + `inboxView` (`library.js`), `newWordView`
    (`words.js`), and `importView` (`extras.js`), and updated user-facing copy outside `cards.js`
    across `home.js`, `study.js`, `review.js`, `words.js`, `diario.js`, `common.js`, `settings.js`,
    `help.js`, and `library.js` to use plain counts ("12 to review") and "Practice". (`practiseRows`
    and `WAYS` stay exported from `library.js` since `capture.js` ASL sign view still imports them.)
- [x] **(Isabel, 2026-12-19, canvas comment) The + / Add menu feels scattered and confusing.**
  - **Built 2026-12-19, as board 4:** three groups in `add.js` (popMenu takes `{ heading }` rows);
    Library's + opens Add to library. Quick capture left the menu (it's on a show's page).
    **Still to do:** board 4's merged "A word or phrase" form (`newWordView`, words.js): the word,
    its meaning if she knows it, where she met it (filled from what she's watching); with a meaning
    it starts practice, without one it waits in the Inbox.
  - **Before building: mock it fully and accurately** (phone sheet and desktop dropdown) on the main
    canvas, and wait for her OK.
  - Why (`src/app/views/add.js` `addOptions`): eight lines in one flat list that mix three kinds
    of thing: something to learn from (watch/read/listen, now also a story), a word (quick capture,
    a word or phrase, import a list), and her own record (diario, a mistake, time away). The order
    doesn't follow how often each is used, and the second lines switch between examples
    ("YouTube, podcast, book…") and instructions ("Type it in with its meaning").
  - Idea: three small groups with headings: To learn from (a link, text, a file) · Words (quick
    capture, a word or phrase, import) · Your practice (diario, a mistake, time away). Most-used
    first in each, one consistent kind of second line, and Library's own + skips straight to
    "To learn from".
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
- [x] (Done: the "YouTube Transcript" tip is on the Library.) (Isabel) Recommend a YouTube transcript browser extension (Chrome/Brave) for getting
  transcripts, since copying YouTube's own "Show transcript" panel is fiddly. Point to it where
  she adds a transcript (the paste box on a video's page), in the ? tips, and in Settings →
  Save words from anywhere. Pick one that is free, copies plain text or .srt with timestamps,
  and asks for no more permissions than YouTube; Palabrista's paste box already reads .srt/.vtt
  and the YouTube panel's text.
  Why: a video without a transcript can't be read along or tapped, and getting one is the
  hardest step today.

### Picking a podcast episode, and fewer types (Isabel, 2026-12-30)
- [x] **Podcast on the Add screen picks an episode from Spotify** (shipped 2026-12-30, sw v100).
  She tapped Podcast and couldn't tell what link it wanted or how to get one. Mocked on Stitch (row "Add a podcast", desktop + phone); she OK'd it.
  - One search, for episodes only, and before typing the episodes she saved on Spotify, each with + Add; or paste an episode link, with how to copy it. Code: `src/app/views/podcastPicker.js`.
  - Gemini's review (2026-12-30) fixed: podcast names are looked up two at a time and stop if Spotify asks for a break (`src/app/episodeLookup.js`); a short link to a whole podcast can't be saved; a lost Spotify connection says so; the iPhone jump to Settings only while connecting is unfinished. Her picks: "Add it" waits for a link, and the podcast name gets its own line.
  - Still to try: a real Spotify account, and connecting from the iPhone Home Screen app.
  - The first version also listed the podcasts she follows, with a page and a search for each. She found it unclear whether it saved a podcast or an episode ("why cant it just be search for an episode"), so those are gone. Don't add them back unasked.
  - "What is it" now comes first under Add a link, for every type.
- [x] **Pare down "What is it"** (sw v101; she skipped the mock). Add a link offers Video, Show / TV, Podcast / audio, Song, Book, Article / web. Paste text and Add a file offer Article, Story, Book.
  - No longer offered: Class / tutor, Other, Instagram / social; Story only where there's text. Show / TV stays: it has the timer and saved lines.
  - Items she already has keep their type, and it still shows when she edits them. A pasted Instagram link still becomes Instagram / social.
- [x] **Library filter pills on a phone were unreadable** (sw v101): seven squeezed onto one line, every label cut off. Now two rows at full width: Now / Want / Finished / Everything, then Watch / Read / Listen.

### Left over from the Library build (2026-12-19)
Boards 1–4 are live (sw v66–v71). What's still open from them, smallest first:
- [x] **Inbox and Quick capture still use the old "Make:" toggles.** (Done, sw v74: Inbox and Save a sign use the save sheet's rows (`practiseRows` in library.js), "Learn it" / "Learn all N", no card counts in the toasts. Quick capture itself has no row: it only fills the Inbox. Import still has its old row.) Give them the save sheet's
  "How to practise it" rows (grey ticks, one line each, Listening explains why it's off) and its
  Learn it wording. No card counts in the wording until the cards poll is answered.
- [x] **Empty Library: the second way in.** (Done, sw v72: "Add a story · find something new".) Board 1 draws "Add a story · find something new" under
  "+ Add your first one". Link it to `#/l/<lang>/library/new?mode=text` (the Add screen already
  reads `?mode=`).
- [x] **Phone Add screen: the sticky "Add it" covers the last field** (Done, sw v72: the bottom padding adds the iPhone's home-bar inset, and leaves room for a two-line foot button.) (What is it / More details)
  until she scrolls. Check that the page has enough bottom padding, as on other screens with a
  foot button.
- [x] **Merged "A word or phrase" form (board 4's note).** (Dropped 2026-12-22, sw v87: superseded by Stitch's `Add Word or Pattern` in sw v78; Quick capture retired.) Quick capture and Add a word
  become one short form: the word, its meaning if she knows it, and where she met it (filled in
  from what she's watching). With a meaning it starts practice; without one it waits in the Inbox.
- [x] **Where Quick capture lives now.** (Dropped 2026-12-22, sw v87: Quick capture retired from the UI; `/quick` redirects to Inbox.)
- [ ] **The word-colour key on video pages.** Mock it (it's at the top of the reading view
  already), then build. See the item above.
- [x] **Books, follow-ups** (built 2026-12-21, sw v78; note for Claude: touched `src/model/pdftext.js`, `src/app/books.js`, `src/model/transcript.js`, `src/app/views/library.js`, `src/app/views/reader.js`, `src/app/views/words.js`, `test/books.test.mjs`):
  - PDF outline (bookmarks): `books.js` resolves `doc.getOutline()` (unwrapping a single root wrapper bookmark when present) and `pdftext.js` `pdfChapters`/`normalizeOutline` uses those chapter starts when usable (2+ bookmarks, or short PDF), falling back to 10-page chunks otherwise.
  - PDF page numbers: `pdftext.js` keeps a parallel `pages` array per chapter, `fromChapters` stamps `page` on each segment, `library.js` preserves `seg.page` in `capture.page` (no longer overwritten by `src.progress`) and saves `source.pages`, `words.js` formats numeric pages as `p. 112`, and `reader.js` updates `source.progress` (`p. N of M`) on scroll unless she wrote a custom note.
  - 300k+ word novel benchmark (synthetic 312k words, 40 chapters, 19,200 sentences): `fromChapters` 275 ms, raw `transcript:` JSON 2.35 MB (~800 KB gzipped for realistic prose, well under Supabase limits and write-once), `nameFinder` full book 228 ms once (WeakMap-cached), single chapter tokenize 5 ms. One `transcript:` record is fine for now—no chapter-splitting needed unless real phone testing shows lag (if it does, memoize `totalWordsIn` in `reader.js` first).
  - EPUB images, footnotes and tables are dropped or flattened. Fine for now; note it if a book reads oddly.
  - Scanned PDFs already throw a clear "no text / scanned pages, needs a photo-to-text step" error in `books.js`.
- [x] **"Your AI assistant" wording in copy-and-paste flows (decided & built 2026-12-21, sw v79).**
  - **Decided (2026-12-21):** When the connector is active (`connectorUsed`), collapse
    copy-and-paste flows behind an "Or copy and paste instead ▾" toggle (and align Inbox meanings
    with the same pattern). Drop passive "by/from your AI assistant" source labels (e.g. review
    examples, Goals placement summary) to match Connector round 2's rule.
  - **Built 2026-12-21 (sw v79; note for Claude):** when `q.connectorUsed(store)` is true,
    copy-and-paste fallbacks now collapse inside `<details class="pl-prompt">` in `diario.js`
    (`correctSheet`), `extras.js` (`placementView`), and `library.js` (`claudeMeanings`, which now
    also shows the connector prompt up top). Dropped passive source labels in `review.js`
    (`example` instead of `example by your AI assistant`) and `goals.js` (`Checked …` instead of
    `From your AI assistant, …`).

## Diario
- [x] (Isabel) There isn't a new prompt for the diario each day. Fixed with the Diario redesign.
  Why (suspected, to check): the prompt is picked by days since 1970 in UTC, so it changes at
  6 pm her time, not at midnight; a language whose code isn't exactly "es" (e.g. "es-MX" or
  blank) falls back to 5 English prompts; and there are only 28 Spanish ones, none tied to her
  words, her Library or what she did that day. Fix: change at local midnight, match any "es-…"
  code, write many more prompts, and mix in ones built from her week ("Escribe sobre el
  episodio de Valeria que viste ayer", a word she's learning, a tense she drills).

## Words
- [x] The "Known, by thousand" bars look clickable but aren't.
- [x] The white floating UI (glass nav, tags, sheets) blends into the light background.
- [x] Hard to actually get to words and cards. (Done in step 6 / Words and All cards redesign, sw v28–v29.)
  Why (Claude): the list shows only the newest 300, sorted by date added; no sort by frequency,
  due date or stage age; no card browser.
- [x] Spanish frequency list feels wrong. (Replaced by our own blended list, step 3.)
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
- [x] No real integration: the pieces (Library, words, mistakes, diario, goals, time) don't feed
  each other much, so things feel arbitrary. (Mostly done: Library → Words/Review/Diario/Time, Mistakes & Patterns folded into Words/Review/Diario, auto Time feeding Goals, and Today tying them together; remaining Goals → Diario/Library practice links are tracked under Goals below.)
- [ ] (Claude) Recordings (capsule, signs) stay on one device and don't sync.

## Found by Claude

- [x] Settings screen redesign (mocked up on the canvas): section list on the left (You, Languages,
  Study, Save words from anywhere, AI assistant connector, Account & sync, Backup, Help), the
  open section on the right; on a phone the list is its own screen. Study holds new cards/day,
  ignore accents, bare word first. Reached from the header everywhere (step 2).
- [x] Settings → "Save words from anywhere": one section explaining the browser extension (install
  steps, Alt+Shift+P) and the iPhone Share Shortcut, with its capture token. The ? tips page links
  both rows there.
- [x] Library → "Find something new" (her idea), built with the Library redesign: a curated starter list of shows, YouTube
  channels, podcasts and books per language, tagged by level and topic, filtered by her goals
  and level; one tap adds it to the Library. Optionally the AI assistant connector suggests more.
  Linked from the ? tips page. Fits step 6 (Library).
- [x] Connector naming: call it an "AI assistant connector" (any MCP client), not "Claude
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
- [x] The diario counts any form written anywhere as Use, even a word copied from the prompt.
  Fixed 2026-12-18: an entry's words count less those in its prompt (`usedInEntry` in stages.js).
- [x] The capsule always asks the same question (on purpose, for comparison), but never plays
  last month's next to this month's. (Done, sw v78: Time Capsule studio lists & plays all past months right beside this month's recorder, and Goals' capsule card has an inline `▶ Hear <month>` button.)
- [x] Time logging is manual only; review time isn't counted, and the Library to-do doesn't
  log time when she watches inside the app.
- [x] "More" mixes daily tools (mistakes, notebook) with one-offs (import, placement). (Done: More retired in Today redesign, sw v27.)

## Audit 3: every screen, phone and desktop (2026-12-17)
Claude read every view and app.css, then took screenshots with throwaway data (scratch Chrome
profile, 390 px phone, 1000 px small laptop, 1440 px desktop). Isabel's own reports are marked
(Isabel). **[poll: answered]** marked the items that needed her opinion; she answered them all on
2026-12-17 (see "Her answers" and "The build plan" at the end of this section).

### Broken (confirmed in screenshots or code)
- [x] **Phone: a video's page is wider than the screen.** The player, "Saved from this" and the
  transcript run ~390 px off the right edge, so the page scrolls sideways and lines are cut off.
  Why: `.reader-grid` is a one-column grid with an `auto` column, which grows to fit the
  no-wrap sentence rows in "Saved from this". Fix: `grid-template-columns: minmax(0, 1fr)`.
- [x] **(Isabel) Long words overflow.** "desafortunadamente" runs off the card on a phone's word
  page (38 px title), out of the answer box in review ("extraordinariamente" at 38 px), and would on
  the big review prompt (48 px phone, 88 px desktop), the Common words card (48 px) and the
  capture sheet's "Filed as". Why: big type has no wrapping or shrinking. Fix: shrink the font
  for long words and allow a break as a last resort. **[poll: answered]**
- [x] **The word list cuts words short.** The word column is a fixed 96 px (phone) / 130 px
  (desktop) with "…": "desafortun…", "extraordin…", "ponerse de…", and the meaning is cut too.
  Phrases are unreadable in the list. **[poll: answered]** for the phone layout.
- [x] **(Isabel) Swipe in Common words doesn't work.** (Built in G/G2; done 2026-12-22.) The phone buttons say "swipe →" (New)
  and "← swipe" (Know it), but swiping does nothing reliably, and the card never moves with the
  finger, so nothing shows that a swipe registered. Why: it listens for pointerdown/pointerup on
  the card. iPhone Safari cancels those (pointercancel) once it decides the drag is a page
  gesture, and `touch-action: pan-y` doesn't stop that there. **[poll: answered]**
- [x] **(Isabel) "Start it at" in Common words feels tied to the next word.** (Built 2026-12-23, sw v92; mock
  approved: "Common Words (Choose where to start)" on Stitch, desktop and mobile.) After Practice, the card
  underneath is about the same word: its meaning, "Where should it start?", Seen / Recognize / Recall (1 / 2 / 3).
  The next word comes up only after she picks. Swiping right again (or L / →) picks Seen. Undo is on the card.
- [x] **(Isabel) Audio on cards doesn't play on her phone.** (Plan M built 2026-12-21, sw v78; done 2026-12-22.) Needs a test on her iPhone to
  confirm which of these it is (possibly several):
  - **Speaker button (the device's voice, `speech.js`).**
    - iPhone mutes the Web Speech voice when the ring/silent switch is on silent, even though
      videos still play.
    - `speak()` calls `speechSynthesis.cancel()` right before `speak()`, which some iPhone
      Safari versions answer by dropping the new utterance.
    - The voice list is often empty on the first tap on iPhone (voices load later), so no
      Spanish voice gets picked.
  - **Listening and sign cards (video clips).** The clip starts on its own when the card appears,
    and phones block sound that doesn't start from a tap. "▶ Play again" starts the clip only
    after the player is ready (`whenReady`), which can also fall outside the tap that phones
    require.

  Fix ideas:
  - don't cancel when nothing is speaking, and wait for `voiceschanged`;
  - start clips from the tap itself, with a big "▶ Play" on the card instead of autoplay;
  - when the voice fails, say so, and mention the silent switch.
- [x] **Sheets stay open after leaving the page.** An open sheet (Add, a word's capture sheet,
  the editor) stays on top when the page changes by browser back or the phone's back swipe. The
  Add sheet stayed over a Review session in testing. Fix: close sheets on every route change, and
  let the phone's back close a sheet first.
- [x] **Sheets show a grip handle on phones but can't be dragged down.** Only ✕ or a tap above
  the sheet closes it.
- [x] **iPhone zooms in on every text box and dropdown.** Inputs are 15 px and dropdowns 13 px,
  and iPhone Safari zooms on focus below 16 px. The page jumps sideways and she has to pinch back.
  Fix: 16 px on phones (search, meaning, the Sort/From/Kind dropdowns, settings).
- [x] **"Low priority" never shows on a review card.** `review.js` checks the language
  (`cl.fsrs`, `cl.wordKey`) instead of the card, so the tag the Later feature promises is never
  drawn.
- [x] **The Tips page promises a ⚑ on cards that keep slipping; there is no ⚑ anywhere.** All
  cards says "n · keeps slipping" instead.
- [x] **Small laptop / tablet (about 900–1050 px): the header collides.** The Goals tab runs under
  "+ Add". On Today at that width, the "Due this week" bars spill out of their card ("Wed" is cut
  off).
- [x] **Phone: × to remove your own goals (Goals) and words in "To learn" (Common words) is
  invisible.** They only appear on mouse hover.
- [x] **No undo or confirm on things that destroy work:** "Replace transcript" deletes the
  transcript at once; "Start over" (cards, several at a time) and "Reset" wipe progress; deleting
  an inbox capture, a time log (×) or a goal (×). "Mark the 17 new as known" marks every small
  word in the transcript in one tap, with no undo. **[poll: answered]** for undo or confirm.
- [x] **"Save a sign" shows on every YouTube source in Spanish** (`library.js`, the button row
  under the player). It's for ASL.
- [x] **"Keep useing →"** on the Library's Continue card for an item of type Other ("Use" + "ing").
- [x] **"Sort:most common first" with no space** (Words, Library); likewise "From:any source".
  Why: the trailing space is dropped inside the inline-flex label.
- [x] **"1 diario entries"** (Study → This week) and similar plurals that skip `plural()`.
- [x] **The ASL word page's Use tile says "Write it in your diario"**: ASL has no diario.
- [x] **Common words buttons say "Spanish → English" / "English → Spanish"** for any spoken
  language, not just Spanish.
- [x] **Two `.field` rules in app.css.** The old canvas-map rule (block, pointer cursor, pixelated
  images) also hits every form field's label, so the label-to-box gap from the first rule is lost.
- [x] **Phone: the mistake sheet and the "tick a goal" note force the keyboard up** the moment
  they open (forced focus), covering half the sheet. Other sheets only focus with a mouse.
- [x] **The time capsule's prompt is Spanish for every spoken language** and asks about "your
  week" though it is monthly.
- [x] **Two different "this week" numbers.** Time page "This week" = the last 7 days; Goals → Time
  "this week" = since Monday.
- [x] **Back links go to Today from pages that belong to Goals** (Time, Time capsule, Import).
- [x] **The review's end screen** always says "Back to Study →", even when the review started on
  Today, while its back link says "Today". A mixed review (all languages) ends on "Back to your
  languages", a page the app otherwise hides.

### Layout and phone polish
- [x] **Phone, All cards: only the Front column fits.** Kind, Due and Lapses are scrolled off to
  the right inside the card, with nothing showing that they're there. The search box is squeezed
  to "Search c" by "Study these 23 →". The filter pills are uneven widths, one per row.
  **[poll: answered]** (rows like the word list, with kind and due under the front?)
- [x] **Phone, Study: the "All cards" tab is cut off at the edge ("All ca")**, with no hint that
  the row scrolls. Practice tiles with a long title grow very tall (no line limit).
- [x] **Phone, Library: the status and type chips run off the edge ("Rea…")**, and there's no
  "All" status, so she can't see everything at once. The Continue card is mostly an empty rose
  box with just "18:40" (the "of 42:00" is dropped).
- [x] **Long Library titles** wrap to three lines in Today's plan and in Quick study chips.
- [x] **Desktop word pane: an empty left column.** (Done, sw v72: with no verb table, examples or mistakes, the rest takes the full width.) When a word has no verb table and no examples,
  the left half is blank and "Where you met it" and Cards sit squeezed on the right.
- [x] **Desktop Common words: the "Show" checkboxes at the bottom of "Jump to" are cut off** (Gone since the redesign: checked 2026-12-19 at 1280×900, nothing cut off.) on a
  900 px-tall window.
- [x] **Diario's desktop layout starts at 1100 px** (everything else at 900). At 900–1099 px she
  gets the phone list, without the phone's tab bar. **[poll: answered]**
- [x] **Phone dead ends: deep pages have no tab bar.** Settings, a word, a video, Inbox, Common
  words, Find my level, Import and Time only have a small "← back" link. From Settings the only
  way out is the language menu. **[poll: answered]**
- [x] **Phone, Goals: "What A1–C2 mean" is desktop-only.** The button is hidden on phones, and
  nothing else opens it there.
- [x] **Small tap targets on phones:** ✕ on saved mixes (22 px), month arrows and ↻ (32 px), the
  speaker (32 px), tick boxes (18 px).
- [x] **Icon-only buttons with no words:** ⌨ (type answers) and ↶ (undo) in review, ⋯ on a video
  (it opens Edit), ↻ in the diario. Their meaning is only in a hover title, which phones never
  show.
- [x] **Low contrast:** "Recognition holding" / "Recall holding" on the teal stage tiles, and the
  muted grey hints on sky.
- [x] **(Found after the restyle, 2026-12-18) The selected Study tab barely stands out on a
  phone.** Now that the tabs are glass, the white "on" tab and the glass tabs next to it look
  almost the same against the sky.
- [x] **(Found after the restyle) Phone, Build a session: the page shows through between the
  "20 of 20 cards · Start →" bar and the tab bar.** Half-hidden chips peek out in the gap.

### Doesn't do what you'd expect
- [x] **(Isabel, 2026-12-18) Time tracking doesn't really work.** What the code does
  (`src/app/timer.js`, `queries.js` `logAutoTime`):
  - Time is only saved when she leaves the screen inside the app (the screen's `destroy`). Closing
    the tab, swiping the app away or the phone killing it in the background loses everything
    counted since she opened the screen, so on a phone most sessions never land.
  - A visit under 30 seconds counts as nothing, and each visit is rounded to whole minutes.
  - "Active" means she touched, typed or scrolled in the last minute. Reading a long passage,
    listening, or watching a video that isn't on YouTube stops counting after a minute.
  - Only Review, the diario editor and a Library item's page count. Common words, Find my level
    and anything done outside the app (Netflix, a book, a class) only count if she logs it by hand
    on the Time page, which sits two taps deep under Goals.
  Plan: deploy N below.
- [x] **(Isabel) No obvious way to add something to the Library from the Library.** On a phone,
  the only way is the + in the tab bar, which opens a general menu. The Library's own empty state
  says "Add what you watch…" with no button. On desktop, "+ Add to library" is a white pill beside
  "Find something new" and doesn't read as the main action. **[poll: answered]**
- [x] **The same gap on Words** (no "Add a word" on the Words page; only the + menu) and in the
  Inbox (no quick capture from there).
- [x] **Search on Words and All cards only runs on Enter or when you leave the box**, not as you
  type. On a phone it looks broken.
- [x] **Study's "Review" tab when nothing is due** just reloads the Build page. It should say
  when the next cards come.
- [x] **Diario, desktop: "Done for today" leaves you on the same editor.** Only a toast says
  anything happened.
- [x] **The Priority row (First / Normal / Later) shows on every word**, even words at Use whose
  cards started long ago, where it does nothing. It sits above the stages, the more useful part.
  **[poll: answered]**
- [x] **The meaningful goals the ? guide promises aren't built.** (Dropped 2026-12-22, sw v87: personal goals stay a simple checklist without auto-suggested words, drills or diario prompts; `?` guide wording in `help.js` updated to match.) Page 2 says "Palabrista helps
  you get there", but her own goals get no suggested words, drills or diario prompts yet (decided
  2026-12-16, step 11).
- [x] **(Isabel, 2026-12-17) The Study page needs a rework.** (Done: Stitch Study redesign, sw v78.) The Conjugation and Build your
  own sections seem related, but the layout doesn't show how. Why: conjugation shows up in
  three places that don't point to each other. (1) A Conjugation tile under Practice starts a
  drill. (2) "Card type" in Build your own has a conjugation chip. (3) The Conjugation card on
  the right isn't a session at all: it's a setting (which tenses get cards), but it's styled like
  the sessions next to it. The page also stacks four kinds of thing as equals: the real review
  (moves the schedule), ready-made practice, a filter builder and a weekly recap. Rework: one
  clear path ("what do you want to do?"), with ready-made sessions as shortcuts into the builder
  (tapping one fills its chips), and the tense setting next to the conjugation choice (or on
  Settings) instead of its own card. Mock it on the canvas first, desktop and phone, before
  building.
- [x] **The quick capture episode timer resets** when the app reloads or the phone closes it. (Done, sw v73: saved on the device; one left over from more than 6 hours ago starts again from zero.)
- [x] (Done, sw v76, for YouTube videos: the place is saved as "18:40 of 42:00" every 30 s while playing, on pause and on leaving, and the video opens there; a "Where you are" note that isn't a time is left alone. Books and shows still use the note.) **"Continue" on Today and the Library** only knows "18:40 of 42:00" if she typed it in
  Edit. Watching inside the app never updates where she left off.

### Wording
- [x] **"Mistake bank" is still in four places**, though the bank was folded into words and Study:
  the Past mistakes tile ("From your mistake bank"), the Fix card's label, the diario's "Add to my
  mistake bank", and the diario hint ("goes into your mistake bank").
- [x] **Jargon:**
  - "Filed as" in the save sheet (the base word);
  - "Unpin the stage";
  - "Lapses" (All cards);
  - "capture(s)": "Sort 1 capture in your inbox";
  - "Going" as a status;
  - "Fix it" cards.

  **[poll: answered]** for the plain-words versions.
- [x] **One action with two names:** "Start over" (several cards) and "Reset" (one card).
- [x] **One language, three names:** "of everyday Español" (Today), "Everyday Spanish" (Goals),
  "0% of everyday speech · over the last month" (reads oddly when nothing changed).
- [x] **"Answer" heads the empty answer panel** in review before anything is shown.
- [x] **Claude vs "AI assistant":** Settings and Tips say "AI assistant connector", but the
  copy-and-paste flows say Claude: Meanings from Claude, Corrections from Claude, "Copy a prompt for
  Claude", Find my level with Claude. **[poll: answered]** (also whether corrections should go through the
  connector instead of copy-paste).
- [x] **The language "Goal" field's example is "B1 by August"**, which goes against "no target
  dates".
- [x] **The error screen says "Back to your languages".**

### Word list overhaul (Isabel, 2026-12-17; later, as its own project)
Follows step 3 (our own list from subtitles, news and Wikipedia, with a short meaning for each
of the top 3,000; review page "Spanish word list: top 3,000 to check",
https://claude.ai/artifact/SwdeFnhDkQcuAEjzzmxSFT).
- [x] **(Isabel, 2026-12-18) Words past #3,000 have no meaning.** (Done, sw v85: all 9,889 ranked words defined & POS-tagged against Wiktionary/Kaikki, with safe-auto backfill/upgrade and `Look it up ↗` when peeking.)
  - Why: the bundled list has short meanings only for the top 3,000, but the list goes to
    10,000, so Common words past #3,000 shows the word with nothing to peek at.
  - Plan: write meanings for #3,001–10,000 in the same checked pass as the fix below (common
    senses, against a dictionary), so the rebuilt list ships with a meaning for every word. Until
    then, Common words past #3,000 says "No meaning yet · look it up ↗" (a link to a dictionary)
    instead of an empty peek.
- [x] **Some meanings are wrong.** (Done, sw v85: dictionary-verified pass across all 9,889 words, 86 self-spoilers & vulgar secondary senses cleaned, plus quiet `Flag meaning` in Common Words and `"The list says … Use it"` in Edit.)
  - Why: the meanings were written in batches from the bare word, with no context, so a word with
    several senses got the wrong one or too narrow a one.
  - Plan:
    - a checking pass, word by word against a dictionary, giving the common senses
      ("llevar: to carry; to wear; to take (time)");
    - a "this meaning is wrong" tap on the word page and in Common words, which collects fixes for
      the next build.
- [x] **Some words are skewed or not helpful.** (Done, sw v85: re-weighted toward everyday speech, 164 junk/acronym/English/non-lemma entries scrubbed while preserving forms & retired meanings, plus undoable synced `Not useful` in Common Words.)
  - Why: TV-subtitle, news and Wikipedia words still rank high (episode, crime and politics
    words, names, interjections).
  - Plan:
    - re-weight toward everyday speech;
    - drop words that are only common in one corpus;
    - a "not useful" tap in Common words that drops a word from her list.
  - Decided (Claude, at her request): both. The rebuild drops the junk for everyone. A
    "not useful" tap hides a word just for her and feeds the next rebuild.
- [x] **Good everyday words are missing.** (Done, sw v85: lifted everyday vocabulary across all 9 daily-life domains and added 53 previously missing everyday words + 1,875 forms.)
  - Why: words for home, food, feelings, errands, the body and so on are rare in subtitles and the
    news, so they rank low or not at all.
  - Plan: check the list against a few everyday-vocabulary lists (core lists by topic, a CEFR A1–B1
    word list) and lift what's missing.
  - Decided (Claude): every everyday topic, weighted toward daily life:
    - home and chores;
    - food and cooking;
    - feelings and relationships;
    - the body and health;
    - errands, shopping and money;
    - work and study;
    - travel and getting around;
    - time and weather;
    - small talk, opinions and connectors (sin embargo, o sea, a lo mejor).

    At B2 the connectors and opinion words matter most.
- [x] **(Isabel) Add useful short phrases to the list.** (Done, sw v85: 143 curated phrases in a separate `phrases` array mixed into Common Words with a `phrase` pill and bundled placeholder meanings in the Save sheet.) Chunks a speaker uses as one piece:
  - por cierto, a lo mejor, o sea, de hecho, sin embargo, ya que, por lo menos;
  - no pasa nada, me da igual, ¿qué tal?, hace falta, tener ganas de, darse cuenta de, echar de
    menos, ponerse a, acabar de, valer la pena.

  Why: the list counts single words only, so "darse cuenta" just counts as "dar" and "cuenta",
  and many of the most useful things to know never show up.
  - Plan: count common 2–4 word sequences in the same corpora and keep the ones that mean more
    than their words (checked by eye), then rank them alongside the words.
  - A phrase has its own meaning and its cards, and shows in Common words with a small "phrase"
    tag. Saving a phrase from a transcript (add word before/after) files it under the phrase,
    not its first word.
- [x] **Words that are both a noun and a verb.** (Done, sw v85: 160 curated ambiguous forms in `forms.json.ambiguous`, strong-cue context disambiguation, per-capture scoping without global `lemmafix` pollution, and one-tap Save sheet switcher.)
  - Examples:
    - camino (path / I walk), paseo, baile, cuento, viaje, cambio, trabajo, regalo, beso,
      llamada;
    - a verb form that is also a noun: "la cena" vs "cena" (he has dinner).
  - Why: the lemmatizer files every form under one base word, so "el camino" lands on caminar (or
    the reverse). The frequency counts merge them, and the verb table can show up on a noun's page.
  - Plan:
    - keep both as separate words where the noun is common in its own right;
    - pick which one from the sentence ("el/un/mi camino" → noun; after a subject or "lo" → verb);
    - in the save sheet, a "noun or verb?" choice when the form is ambiguous;
    - count each sense separately in the list.
  - Decided (Claude): guess from the sentence and let her fix it with one tap ("noun ·
    switch to verb") in the save sheet and on the word page. Asking every time would slow
    down saving.

### Everyday words picture: replace the dot map (Isabel, 2026-12-17)
- [x] **Replace the dot map on Goals with a soft gradient heatmap of her whole list.** (Done: liquid take C shipped in Plan L, sw v55.) The bars
  below it stay as they are.
  - Why: the dots stop at the top 2,000 (1,000 on a phone), which is useless for a B2 learner
    who knows thousands of words: she has already filled the part it shows.
  - Her reference (screenshot, 2026-12-17): one wide rounded panel with labels #1, #2.5k, #5k,
    #7.5k, #10k under it. Rank runs left to right. What she knows is a solid deep green on the
    left. Its edge is soft and ragged, with pink blobs of words in progress bleeding past it into
    an off-white "not yet" area on the right. It's heavily blurred, so it reads like a
    watercolour, not a grid.
  - How it would work: each column is a slice of the list (say 100 words), its cells coloured by
    the stage of each word, then blurred together (canvas, a few px per word, a CSS/canvas blur).
    It covers the whole list (10k+), so her real edge shows wherever it is.
  - Mocked up in three rounds on the canvas: blurred takes A–D (row "Audit 3: your call"),
    then liquid takes (row "Audit 3, round 2"). Her calls: Palabrista colours; "a blurry mess" →
    make it read like liquid; no 3D or shine. **Decided: C, layered liquid, flat** (board
    "Everyday words as liquid (A–C)"). Build: plan L below.

### Her answers (2026-12-17)
Asked in three rounds, with mockups on the canvas "Palabrista desktop layouts", Layouts page:
row "Audit 3: your call" (round 1, phone only) and row "Audit 3, round 2: desktop and phone,
checked in a browser" (what she approved). Her rule from this: **mock up desktop and phone
whenever a choice applies to both**, and check a mock in a real browser before showing it.
1. **Swipe in Common words:** real swipe. Easy to undo, a satisfying animation, Later is a button
   only (no swipe), and Later sits **in the middle**: I know it | Later | Learn. Right = Learn,
   left = I know it. Board "1 and 6".
2. **Adding to the Library:** an Add button in the title row (desktop and phone) and an empty
   state with a real button. **No** "Add something" card. Board "2 · Adding to the Library".
3. **Long words:** shrink to fit. (Round 1's mock still overflowed; round 2 was checked in a
   browser.) Board "3 · Long words".
4. **Word list:** two lines (word, then meaning), each line ending in "…" if it still runs over.
   Phone and the desktop list pane. Board "4 and 7".
5. **Deep pages on a phone:** the tab bar everywhere.
6. **Destructive taps:** an Undo toast, not "are you sure?". Board "1 and 6".
7. **All cards on a phone:** rows. Not too much data per row; a mark on the card instead of the
   words "keeps slipping", with a legend. Board "4 and 7".
8. **Priority:** remove the First / Normal / Later row. In its place, a way to start a word's new
   cards today or this week, with its purpose plain. Board "8 · Start a word sooner".
9. **Diario at 900–1099 px:** the desktop layout from 900.
10. **Plain words:** Filed as → Saved under; Going → Watching now / Reading now / Listening now;
    Fix it → Mistake; Lapses → Forgot (Claude's call). "capture" keeps its name.
11. **AI flows:** the connector does diario corrections (and the other copy-and-paste jobs) when
    it is set up, copy and paste stays as the fallback, and everything says "your AI assistant".
12. **Everyday words picture:** C, layered liquid, flat (no shine, no 3D).

### The build plan (Audit 3)
One deploy per letter, in this order; tests for logic; `sw.js` VERSION bump each time; desktop
(1440 and 1000 px) and phone (390 px) screenshots with throwaway data before each push. Build in
the look that is live: the restyle went live 2026-12-18 (058c827, sw v44: Onest and Mulish, glass
buttons, rose #E37D72, --soft #F5F6F4; tokens in app.css :root, boards on the canvas's
"Restyle · Dec 2026" page). The round 2 boards use the older look, so take their layout and
behaviour, not their fonts or colours.

**A. Broken things, no decisions needed** (one deploy, maybe two). **Deployed 2026-12-18, sw v45.**
Also in it: Today's "Due this week" day names go to two letters in a narrow card ("Now Sa Su…"),
and at 900–1100 px the word pane stacks Forms over Cards so the verb table isn't cut off. Not
checked on a real video page (no YouTube in headless runs): the phone `.reader-grid` fix.
- `.reader-grid`: `grid-template-columns: minmax(0, 1fr)` on phones (the video page runs 390 px wide).
- Sheets (`ui.js` `sheet()`):
  - close every open sheet on route change (main.js router);
  - the phone's back swipe or the browser's Back closes the top sheet first (push a history entry
    when a sheet opens, pop it on close);
  - the grip handle drags the sheet down (pointer and touch, past 30% or a quick flick closes);
  - no forced focus on open for the mistake sheet and the "tick a goal" note on touch devices
    (focus only when `pointerType === 'mouse'`, like the other sheets).
- iPhone zoom: every input, textarea and select is 16 px under 700 px.
- Review "Low priority" tag: `review.js:215` reads `cl.fsrs` and `cl.wordKey` from the language;
  use the card. "Later" stays in Common words, so the tag still matters. Add a test that a
  card of a word with `priority: 'later'` gets the tag.
- Tips page ⚑: made real by plan C (the mark on cards that keep slipping).
- 900–1050 px header: tabs shrink their padding, the language name collapses to its flag/code and
  "+ Add" to "+"; Today's "Due this week" bars get `minmax(0,1fr)` columns.
- × on own goals (Goals) and on "To learn" words (Common words): always visible on touch
  (`@media (hover: none)`), 44 px target.
- "Save a sign" only for signed languages (`library.js:393` and `:398`; drop the
  `src.youtubeId` / `social` conditions for spoken ones).
- "Keep useing": the Continue verb by type (Watch / Read / Listen; Other → "Keep going").
- "Sort:" / "From:" spacing: a gap on the inline-flex label instead of a trailing space.
- Plurals: run Study's This week and any count through `plural()`; grep for "${n} " patterns.
- ASL Use tile: "Sign it to someone, then tap I've used it" (no diario for ASL).
- Common words buttons: "<language> → English" from the language's name (signs: sign → meaning).
- Delete the old `.field` canvas-map rule in app.css (the map is gone).
- Time capsule prompt: in the language being learned, else English; "this month", not "your week".
- "This week": one meaning everywhere, Monday to today (Time page and Goals).
- Back links: Time, Time capsule, Import and Find my level go back to Goals.
- Review end screen: "Back to Today" or "Back to Study" by where the session started (pass
  `from=` in the hash); a mixed-language review ends on Today, never `#/languages`.
- Error screen: "Back to Today".

**B. Long words: shrink to fit** (phone and desktop). **Deployed 2026-12-18, sw v46**; checked with desafortunadamente,
extraordinariamente, otorrinolaringólogo and a long phrase at 390, 1000 and 1440 px (word page and
review): nothing wider than its box.
- `fitText(el, { max, min = max * 0.5 })` in `ui.js`: render at `max`, measure
  `scrollWidth` against the box's `clientWidth`, set `font-size = max * box / natural`
  (floored at `min`). Below `min`, allow a break: `hyphens: auto` with `lang` set on the element,
  plus `overflow-wrap: anywhere` as the last resort. A `ResizeObserver` on the box redoes it on
  rotate or resize; fonts: rerun once `document.fonts.ready` resolves.
- Use it on: the word page title (phone) and word pane title (desktop), the review prompt (48
  phone / 88 desktop), the answer box, the Common words card (48), and the save sheet's "Saved
  under" field preview.
- Short words keep their size; only words that need it shrink.
- Check: headless Chrome with throwaway data, "desafortunadamente", "extraordinariamente" and a
  long phrase at 390, 1000 and 1440 px; no box may scroll sideways (`scrollWidth <= clientWidth`
  asserted in the check script).

**C. Lists: words on two lines, cards as rows** **Deployed 2026-12-18, sw v47.**
- Word list (`words.js`), phone and desktop pane: each row is a stage dot, then the word on line 1
  and its meaning on line 2, each `white-space: nowrap; overflow: hidden; text-overflow:
  ellipsis`, with the rank (or "phrase") on the right. The fixed 96 / 130 px word column goes.
- All cards on a phone (`cards.js`): rows, not a table.
  - Row: a 22 px tick box, line 1 the front (one line, "…"), line 2 "kind · due".
  - The forgot count leaves the phone row (it is in the editor and the desktop table).
  - Marks before the front: ⚑ (rose) for 4+ lapses, ⏸ for paused. A one-line legend sits above
    the list: "⚑ keeps slipping · ⏸ paused".
  - Search gets the full width. "Study these n →" becomes a bar pinned above the tab bar.
  - The filter pills scroll in one row.
- Desktop table: the same ⚑ / ⏸ marks before the front and the legend in the toolbar. The column
  "Lapses" becomes "Forgot", and the "n · keeps slipping" text goes (just the number).
- Search as you type on Words and All cards (150 ms debounce, keep the caret; Enter still works).
- Tips page: the ⚑ line now matches what's on screen.

**D. Adding from where you are** **Deployed 2026-12-18, sw v49.** The status chip that shows everything is
called "Everything" (desktop already has an "All" for types).
- Library title row:
  - desktop: "+ Add to library" becomes the main button (white, deeper shadow, first in weight);
    "Find something new" stays glass beside it;
  - phone: a white round + beside search in the title row (opens the same Add-to-library sheet
    as the nav +, preset to the Library).
- Empty Library: cloud, "Clear skies here", one line, "+ Add your first one", and "or find
  something new" (desktop centred card, phone stacked). No "Add something" card.
- The same pattern where she noticed the gap: Words gets "+ Add a word" in its title row (the
  word-by-hand sheet), and the Inbox gets "Quick capture" at the top.
- Phone fixes from the audit:
  - Library status chips get an "All", and the chips scroll in one row with a fade at the edge;
  - the Continue card shows "18:40 of 42:00";
  - long titles clamp to 2 lines in Today's plan and Quick study.

**E. Phone navigation and touch** **Deployed 2026-12-18, sw v48.** Review's ⌨ and ↶ became "⌨ Type" and "↶ Undo";
the diario's ↻ became "↻ Another"; a sky fade sits behind the tab bar on every phone page.
- The tab bar on every phone page (Settings, a word, a video, Inbox, Common words, Find my
  level, Import, Time, Goals, Review, Diario writing), with no tab lit when the page isn't one of
  the five. The small back link stays at the top. Pages get bottom padding for the bar.
  Review's sky answer panel and Diario's hint tray sit above it; on the on-screen keyboard
  (visualViewport smaller) the bar hides so the field and grades stay visible.
- Study's tabs: the row scrolls with a fade, so "All cards" never looks cut off; practice tile
  titles clamp to 2 lines. The "on" tab gets a clear mark that isn't a colour change on glass (an
  ink underline or ink text with a white fill and border).
- Build a session's Start bar sits flush on the tab bar, with a sky-coloured fade behind it, so
  nothing peeks through the gap.
- Goals on a phone: a "What A1–C2 mean" link under Your level.
- Tap targets 44 px: ✕ on saved mixes, month arrows and ↻, the speaker, tick boxes (22 px box in a
  44 px label).
- Icon-only buttons get a word: "⌨ Type", "↶ Undo" in review, "Edit" instead of ⋯ on a video,
  "↻ Another prompt" in the diario.
- Contrast: the "… holding" text on teal stage tiles goes white or ink by tile colour (4.5:1),
  muted hints on sky one step darker.

**F. Undo everywhere** (desktop and phone). **Deployed 2026-12-18, sw v50.** One `withUndo` in queries.js records every
record an action touches and puts them back. Kept one confirm: "Leave these words out" at sign-in
wipes this device's copy, which can't be undone.
- `undoToast(text, undo, { ms = 8000 })` in `ui.js`: a dark bar with a big rose-tint "Undo"
  (desktop: bottom left, "Undo · Z"; phone: above the tab bar), a thin bar counting down; one
  at a time (a new one ends the last); Z undoes the latest while it is up.
- Each destructive action keeps what it needs to put things back, then acts at once:
  - Replace transcript: keep the old transcript and its stars; restore both.
  - Start over (several cards) and Reset (one card): one name, "Start over"; keep each
    card's `fsrs` and restore it.
  - Delete an inbox capture, a time log, a goal: keep the record; restore it with the same key.
    Sync: the restore is a newer write, so it wins over the delete.
  - "Mark the n new as known": keep the list; clear `knownAt` on undo.
- Any remaining `confirm()` goes. Tests: each action plus its undo leaves the store as before
  (memory store).

**G. Common words: swipe that works and feels good** (phone; desktop keeps K / L / Space / Z)
**Deployed 2026-12-18, sw v51; checked with emulated touch in headless Chrome, still to check on
her iPhone.** Recognize / Recall stay, as "Already recognize" / "Already recall" under the swipe
row. Also fixed: the Make cards bar sat on the tab bar since deploy E.
- Buttons in this order: I know it (← swipe) | Later | Learn (swipe →). Later is a button only.
- Touch: listen to `touchstart` / `touchmove` / `touchend` (not just pointer events). Once the
  finger moves 10 px with |dx| > |dy|, call `preventDefault` (listener `passive: false`) so iPhone
  Safari doesn't take it as a scroll; vertical drags scroll the page as normal. Pointer events
  stay for mouse and pen.
- While dragging: the card follows the finger (`translateX(dx) rotate(dx / 20 deg)`, origin
  low), a stamp fades in with |dx| (LEARN in rose on the right, I KNOW IT in slate on the left),
  and the card behind scales up from 95%.
- Let go past a third of the card's width (or a fast flick): the card flies off the way it was
  thrown with a little spin (~250 ms), the next card rises, and the tally ticks up with a small
  bounce. Short of that: it springs back with a slight overshoot.
- Undo: after every sort, a dark bar "cumplir · I know it  [Undo]" stays until the next sort; Undo
  (or Z) flies the card back in and reverses the sort (the existing undo stack).
- Reduce Motion: slide out, no spin, no bounce.
- Check on her iPhone (Safari) before ticking it.

**G2. Common words swipe, redesign** (her round 3, 2026-12-18; boards "Common words swipe,
redesign" and "Common words on desktop: the whole flow" on the canvas)
- **Phone deployed 2026-12-18, sw v59.** Checked at 375×667, 390, 393 and 430 wide with emulated
  touch; on short screens the start-it-at bar scrolls into view and drops its small lines. Still
  to try on her iPhone.
- Phone (approved): the card on a small stack (two cards peeking behind); no speaker, no stamps.
  - Card foot: "Tap to see the meaning · swipe to sort". **Replaced 2026-12-30:** the whole card
    flips (tap, click or P, both ways) to a sky-tinted back with the meaning set big.
  - Under the card, close: two flat circles (no shadow) with arrows, ← I know it (grey) and
    → Practice (rose), Later as a small pill between them. Learn is renamed Practice.
  - Dragging moves only the card: it tilts and blushes rose toward Practice (grey toward I know
    it), and that circle deepens.
  - The first few visits, the card wiggles once instead of a hint tag.
  - After Practice, a slim "<word> · start it at Seen · Recognize · Recall" bar, Seen picked,
    with Undo; sorting the next word keeps Seen. After I know it / Later, one line with Undo.
    The dark undo bar, the tally's undo link and the Make cards bar go (Practice makes cards).
  - Check the spacing on an iPhone (375, 390, 393 and 430 px wide; Safari's bars).
- **Desktop deployed 2026-12-18, sw v60** (she said "build it all" on the flow board; card 440px wide).
  Checked at 1440×900: keys, mouse drag, 1/2/3, Z, P.
- Desktop: one card at a time instead of the row
  list; Jump to on the left; This session on the right (counts and the words sorted, newest first);
  K / Space / L, then 1 / 2 / 3, P to peek, Z to undo; an "All sorted" card at the end of a band.

- [ ] (low priority; Isabel, 2026-12-18) Make the Common words swipe animation more satisfying.
  It works and she's happy with it; this is polish (how the card follows the finger, flies off,
  and the next one settles in). Mock first if it changes how anything looks.

**H. Start a word sooner (replaces Priority)** **This week removed 2026-12-18 (v57):** it put the word first in line, which
meant today whenever today had room, so it looked the same as Start today (her note). **Deployed 2026-12-18, sw v52.** A word's sibling cards still wait a day
apart (one new card per word per day), so the text says the word is first, not both cards.
- Remove `priorityRow` from the word page and pane (`words.js:438`, `:471`). Common words keeps
  Later (low priority, two months) and its "Low priority" tag.
- New box under the stages, only while the word has new cards that haven't started:
  "2 new cards waiting · 18 are ahead of them, so they'd start Thursday. Want it sooner?"
  [Start today] [This week].
  After a tap: "✓ Starting today · Its 2 new cards are first in today's new cards · Undo"
  (or "✓ First in line · they start tomorrow").
- Model (`queries.js`):
  - word field `startOn` (a local day stamp) for Start today;
  - `priority: 'first'` for This week (it already jumps the line).
  - `dueQueue`: cards of words with `startOn <= today` come first and are allowed **past** the
    daily new limit, so "today" is a promise; `startOn` is cleared once a card starts.
  - `newCardsStart` gains a per-word form: how many queued words are ahead of this one, and the
    day it starts.
- Tests: Start today shows up today even when the limit is used; This week goes ahead of normal
  words; Undo clears both; a word whose cards started shows no box.

**I. Diario from 900 px** **Deployed 2026-12-18, sw v53.** "Done for today" already opened the entry; it
now also says "Saved · n palabras".
- `diario.js:114` `wideScreen` → 900 px. From 900 to 1099 it's two columns (calendar and past
  entries | the page), with the hints as a row of cards under the page; from 1100 the three
  columns as now.
- "Done for today" (desktop) moves to the entry view with a short "Saved · n palabras" line.

**J. Words on screen** **Deployed 2026-12-18, sw v54.** The Library count says "n in progress".
- Filed as → Saved under (`library.js:466`, `:533`).
- Lapses → Forgot (All cards, sort "Most forgotten" stays).
- Going → by type: Watching now / Reading now / Listening now; the filter chip says "Now".
- Fix it → Mistake (`review.js:30` card label, the editor, Study).
- "Mistake bank" goes everywhere: the Past mistakes tile "Mistakes you've noted", the diario's
  "Add to my mistakes", the diario hint "Each fix becomes a Mistake card".
- capture keeps its name.
- Claude's own calls (small, per her "decide small calls" rule):
  - "Unpin the stage" → "Let it move again";
  - one name for the language, "everyday Spanish" (the language's English name) on Today and
    Goals; "0% … over the last month" shows only when there is a change;
  - review's empty answer panel loses its "Answer" heading;
  - the language "Goal" field example becomes "Watch Valeria without subtitles".

**K. Your AI assistant does the copy-and-paste jobs** (needs a connector deploy: ask her first)
**Deployed 2026-12-18 (she said yes): connector live, app sw v58.** "Set up" means the connector has
been used (a filled word, or corrections or a level saved through it). Corrections saved for an
entry now show under it. "Open Claude ↗" on Find my level stays (it opens claude.ai).
- New connector tools in `src/connector/logic.js` (+ tests in `test/connector.test.mjs`):
  - `get_diario` (an entry by date, default today; text, prompt, words she's learning that it
    used);
  - `save_corrections` (entry date + a list of { wrong, right, note, word }; makes Mistake
    records linked to their words and their cards, the same as the paste flow does now);
  - `save_level` (a level per skill, from Find my level).
  Meanings already go through `fill_words`.
- The tool instructions say "your AI assistant" and say when to use each tool. The connector
  rename item above is finished in the same deploy.
- In the app: when the connector has been used (Settings knows it is set up), "Ask for
  corrections" says "Ask your AI assistant: 'correct today's diario'" with a Copy-that-phrase
  button. The diario entry shows the corrections when they arrive (next sync). Otherwise the
  current copy prompt / paste reply flow stays, retitled "your AI assistant". Same for Find my
  level and Meanings.
- Every "Claude" in app text becomes "your AI assistant" (grep the views).
- Deploy: `npm run build:mcp && npx supabase functions deploy palabrista-mcp …`, only after she
  says yes.

**L. Everyday words as liquid, take C** (Goals, replaces the circles; the bars stay)
**Deployed 2026-12-18, sw v55.** One drop per 4 words on a 10,000-word list (2,500 drops); drop
size goes by the panel's width. Checked with 4,000 throwaway words; speed on her phone still to see.
- An SVG built in `goals.js`:
  - one drop per word of her whole list (or per 4–6 words when the list is over ~3,000, so a
    phone stays fast), x by rank, y from a hash of the lemma so it never jumps between visits;
  - drop radius ~8 px desktop / 3.6 px phone, varied ±25%;
  - layers, back to front:
    - yours, light teal (#7CC3D1): Recall, Use and known;
    - its core, dark teal (#2F6F7E): Use and known;
    - in progress, pale rose (#F8C9BC): Seen and Recognize;
    - rose (#E8806E): Recognize;
  - each layer has its own filter: `feGaussianBlur` 6 (phone 3) then `feColorMatrix` alpha
    `24 -11`. Flat, with no lighting or shine.
  - "Not yet" is the pale sky panel (#EAF5F8), with rounded corners clipping the layers.
- Labels: rank ticks under it (#1 to the end of her list); "Your edge · #n" with a dashed line
  where her share of yours in a 100-word window first drops below half; rough ▲ B1 / B2 / C1 ticks
  at about 2,500 / 4,000 / 8,000 words, called "rough" in a title on hover.
- A tap or click on a stretch opens Common words there (as the bars do). No motion.
- Phone: a 100 px tall panel with the same picture and fewer ticks (#1, middle, end).
- Built once per visit and cached (keyed by the stage counts); check speed on her phone.
- The palette and these numbers come from the board "Everyday words as liquid (A–C)".

**M. Audio on phones** (built 2026-12-21, sw v78; done & ticked above 2026-12-22. Note for Claude: added `src/model/speech.js` + `test/speech.test.mjs`, updated `src/app/speech.js`, `src/app/youtube.js`, `src/app/views/review.js`, and added `src/model/speech.js` to `sw.js`.)
- `src/model/speech.js` + `src/app/speech.js`: warms up `getVoices()` early; never calls `cancel()` when idle (`speaking || pending` only) and calls `resume()` if paused; waits up to 1 s for `voiceschanged` if `getVoices()` starts empty; matches voices by exact locale then language prefix (normalizing `_` → `-` for iOS); surfaces errors via `onError` (or `toast` fallback) with a message mentioning the iPhone silent switch.
- Listening and sign cards (`review.js` + `youtube.js`): removed autoplay with sound; pre-mounts quietly and shows a prominent "▶ Play" (`btn-soft strong`, switching to "▶ Play again") that starts playback inside the tap (creating the player on tap if not ready). Voice errors render as a quiet note right on the review card.
- She tests on her iPhone; tick only after that.

**N. Time that counts itself** (from her 2026-12-18 note)
**Deployed 2026-12-18, sw v56.** Leftover seconds wait in localStorage (per language, activity
and item), so they carry across visits and reloads. The Start timer caps at 6 hours in case it's
left running; starting one elsewhere logs and stops the first. Study joins Review in the Goals week
chart. "Log time" shows on Today's Continue line for items that aren't YouTube videos.
- Save as it goes: every minute, and on `visibilitychange` (hidden) and `pagehide`, add what's
  been counted (`timer.take()`) to today's auto log; `destroy` only adds the rest. Seconds carry
  over between saves, so short visits add up instead of vanishing under 30 s.
- Active for longer where she reads or listens: 5 minutes after the last touch on a Library
  item's page and in the diario; while a YouTube video plays it always counts.
- Common words and Find my level log as "Study".
- A Library item that isn't a YouTube video (a show, a book, a podcast): a "Start timer" on its
  page that counts while it runs, even with the phone locked (start time saved, so it survives a
  reload), and logs as Watching / Reading / Listening when she stops it.
- "Log time" on Today's plan line for a watched show, so hand-logging is one tap from Today.
- Tests: carry-over seconds, a save on hide adds once (no double count), the timer survives a reload.

Order: A → B → C → E → D → F → G → H → I → J → L → K (asks her first) → M (with her phone) → N.
(The word-list questions, 12 to 14 in the first draft, were left to Claude: decided above, in
"Word list overhaul".)

## Goals: a way to practise each can-do, and PDFs in Library (planned 2026-12-18, NOT built yet)
Isabel's idea: each CEFR can-do on Goals should lead somewhere: a list of things to read for a
reading goal, the diario for a writing one. Wait until the work in progress on the live app is
done. **Every UI part here (the row action and sheet, the reading list, the diario prompt link,
the PDF upload) gets mocked fully and accurately, phone and desktop, on the main canvas
"Palabrista desktop layouts" first; Isabel looks at the mocks and says go before any building.**
- [ ] **A "try it" action on each can-do row.** One small action next to the checkbox ("Find
  something", "Write one"), not a menu. It opens a sheet with 2–4 choices that fit that can-do
  and her level in that skill. Ticking works the same as now: the action is how she practises,
  the tick is her own call.
  - Note: "read long, complex texts" is a C1 can-do. The B2 reading ones are "articles about
    current events" and "a novel for pleasure".
- [ ] **Writing → the diario with a matching prompt.** E.g. B2 writing: "Write a formal
  complaint about…". Needs a way to pass a prompt in (`#/l/es/diario?prompt=…`) and a few prompts
  per writing can-do in `src/model/cefr.js`.
- [ ] **Reading → things to read, by level and can-do.** News (BBC Mundo, El País), and
  public-domain stories and novels (Wikisource, Project Gutenberg, Biblioteca Virtual Cervantes;
  many have PDF or EPUB downloads), each with "Add to Library" so the words she saves get filed
  under it. Links only: never put PDFs in the repo (it's public, and some texts are still under
  copyright).
- [ ] **Listening → the Library starter list** (`src/data/discover.js`), filtered by level, e.g.
  Radio Ambulante for B2–C2.
- [ ] **Speaking → a short voice practice** with a topic from the can-do ("argue for a view"),
  plus minutes spoken this week if that's tracked.
- [ ] **One list of outside links.** Tag the `discover.js` items with can-do keys
  (`B2.reading.1`), so Library's "Find something new" and Goals share them, instead of a
  separate `try` list in `CAN_DO`.
- [x] Maybe later: her own goals can carry a link too (a URL or a Library item). (Dropped 2026-12-22: personal goals stay a simple checklist.)
- [x] **Upload a PDF to a Library source and pull its text.** (Done: shipped with Library "Add a file" + EPUB in sw v69.)
  - Why: today the transcript/text card only takes pasted text or .txt/.srt/.vtt files
    (`addTranscriptCard` in `src/app/views/library.js`). A PDF has to be opened, selected and
    copied by hand.
  - How: bring in Mozilla's pdf.js as a file (no build step). Read the text page by page into the
    same card, so the lines are tappable as now. The page numbers can feed the book's page
    progress (`capture.page`).
  - Size: the text is saved as a record and synced. A whole novel is much bigger than a
    transcript, so load a chapter or a page range at a time.
  - Text-based PDFs only. Scanned PDFs need OCR, which is the separate "photo of a page → text"
    item in MEDIA-PLAN.md (step 8).
- **Decided with Isabel (2026-12-21):**
  - **Bundled reading examples:** She wants a few downloaded public-domain/CC-licensed Spanish
    examples bundled in the app to display and read directly. Store them as small extracted JSON
    files under `data/es/readings/<slug>.json` (`{ title, author, level, canDo, sourceUrl, license,
    chapters: [{ title, paragraphs }] }`, credited in `data/README.md`, NOT in `sw.js` precache),
    with a small `scripts/` helper to convert local `.epub`/`.pdf`/`.txt` files into that format.
    Reference them from `src/data/discover.js` (tagged by CEFR level + `canDo` key); tapping one
    lazy-loads the JSON, turns it into a normal `source:` + `transcript:` via `fromChapters()`, and
    opens it straight in `reader.js`. Copyrighted personal downloads stay out of the public repo
    (uploaded via Library → Add a file).
    - **Prep built (2026-12-21; note for Claude):** added `scripts/add-reading.mjs` +
      `test/reading-script.test.mjs` (converts `.epub`, `.pdf`, `.txt`, `.md` into
      `data/<lang>/readings/<slug>.json`, prints a ready-to-paste `discover.js` snippet; supports
      `--chapters` slicing, `--level`, `--to`, `--cando`, `--source`, `--license`). App-side
      `discover.js` lazy-fetch / UI wiring still waits for the Goals "try it" mocks and her OK.
  - **ASL deferred:** Ignore the ASL side for now—she'll come back to ASL once Spanish is polished. (Since sw v90 it's hidden: see "Spanish only for now" at the end.)
- Order: 1. diario prompt link + writing prompts; 2. tag discover items, add the reading list;
  3. the row action and sheet on Goals; 4. PDF upload. Mocks first; one deploy each, with tests
  for the logic and a sw.js VERSION bump.

## Connector, round 2 (from her practice chat's wish list, 2026-12-19)
Her Spanish-practice Claude listed what it couldn't do through the connector. Connector-only parts
were built, tested (`test/connector.test.mjs`), and deployed 2026-12-19:
- [x] `add_words`: new words with meaning, pos, examples, grammar, region, picture, and cards
  (recognize + produce by default, `cards: []` for none, `conj` with tenses). Existing words are
  skipped; a form she filed under another word goes there (lemmafix).
- [x] `add_cards`: recognize / produce / conj (per tense; default her drilled tenses) on existing
  words, never twice. conj needs pos "verb" so the app can draw the table.
- [x] `set_status`: known / learning / paused for up to 100 words. learning on a known word clears
  knownAt and makes recognize + produce if it has no cards (her "these 50 are the ones to learn").
- [x] `list_words`: `lemmas: [...]`, `exact: true`, `status` filter (known, learning, paused,
  no_cards); a search looks at every word and puts the exact match first. Each word shows its status.
- [x] `save_corrections` without a diario entry: `source: voice | chat | class | other` (the app shows
  "Voice chat" etc. as where). `category` from a fixed list (gender, agreement, article, ser-estar,
  por-para, preposition, verb-tense, subjunctive, conjugation, pronoun, word-choice, word-order,
  false-friend, other). The same wrong → right again is counted on the one she has (`seen`,
  `lastSeenAt`), no second card.
- [x] `get_mistakes`: by category, most frequent first: times, first/last seen, sources, her Mistake
  cards' reviews/lapses/holding, her status, the latest few (with ids).
- [x] `update_mistake_categories`: tag old mistakes; set a category's status struggling (Me cuesta) /
  improving (Mejorando) / mastered (Ya lo domino) + note, in a new `mistakecats:<lang>` record.
- [x] `get_weak_words`: words whose cards keep lapsing or were missed lately (review records), with
  lapses, misses, last reviewed, due, days each card holds.
- [x] `get_level`, and `save_level` keeps the levels it replaces in `levelHistory` (last 20).
- [x] `fill_words`: `clear: [examples, grammar, image, region]` (never her fields), `region`.
- [x] Every write returns before/after; `dry_run` on fill_words, add_words, add_cards, set_status,
  save_corrections, update_mistake_categories. Still nothing deleted (refile_word aside).
**Deployed 2026-12-19 (she said yes): connector live.**
- Needs app screens, so **mocked on the main canvas (desktop + phone) and OK'd before building**.
  Mocked 2026-12-19 in the row "Connector, round 2" (boards A ConnPatterns, B ConnMistakes,
  C ConnRegion). Her notes: UI copy never names the AI assistant or voice/chat as a source; mistakes
  get + Note a mistake with an example and a kind (incl. her own kind); region is optional, off by
  default. The Library session leaves comments on those three to this work.
  - [x] **Pattern cards** (built 2026-12-19, her OK on board A): `pattern:<lang>:<id>` records
    with two cards (pattern-recognize, pattern-produce) in normal review, one a day like a word's.
    Same ladder: Seen → Recognize → Recall → Use; Use when the app finds it in a diario entry
    (match steps in `model/patterns.js`; copied from the prompt doesn't count) or `usedAt`. 22
    common Spanish starters to add on Study (+ Add / Add all), a Patterns practice tile, and
    Kind: Pattern in All cards. Typed answers: both genders count (`alts`), and her own sentence
    counts if it uses the pattern. Hint hidden until asked. Connector: list_patterns,
    add_patterns, update_pattern (mark_used, pause), weak patterns in get_weak_words.
  - [x] **Add a pattern sheet** (board A2, her OK 2026-12-19): + Add your own on Study ›
    Patterns, + Add a pattern in All cards (Kind: Patterns), "practise as a pattern" on a word's
    saved sentence, "Practise the fix as a pattern" on a mistake. The pattern as written is the
    diario rule (`matchFromName`: … = gap, grammar words = slots, a verb = any of its forms); each
    sentence shows ✓ when the rule finds it; + another way to say it (alts). Edit the pattern from
    its card in All cards (a common one keeps its hand-made rule until renamed).
- [x] **Patterns in Words, with grammar notes** (Done: Patterns folded into Words, sw v78.) (her idea 2026-12-19, "maybe"): list patterns
  alongside words (a Patterns filter or section in Words), each with a page like a word's: its
  stage, sentences, a short grammar note (the connector could fill it, like a word's grammar).
  Mock first.
- [x] **Rework the Study page UI** (Done: Stitch Study redesign, sw v78.) (her note 2026-12-19: "a little all over the place"). **Mocked 2026-12-19, waiting for her OK:** board "Study, reworked" on the main canvas (review first; Practice more grouped by why; one session panel that Build your own, the tense setting and the tabs fold into). Review,
  Practice tiles, Build your own, This week, Conjugation and Patterns are stacked in two uneven
  columns with no clear order. Mock a calmer layout (desktop + phone) before building: what she
  does most first (Review, then Practice), the drills (Conjugation, Patterns) grouped, the
  builder tucked behind one button. Later, not now.
- [x] **Review/practice: a keyboard button that seems to do nothing** (Done, sw v73: typed answers are on by default, the ⌨ Type button and the Study builder's checkbox are gone, and Settings keeps the one off switch.) (her note 2026-12-19). The
  "⌨ Type" toggle at the top of review and practice. Her fix: **typed answers always on** (every
  card that can take one: Recall, Fill-in, Conjugation, Mistake, pattern-produce), the review
  button removed, and at most a Settings toggle to turn typing off.
- [x] **Pattern cards give the pattern away** (her note 2026-12-19; fixed: no name or highlight on
  the front, the pattern is in the hidden hint on pattern-produce). pattern-recognize shows the
  pattern's name as a tag and highlights it in the sentence before she answers; pattern-produce
  says "with lo + adjective + que" up front. Hide the name and the highlight until the answer
  (keep them on the back), and on pattern-produce move the pattern into the hidden hint.
  - [x] **Mistake kinds table** (closed 2026-12-22: the Mistakes page folded into Words, sw v79) on Mistakes: each category with its count, last seen and her
    Me cuesta / Mejorando / Ya lo domino (the data is there once the connector is deployed).
  - [ ] **Region tag** on the word page and examples (Spain / Latin America). Stored already.
  - [ ] **An assigned diario prompt** (`set_diario_prompt`): today's prompt comes from her AI
    assistant, aimed at her weak patterns, with a "from your AI assistant" line.

## Stitch canvas redesigns & audit (2026-12-21)
Main canvas: [Palabrista — Current App](https://stitch.google.com/projects/10353286467584063301) (project ID `10353286467584063301`) · [DESIGN.md](https://stitch.google.com/projects/10353286467584063301/nodes/node_10228695142173345271).
Audit of all new screens, in-place screen edits, canvas notes, and comment threads from Isabel's Stitch design session. Links open paired Desktop + Mobile boards side-by-side in Stitch Focus Mode.

### Design system & global navigation
- [x] **Updated color tokens (`DESIGN.md`)** (sw v78) — [DESIGN.md](https://stitch.google.com/projects/10353286467584063301/nodes/node_10228695142173345271):
  - **Note for Claude:** Update your design system (and `app.css` tokens) to match Stitch's `DESIGN.md`.
  - **Primary CTA = Coral (`#EE9786`, hover `#E88B79`, `#3D160E` `--rose-ink` text)** — flat (no glowy shadow), replacing harsh black buttons everywhere (including `Pick & Save Custom Cards`, `Add Word or Pattern`, Study, and Time Capsule).
  - **Active filter / toggle / secondary start fill = Sky (`#E4F3F7` `--sky3` with `1px solid #5FAFBF` `--sky1` border and `#182226` `--ink` text)** — replacing dark/black active chips and the `Word | Pattern` toggle fill.
  - **Provisional note on Sky:** Isabel isn't 100% sure about the Sky active fill and might change it later — centralized in `--active-bg` / `--active-bd` / `--active-ink` in `app.css` so it can be swapped in one place.
- [x] **Mobile top bar `Goals` quick button (all mobile screens)** (sw v78) — [Today (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_14996434778085103946,node_10966034159857665365):
  - Add a frosted-glass `Goals` pill (`.goals-quick`, target icon + "Goals") directly into the mobile `.apphead` beside `?` and Settings, keeping the 5-tab bottom bar untouched.
  - Removed the redundant `.goal-line` Goals banner on Mobile Today (v81), since the top-bar `Goals` pill is now always visible on mobile.

### Redesigned screens & new flows
- [x] **Study page redesign** (sw v78) — [Study Redesign (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_15633706005261818706,node_6130005233534597383) · [original comment](https://stitch.google.com/projects/10353286467584063301/nodes/node_11439019291407196316?threadId=0bab6d83-1869-4e22-b251-5ac2a17abcd1):
  - Full-width warm tinted Review hero (`17 cards due today`, subtitle with time / new / due / "moves your schedule", flat Coral `Start review` button).
  - Two-column desktop layout (stacked on mobile): **Extra practice** ("Leaves your schedule alone") on the left with pinned saved mixes (top 3 + `Show all N saved groups` toggle + edit/delete) + ready-made practice tiles, and **Build your own** card on the right (`From` with `+ N more…` expansion, `Stage`, `Card type`, `Conjugation tenses` with sky-active pills, `Test patterns too` switch, `How many`, `Or hand-pick specific cards →`, `★ Save mix`, sky-active `Start N cards →`).
  - Moved `All cards` out of Study and under **Words**; removed the buried weekly recap from Study.
- [x] **Pick & Save Custom Cards flow** (sw v78) — [Pick & Save Custom Cards (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_1718388515634517900,node_6971643141813361124):
  - New `#/l/:lang/study/pick` view (`src/app/views/pick.js`) supporting creating and editing card-ID custom groups (`mix:<id>` with `cardIds: [...]`), `#/review?practice=1&mix=<id>`, pagination, `+N more` selected chip collapse, flat Coral primary CTA and Sky active pills.
- [x] **Words: Patterns, Mistakes, Keep slipping, Paused & bulk Select (no subtabs)** (sw v78–v79) — [Words (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_7990974502050253152,node_2996670950626552517):
  - Removed subtabs from Words; goes straight into your bank with a `Sort common words →` button in the header (and from Goals › Everyday Spanish).
  - Integrated Patterns (`Patterns N` chip, `.pattern-pill` rows, detail pane/sheet, Common patterns starter browser), Mistakes (`Mistakes N` chip, detail pane/sheet, `+ Note a mistake`), `Keep slipping` (`⚑`), `Paused` (`⏸`), and a quiet `Select` button for bulk Pause / Reset / Delete / Save study group.
- [x] **Add Word or Pattern (unified screen + auto-create all 3 cards)** (sw v78) — [Add Word or Pattern (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_9038251317013188448,node_13546312104147324561):
  - Two-column desktop layout (stacked on mobile) with `Word | Pattern` switcher, Quick slot helpers, 1-sentence minimum (+ `+ Add another sentence`) for Patterns, inline Coral `Save` + `Save & add another`, and Live card preview.
  - Removed manual card-type checkboxes everywhere (Add Word, Reader/Transcript save sheet, Inbox, Import, and ASL Save Sign) so cards auto-create.
- [x] **Time Capsule studio redesign & upgraded Goals card** (sw v78) — [Time Capsule (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_14248902096036515111,node_8480123037111480362) · [Goals (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_11654225784109598940,node_13993050422102051011):
  - Upgraded `.g-capsule-v2` card on Goals with inline `▶ Hear <month>` playback + duration (`durationSec` saved on new recordings).
  - Replaced Time Capsule with the responsive 2-column studio layout (desktop + mobile) with live countdown, waveform, and inline playable list of all past recordings.
- [x] **Settings refresh** (sw v78) — [Settings (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_15813539072907537237,node_400353142968382051):
  - Filled out the `You` tab with working controls only (`Synced` status, `Learning defaults`: `Active language`, `Daily target`, and `Your languages & data` summary: `Manage languages`, `Export JSON`).
  - **Decided:** Left out `Daily study reminder` and `Show CEFR level hints` since there is no functionality for them yet.
- [x] **Small screen cleanups** (sw v78):
  - **Time Log** — [Time Log (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_15031245088856995981,node_8771569938834165625): removed the redundant `Goals →` link card.
  - **Mobile Find My Level** — [Find My Level (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_11028512588260520262,node_18408265433658981662): added breathing room between skill level rows.

### Open notes & product questions from Stitch comments
- [x] **Give Study/Review flashcards the same satisfying tactile weight as Common Words cards — plus app-wide tactile feel & motion** (sw v81) — [Common Words comment](https://stitch.google.com/projects/10353286467584063301/nodes/node_13836215673001028220?threadId=cdc66905-879d-42f3-a68f-d471773fd314) · [Review Prompt + Answer (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_7172891080872663326,node_4032332262354192774,node_9130017654531523112,node_9418838404182375491):
  - **Review card stack & momentum (`review.js`, `app.css`):** Added layered `.rcard-stack` + `.rcard-plate` deck cards behind the active flashcard (shrinking dynamically as the queue empties), directional card exit animations (`exit-good`, `exit-easy`, `exit-hard`, and a physical tuck-under `exit-again`), spring `enter-rise` for the next card and `enter-undo` fly-back on Undo, smooth `.rpanel.just-revealed` answer unfold, mechanical keycap-style `.grade` buttons with subtle semantic tints, a `.stage-up-toast` celebration pill when a review promotes a word/pattern, and an animated `.done-card` summary with count-up stats.
  - **Global tactile physics (`app.css`):** Added `--ease-spring` / `--ease-out` press compression (`:active`), button bottom-lip depth on Coral/Sky CTAs, hover lift on clickable cards, chip-pop animations, and smooth progress-bar glides, all honoring `prefers-reduced-motion`.
  - **Habit micro-moments:** Animated checkmark stroke + spring pop and `.today-all-done` state on Today (`home.js`); ink-bloom `.tok.just-saved` pulse when saving words in Library/Reader (`library.js`, `reader.js`); live `.dtry.just-hit` pop when typing tracked words in Diario (`diario.js`); breathing `.tc-studio.recording` halo and `.tc-past-item.just-sealed` settle on Time Capsule (`extras.js`).
  - **Synthesized tactile sounds & haptics (`src/app/feel.js`, `settings.js`, `test/feel.test.mjs`):** Whisper-quiet Web Audio acoustic sounds (paper flick, wood tap, pentatonic marimba climbing on Good/Easy streaks, soft low thud on Again, stage-up bloom, completion chord) + subtle mobile haptics. Zero audio files, skips over active TTS speech, and includes a synced `Tactile sounds & haptics` toggle in Settings → Study. Documented in `AGENTS.md`.
- [x] **Clarify or rethink `All Cards` vs. `Words`** (sw v79) — [All Cards comment](https://stitch.google.com/projects/10353286467584063301/nodes/node_1727683045936349083?threadId=96c6db2a-4420-40d5-b995-5e03cd2a9e67):
  - **Decided & shipped:** Retired `All cards` as a separate screen/tab (old `/cards` and `/mistakes` routes redirect cleanly into `Words`). Folded Mistakes, Keep slipping (`⚑`), Paused (`⏸`), and a quiet `Select` mode (bulk Pause/Resume, Start over, Delete, Save study group) directly into `Words`, with per-card editing inside each word's `Cards · N` section and individual card picking in Study › Pick cards. Removed the subtab bar on `Words` in favor of a single `Sort common words →` button.
- [x] **Handle words with the same or similar definitions during Review (e.g. `trozo` vs. `pedazo`)** (sw v82):
  - **Pure gloss-overlap & 3-state classification (`src/model/synonyms.js`, `test/synonyms.test.mjs`):** Splits meanings on `, ; /`, strips parentheticals & leading `to/a/the`, and compares whole normalized phrases (so `"to make"` never matches `"to make up"`). Overlap only *suggests* candidates — confirmed acceptance is card-scoped (`card.acceptAlso`) with persisted `"No"` dismissals (`card.dismissAlts`). Also catches bare-lemma answers in inflected Cloze blanks (`wrong-form` retry).
  - **Review retry, inline `Edit cue`, & spoken skip (`review.js`, `app.css`):** Typing a confirmed alternative triggers a gentle no-reveal retry (`"Yes, pedazo fits — try the other word"`) with a `First letter` hint + `Show answer`; getting the target on retry grades normally as **Right** (suggesting **Good**). First-time bank overlap offers a one-tap post-miss bar (`Yes, next time` / `Edit cue` / `No`). Both typed-alternative reveals and spoken reviews offer an ungraded skip (`Skip for now` / `I said another valid word`) plus inline **`Edit cue`** (with a one-tap `Use "starts with t"` helper). Answer faces naming a sibling push that sibling to the back of the current session without changing FSRS dates.
  - **Words, Card editor, & Claude MCP (`words.js`, `cards.js`, `connector/logic.js`):** Added optional `word.contrast` note + clickable `Similar in your bank:` pills on word pages, `Cue` and `Also accept` inputs in `cardEditor`, and optional `contrast` support in Claude MCP `fill_words`.
- [ ] **Decide Notebook's future** — [Notebook (Desktop + Mobile)](https://stitch.google.com/projects/10353286467584063301/nodes/node_7728056715232045729,node_1975555541372656041) · [canvas note](https://stitch.google.com/projects/10353286467584063301/nodes/node_15200181852527402625):
  - Feels like a forgotten feature — either remove Notebook or give it a clear role and entry point (e.g., a quick grammar & phrase scratchpad linked from Words/Diario).

## Mobile UI, Phrase Capture & Full App Audit (2026-12-22, sw v86 — COMPLETED)
Built on `fix_mobile_transcription_scroll` and merged onto `main` in `sw v86`.
- [x] **Mobile UI & phrase capture fixes** (sw v84–v86):
  - Sticky mobile video player with independent transcript scroll so follow-along never scrolls the video off-screen.
  - Inline phrase capture sheet (tap adjacent words to expand a phrase like `de repente` directly inside the capture sheet; hides `"I know it"` when already learning a word so it can't be bypassed).
  - Tappable suggested words in Diario (shows meaning/note), back-to-top button on long Words lists, Help sheet mobile footer polish, Study source-chip ellipsis without clipping, and sanitized Review `produce` prompts (strips leaked Spanish target).
- [x] **Full app audit (all High + Medium findings across Sections 1–7)** (sw v86):
  - **Data, sync & PWA:** precached missing boot modules in `sw.js` (`v86`) + guarded Google Fonts cache; sync-before-sign-out with unsynced-change guard + clear local records & IDB blobs + no pre-auth wipe on wrong password; fixed three-way `null`-clear merge, `store.flush()` failure rollback, `pagehide` timer/Diario flush, cold-start `fileArrivals()` waiting on wordlists, `quickCapture()` URL/span preservation, and background-sync form-wipe guards across all editor/filter/recording views.
  - **Mobile, iOS Safari & layout:** fixed `--kb` collapse & pinch-zoom guard, fine-pointer-only Review autofocus, upward-flipping `popMenu`, sheet history leak fix, mobile Goals `.lvl-row` / Time Capsule order / custom goal `<form>` + Add button, Desktop Sign-in overlap & Review top-clipping, Safari MP4 recording + blob/stream cleanup + `playsinline`, Pick Cards mobile sticky `.pick-bar` + save sheet, 44px non-overlapping touch targets on Study saved mixes, and monochrome SVGs replacing bare Unicode emojis (`↗`, `▶`, `⏸`, `☁`).
  - **Spanish engine:** `isVerb()` accepts `ser/ir/ver/dar/oír/reír/irse`; fixed `-estar/-andar`, `-guir/-quir`, `-uir`, `-cer`, `freír`, `prever`, `adquirir`, `satisfacer`, `bendecir`, `maldecir`; reflexive pronouns (`me/te/se/nos/se`) in verb tables & Conjugation cards + rotating Practice pronouns + exact verb-table highlighting; pattern `clearSubjCache()`, `PSUBJ`, `si`/`sí`, sentence-boundary guards, `irme` clitics, `des`/`dé` fallback, `[algo]` slots, and multi-match `usedIn`.
  - **Study, Review, Pick, Cards & FSRS:** Practice `come back` / `done` labels, exact `cloze` grading (no bare infinitive), Review shortcut modifier/sheet/interactive guards, Undo + live `fix`/`conj` updates, `"Test patterns too"` working alongside Card types (dimmed with note under Source filter), real match counts, source search + `+ N more…` in Pick Cards, safer `editCard`, and FSRS same-day lapse + relearning `Again`/`Hard` separation.
  - **Library, Reader, YouTube, Diario, Today, Words, Goals & Settings:** `story` in `"Read"`, audio/podcast logged as `'Listening'`, `"Continue"` hero only on default `"Now"`, no mid-scroll transcript/PDF DOM rebuilds, YouTube destroy & backward `playClip()` fixes, Inbox blank-lemma guard, Diario read-only `"Done"` view on desktop & mobile + desktop Writing timer + mobile `"Free"`/`"Calendar →"` + persisted pre-typing prompt choice, clickable Today `"Log time"`, `"20 of N"` Quick study chips, `Words › Patterns` dedupe, `Paused` & `Keep slipping` including partially-paused words & mistakes, reversible `"I've used it"`, `dailyMinutes` wired into Goals Time chart, and Settings language-removal redirect + removed `ISSUES.md` dev note.
  - **Extension & MCP connector:** fullscreen shadow-host re-parenting, `item.heard` toast fix, `all_frames: true`, SPA caption reset; MCP `isKnown()` distinguishes stage 4 (`Use`) vs stage 5 (`Known`), `set_status('paused')` clears known flags, and `refile_word` migrates `mistake:` + `lemmafix:` records and dedupes `conj` cards by tense.
- **Note for Claude:**
  - Keep original `#5FAFBF` and `#E37D72` contrast colors (Isabel's explicit preference).
  - `palabrista-mcp` Edge Function was rebuilt and **deployed to Supabase (`jeuxbniuedtwdazlhysw`) on 2026-12-22**.

## Daily Practice Queue & Conjugation Overhaul (2026-12-23, sw v89 — COMPLETED)
Diagnosed 4-day new-word drought and ~962-card backlog (324 unreviewed per-tense `conj` cards + multi-card `produce` follow-ups consuming `newPerDay` slots + FIFO hiding fresh captures behind 3 months of backlog).
- [x] **Word-based daily budget & `settled` follow-up gate** (`src/data/queries.js`, `home.js`, `study.js`, `settings.js`, `words.js`, `cards.js`, `common.js`):
  - `newPerDay` now counts brand-new **words** introduced (`slot: 'word'`), not follow-up cards (`slot: 'unlock'`), `Start today` promises (`slot: 'startNow'`), patterns (`slot: 'pattern'`, separate `newPatternsPerDay` defaulting to `1`), or diario mistakes (`slot: 'fix'`, max `1/day` outside word budget).
  - Follow-up cards (`listen`, `cloze`, `produce`, `pattern-produce`) unlock automatically once the previous card is `settled` (`state === 'review' && stability >= W[2] + 0.01`, or when all started cards are paused), capped at `newPerDay` as a burst guard. `conj` unlocks as soon as `recognize` is `settled`.
  - **Resting `recognize`:** automatically rests once `produce` is `settled` (computed, never mutated — wakes back up if `produce` lapses), cutting ~25% of redundant reviews.
  - **Fresh vs. backlog alternation (`newWordLine()`):** alternates newest captured words (by latest `capture:` `createdAt`, so re-tapping an old word in Library/Reader promotes it) with oldest backlog words using normal-tier intro parity; feeds `dueQueue`, `wordStart`, and `newCardsStart` from one source of truth (handling `newPerDay === 0`).
  - **Due-sibling holding & session interleaving:** holds lower-priority due siblings until tomorrow (reflected in `reviewStatus.next` and `dueByDay[1]`), puts returning learning steps first, and spreads fresh cards evenly through due reviews with grade/Undo invariance.
  - Accurate `Today` and `Study` new-word labels (never counting follow-ups as "new words").
- [x] **1 Conjugation card per verb with strict round-robin & per-tense miss tally** (`queries.js`, `conjugation.js`, `review.js`, `main.js`, `pick.js`, `connector/logic.js`):
  - Safe post-sync + post-wordlists migration collapses legacy per-tense `conj` cards into fixed-ID `card:conj-<lang>-<lemma>` cards (preserving strongest FSRS schedule, per-tense reps/misses, manual pauses, and `mix.cardIds`; never deleting reviewed history for known or unclassified verbs; never creating `conj` cards for untouched Common Words verbs). Legacy per-tense cards are permanently ignored in queues and Study.
  - Strict round-robin picks the verb's least-recently-practised active tense with global tie-breaking across all verbs, pins `activeTense` across `Again`/`Hard` learning steps (and on card entry/Undo so animations & background sync never flip tense), cycles person from per-tense `tenseReps` (fixing 5-tense lockstep), and uses `tenseMisses` to steer Study `Hardest 20` / `Conjugation` practice.
  - Updated and deployed `palabrista-mcp` (`src/connector/logic.js` + rebuilt `app/`) to Supabase (`jeuxbniuedtwdazlhysw`) on 2026-12-23.

## Meet a new word first, and a sentence per tense (2026-12-25, sw v96)

Isabel: daily practice "feels frusterating and not like im learning anything". New words were quizzed
before she had ever seen what they mean, and Conjugation cards asked tenses nobody had explained.
Mocked on Stitch (review row, desktop and phone); she OK'd both.

- [x] **A new word is shown first**: the word, her sentence (or an example) and the meaning. Learn it
  (first try about 4 cards later), Not now (very back of the new-word line, not again that day,
  another new word takes its place; saving it again brings it back), I know it. Undo works on all three.
- [x] **Conjugation answers** show a sentence in that tense (`word.conjExamples[tense]`, one per tense,
  so its person can differ from the one asked) and a short "How it works" (`tenseRule`).
- [x] **Connector**: `fill_words` takes `conj_examples`; `list_words` which: "needs_conj".
- [ ] Next: teach one tense at a time, the conditional first. Mock first.

## Mistakes out of daily review (2026-12-24, sw v95)
- [x] **Mistakes no longer come up in daily review.** Isabel approved the plan and skipped the Stitch mock for this one. Replaces the `slot: 'fix'` 1/day lane above; old cards and mistakes are kept, not migrated.
  - `isScheduled` (`queries.js`) keeps `fix` cards out of every queue, due count and "keeps slipping" flag.
  - Diario hint: one of the 5 most recent mistakes she hasn't retired, struggling ("Me cuesta") kinds first.
  - **"Got it"** (`mistake.resolvedAt`) retires a mistake from the diario hint, Words › Mistakes, its sheet, or Past mistakes practice (only on a clean first try). Undo or "Bring back" reverses it, and making the mistake again through the connector reopens it.
  - Connector: `get_mistakes` counts active / resolved; words ignore their mistake cards; Claude may offer a Pattern when mistakes share a structure.
- [x] **Review fixes (2026-12-24; Isabel skipped the mock for these too).**
  - Slashed fixes count each full answer: `un amigo/una amiga`, `es bueno/está bien`, `profesor/a`, `el/la chico/a` (`mistakeAnswers`).
  - Deleting a word (`q.deleteWord`) keeps its mistakes and their cards; a repeat through the connector restores a missing card.
  - Other right answers (`alts`) show as "Also right" in Review, Words › Mistakes and the word's page, and can be edited in the mistake's sheet.
  - The phone diario's "Fix:" hint has "Got it".
- [x] **Tidy old mistakes through the connector (she asked, 2026-12-24).** `get_mistakes` with `needs_cleanup` lists fixes with a slash and very short ones, with the diario sentence; `update_mistakes` rewords them in place after her OK (card, count, dates and "Got it" untouched).
- [ ] Deploy the connector (`palabrista-mcp`) with this change: ask Isabel first.

## Spanish only for now (2026-12-23, sw v90)
- [x] (Isabel) **Hide ASL and everything about choosing a language.** Her words: the ASL side is waiting on more Spanish polish "and it shows"; she wants "the app to be spanish only for now, hiding the language switcher entirely". Mocked on Stitch (bottom row, "Spanish only" boards, desktop + phone) and approved 2026-12-23.
  - Hidden, not deleted: `ONLY_LANG` in `src/model/features.js` (the reasons and rules for agents are there and in `AGENTS.md`). Hidden languages' records stay stored, synced and backed up.
  - Not changed: the Claude connector (`get_overview` can still list ASL); that needs its own deploy.
- [ ] **Bring languages back** (only when she asks):
  1. Set `ONLY_LANG` to `null` in `src/model/features.js`. The switcher, first run, Languages settings and sign screens return, and waiting captures get filed.
  2. Put `data/asl/frequency.json` back in `FILES` in `sw.js`, and bump `VERSION`.
  3. Restore the language picker in `extension/popup.html` / `popup.js`, and the saved `lang` in `background.js` (git history before sw v90).
  4. Update `docs/IOS-SHORTCUT.md`, `extension/README.md` and `AGENTS.md`.
  5. Mock first: the switcher and first run predate later redesigns.
