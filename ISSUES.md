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
- [ ] **Word list (step 3)**: built, waiting for her check. Our own list from three corpora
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

## Design pass 2: Today, More, spacing, Words (planned 2026-12-16, NOT built yet)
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
- [ ] Hard to actually get to words and cards.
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
- [x] Library → "Find something new" (her idea), built with the Library redesign: a curated starter list of shows, YouTube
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

## Audit 3: every screen, phone and desktop (2026-12-17)
Claude read every view and app.css, then took screenshots with throwaway data (scratch Chrome
profile, 390 px phone, 1000 px small laptop, 1440 px desktop). Isabel's own reports are marked
(Isabel). **[poll]** = Claude needs her opinion before building it; the questions are collected at
the end of this section.

### Broken (confirmed in screenshots or code)
- [ ] **Phone: a video's page is wider than the screen.** The player, "Saved from this" and the
  transcript run ~390 px off the right edge, so the page scrolls sideways and lines are cut off.
  Why: `.reader-grid` is a one-column grid with an `auto` column, which grows to fit the
  no-wrap sentence rows in "Saved from this". Fix: `grid-template-columns: minmax(0, 1fr)`.
- [ ] **(Isabel) Long words overflow.** "desafortunadamente" runs off the card on a phone's word
  page (38 px title), out of the answer box in review ("extraordinariamente" at 38 px), and would on
  the big review prompt (48 px phone, 88 px desktop), the Common words card (48 px) and the
  capture sheet's "Filed as". Why: big type has no wrapping or shrinking. Fix: shrink the font
  for long words and allow a break as a last resort. **[poll]**
- [ ] **The word list cuts words short.** The word column is a fixed 96 px (phone) / 130 px
  (desktop) with "…": "desafortun…", "extraordin…", "ponerse de…", and the meaning is cut too.
  Phrases are unreadable in the list. **[poll]** for the phone layout.
- [ ] **(Isabel) Swipe in Common words doesn't work.** The phone buttons say "swipe →" (New)
  and "← swipe" (Know it), but swiping does nothing reliably, and the card never moves with the
  finger, so nothing shows that a swipe registered. Why: it listens for pointerdown/pointerup on
  the card. iPhone Safari cancels those (pointercancel) once it decides the drag is a page
  gesture, and `touch-action: pan-y` doesn't stop that there. **[poll]**
- [ ] **(Isabel) Audio on cards doesn't play on her phone.** Needs a test on her iPhone to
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
- [ ] **Sheets stay open after leaving the page.** An open sheet (Add, a word's capture sheet,
  the editor) stays on top when the page changes by browser back or the phone's back swipe. The
  Add sheet stayed over a Review session in testing. Fix: close sheets on every route change, and
  let the phone's back close a sheet first.
- [ ] **Sheets show a grip handle on phones but can't be dragged down.** Only ✕ or a tap above
  the sheet closes it.
- [ ] **iPhone zooms in on every text box and dropdown.** Inputs are 15 px and dropdowns 13 px,
  and iPhone Safari zooms on focus below 16 px. The page jumps sideways and she has to pinch back.
  Fix: 16 px on phones (search, meaning, the Sort/From/Kind dropdowns, settings).
- [ ] **"Low priority" never shows on a review card.** `review.js` checks the language
  (`cl.fsrs`, `cl.wordKey`) instead of the card, so the tag the Later feature promises is never
  drawn.
- [ ] **The Tips page promises a ⚑ on cards that keep slipping; there is no ⚑ anywhere.** All
  cards says "n · keeps slipping" instead.
- [ ] **Small laptop / tablet (about 900–1050 px): the header collides.** The Goals tab runs under
  "+ Add". On Today at that width, the "Due this week" bars spill out of their card ("Wed" is cut
  off).
- [ ] **Phone: × to remove your own goals (Goals) and words in "To learn" (Common words) is
  invisible.** They only appear on mouse hover.
- [ ] **No undo or confirm on things that destroy work:** "Replace transcript" deletes the
  transcript at once; "Start over" (cards, several at a time) and "Reset" wipe progress; deleting
  an inbox capture, a time log (×) or a goal (×). "Mark the 17 new as known" marks every small
  word in the transcript in one tap, with no undo. **[poll]** for undo or confirm.
- [ ] **"Save a sign" shows on every YouTube source in Spanish** (`library.js`, the button row
  under the player). It's for ASL.
- [ ] **"Keep useing →"** on the Library's Continue card for an item of type Other ("Use" + "ing").
- [ ] **"Sort:most common first" with no space** (Words, Library); likewise "From:any source".
  Why: the trailing space is dropped inside the inline-flex label.
- [ ] **"1 diario entries"** (Study → This week) and similar plurals that skip `plural()`.
- [ ] **The ASL word page's Use tile says "Write it in your diario"**: ASL has no diario.
- [ ] **Common words buttons say "Spanish → English" / "English → Spanish"** for any spoken
  language, not just Spanish.
- [ ] **Two `.field` rules in app.css.** The old canvas-map rule (block, pointer cursor, pixelated
  images) also hits every form field's label, so the label-to-box gap from the first rule is lost.
- [ ] **Phone: the mistake sheet and the "tick a goal" note force the keyboard up** the moment
  they open (forced focus), covering half the sheet. Other sheets only focus with a mouse.
- [ ] **The time capsule's prompt is Spanish for every spoken language** and asks about "your
  week" though it is monthly.
- [ ] **Two different "this week" numbers.** Time page "This week" = the last 7 days; Goals → Time
  "this week" = since Monday.
- [ ] **Back links go to Today from pages that belong to Goals** (Time, Time capsule, Import).
- [ ] **The review's end screen** always says "Back to Study →", even when the review started on
  Today, while its back link says "Today". A mixed review (all languages) ends on "Back to your
  languages", a page the app otherwise hides.

### Layout and phone polish
- [ ] **Phone, All cards: only the Front column fits.** Kind, Due and Lapses are scrolled off to
  the right inside the card, with nothing showing that they're there. The search box is squeezed
  to "Search c" by "Study these 23 →". The filter pills are uneven widths, one per row.
  **[poll]** (rows like the word list, with kind and due under the front?)
- [ ] **Phone, Study: the "All cards" tab is cut off at the edge ("All ca")**, with no hint that
  the row scrolls. Practice tiles with a long title grow very tall (no line limit).
- [ ] **Phone, Library: the status and type chips run off the edge ("Rea…")**, and there's no
  "All" status, so she can't see everything at once. The Continue card is mostly an empty rose
  box with just "18:40" (the "of 42:00" is dropped).
- [ ] **Long Library titles** wrap to three lines in Today's plan and in Quick study chips.
- [ ] **Desktop word pane: an empty left column.** When a word has no verb table and no examples,
  the left half is blank and "Where you met it" and Cards sit squeezed on the right.
- [ ] **Desktop Common words: the "Show" checkboxes at the bottom of "Jump to" are cut off** on a
  900 px-tall window.
- [ ] **Diario's desktop layout starts at 1100 px** (everything else at 900). At 900–1099 px she
  gets the phone list, without the phone's tab bar. **[poll]**
- [ ] **Phone dead ends: deep pages have no tab bar.** Settings, a word, a video, Inbox, Common
  words, Find my level, Import and Time only have a small "← back" link. From Settings the only
  way out is the language menu. **[poll]**
- [ ] **Phone, Goals: "What A1–C2 mean" is desktop-only.** The button is hidden on phones, and
  nothing else opens it there.
- [ ] **Small tap targets on phones:** ✕ on saved mixes (22 px), month arrows and ↻ (32 px), the
  speaker (32 px), tick boxes (18 px).
- [ ] **Icon-only buttons with no words:** ⌨ (type answers) and ↶ (undo) in review, ⋯ on a video
  (it opens Edit), ↻ in the diario. Their meaning is only in a hover title, which phones never
  show.
- [ ] **Low contrast:** "Recognition holding" / "Recall holding" on the teal stage tiles, and the
  muted grey hints on sky.

### Doesn't do what you'd expect
- [ ] **(Isabel) No obvious way to add something to the Library from the Library.** On a phone,
  the only way is the + in the tab bar, which opens a general menu. The Library's own empty state
  says "Add what you watch…" with no button. On desktop, "+ Add to library" is a white pill beside
  "Find something new" and doesn't read as the main action. **[poll]**
- [ ] **The same gap on Words** (no "Add a word" on the Words page; only the + menu) and in the
  Inbox (no quick capture from there).
- [ ] **Search on Words and All cards only runs on Enter or when you leave the box**, not as you
  type. On a phone it looks broken.
- [ ] **Study's "Review" tab when nothing is due** just reloads the Build page. It should say
  when the next cards come.
- [ ] **Diario, desktop: "Done for today" leaves you on the same editor.** Only a toast says
  anything happened.
- [ ] **The Priority row (First / Normal / Later) shows on every word**, even words at Use whose
  cards started long ago, where it does nothing. It sits above the stages, the more useful part.
  **[poll]**
- [ ] **The meaningful goals the ? guide promises aren't built.** Page 2 says "Palabrista helps
  you get there", but her own goals get no suggested words, drills or diario prompts yet (decided
  2026-12-16, step 11).
- [ ] **The quick capture episode timer resets** when the app reloads or the phone closes it.
- [ ] **"Continue" on Today and the Library** only knows "18:40 of 42:00" if she typed it in
  Edit. Watching inside the app never updates where she left off.

### Wording
- [ ] **"Mistake bank" is still in four places**, though the bank was folded into words and Study:
  the Past mistakes tile ("From your mistake bank"), the Fix card's label, the diario's "Add to my
  mistake bank", and the diario hint ("goes into your mistake bank").
- [ ] **Jargon:**
  - "Filed as" in the save sheet (the base word);
  - "Unpin the stage";
  - "Lapses" (All cards);
  - "capture(s)": "Sort 1 capture in your inbox";
  - "Going" as a status;
  - "Fix it" cards.

  **[poll]** for the plain-words versions.
- [ ] **One action with two names:** "Start over" (several cards) and "Reset" (one card).
- [ ] **One language, three names:** "of everyday Español" (Today), "Everyday Spanish" (Goals),
  "0% of everyday speech · over the last month" (reads oddly when nothing changed).
- [ ] **"Answer" heads the empty answer panel** in review before anything is shown.
- [ ] **Claude vs "AI assistant":** Settings and Tips say "AI assistant connector", but the
  copy-and-paste flows say Claude: Meanings from Claude, Corrections from Claude, "Copy a prompt for
  Claude", Find my level with Claude. **[poll]** (also whether corrections should go through the
  connector instead of copy-paste).
- [ ] **The language "Goal" field's example is "B1 by August"**, which goes against "no target
  dates".
- [ ] **The error screen says "Back to your languages".**

### Word list overhaul (Isabel, 2026-12-17; later, as its own project)
Follows step 3 (our own list from subtitles, news and Wikipedia, with a short meaning for each
of the top 3,000; review page "Spanish word list: top 3,000 to check",
https://claude.ai/artifact/SwdeFnhDkQcuAEjzzmxSFT).
- [ ] **Some meanings are wrong.**
  - Why: the meanings were written in batches from the bare word, with no context, so a word with
    several senses got the wrong one or too narrow a one.
  - Plan:
    - a checking pass, word by word against a dictionary, giving the common senses
      ("llevar: to carry; to wear; to take (time)");
    - a "this meaning is wrong" tap on the word page and in Common words, which collects fixes for
      the next build.
- [ ] **Some words are skewed or not helpful.**
  - Why: TV-subtitle, news and Wikipedia words still rank high (episode, crime and politics
    words, names, interjections).
  - Plan:
    - re-weight toward everyday speech;
    - drop words that are only common in one corpus;
    - a "not useful" tap in Common words that drops a word from her list.
  - Decided (Claude, at her request): both. The rebuild drops the junk for everyone. A
    "not useful" tap hides a word just for her and feeds the next rebuild.
- [ ] **Good everyday words are missing.**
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
- [ ] **(Isabel) Add useful short phrases to the list.** Chunks a speaker uses as one piece:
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
- [ ] **Words that are both a noun and a verb.**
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
- [ ] **Replace the dot map on Goals with a soft gradient heatmap of her whole list.** The bars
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
  - Next step: **mock up 3–4 takes on this one idea on the desktop canvas "Palabrista desktop
    layouts"** (https://claude.ai/artifact/FGDFG37WMegjsG9DL4i2zb), from her real stage mix where
    possible, for her to pick before building. Vary:
    - **Palette:** Palabrista's own (deep teal for Recall/Use/Known, rose for Seen/Recognize,
      the pale sky "not yet") vs a two-tone close to her reference;
    - **Blur:** soft edge vs very washed;
    - **Detail:** one colour for "yours" vs every stage shaded separately;
    - **Labels:** just the rank ticks, or also a "you are here" edge marker and B1/B2/C1 ticks.

    Each with a phone version (a shorter panel, same picture), plus hover or tap to name the
    stretch ("#4,200–4,300: 62% yours") and a click that opens Common words there.

### Polls for Isabel (Audit 3)
1. **Swipe in Common words:** make it work properly (the card follows your finger and flies
   off), or drop swipe and keep the buttons? If it stays: is swipe left = Know it, right = New
   what you'd expect?
2. **Adding to the Library:** a + button in the Library's title row on phones; a "Add something to
   watch, read or listen to" card at the top when the Library is short; and the empty state with a
   real button? Any or all?
3. **Long words:** shrink the font to fit (preferred) or wrap with a hyphen?
4. **Word list on a phone:** two lines per word (the word, its meaning under it), or one line
   with the word never cut?
5. **Deep pages on a phone:** keep the tab bar on every page, or keep the back link only?
6. **Destructive taps:** an "Undo" toast for a few seconds (quicker), or an "Are you sure?" box?
7. **All cards on a phone:** rows like the word list (front, then kind · due under it) instead of
   a table?
8. **Priority:** only show First / Normal / Later while the word has cards that haven't started,
   and tuck it under the stages?
9. **Diario at 900–1099 px:** use the desktop layout there too (two columns, hints below)?
10. **Plain words:** "Filed as" → "Saved under"; "Lapses" → "Forgot"; "capture" → "saved line"
    or "note"; "Going" → "Watching now" / "Reading now"; "Fix it" card → "Mistake"? Keep any?
11. **Corrections:** let the AI connector do diario corrections directly (no copy and paste), and
    call every one of these "your AI assistant"?
(The word-list questions, 12 to 14, were left to Claude: decided above, in "Word list
overhaul".)
