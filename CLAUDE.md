# Palabrista

Isabel's language-learning hub, Spanish and ASL to start:
- a Library of media;
- words saved in the sentence they were met in;
- FSRS review;
- stages Seen → Recognize → Recall → Use;
- a diario.

The plan, the capture paths and the build status are in MEDIA-PLAN.md. The MAIN design canvas, the one
to open and add redesigns to, is the Google Stitch project **"Palabrista — Current App"**
https://stitch.google.com/projects/10353286467584063301 (project ID `10353286467584063301`, `DESIGN_V2`).
Its design system lives on that canvas in `DESIGN.md`
(https://stitch.google.com/projects/10353286467584063301/nodes/node_10228695142173345271). **Note for Claude:**
update your design system / `app.css` tokens to match the Stitch `DESIGN.md` (especially the new flat
Coral primary CTA `#EE9786` and Sky active fill `#E4F3F7` + `#5FAFBF` border, keeping Sky cleanly
tokenized since Isabel isn't 100% settled on it and may swap it later). The older
Claude canvases ("Palabrista desktop layouts", "Palabrista design system", "mockups in your design
system", "UI directions, round 1", "flashcards") are history only.
This project has its own look: don't bring in other projects' styles or rules.

## Run
- `npm run dev` → http://localhost:5190. Static files, no build step.
- `npm test`: node --test, pure logic, the memory store and a fake sync server.
- Live: https://queenizz.github.io/palabrista/ (GitHub Pages from `main`, public repo QueenIzz/palabrista). Deploying = commit + `git push`. Bump `sw.js` VERSION on every deploy that changes files, or installed copies keep the old ones.

## Layout
- `index.html`, `app.css`, `sw.js` (network first, cache when offline; bump VERSION on every deploy), `manifest.webmanifest`, `icons/`.
- `src/model/`: pure logic, no DOM.
  - text, synonyms (whole-phrase gloss overlap detection and 3-state answer classification for Recall/Cloze synonym collisions like trozo/pedazo; confirmed acceptance is card-scoped via `card.acceptAlso`, with `card.cue`, `card.dismissAlts`, and optional `word.contrast`), transcript (srt/vtt/YouTube panel/plain), lemma (her fixes, the forms she filed, the bundled Spanish form table, then a suffix guesser), fsrs (FSRS-5), capture (captures, then cards), stages (computed, never stored).
  - conjugate (Spanish verbs by rule; stem changes confirmed against the form table; no vosotros), mistakes (which word a mistake is about).
  - patterns (structures with their own two cards, the common Spanish starters, and the match steps that find one in the diario for Use).
  - media (links), arrival (captures from the extension/phone), importer, claude (prompts and reply parsers).
- `src/data/`
  - keys.js: every record kind.
  - store.js: local-first records.
  - idb.js: IndexedDB records, plus local-only recordings in `blobs`.
  - queries.js: what screens ask, and multi-record actions.
- `src/sync/`: same design as ExecutiveFunction. Table `palabrista_records` in EF's Supabase project.
- `src/app/`
  - main.js: hash router; redraws are deferred while typing or while a sheet is open.
  - ui.js: `h()`, `fill()`, shared pieces.
  - feel.js: tactile micro-feedback — whisper-quiet synthesized Web Audio sounds (`tap`, `flip`, `grade`, `check`, `stageUp`, `complete`), mobile haptics (`navigator.vibrate`), and `animateCount`. Zero audio files; controlled by `settings.sounds !== false` (Settings → Study), skipped while TTS `speechSynthesis.speaking` is active, and honors `prefers-reduced-motion`.
  - cloud.js: sign-in and the sync loop.
  - youtube.js: IFrame API.
  - recorder.js
  - views/*.js: one file per area. Routes are in routes.js.
- `data/`: bundled word lists (Spanish frequency + form table, ASL-LEX signs); sources and licenses in data/README.md. `src/data/wordlists.js` loads them after the first draw.
- `extension/`: Chrome/Brave MV3. Highlight to save, or Alt+Shift+P to pick a word from the caption line. It sends with the capture token. `config.js` must equal `src/sync/config.js` (a test checks).
- `docs/IOS-SHORTCUT.md`: the iPhone Share-sheet Shortcut (capture token, no sign-in).
- `supabase/schema.sql`: Isabel pastes it into the Supabase SQL Editor herself. It holds the records table, plus the capture-token table and the `palabrista_capture` RPC.
- Claude connector (same pattern as ExecutiveFunction's ef-mcp): `supabase/functions/palabrista-mcp` is a stateless MCP server (JSON-RPC over POST) she adds in the Claude app as a custom connector. Tools and Claude's instructions are in `src/connector/logic.js` (get_overview, list_words, fill_words, add_words, add_cards, set_status, find_images (Wikimedia Commons), refile_word, get_diario, save_corrections, get_mistakes, update_mistake_categories, get_weak_words, list_patterns, add_patterns, update_pattern, save_level, get_level); `npm run build:mcp` copies it and its imports into the function's generated `app/` (never edit there). Auth: the private link from Settings → Claude connector, a random key in the URL stored only as SHA-256 in `palabrista_connector_keys` (`supabase/connector.sql`, she pastes it). Deploy: `npm run build:mcp && npx supabase functions deploy palabrista-mcp --project-ref jeuxbniuedtwdazlhysw --use-api --no-verify-jwt` (ask her first). Tests: `test/connector.test.mjs`.
  - Claude's fields on `word:` records: `examples` [{ text, en, form, region }], `grammar`, `image` { url, thumb, credit, page } (nouns only), `region` (spain/latam/any), `filledAt`; it can clear these, never hers; her `pictureCue: false` turns the picture off. Never overwrite her `meaning`/`pos`/`notes`. Cards use `examples` when a word has no saved sentence (`model/capture.js` `wordExamples`); Recall cards show the picture instead of the English. Spoken audio is the device's voice (`src/app/speech.js`), nothing stored.

## Rules
- Plain ES modules, no bundler or framework.
- Only the URL and the publishable key go in config. Never ask for the secret or service_role key.
- Hosting is GitHub Pages; never move it to Netlify unless she asks (her free-plan credits are low). The repo is public: never commit her data, tokens or secrets.
- Tests and headless checks use throwaway data (memory store, scratch Chrome profile). Never point them at her real account.
- `replaceChildren` with conditional children prints "null"/"false": use `fill()` from ui.js.

## Tactile Feel & Motion
- **Motion tokens** (`app.css` `:root`): `--ease-spring` (`cubic-bezier(.22, 1.4, .36, 1)`) and `--ease-out` (`cubic-bezier(.2, .85, .3, 1)`).
- **Weighted press physics**: All interactive buttons, chips, segmented pills, nav items, and clickable cards use `:active` compression (`translateY` + `scale`) and spring recovery; primary Coral/Sky buttons and Review `.grade` keycaps carry a subtle bottom lip that compresses flat on press.
- **Review flashcard stack**: `.rcard` sits inside `.rcard-stack` with 0–2 `.rcard-plate` depth cards underneath depending on queue size. Grading plays directional exit momentum (`exit-good`, `exit-easy`, `exit-hard`, or `exit-again` tuck-under), `enter-rise` lifts the next card, `enter-undo` flies Undo back in, `.rpanel.just-revealed` unfolds answers smoothly, stage promotions display `.stage-up-toast`, and completion animates `.done-card` counters.
- **Habit micro-moments**: Today's `.plan-dot.just-ticked` draws its SVG checkmark with a spring pop (and `.plan-card.all-done` / `.today-all-done` celebrates finishing the day); Library/Reader `.tok.just-saved` blooms like ink settling into paper; Diario `.dtry.just-hit` pops live as tracked words are written; Time Capsule pulses `.tc-studio.recording` and settles `.tc-past-item.just-sealed`.
- **Reduced motion**: Every transition and keyframe has a matching `@media (prefers-reduced-motion: reduce)` disable rule, and `feel.js` skips haptics/delays/count-ups when reduced motion is active.
