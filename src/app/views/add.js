// The + button: every way to put something in, in one sheet.

import { h, sheet, icon } from '../ui.js';
import { mistakeSheet } from './mistakes.js';

export function addSheet(app, l) {
  const go = (hash) => {
    s.close();
    app.go(hash);
  };
  const opt = (title, sub, hash) => h('button', { class: 'card s', style: { padding: '13px 16px', textAlign: 'left', border: 'none', boxShadow: 'none', background: 'var(--soft)' }, onclick: () => (typeof hash === 'function' ? (s.close(), hash()) : go(hash)) },
    h('b', null, title), h('div', { class: 'small muted' }, sub));
  const id = l.id;
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, `Add to ${l.name}`), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    opt('Something to watch, read or listen to', 'A YouTube link, podcast, book, show, article or post', `#/l/${id}/library/new`),
    !l.signed && opt('Quick capture', "Heard a word on TV or in class? Save it now, sort it later", `#/l/${id}/quick`),
    l.signed && opt('Save a sign', 'Mark the moment in a video, add the gloss, record yourself', `#/l/${id}/sign`),
    opt(l.signed ? 'A sign by hand' : 'A word or phrase by hand', 'Type it in with its meaning and pick the cards', `#/l/${id}/word-new`),
    opt('Import a list', 'Anki, spreadsheet, markdown or a messy paste', `#/l/${id}/import`),
    !l.signed && opt('Diario entry', 'Write a few lines with the words you are learning', `#/l/${id}/diario/new`),
    opt('A mistake', 'What you said, and what it should be', () => mistakeSheet(app, l)),
    opt('Log time', 'Class, a show, a conversation', `#/l/${id}/time?new=1`)), { label: 'Add' });
}
