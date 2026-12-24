// Pick & Save Custom Cards: hand-pick individual cards from a language to save as a custom
// study group (stored as mix:<id> with cardIds: [...]), or edit an existing custom group.

import { h, fill, screen, langNav, smallButton, input, toast, plural, STAGE, langEn, sheet, icon } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { fold } from '../../model/text.js';
import { isResolved } from '../../model/mistakes.js';
import { addSheet } from './add.js';
import { KIND_NAME, PATTERN_Q } from './cards.js';

const lemmaOf = (c) => (c.wordKey ? c.wordKey.split(':').slice(2).join(':') : '');

function cardInfo(store, c, caps, words, pats, stages) {
  const lemma = lemmaOf(c);
  const w = words.get(c.wordKey);
  const p = c.patternKey ? pats.get(c.patternKey) : null;
  let front = c.front || lemma;
  let answer = c.back || w?.meaning || '';
  let kindLabel = c.patternKey ? 'Pattern' : (KIND_NAME[c.kind] || c.kind);
  if (c.kind === 'fix') {
    const m = q.mistakeOf(store, c);
    front = m?.wrong || 'a mistake';
    answer = m?.right || '';
    if (isResolved(m)) kindLabel += ' · resolved';
  } else if (p) {
    front = c.kind === 'pattern-produce' ? (p.meaning || p.name) : p.name;
    answer = c.kind === 'pattern-produce' ? p.name : (p.meaning || '');
  } else if (c.kind === 'conj') {
    front = `${lemma} · ${c.tense || 'conj'}`;
    answer = w?.meaning || 'conjugation';
  } else if (c.kind === 'cloze') {
    const cap = caps.get(c.captureId);
    front = c.front || (cap?.sentence && cap.span ? `${cap.sentence.slice(0, cap.span[0])}____${cap.sentence.slice(cap.span[1])}` : lemma);
    answer = c.back || w?.meaning || lemma;
  } else if (c.kind === 'produce' || c.kind === 'sign-produce') {
    front = c.front || w?.meaning || lemma;
    answer = c.back || lemma;
  }
  const stage = p ? p.stage : (stages.get(lemma) ?? 1);
  return { front, answer, lemma, stage, kindLabel };
}

export function pickCardsView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  if (!l) return { el: screen({ back: { href: '#/languages', label: 'Languages' }, body: h('p', null, 'Language not found.') }) };

  const existing = query.mix ? store.get(`mix:${query.mix}`) : null;
  const known = q.knownKeys(store, id);
  const all = q.cards(store, id).filter((c) => !q.isLegacyConj(c) && q.canPractise(store, c, known));
  const allCaps = q.captures(store, id);
  const caps = new Map(allCaps.map((c) => [c.id, c]));
  const words = new Map(q.words(store, id).map((w) => [w.key, w]));
  const pats = new Map(q.patterns(store, id).map((p) => [p.key, p]));
  const stages = q.stageMap(store, id);
  const srcById = new Map(q.sources(store, id).map((s) => [s.id, s]));
  const sources = q.sources(store, id).filter((s) => allCaps.some((c) => c.sourceId === s.id));
  const bySource = new Map();
  const wordSources = new Map();
  for (const c of allCaps) {
    if (!c.sourceId) continue;
    const wk = `word:${id}:${c.lemma}`;
    if (!bySource.has(c.sourceId)) bySource.set(c.sourceId, new Set());
    bySource.get(c.sourceId).add(wk);
    const title = srcById.get(c.sourceId)?.title;
    if (title) {
      if (!wordSources.has(wk)) wordSources.set(wk, new Set());
      wordSources.get(wk).add(title);
    }
  }

  const infoMap = new Map(all.map((c) => [c.id, cardInfo(store, c, caps, words, pats, stages)]));

  // Initial selection: from an existing mix, explicit ?ids=, or matching ?kind=/?src= from All Cards
  const selected = new Set();
  if (existing?.cardIds?.length) {
    for (const cid of existing.cardIds) if (infoMap.has(cid)) selected.add(cid);
  } else if (query.ids) {
    for (const cid of String(query.ids).split(',').filter(Boolean)) if (infoMap.has(cid)) selected.add(cid);
  } else if (query.kind || query.src) {
    const pre = q.practiceCards(store, id, { kind: query.kind, src: query.src, limit: 9999 });
    for (const c of pre) selected.add(c.id);
  }

  const st = { q: '', filter: 'all', limit: 60, moreSources: false };
  const nameInput = input({ value: existing?.name || '', placeholder: 'e.g. Valeria tricky verbs & patterns' });
  const searchInput = input({ class: 'inp search', type: 'search', placeholder: 'Search word, meaning, or source…' });
  const wide = () => matchMedia('(min-width: 900px)').matches;

  const listBox = h('div', { class: 'stack s' });
  const filtersBox = h('div', { class: 'chips' });
  const selectVisBtn = h('button', { type: 'button', class: 'btn-small' });
  const sideBox = h('section', { class: 'card pad stack pick-side' });
  const mobileBar = h('div', { class: 'pick-bar glass' });

  const filtered = () => {
    const qf = fold(st.q.trim());
    return all.filter((c) => {
      const info = infoMap.get(c.id);
      if (st.filter === 'selected' && !selected.has(c.id)) return false;
      if (st.filter === 'hardest' && (!q.isScheduled(c) || ((c.fsrs.lapses || 0) < 1 && (c.fsrs.difficulty || 0) < 6))) return false;
      if (st.filter === 'conj' && c.kind !== 'conj') return false;
      if (st.filter === 'patterns' && !c.patternKey) return false;
      if (st.filter.startsWith('src:')) {
        const sid = st.filter.slice(4);
        if (!bySource.get(sid)?.has(c.wordKey)) return false;
      }
      if (qf) {
        const srcTitles = c.wordKey ? [...(wordSources.get(c.wordKey) || [])] : [];
        const hay = [info.front, info.answer, info.lemma, info.kindLabel, ...srcTitles].map(fold);
        if (!hay.some((x) => x.includes(qf))) return false;
      }
      return true;
    });
  };

  function saveGroup(andStart, onDone) {
    if (!selected.size) return toast('Pick at least one card first.');
    const nm = nameInput.value.trim() || `Custom group (${selected.size})`;
    const mid = existing ? existing.id : newId();
    store.put(`mix:${mid}`, {
      id: mid,
      lang: id,
      name: nm,
      cardIds: [...selected],
      createdAt: existing?.createdAt || Date.now(),
      updatedAt: Date.now(),
    });
    onDone?.();
    if (andStart) {
      app.go(`#/review?${new URLSearchParams({ lang: id, practice: '1', from: 'study', mix: mid })}`);
    } else {
      toast(`Saved “${nm}” (${plural(selected.size, 'card')}).`);
      app.go(`#/l/${id}/study`);
    }
  }

  function openMobileSaveSheet() {
    const body = h('div', { class: 'stack' });
    let s;
    const drawSheet = () => {
      const ids = [...selected];
      const shownChips = ids.slice(0, 6);
      const extra = ids.length - shownChips.length;
      fill(body,
        h('div', { class: 'sheet-head' },
          h('h2', null, existing ? 'Edit custom group' : 'Save custom group'),
          h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
        h('label', { class: 'field' }, h('span', { class: 'field-l' }, 'Group name'), nameInput),
        h('div', { class: 'stack s' },
          h('div', { class: 'row between' },
            h('span', { class: 'field-l' }, `${plural(ids.length, 'card')} picked`),
            ids.length > 0 && h('button', { type: 'button', class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => { selected.clear(); draw(); drawSheet(); } }, 'Clear all')),
          ids.length
            ? h('div', { class: 'pick-chips' },
              shownChips.map((cid) => {
                const label = (infoMap.get(cid)?.front || cid).slice(0, 26);
                return h('span', { class: 'pick-chip' }, label, h('button', { type: 'button', 'aria-label': `Remove ${label}`, onclick: () => { selected.delete(cid); draw(); drawSheet(); } }, '×'));
              }),
              extra > 0 && h('span', { class: 'pick-chip more' }, `+${extra} more`))
            : h('span', { class: 'small muted' }, 'No cards picked yet.')),
        h('button', { type: 'button', class: 'btn-coral full', disabled: !ids.length || null, onclick: () => saveGroup(false, () => s.close()) }, existing ? 'Save changes & return to Study' : 'Save group & return to Study'),
        h('button', { type: 'button', class: 'btn-sky full', disabled: !ids.length || null, onclick: () => saveGroup(true, () => s.close()) }, `Save & start ${ids.length} ${ids.length === 1 ? 'card' : 'cards'} →`));
    };
    drawSheet();
    s = sheet(body, { label: 'Save custom group' });
  }

  function drawSide() {
    const ids = [...selected];
    const shownChips = ids.slice(0, 8);
    const extra = ids.length - shownChips.length;
    fill(mobileBar,
      h('span', { class: 'small' }, h('b', null, plural(ids.length, 'card')), ' picked'),
      h('div', { class: 'row', style: { gap: '8px' } },
        ids.length > 0 && h('button', { type: 'button', class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => { selected.clear(); draw(); } }, 'Clear'),
        h('button', { type: 'button', class: 'btn-coral', style: { height: '38px', padding: '0 16px', fontSize: '14px' }, disabled: !ids.length || null, onclick: openMobileSaveSheet }, existing ? 'Save changes →' : 'Save group →')));
    if (!wide()) return;
    fill(sideBox,
      h('div', { class: 'row between' },
        h('h2', null, existing ? 'Edit custom group' : 'Custom group'),
        h('span', { class: 'small muted' }, `${plural(ids.length, 'card')} picked`)),
      h('label', { class: 'field' }, h('span', { class: 'field-l' }, 'Group name'), nameInput),
      h('div', { class: 'stack s' },
        h('div', { class: 'row between' },
          h('span', { class: 'field-l' }, 'Selected cards'),
          ids.length > 0 && h('button', { type: 'button', class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => { selected.clear(); draw(); } }, 'Clear all')),
        ids.length
          ? h('div', { class: 'pick-chips' },
            shownChips.map((cid) => {
              const label = (infoMap.get(cid)?.front || cid).slice(0, 26);
              return h('span', { class: 'pick-chip' }, label, h('button', { type: 'button', 'aria-label': `Remove ${label}`, onclick: () => { selected.delete(cid); draw(); } }, '×'));
            }),
            extra > 0 && h('span', { class: 'pick-chip more' }, `+${extra} more`))
          : h('span', { class: 'small muted' }, 'Tap cards to add them to this group.')),
      h('p', { class: 'tiny muted', style: { margin: 0 } }, 'Saved groups appear at the top of Extra practice on Study so you can drill them anytime without affecting your schedule.'),
      h('button', { type: 'button', class: 'btn-coral full', disabled: !ids.length || null, onclick: () => saveGroup(false) }, existing ? 'Save changes & return to Study' : 'Save group & return to Study'),
      h('button', { type: 'button', class: 'btn-sky full', disabled: !ids.length || null, onclick: () => saveGroup(true) }, `Save & start ${ids.length} ${ids.length === 1 ? 'card' : 'cards'} →`));
  }

  function draw() {
    const matches = filtered();
    const shown = matches.slice(0, st.limit);
    const allVisPicked = shown.length > 0 && shown.every((c) => selected.has(c.id));
    selectVisBtn.textContent = allVisPicked ? `Unselect visible (${shown.length})` : `Select visible (${shown.length})`;
    selectVisBtn.onclick = () => {
      for (const c of shown) allVisPicked ? selected.delete(c.id) : selected.add(c.id);
      draw();
    };

    const visSources = st.moreSources ? sources : sources.slice(0, 2);
    const filterOpts = [
      ['all', `All · ${all.length}`],
      ['selected', `Selected · ${selected.size}`],
      ...visSources.map((s) => [`src:${s.id}`, s.title]),
      ['hardest', 'Hardest'],
      ...(!l.signed && all.some((c) => c.kind === 'conj') ? [['conj', 'Conjugation']] : []),
      ...(all.some((c) => c.patternKey) ? [['patterns', 'Patterns']] : []),
    ];
    fill(filtersBox,
      filterOpts.map(([k, label]) => h('button', {
        type: 'button', class: `chip-s${st.filter === k ? ' on' : ''}`,
        onclick: () => { st.filter = k; st.limit = 60; draw(); },
      }, label)),
      sources.length > 2 && !st.moreSources && h('button', {
        type: 'button', class: 'chip-s',
        onclick: () => { st.moreSources = true; draw(); },
      }, `+ ${sources.length - 2} more…`));

    const toggleCard = (cid) => { selected.has(cid) ? selected.delete(cid) : selected.add(cid); draw(); };
    const stagePill = (s) => h('span', { class: `stage-pill s${s}` }, STAGE[s]?.name || 'Seen');

    if (!shown.length) {
      fill(listBox, h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, 'No cards match this filter.'));
    } else if (wide()) {
      fill(listBox,
        h('div', { class: 'ctable-wrap' },
          h('table', { class: 'ctable' },
            h('thead', null, h('tr', null,
              h('th', { class: 'tcol' }, h('input', { type: 'checkbox', class: 'tick', 'aria-label': 'Select all visible', checked: allVisPicked || null, onchange: () => selectVisBtn.click() })),
              h('th', null, 'Front'), h('th', null, 'Meaning / Answer'), h('th', null, 'Type'), h('th', null, 'Stage'))),
            h('tbody', null, shown.map((c) => {
              const info = infoMap.get(c.id);
              const on = selected.has(c.id);
              return h('tr', { class: `crow${on ? ' pick-row-picked' : ''}`, onclick: () => toggleCard(c.id) },
                h('td', { class: 'tcol' }, h('input', { type: 'checkbox', class: 'tick', checked: on || null, onclick: (e) => e.stopPropagation(), onchange: () => toggleCard(c.id) })),
                h('td', { class: 'cfront' }, h('b', { class: 'ellipsis' }, info.front)),
                h('td', { class: 'small muted' }, h('span', { class: 'ellipsis', style: { display: 'block', maxWidth: '240px' } }, info.answer || '—')),
                h('td', { class: 'small' }, info.kindLabel),
                h('td', null, stagePill(info.stage)));
            })))),
        matches.length > shown.length && smallButton(`Show more (${matches.length - shown.length} left)`, { onclick: () => { st.limit += 80; draw(); }, style: { alignSelf: 'flex-start' } }));
    } else {
      fill(listBox,
        h('div', { class: 'crows' }, shown.map((c) => {
          const info = infoMap.get(c.id);
          const on = selected.has(c.id);
          return h('div', { class: `crow crow-m${on ? ' pick-row-picked' : ''}`, onclick: () => toggleCard(c.id) },
            h('label', { class: 'tick-hit', onclick: (e) => e.stopPropagation() },
              h('input', { type: 'checkbox', class: 'tick', checked: on || null, onchange: () => toggleCard(c.id) })),
            h('div', { class: 'crow-txt' },
              h('span', { class: 'crow-f' }, h('b', { class: 'ellipsis' }, info.front)),
              h('span', { class: 'tiny muted ellipsis' }, `${info.answer ? `${info.answer} · ` : ''}${info.kindLabel}`)),
            stagePill(info.stage));
        })),
        matches.length > shown.length && smallButton(`Show more (${matches.length - shown.length} left)`, { onclick: () => { st.limit += 80; draw(); } }));
    }
    drawSide();
  }

  searchInput.addEventListener('input', () => { st.q = searchInput.value; st.limit = 60; draw(); });
  draw();

  const mainPane = h('section', { class: 'card pad stack' },
    h('div', { class: 'row wrap', style: { gap: '10px' } }, h('div', { class: 'grow' }, searchInput), selectVisBtn),
    filtersBox,
    listBox);

  return {
    el: screen({
      back: { href: `#/l/${id}/study`, label: 'Back to Study' },
      wide: true,
      body: [
        h('div', { class: 'page-top' },
          h('div', null,
            h('h1', { class: 'title' }, wide() ? 'Pick cards for a custom group' : 'Pick custom cards'),
            !wide() && h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, `${plural(all.length, 'card')} in ${langEn(l)} · saved groups appear in Extra practice`)),
          wide() && h('span', { class: 'small muted' }, `${plural(all.length, 'card')} in ${langEn(l)}`)),
        h('div', { class: 'pick-grid' }, mainPane, sideBox),
        mobileBar,
      ],
      nav: langNav(id, 'study', () => addSheet(app, l)),
    }),
    update: () => {},
  };
}
