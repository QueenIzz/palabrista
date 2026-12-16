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
