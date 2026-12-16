// Study: today's review, ready-made practice sessions, a practice builder (any filter, schedule
// untouched), and the week so far.

import { h, screen, langNav, roseButton, smallButton, plural, STAGE } from '../ui.js';
import * as q from '../../data/queries.js';
import { addSheet } from './add.js';
import { KIND_NAME } from './cards.js';
import { ensureConjCards, tenseToggles } from './conjugation.js';

export function studyView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const now = Date.now();
  ensureConjCards(store, l, now); // verbs that reached Recognize since last time
  const rs = q.reviewStatus(store, id, now);
  const due = rs.due.length;
  const week = q.weekRecap(store, id, now);
  const caps = q.captures(store, id);
  const practiceHref = (f) => `#/review?${new URLSearchParams({ lang: id, practice: '1', ...f })}`;
  const count = (f) => q.practiceCards(store, id, { ...f, limit: 9999 }, now).length;

  // Ready-made: the last thing she watched, her hardest cards, mistakes, this week's new words.
  const lastSrc = q.sources(store, id).filter((s) => caps.some((c) => c.sourceId === s.id)).sort((a, b) => (b.touchedAt || b.createdAt || 0) - (a.touchedAt || a.createdAt || 0))[0];
  const ready = [
    lastSrc && { title: `Words from ${lastSrc.title}`, sub: 'Everything you saved from it', f: { src: lastSrc.id } },
    { title: 'Hardest 20', sub: 'The ones you forget most', f: { hardest: '1' } },
    { title: 'Past mistakes', sub: 'From your mistake bank', f: { kind: 'fix' } },
    { title: 'New this week', sub: 'Words you added in the last 7 days', f: { recent: '7' } },
    !l.signed && { title: 'Conjugation drill', sub: 'Your verbs in the tenses you drill', f: { kind: 'conj' } },
  ].filter(Boolean).map((r) => ({ ...r, n: count(r.f) }));

  // The builder: a few dropdowns, then Start.
  const f = { src: '', stage: '', kind: '', limit: '20' };
  const sel = (key, opts, label) => h('label', { class: 'field' }, h('span', { class: 'field-l' }, label),
    h('select', { class: 'inp', onchange: (e) => { f[key] = e.target.value; drawCount(); } }, opts.map(([v, t]) => h('option', { value: v, selected: v === f[key] }, t))));
  const kinds = Object.entries(KIND_NAME).filter(([k]) => q.cards(store, id).some((c) => c.kind === k));
  const counter = h('span', { class: 'small muted' });
  const start = roseButton('Start practice', { onclick: () => app.go(practiceHref(Object.fromEntries(Object.entries(f).filter(([, v]) => v)))) });
  const drawCount = () => {
    const n = count({ ...f, limit: undefined });
    counter.textContent = `${plural(n, 'card')} match${n === 1 ? 'es' : ''}${n > Number(f.limit) ? `: you'll get ${f.limit} at random` : ''}.`;
    start.disabled = !n;
  };
  drawCount();

  const bar = (n, of) => h('div', { class: 'progress', style: { height: '8px' } }, h('div', { style: { width: `${of ? Math.round((n / of) * 100) : 0}%` } }));

  return {
    el: screen({
      tag: l.name, title: 'Study', wide: true,
      body: h('div', { class: 'dash' },
        h('div', { class: 'stack' },
          h('section', { class: 'card pad stack' },
            h('h2', null, 'Review'),
            h('p', { style: { margin: 0 } }, due ? [h('b', null, plural(due, 'card')), ' due. These move your schedule: the real thing.'] : rs.done ? "Done for today. Practice below doesn't change your schedule, so it never costs you." : 'Nothing due right now.'),
            due > 0 && roseButton('Start review →', { href: `#/review?lang=${id}` })),
          h('section', { class: 'card pad stack' },
            h('div', null, h('h2', null, 'Practice'), h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, "Extra rounds that leave your schedule alone. Missed cards come round again before the end.")),
            h('div', { class: 'grid2', style: { gap: '8px' } }, ready.map((r) => h(r.n ? 'a' : 'div', { class: `ready${r.n ? '' : ' off'}`, href: r.n ? practiceHref(r.f) : null },
              h('b', null, r.title), h('span', { class: 'small muted' }, r.n ? `${r.sub} · ${plural(Math.min(r.n, 20), 'card')}` : 'None yet')))),
            h('h3', { style: { marginTop: '6px' } }, 'Build your own'),
            h('div', { class: 'grid2', style: { gap: '8px' } },
              sel('src', [['', 'Any source'], ...q.sources(store, id).map((s) => [s.id, s.title])], 'From'),
              sel('stage', [['', 'Any stage'], ...[1, 2, 3, 4].map((k) => [String(k), STAGE[k].name])], 'Stage'),
              sel('kind', [['', 'Any kind'], ...kinds], 'Card kind'),
              sel('limit', [['10', '10 cards'], ['20', '20 cards'], ['40', '40 cards'], ['9999', 'All of them']], 'How many')),
            counter, start),
          !l.signed && h('section', { class: 'card pad stack' },
            h('h2', null, 'Conjugation'),
            h('p', { class: 'small muted', style: { margin: 0 } }, 'Pick the tenses to drill. Each of your verbs gets a card per tense once you recognize it; every review asks a different person. Each verb’s page has its full table.'),
            tenseToggles(app, l))),
        h('section', { class: 'card pad stack' },
          h('h2', null, 'This week'),
          h('div', { class: 'recap' },
            h('div', null, h('b', null, week.days), h('span', { class: 'small muted' }, ' of 7 days')),
            h('div', null, h('b', null, week.reviews), h('span', { class: 'small muted' }, ' reviews')),
            h('div', null, h('b', null, week.newWords), h('span', { class: 'small muted' }, ` new ${l.signed ? 'signs' : 'words'}`)),
            h('div', null, h('b', null, week.entries), h('span', { class: 'small muted' }, ' diario entries'))),
          week.reviews > 0 && [h('span', { class: 'small muted' }, `Remembered ${Math.round((week.remembered / week.reviews) * 100)}%`), bar(week.remembered, week.reviews)],
          h('p', { class: 'small muted', style: { margin: 0 } }, week.days >= 5 ? 'A steady week. That rhythm is what makes it stick.' : week.days ? 'A few minutes on more days beats a long session on one.' : 'A fresh week. Ten minutes today is a great start.'),
          smallButton('All cards →', { href: `#/l/${id}/cards`, style: { alignSelf: 'flex-start' } }))),
      nav: langNav(id, 'study', () => addSheet(app, l)),
    }),
  };
}
