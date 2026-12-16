# Palabrista

Isabel's language-learning hub, Spanish and ASL to start:
- a Library of media;
- words saved in the sentence they were met in;
- FSRS review;
- stages Seen → Recognize → Recall → Use;
- a diario.

The plan, the capture paths and the build status are in MEDIA-PLAN.md. The designs are on the canvas
https://claude.ai/artifact/AoN6dbGyzceJpCJs4wsm9L, using her Palabrista design system
https://claude.ai/artifact/6QArnZ5NubDRBBPjT8sPWn. This project has its own look: don't bring in
other projects' styles or rules.

## Run
- `npm run dev` → http://localhost:5190. Static files, no build step.
- `npm test`: node --test, pure logic, the memory store and a fake sync server.
- Live: https://queenizz.github.io/palabrista/ (GitHub Pages from `main`, public repo QueenIzz/palabrista). Deploying = commit + `git push`. Bump `sw.js` VERSION on every deploy that changes files, or installed copies keep the old ones.

## Layout
- `index.html`, `app.css`, `sw.js` (offline; bump VERSION when the file list changes), `manifest.webmanifest`, `icons/`.
- `src/model/`: pure logic, no DOM.
  - text, transcript (srt/vtt/YouTube panel/plain), lemma (her fixes, the forms she filed, the bundled Spanish form table, then a suffix guesser), fsrs (FSRS-5), capture (captures, then cards), stages (computed, never stored).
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
  - cloud.js: sign-in and the sync loop.
  - youtube.js: IFrame API.
  - recorder.js
  - views/*.js: one file per area. Routes are in routes.js.
- `data/`: bundled word lists (Spanish frequency + form table, ASL-LEX signs); sources and licenses in data/README.md. `src/data/wordlists.js` loads them after the first draw.
- `extension/`: Chrome/Brave MV3. Highlight to save, or Alt+Shift+P to pick a word from the caption line. It sends with the capture token. `config.js` must equal `src/sync/config.js` (a test checks).
- `docs/IOS-SHORTCUT.md`: the iPhone Share-sheet Shortcut (capture token, no sign-in).
- `supabase/schema.sql`: Isabel pastes it into the Supabase SQL Editor herself. It holds the records table, plus the capture-token table and the `palabrista_capture` RPC.

## Rules
- Plain ES modules, no bundler or framework.
- Only the URL and the publishable key go in config. Never ask for the secret or service_role key.
- Hosting is GitHub Pages; never move it to Netlify unless she asks (her free-plan credits are low). The repo is public: never commit her data, tokens or secrets.
- Tests and headless checks use throwaway data (memory store, scratch Chrome profile). Never point them at her real account.
- `replaceChildren` with conditional children prints "null"/"false": use `fill()` from ui.js.
