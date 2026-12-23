// Which languages the app shows. For now: Spanish only (Isabel's decision, 2026-12-23).
//
// WHY: she wants Spanish polished before she comes back to ASL, and the ASL side's unfinished state
// showed. She asked for the app to be "spanish only for now, hiding the language switcher
// entirely", so everything about choosing a language is hidden (switcher, first-run picker,
// "Add a language", Languages settings). It is parked, NOT abandoned or deleted.
//
// For whoever edits this next (person or agent):
// - Don't delete the parked code: `l.signed` branches, sign cards, `#/l/:lang/sign`, data/asl/,
//   firstRunView, addLangSheet, the languages page. Don't polish it or add to it either.
// - Don't bring back a switcher, picker or "add a language" anywhere unless she asks.
// - Never delete or rewrite records of a hidden language. They still sync and are in backups.
// - Screens use `langs()` (what is shown). Only data-safety code uses `allLangs()`.
//
// To bring languages back: set ONLY_LANG to null, then follow "Bring languages back" in ISSUES.md
// (the extension popup and the offline file list don't read this file).

/** The one language shown, by code; null shows every language and the switcher again. */
export const ONLY_LANG = 'es';

/** Is this language record the one `only` names? Its id can differ from its code. */
export const matchesLang = (l, only) => l?.id === only || new RegExp(`^${only}\\b`, 'i').test(l?.code || '');
