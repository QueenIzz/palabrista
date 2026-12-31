// C: the Words tab (a map of the frequency list colored by stage, or her own words), the word page,
// and adding a word by hand.

import { h, undoToast, fitText, liveSearch, fill, screen, langNav, roseButton, smallButton, sheet, field, input, textarea, icon, toast, plural, toggles, marked, STAGE, copyText } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { fold, tokenize, findPhrases } from '../../model/text.js';
import { usedInEntry } from '../../model/stages.js';
import { formatTime } from '../../model/transcript.js';
import { captureFromText, WORD_KINDS, wordExamples, defaultPracticeKinds } from '../../model/capture.js';
import { speakButton } from '../speech.js';
import { meaningsPrompt, parseMeanings } from '../../model/claude.js';
import { addSheet } from './add.js';
import { editCard, KIND_NAME, cardWhen } from './cards.js';
import { wordMistakes, mistakesOf, mistakeSheet, gotIt, bringBack, resolvedPill, alsoRight } from './mistakes.js';
import { isResolved } from '../../model/mistakes.js';
import { verbSection } from './conjugation.js';
import { patternSheet, patternsSection } from './patterns.js';
import { lookupUrl, lastMake, rememberMake } from './library.js';
import { matchFromName, PATTERN_Q } from '../../model/patterns.js';
import { findOverlapCandidates } from '../../model/synonyms.js';
import * as feel from '../feel.js';

/** Estimated share of running text she knows, from the list's ranks (Zipf: a word's share ∝ 1/rank). */
export function coverage(list, stageOf, minStage = 2) {
  let known = 0;
  let all = 0;
  list.forEach((w, i) => {
    const share = 1 / (i + 1);
    all += share;
    if ((stageOf(w) ?? 0) >= minStage) known += share;
  });
  return all ? known / all : 0;
}

const wideScreen = () => matchMedia('(min-width: 900px)').matches;

/**
 * Words: the list of her words (search, stages, sort, source) and, on a wide screen, the chosen
 * word beside it. On a phone a word opens its own page. How much of everyday speech she knows
 * (the map and the bands) lives on Goals.
 */
export function wordsView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const ws = q.words(store, id);
  const pats = l.signed ? [] : q.patterns(store, id);
  const mks = mistakesOf(store, id);
  const fixCards = new Map(q.cards(store, id).filter((c) => c.kind === 'fix').map((c) => [c.mistakeId, c]));
  const lem = q.listLemma(store, id);
  const freq = q.frequencyList(store, id)?.words || [];
  const unitName = l.signed ? 'signs' : 'words';
  const counts = q.stageCounts(store, id);
  const stageQ = query.stage || '';
  const special = ['patterns', 'mistakes', 'slipping', 'paused'].includes(stageQ) ? stageQ : null;
  const filter = !special && stageQ !== '' ? Number(stageQ) : null;
  const search = query.q || '';
  const wide = wideScreen();

  // Mistakes have no schedule, so they are never slipping or paused: "Got it" is what retires one.
  const isSlipping = (cs) => (cs || []).some((c) => q.isScheduled(c) && !c.suspended && (c.fsrs?.lapses || 0) >= 4);
  const isPaused = (cs) => (cs || []).some((c) => q.isScheduled(c) && c.suspended);
  const slipCount = ws.filter((w) => isSlipping(w.cards)).length + pats.filter((p) => isSlipping(p.cards)).length;
  const pausedCount = ws.filter((w) => isPaused(w.cards)).length + pats.filter((p) => isPaused(p.cards)).length;

  const sort = query.sort || (freq.length ? 'freq' : 'added');
  const src = query.src || '';
  const params = (patch) => new URLSearchParams(Object.entries({ stage: special || (filter ?? ''), q: search, sort: query.sort || '', src, w: query.w || '', p: query.p || '', m: query.m || '', ...patch }).filter(([, v]) => v !== '' && v != null));
  const goList = (patch) => app.go(`#/l/${id}/words?${params({ w: '', p: '', m: '', ...patch })}`);
  const rank = new Map(freq.map((w, i) => [lem(w), i]));
  const fromSrc = src ? new Set(q.captures(store, id).filter((c) => c.sourceId === src).map((c) => c.lemma)) : null;
  const nextDue = (w) => Math.min(...w.cards.filter((c) => !c.suspended && q.isScheduled(c) && !q.isCardResting(store, c) && c.fsrs.state !== 'new').map((c) => c.fsrs.due), Infinity);
  const sorters = {
    added: (a, b) => b.createdAt - a.createdAt,
    freq: (a, b) => (rank.get(a.lemma) ?? 1e9) - (rank.get(b.lemma) ?? 1e9) || b.createdAt - a.createdAt,
    stage: (a, b) => b.stage - a.stage || b.createdAt - a.createdAt,
    due: (a, b) => nextDue(a) - nextDue(b),
    az: (a, b) => a.lemma.localeCompare(b.lemma, l.code || 'es'),
  };
  const qf = fold(search);
  const matching = (special === 'patterns' || special === 'mistakes') ? [] : ws
    .filter((w) => {
      if (special === 'slipping' && !isSlipping(w.cards)) return false;
      if (special === 'paused' && !isPaused(w.cards)) return false;
      if (filter != null && w.stage !== filter) return false;
      if (fromSrc && !fromSrc.has(w.lemma)) return false;
      if (search && !w.lemma.includes(qf) && !(w.meaning || '').toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    })
    .sort(sorters[sort] || sorters.added);
  const matchingPats = (special === 'patterns' || special === 'slipping' || special === 'paused' || (!special && filter == null && !src))
    ? pats.filter((p) => {
      if (special === 'slipping' && !isSlipping(p.cards)) return false;
      if (special === 'paused' && !isPaused(p.cards)) return false;
      if (search && !fold(p.name).includes(qf) && !fold(p.meaning || '').includes(qf)) return false;
      return true;
    })
    : [];
  const matchingMks = special === 'mistakes'
    ? mks.filter((m) => !search || [m.wrong, m.right, m.why, m.lemma].some((x) => fold(x || '').includes(qf)))
    : [];

  const list = matching.slice(0, Number(query.n) || 200);
  const chosenMk = wide ? (matchingMks.find((m) => m.id === query.m) || (special === 'mistakes' ? matchingMks[0] : null)) : null;
  const chosenPat = wide && !chosenMk ? (matchingPats.find((p) => p.id === query.p) || (special === 'patterns' ? matchingPats[0] : null)) : null;
  const chosen = wide && !chosenMk && !chosenPat ? (list.find((w) => w.lemma === query.w) || ws.find((w) => w.lemma === query.w) || list[0]) : null;
  const wordHref = (w) => (wide ? `#/l/${id}/words?${params({ p: '', m: '', w: w.lemma })}` : `#/l/${id}/word/${encodeURIComponent(w.lemma)}`);
  let openSheet;

  // Bulk select mode (quiet "Select" toggle)
  let selecting = false;
  const selKeys = new Set(); // 'w:<lemma>' | 'p:<id>' | 'm:<id>'
  const cardsOfSel = () => {
    const out = [];
    for (const k of selKeys) {
      if (k.startsWith('w:')) { const w = ws.find((x) => x.lemma === k.slice(2)); if (w) out.push(...w.cards.filter((c) => c.kind !== 'fix')); }
      else if (k.startsWith('p:')) { const p = pats.find((x) => x.id === k.slice(2)); if (p) out.push(...(p.cards || [])); }
      else if (k.startsWith('m:')) { const c = fixCards.get(k.slice(2)); if (c) out.push(c); }
    }
    return out;
  };

  const searchBox = liveSearch(input({ class: 'inp search', placeholder: `Search ${unitName}${!l.signed ? ', patterns' : ''} or meanings`, value: search, type: 'search' }), 'words', (v) => { history.replaceState(null, '', `#/l/${id}/words?${params({ w: '', p: '', m: '', q: v })}`); app.rerender(); });
  const sel = (opts, value, key, label) => h('label', { class: 'mini-sel' }, h('span', null, label, ' '),
    h('select', { 'aria-label': label, onchange: (e) => goList({ [key]: e.target.value }) }, opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t))));
  const sources = q.sources(store, id);
  const chips = [
    ['', `All ${(ws.length + pats.length).toLocaleString()}`],
    ...STAGE.slice(1).map((st, i) => [String(i + 1), `${st.name} ${counts[i + 1].toLocaleString()}`]).filter(([k], i) => i < 4 || counts[5]),
    ...(!l.signed ? [['patterns', `Patterns ${pats.length}`]] : []),
    ['mistakes', `Mistakes ${mks.length}`],
    ...(slipCount > 0 ? [['slipping', `⚑ Keep slipping ${slipCount}`]] : []),
    ...(pausedCount > 0 ? [['paused', [icon('pause', 12), ` Paused ${pausedCount}`]]] : []),
  ];

  const selBar = h('div', { class: 'words-selbar', hidden: true });
  const rowsHost = h('div', { class: 'wrows' });
  const selectBtn = h('button', { type: 'button', class: 'btn-small', onclick: () => { selecting = !selecting; if (!selecting) selKeys.clear(); drawList(); } }, 'Select');

  const drawSelBar = () => {
    selBar.hidden = !selecting;
    if (!selecting) return;
    const cs = cardsOfSel();
    const sched = cs.filter(q.isScheduled); // pausing or starting over means nothing for a mistake
    const n = selKeys.size;
    const allPaused = sched.length > 0 && sched.every((c) => c.suspended);
    fill(selBar,
      h('span', { class: 'small' }, n ? [h('b', null, `${n}`), ' picked'] : h('span', { class: 'muted' }, 'Tap items to pick')),
      n > 0 && h('div', { class: 'row wrap', style: { gap: '6px' } },
        sched.length > 0 && smallButton(allPaused ? 'Resume' : 'Pause', {
          onclick: () => { q.patchCards(store, sched, () => ({ suspended: !allPaused, pausedByDrill: false })); toast(allPaused ? 'Resumed.' : 'Paused.'); selKeys.clear(); selecting = false; app.rerender(); },
        }),
        sched.length > 0 && smallButton('Start over', {
          onclick: () => { undoToast(`${plural(sched.length, 'card')} reset to new.`, store, () => q.resetCards(store, sched)); selKeys.clear(); selecting = false; app.rerender(); },
        }),
        cs.length > 0 && smallButton('Save study group…', {
          onclick: () => app.go(`#/l/${id}/study/pick?${new URLSearchParams({ ids: cs.map((c) => c.id).join(',') })}`),
        }),
        smallButton('Delete', {
          onclick: () => {
            const keys = [...selKeys];
            undoToast(`${plural(keys.length, 'item')} deleted.`, store, () => {
              for (const k of keys) {
                if (k.startsWith('w:')) {
                  q.deleteWord(store, id, k.slice(2));
                } else if (k.startsWith('p:')) {
                  const p = pats.find((x) => x.id === k.slice(2));
                  (p?.cards || []).forEach((c) => store.remove(`card:${c.id}`));
                  if (p) store.remove(p.key);
                } else if (k.startsWith('m:')) {
                  const mid = k.slice(2);
                  store.remove(`mistake:${mid}`);
                  const c = fixCards.get(mid);
                  if (c) store.remove(`card:${c.id}`);
                }
              }
            });
            selKeys.clear();
            selecting = false;
            app.rerender();
          },
        })),
      h('button', { type: 'button', class: 'btn-link small', style: { marginLeft: 'auto', color: 'var(--muted)' }, onclick: () => { selKeys.clear(); selecting = false; drawList(); } }, 'Done'));
  };

  const toggleSel = (k) => { selKeys.has(k) ? selKeys.delete(k) : selKeys.add(k); drawList(); };
  const tickBox = (k) => selecting && h('input', { type: 'checkbox', class: 'tick', checked: selKeys.has(k) || null, onclick: (e) => e.stopPropagation(), onchange: () => toggleSel(k) });

  const drawList = () => {
    selectBtn.className = `btn-small${selecting ? ' solid' : ''}`;
    selectBtn.textContent = selecting ? 'Done' : 'Select';
    drawSelBar();

    const patRows = matchingPats.map((p) => {
      const k = `p:${p.id}`;
      const active = !selecting && chosenPat && p.id === chosenPat.id;
      const picked = selecting && selKeys.has(k);
      return h('button', {
        type: 'button',
        class: `wrow${active ? ' on' : ''}${picked ? ' pick-row-picked' : ''}`,
        style: { border: 'none', background: active ? 'var(--sky3)' : picked ? '#EEF7FA' : 'none', width: '100%', textAlign: 'left' },
        onclick: () => {
          if (selecting) return toggleSel(k);
          if (wide) app.go(`#/l/${id}/words?${params({ w: '', m: '', p: p.id })}`);
          else { openSheet = sheet(patternDetailBody(app, l, p, () => openSheet.close()), { label: p.name }); }
        },
      },
        tickBox(k),
        h('span', { class: 'dot', style: { background: (STAGE[p.stage] || STAGE[1]).bg, boxShadow: `inset 0 0 0 1px ${(STAGE[p.stage] || STAGE[1]).bd}` } }),
        h('span', { class: 'wrow-txt' },
          h('b', { class: 'wrow-w ellipsis' }, isSlipping(p.cards) ? '⚑ ' : '', isPaused(p.cards) ? [icon('pause', 12), ' '] : '', p.name),
          h('span', { class: 'wrow-m small muted ellipsis' }, p.meaning || '—')),
        h('span', { class: 'pattern-pill' }, 'Pattern'));
    });

    const mkRows = matchingMks.map((m) => {
      const k = `m:${m.id}`;
      const active = !selecting && chosenMk && m.id === chosenMk.id;
      const picked = selecting && selKeys.has(k);
      const resolved = isResolved(m);
      return h('button', {
        type: 'button',
        class: `wrow${active ? ' on' : ''}${picked ? ' pick-row-picked' : ''}${resolved ? ' is-resolved' : ''}`,
        style: { border: 'none', background: active ? 'var(--sky3)' : picked ? '#EEF7FA' : 'none', width: '100%', textAlign: 'left' },
        onclick: () => {
          if (selecting) return toggleSel(k);
          if (wide) app.go(`#/l/${id}/words?${params({ w: '', p: '', m: m.id })}`);
          else mistakeSheet(app, l, m);
        },
      },
        tickBox(k),
        h('span', { class: 'wrow-txt' },
          h('b', { class: 'wrow-w ellipsis' }, m.right),
          h('span', { class: 'wrow-m small muted ellipsis' }, `Not: ${m.wrong}`)),
        resolved ? resolvedPill() : h('span', { class: 'mistake-pill' }, 'Mistake'));
    });

    const wordRows = list.map((w) => {
      const k = `w:${w.lemma}`;
      const active = !selecting && chosen && w.lemma === chosen.lemma;
      const picked = selecting && selKeys.has(k);
      return h(selecting ? 'button' : 'a', {
        type: selecting ? 'button' : null,
        class: `wrow${active ? ' on' : ''}${picked ? ' pick-row-picked' : ''}`,
        href: selecting ? null : wordHref(w),
        style: selecting ? { border: 'none', background: picked ? '#EEF7FA' : 'none', width: '100%', textAlign: 'left' } : null,
        onclick: selecting ? () => toggleSel(k) : null,
        'data-lemma': w.lemma,
      },
        tickBox(k),
        h('span', { class: 'dot', style: { background: STAGE[w.stage].bg, boxShadow: `inset 0 0 0 1px ${STAGE[w.stage].bd}` } }),
        h('span', { class: 'wrow-txt' },
          h('b', { class: 'wrow-w ellipsis' }, isSlipping(w.cards) ? '⚑ ' : '', isPaused(w.cards) ? [icon('pause', 12), ' '] : '', l.signed ? w.lemma.toUpperCase() : w.lemma),
          h('span', { class: 'wrow-m small muted ellipsis' }, w.meaning || '—')),
        h('span', { class: 'tiny muted wrow-r' }, rank.has(w.lemma) ? `#${(rank.get(w.lemma) + 1).toLocaleString()}` : /\s/.test(w.lemma) ? 'phrase' : '—'));
    });

    const combined = special === 'mistakes' ? mkRows : special === 'patterns' ? patRows : [...patRows, ...mkRows, ...wordRows];
    const startersEl = special === 'patterns' && !l.signed ? h('div', { style: { marginTop: '10px' } }, patternsSection(app, l, { startersOnly: true })) : null;
    fill(rowsHost, combined.length ? combined
      : h('p', { class: 'muted small', style: { margin: '4px 0' } },
        special === 'mistakes' ? 'No mistakes noted yet. Tap “+ Note a mistake” whenever you catch one.'
          : special === 'patterns' ? 'No patterns saved yet. Add one above, or pick from the common patterns below.'
            : ws.length ? 'Nothing matches.' : `No ${unitName} yet. Save some from your Library, or Add → A word or pattern.`),
      startersEl);
  };
  drawList();

  const backToTop = () => {
    if (wide) rowsHost.scrollTo({ top: 0, behavior: 'smooth' });
    else scrollTo({ top: 0, behavior: 'smooth' });
  };
  const topFab = h('button', {
    type: 'button', class: 'back-top glass', 'aria-label': 'Back to top', hidden: true,
    onclick: backToTop,
  }, icon('arrowUp', 15), h('span', null, 'Top'));
  const syncTopBtn = () => {
    const y = wide ? rowsHost.scrollTop : scrollY;
    topFab.hidden = y < 340;
  };
  if (wide) rowsHost.addEventListener('scroll', syncTopBtn, { passive: true });
  else addEventListener('scroll', syncTopBtn, { passive: true });

  const activeStageKey = special || (filter == null ? '' : String(filter));
  const listPane = h('section', { class: 'card pad stack words-list' },
    h('div', { class: 'row', style: { gap: '8px' } },
      h('div', { class: 'grow' }, searchBox),
      (ws.length + pats.length + mks.length) > 0 && selectBtn,
      wide && smallButton(special === 'mistakes' ? '+ Note a mistake' : l.signed ? '+ Add a sign' : '+ Add',
        special === 'mistakes' ? { onclick: () => mistakeSheet(app, l) } : { href: `#/l/${id}/word-new${special === 'patterns' ? '?mode=pattern' : ''}` })),
    h('div', { class: 'chips' }, chips.map(([k, label]) => h('button', { class: `chip-s${activeStageKey === k ? ' on' : ''}`, onclick: () => goList({ stage: k }) }, label))),
    selBar,
    !special && h('div', { class: 'row between wrap', style: { gap: '6px' } },
      sel([...(freq.length ? [['freq', 'most common first']] : []), ['added', 'newest first'], ['stage', 'furthest along'], ['due', 'due soonest'], ['az', 'A–Z']], sort, 'sort', 'Sort:'),
      sources.length > 0 && sel([['', 'any source'], ...sources.map((x) => [x.id, x.title])], src, 'src', 'From:')),
    rowsHost,
    special === 'mistakes' && !wide && smallButton('+ Note a mistake', { onclick: () => mistakeSheet(app, l), style: { alignSelf: 'flex-start' } }),
    (matching.length > list.length || list.length > 30) && h('div', { class: 'row between wrap', style: { gap: '8px' } },
      matching.length > list.length && smallButton(`Show more (${matching.length - list.length})`, { class: 'btn-small grow', style: { justifyContent: 'center' }, onclick: () => goList({ n: String(list.length + 200) }) }),
      list.length > 30 && smallButton('↑ Back to top', { class: 'btn-small plain', onclick: backToTop })),
    wide && list.length > 1 && !special && !selecting && h('span', { class: 'tiny muted' }, '↑ ↓ to move · Enter to open'));

  // ↑ ↓ move through the list on a wide screen.
  const onKey = (e) => {
    if (!wide || !chosen || selecting || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.querySelector('.sheet-wrap')) return;
    const i = list.findIndex((w) => w.lemma === chosen.lemma);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const nx = list[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (!nx) return;
      e.preventDefault();
      history.replaceState(null, '', `#/l/${id}/words?${params({ p: '', m: '', w: nx.lemma })}`);
      app.rerender();
    } else if (e.key === 'Enter') app.go(`#/l/${id}/word/${encodeURIComponent(chosen.lemma)}?full=1`);
  };
  addEventListener('keydown', onKey);
  if (wide && (chosen || chosenPat || chosenMk)) requestAnimationFrame(() => document.querySelector('.wrow.on')?.scrollIntoView({ block: 'nearest' }));

  const rightPane = chosenMk
    ? h('section', { class: 'card pad stack word-pane' }, mistakeDetailBody(app, l, chosenMk, fixCards.get(chosenMk.id)))
    : chosenPat
      ? h('section', { class: 'card pad stack word-pane' }, patternDetailBody(app, l, chosenPat))
      : chosen
        ? wordPane(app, l, chosen)
        : special === 'mistakes'
          ? h('section', { class: 'card pad muted' }, 'Pick a mistake on the left, or note a new one.')
          : special === 'patterns' && !l.signed
            ? h('section', { class: 'card pad muted' }, 'Pick a pattern on the left, or add one from Common patterns.')
            : h('section', { class: 'card pad muted' }, `Pick a ${unitName.slice(0, -1)} on the left.`);

  return {
    el: screen({
      wide: true,
      body: [
        !wide && h('p', { class: 'kicker' }, h('b', null, ws.length.toLocaleString()), ` ${unitName}`, pats.length ? [' · ', h('b', null, pats.length), ` ${pats.length === 1 ? 'pattern' : 'patterns'}`] : '', ' · ', h('b', null, (counts[4] + counts[5]).toLocaleString()), ' you use or know'),
        h('div', { class: 'row between lib-head' },
          h('h1', { class: 'title' }, l.signed ? 'Signs' : 'Words'),
          h('div', { class: 'row', style: { gap: '8px', flex: 'none' } },
            freq.length > 0 && h('a', { class: 'btn-ghost glass', style: wide ? { height: '42px', padding: '0 16px', fontSize: '14px', whiteSpace: 'nowrap', flex: 'none' } : { height: '38px', padding: '0 12px', fontSize: '13px', whiteSpace: 'nowrap', flex: 'none' }, href: `#/l/${id}/common` }, wide ? `Sort common ${unitName} →` : `Common ${unitName} →`),
            !wide && h('a', { class: 'round add-round', href: `#/l/${id}/word-new${special === 'patterns' ? '?mode=pattern' : ''}`, 'aria-label': l.signed ? 'Add a sign' : 'Add a word or pattern' }, icon('plus', 20)))),
        wide ? h('div', { class: 'words-split' }, listPane, rightPane) : listPane,
        topFab,
      ],
      nav: langNav(id, 'words', () => addSheet(app, l)),
    }),
    destroy: () => {
      removeEventListener('keydown', onKey);
      if (wide) rowsHost.removeEventListener('scroll', syncTopBtn);
      else removeEventListener('scroll', syncTopBtn);
    },
  };
}

/** Detail pane for a mistake clicked in Words › Mistakes. */
function mistakeDetailBody(app, l, m, card) {
  const { store } = app;
  const resolved = isResolved(m);
  const toPractise = q.activeFixCards(store, l.id).length;
  return h('div', { class: 'stack', style: { gap: '14px' } },
    h('div', { class: 'row', style: { gap: '6px' } }, h('span', { class: 'mistake-pill' }, 'Mistake'), resolved && resolvedPill()),
    h('div', { class: 'stack s' },
      h('span', { class: 'tiny muted' }, 'What you said'),
      h('p', { style: { margin: 0, fontSize: '18px', color: 'var(--muted)' } }, h('s', null, m.wrong))),
    h('div', { class: 'stack s' },
      h('span', { class: 'tiny muted' }, 'The fix'),
      h('h2', { style: { fontSize: '24px', lineHeight: '1.25' } }, m.right),
      alsoRight(m)),
    m.why && h('div', { class: 'ctx' }, h('span', { class: 'small' }, m.why)),
    m.lemma && h('span', { class: 'small muted' }, 'Word: ', h('a', { href: `#/l/${l.id}/words?w=${encodeURIComponent(m.lemma)}`, style: { fontWeight: 700 } }, m.lemma)),
    !toPractise && h('span', { class: 'small muted' }, 'Nothing left to practise: every mistake here is resolved.'),
    h('div', { class: 'row wrap', style: { gap: '8px' } },
      toPractise > 0 && h('a', { class: 'btn-sky', style: { height: '38px', padding: '0 14px', fontSize: '13px' }, href: `#/review?${new URLSearchParams({ lang: l.id, practice: '1', from: 'words', kind: 'fix' })}` }, 'Practice mistakes →'),
      resolved
        ? smallButton('Bring back', { onclick: () => bringBack(store, m) })
        : smallButton('Got it', { title: 'Retire this mistake: no more diario hints or practice', onclick: () => gotIt(store, m) }),
      smallButton('Edit mistake', { onclick: () => mistakeSheet(app, l, m) }),
      !l.signed && smallButton('Practice as pattern', { class: 'btn-small plain', onclick: () => patternSheet(app, l, null, { sentence: m.right }) }),
      h('button', {
        class: 'btn-link small', style: { marginLeft: 'auto', color: 'var(--muted)' },
        onclick: () => {
          undoToast('Mistake and its card deleted.', store, () => {
            store.remove(`mistake:${m.id}`);
            if (card) store.remove(`card:${card.id}`);
          });
          app.go(`#/l/${l.id}/words?stage=mistakes`);
        },
      }, 'Delete mistake')));
}

/** Detail pane / sheet content for a grammar pattern clicked in Words. */
function patternDetailBody(app, l, p, close) {
  const { store } = app;
  const stage = p.stage || 1;
  const ladder = h('div', { class: 'ladder' }, [1, 2, 3, 4].map((i) => h('div', { class: 'stack', style: { gap: '4px' } },
    h('div', { class: `bar${i < stage ? ' past' : i === stage ? ' now' : ''}` }),
    h('span', { class: i === stage ? 'now' : '' }, STAGE[i].name))));
  return h('div', { class: 'stack', style: { gap: '14px' } },
    h('div', { class: 'row between' },
      h('div', { class: 'stack', style: { gap: '4px', minWidth: 0 } },
        h('span', { class: 'pattern-pill', style: { alignSelf: 'flex-start' } }, 'Pattern'),
        h('h2', { style: { fontSize: '28px', lineHeight: '1.15' } }, p.name),
        p.meaning && h('span', { class: 'muted' }, p.meaning)),
      close && h('button', { class: 'x', 'aria-label': 'Close', onclick: close }, icon('close', 16))),
    ladder,
    p.hint && h('p', { class: 'small', style: { margin: 0 } }, h('b', null, 'Note: '), p.hint),
    p.examples?.length > 0 && h('div', { class: 'stack s' },
      h('h3', null, 'Examples'),
      p.examples.map((e) => h('div', { class: 'ctx' },
        h('span', { style: { fontStyle: 'italic' } }, '“', e.text, '”'),
        e.en && h('span', { class: 'small muted' }, e.en)))),
    h('div', { class: 'stack s' },
      h('h3', null, `Cards · ${(p.cards || []).length}`),
      (p.cards || []).map((c) => h('div', { class: 'row between small', style: { padding: '6px 0', borderTop: '1px solid var(--line)' } },
        h('b', null, KIND_NAME[c.kind] || c.kind),
        h('span', { class: 'muted' }, cardWhen(store, c))))),
    h('div', { class: 'row wrap', style: { gap: '8px' } },
      h('a', { class: 'btn-sky', style: { height: '38px', padding: '0 14px', fontSize: '13px' }, href: `#/review?${new URLSearchParams({ lang: l.id, practice: '1', from: 'words', kind: PATTERN_Q })}` }, 'Practice patterns →'),
      smallButton('Edit pattern', { onclick: () => { close?.(); patternSheet(app, l, p, { onSaved: () => app.rerender() }); } }),
      h('button', {
        class: 'btn-link small', style: { marginLeft: 'auto', color: 'var(--muted)' },
        onclick: () => {
          close?.();
          undoToast(`Pattern “${p.name}” deleted.`, store, () => {
            (p.cards || []).forEach((c) => store.remove(`card:${c.id}`));
            store.remove(p.key);
          });
          app.go(`#/l/${l.id}/words?stage=patterns`);
        },
      }, 'Delete pattern')));
}

/** How much of everyday speech she knows: the map of the list, holes up top, and the bands. On Goals. */
export function everydayCards(app, l) {
  const { store } = app;
  const id = l.id;
  const freqList = q.frequencyList(store, id);
  const freq = freqList?.words || [];
  if (!freq.length) return null;
  const ws = q.words(store, id);
  const stages = q.stageMap(store, id);
  const lem = q.listLemma(store, id);
  const unitName = l.signed ? 'signs' : 'words';
  const stageAt = freq.map((w) => stages.get(lem(w)) ?? null);
  const month = Date.now() - 30 * 864e5;
  const filled = ws.filter((w) => w.stage >= 2 && !w.knownAt && (w.createdAt || 0) >= month).length;
  const carded = new Set(ws.filter((w) => w.cards?.some(q.isScheduled)).map((w) => w.lemma));
  const holes = freq.slice(0, Math.min(2000, freq.length)).filter((w, i) => (stageAt[i] ?? 0) < 2 && !carded.has(lem(w)));
  return [
    fieldCard(app, l, freq, stageAt, lem, unitName, freqList, carded),
    h('div', { class: 'grid2' },
      h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'Filled in this month'), h('span', null, h('b', null, `+${filled}`), ` ${unitName}`)),
      holes.length
        ? h('button', { class: 'card s pad-s stack s', style: { border: 'none', textAlign: 'left' }, onclick: () => learnSheet(app, l, holes, lem) },
          h('span', { class: 'small muted' }, `Holes in the top ${Math.min(2000, freq.length).toLocaleString()}`), h('span', null, h('b', null, holes.length), ` common ${unitName} you skip`), h('b', { class: 'small' }, 'Learn or mark known →'))
        : h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'Holes up top'), h('span', null, 'None. The common ones are all yours.'))),
    bandsCard(app, l, freq, stageAt, unitName, lem, carded),
  ];
}

const EMPTY = '#EEF3F5';
const ROSE = '#EE9786';

/** B: every word of the frequency list as one cell, most common at the top left, colored by stage. Tap for the words. */
function fieldCard(app, l, freq, stageAt, lem, unitName, freqList, carded) {
  const id = l.id;
  const cols = freq.length > 4000 ? 100 : 50;
  const rows = Math.ceil(freq.length / cols);
  const CELL = 10;
  const GAP = 2;
  const per = 4; // a tap shows the 4 words around that cell
  const canvas = h('canvas', { width: cols * CELL, height: rows * CELL, class: 'field', 'aria-label': `Your ${unitName}, most common first. Tap to see them.` });
  let picked = -1;
  const draw = () => {
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < freq.length; i++) {
      const s = stageAt[i];
      g.fillStyle = s == null || s === 0 ? EMPTY : STAGE[s].bg;
      g.fillRect((i % cols) * CELL, Math.floor(i / cols) * CELL, CELL - GAP, CELL - GAP);
    }
    if (picked >= 0) {
      g.strokeStyle = ROSE;
      g.lineWidth = 3;
      for (let i = picked; i < Math.min(picked + per, freq.length); i++) g.strokeRect((i % cols) * CELL - 1, Math.floor(i / cols) * CELL - 1, CELL, CELL);
    }
  };
  const detail = h('div', { class: 'small', style: { minHeight: '20px' } }, `Tap anywhere to see its ${unitName}.`);
  // The gaps in the tapped row (one row = `cols` words): the same sheet as the holes card.
  const rowGaps = (i) => {
    const from = i - (i % cols);
    return freq.slice(from, from + cols).filter((w, k) => (stageAt[from + k] ?? 0) < 2 && !carded.has(lem(w)));
  };
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    const col = Math.min(cols - 1, Math.floor(((e.clientX - r.left) / r.width) * cols));
    const row = Math.min(rows - 1, Math.floor(((e.clientY - r.top) / r.height) * rows));
    const i = row * cols + col;
    if (i >= freq.length) return;
    picked = i - (i % per);
    draw();
    const group = freq.slice(picked, picked + per);
    fill(detail, h('b', null, `#${(picked + 1).toLocaleString()}–${(picked + group.length).toLocaleString()} `),
      ...group.flatMap((w, k) => {
        const st = stageAt[picked + k];
        return [k ? ' · ' : '', h('a', { href: `#/l/${id}/word/${encodeURIComponent(lem(w))}`, style: { fontWeight: (st ?? 0) >= 2 ? 800 : 400 } }, l.signed ? w.toUpperCase() : w)];
      }),
      (() => {
        const gaps = rowGaps(i);
        const from = i - (i % cols);
        return gaps.length ? [' ', h('button', { class: 'btn-link', onclick: () => learnSheet(app, l, gaps, lem, `${unitName[0].toUpperCase()}${unitName.slice(1)} ${(from + 1).toLocaleString()}–${(from + cols).toLocaleString()}`) }, `Learn the ${gaps.length} you skip in this row →`)] : '';
      })());
  });
  requestAnimationFrame(draw);
  draw();
  const marks = [0, 0.25, 0.5, 0.75, 1].map((f) => { const n = Math.round(f * freq.length); return n < 1000 ? String(Math.max(1, n)) : `${+(n / 1000).toFixed(1)}k`; });
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'row between' }, h('h2', null, `All ${freq.length.toLocaleString()}`), h('span', { class: 'small muted' }, `1 square = 1 ${unitName.slice(0, -1)}`)),
    h('div', { class: 'row', style: { gap: '8px', alignItems: 'stretch' } },
      h('div', { class: 'field-axis tiny muted' }, marks.map((m) => h('span', null, m))),
      h('div', { class: 'grow' }, canvas)),
    detail,
    legend(),
    h('span', { class: 'tiny muted' }, freqList.name, ' · ', freqList.credit));
}

/** Each word's next step up the ladder, with the one tap that takes it. */
function nextStep(app, l, w) {
  const { store } = app;
  const id = l.id;
  const has = (k) => w.cards.some((c) => c.kind === k && !c.suspended);
  const rec = l.signed ? 'sign-recognize' : 'recognize';
  const prod = l.signed ? 'sign-produce' : 'produce';
  const line = (text, btn) => h('div', { class: 'next-step' }, h('span', null, h('b', null, 'Next: '), text), btn);
  const today = q.todayIds(store, id); // only when review would show it now, not when it waits past the day's limit
  const due = w.cards.some((c) => c.fsrs.state !== 'new' && today.has(c.id));
  if (w.stage <= 1) {
    if (!has(rec)) return line('start practising what it means.', smallButton('Start practising', { class: 'btn-small solid', onclick: () => q.addWordCards(store, id, w.lemma, [rec]) }));
    return line(`get it right a few days running when you see it (it holds after ${3} days).`, due ? smallButton('Review now', { class: 'btn-small solid', href: `#/review?lang=${id}` }) : h('span', { class: 'tiny muted' }, 'It comes back on its own.'));
  }
  if (w.stage === 2) {
    if (!has(prod)) return line(`practise recalling the ${l.signed ? 'sign' : 'word'} from its meaning.`, smallButton('Add recall practice', { class: 'btn-small solid', onclick: () => q.addWordCards(store, id, w.lemma, [prod]) }));
    return line('recall it a few days running.', due ? smallButton('Review now', { class: 'btn-small solid', href: `#/review?lang=${id}` }) : h('span', { class: 'tiny muted' }, 'It comes back on its own.'));
  }
  if (w.stage === 3) {
    return l.signed
      ? line('sign it to someone, then tap “I\'ve used it”.', null)
      : line('write it in your diario, any form of it.', smallButton('Write with it', { class: 'btn-small solid', href: `#/l/${id}/diario/new?use=${encodeURIComponent(w.lemma)}` }));
  }
  return line('nothing: it\'s yours. Keep meeting it in the wild.', null);
}

/** A: how much of each slice of the list she knows, with her edge (the first slice under 70%) marked. */
function bandsCard(app, l, freq, stageAt, unitName, lem, carded) {
  const size = freq.length >= 5000 ? 1000 : 250;
  const bands = [];
  for (let start = 0; start < freq.length; start += size) {
    const st = stageAt.slice(start, start + size);
    const strong = st.filter((s) => s >= 3).length / st.length;
    const weak = st.filter((s) => s === 2).length / st.length;
    bands.push({ start, end: start + st.length, strong, weak, known: strong + weak });
  }
  const edge = bands.findIndex((b) => b.known < 0.7);
  const label = (n) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));
  return h('section', { class: 'card pad stack' },
    h('div', { class: 'stack', style: { gap: '2px' } },
      h('h2', null, size === 1000 ? 'Known, by thousand' : `Known, by ${size}`),
      edge >= 0 && h('span', { class: 'small muted' }, `Your edge: ${unitName} ${label(bands[edge].start + 1)}–${label(bands[edge].end)}, ${Math.round(bands[edge].known * 100)}% known`)),
    h('div', { class: 'bands' }, bands.map((b, i) => h('button', {
      class: 'band', title: `${unitName} ${b.start + 1}–${b.end}: ${Math.round(b.known * 100)}% known. Open the ones you skip.`,
      'aria-label': `${unitName} ${b.start + 1} to ${b.end}: ${Math.round(b.known * 100)}% known. Open the ones you skip.`,
      style: { boxShadow: i === edge ? `inset 0 0 0 2px ${ROSE}` : 'none' },
      onclick: () => {
        const gaps = freq.slice(b.start, b.end).filter((w, k) => (stageAt[b.start + k] ?? 0) < 2 && !carded.has(lem(w)));
        if (!gaps.length) return toast(`Every ${unitName.slice(0, -1)} from ${label(b.start + 1)} to ${label(b.end)} is yours or on its way.`);
        learnSheet(app, l, gaps, lem, `${unitName[0].toUpperCase()}${unitName.slice(1)} ${label(b.start + 1)}–${label(b.end)}`);
      },
    }, h('div', { style: { height: `${b.weak * 100}%`, background: STAGE[2].bg } }), h('div', { style: { height: `${b.strong * 100}%`, background: STAGE[4].bg } })))),
    h('div', { class: 'bands-x tiny muted' }, bands.map((b) => h('span', null, label(b.end)))),
    h('div', { class: 'row wrap small muted', style: { gap: '6px 14px' } },
      h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'sq', style: { background: STAGE[4].bg } }), 'Recall / use'),
      h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'sq', style: { background: STAGE[2].bg } }), 'Recognize'),
      h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'sq', style: { background: EMPTY, boxShadow: 'inset 0 0 0 1px #C9D3D6' } }), 'Not yet')));
}

const legend = () => h('div', { class: 'row wrap small muted', style: { gap: '6px 14px' } },
  STAGE.map((s, i) => h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'dot', style: { background: s.bg, boxShadow: `inset 0 0 0 1px ${s.bd}` } }), i === 0 ? 'Not met' : s.name)));

/**
 * The holes up top, 10 at a time. "Know it" marks a word known and pulls in the next hole;
 * the rest get meanings (hers, looked up, or from Claude), then cards.
 */
function learnSheet(app, l, holes, lem, title = 'Holes up top') {
  const { store } = app;
  const SHOW = 10;
  let next = 0;
  let knownCount = 0;
  const rows = [];
  const listEl = h('div', { class: 'stack s' });
  const countEl = h('span', { class: 'small muted' });
  const active = () => rows.filter((r) => !r.known);
  const label = (w) => (l.signed ? w.toUpperCase() : w);

  const showCount = () => fill(countEl, knownCount ? `${plural(knownCount, l.signed ? 'sign' : 'word')} marked known.` : `Tap “Know it” for any you already know; the next one takes its place.`);
  const addRow = () => {
    if (next >= holes.length) return;
    const w = holes[next++];
    const r = { w, lemma: lem(w), known: false, existed: false, meaning: input({ placeholder: 'meaning' }), el: h('div', { class: 'row' }) };
    const draw = () => fill(r.el, r.known
      ? [h('span', { class: 'grow muted', style: { textDecoration: 'line-through' } }, label(w)), h('span', { class: 'tiny muted' }, 'known'),
        smallButton('Undo', { class: 'btn-small plain', onclick: () => undo(r) })]
      : [h('b', { style: { width: '110px', flex: 'none' } }, label(w)), r.meaning,
        h('a', { href: lookupUrl(l, w), target: '_blank', rel: 'noopener', class: 'small', 'aria-label': `Look up ${w}`, style: { flex: 'none' } }, icon('external', 13)),
        smallButton('Know it', { class: 'btn-small plain', onclick: () => know(r) })]);
    r.draw = draw;
    draw();
    rows.push(r);
    listEl.append(r.el);
  };
  const know = (r) => {
    const key = `word:${l.id}:${fold(r.lemma)}`;
    r.existed = !!store.get(key);
    r.prev = store.get(key);
    q.markKnown(store, l.id, r.lemma);
    r.known = true;
    knownCount++;
    r.draw();
    showCount();
    addRow();
  };
  const undo = (r) => {
    const key = `word:${l.id}:${fold(r.lemma)}`;
    if (r.existed) store.put(key, r.prev);
    else store.remove(key);
    r.known = false;
    knownCount--;
    r.draw();
    showCount();
  };
  for (let i = 0; i < SHOW; i++) addRow();
  showCount();

  const reply = textarea({ placeholder: "Or paste your AI assistant's reply", style: { minHeight: '70px' } });
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    countEl,
    listEl,
    h('div', { class: 'row wrap' }, smallButton('Copy a prompt for your AI assistant', { onclick: async () => toast((await copyText(meaningsPrompt(active().map((r) => ({ text: r.w, lemma: r.w })), l.name))) ? 'Copied.' : 'Copy failed.') })),
    reply,
    roseButton('Start practising', {
      onclick: () => {
        const left = active();
        const pace = q.paceText(store, l.id);
        parseMeanings(reply.value, left.length).forEach((g) => (left[g.index].meaning.value ||= g.meaning));
        for (const r of left) {
          q.ensureWord(store, l.id, r.lemma, { meaning: r.meaning.value.trim() });
          q.addWordCards(store, l.id, r.lemma, r.meaning.value.trim() ? ['recognize', 'produce'] : ['recognize']);
        }
        s.close();
        toast([left.length ? `${plural(left.length, 'word')} added to practise. ${pace}` : 'Nothing added.', knownCount ? ` ${knownCount} marked known.` : '']);
      },
    })), { label: 'Holes up top' });
}

/* ── Word page ────────────────────────────────────────────────────────────────────────────── */

export function wordView(app, { lang: id, lemma: raw }, query = {}) {
  const { store } = app;
  const l = q.lang(store, id);
  const lemma = fold(raw);
  const w = q.words(store, id).find((x) => x.lemma === lemma);
  if (!w) {
    return {
      el: screen({
        back: { href: `#/l/${id}/words`, label: 'Words' }, title: lemma,
        body: h('section', { class: 'card pad stack' }, h('p', { style: { margin: 0 } }, 'Not in your words yet.'),
          h('div', { class: 'row wrap' }, smallButton('Add it', { class: 'btn-small solid', href: `#/l/${id}/word-new?w=${encodeURIComponent(lemma)}` }), smallButton('I know it', { onclick: () => q.markKnown(store, id, lemma) }))),
      }),
    };
  }
  // On a wide screen a word shows beside the list.
  if (wideScreen() && !query.full) {
    history.replaceState(null, '', `#/l/${id}/words?w=${encodeURIComponent(lemma)}`);
    return wordsView(app, { lang: id }, { w: lemma });
  }
  return {
    el: screen({
      back: { href: `#/l/${id}/words`, label: 'Words' },
      wide: true,
      body: wordPane(app, l, w),
    }),
  };
}

/** Edit a word's meaning, kind and notes. */
function editWordSheet(app, l, w) {
  const initialMeaning = (w.meaning || '').trim();
  const bundled = q.bundledMeaning(app.store, l.id, w.lemma);
  const meaning = input({ value: w.meaning || '', placeholder: bundled || 'meaning' });
  const pos = input({ value: w.pos || '', placeholder: 'noun, f. · verb, -ar…' });
  const contrast = input({ value: w.contrast || '', placeholder: 'e.g. trozo leans neat slice; pedazo leans chunk (or interchangeable)' });
  const notes = textarea({ value: w.notes || '', placeholder: 'Notes: register, where it is used, a mnemonic…', style: { minHeight: '90px' } });
  const listHint = bundled && bundled !== initialMeaning && h('div', { class: 'ew-list-hint small muted' },
    h('span', null, 'The list says: ', h('b', { class: 'ink' }, bundled)),
    h('button', {
      type: 'button', class: 'btn-link small', style: { fontWeight: 700 },
      onclick: () => { meaning.value = bundled; meaning.focus(); },
    }, 'Use it'));
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, l.signed ? w.lemma.toUpperCase() : w.lemma), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    field('Meaning', meaning), listHint, field('Kind of word', pos), field('Contrast / nuance (optional)', contrast), field('Notes', notes),
    roseButton('Save', {
      onclick: () => {
        const nextMeaning = meaning.value.trim();
        const editedMeaning = nextMeaning !== initialMeaning;
        app.store.update(`word:${l.id}:${w.lemma}`, (x) => {
          const next = { ...x, pos: pos.value.trim(), contrast: contrast.value.trim(), notes: notes.value };
          if (editedMeaning) {
            next.meaning = nextMeaning;
            next.meaningFrom = nextMeaning ? null : 'user';
            delete next.meaningRev;
          }
          return next;
        });
        s.close();
      },
    })), { label: 'Edit word' });
}

/** One word, whole: its stages and next step, forms, where she met it, its cards. */
function wordPane(app, l, w) {
  const { store } = app;
  const id = l.id;
  const lemma = w.lemma;
  const key = `word:${id}:${lemma}`;
  const caps = q.captures(store, id).filter((c) => c.lemma === lemma).sort((a, b) => a.createdAt - b.createdAt);
  const lem = q.lemmatizer(store, id);
  const phraseList = /\s/.test(lemma) ? [lemma] : [];
  const used = q.entries(store, id).filter((e) => usedInEntry(e, lem, phraseList).has(lemma));
  const save = (patch) => store.update(key, (x) => ({ ...x, ...patch }));
  const listLem = q.listLemma(store, id);
  const freq = q.frequencyList(store, id)?.words || [];
  const rankI = freq.findIndex((x) => listLem(x) === lemma);
  const known = w.stage === 5;
  const similar = !l.signed ? findOverlapCandidates(w, q.words(store, id)) : [];

  const moveTo = (k) => undoToast([h('b', null, lemma), ` moved to ${STAGE[k].name}.`], store, () => q.moveWord(store, id, lemma, k));
  // The levels double as buttons: tap one to move the word there, up or down.
  const tiles = h('div', { class: 'stack', style: { gap: '6px' } }, h('div', { class: 'stage-tiles' }, STAGE.slice(1, 5).map((st, i) => {
    const k = i + 1;
    const why = k === 1 ? `${plural(caps.length, 'sentence')} saved` : k === 2 ? (k === w.stage ? 'You are here' : k < w.stage ? 'Recognition holding' : 'Next step') : k === 3 ? (k === w.stage ? 'You are here' : k < w.stage ? 'Recall holding' : k === w.stage + 1 ? 'Next step' : 'Later') : used.length ? `In ${plural(used.length, 'diario entry', 'diario entries')}` : w.usedAt ? 'Marked as used' : l.signed ? 'Sign it to someone, then tap I’ve used it' : 'Write it in your diario';
    const here = k === w.stage;
    return h('button', { type: 'button', class: `stile${!known && k < w.stage ? ' past' : ''}${here ? ' now' : ''}`, 'aria-pressed': String(here), 'aria-label': here ? `${st.name}, its level now` : `Move to ${st.name}`, style: !known && k <= w.stage ? { background: st.bg, color: k === 4 ? '#fff' : 'var(--ink)' } : null, onclick: () => !here && moveTo(k) },
      h('b', null, st.name), !known && h('span', { class: 'tiny' }, why));
  })), h('span', { class: 'tiny muted' }, 'Tap a level to move this word there.'));

  // Each practice mode as a chip: its kind and when it's due. A tap opens the editor (pause, reset, delete there).
  // Not its mistakes: those have their own section on this page.
  const visibleCards = w.cards.filter(q.isScheduled);
  const cardsList = h('div', { class: 'kind-chips' }, visibleCards.map((c) => h('button', { class: `kind-chip${c.suspended ? ' paused' : ''}`, title: 'Edit or pause', onclick: () => editCard(app, c) },
    h('b', { class: 'small' }, KIND_NAME[c.kind] || c.kind),
    h('span', { class: 'tiny muted' }, c.suspended ? 'paused' : q.isCardResting(store, c) ? 'resting' : cardWhen(store, c), c.fsrs.reps ? ` · ${plural(c.fsrs.reps, 'review')}` : ''))));
  const missing = (l.signed ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce']).filter((k) => !visibleCards.some((c) => c.kind === k));
  const practice = visibleCards.some((c) => !c.suspended) && `#/review?${new URLSearchParams({ lang: id, practice: '1', word: lemma, limit: '20' })}`;

  const met = caps.length > 0 && h('div', { class: 'stack s' }, h('h2', null, `Where you met it · ${caps.length}`),
    caps.map((c) => {
      const src = c.sourceId ? store.get(`source:${c.sourceId}`) : null;
      return h('div', { class: 'ctx' },
        c.sentence ? h('i', null, '“', marked(c.sentence, c.span), '”') : h('span', null, c.text),
        h('span', { class: 'tiny muted' }, [src ? h('a', { href: `#/l/${id}/source/${src.id}` }, src.title) : c.via === 'phone' ? 'From your phone' : c.via === 'extension' ? 'From the browser' : 'Added by hand', c.t != null ? ` · ${formatTime(c.t)}` : '', c.page != null && c.page !== '' ? ` · ${typeof c.page === 'number' ? `p. ${c.page}` : c.page}` : '', c.meaning ? ` · “${c.meaning}”` : '', !l.signed && c.sentence ? [' · ', h('button', { class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => patternSheet(app, l, null, { sentence: c.sentence }) }, 'practise as a pattern')] : '', ' · ', h('button', { class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => undoToast('Sentence deleted.', store, () => { store.list('card:').filter((k) => k.captureId === c.id).forEach((k) => store.remove(`card:${k.id}`)); store.remove(`capture:${c.id}`); }) }, 'delete')]));
    }));

  // Verb table, examples, mistakes: when a word has none, its other half takes the full width.
  const left = [
    verbSection(app, l, w, caps.map((c) => c.text).filter(Boolean), { compact: true }),
    claudeCard(l, w, save),
    !l.signed && mistakesOf(store, id).some((m) => m.lemma === lemma) && wordMistakes(app, l, lemma),
  ].filter(Boolean);

  return h('section', { class: 'card pad stack word-pane' },
    h('div', { class: 'wp-head' },
      h('div', { class: 'stack', style: { gap: '2px', minWidth: 0 } },
        h('div', { class: 'row', style: { gap: '10px' } }, fitText(h('h1', { class: 'wp-title fit' }, l.signed ? lemma.toUpperCase() : lemma), { lang: l.code }), speakButton(lemma, l, 'Hear it')),
        h('span', { class: 'muted' }, [w.pos, w.meaning || h('i', null, 'no meaning yet'), rankI >= 0 && `#${(rankI + 1).toLocaleString()}`].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x])))),
      h('div', { class: 'row', style: { gap: '8px', flex: 'none' } },
        practice && h('a', { class: 'btn-outline', href: practice }, 'Study this word'),
        h('button', { class: 'btn-outline', onclick: () => editWordSheet(app, l, w) }, 'Edit'))),
    w.contrast && h('p', { class: 'small', style: { margin: 0 } }, h('b', null, 'Contrast: '), w.contrast),
    w.notes && h('p', { class: 'small', style: { margin: 0, whiteSpace: 'pre-wrap' } }, w.notes),
    similar.length > 0 && h('div', { class: 'row wrap small muted', style: { gap: '6px' } },
      h('span', null, 'Similar in your bank:'),
      similar.slice(0, 4).map((x) => h('a', { class: 'pill', href: wideScreen() ? `#/l/${id}/words?w=${encodeURIComponent(x.word.lemma)}` : `#/l/${id}/word/${encodeURIComponent(x.word.lemma)}`, style: { fontWeight: 700, textDecoration: 'none' } }, x.word.lemma))),
    known
      ? [h('div', { class: 'next-step' }, h('span', null, h('b', null, 'Known before Palabrista. '), 'It stays out of review and your Library to-dos.'), smallButton('Learn it after all', { class: 'btn-small solid', onclick: () => save({ stageOverride: null, knownAt: null }) })), tiles]
      : [tiles, startRow(app, l, w), nextStep(app, l, w)],
    h('div', { class: `wp-cols${left.length ? '' : ' one'}` },
      left.length > 0 && h('div', { class: 'stack' }, left),
      h('div', { class: 'stack' },
        met,
        h('div', { class: 'stack s' }, h('h2', null, 'Practice'),
          visibleCards.length ? cardsList : h('p', { class: 'muted small', style: { margin: 0 } }, 'Not in practice yet.'),
          missing.length > 0 && h('div', { class: 'row wrap' }, missing.map((k) => smallButton(`+ ${k.includes('recognize') ? (l.signed ? 'Sign → meaning' : 'Word → meaning') : l.signed ? 'Meaning → sign' : 'Meaning → word'}`, { onclick: () => q.addWordCards(store, id, lemma, [k]) })))))),
    h('div', { class: 'row wrap', style: { gap: '8px' } },
      h('a', { class: 'small', style: { fontWeight: 700 }, href: lookupUrl(l, lemma), target: '_blank', rel: 'noopener' }, 'Look it up ', icon('external', 13)),
      !l.signed && smallButton('Note a mistake', { class: 'btn-small plain', onclick: () => import('./mistakes.js').then((m) => m.mistakeSheet(app, l, null, { lemma })) }),
      !known && w.stage < 4 && smallButton("I've used it", { class: 'btn-small plain', onclick: () => save({ usedAt: Date.now() }) }),
      !known && smallButton('I already knew it', { class: 'btn-small plain', onclick: () => moveTo(5) }),
      !known && (w.stageOverride != null || w.usedAt != null) && smallButton('Let it move again', { class: 'btn-small plain', onclick: () => save({ stageOverride: null, usedAt: null }) }),
      h('button', {
        class: 'btn-link small', style: { marginLeft: 'auto', color: 'var(--muted)' },
        onclick: () => {
          undoToast(`“${lemma}” deleted.`, store, () => q.deleteWord(store, id, lemma));
          app.go(`#/l/${id}/words`);
        },
      }, 'Delete this word')));
}

/** Where the word's new cards sit in line: First jumps it, Later waits (two months, then behind the rest). */
/**
 * Start a word sooner (replaces Priority): only while its new cards are waiting in line. Says how
 * many words are ahead and when it would start; Start today moves it up, with Undo.
 */
function startRow(app, l, w) {
  const st = q.wordStart(app.store, l.id, w.lemma);
  if (!st) return null;
  const set = (when) => q.startSooner(app.store, l.id, w.lemma, when);
  const undo = h('button', { class: 'btn-link small', onclick: () => set(null) }, 'Undo');
  if (st.today) return h('div', { class: 'start-row on' }, h('span', null, h('b', null, '✓ Starting today. '), `${w.lemma} is first in today's new words, even past your daily limit.`), undo);
  if (st.paused) return h('div', { class: 'start-row' }, h('span', null, h('b', null, 'Waiting to start. '), 'New words per day is set to 0 in Settings.'), smallButton('Start today', { class: 'btn-small solid', onclick: () => set('today') }));
  const when = st.catchingUp ? 'after you catch up on reviews' : st.offset > 1 ? `around ${q.dayText(st.offset)}` : q.dayText(st.offset);
  if (st.first) return h('div', { class: 'start-row on' }, h('span', null, h('b', null, '✓ First in line. '), `It starts ${when}.`), h('span', { class: 'row', style: { gap: '12px' } }, st.offset > 0 && smallButton('Start today', { onclick: () => set('today') }), undo));
  return h('div', { class: 'start-row' },
    h('span', null, h('b', null, 'Waiting to start. '), st.ahead ? `${plural(st.ahead, 'word')} ${st.ahead === 1 ? 'is' : 'are'} ahead of it, so it starts ${when}. ` : `It starts ${when}. `, st.offset > 0 ? 'Want it sooner?' : ''),
    st.offset > 0 && h('span', { class: 'row', style: { gap: '8px' } },
      smallButton('Start today', { class: 'btn-small solid', onclick: () => set('today') })));
}

/** What Claude filled in through the connector: example sentences, grammar notes, a picture. */
function claudeCard(l, w, save) {
  const ex = wordExamples(w);
  if (!ex.length && !w.grammar && !w.image) return null;
  const pic = w.image;
  return h('section', { class: 'card pad stack' },
    h('h2', null, 'Examples'),
    ex.map((e) => h('div', { class: 'ctx' },
      h('div', { class: 'with-speak' }, h('span', { class: 'grow', style: { fontStyle: 'italic' } }, marked(e.sentence, e.span)), speakButton(e.sentence, l, 'Hear the sentence')),
      e.en && h('span', { class: 'small muted' }, e.en))),
    w.grammar && h('p', { class: 'small', style: { margin: 0 } }, h('b', null, 'Grammar: '), w.grammar),
    pic && h('div', { class: 'stack s' },
      h('img', { class: 'word-pic', src: pic.thumb || pic.url, alt: w.lemma }),
      h('span', { class: 'tiny muted' }, pic.page ? h('a', { href: pic.page, target: '_blank', rel: 'noopener' }, pic.credit || 'Wikimedia Commons') : pic.credit),
      h('span', { class: 'small muted' }, 'On Recall prompts, this picture is shown instead of the English.'),
      toggles([['cue', 'Use on Recall prompts']], { cue: w.pictureCue !== false }, (st) => save({ pictureCue: st.cue })),
      h('button', { class: 'btn-link tiny', style: { alignSelf: 'flex-start', color: 'var(--muted)' }, onclick: () => save({ image: null }) }, 'Remove the picture')));
}

/* ── Add a word or pattern by hand ────────────────────────────────────────────────────────── */

const SLOT_HELPERS = ['+ infinitive', '+ subjunctive', '+ gerundio', '[algo]'];

export function newWordView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  let mode = !l.signed && query.mode === 'pattern' ? 'pattern' : 'word';

  const wordInp = input({ placeholder: l.signed ? 'Gloss: FINISH, HAVE-TO…' : 'la madrugada, aprovechar…', value: query.w || '' });
  const meaningInp = input({ placeholder: 'to make the most of, take advantage of' });
  const exampleInp = textarea({ placeholder: l.signed ? 'An example (glossed), optional' : 'Quiero aprovechar el buen tiempo para caminar por el parque.', style: { minHeight: '88px' } });

  // Pattern mode fields
  const patNameInp = input({ placeholder: 'acabar de + infinitive, tan … como…' });
  const patMeaningInp = input({ placeholder: 'to have just done something' });
  const patHintInp = input({ placeholder: 'Optional note (hidden until asked during review)' });
  const patExRows = [{ text: textarea({ placeholder: 'Acabo de terminar el capítulo y me encantó.', style: { minHeight: '72px' } }), en: input({ placeholder: 'English translation (e.g. I just finished the chapter and loved it.)' }) }];

  const segBox = h('div', { class: 'seg-pill', role: 'tablist' });
  const formCard = h('section', { class: 'card pad stack' });
  const previewCard = h('section', { class: 'card pad stack' });

  const drawPreview = () => {
    if (mode === 'word') {
      const wText = wordInp.value.trim() || (l.signed ? 'FINISH' : 'aprovechar');
      const hasMeaning = !!meaningInp.value.trim();
      const mText = meaningInp.value.trim() || (l.signed ? 'finished, already, done' : 'to make the most of, take advantage of');
      const exText = exampleInp.value.trim();
      const planned = defaultPracticeKinds({ signed: l.signed, hasTime: false, stage: 0, prefs: q.settings(store).practice })
        .filter((k) => k !== 'produce' || hasMeaning || !wordInp.value.trim());
      const cardCount = Math.max(1, planned.length);
      fill(previewCard,
        h('div', { class: 'row between' },
          h('b', { class: 'small' }, 'Live card preview'),
          h('span', { class: 'tiny muted' }, `${plural(cardCount, 'card')} auto-saved`)),
        h('div', { class: 'live-card' },
          h('span', { class: 'pattern-pill', style: { alignSelf: 'flex-start' } }, l.signed ? 'Sign' : 'Word'),
          h('div', { class: 'live-card-word' }, l.signed ? wText.toUpperCase() : wText),
          h('span', { class: 'small muted' }, mText),
          exText && h('div', { class: 'live-card-ex' }, `“${exText}”`)),
        h('p', { class: 'tiny muted', style: { margin: 0 } }, l.signed
          ? 'Palabrista automatically creates your chosen sign practice cards.'
          : 'Practice starts with what the word means, then saying it from its meaning. An example sentence shows with the answer.'));
    } else {
      const pText = patNameInp.value.trim() || 'acabar de + infinitive';
      const mText = patMeaningInp.value.trim() || 'to have just done something';
      const exText = patExRows[0].text.value.trim();
      const exEn = patExRows[0].en.value.trim();
      fill(previewCard,
        h('div', { class: 'row between' },
          h('b', { class: 'small' }, 'Live card preview'),
          h('span', { class: 'tiny muted' }, '2 cards auto-saved')),
        h('div', { class: 'live-card' },
          h('span', { class: 'pattern-pill', style: { alignSelf: 'flex-start' } }, 'Pattern'),
          h('div', { class: 'live-card-word' }, pText),
          h('span', { class: 'small muted' }, mText),
          exText && h('div', { class: 'live-card-ex' }, `“${exText}”`, exEn ? h('div', { class: 'tiny muted', style: { fontStyle: 'normal', marginTop: '4px' } }, exEn) : null)),
        h('p', { class: 'tiny muted', style: { margin: 0 } }, 'Creates Pattern → meaning and English → pattern cards. Using it in your diario moves it to Use.'));
    }
  };

  for (const el of [wordInp, meaningInp, exampleInp, patNameInp, patMeaningInp, patHintInp, patExRows[0].text, patExRows[0].en]) {
    el.addEventListener('input', drawPreview);
  }

  const saveWord = (again) => {
    const text = wordInp.value.trim();
    if (!text) return wordInp.focus();
    const lemma = fold(text);
    const meaningText = meaningInp.value.trim();
    const st = q.stageMap(store, id).get(lemma) ?? 0;
    q.ensureWord(store, id, lemma, { meaning: meaningText });
    const ex = exampleInp.value.trim();
    let selStart = -1;
    let selEnd = 0;
    if (ex) {
      const exact = ex.toLocaleLowerCase().indexOf(text.toLocaleLowerCase());
      if (exact >= 0) {
        selStart = exact;
        selEnd = exact + text.length;
      } else {
        const lem = q.lemmatizer(store, id);
        if (/\s/.test(lemma)) {
          const hit = findPhrases(ex, [lemma], lem)[0];
          if (hit) { selStart = hit.start; selEnd = hit.end; }
        } else {
          const hit = tokenize(ex).find((tok) => lem(tok.text) === lemma);
          if (hit) { selStart = hit.start; selEnd = hit.end; }
        }
      }
    }
    const chosen = defaultPracticeKinds({ signed: l.signed, hasTime: false, stage: st, prefs: q.settings(store).practice });
    const wordKinds = chosen.filter((k) => WORD_KINDS.includes(k) && (k !== 'produce' || meaningText));
    // Recall needs a meaning to ask from: without one, a new word starts with Word → meaning.
    if (!wordKinds.length && chosen.length && st < 2) wordKinds.push('recognize');
    const made = q.addWordCards(store, id, lemma, wordKinds).length;
    if (ex) {
      const cap = captureFromText({ id: newId(), lang: id, text: ex, selStart: Math.max(0, selStart), selEnd: selStart >= 0 ? selEnd : 0, lemma, meaning: meaningText, now: Date.now() });
      if (selStart < 0) cap.span = null;
      q.saveCapture(store, cap);
    }
    feel.check(store);
    toast(['Added ', h('b', null, lemma), made ? ' to practise.' : '.']);
    if (again) {
      wordInp.value = meaningInp.value = exampleInp.value = '';
      drawPreview();
      wordInp.focus();
    } else app.go(`#/l/${id}/word/${encodeURIComponent(lemma)}`);
  };

  const savePattern = (again) => {
    const nm = patNameInp.value.trim();
    if (!nm) return patNameInp.focus();
    const examples = patExRows
      .map((r) => ({ text: r.text.value.trim(), en: r.en.value.trim() }))
      .filter((e) => e.text);
    if (examples.length < 1) {
      toast('Add at least one example sentence.');
      return patExRows[0].text.focus();
    }
    const missingEn = patExRows.find((r) => r.text.value.trim() && !r.en.value.trim());
    if (missingEn) {
      toast('Add the English translation for the recall card.');
      return missingEn.en.focus();
    }
    const key = q.addPattern(store, id, {
      name: nm,
      meaning: patMeaningInp.value.trim(),
      hint: patHintInp.value.trim(),
      match: matchFromName(nm),
      examples,
    });
    feel.check(store);
    toast(['Added pattern ', h('b', null, nm), ' with 2 cards.']);
    if (again) {
      patNameInp.value = patMeaningInp.value = patHintInp.value = '';
      patExRows.splice(1);
      patExRows[0].text.value = patExRows[0].en.value = '';
      draw();
      patNameInp.focus();
    } else {
      const pid = key.split(':').pop();
      app.go(`#/l/${id}/words?stage=patterns&p=${encodeURIComponent(pid)}`);
    }
  };

  const draw = () => {
    if (!l.signed) {
      fill(segBox,
        h('button', { type: 'button', role: 'tab', class: `seg-pill-b${mode === 'word' ? ' on' : ''}`, 'aria-selected': String(mode === 'word'), onclick: () => { mode = 'word'; draw(); } }, 'Word'),
        h('button', { type: 'button', role: 'tab', class: `seg-pill-b${mode === 'pattern' ? ' on' : ''}`, 'aria-selected': String(mode === 'pattern'), onclick: () => { mode = 'pattern'; draw(); } }, 'Pattern'));
    }

    if (mode === 'word') {
      fill(formCard,
        field(l.signed ? 'Sign (gloss)' : 'Word or fixed phrase', wordInp, !l.signed && 'Single words or fixed expressions like de repente, sin embargo.'),
        field('Meaning', meaningInp),
        field('Example sentence', exampleInp),
        h('div', { class: 'row wrap', style: { gap: '16px', marginTop: '4px' } },
          h('button', { type: 'button', class: 'btn-coral', onclick: () => saveWord(false) }, l.signed ? 'Save sign' : 'Save word'),
          h('button', { type: 'button', class: 'btn-link small', onclick: () => saveWord(true) }, 'Save & add another')));
    } else {
      const extraBox = h('div', { class: 'stack' }, patExRows.map((r, idx) => h('div', { class: 'stack s', style: idx ? { paddingTop: '10px', borderTop: '1px solid var(--line)' } : null },
        field(idx ? `Example sentence ${idx + 1}` : 'Example sentence', r.text),
        field(idx ? `English translation ${idx + 1}` : 'English translation', r.en))));
      fill(formCard,
        field('Pattern', patNameInp, 'A reusable grammar template with blanks or slots, like acabar de + infinitive.'),
        h('div', { class: 'stack s' },
          h('span', { class: 'field-l' }, 'Quick slot helpers'),
          h('div', { class: 'slot-chips' }, SLOT_HELPERS.map((slot) => h('button', {
            type: 'button', class: 'slot-chip',
            onclick: () => {
              const cur = patNameInp.value.trim();
              patNameInp.value = cur ? `${cur} ${slot}` : slot;
              patNameInp.focus();
              drawPreview();
            },
          }, slot)))),
        field('Meaning', patMeaningInp),
        extraBox,
        h('button', {
          type: 'button', class: 'btn-link small', style: { alignSelf: 'flex-start' },
          onclick: () => {
            const nr = { text: textarea({ placeholder: 'Another example sentence', style: { minHeight: '64px' } }), en: input({ placeholder: 'English translation' }) };
            patExRows.push(nr);
            draw();
            nr.text.focus();
          },
        }, '+ Add another sentence'),
        field('Hint (optional)', patHintInp),
        h('div', { class: 'row wrap', style: { gap: '16px', marginTop: '4px' } },
          h('button', { type: 'button', class: 'btn-coral', onclick: () => savePattern(false) }, 'Save pattern'),
          h('button', { type: 'button', class: 'btn-link small', onclick: () => savePattern(true) }, 'Save & add another')));
    }
    drawPreview();
  };
  draw();

  return {
    el: screen({
      back: { href: `#/l/${id}/words`, label: l.signed ? 'Signs' : 'Words' },
      wide: true,
      body: [
        h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: `#/l/${id}/words` }, `← ${l.signed ? 'Signs' : 'Words'}`)),
        h('div', { class: 'add-bank-head' },
          h('div', { class: 'stack', style: { gap: '4px' } },
            h('h1', { class: 'title' }, l.signed ? 'Add a sign' : 'Add to your bank'),
            h('p', { class: 'small muted', style: { margin: 0, maxWidth: '520px' } }, l.signed
              ? 'Save a sign — Palabrista automatically creates recognition and recall practice from it.'
              : 'Save a word or a reusable grammar pattern — Palabrista automatically sets up practice from it.')),
          !l.signed && segBox),
        h('div', { class: 'add-bank-grid' }, formCard, previewCard),
      ],
      nav: langNav(id, 'words', () => addSheet(app, l)),
    }),
    update: () => {},
  };
}

export { rememberMake, lastMake };
