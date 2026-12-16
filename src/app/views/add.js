// Add: every way to put something in. A dropdown under the header's Add on desktop, a sheet from
// the phone's + button. Both list the same options.

import { h, sheet, icon, popMenu } from '../ui.js';
import { mistakeSheet } from './mistakes.js';

function addOptions(app, l) {
  const id = l.id;
  return [
    ['Something to watch, read or listen to', 'YouTube, podcast, book, show, article', `#/l/${id}/library/new`],
    !l.signed && ['Quick capture', 'Heard a word? Save it now, sort it later', `#/l/${id}/quick`],
    l.signed && ['Save a sign', 'Mark the moment in a video, add the gloss', `#/l/${id}/sign`],
    [l.signed ? 'A sign by hand' : 'A word or phrase', 'Type it in with its meaning', `#/l/${id}/word-new`],
    ['Import a list', 'Anki, spreadsheet, a messy paste', `#/l/${id}/import`],
    !l.signed && ['Diario entry', 'A few lines with words you are learning', `#/l/${id}/diario/new`],
    ['A mistake', 'What you said, and the fix', () => mistakeSheet(app, l)],
    ['Log time away from the app', 'Class, a conversation, TV', `#/l/${id}/time?new=1`],
  ].filter(Boolean).map(([title, sub, to]) => ({ title, sub, run: () => (typeof to === 'function' ? to() : app.go(to)) }));
}

/** The desktop dropdown under the header's Add. */
export function addMenu(anchor, app, l) {
  return popMenu(anchor, addOptions(app, l).map((o) => ({ label: [h('b', null, o.title), h('span', { class: 'pop-sub' }, o.sub)], onclick: o.run })), { rich: true, align: 'right' });
}

/** The phone's + sheet. */
export function addSheet(app, l) {
  const opt = (o) => h('button', { class: 'add-opt', onclick: () => (s.close(), o.run()) }, h('b', null, o.title), h('span', { class: 'small muted' }, o.sub));
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, `Add to ${l.name}`), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    addOptions(app, l).map(opt)), { label: 'Add' });
  return s;
}
