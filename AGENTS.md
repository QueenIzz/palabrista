# Palabrista

Isabel's language-learning hub (**Spanish only for now**; ASL is parked, see below):
- a Library of media;
- words saved in the sentence they were met in;
- FSRS-5 review;
- stages `Seen → Recognize → Recall → Use`;
- a diario.

## Sources of Truth
- **Plan & status:** `MEDIA-PLAN.md` and `ISSUES.md`.
- **Design system (visual source of truth):** Google Stitch project **"Palabrista — Current App"** (https://stitch.google.com/projects/10353286467584063301, project ID `10353286467584063301`, `DESIGN_V2`) and its `DESIGN.md` (https://stitch.google.com/projects/10353286467584063301/nodes/node_10228695142173345271), mirrored locally in `docs/DESIGN.md`. Stitch `DESIGN.md` and `app.css` override older visual/button notes in `ISSUES.md`.
- **Keep `docs/DESIGN.md` synced** whenever Stitch `DESIGN.md` is updated. Always use `:root` CSS custom properties from `app.css` (e.g., `--coral`, `--active-bg`, `--sky1`) rather than hardcoding hex colors.
- Older Claude canvases ("Palabrista desktop layouts", "Palabrista design system", "mockups in your design system", "UI directions, round 1", "flashcards") are history only.
- This project has its own look: don't bring in other projects' styles or rules.

## Spanish Only for Now (ASL and Other Languages Are Parked)
- **What:** the app shows one language. No language switcher, picker, "Add a language", Languages settings or "pick a language" first run. One setting controls it: `ONLY_LANG` in `src/model/features.js`.
- **Why (Isabel, 2026-12-23):** she wants Spanish polished before she returns to ASL. In her words the ASL side is waiting on that "and it shows", so she asked for the app to be "spanish only for now, hiding the language switcher entirely".
- **Parked, not deleted:** keep the `signed` branches, sign cards, sign screen, `data/asl/` and the languages screens. Don't remove them as dead code, and don't extend or polish them.
- **Don't re-add** a switcher or language choice, and don't suggest ASL work, unless she brings it up.
- **Never touch hidden languages' records.** They still sync and are in backups. Screens use `langs()`; only data-safety code uses `allLangs()`. Captures tagged with a hidden language wait unfiled rather than becoming Spanish words.
- **The Spanish record is made by the app** (`ensureOnlyLang`), on a signed-in device only after its first sync, and marked `auto` so it can't overwrite her goal and levels.
- **To bring languages back:** follow "Bring languages back" in `ISSUES.md`.

## Commands
- `npm run dev` → `http://localhost:5190`. Static files, no build step.
- `npm test` → `node --test`, pure logic, memory store, and fake sync server.
- `npm run check` → runs `npm test` plus repo invariants (`sw.js` `VERSION`, `extension/config.js` parity, `build:mcp` freshness, secret & footgun scan). Run before finishing a task.
- `npm run review` → runs `npm run check`, then pipes the branch diff to `claude -p` for a read-only cross-model review.
- `npm run build:mcp` → copies `src/connector/logic.js` and its imports into `supabase/functions/palabrista-mcp/app/` (never edit generated files in `app/`).

## Collaboration & Ask-Before-Doing
- **Involve Isabel in design & UX decisions:** Present options and get her pick before changing layout, colors, design tokens, or UX flows.
- **Mock first, she approves:** Every UI change (hers or yours) is mocked on the Stitch project "Palabrista — Current App", **desktop and mobile** side by side, accurate to what will ship, and Isabel OKs it before you build. When writing a UI item into `ISSUES.md`, add a "Mock first" note.
- **Poll, don't text-ask:** When your harness provides an interactive poll/question tool, use it to ask Isabel for decisions or clarifications instead of asking in plain chat text.
- **Branching & deploy safety:** Live site is https://queenizz.github.io/palabrista/ (GitHub Pages from `main`, public repo `QueenIzz/palabrista`). Deploying = commit + `git push` on `main` (bump `sw.js` `VERSION` every time). Work on a feature branch; **never commit or push directly to `main`** unless Isabel explicitly asks to deploy.
- **Ask before:**
  - Pushing/deploying to `main`.
  - Deploying the Claude connector (`npm run build:mcp && npx supabase functions deploy palabrista-mcp --project-ref jeuxbniuedtwdazlhysw --use-api --no-verify-jwt`).
  - Applying Supabase SQL changes (`supabase/schema.sql` and `supabase/connector.sql` — Isabel pastes them into the Supabase SQL Editor herself).

## Hard Rules
- Plain ES modules, no bundler or framework.
- Only the Supabase URL and publishable key go in config. Never ask for the secret or `service_role` key.
- Hosting stays on GitHub Pages; never move it to Netlify unless she asks (her free-plan credits are low). The repo is public: never commit her data, tokens, or secrets.
- Bump `sw.js` `VERSION` on every deploy that changes app/static files, or installed copies keep old files.
- Tests and headless checks use throwaway data (memory store, scratch Chrome profile). Never point them at her real account.
- Never use `replaceChildren` with conditional children (prints `"null"`/`"false"`): use `fill()` from `src/app/ui.js`.
- Spanish rules: **no `vos` or `vosotros` anywhere**; typed answers and diario corrections **ignore missing accents** (no Spanish keyboard).
- Connector data ownership on `word:` records: Claude owns `examples` `[{ text, en, form, region }]`, `grammar`, `image` `{ url, thumb, credit, page }` (nouns only), `region` (`spain`/`latam`/`any`), `contrast` (one-line note vs a near-synonym in her bank), `conjExamples` `{ pres|pret|impf|fut|cond|subj: { text, en, form } }` (verbs: the sentence in that tense's Conjugation answer), `filledAt`; it can clear these, never hers (`pictureCue: false` turns the picture off). **Never overwrite her `meaning`/`pos`/`notes`.**

## Layout
- `index.html`, `app.css`, `sw.js` (network first, cache when offline; bump `VERSION` on every deploy), `manifest.webmanifest`, `icons/`.
- `src/model/`: pure logic, no DOM.
  - `text`, `synonyms` (whole-phrase gloss overlap detection and 3-state answer classification for Recall/Cloze synonym collisions like trozo/pedazo; confirmed acceptance is card-scoped via `card.acceptAlso`, with `card.cue`, `card.dismissAlts`, and optional `word.contrast`), `transcript` (srt/vtt/YouTube panel/plain), `lemma` (her fixes, forms she filed, bundled Spanish form table, suffix guesser), `fsrs` (FSRS-5), `capture` (captures → cards; uses `examples` via `wordExamples` when a word has no saved sentence; Recall cards show picture instead of English), `stages` (computed, never stored).
  - `conjugate` (Spanish verbs by rule; stem changes confirmed against form table; no vosotros), `mistakes` (which word a mistake is about; which one the diario hints at today). Mistake (`fix`) cards are never in daily review: use `isScheduled` (`queries.js`) in anything that queues, counts or flags cards. They're for the diario hint and Past mistakes practice until she taps "Got it" (`mistake.resolvedAt`; `null` reopens).
  - New words are met before they're asked (`needsMeeting`, `meetWord` sets `word.metAt`, "Not now" is `bumpWord`: `word.bumpedAt`, back of `newWordLine`).
  - `patterns` (structures with two cards, common Spanish starters, match steps for diario Use).
  - `media` (links), `arrival` (captures from extension/phone), `importer`, `claude` (prompts & reply parsers).
- `src/data/`: `keys.js` (record kinds), `store.js` (local-first records), `idb.js` (IndexedDB records + local-only `blobs`), `queries.js` (screen queries & multi-record actions), `wordlists.js` (loads `data/` after first draw).
- `src/sync/`: same design as ExecutiveFunction. Table `palabrista_records` in EF's Supabase project.
- `src/app/`: `main.js` (hash router; redraws deferred while typing or sheet open), `ui.js` (`h()`, `fill()`, shared pieces), `feel.js` (synthesized Web Audio `tap`/`flip`/`grade`/`check`/`stageUp`/`complete`, haptics, `animateCount`; zero audio files; controlled by `settings.sounds !== false` in Settings → Study; skips while `speechSynthesis.speaking` and honors `prefers-reduced-motion`), `cloud.js`, `youtube.js`, `recorder.js`, `speech.js` (device TTS, nothing stored), `views/*.js`, `routes.js`.
- `data/`: bundled word lists (Spanish frequency + form table, ASL-LEX signs); licenses in `data/README.md`.
- `extension/`: Chrome/Brave MV3 (highlight to save, `Alt+Shift+P` for caption line; sends with the capture token, no sign-in). `extension/config.js` must equal `src/sync/config.js` (checked by tests & `npm run check`).
- `docs/`: `IOS-SHORTCUT.md` (iPhone Share-sheet Shortcut; sends with the capture token, no sign-in), `DESIGN.md` (local mirror of Stitch `DESIGN.md`).
- `supabase/schema.sql`: Isabel pastes it into the Supabase SQL Editor herself. Holds `palabrista_records`, the capture-token table, and the `palabrista_capture` RPC.
- `supabase/functions/palabrista-mcp`: stateless MCP server (JSON-RPC over POST) she adds in the Claude app as a custom connector. Tools and Claude's instructions live in `src/connector/logic.js` (`get_overview`, `list_words`, `fill_words`, `add_words`, `add_cards`, `set_status`, `find_images` (Wikimedia Commons), `refile_word`, `get_diario`, `save_corrections`, `get_mistakes`, `update_mistakes` (rewords old ones in place, after her OK), `update_mistake_categories`, `get_weak_words`, `list_patterns`, `add_patterns`, `update_pattern`, `save_level`, `get_level`); `npm run build:mcp` copies it and its imports into generated `app/` (never edit there). Auth: private link from Settings → Claude connector, random key in URL stored only as SHA-256 in `palabrista_connector_keys` (`supabase/connector.sql`, she pastes it). Tests: `test/connector.test.mjs`.

## Tactile Feel & Motion
- **Motion tokens** (`app.css` `:root`): `--ease-spring` (`cubic-bezier(.22, 1.4, .36, 1)`) and `--ease-out` (`cubic-bezier(.2, .85, .3, 1)`).
- **Weighted press physics**: Interactive buttons, chips, segmented pills, nav items, and clickable cards use `:active` compression (`translateY` + `scale`) and spring recovery; primary Coral/Sky buttons and Review `.grade` keycaps carry a subtle bottom lip that compresses flat on press.
- **Review flashcard stack**: `.rcard` sits inside `.rcard-stack` with 0–2 `.rcard-plate` depth cards underneath depending on queue size. Grading plays directional exit momentum (`exit-good`, `exit-easy`, `exit-hard`, `exit-again` tuck-under), `enter-rise` lifts the next card, `enter-undo` flies Undo back in, `.rpanel.just-revealed` unfolds answers smoothly, stage promotions show `.stage-up-toast`, and completion animates `.done-card` counters.
- **Habit micro-moments**: Today's `.plan-dot.just-ticked` draws its SVG checkmark with a spring pop (`.plan-card.all-done` / `.today-all-done` celebrates); Library/Reader `.tok.just-saved` blooms like ink; Diario `.dtry.just-hit` pops live; Time Capsule pulses `.tc-studio.recording` and settles `.tc-past-item.just-sealed`.
- **Reduced motion**: Every transition and keyframe has a matching `@media (prefers-reduced-motion: reduce)` disable rule, and `feel.js` skips haptics/delays/count-ups when reduced motion is active.

## Multi-Model Workflow & Handoff
- Both **Antigravity (Neon)** and **Claude Code** work on this codebase. Never run both editing the same directory at the same time (use git worktrees for parallel work).
- **Handoff (`HANDOFF.md`, gitignored):** When Isabel asks to *"write a handoff"* (or `/handoff` in Claude Code), write a concise (~15-line) `HANDOFF.md` at repo root with:
  - **Goal & Branch**
  - **Done** (files touched + key decisions)
  - **Next Step** (exact place to resume)
  - **Gotchas / Open Questions**
  - **Test / Check Status**
- When asked to *"pick up from `HANDOFF.md`"*, read it first and continue without re-litigating settled decisions.
- **Cross-model review:**
  - **Review critically, don't accept blindly:** Verify the other model's findings against the actual code, push back on false positives or over-engineering, and poll Isabel on any design or scope judgment calls.
  - **Neon → Claude:** At a good review checkpoint on an Antigravity branch/worktree, run `npm run review` directly (requesting unsandboxed approval if needed), or give Isabel a ready-to-copy PowerShell snippet (`cd "<current workspace path>"` followed by `npm run review`) if she prefers running it manually.
  - **Claude → Neon:** Before merging a Claude Code branch, ask Antigravity to review it (uses `.agents/skills/review-branch/SKILL.md`). Whenever Claude Code reaches a good review checkpoint, prompt Isabel concisely with: `Ready for a Neon review — open this branch in Antigravity and say: "review this branch"`.
