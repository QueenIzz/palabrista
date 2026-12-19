// Patterns on Study: her patterns with their stage, and the common ones ready to add (like the
// common words). Adding one makes its two cards; they come up in review like any other card.

import { h, fill, smallButton, toast, plural, STAGE } from '../ui.js';
import * as q from '../../data/queries.js';
import { startersFor } from '../../model/patterns.js';
import { PATTERN_Q } from './cards.js';

export function patternsSection(app, l) {
  const { store } = app;
  const box = h('section', { class: 'card pad stack', id: 'patterns' });
  let more = false;
  const draw = () => {
    const mine = q.patterns(store, l.id);
    const have = new Set(mine.map((p) => p.starter).filter(Boolean));
    const left = startersFor(l).filter((s) => !have.has(s.starter));
    const stageTag = (p) => { const s = STAGE[p.stage] || STAGE[1]; return h('span', { class: 'tag', style: { background: s.bg, border: `1px solid ${s.bd}`, padding: '3px 9px', fontSize: '12px' } }, s.name); };
    const row = (p) => h('div', { class: 'row between', style: { gap: '10px', padding: '8px 0', borderTop: '1px solid var(--line, #EEF0EE)' } },
      h('div', { class: 'stack', style: { gap: '2px', minWidth: 0 } }, h('b', null, p.name), p.meaning && h('span', { class: 'small muted' }, p.meaning)),
      p.cards?.length ? stageTag(p) : smallButton('+ Add', { class: 'btn-small', onclick: () => { q.addPattern(store, l.id, p); toast(`Added ${p.name}: two cards, in your next reviews.`); draw(); } }));
    const shown = more ? left : left.slice(0, 4);
    fill(box,
      h('div', { class: 'row between' }, h('h2', null, mine.length ? `Patterns · ${mine.length}` : 'Patterns'), mine.length > 0 && h('a', { class: 'small', style: { fontWeight: 700 }, href: `#/l/${l.id}/cards?kind=${PATTERN_Q}` }, 'Their cards →')),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'Structures, not single words. Each gets two cards and climbs Seen → Recognize → Recall → Use; it reaches Use when you write it in your diario.'),
      mine.length > 0 && h('div', null, mine.map(row)),
      left.length > 0 && h('div', { class: 'stack s' },
        h('b', { class: 'small' }, mine.length ? 'More common patterns' : 'Common patterns to start with'),
        h('div', null, shown.map(row)),
        left.length > shown.length && h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { more = true; draw(); } }, `Show all ${left.length}`),
        left.length > 1 && smallButton(`Add all ${plural(left.length, 'pattern')}`, { class: 'btn-small plain', style: { alignSelf: 'flex-start' }, onclick: () => { for (const s of left) q.addPattern(store, l.id, s); toast(`${plural(left.length, 'pattern')} added. New cards start at your daily pace.`); draw(); } })));
  };
  draw();
  return box;
}
