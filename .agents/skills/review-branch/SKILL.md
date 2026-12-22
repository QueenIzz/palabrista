---
name: review-branch
description: >-
  Reviews the current branch (especially work authored by Claude Code) against
  AGENTS.md and docs/DESIGN.md without editing files. Use when the user asks to
  review this branch, review Claude's changes, or sanity-check before merging.
---

# Review Branch (Cross-Model Review)

Perform a strict, read-only review of the current branch before merge. Do **not** edit code during the review unless the user asks you to fix findings afterward.

## Steps

1. **Run deterministic checks first:**
   - Run `npm run check` to verify unit tests, `extension/config.js` parity, `palabrista-mcp` freshness, secret/footgun scans, and `sw.js` `VERSION`.
2. **Inspect the diff:**
   - Run `git diff main...HEAD -- . ":(exclude)data/*"` (and `git diff HEAD` if there are uncommitted changes).
   - If git metadata is unavailable in the sandbox, inspect the changed files directly or ask Isabel which files were touched.
3. **Check against `AGENTS.md` and `docs/DESIGN.md`:**
   - **Bugs & Regressions:** Logic edge cases, broken imports, sync/IndexedDB hazards, FSRS/stage calculation issues.
   - **AGENTS.md / Rule Violations:**
     - `sw.js` `VERSION` bumped if app/static files changed.
     - No `vos` or `vosotros`; accent-insensitive typed answers & diario corrections.
     - No raw `replaceChildren(` with conditional children (use `fill()`).
     - Connector word ownership (`meaning`/`pos`/`notes` never overwritten).
     - No secrets, tokens, or real user data in tests/commits.
   - **CSS / Design Token Drift:** Compare any `app.css` or view changes against `docs/DESIGN.md` (and Stitch project `10353286467584063301` if needed), plus `@media (prefers-reduced-motion: reduce)` parity.
   - **Missing Tests:** Pure logic in `src/model/` or `src/connector/` without matching tests.
4. **Optional live UI check:**
   - If UI files (`index.html`, `app.css`, `src/app/views/*`) changed, offer via the interactive poll tool to spin up `npm run dev` (`http://localhost:5190`) and visually check the affected screens in the browser.
5. **Report concisely:**
   - Group findings under **Bugs & Regressions**, **Rule Violations**, **Design / Motion Drift**, and **Missing Tests** (omit empty sections).
   - End with `VERDICT: READY TO MERGE` or `VERDICT: NEEDS FIXES`.
   - If there are fixes to make, use the poll tool to ask Isabel whether she wants you to apply them now or leave them for Claude Code.
