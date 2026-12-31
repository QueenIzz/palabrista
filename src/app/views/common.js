// Common words: go through the list, most common first, one stretch at a time, one word at a time:
// I know it (marked known), Practice (cards made at once, starting at Seen, Recognize or Recall),
// or Later (cards made now, low priority). Swipe or tap on a phone; drag or keys on a desktop, with
// the stretches on the left and this session's trail on the right.

import { h, fitText, fill, screen, langNav, toast, plural, langEn, STAGE, sheet, field, textarea, smallButton, roseButton, icon } from '../ui.js';
import * as q from '../../data/queries.js';
import { fold } from '../../model/text.js';
import { BANDS, bandLabel, stageBar } from './goals.js';
import { coverage } from './words.js';
import { lookupUrl } from './library.js';
import { addSheet } from './add.js';
import { activeTimer, recentlyActive, timeCarry } from '../timer.js';
import * as feel from '../feel.js';

const sessionKey = (id) => `palabrista.common.${id}`;
const wide = () => matchMedia('(min-width: 900px)').matches;

export function commonView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const freqList = q.frequencyList(store, id);
  const freq = freqList?.words || [];
  const unit = l.signed ? 'signs' : 'words';
  if (!freq.length) {
    return { el: screen({ back: { href: `#/l/${id}/goals`, label: 'Goals' }, title: `Common ${unit}`, body: h('section', { class: 'card pad' }, `There’s no list of common ${unit} for ${l.name} yet.`), nav: langNav(id, 'goals', () => addSheet(app, l)) }) };
  }
  // Sorting words is study time; it logs itself.
  const clock = activeTimer(recentlyActive, (s) => { q.logAutoTime(app.store, id, 'Study', s, { carry: timeCarry }); });
  const lem = q.listLemma(store, id);
  const meanings = freqList.meanings || {};
  const phrases = freqList.phrases || [];
  const phraseMeanings = new Map(phrases.map((p) => [fold(p.text), p.meaning]));
  const bands = BANDS.filter(([a]) => a <= freq.length).map(([a, b]) => [a, Math.min(b, freq.length)]);
  const band = bands.find(([a]) => a === Number(query.b)) || bands[0];
  const sess = { known: [], learn: [], practice: [], later: [], use: [], hidden: [], lv: {}, start: null, undo: [], ...JSON.parse(sessionStorage.getItem(sessionKey(id)) || 'null') };
  const save = () => sessionStorage.setItem(sessionKey(id), JSON.stringify(sess));
  const flipped = new Set(); // words whose card is showing its back (the meaning)
  const signs = !!l.signed;
  const label = (w) => (signs ? w.toUpperCase() : w);

  // What each word of the list is to her right now.
  const wordOf = (lemma) => store.get(`word:${id}:${fold(lemma)}`);
  const hiddenSet = () => q.hiddenWords(store, id);
  const stageOf = () => { const m = q.stageMap(store, id); return (lemma) => m.get(fold(lemma)) ?? 0; };
  const activeFreq = () => { const hset = hiddenSet(); return hset.size ? freq.filter((w) => !hset.has(lem(w))) : freq; };
  const cov = () => coverage(activeFreq(), (w) => stageOf()(lem(w)));
  if (sess.start == null) { sess.start = cov(); save(); }
  // Her choices: a stage (Seen, Recognize, Recall: collected, then made into cards; Use and Known:
  // saved at once), Later, or Hide ("Not useful"). A stage is a floor: the word still moves up as its cards hold.
  const LEARN = ['seen', 'recognize', 'recall'];
  const FLOOR = { seen: 1, recognize: 2, recall: 3, use: 4 };
  const LISTS = ['learn', 'practice', 'known', 'use', 'later', 'hidden'];
  const choice = (lemma) => (sess.learn.includes(lemma) || sess.practice.includes(lemma) ? sess.lv[lemma] || 'seen' : sess.known.includes(lemma) ? 'known' : sess.use.includes(lemma) ? 'use' : sess.later.includes(lemma) ? 'later' : sess.hidden.includes(lemma) ? 'hide' : null);
  const meaningOf = (w, lemma) => wordOf(lemma)?.meaning || meanings[w] || meanings[lemma] || phraseMeanings.get(fold(w)) || '';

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
      const m = meaningOf(w, lemma);
      const wk = q.ensureWord(store, id, lemma, m ? { meaning: m } : {});
      if (FLOOR[lv] > 1) store.update(wk, (x) => ({ ...x, stageFloor: FLOOR[lv] }));
      const [rec, prod] = signs ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce'];
      const hasM = !!(wordOf(lemma)?.meaning || m || signs);
      q.addWordCards(store, id, lemma, lv === 'seen' ? (hasM ? [rec, prod] : [rec]) : (hasM ? [prod] : [rec]));
      step.cards = store.keys('card:').filter((k) => !before.has(k));
      sess.practice.push(lemma);
      sess.lv[lemma] = lv;
    }
    if (kind === 'later') {
      const m = meaningOf(w, lemma);
      q.ensureWord(store, id, lemma, m ? { meaning: m } : {});
      const before = new Set(store.keys('card:'));
      const hasM = !!(wordOf(lemma)?.meaning || m);
      q.addWordCards(store, id, lemma, signs ? ['sign-recognize'] : (hasM ? ['recognize', 'produce'] : ['recognize']));
      q.setPriority(store, id, lemma, 'later');
      step.cards = store.keys('card:').filter((k) => !before.has(k));
      sess.later.push(lemma);
    }
    if (kind === 'hide') {
      q.hideWord(store, id, lemma);
      sess.hidden.push(lemma);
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
      if (st.kind === 'hide') {
        q.unhideWord(store, id, lemma);
      } else if (!LEARN.includes(st.kind)) {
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
      const m = meaningOf(lemma, lemma);
      const key = q.ensureWord(store, id, lemma, m ? { meaning: m } : {});
      if (FLOOR[lv] > 1) store.update(key, (x) => ({ ...x, stageFloor: FLOOR[lv] }));
      // Seen: both cards. Recognize or Recall: she has the meaning, so the card that asks for the word.
      const [rec, prod] = signs ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce'];
      const hasM = !!(wordOf(lemma)?.meaning || m || signs);
      q.addWordCards(store, id, lemma, lv === 'seen' ? (hasM ? [rec, prod] : [rec]) : (hasM ? [prod] : [rec]));
      if (first) q.setPriority(store, id, lemma, 'first');
    }
    sess.undo = sess.undo.filter((s) => !LEARN.includes(s.kind));
    sess.learn = [];
    sess.lv = {};
    save();
    toast(`${plural(n, 'word')} added. ${first ? 'They go first.' : pace}`);
    redraw();
  };

  /* ── Rows (desktop + phone) ── */
  // Single words in this band, interleaved with curated phrases whose `at` rank falls in the band.
  const inBand = () => {
    const st = stageOf();
    const hset = hiddenSet();
    const out = [];
    const bandPhrases = phrases.filter((p) => p.at >= band[0] && p.at <= band[1]).sort((a, b) => a.at - b.at);
    let pi = 0;
    const pushItem = (w, rank, isPhrase) => {
      const lemma = isPhrase ? fold(w) : lem(w);
      if (hset.has(lemma) && !sess.hidden.includes(lemma)) return;
      const rec = wordOf(lemma);
      const c = choice(lemma);
      const mine = !c && !!rec;
      const low = rec?.priority === 'later';
      out.push({ w, lemma, rank, isPhrase, c, mine, low, stage: st(lemma) });
    };
    const slice = freq.slice(band[0] - 1, band[1]);
    slice.forEach((w, i) => {
      const r = band[0] + i;
      while (pi < bandPhrases.length && bandPhrases[pi].at <= r) {
        pushItem(bandPhrases[pi].text, bandPhrases[pi].at, true);
        pi++;
      }
      pushItem(w, r, false);
    });
    while (pi < bandPhrases.length) {
      pushItem(bandPhrases[pi].text, bandPhrases[pi].at, true);
      pi++;
    }
    return out;
  };
  let rows = [];

  /* ── Flag meaning sheet ── */
  function openFlagSheet(cur, curMeaning) {
    const note = textarea({ placeholder: 'Optional: what should this say instead? (saved for the next word-list update)', style: { minHeight: '84px' } });
    const s = sheet(h('div', { class: 'stack' },
      h('div', { class: 'sheet-head' }, h('h2', null, `Flag “${label(cur.w)}”`), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'Current definition: ', h('b', { class: 'ink' }, curMeaning || 'none')),
      field('What’s off or better? (optional)', note),
      h('div', { class: 'row wrap', style: { gap: '8px' } },
        roseButton('Flag definition', {
          onclick: () => {
            q.flagMeaning(store, id, cur.lemma, { meaning: curMeaning, note: note.value });
            feel.check(store);
            s.close();
            toast(`Flagged “${label(cur.w)}” for review.`);
            redraw();
          },
        }),
        smallButton('Look it up ↗', { href: lookupUrl(l, cur.w), target: '_blank', rel: 'noopener' }))), { label: 'Flag meaning' });
  }

  /* ── Sides (desktop) ── */
  // Left: where you are in the list. Right: this session, the words sorted so far, newest first.
  const sideEl = h('section', { class: 'card pad cw-sess2' });
  const jumpEl = h('section', { class: 'card pad cw-jump' });
  const TAG = { known: ['I know it', ''], later: ['Later', ''], hide: ['Hidden', ''], use: ['You use it', ''], seen: ['Practice · Seen', 'p'], recognize: ['Practice · Recognize', 'p'], recall: ['Practice · Recall', 'p'] };
  const drawSides = () => {
    const st = stageOf();
    const hset = hiddenSet();
    const now = cov();
    const yours = (b) => {
      const ws = freq.slice(b[0] - 1, b[1]).filter((w) => !hset.has(lem(w)));
      const s = ws.map((w) => st(lem(w)));
      return [s, s.length ? Math.round((100 * s.filter(Boolean).length) / s.length) : 100];
    };
    fill(jumpEl,
      h('div', { class: 'row between' }, h('h3', null, 'Jump to'), !signs && h('span', { class: 'small muted' }, `${Math.round(now * 100)}% of everyday speech`)),
      h('div', { class: 'cw-bands' }, bands.map((b) => { const [s, p] = yours(b); return h('a', { class: `cw-band${b === band ? ' on' : ''}`, href: `#/l/${id}/common?b=${b[0]}` }, h('div', { class: 'row between' }, h('b', null, bandLabel(b)), h('span', { class: 'small muted' }, `${p}% yours`)), stageBar(s)); })),
      h('div', { class: 'glegend' }, [5, 4, 3, 2, 1].map((s) => h('span', null, h('i', { style: { background: STAGE[s].bg } }), STAGE[s].name))));
    const sorted = sess.undo.slice().reverse();
    const n = sess.practice.length + sess.learn.length;
    fill(sideEl,
      h('h3', null, 'This session'),
      h('div', { class: 'cw-tiles' },
        h('div', null, h('span', { class: 'cw-n' }, sess.known.length + sess.use.length), h('span', { class: 'tiny' }, 'known')),
        h('div', { class: 'rose' }, h('span', { class: 'cw-n' }, n), h('span', { class: 'tiny' }, 'to practise')),
        h('div', null, h('span', { class: 'cw-n' }, sess.later.length), h('span', { class: 'tiny' }, 'later'))),
      !signs && sorted.length > 0 && h('span', { class: 'small muted' }, `Everyday ${langEn(l)}: ${(sess.start * 100).toFixed(1)}% → ${(now * 100).toFixed(1)}%`),
      sorted.length ? h('span', { class: 'tiny muted' }, 'Sorted, newest first') : h('p', { class: 'small muted', style: { margin: 0 } }, `${unit[0].toUpperCase()}${unit.slice(1)} you sort show up here.`),
      h('div', { class: 'cw-trail' }, sorted.slice(0, 40).map((st, i) => {
        const [t, c] = TAG[LEARN.includes(st.kind) ? st.kind : st.kind === 'practice' ? sess.lv[st.lemma] || 'seen' : st.kind] || ['', ''];
        return h('div', { class: `cw-tr${i === 0 && lastSort?.lemma === st.lemma ? ' new' : ''}` },
          h('a', { href: `#/l/${id}/word/${encodeURIComponent(st.lemma)}` }, label(st.lemma)), h('span', { class: `cw-tag ${c}` }, t));
      })),
      h('div', { class: 'grow' }),
      // Words collected before the redesign still need making into cards.
      sess.learn.length > 0 && h('button', { class: 'btn-ghost glass', onclick: () => makeCards(false) }, `Start ${plural(sess.learn.length, 'word')} from earlier`),
      h('span', { class: 'tiny muted' }, 'Practice words join your review straight away, starting with your new words each day.'));
  };

  /* ── Phone: one word at a time ── */
  // A card on a small stack; swipe right (or →) to practise it, left (or ←) if you know it, Later
  // between. After Practice, the card underneath is about the same word and asks where it should
  // start; the next word waits until she picks. Then one line says what happened, with Undo. The
  // first few visits the card wiggles once to show it moves.
  const phoneEl = h('div', { class: 'cw-phone' });
  const LV = [['seen', 'Seen', 'start fresh'], ['recognize', 'Recognize', 'I get it when I see it'], ['recall', 'Recall', 'I can say it']];
  const SAID = { known: 'you know it', later: 'for later', hide: 'hidden (not useful)', use: 'you use it' };
  const WIGGLE = 'palabrista.cwWiggle';
  let wiggle = !matchMedia('(prefers-reduced-motion: reduce)').matches && Number(localStorage.getItem(WIGGLE) || 0) < 3;
  let showAll = false;
  const drawPhone = () => {
    rows = inBand();
    const todo = rows.filter((r) => !r.c && !r.mine);
    const cur = todo[0];
    const m = cur ? meaningOf(cur.w, cur.lemma) : '';
    const back = !!cur && flipped.has(cur.lemma);
    const big = wide();
    const kb = (k) => big && h('kbd', { class: 'cw-kb' }, k);
    const tally = !big && h('p', { class: 'cw-tally small' }, `${todo.length} left here · `, h('b', null, sess.known.length + sess.use.length), ' known · ', h('b', null, sess.practice.length + sess.learn.length), ' to practise · ', h('b', null, sess.later.length), ' later');
    const isFlagged = cur && !!store.get(`wordflag:${id}:${fold(cur.lemma)}`);
    const last = sess.undo.at(-1);
    const asking = choosing && last?.kind === 'practice' && last.lemma === choosing;
    const card = asking ? pickCard(last.lemma, kb) : cur
      ? h('div', { class: 'cw-stack' },
        h('div', { class: 'cw-plate p2', 'aria-hidden': 'true' }), h('div', { class: 'cw-plate p1', 'aria-hidden': 'true' }),
        h('section', {
          class: `card cw-focus${back ? ' is-flipped' : ''}`, tabindex: '0', role: 'group',
          'aria-label': back ? `${label(cur.w)}: ${m || 'no meaning yet'}. Enter flips back.` : `${label(cur.w)}. Enter shows the meaning.`,
          onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget && !e.repeat) { e.preventDefault(); flipCard(); } },
        },
          h('div', { class: 'cw-top' },
            h('span', { class: 'small muted' }, `#${cur.rank.toLocaleString('en-US')}`, back && [' · ', h('span', { lang: l.code }, label(cur.w))]),
            cur.isPhrase && h('span', { class: 'cw-pill-phrase' }, 'phrase')),
          h('div', { class: 'cw-wordbox' }, back
            ? fitText(h('p', { class: `cw-def fit${m.length > 28 ? ' long' : ''}${m ? '' : ' none'}` }, m || 'No meaning yet'), { min: 0.72, lang: 'en' })
            : fitText(h('h2', { class: 'cw-big fit' }, label(cur.w)), { lang: l.code })),
          back
            ? h('div', { class: 'cw-foot' },
              h('a', { class: 'cw-lookup', href: lookupUrl(l, cur.w), target: '_blank', rel: 'noopener', draggable: 'false', onclick: (e) => e.stopPropagation() }, 'Look it up ↗'),
              h('span', { class: 'cw-cue' }, icon('flip', 14), h('span', null, big ? 'Click card to flip back' : 'Tap card to flip back')))
            : h('div', { class: 'cw-foot' },
              h('span', { class: 'cw-cue' }, icon('flip', 14), h('span', null, big ? ['Click card or press ', kb('P'), ' to flip · drag to sort'] : 'Tap card to flip · swipe to sort')))))
      : (() => {
        if (sess.undo.length > 0 && lastSort) feel.complete(store);
        const nx = bands[bands.indexOf(band) + 1];
        const np = sess.practice.length;
        const startInfo = q.newCardsStart(store, id);
        return h('section', { class: 'card cw-done' }, h('span', { class: 'small muted' }, bandLabel(band)), h('h2', null, 'All sorted'),
          h('p', null, np ? [h('b', null, np), startInfo.paused ? ' to practise (new words per day is set to 0 in Settings).' : ` to practise: they start ${startInfo.catchingUp ? 'after you catch up on reviews' : startInfo.offset > 1 ? `around ${q.dayText(startInfo.offset)}` : q.dayText(startInfo.offset)}, with your new words each day.`] : `Every ${unit.slice(0, -1)} here is sorted.`, sess.later.length ? [' ', h('b', null, sess.later.length), ' for later.'] : ''),
          h('div', { class: 'row', style: { gap: '10px', justifyContent: 'center', flexWrap: 'wrap' } },
            nx && h('a', { class: 'btn-coral', href: `#/l/${id}/common?b=${nx[0]}` }, `Next: ${bandLabel(nx)} →`),
            h('a', { class: 'btn-ghost glass', href: `#/l/${id}/goals` }, 'Back to Goals')));
      })();
    const btns = !asking && cur && h('div', { class: 'cw-circles' },
      h('button', { class: 'cw-cbtn know', onclick: () => fling(-1, 'known') }, h('span', { class: 'cw-rb' }, '←'), h('span', null, 'I know it ', kb('K'))),
      h('button', { class: 'cw-later', onclick: () => fling(0, 'later') }, 'Later ', kb('Space')),
      h('button', { class: 'cw-cbtn prac', onclick: () => fling(1, 'practice') }, h('span', { class: 'cw-rb' }, '→'), h('span', null, 'Practice ', kb('L'))));
    const utilRow = !asking && cur && h('div', { class: 'cw-util' },
      h('button', { type: 'button', class: 'cw-util-btn', onclick: () => fling(0, 'hide') }, 'Not useful'),
      h('button', { type: 'button', class: `cw-util-btn${isFlagged ? ' on' : ''}`, onclick: () => openFlagSheet(cur, m) }, isFlagged ? 'Flagged ✓' : 'Flag meaning'));
    // What the last sort did, with Undo.
    const after = !asking && lastSort && last?.lemma === lastSort.lemma
      && h('div', { class: 'cw-choose line', role: 'status' }, h('span', null, h('b', null, label(last.lemma)), ' · ', last.kind === 'practice' ? `starts at ${LV.find(([k]) => k === (sess.lv[last.lemma] || 'seen'))[1]}` : SAID[last.kind] || ''), h('button', { class: 'cw-undo', onclick: undoSort }, '↶ Undo ', kb('Z')));
    const next = rows.filter((r) => r !== cur && !r.c && !r.mine);
    fill(phoneEl,
      tally,
      card,
      btns,
      utilRow,
      after,
      asking && h('p', { class: 'cw-pick-hint small' }, big ? ['Click one, or press ', kb('L'), ' again for Seen'] : 'Tap one, or swipe right again for Seen'),
      !big && !asking && cur && next.length > 0 && h('p', { class: 'cw-next small' }, 'Up next: ', next.slice(0, 3).map((r) => label(r.w)).join(' · '), ' · ', h('button', { class: 'btn-link small', onclick: () => { showAll = !showAll; drawPhone(); } }, showAll ? 'hide' : 'see all')),
      !big && !asking && showAll && h('section', { class: 'glass cw-plist' }, next.slice(0, 30).map((r) => h('div', { class: 'cw-prow' },
        h('span', { class: 'tiny muted' }, `#${r.rank}`), h('b', null, label(r.w)), h('span', { class: 'grow' })))),
      // Words collected on the old desktop list still need making into cards.
      !big && sess.learn.length > 0 && h('div', { class: 'cw-pbar glass' }, h('span', null, h('b', null, `${sess.learn.length} to learn`)), h('button', { class: 'btn-link', onclick: () => makeCards(false) }, h('b', null, 'Start practising →'))));
    wireSwipe();
    // Keep the choices (or the Undo line) clear of the tab bar on short phones.
    if ((after || asking) && !justFlipped) requestAnimationFrame(() => phoneEl.querySelector('.cw-choose, .cw-pick')?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }));
    const el = phoneEl.querySelector('.cw-focus');
    if (el && justFlipped) el.classList.add(back ? 'flip-in' : 'flip-out');
    else if (el && flyBack && !still) {
      el.style.transition = 'none';
      el.style.transform = `translateX(${flyBack * innerWidth}px) rotate(${flyBack * 14}deg)`;
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = 'transform .35s cubic-bezier(.3, 1.3, .5, 1)'; el.style.transform = ''; }));
    } else if (el && wiggle) {
      wiggle = false;
      localStorage.setItem(WIGGLE, String(Number(localStorage.getItem(WIGGLE) || 0) + 1));
      el.classList.add('wiggle');
    } else if (el && !still && lastSort) el.parentElement.classList.add('rise');
    flyBack = null;
    justFlipped = false;
  };
  let flyBack = null;
  let justFlipped = false;
  // Turn the top card over: the word on the front, its meaning on the back.
  function flipCard() {
    const cur = rows.find((r) => !r.c && !r.mine);
    if (!cur || flinging || choosing) return;
    const keepFocus = phoneEl.querySelector('.cw-focus')?.matches(':focus-visible');
    if (!flipped.delete(cur.lemma)) flipped.add(cur.lemma);
    feel.flip(store);
    justFlipped = true;
    drawPhone();
    if (keepFocus) phoneEl.querySelector('.cw-focus')?.focus({ preventScroll: true });
  }
  let finishPick = null; // saves a pick whose card is still flying off (leaving the page runs it too)
  let gone = false;
  let choosing = null; // the word whose "Where should it start?" card is up
  const undoSort = () => {
    if (flinging) return;
    const d = lastSort?.dir || 0;
    lastSort = null;
    choosing = null;
    feel.flip(store);
    undoLast();
    flyBack = d;
    redraw();
  };
  // The word is already saved at Seen when this card shows, so leaving here loses nothing.
  function pickCard(lemma, kb) {
    const m = meaningOf(lemma, lemma);
    return h('div', { class: 'cw-stack' },
      h('div', { class: 'cw-plate p2', 'aria-hidden': 'true' }), h('div', { class: 'cw-plate p1', 'aria-hidden': 'true' }),
      h('section', { class: 'card cw-focus cw-pick' },
        h('div', { class: 'cw-top' }, h('span', { class: 'small muted' }, 'Practice'), h('button', { class: 'cw-undo', onclick: undoSort }, '↶ Undo ', kb('Z'))),
        fitText(h('h2', { class: 'cw-pick-word fit' }, label(lemma)), { lang: l.code }),
        m && h('p', { class: 'cw-pick-mean' }, m),
        h('p', { class: 'cw-pick-q', role: 'status' }, 'Where should it start?'),
        h('div', { class: 'cw-opts', role: 'group', 'aria-label': 'Where should it start?' }, LV.map(([k, t, d], i) => h('button', { class: 'cw-opt', onclick: () => pick(k) },
          h('i', { style: { background: STAGE[FLOOR[k]].bg }, 'aria-hidden': 'true' }),
          h('span', null, h('b', null, t), h('small', null, signs ? d.replace('see it', 'see the sign') : d)),
          kb(String(i + 1)))))));
  }
  // Her pick sends the card off to the right, after the word card, and the next word comes up.
  function pick(lv) {
    const card = phoneEl.querySelector('.cw-pick');
    const lemma = choosing;
    if (flinging || !card || !lemma) return;
    flinging = true;
    feel.tap(store);
    finishPick = () => {
      finishPick = null;
      flinging = false;
      flingTimer = null;
      choosing = null;
      if ((sess.lv[lemma] || 'seen') !== lv) act(lemma, 'practice', lv);
      else redraw();
    };
    if (still) return finishPick();
    card.style.transition = 'transform 260ms cubic-bezier(.4, .1, .6, 1)';
    card.style.transform = `translateX(${innerWidth * 1.1}px) rotate(14deg)`;
    flingTimer = setTimeout(finishPick, 240);
  }

  // The swipe: only the card moves. It tilts and blushes rose toward Practice (grey toward I know
  // it), and that button deepens. Past a third of its width (or a flick) it flies off; short of
  // that it springs back. Vertical drags still scroll.
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastSort = null;
  let flinging = false;
  let flingTimer = null;
  function fling(dir, kind) {
    if (flinging) return;
    const card = phoneEl.querySelector('.cw-focus');
    const w = card && rows.find((r) => !r.c && !r.mine)?.w;
    if (!card || !w) return;
    flinging = true;
    card.classList.remove('wiggle', 'flip-in', 'flip-out');
    if (!dir) feel.flip(store);
    else feel.grade(store, kind === 'known' ? 4 : 3, sess.undo.length);
    const done = () => { flinging = false; flingTimer = null; lastSort = { lemma: lem(w), kind, dir }; choosing = kind === 'practice' ? lastSort.lemma : null; act(w, kind); };
    if (!dir) {
      if (still) return done();
      card.style.transition = 'transform .22s, opacity .22s';
      card.style.transform = 'translateY(16px) scale(.96)';
      card.style.opacity = '0';
      flingTimer = setTimeout(done, 200);
      return;
    }
    card.style.transition = `transform ${still ? 180 : 260}ms cubic-bezier(.4, .1, .6, 1), opacity 260ms`;
    card.style.transform = `translateX(${dir * innerWidth * 1.1}px)${still ? '' : ` rotate(${dir * 14}deg)`}`;
    // It keeps its colour as it flies off (no fade).
    flingTimer = setTimeout(done, still ? 180 : 240);
  }
  function wireSwipe() {
    const card = phoneEl.querySelector('.cw-focus');
    if (!card) return;
    const asking = card.classList.contains('cw-pick');
    const know = phoneEl.querySelector('.cw-cbtn.know'), prac = phoneEl.querySelector('.cw-cbtn.prac');
    const plate = phoneEl.querySelector('.cw-plate.p1');
    let x0 = 0, y0 = 0, t0 = 0, dx = 0, mode = null; // mode: null (undecided) | 'x' (swiping) | 'y' (scrolling)
    let didDrag = false; // this press moved, so the click that follows it isn't a tap
    let down = false; // a mouse or pen press that began on the card (not on a button)
    const set = () => {
      card.style.transform = `translateX(${dx}px) rotate(${still ? 0 : dx / 22}deg)`;
      const k = Math.min(1, Math.abs(dx) / (card.offsetWidth / 3));
      // The face's own colour blends into rose (Practice) or grey (I know it): opaque all the way, so
      // nothing shows through; a soft glow of the same colour grows under it, and the next card rises behind.
      const mix = (c) => `color-mix(in srgb, rgb(${c.join(', ')}) ${Math.round(k * 100)}%, var(--cw-face))`;
      card.style.background = dx > 0 ? `linear-gradient(90deg, var(--cw-face) 30%, ${mix([248, 208, 200])})` : dx < 0 ? `linear-gradient(270deg, var(--cw-face) 30%, ${mix([222, 229, 231])})` : '';
      card.style.boxShadow = dx ? `0 ${10 + 14 * k}px ${24 + 22 * k}px ${dx > 0 ? `rgba(227, 125, 114, ${0.12 + 0.2 * k})` : `rgba(30, 80, 96, ${0.12 + 0.12 * k})`}` : '';
      if (plate) plate.style.transform = dx ? `translateY(${8 - 6 * k}px) scale(${0.96 + 0.03 * k})` : '';
      if (plate) plate.style.opacity = dx ? String(0.75 + 0.25 * k) : '';
      prac?.classList.toggle('hot', dx > 0 && k > 0.5);
      know?.classList.toggle('hot', dx < 0 && k > 0.5);
    };
    const start = (x, y) => { x0 = x; y0 = y; t0 = performance.now(); dx = 0; mode = null; didDrag = false; card.style.transition = 'none'; card.classList.remove('wiggle', 'flip-in', 'flip-out'); };
    const move = (x, y, e) => {
      if (mode === 'y') return;
      const mx = x - x0, my = y - y0;
      if (!mode) {
        if (Math.hypot(mx, my) < 10) return;
        mode = Math.abs(mx) > Math.abs(my) ? 'x' : 'y';
        didDrag = true;
        if (mode === 'y') return;
      }
      e.cancelable && e.preventDefault();
      dx = asking ? Math.max(0, mx) : mx; // the choose card only goes right (Seen)
      set();
    };
    const end = () => {
      if (mode !== 'x') { mode = null; return; }
      mode = null;
      const fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.6 && Math.abs(dx) > 40;
      if (Math.abs(dx) > card.offsetWidth / 3 || fast) return asking ? pick('seen') : fling(dx > 0 ? 1 : -1, dx > 0 ? 'practice' : 'known');
      card.style.transition = still ? 'transform .15s' : 'transform .35s cubic-bezier(.3, 1.6, .5, 1)';
      dx = 0;
      set();
    };
    card.addEventListener('touchstart', (e) => start(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    card.addEventListener('touchmove', (e) => move(e.touches[0].clientX, e.touches[0].clientY, e), { passive: false });
    card.addEventListener('touchend', end);
    card.addEventListener('touchcancel', end);
    // A captured press sends its click to the card, so one that began on a link waits for a real drag.
    card.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.target.closest('button')) return;
      down = true;
      start(e.clientX, e.clientY);
      if (!e.target.closest('a')) card.setPointerCapture(e.pointerId);
    });
    card.addEventListener('pointermove', (e) => {
      if (!down || e.pointerType === 'touch' || !e.buttons) return;
      move(e.clientX, e.clientY, e);
      if (mode === 'x' && !card.hasPointerCapture(e.pointerId)) card.setPointerCapture(e.pointerId);
    });
    card.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch' && down) { down = false; end(); } });
    // A clean tap or click anywhere on a word card turns it over. Only `click`, which touch sends
    // too, so a tap never flips twice.
    if (!asking) card.addEventListener('click', (e) => { if (!didDrag && !e.target.closest('a, button')) flipCard(); });
  }

  const redraw = () => { if (gone) return; drawPhone(); if (wide()) drawSides(); };

  // Keys (desktop): K or ← I know it, L or → Practice, Space later; on the card after Practice,
  // 1 / 2 / 3 start it at Seen, Recognize, Recall (L or → again: Seen); P flips the card, Z undo.
  // Space does nothing on a link, so it still means Later with the card's "Look it up" focused.
  const onKey = (e) => {
    if (!wide() || e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT|BUTTON|A/.test(document.activeElement?.tagName || '') && !document.activeElement.closest('.cw-lookup') && e.key === ' ' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '') || document.querySelector('.sheet-wrap')) return;
    const k = e.key.toLowerCase();
    const cur = rows.find((r) => !r.c && !r.mine);
    const last = sess.undo.at(-1);
    if (k === 'z') { e.preventDefault(); if (last) undoSort(); return; }
    if (choosing) {
      const lv = LV[Number(k) - 1]?.[0] || (k === 'l' || k === 'arrowright' ? 'seen' : null);
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (lv && !e.repeat) pick(lv);
      return;
    }
    if (!cur) return;
    if (k === 'k' || k === 'arrowleft') { e.preventDefault(); fling(-1, 'known'); }
    else if (k === 'l' || k === 'arrowright') { e.preventDefault(); fling(1, 'practice'); }
    else if (k === ' ') { e.preventDefault(); fling(0, 'later'); }
    else if (k === 'p') { e.preventDefault(); if (!e.repeat) flipCard(); }
  };
  addEventListener('keydown', onKey);

  const bandPick = h('label', { class: 'glass cw-bandpick' }, h('span', null, bandLabel(band), ' ▾'),
    h('select', { 'aria-label': 'Which stretch', onchange: (e) => app.go(`#/l/${id}/common?b=${e.target.value}`) }, bands.map((b) => h('option', { value: b[0], selected: b === band || null }, bandLabel(b)))));

  redraw();
  const isWide = wide();
  return {
    el: isWide
      ? screen({
        back: { href: `#/l/${id}/words`, label: signs ? 'Signs' : 'Words' }, tag: signs ? 'Everyday ASL' : `Everyday ${langEn(l)}`, wide: true,
        body: [
          h('div', { class: 'page-top' },
            h('h1', { class: 'title' }, `Go through the common ${unit}`),
            h('span', { class: 'small cw-note' }, `Most common first, from ${signs ? 'how often deaf signers see them' : 'TV, news and Wikipedia together'}. Sort each one; the ones you choose to practise join your review.`)),
          h('div', { class: 'cw-grid' }, jumpEl, h('div', { class: 'cw-mid' }, phoneEl), sideEl),
        ],
      })
      : screen({
        back: { href: `#/l/${id}/words`, label: signs ? 'Signs' : 'Words' }, title: `Common ${unit}`, right: bandPick,
        body: phoneEl,
      }),
    // Sorting writes records; this screen redraws its own parts, so a sync mustn't redraw it under her.
    update: () => {},
    destroy: () => { gone = true; clearTimeout(flingTimer); finishPick?.(); flinging = false; removeEventListener('keydown', onKey); clock.stop(); },
  };
}
