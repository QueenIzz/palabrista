// Study: today's review, ready-made practice sessions, a practice builder (any filter, schedule
// untouched), and the week so far.

import { h, undoToast, fill, screen, langNav, roseButton, smallButton, plural, STAGE, sheet, field, input, icon, toast } from '../ui.js';
import { newId } from '../../data/keys.js';
import * as q from '../../data/queries.js';
import { addSheet } from './add.js';
import { KIND_NAME, PATTERN_Q } from './cards.js';
import { patternsSection } from './patterns.js';
import { ensureConjCards, tenseToggles } from './conjugation.js';

/** Study's three parts, as glass tabs under the header: Review, Build a session, All cards. */
export function studyTabs(store, id, active) {
  const due = q.dueQueue(store, id).length;
  const all = q.cards(store, id).length;
  return h('nav', { class: 'subtabs', 'aria-label': 'Study' },
    h('a', { class: `subtab${active === 'review' ? ' on' : ''}`, href: due ? `#/review?lang=${id}&from=study` : `#/l/${id}/study` }, 'Review', due ? ` · ${due} due` : ''),
    h('a', { class: `subtab${active === 'build' ? ' on' : ''}`, href: `#/l/${id}/study` }, 'Build a session'),
    h('a', { class: `subtab${active === 'cards' ? ' on' : ''}`, href: `#/l/${id}/cards` }, 'All cards · ', all.toLocaleString()));
}

const PLAY = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z" fill="currentColor"/></svg>';

export function studyView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const now = Date.now();
  ensureConjCards(store, l, now); // verbs that reached Recognize since last time
  const rs = q.reviewStatus(store, id, now);
  const due = rs.due.length;
  const newN = rs.due.filter((c) => c.fsrs.state === 'new').length;
  const week = q.weekRecap(store, id, now);
  const caps = q.captures(store, id);
  const practiceHref = (f) => `#/review?${new URLSearchParams({ lang: id, practice: '1', from: 'study', ...f })}`;
  const count = (f) => q.practiceCards(store, id, { ...f, limit: 9999 }, now).length;

  // Review: the real thing, which moves the schedule.
  const reviewCard = h(due ? 'a' : 'section', { class: 'card pad review-cta s-review', href: due ? `#/review?lang=${id}&from=study` : null },
    h('div', { class: 'stack', style: { gap: '2px' } },
      h('span', { class: 'eyebrow' }, 'Review · moves your schedule'),
      h('b', { class: 'cta-big' }, due ? `${plural(due, 'card')} due` : rs.done ? 'Done for today' : 'Nothing due'),
      h('span', { class: 'small muted' }, due ? `≈ ${Math.max(1, Math.round(due * 0.4))} min${newN ? ` · ${newN} new` : ''}` : rs.next ? `Next: ${plural(rs.nextCount, 'card')} ${q.whenText(rs.next, now)}` : 'Save words to make cards')),
    due > 0 && h('span', { class: 'play', html: PLAY }));

  // Practice: ready-made sessions and her saved mixes. They leave the schedule alone.
  const lastSrc = q.sources(store, id).filter((x) => caps.some((c) => c.sourceId === x.id)).sort((a, b) => (b.touchedAt || b.createdAt || 0) - (a.touchedAt || a.createdAt || 0))[0];
  const ready = [
    lastSrc && { title: lastSrc.title, sub: 'Words you saved from it', f: { src: lastSrc.id } },
    { title: 'Hardest 20', sub: 'The ones you forget most', f: { hardest: '1' } },
    { title: 'Past mistakes', sub: 'Mistakes you’ve noted', f: { kind: 'fix' } },
    { title: 'Patterns', sub: 'Structures you’re practising', f: { kind: PATTERN_Q } },
    { title: 'New this week', sub: 'Added in the last 7 days', f: { recent: '7' } },
    !l.signed && { title: 'Conjugation', sub: 'Your verbs, the tenses you drill', f: { kind: 'conj' } },
  ].filter(Boolean).map((r) => ({ ...r, n: count(r.f) }));
  const mixes = store.list('mix:').filter((m) => m.lang === id).sort((a, b) => a.createdAt - b.createdAt).map((m) => ({ ...m, n: count(m.f) }));
  const tile = (r, mix) => h(r.n ? 'a' : 'div', { class: `ptile${mix ? ' mix' : ''}${r.n ? '' : ' off'}`, href: r.n ? practiceHref({ ...r.f, ...(r.f.limit ? {} : { limit: '20' }) }) : null },
    h('b', null, mix ? '★ ' : '', r.title || r.name),
    h('span', { class: 'small muted' }, r.sub || 'Your saved mix'),
    h('b', { class: 'small ptile-n' }, r.n ? `${Math.min(r.n, Number(r.f.limit) || 20)} cards →` : 'None yet'),
    mix && h('button', { class: 'ptile-x', 'aria-label': `Forget ${r.name}`, title: 'Forget this mix', onclick: (e) => { e.preventDefault(); undoToast(`Mix “${r.name}” forgotten.`, store, () => store.remove(`mix:${r.id}`)); } }, icon('close', 12)));
  const practice = h('section', { class: 'stack s s-practice' },
    h('div', { class: 'row between sec-head' }, h('h2', null, 'Practice'), h('span', { class: 'tiny muted' }, 'leaves your schedule alone')),
    ready.some((r) => r.n) || mixes.length
      ? h('div', { class: 'ptiles' }, ready.filter((r) => r.n).map((r) => tile(r, false)), mixes.map((m) => tile(m, true)))
      : h('p', { class: 'small muted', style: { margin: '0 4px' } }, 'Ready-made sessions show up here as your cards grow.'));

  // Build your own: tap chips; nothing picked in a row means all of it.
  const f = { src: new Set(), stage: new Set(), kind: new Set(), limit: '20' };
  const asQuery = () => Object.fromEntries(Object.entries({ src: [...f.src].join(','), stage: [...f.stage].join(','), kind: [...f.kind].join(','), limit: f.limit }).filter(([, v]) => v));
  const sources = q.sources(store, id).filter((x) => caps.some((c) => c.sourceId === x.id));
  const kinds = Object.entries(KIND_NAME).filter(([k]) => q.cards(store, id).some((c) => c.kind === k));
  let moreSources = false;
  const chipRow = (key, opts) => h('div', { class: 'chips' }, opts.map(([v, label]) => h('button', { type: 'button', class: `chip-p${f[key].has(v) ? ' on' : ''}`, 'aria-pressed': String(f[key].has(v)), onclick: (e) => { f[key].has(v) ? f[key].delete(v) : f[key].add(v); e.currentTarget.classList.toggle('on'); e.currentTarget.setAttribute('aria-pressed', String(f[key].has(v))); update(); } }, label)));
  const srcBox = h('div');
  const drawSources = () => {
    if (!sources.length) return fill(srcBox, h('span', { class: 'small muted' }, 'Save words from your Library to pick by source.'));
    const row = chipRow('src', (moreSources ? sources : sources.slice(0, 3)).map((x) => [x.id, x.title]));
    if (sources.length > 3 && !moreSources) row.append(h('button', { type: 'button', class: 'chip-p', onclick: () => { moreSources = true; drawSources(); } }, 'More ▾'));
    fill(srcBox, row);
  };
  drawSources();
  const howMany = h('div', { class: 'seg-even' }, [['10', '10'], ['20', '20'], ['50', '50'], ['9999', 'All']].map(([v, label]) => h('button', { type: 'button', class: `chip-p${f.limit === v ? ' on' : ''}`, onclick: (e) => { f.limit = v; howMany.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); update(); } }, label)));
  const typeBox = h('input', { type: 'checkbox', class: 'tick', checked: q.settings(store).typeAnswers || null, onchange: (e) => store.put('settings', { ...(store.get('settings') || {}), typeAnswers: e.target.checked }) });
  const matchText = h('span');
  const startBtn = h('a', { class: 'start-go' }, 'Start →');
  const update = () => {
    const n = count(asQuery());
    const take = Math.min(n, Number(f.limit));
    fill(matchText, n ? [h('b', null, `${take} of ${plural(n, 'card')}`), h('span', { class: 'small muted' }, ' match')] : h('span', { class: 'muted' }, 'Nothing matches'));
    startBtn.href = n ? practiceHref(asQuery()) : null;
    startBtn.classList.toggle('off', !n);
  };
  const saveMix = () => {
    const name = input({ value: [...f.stage].map((k) => STAGE[k].name).concat([...f.kind].map((k) => KIND_NAME[k])).join(' · ') || 'My mix', placeholder: 'A name' });
    const s = sheet(h('div', { class: 'stack' },
      h('div', { class: 'sheet-head' }, h('h2', null, 'Save this mix'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'It shows up under Practice, ready to start again.'),
      field('Name', name),
      roseButton('Save', { onclick: () => { const mid = newId(); store.put(`mix:${mid}`, { id: mid, lang: id, name: name.value.trim() || 'My mix', f: asQuery(), createdAt: Date.now() }); s.close(); toast('Saved under Practice.'); } })), { label: 'Save this mix' });
  };
  const build = h('section', { class: 'card pad stack build s-build' },
    h('div', null, h('h2', null, 'Build your own'), h('p', { class: 'small muted', style: { margin: '2px 0 0' } }, 'Tap to choose. Nothing picked = everything.')),
    h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'From'), srcBox),
    h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'Stage'), chipRow('stage', [1, 2, 3, 4].map((k) => [String(k), STAGE[k].name]))),
    kinds.length > 0 && h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'Card type'), chipRow('kind', kinds)),
    h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'How many'), howMany),
    h('div', { class: 'row between wrap' },
      h('label', { class: 'row', style: { gap: '10px' } }, typeBox, h('span', null, 'Type the answers')),
      h('button', { type: 'button', class: 'btn-link small', style: { textDecoration: 'none' }, onclick: saveMix }, '☆ Save this mix')),
    h('div', { class: 'start-bar glass' }, matchText, startBtn));
  update();

  const recap = h('section', { class: 'card pad stack s-recap' },
    h('h2', null, 'This week'),
    h('div', { class: 'recap' },
      h('div', null, h('b', null, week.days), h('span', { class: 'small muted' }, ' of 7 days')),
      h('div', null, h('b', null, week.reviews), h('span', { class: 'small muted' }, week.reviews === 1 ? ' review' : ' reviews')),
      h('div', null, h('b', null, week.newWords), h('span', { class: 'small muted' }, ` new ${l.signed ? 'sign' : 'word'}${week.newWords === 1 ? '' : 's'}`)),
      h('div', null, h('b', null, week.entries), h('span', { class: 'small muted' }, week.entries === 1 ? ' diario entry' : ' diario entries'))),
    week.reviews > 0 && h('span', { class: 'small muted' }, `Remembered ${Math.round((week.remembered / week.reviews) * 100)}%`),
    h('p', { class: 'small muted', style: { margin: 0 } }, week.days >= 5 ? 'A steady week. That rhythm is what makes it stick.' : week.days ? 'A few minutes on more days beats a long session on one.' : 'A fresh week. Ten minutes today is a great start.'));

  return {
    el: screen({
      title: 'Study', wide: true,
      body: [studyTabs(store, id, 'build'), h('div', { class: 'study-grid' },
        reviewCard, practice, build, recap,
        !l.signed && h('div', { class: 'stack s-conj', style: { gap: '14px' } },
          h('section', { class: 'card pad stack' },
            h('h2', null, 'Conjugation'),
            h('p', { class: 'small muted', style: { margin: 0 } }, 'Pick the tenses to drill. Each of your verbs gets a card per tense once you recognize it; every review asks a different person.'),
            tenseToggles(app, l)),
          patternsSection(app, l)))],
      nav: langNav(id, 'study', () => addSheet(app, l)),
    }),
  };
}
