Write or overwrite `HANDOFF.md` at the repo root (gitignored) so Isabel can seamlessly switch to Antigravity (Neon) and resume without losing context.

Keep `HANDOFF.md` concise (~15–20 lines) with these exact sections:
- **Goal & Branch:** What we are building/fixing and the current git branch.
- **Done:** Files touched and key decisions already settled with Isabel (so the next model does not re-litigate them).
- **Next Step:** The exact next action to take.
- **Gotchas / Open Questions:** Edge cases, blockers, or design choices that still need Isabel's input.
- **Test / Check Status:** Result of the last `npm run check` / `npm test` run.

Do not commit `HANDOFF.md`. After writing it, confirm in one short line that `HANDOFF.md` is ready for Antigravity.
