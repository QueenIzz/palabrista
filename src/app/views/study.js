// Study (redesign): full-width review hero with Coral CTA, Extra practice (top 3 saved groups
// with "Show all" toggle + ready-made tiles), and Build your own (sources, stages, card types,
// conjugation tenses, Test patterns too switch, and hand-picking specific cards).

import { h, undoToast, fill, screen, langNav, roseButton, smallButton, plural, STAGE, sheet, field, input, icon, toast } from '../ui.js';
import { newId } from '../../data/keys.js';
import * as q from '../../data/queries.js';
import { addSheet } from './add.js';
import { KIND_NAME, PATTERN_Q } from './cards.js';
import { ensureConjCards, tenseToggles } from './conjugation.js';

const PLAY = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z" fill="currentColor"/></svg>';
const MIX_LIMIT = 3;

function mixSubtitle(store, m) {
  if (m.cardIds?.length) return 'Custom hand-picked group';
  const parts = [];
  if (m.f?.stage) parts.push(m.f.stage.split(',').map((k) => STAGE[k]?.name).filter(Boolean).join(' & '));
  if (m.f?.kind) parts.push(m.f.kind.split(',').map((k) => KIND_NAME[k] || k).join(', '));
  if (m.f?.src) {
    const names = m.f.src.split(',').map((sid) => store.get(`source:${sid}`)?.title).filter(Boolean);
    if (names.length) parts.push(names.join(', '));
  }
  return parts.join(' · ') || 'Your saved mix';
}

export function studyView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const now = Date.now();
  ensureConjCards(store, l, now);
  const rs = q.reviewStatus(store, id, now);
  const due = rs.due.length;
  const newN = rs.due.filter((c) => c.fsrs.state === 'new').length;
  const revN = Math.max(0, due - newN);
  const caps = q.captures(store, id);
  const totalCards = q.practiceCards(store, id, { limit: 9999 }, now).length;
  const practiceHref = (f) => `#/review?${new URLSearchParams({ lang: id, practice: '1', from: 'study', ...f })}`;
  const count = (f) => q.practiceCards(store, id, { ...f, limit: 9999 }, now).length;

  // 1. Review Hero (moves your schedule)
  const heroSub = due
    ? `≈ ${Math.max(1, Math.round(due * 0.4))} min${newN ? ` · ${plural(newN, 'new word')}` : ''}${revN ? ` · ${revN} due` : ''} · moves your schedule`
    : rs.next
      ? `Next: ${plural(rs.nextCount, 'card')} ${q.whenText(rs.next, now)}`
      : 'Save words from your Library or Words to make cards';
  const reviewHero = h('section', { class: 'card study-hero' },
    h('div', { class: 'stack', style: { gap: '4px' } },
      h('h2', null, due ? `${plural(due, 'card')} due today` : rs.done ? 'All done for today' : 'Nothing due today'),
      h('span', { class: 'small muted' }, heroSub)),
    due > 0 && h('a', { class: 'btn-coral', href: `#/review?lang=${id}&from=study` }, h('span', { class: 'ic', html: PLAY }), 'Start review'));

  // 2. Extra practice (left column): saved mixes/groups (top 3 + Show all N toggle) + ready-made tiles
  let showAllMixes = false;
  const mixesBox = h('div', { class: 'mix-list' });
  const mixes = store.list('mix:').filter((m) => m.lang === id).sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

  const mixCard = (m) => {
    const n = m.cardIds?.length ? count({ mix: m.id }) : count(m.f || {});
    const href = m.cardIds?.length
      ? `#/review?${new URLSearchParams({ lang: id, practice: '1', from: 'study', mix: m.id })}`
      : practiceHref({ ...(m.f || {}), ...(m.f?.limit ? {} : { limit: '20' }) });
    const shownN = m.cardIds?.length ? n : Math.min(n, Number(m.f?.limit) || 20);
    return h('div', { class: 'mix-row' },
      h(n ? 'a' : 'div', { class: 'mix-row-main', href: n ? href : null, style: { textDecoration: 'none', color: 'inherit' } },
        h('b', { class: 'ellipsis' }, '★ ', m.name),
        h('span', { class: 'small muted ellipsis' }, mixSubtitle(store, m))),
      h('div', { class: 'mix-row-acts' },
        n ? h('a', { class: 'small', href, style: { fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap', marginRight: '4px' } }, `${plural(shownN, 'card')} →`)
          : h('span', { class: 'tiny muted' }, '0 cards'),
        m.cardIds?.length && h('a', { class: 'mix-act-btn', href: `#/l/${id}/study/pick?mix=${m.id}`, title: `Edit ${m.name}`, 'aria-label': `Edit ${m.name}` }, '✎'),
        h('button', {
          type: 'button', class: 'mix-act-btn', title: `Delete ${m.name}`, 'aria-label': `Delete ${m.name}`,
          onclick: () => undoToast(`Group “${m.name}” removed.`, store, () => store.remove(`mix:${m.id}`)),
        }, icon('close', 12))));
  };

  const drawMixes = () => {
    if (!mixes.length) return fill(mixesBox);
    const vis = showAllMixes ? mixes : mixes.slice(0, MIX_LIMIT);
    fill(mixesBox,
      vis.map(mixCard),
      mixes.length > MIX_LIMIT && h('button', {
        type: 'button', class: 'btn-small', style: { alignSelf: 'flex-start' },
        onclick: () => { showAllMixes = !showAllMixes; drawMixes(); },
      }, showAllMixes ? 'Show fewer' : `Show all ${mixes.length} saved groups`));
  };
  drawMixes();

  const lastSrc = q.sources(store, id).filter((x) => caps.some((c) => c.sourceId === x.id)).sort((a, b) => (b.touchedAt || b.createdAt || 0) - (a.touchedAt || a.createdAt || 0))[0];
  const ready = [
    lastSrc && { title: lastSrc.title, sub: 'Words you saved from it', f: { src: lastSrc.id } },
    { title: 'Hardest 20', sub: 'The ones you forget most', f: { hardest: '1' } },
    { title: 'Past mistakes', sub: 'Mistakes you’ve noted', f: { kind: 'fix' } },
    { title: 'Patterns', sub: 'Structures you’re practising', f: { kind: PATTERN_Q } },
    { title: 'New this week', sub: 'Added in the last 7 days', f: { recent: '7' } },
    !l.signed && { title: 'Conjugation', sub: 'Your verbs, active tenses', f: { kind: 'conj' } },
  ].filter(Boolean).map((r) => ({ ...r, n: count(r.f) }));

  const readyTile = (r) => h(r.n ? 'a' : 'div', { class: `ptile-v2${r.n ? '' : ' off'}`, href: r.n ? practiceHref({ ...r.f, limit: '20' }) : null },
    h('b', null, r.title),
    h('span', { class: 'small muted' }, r.sub),
    h('b', { class: 'small ptile-n' }, r.n ? `${plural(Math.min(r.n, 20), 'card')} →` : 'None yet'));

  const extraPractice = h('section', { class: 'stack', style: { gap: '12px' } },
    h('div', { class: 'row between' }, h('h2', null, 'Extra practice'), h('span', { class: 'ep-pill' }, 'Leaves your schedule alone')),
    mixesBox,
    ready.some((r) => r.n)
      ? h('div', { class: 'ptiles-v2' }, ready.filter((r) => r.n).map(readyTile))
      : h('section', { class: 'card pad-s' }, h('span', { class: 'small muted' }, 'Ready-made practice sessions appear here as your cards grow.')));

  // 3. Build your own (right column)
  const f = { src: new Set(), stage: new Set(), kind: new Set(), limit: '20', patterns: true };
  const asQuery = () => Object.fromEntries(Object.entries({
    src: [...f.src].join(','),
    stage: [...f.stage].join(','),
    kind: [...f.kind].join(','),
    patterns: f.patterns ? '' : '0',
    limit: f.limit,
  }).filter(([, v]) => v));

  const sources = q.sources(store, id).filter((x) => caps.some((c) => c.sourceId === x.id));
  const kinds = Object.entries(KIND_NAME).filter(([k]) => !k.startsWith('pattern-') && q.cards(store, id).some((c) => c.kind === k));
  let moreSources = false;

  const chipRow = (key, opts) => h('div', { class: 'chips' }, opts.map(([v, label]) => h('button', {
    type: 'button', class: `chip-p${f[key].has(v) ? ' on' : ''}`, 'aria-pressed': String(f[key].has(v)),
    onclick: (e) => {
      f[key].has(v) ? f[key].delete(v) : f[key].add(v);
      e.currentTarget.classList.toggle('on');
      e.currentTarget.setAttribute('aria-pressed', String(f[key].has(v)));
      update();
    },
  }, label)));

  const srcBox = h('div');
  const drawSources = () => {
    if (!sources.length) return fill(srcBox, h('span', { class: 'small muted' }, 'Save words from your Library to filter by source.'));
    const vis = moreSources ? sources : sources.slice(0, 3);
    const row = chipRow('src', vis.map((x) => [x.id, x.title]));
    if (sources.length > 3 && !moreSources) {
      row.append(h('button', { type: 'button', class: 'chip-p chip-more', onclick: () => { moreSources = true; drawSources(); } }, `+ ${sources.length - 3} more…`));
    }
    fill(srcBox, row);
  };
  drawSources();

  const howMany = h('div', { class: 'seg-even' }, [['10', '10'], ['20', '20'], ['50', '50'], ['9999', 'All']].map(([v, label]) => h('button', {
    type: 'button', class: `chip-p${f.limit === v ? ' on' : ''}`,
    onclick: (e) => {
      f.limit = v;
      howMany.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
      update();
    },
  }, label)));

  const patSwitch = !l.signed && h('label', { class: 'sw-row' },
    h('div', { class: 'stack', style: { gap: '2px' } },
      h('b', { class: 'small' }, 'Test patterns too'),
      h('span', { class: 'tiny muted' }, 'Include grammar structures like ', h('i', null, 'acabar de + infinitivo'))),
    h('span', { class: 'sw-toggle' },
      h('input', { type: 'checkbox', checked: true, onchange: (e) => { f.patterns = e.target.checked; update(); } }),
      h('span', { class: 'sw-track' })));

  const matchText = h('span', { class: 'small' });
  const startBtn = h('a', { class: 'btn-sky' }, 'Start →');
  const update = () => {
    const n = count(asQuery());
    const take = Math.min(n, Number(f.limit));
    fill(matchText, n ? [h('b', null, `${take} of ${totalCards}`), h('span', { class: 'muted' }, ' cards match')] : h('span', { class: 'muted' }, 'Nothing matches'));
    startBtn.textContent = n ? `Start ${take} ${take === 1 ? 'card' : 'cards'} →` : 'Start →';
    startBtn.href = n ? practiceHref(asQuery()) : null;
    startBtn.classList.toggle('off', !n);
  };

  const saveMix = () => {
    const defaultName = [...f.stage].map((k) => STAGE[k].name).concat([...f.kind].map((k) => KIND_NAME[k])).join(' · ') || 'My mix';
    const name = input({ value: defaultName, placeholder: 'A name' });
    const s = sheet(h('div', { class: 'stack' },
      h('div', { class: 'sheet-head' }, h('h2', null, 'Save this mix'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'It shows up under Extra practice, ready to start again.'),
      field('Name', name),
      h('button', {
        class: 'btn-coral full',
        onclick: () => {
          const mid = newId();
          store.put(`mix:${mid}`, { id: mid, lang: id, name: name.value.trim() || 'My mix', f: asQuery(), createdAt: Date.now() });
          s.close();
          toast('Saved under Extra practice.');
        },
      }, 'Save mix')), { label: 'Save this mix' });
  };

  const buildCard = h('section', { class: 'card pad stack build-v2' },
    h('div', null,
      h('h2', null, 'Build your own'),
      h('p', { class: 'small muted', style: { margin: '2px 0 0' } }, 'Filter your deck for an untimed practice run. Leave a row blank to include all.')),
    h('div', { class: 'stack s' },
      h('div', { class: 'row between' }, h('b', { class: 'small' }, 'From'), sources.length > 0 && h('span', { class: 'tiny muted' }, 'Recent sources')),
      srcBox),
    h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'Stage'), chipRow('stage', [1, 2, 3, 4].map((k) => [String(k), STAGE[k].name]))),
    kinds.length > 0 && h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'Card type'), chipRow('kind', kinds)),
    !l.signed && h('div', { class: 'stack s' },
      h('b', { class: 'small' }, 'Conjugation tenses'),
      tenseToggles(app, l)),
    patSwitch,
    h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'How many'), howMany),
    h('a', { class: 'pick-cta-row', href: `#/l/${id}/study/pick` },
      h('div', { class: 'stack', style: { gap: '2px' } },
        h('b', { class: 'small' }, 'Or hand-pick specific cards'),
        h('span', { class: 'tiny muted' }, 'Select individual cards and save them as a custom group')),
      h('b', { class: 'small', style: { whiteSpace: 'nowrap' } }, 'Pick cards →')),
    h('div', { class: 'build-foot' },
      matchText,
      h('div', { class: 'row', style: { gap: '8px' } },
        h('button', { type: 'button', class: 'btn-small', onclick: saveMix }, '★ Save mix'),
        startBtn)));
  update();

  return {
    el: screen({
      title: 'Study', wide: true,
      body: [reviewHero, h('div', { class: 'study-v2-grid' }, extraPractice, buildCard)],
      nav: langNav(id, 'study', () => addSheet(app, l)),
    }),
  };
}
