// Common words: go through the list, most common first, one stretch at a time, and sort each word:
// I know it (marked known), Learn (collected, then made into cards together), or Later (cards made
// now, low priority: behind every other new card and not before two months). Desktop: the
// stretches, the words, and this session side by side; a phone shows one word at a time.

import { h, fitText, fill, screen, langNav, icon, toast, plural, langEn, STAGE } from '../ui.js';
import * as q from '../../data/queries.js';
import { fold } from '../../model/text.js';
import { BANDS, bandLabel, stageBar } from './goals.js';
import { coverage } from './words.js';
import { activeTimer, recentlyActive, timeCarry } from '../timer.js';

const SHOW_KEY = 'palabrista.commonShow';
const sessionKey = (id) => `palabrista.common.${id}`;
const wide = () => matchMedia('(min-width: 900px)').matches;
const STEP = 60;
// Where a word starts: New (learn it from scratch), Recognize (knows the meaning), Recall (can say
// it), or Know it (already hers: out of review). Use isn't offered: it's earned in the diario.
const STAGE_BTNS = [['seen', 'New', 'learn it'], ['recognize', 'Recognize', 'L → English'], ['recall', 'Recall', 'English → L'], ['known', 'Know it', 'skip review']];
const KEYS = { seen: 'New: 1 or L', recognize: 'Recognize (2): you know what it means when you see it, but couldn’t come up with it', recall: 'Recall (3): you can come up with it from the English', known: 'Know it: 4 or K', later: 'Later: Space' };

export function commonView(app, { lang: id }, query) {
  // Sorting words is study time; it logs itself.
  const clock = activeTimer(recentlyActive, (s) => { q.logAutoTime(app.store, id, 'Study', s, { carry: timeCarry }); });
  const { store } = app;
  const l = q.lang(store, id);
  const freqList = q.frequencyList(store, id);
  const freq = freqList?.words || [];
  const unit = l.signed ? 'signs' : 'words';
  if (!freq.length) {
    return { el: screen({ back: { href: `#/l/${id}/goals`, label: 'Goals' }, title: `Common ${unit}`, body: h('section', { class: 'card pad' }, `There’s no list of common ${unit} for ${l.name} yet.`), nav: langNav(id, 'goals') }) };
  }
  const lem = q.lemmatizer(store, id);
  const meanings = freqList.meanings || {};
  const bands = BANDS.filter(([a]) => a <= freq.length).map(([a, b]) => [a, Math.min(b, freq.length)]);
  const band = bands.find(([a]) => a === Number(query.b)) || bands[0];
  const show = { unsorted: true, mine: false, later: false, ...JSON.parse(localStorage.getItem(SHOW_KEY) || '{}') };
  const sess = { known: [], learn: [], practice: [], later: [], use: [], lv: {}, start: null, undo: [], ...JSON.parse(sessionStorage.getItem(sessionKey(id)) || 'null') };
  const save = () => sessionStorage.setItem(sessionKey(id), JSON.stringify(sess));
  const peeked = new Set();
  const signs = !!l.signed;
  const label = (w) => (signs ? w.toUpperCase() : w);

  // What each word of the list is to her right now.
  const wordOf = (lemma) => store.get(`word:${id}:${fold(lemma)}`);
  const stageOf = () => { const m = q.stageMap(store, id); return (lemma) => m.get(fold(lemma)) ?? 0; };
  const cov = () => coverage(freq, (w) => stageOf()(lem(w)));
  if (sess.start == null) { sess.start = cov(); save(); }
  // Her choices: a stage (Seen, Recognize, Recall: collected, then made into cards; Use and Known:
  // saved at once), or Later. A stage is a floor: the word still moves up as its cards hold.
  const LEARN = ['seen', 'recognize', 'recall'];
  const FLOOR = { seen: 1, recognize: 2, recall: 3, use: 4 };
  const LISTS = ['learn', 'practice', 'known', 'use', 'later'];
  const choice = (lemma) => (sess.learn.includes(lemma) || sess.practice.includes(lemma) ? sess.lv[lemma] || 'seen' : sess.known.includes(lemma) ? 'known' : sess.use.includes(lemma) ? 'use' : sess.later.includes(lemma) ? 'later' : null);
  const meaningOf = (w, lemma) => wordOf(lemma)?.meaning || meanings[w] || meanings[lemma] || '';

  /* ── Actions ── */
  // `practice` (phones): the cards are made at once, starting at `lv` (Seen, Recognize, Recall).
  const act = (w, kind, lv = 'seen') => {
    const lemma = lem(w);
    const was = choice(lemma);
    undoChoice(lemma, false);
    if (was === kind && kind !== 'practice') return redraw();
    const key = `word:${id}:${fold(lemma)}`;
    const prev = store.get(key) || null;
    const step = { lemma, kind, prev, cards: [] };
    if (kind === 'known') { q.markKnown(store, id, lemma); sess.known.push(lemma); }
    if (LEARN.includes(kind)) { sess.learn.push(lemma); sess.lv[lemma] = kind; }
    if (kind === 'use') { q.ensureWord(store, id, lemma); store.update(key, (x) => ({ ...x, stageFloor: 4 })); sess.use.push(lemma); }
    if (kind === 'practice') {
      const before = new Set(store.keys('card:'));
      const wk = q.ensureWord(store, id, lemma);
      if (FLOOR[lv] > 1) store.update(wk, (x) => ({ ...x, stageFloor: FLOOR[lv] }));
      const [rec, prod] = signs ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce'];
      q.addWordCards(store, id, lemma, lv === 'seen' ? (wordOf(lemma)?.meaning || signs ? [rec, prod] : [rec]) : [prod]);
      step.cards = store.keys('card:').filter((k) => !before.has(k));
      sess.practice.push(lemma);
      sess.lv[lemma] = lv;
    }
    if (kind === 'later') {
      q.ensureWord(store, id, lemma);
      const before = new Set(store.keys('card:'));
      q.addWordCards(store, id, lemma, signs ? ['sign-recognize'] : ['recognize', 'produce']);
      q.setPriority(store, id, lemma, 'later');
      step.cards = store.keys('card:').filter((k) => !before.has(k));
      sess.later.push(lemma);
    }
    sess.undo.push(step);
    save();
    redraw();
  };
  // Take back a choice: the word goes back to how it was.
  function undoChoice(lemma, draw = true) {
    const i = sess.undo.map((s) => s.lemma).lastIndexOf(lemma);
    const was = choice(lemma);
    if (!was) return;
    for (const k of LISTS) sess[k] = sess[k].filter((x) => x !== lemma);
    delete sess.lv[lemma];
    if (i >= 0) {
      const st = sess.undo.splice(i, 1)[0];
      if (!LEARN.includes(st.kind)) {
        for (const k of st.cards) store.remove(k);
        const key = `word:${id}:${fold(lemma)}`;
        if (st.prev) store.put(key, st.prev); else store.remove(key);
      }
    }
    save();
    if (draw) redraw();
  }
  const undoLast = () => { const st = sess.undo.at(-1); if (st) undoChoice(st.lemma); };
  const makeCards = (first) => {
    const n = sess.learn.length;
    if (!n) return;
    const pace = q.paceText(store, id);
    for (const lemma of sess.learn) {
      const lv = sess.lv[lemma] || 'seen';
      const key = q.ensureWord(store, id, lemma);
      if (FLOOR[lv] > 1) store.update(key, (x) => ({ ...x, stageFloor: FLOOR[lv] }));
      // Seen: both cards. Recognize or Recall: she has the meaning, so the card that asks for the word.
      const [rec, prod] = signs ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce'];
      q.addWordCards(store, id, lemma, lv === 'seen' ? (wordOf(lemma)?.meaning || signs ? [rec, prod] : [rec]) : [prod]);
      if (first) q.setPriority(store, id, lemma, 'first');
    }
    sess.undo = sess.undo.filter((s) => !LEARN.includes(s.kind));
    sess.learn = [];
    sess.lv = {};
    save();
    toast(`${plural(n, 'word')} added. ${first ? 'They go first.' : pace}`);
    redraw();
  };

  /* ── Rows (desktop) ── */
  const inBand = () => {
    const st = stageOf();
    return freq.slice(band[0] - 1, band[1]).map((w, i) => {
      const lemma = lem(w);
      const rec = wordOf(lemma);
      const c = choice(lemma);
      const mine = !c && !!rec;
      const low = rec?.priority === 'later';
      return { w, lemma, rank: band[0] + i, c, mine, low, stage: st(lemma) };
    }).filter((r) => r.c || (r.mine ? (r.low ? show.later : show.mine) : show.unsorted));
  };
  let rows = [];
  let cursor = 0;
  let shownN = STEP;
  const listEl = h('div', { class: 'cw-rows', role: 'list' });
  const rowEl = (r, i) => {
    const m = meaningOf(r.w, r.lemma);
    const open = peeked.has(r.lemma) || r.c || r.mine;
    const btn = (kind, text) => h('button', { class: `cw-b ${kind}${r.c === kind ? ' on' : ''}`, title: KEYS[kind], onclick: (e) => { e.stopPropagation(); cursor = i; act(r.w, kind); } }, text);
    const backIn = r.low && wordOf(r.lemma)?.laterUntil ? new Date(wordOf(r.lemma).laterUntil).toLocaleDateString('en', { month: 'short' }) : null;
    return h('div', { class: `cw-row${LEARN.includes(r.c) ? ' learn' : ''}${i === cursor ? ' cur' : ''}${r.mine ? ' mine' : ''}`, role: 'listitem', onclick: () => { cursor = i; drawRows(); } },
      h('span', { class: 'cw-rank' }, `#${r.rank.toLocaleString('en-US')}`),
      h('span', { class: 'cw-dot', style: r.stage ? { background: STAGE[r.stage].bg, borderColor: STAGE[r.stage].bg } : null }),
      h('div', { class: 'cw-wm' }, h('a', { class: 'cw-w', href: `#/l/${id}/word/${encodeURIComponent(r.lemma)}`, onclick: (e) => e.stopPropagation() }, label(r.w)),
      open
        ? h('span', { class: 'cw-m' }, m || h('i', { class: 'muted' }, 'no meaning yet'), (r.c === 'later' || r.low) && h('span', { class: 'cw-low' }, icon('clock', 12), ' Low priority', backIn ? ` · back in ${backIn}` : ''))
        : h('button', { class: 'cw-peek', onclick: (e) => { e.stopPropagation(); peeked.add(r.lemma); drawRows(); } }, 'Peek at the meaning ', h('kbd', null, 'P'))),
      r.mine && !r.low
        ? h('span', { class: 'small muted cw-mine' }, 'already yours · ', STAGE[r.stage]?.name || 'Seen')
        : h('div', { class: 'cw-btns' },
          r.low && !r.c ? h('span', { class: 'small muted' }, 'cards waiting') : [h('div', { class: 'cw-stages' }, STAGE_BTNS.map(([k, t]) => btn(k, t))), btn('later', 'Later')]));
  };
  let more;
  const drawRows = () => {
    rows = inBand();
    cursor = Math.max(0, Math.min(cursor, rows.length - 1));
    shownN = Math.max(shownN, cursor + 10);
    const next = bands[bands.indexOf(band) + 1];
    fill(listEl, rows.length ? rows.slice(0, shownN).map(rowEl) : h('p', { class: 'muted pad' }, `Every ${unit.slice(0, -1)} here is sorted.`),
      rows.length > shownN ? (more = h('div', { class: 'cw-more' })) : null,
      rows.length <= shownN && next && h('a', { class: 'cw-next', href: `#/l/${id}/common?b=${next[0]}` }, `Next: ${bandLabel(next)} →`));
    if (more) io.observe(more);
    listEl.querySelector('.cw-row.cur')?.scrollIntoView({ block: 'nearest' });
  };
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { shownN += STEP; drawRows(); } }, { root: null, rootMargin: '300px' });

  /* ── Sides ── */
  const sideEl = h('div', { class: 'cw-side' });
  const headEl = h('div', { class: 'cw-head' });
  const jumpEl = h('section', { class: 'card pad cw-jump' });
  const paceFor = () => {
    const { waiting, offset } = q.newCardsStart(store, id);
    const perDay = q.settings(store).newPerDay;
    return [waiting ? [h('b', null, `${waiting} new cards are already waiting`), ' (from the Library). '] : '', sess.learn.length === 1 ? `At ${perDay} a day, this one starts ` : `At ${perDay} a day, these ${sess.learn.length} start `, h('b', null, q.dayText(offset)), '.'];
  };
  const drawSides = () => {
    const st = stageOf();
    const now = cov();
    const yours = (b) => { const s = freq.slice(b[0] - 1, b[1]).map((w) => st(lem(w))); return [s, Math.round((100 * s.filter(Boolean).length) / s.length)]; };
    const [bs, bp] = yours(band);
    fill(headEl, h('h2', null, bandLabel(band)), h('span', { class: 'small muted' }, `${bp}% yours · ${inBand().filter((r) => !r.c && !r.mine).length} left to sort`), stageBar(bs));
    fill(jumpEl,
      h('div', { class: 'row between' }, h('h3', null, 'Jump to'), !signs && h('span', { class: 'small muted' }, `${Math.round(now * 100)}% of everyday speech`)),
      h('div', { class: 'cw-bands' }, bands.map((b) => { const [s, p] = yours(b); return h('a', { class: `cw-band${b === band ? ' on' : ''}`, href: `#/l/${id}/common?b=${b[0]}` }, h('div', { class: 'row between' }, h('b', null, bandLabel(b)), h('span', { class: 'small muted' }, `${p}% yours`)), stageBar(s)); })),
      h('div', { class: 'glegend' }, [5, 4, 3, 2, 1].map((s) => h('span', null, h('i', { style: { background: STAGE[s].bg } }), STAGE[s].name))),
      h('p', { class: 'tiny muted', style: { margin: 0 } }, signs ? 'Recognize or Recall? Look at the meaning: if the sign comes to you, it’s Recall.' : `Recognize or Recall? Cover the ${langEn(l)} and look at the English: if the word comes to you, it’s Recall.`),
      h('div', { class: 'cw-show' }, h('b', null, 'Show'),
        [['unsorted', `${unit[0].toUpperCase()}${unit.slice(1)} I haven’t sorted`], ['mine', `${unit[0].toUpperCase()}${unit.slice(1)} already mine`], ['later', 'Low priority ones']].map(([k, t]) => h('label', null,
          h('input', { type: 'checkbox', checked: show[k] || null, onchange: (e) => { show[k] = e.target.checked; localStorage.setItem(SHOW_KEY, JSON.stringify(show)); shownN = STEP; drawRows(); drawSides(); } }), ' ', t))));
    const n = sess.learn.length;
    fill(sideEl,
      h('section', { class: 'glass cw-sess' }, h('h3', null, 'This session'),
        h('div', { class: 'cw-tiles' },
          h('div', null, h('span', { class: 'cw-n' }, sess.known.length + sess.use.length), h('span', { class: 'tiny' }, 'known')),
          h('div', { class: 'rose' }, h('span', { class: 'cw-n' }, n), h('span', { class: 'tiny' }, 'to learn')),
          h('div', null, h('span', { class: 'cw-n' }, sess.later.length), h('span', { class: 'tiny' }, 'low priority'))),
        !signs && h('span', { class: 'small' }, `Everyday ${langEn(l)}: ${(sess.start * 100).toFixed(1)}% → ${(now * 100).toFixed(1)}% this session`)),
      h('section', { class: 'glass cw-learn' },
        h('div', { class: 'row between' }, h('h3', null, `To learn · ${n}`), n > 0 && h('button', { class: 'btn-link small', onclick: () => { sess.learn.forEach((x) => undoChoice(x, false)); redraw(); } }, 'Clear')),
        n ? sess.learn.slice(-4).reverse().map((lemma) => { const m = meaningOf(lemma, lemma); return h('div', { class: 'cw-li' }, h('div', { class: 'grow stack', style: { gap: 0 } }, h('b', null, label(lemma), h('span', { class: 'cw-lv' }, { seen: 'New', recognize: 'Recognize', recall: 'Recall' }[sess.lv[lemma] || 'seen'])), m ? h('span', { class: 'small' }, m) : h('i', { class: 'small muted' }, 'meaning to fill')), h('button', { class: 'gx', 'aria-label': `Don’t learn ${lemma}`, onclick: () => undoChoice(lemma) }, icon('close', 12))); })
          : h('p', { class: 'small muted', style: { margin: 0 } }, `Press New, Recognize or Recall (1–3) on ${unit} you want to learn; they collect here.`),
        n > 4 && h('span', { class: 'small muted' }, `+ ${n - 4} more`),
        h('div', { class: 'grow' }),
        h('button', { class: 'btn-ghost glass cw-make', disabled: !n || null, onclick: () => makeCards(false) }, n ? `Make ${plural(n, 'card')}` : 'Make cards'),
        n > 0 && h('div', { class: 'cw-pace small' }, paceFor(), h('div', { class: 'row', style: { gap: '14px', marginTop: '6px' } },
          h('button', { class: 'btn-link small', onclick: () => makeCards(true) }, 'Put these first'),
          h('a', { class: 'small', href: '#/settings?s=study', style: { fontWeight: 800 } }, 'Change the pace')))));
  };

  /* ── Phone: one word at a time ── */
  // A card on a small stack; swipe right (or →) to practise it, left (or ←) if you know it, Later
  // between. After Practice a slim bar asks where to start (Seen picked); otherwise one line, with
  // Undo either way. The first few visits the card wiggles once to show it moves.
  const phoneEl = h('div', { class: 'cw-phone' });
  const LV = [['seen', 'Seen', 'new cards'], ['recognize', 'Recognize', 'I get it when I see it'], ['recall', 'Recall', 'I can say it']];
  const SAID = { known: 'you know it', later: 'for later', use: 'you use it' };
  const WIGGLE = 'palabrista.cwWiggle';
  let wiggle = !matchMedia('(prefers-reduced-motion: reduce)').matches && Number(localStorage.getItem(WIGGLE) || 0) < 3;
  let showAll = false;
  const drawPhone = () => {
    rows = inBand();
    const todo = rows.filter((r) => !r.c && !r.mine);
    const cur = todo[0];
    const m = cur ? meaningOf(cur.w, cur.lemma) : '';
    const tally = h('p', { class: 'cw-tally small' }, `${todo.length} left here · `, h('b', null, sess.known.length + sess.use.length), ' known · ', h('b', null, sess.practice.length + sess.learn.length), ' to practise · ', h('b', null, sess.later.length), ' later');
    const card = cur
      ? h('div', { class: 'cw-stack' },
        h('div', { class: 'cw-plate p2', 'aria-hidden': 'true' }), h('div', { class: 'cw-plate p1', 'aria-hidden': 'true' }),
        h('section', { class: 'card cw-focus' },
          h('span', { class: 'small muted' }, `#${cur.rank.toLocaleString('en-US')}`),
          h('div', { class: 'cw-wordbox' }, fitText(h('h2', { class: 'cw-big fit' }, label(cur.w)), { lang: l.code })),
          peeked.has(cur.lemma)
            ? h('p', { class: 'cw-meaning' }, m || h('i', { class: 'muted' }, 'No meaning yet'))
            : h('button', { class: 'cw-peek2', onclick: () => { peeked.add(cur.lemma); drawPhone(); } }, 'Tap to see the meaning · swipe to sort')))
      : h('section', { class: 'card pad stack' }, h('b', null, `Every ${unit.slice(0, -1)} in ${bandLabel(band)} is sorted.`), (() => { const nx = bands[bands.indexOf(band) + 1]; return nx && h('a', { href: `#/l/${id}/common?b=${nx[0]}`, style: { fontWeight: 800 } }, `Next: ${bandLabel(nx)} →`); })());
    const btns = cur && h('div', { class: 'cw-circles' },
      h('button', { class: 'cw-cbtn know', onclick: () => fling(-1, 'known') }, h('span', { class: 'cw-rb' }, '←'), 'I know it'),
      h('button', { class: 'cw-later', onclick: () => fling(0, 'later') }, 'Later'),
      h('button', { class: 'cw-cbtn prac', onclick: () => fling(1, 'practice') }, h('span', { class: 'cw-rb' }, '→'), 'Practice'));
    // What the last sort did, with Undo; after Practice, where to start.
    const last = sess.undo.at(-1);
    const undo = () => { const d = lastSort?.dir || 0; lastSort = null; undoLast(); flyBack = d; drawPhone(); };
    const after = lastSort && last?.lemma === lastSort.lemma && (last.kind === 'practice'
      ? h('div', { class: 'cw-choose', role: 'status' },
        h('div', { class: 'row between' }, h('span', null, h('b', null, label(last.lemma)), ' · start it at'), h('button', { class: 'cw-undo', onclick: undo }, '↶ Undo')),
        h('div', { class: 'cw-segs', role: 'radiogroup', 'aria-label': 'Start it at' }, LV.map(([k, t, d]) => h('button', {
          class: `cw-seg${(sess.lv[last.lemma] || 'seen') === k ? ' on' : ''}`, role: 'radio', 'aria-checked': String((sess.lv[last.lemma] || 'seen') === k),
          onclick: () => { if ((sess.lv[last.lemma] || 'seen') !== k) { act(last.lemma, 'practice', k); lastSort = { ...lastSort }; drawPhone(); } },
        }, h('b', null, t), h('small', null, signs ? d.replace('see it', 'see the sign') : d)))))
      : h('div', { class: 'cw-choose line', role: 'status' }, h('span', null, h('b', null, label(last.lemma)), ' · ', SAID[last.kind] || ''), h('button', { class: 'cw-undo', onclick: undo }, '↶ Undo')));
    const next = rows.filter((r) => r !== cur && !r.c && !r.mine);
    fill(phoneEl,
      tally,
      card,
      btns,
      after,
      cur && next.length > 0 && h('p', { class: 'cw-next small' }, 'Up next: ', next.slice(0, 3).map((r) => label(r.w)).join(' · '), ' · ', h('button', { class: 'btn-link small', onclick: () => { showAll = !showAll; drawPhone(); } }, showAll ? 'hide' : 'see all')),
      showAll && h('section', { class: 'glass cw-plist' }, rows.filter((r) => r !== cur).slice(0, 30).map((r) => h('div', { class: `cw-prow${r.mine ? ' mine' : ''}` },
        h('span', { class: 'tiny muted' }, `#${r.rank}`), h('b', null, label(r.w)), h('span', { class: 'grow' }),
        r.c ? h('span', { class: 'tiny muted' }, { known: 'known', use: 'use', seen: 'practise · Seen', recognize: 'practise · Recognize', recall: 'practise · Recall', later: 'later' }[r.c]) : r.mine ? h('span', { class: 'tiny muted' }, 'already yours') : null))),
      // Words collected on the desktop list still need making into cards.
      sess.learn.length > 0 && h('div', { class: 'cw-pbar glass' }, h('span', null, h('b', null, `${sess.learn.length} to learn`)), h('button', { class: 'btn-link', onclick: () => makeCards(false) }, h('b', null, 'Make cards →'))));
    wireSwipe();
    // Keep the start-it-at bar clear of the tab bar on short phones.
    if (after) requestAnimationFrame(() => phoneEl.querySelector('.cw-choose')?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }));
    const el = phoneEl.querySelector('.cw-focus');
    if (el && flyBack && !still) {
      el.style.transition = 'none';
      el.style.transform = `translateX(${flyBack * innerWidth}px) rotate(${flyBack * 14}deg)`;
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = 'transform .35s cubic-bezier(.3, 1.3, .5, 1)'; el.style.transform = ''; }));
    } else if (el && wiggle) {
      wiggle = false;
      localStorage.setItem(WIGGLE, String(Number(localStorage.getItem(WIGGLE) || 0) + 1));
      el.classList.add('wiggle');
    } else if (el && !still && lastSort) el.parentElement.classList.add('rise');
    flyBack = null;
  };
  let flyBack = null;

  // The swipe: only the card moves. It tilts and blushes rose toward Practice (grey toward I know
  // it), and that button deepens. Past a third of its width (or a flick) it flies off; short of
  // that it springs back. Vertical drags still scroll.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastSort = null;
  function fling(dir, kind) {
    const card = phoneEl.querySelector('.cw-focus');
    const w = card && rows.find((r) => !r.c && !r.mine)?.w;
    if (!card || !w) return;
    const done = () => { act(w, kind); lastSort = { lemma: lem(w), kind, dir }; drawPhone(); };
    if (!dir) { card.style.transition = 'transform .22s, opacity .22s'; card.style.transform = 'translateY(16px) scale(.96)'; card.style.opacity = '0'; return setTimeout(done, 200); }
    card.style.transition = `transform ${still ? 180 : 260}ms cubic-bezier(.4, .1, .6, 1), opacity 260ms`;
    card.style.transform = `translateX(${dir * innerWidth * 1.1}px)${still ? '' : ` rotate(${dir * 14}deg)`}`;
    card.style.opacity = '0';
    setTimeout(done, still ? 180 : 240);
  }
  function wireSwipe() {
    const card = phoneEl.querySelector('.cw-focus');
    if (!card) return;
    const know = phoneEl.querySelector('.cw-cbtn.know'), prac = phoneEl.querySelector('.cw-cbtn.prac');
    let x0 = 0, y0 = 0, t0 = 0, dx = 0, mode = null; // mode: null (undecided) | 'x' (swiping) | 'y' (scrolling)
    const set = () => {
      card.style.transform = `translateX(${dx}px) rotate(${still ? 0 : dx / 22}deg)`;
      const k = Math.min(1, Math.abs(dx) / (card.offsetWidth / 3));
      card.style.background = dx > 0 ? `linear-gradient(90deg, #fff 45%, rgba(251, 227, 222, ${k}))` : dx < 0 ? `linear-gradient(270deg, #fff 45%, rgba(228, 233, 234, ${k}))` : '';
      prac.classList.toggle('hot', dx > 0 && k > 0.5);
      know.classList.toggle('hot', dx < 0 && k > 0.5);
    };
    const start = (x, y) => { x0 = x; y0 = y; t0 = performance.now(); dx = 0; mode = null; card.style.transition = 'none'; card.classList.remove('wiggle'); };
    const move = (x, y, e) => {
      if (mode === 'y') return;
      const mx = x - x0, my = y - y0;
      if (!mode) {
        if (Math.hypot(mx, my) < 10) return;
        mode = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
        if (mode === 'y') return;
      }
      e.cancelable && e.preventDefault();
      dx = mx;
      set();
    };
    const end = () => {
      if (mode !== 'x') { mode = null; return; }
      mode = null;
      const fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.6 && Math.abs(dx) > 40;
      if (Math.abs(dx) > card.offsetWidth / 3 || fast) return fling(dx > 0 ? 1 : -1, dx > 0 ? 'practice' : 'known');
      card.style.transition = still ? 'transform .15s' : 'transform .35s cubic-bezier(.3, 1.6, .5, 1)';
      dx = 0;
      set();
    };
    card.addEventListener('touchstart', (e) => start(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    card.addEventListener('touchmove', (e) => move(e.touches[0].clientX, e.touches[0].clientY, e), { passive: false });
    card.addEventListener('touchend', end);
    card.addEventListener('touchcancel', end);
    card.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' || e.target.closest('button')) return; start(e.clientX, e.clientY); card.setPointerCapture(e.pointerId); });
    card.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && e.buttons) move(e.clientX, e.clientY, e); });
    card.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') end(); });
  }

  const redraw = () => { if (wide()) { drawRows(); drawSides(); } else drawPhone(); };

  // Keys (desktop): ↑ ↓ move, K I know it, L learn, Space later, P peek, Z undo.
  const onKey = (e) => {
    if (!wide() || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.querySelector('.sheet-wrap')) return;
    const r = rows[cursor];
    const k = e.key.toLowerCase();
    if (k === 'arrowdown' || k === 'arrowup') { e.preventDefault(); cursor = Math.max(0, Math.min(rows.length - 1, cursor + (k === 'arrowdown' ? 1 : -1))); drawRows(); return; }
    if (k === 'z') return undoLast();
    if (!r || r.mine) return;
    const go = (kind) => { act(r.w, kind); if (choice(r.lemma)) { cursor++; drawRows(); } };
    if (k === 'k' || k === '4') go('known');
    else if (k === 'l' || k === '1') go('seen');
    else if (k === '2') go('recognize');
    else if (k === '3') go('recall');
    else if (k === ' ') { e.preventDefault(); go('later'); }
    else if (k === 'p') { peeked.add(r.lemma); drawRows(); }
  };
  addEventListener('keydown', onKey);

  const bandPick = h('label', { class: 'glass cw-bandpick' }, h('span', null, bandLabel(band), ' ▾'),
    h('select', { 'aria-label': 'Which stretch', onchange: (e) => app.go(`#/l/${id}/common?b=${e.target.value}`) }, bands.map((b) => h('option', { value: b[0], selected: b === band || null }, bandLabel(b)))));

  redraw();
  const isWide = wide();
  return {
    el: isWide
      ? screen({
        back: { href: `#/l/${id}/goals`, label: 'Goals' }, tag: signs ? 'Everyday ASL' : `Everyday ${langEn(l)}`, wide: true,
        body: [h('div', { class: 'page-top' }, h('h1', { class: 'title' }, `Go through the common ${unit}`),
          h('span', { class: 'small cw-note' }, `Most common first, from ${signs ? 'how often deaf signers see them' : 'TV, news and Wikipedia together'}. Sort each one; the ones you learn become cards.`)),
        h('div', { class: 'cw-grid' }, jumpEl,
          h('section', { class: 'card cw-list' }, headEl, listEl,
            h('div', { class: 'cw-keys tiny' }, [['↑ ↓', 'move'], ['1–3', 'New, Recognize, Recall'], ['4 or K', 'Know it'], ['Space', 'later: low priority'], ['P', 'peek'], ['Z', 'undo']].map(([a, b]) => h('span', null, h('b', null, a), ' ', b)))),
          sideEl)],
        nav: langNav(id, 'goals'),
      })
      : screen({ back: { href: `#/l/${id}/goals`, label: 'Goals' }, title: `Common ${unit}`, right: bandPick, body: phoneEl }),
    // Sorting writes records; this screen redraws its own parts, so a sync mustn't redraw it under her.
    update: () => {},
    destroy: () => { removeEventListener('keydown', onKey); io.disconnect(); clock.stop(); },
  };
}
