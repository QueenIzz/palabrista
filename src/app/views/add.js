// Add: every way to put something in. A dropdown under the header's Add on desktop, a sheet from
// the phone's + button. Both list the same options.

import { h, sheet, icon, popMenu } from '../ui.js';
import { mistakeSheet } from './mistakes.js';

// Board 4 on the design canvas: three groups, most-used first, every second line saying what goes
// in. Library's own + skips this and opens Add to library.
function addGroups(app, l) {
  const id = l.id;
  const row = ([title, sub, to]) => ({ title, sub, run: () => (typeof to === 'function' ? to() : app.go(to)) });
  return [
    ['To learn from', [
      ['Something to watch, read or listen to', 'A link, pasted text, or a file', `#/l/${id}/library/new`]]],
    ['Words', [
      l.signed && ['Save a sign', 'Mark the moment in a video, add the gloss', `#/l/${id}/sign`],
      [l.signed ? 'A sign by hand' : 'A word or pattern', l.signed ? 'Type it, add the meaning now or later' : 'Save a word, phrase, or grammar pattern', `#/l/${id}/word-new`],
      ['Import a list', 'From Anki or a spreadsheet', `#/l/${id}/import`]]],
    ['Your practice', [
      !l.signed && ['Diario entry', 'A few lines, with words you’re learning', `#/l/${id}/diario/new`],
      ['A mistake', 'What you said, and the fix', () => mistakeSheet(app, l)],
      ['Time away from the app', 'A class, a talk, TV', `#/l/${id}/time?new=1`]]],
  ].map(([heading, rows]) => ({ heading, rows: rows.filter(Boolean).map(row) }));
}

/** The desktop dropdown under the header's Add. */
export function addMenu(anchor, app, l) {
  const items = addGroups(app, l).flatMap((g) => [{ heading: g.heading }, ...g.rows.map((o) => ({ label: [h('b', null, o.title), h('span', { class: 'pop-sub' }, o.sub)], onclick: o.run }))]);
  return popMenu(anchor, items, { rich: true, align: 'right' });
}

/** The phone's + sheet. */
export function addSheet(app, l) {
  const opt = (o) => h('button', { class: 'add-opt', onclick: () => (s.close(), o.run()) }, h('b', null, o.title), h('span', { class: 'small muted' }, o.sub));
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, `Add to ${l.name}`), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    addGroups(app, l).map((g) => h('div', { class: 'add-group' }, h('span', { class: 'add-h' }, g.heading), g.rows.map(opt)))), { label: 'Add' });
  return s;
}
