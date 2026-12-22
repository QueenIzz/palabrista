// The reading view for a text with no video (a story, an article, a book): board 2c on the
// design canvas. The whole chapter sits in one white page in the middle, Contents (or This
// document), Saved from here and Your time on the left, the words she's learning on the right.
// ⤢ Focus view (board 2b, C) hides everything but the text: big type on a light sky, the
// paragraph she's on bright and the others faded, a small glass bar for the timer.

import { h, fill, screen, smallButton, sheet, icon, toast, plural, popMenu, STAGE, undoToast } from '../ui.js';
import * as q from '../../data/queries.js';
import { activeTimer, activeWithin, timeCarry, sourceTimer, startSourceTimer, stopSourceTimer } from '../timer.js';
import { tokenize, findPhrases } from '../../model/text.js';
import { formatTime, paragraphs } from '../../model/transcript.js';
import { captureSheet, TYPES } from './library.js';

const WPM = 150; // reading speed for the minutes-left estimate
const SIZES = ['Smaller', 'Normal', 'Bigger'];
const sizeKey = 'palabrista.read.size';
const focusKey = 'palabrista.read.focus';
const fadeKey = 'palabrista.read.fade';
const posKey = (sid) => `palabrista.read.${sid}`;
const words = (text) => tokenize(text).length;
// "3 · El pueblo", or the title as it is when it already starts with its number ("3. El pueblo").
const numbered = (title, k) => (!title ? `Chapter ${k + 1}` : /^\s*(\d+|[ivxlc]+)\b/i.test(title) ? title : `${k + 1} · ${title}`);

export function readerView(app, l, src) {
  const { store } = app;
  const id = l.id;
  const sid = src.id;
  const tr = () => store.get(`transcript:${sid}`);
  const segs = () => tr()?.segments || [];
  // Chapters: [{ title, start }] (start = first segment). Pasted text has none.
  const chapters = () => (tr()?.chapters?.length > 1 ? tr().chapters : null);
  const chapterOf = (i) => {
    const chs = chapters();
    if (!chs) return 0;
    let c = 0;
    chs.forEach((ch, k) => { if (ch.start <= i) c = k; });
    return c;
  };
  const range = (c) => {
    const chs = chapters();
    if (!chs) return [0, segs().length];
    return [chs[c].start, chs[c + 1]?.start ?? segs().length];
  };

  const saved = Number(localStorage.getItem(posKey(sid))) || 0;
  let pos = Math.min(saved, Math.max(0, segs().length - 1)); // the first sentence on screen
  // A book just added opens at the chapter she chose, with no "left off" line until she's read on.
  const leftOff = chapters()?.some((c) => c.start === pos) ? 0 : pos; // where the "where you left off" line goes, fixed while the page is open
  let ch = chapterOf(pos);
  let picked = null;
  let focus = localStorage.getItem(focusKey) === '1';
  let size = Number(localStorage.getItem(sizeKey) ?? 1);
  const fade = () => localStorage.getItem(fadeKey) !== '0';

  const left = h('div', { class: 'stack rleft' });
  const right = h('div', { class: 'stack rright' });
  const page = h('section', { class: 'card rpage' });
  const phoneTop = h('div', { class: 'rphone stack s' });
  const bar = h('div', { class: 'rbar glass' });
  const hair = h('div', { class: 'rhair' });
  const root = h('div', { class: 'rgrid' }, left, page, right);

  const lem = () => q.lemmatizer(store, id);
  const stageMap = () => q.stageMap(store, id);

  /** Lemmas and saved phrases in the current chapter: learning (stage 1–3) in order met, and new (stage 0). */
  function wordsHere() {
    const [a, b] = range(ch);
    const L = lem();
    const stages = stageMap();
    const learningPhrases = [...stages.entries()].filter(([k, st]) => /\s/.test(k) && st >= 1 && st <= 3).map(([k]) => k);
    const learning = new Map();
    const fresh = new Map();
    const named = q.namesIn(store, id, segs());
    for (let i = a; i < b; i++) {
      const text = segs()[i].text;
      const pHits = learningPhrases.length ? findPhrases(text, learningPhrases, L) : [];
      const covered = new Set();
      for (const m of pHits) {
        for (let k = m.startIdx; k <= m.endIdx; k++) covered.add(k);
        if (!learning.has(m.phrase)) learning.set(m.phrase, { lemma: m.phrase, st: stages.get(m.phrase) ?? 1, at: i });
      }
      for (const [k, t] of tokenize(text).entries()) {
        if (covered.has(k) || named(t.text, text, t.start)) continue;
        const lemma = L(t.text);
        const st = stages.get(lemma) ?? 0;
        if (st >= 1 && st <= 3 && !learning.has(lemma)) learning.set(lemma, { lemma, st, at: i });
        if (st === 0 && !fresh.has(lemma)) fresh.set(lemma, { lemma, text: t.text, at: i });
      }
    }
    return { learning: [...learning.values()], fresh: [...fresh.values()] };
  }

  const percent = () => Math.round(((pos + 1) / Math.max(1, segs().length)) * 100);
  const totalWords = () => segs().reduce((n, s) => n + words(s.text), 0);
  const minutesLeft = () => Math.max(1, Math.round(segs().slice(pos).reduce((n, s) => n + words(s.text), 0) / WPM));
  const timeHere = () => {
    const logs = store.list('time:').filter((t) => t.sourceId === sid);
    return { minutes: logs.reduce((n, t) => n + (t.minutes || 0), 0), sittings: logs.length };
  };
  const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`);

  /* ── the text ── */

  function tokens(i, ctx) {
    const seg = segs()[i];
    const { stages, L, named, learningPhrases } = ctx;
    const pHits = learningPhrases.length ? findPhrases(seg.text, learningPhrases, L) : [];
    const hitAt = new Map(pHits.map((m) => [m.startIdx, m]));
    const toks = tokenize(seg.text);
    const out = [];
    let at = 0;
    // Punctuation right after a word stays with it, so "lluvia." never breaks before the dot.
    const glue = (text) => {
      const stick = text.match(/^\S+/)?.[0];
      if (!stick || !out.length || typeof out.at(-1) === 'string') return out.push(text);
      out.push(h('span', { class: 'rw' }, out.pop(), stick));
      if (text.length > stick.length) out.push(text.slice(stick.length));
    };
    for (let k = 0; k < toks.length; k++) {
      const pm = hitAt.get(k);
      if (pm) {
        if (pm.start > at) glue(seg.text.slice(at, pm.start));
        const st = stages.get(pm.phrase) ?? 1;
        const on = picked && picked.seg === i && !(pm.end <= picked.start || pm.start >= picked.end);
        out.push(h('button', { class: `tok phrase-tok s${st} star${on ? ' picked' : ''}`, onclick: () => pick(i, pm.start, pm.end) }, seg.text.slice(pm.start, pm.end)));
        at = pm.end;
        k = pm.endIdx;
        continue;
      }
      const t = toks[k];
      if (t.start > at) glue(seg.text.slice(at, t.start));
      const name = named(t.text, seg.text, t.start);
      const st0 = stages.get(L(t.text)) ?? 0;
      const st = name && st0 === 0 ? 4 : st0;
      const star = !name && st >= 1 && st <= 3;
      const on = picked && picked.seg === i && t.start >= picked.start && t.end <= picked.end;
      const fresh = justSaved && L(t.text) === justSaved;
      out.push(h('button', { class: `tok s${st}${star ? ' star' : ''}${on ? ' picked' : ''}${fresh ? ' just-saved' : ''}`, onclick: () => pick(i, t.start, t.end) }, t.text));
      at = t.end;
    }
    if (at < seg.text.length) glue(seg.text.slice(at));
    return h('span', { class: 'rs', 'data-i': i }, out, ' ');
  }

  const key = () => h('div', { class: 'rkey' },
    h('span', null, h('b', { class: 'tok s0' }, 'new')),
    h('span', null, h('span', { class: 'tok s1' }, 'seen')),
    h('span', null, h('span', { class: 'tok s2' }, 'recognize')),
    h('span', null, h('span', { class: 'tok star' }, 'learning')));

  let lastPageSig = '';
  const pageSig = () => JSON.stringify([ch, picked, tr()?.addedAt || 0, segs().length, [...stageMap().entries()]]);

  function drawPage() {
    const chs = chapters();
    const [a, b] = range(ch);
    const stages = stageMap();
    const L = lem();
    const named = q.namesIn(store, id, segs());
    const learningPhrases = [...stages.entries()].filter(([k, st]) => /\s/.test(k) && st >= 1 && st <= 3).map(([k]) => k);
    const ctx = { stages, L, named, learningPhrases };
    const type = (TYPES[src.type] || TYPES.other).label.split(' /')[0].toUpperCase();
    const eyebrow = chs ? `${type} · CHAPTER ${ch + 1}` : src.url ? `${type} · FROM A LINK` : type;
    const article = h('article', { class: 'rtext' });
    for (const para of paragraphs(segs(), a, b)) {
      if (leftOff > 0 && para.includes(leftOff) && leftOff >= a && leftOff < b) {
        article.append(h('div', { class: 'rleft-off', id: 'left-off' }, h('span', null, 'where you left off')));
      }
      article.append(h('p', { 'data-p': para[0] }, para.map((idx) => tokens(idx, ctx))));
    }
    lastPageSig = pageSig();
    const foot = chs
      ? [h('span', null, h('b', null, totalWordsIn(a, b).toLocaleString()), ' palabras · Chapter ', ch + 1, ' of ', chs.length),
        h('span', { class: 'grow' }),
        ch > 0 && smallButton('‹ Back', { class: 'btn-small plain', onclick: () => goChapter(ch - 1) }),
        ch < chs.length - 1 && smallButton(`Chapter ${ch + 2} ›`, { class: 'btn-small rose', onclick: () => goChapter(ch + 1) })]
      : [h('span', null, h('b', null, totalWords().toLocaleString()), ' palabras'), h('span', { class: 'grow' }), h('b', { class: 'rpct rpctv' }, `${percent()}% read`)];
    fill(page,
      h('div', { class: 'rtop' },
        h('span', { class: 'reyebrow' }, eyebrow),
        h('span', { class: 'grow' }),
        h('button', { class: 'pill-btn', 'aria-label': 'Text size', onclick: (e) => sizeMenu(e.currentTarget) }, 'Aa'),
        h('button', { class: 'pill-btn', onclick: () => setFocus(!focus) }, focus ? '⤡ Leave focus' : '⤢ Focus view')),
      h('h1', { class: 'rtitle' }, src.title),
      h('div', { class: 'rhead' }, key()),
      article,
      h('div', { class: 'rfoot' }, foot),
      h('div', { class: 'rfoot2' },
        h('button', { class: 'btn-link tiny', onclick: replaceText }, 'Replace the text')));
  }
  const totalWordsIn = (a, b) => segs().slice(a, b).reduce((n, s) => n + words(s.text), 0);

  /* ── the side columns ── */

  function contentsCard() {
    const chs = chapters();
    if (!chs) {
      return h('section', { class: 'card rdcard stack s' },
        h('div', { class: 'row between' }, h('h3', null, 'This document'), h('span', { class: 'tiny muted rpctv' }, `${percent()}% read`)),
        h('div', { class: 'rprog' }, h('i', { style: { width: `${percent()}%` } })),
        h('div', { class: 'small muted' }, 'About ', h('b', null, `${minutesLeft()} min`), ' left · ', totalWords().toLocaleString(), ' palabras',
          h('br'), 'Added ', new Date(src.createdAt || Date.now()).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          src.url && [' · ', h('a', { href: src.url, target: '_blank', rel: 'noopener' }, hostOf(src.url), ' ', icon('external', 12))]));
    }
    return h('section', { class: 'card rdcard stack s' },
      h('div', { class: 'row between' }, h('h3', null, 'Contents'), h('span', { class: 'tiny muted rpctv' }, `${percent()}% read`)),
      h('div', { class: 'rchs' }, chs.map((c, k) => {
        const [a, b] = range(k);
        return h('button', { class: `rch${k === ch ? ' on' : ''}`, onclick: () => goChapter(k) },
          h('span', { class: 'ellipsis' }, numbered(c.title, k)),
          h('small', null, k === ch ? 'you’re here' : `${Math.max(1, Math.round(totalWordsIn(a, b) / WPM))} min`));
      })),
      h('div', { class: 'rprog' }, h('i', { style: { width: `${percent()}%` } })));
  }

  function savedCard() {
    const caps = q.captures(store, id).filter((c) => c.sourceId === sid).sort((a, b) => a.createdAt - b.createdAt);
    return h('section', { class: 'card rdcard stack s' },
      h('div', { class: 'row between' }, h('h3', null, 'Saved from here'), h('span', { class: 'tiny muted' }, caps.length ? plural(caps.length, 'word') : 'none yet')),
      caps.length
        ? [h('div', { class: 'rsaved' }, caps.map((c) => h('button', { class: 'rsv', onclick: () => jumpTo(segIndexOf(c.sentence)) },
          h('b', null, c.text || c.lemma),
          c.sentence && h('span', { class: 'tiny muted' }, `“${clip(c.sentence)}”`)))),
        h('span', { class: 'tiny muted' }, 'Tap one to jump to its sentence.')]
        : h('p', { class: 'small muted', style: { margin: 0 } }, 'Tap a word in the text to save it. It shows up here, with its sentence.'));
  }

  const timerBox = h('div', { class: 'row wrap', style: { gap: '8px' } });
  let timerTick = null;
  function fillTimerEl(box) {
    const t = sourceTimer();
    const mine = t?.sid === sid;
    const clockEl = h('b', { class: 'src-clock' });
    const show = () => { clockEl.textContent = formatTime((Date.now() - t.startedAt) / 1000); };
    if (mine) show();
    const logBtn = smallButton('Log time', { class: 'btn-small plain', href: `#/l/${id}/time?new=1&source=${sid}` });
    fill(box, mine
      ? [h('span', { class: 'small' }, 'Reading · ', clockEl), smallButton('Stop and log', { class: 'btn-small solid', onclick: stopTimer }), logBtn]
      : [h('button', { type: 'button', class: 'btn-small rstart', onclick: startTimer }, icon('play', 12), ' Start timer'), logBtn]);
    return mine ? show : null;
  }
  function drawTimer() {
    clearInterval(timerTick);
    const show = fillTimerEl(timerBox);
    if (show) timerTick = setInterval(show, 1000);
    drawBar();
  }
  function startTimer() {
    const prev = sourceTimer();
    if (prev && prev.sid !== sid) {
      const done = stopSourceTimer();
      if (done) q.logAutoTime(store, done.lang, done.activity, done.seconds, { sourceId: done.sid, carry: timeCarry });
    }
    startSourceTimer({ sid, lang: id, activity: 'Reading' });
    drawTimer();
  }
  function stopTimer() {
    const done = stopSourceTimer();
    const add = done ? q.logAutoTime(store, done.lang, done.activity, done.seconds, { sourceId: done.sid, carry: timeCarry }) : 0;
    toast(add ? `Logged ${add} min of reading` : 'Under a minute: it joins your next session');
    drawTimer();
  }

  function timeCard(freshTimer = false) {
    const { minutes, sittings } = timeHere();
    let tEl = timerBox;
    if (freshTimer) {
      tEl = h('div', { class: 'row wrap', style: { gap: '8px' } });
      fillTimerEl(tEl);
    }
    return h('section', { class: 'card rdcard stack s' },
      h('h3', null, 'Your time'),
      h('div', { class: 'small muted' }, minutes ? [h('b', null, hm(minutes)), ` with this document · ${plural(sittings, 'sitting')}`] : 'Nothing logged here yet. Reading time logs itself while you’re active.'),
      tEl);
  }

  function wordsCards() {
    const { learning, fresh } = wordsHere();
    const wordRec = (lemma) => store.get(`word:${id}:${lemma}`);
    return [
      h('section', { class: 'hint-card stack s' },
        h('div', { class: 'row between' }, h('h3', null, 'Words you’re learning'), h('span', { class: 'tiny muted' }, `${learning.length} here`)),
        learning.length
          ? [h('div', { class: 'rlearn' }, learning.map((w) => h('button', { class: 'rlw', onclick: () => jumpTo(w.at) },
            h('b', null, w.lemma),
            h('span', { class: 'tiny muted ellipsis grow' }, wordRec(w.lemma)?.meaning || ''),
            h('span', { class: 'rstage' }, STAGE[w.st].name)))),
          h('span', { class: 'tiny muted' }, 'Tap one to jump to it in the text.')]
          : h('p', { class: 'small muted', style: { margin: 0 } }, 'None of your words in this part yet.')),
      fresh.length > 0 && h('section', { class: 'hint-card stack s' },
        h('h3', null, 'New to you'),
        h('div', { class: 'small rnew' }, fresh.slice(0, 14).map((w, k) => [k ? ' · ' : '', h('button', { class: 'rnw', onclick: () => jumpTo(w.at) }, w.text)]),
          fresh.length > 14 ? h('span', { class: 'muted' }, ` · +${fresh.length - 14} more`) : null),
        h('span', { class: 'tiny muted' }, 'Dotted underline in the text.')),
    ];
  }

  function drawSides() {
    fill(left, contentsCard(), savedCard(), timeCard());
    fill(right, wordsCards(), h('button', { class: 'pill-btn glass', style: { alignSelf: 'flex-start' }, onclick: () => setFocus(true) }, 'Hide side panels · Focus view'));
    const { learning, fresh } = wordsHere();
    const chs = chapters();
    fill(phoneTop,
      h('div', { class: 'row', style: { gap: '8px' } },
        h('span', { class: 'small muted grow' }, h('b', { style: { color: 'var(--ink)' } }, (TYPES[src.type] || TYPES.other).label.split(' /')[0]), ' · ', h('span', { class: 'rpctv' }, `${percent()}% read`),
          timeHere().minutes ? ` · ${hm(timeHere().minutes)}` : ''),
        h('button', { class: 'rchip', 'aria-label': 'Text size', onclick: (e) => sizeMenu(e.currentTarget) }, 'Aa'),
        h('button', { class: 'rchip', onclick: () => setFocus(true) }, '⤢ Focus')),
      h('h1', { class: 'rptitle' }, src.title),
      h('div', { class: 'row wrap', style: { gap: '8px' } },
        chs && h('label', { class: 'rchip on' },
          h('select', { 'aria-label': 'Chapter', onchange: (e) => goChapter(Number(e.target.value)) },
            chs.map((c, k) => h('option', { value: k, selected: k === ch || null }, numbered(c.title, k)))), ' ▾'),
        h('button', { class: 'rchip', onclick: phoneSheet }, `${learning.length} learning · ${fresh.length} new ›`)));
  }

  function phoneSheet() {
    const s = sheet(h('div', { class: 'stack' }, wordsCards(), savedCard(), timeCard(true)), { label: 'This document' });
    s.el?.addEventListener?.('click', (e) => { if (e.target.closest('.rlw, .rnw, .rsv')) s.close(); });
  }

  /* ── moving around ── */

  function goChapter(c) {
    ch = c;
    pos = range(c)[0];
    save();
    drawPage();
    drawSides();
    hair.style.width = `${percent()}%`;
    scrollTo({ top: 0 });
    lightUp();
  }

  function segIndexOf(sentence) {
    if (!sentence) return -1;
    const i = segs().findIndex((s) => s.text === sentence);
    if (i >= 0) return i;
    return segs().findIndex((s) => sentence.includes(s.text) || s.text.includes(sentence));
  }

  function jumpTo(i) {
    if (i < 0) return;
    const c = chapterOf(i);
    pos = i;
    save();
    if (c !== ch) { ch = c; drawPage(); drawSides(); }
    hair.style.width = `${percent()}%`;
    const el = page.querySelector(`[data-i="${i}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    lightUp();
  }

  let justSaved = null;
  function pick(seg, start, end) {
    picked = { seg, start, end };
    drawPage();
    captureSheet(app, l, src, segs(), picked, {
      onChange: (p) => { picked = p; drawPage(); },
      onSaved: (lm) => {
        justSaved = lm;
        setTimeout(() => { if (justSaved === lm) justSaved = null; }, 1150);
      },
      onClose: () => { picked = null; drawPage(); drawSides(); lightUp(); },
    });
  }

  function replaceText() {
    undoToast('Text removed: paste the new one.', store, () => store.remove(`transcript:${sid}`));
  }

  /* ── size, focus, position ── */

  function applySize() {
    root.dataset.size = size;
  }
  function sizeMenu(anchor) {
    popMenu(anchor, [
      ...SIZES.map((label, k) => ({ label, on: k === size, onclick: () => { size = k; localStorage.setItem(sizeKey, k); applySize(); } })),
      { label: fade() ? 'Fade other paragraphs: on' : 'Fade other paragraphs: off', onclick: () => { localStorage.setItem(fadeKey, fade() ? '0' : '1'); lightUp(); } },
    ], { align: 'right' });
  }

  function setFocus(on) {
    focus = on;
    localStorage.setItem(focusKey, on ? '1' : '0');
    el.classList.toggle('rfocus', on);
    drawPage();
    lightUp();
    drawBar();
  }

  function drawBar() {
    const t = sourceTimer();
    const mine = t?.sid === sid;
    fill(bar,
      mine ? smallButton('■ Stop and log', { class: 'btn-small', onclick: stopTimer }) : h('button', { type: 'button', class: 'btn-small', onclick: startTimer }, icon('play', 12), ' Timer'),
      smallButton('Log time', { class: 'btn-small', href: `#/l/${id}/time?new=1&source=${sid}` }),
      h('button', { class: 'btn-small', 'aria-label': 'Text size', onclick: (e) => sizeMenu(e.currentTarget) }, 'Aa'),
      h('button', { class: 'btn-small', onclick: () => setFocus(false) }, '⤡ Leave'));
  }

  // Which sentence is at the top of the screen, which paragraph is nearest the middle.
  let lastY = scrollY;
  let barTimer = null;
  let saveTimer = null;
  function onScroll() {
    const top = 120;
    const spans = page.querySelectorAll('.rs');
    for (const s of spans) {
      if (s.getBoundingClientRect().bottom > top) { pos = Number(s.dataset.i); break; }
    }
    if (document.documentElement.scrollHeight > innerHeight + 40 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4) pos = range(ch)[1] - 1;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      save();
      hair.style.width = `${percent()}%`;
      for (const x of document.querySelectorAll('.rpctv')) x.textContent = `${percent()}% read`;
      for (const x of document.querySelectorAll('.rprog i')) x.style.width = `${percent()}%`;
    }, 400);
    if (focus) {
      lightUp();
      bar.classList.toggle('hide', scrollY > lastY + 2);
      clearTimeout(barTimer);
      barTimer = setTimeout(() => bar.classList.remove('hide'), 900);
    }
    lastY = scrollY;
  }
  function lightUp() {
    const ps = page.querySelectorAll('.rtext p');
    const mid = innerHeight / 2;
    let best = null;
    let bestD = Infinity;
    for (const p of ps) {
      const r = p.getBoundingClientRect();
      const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid));
      if (d < bestD) { bestD = d; best = p; }
    }
    for (const p of ps) p.classList.toggle('dim', focus && fade() && p !== best);
  }
  const isPageNote = (note) => !String(note ?? '').trim() || /^p\.\s*\d+(?:\s*(?:of|\/|de)\s*\d+)?$/i.test(String(note).trim());
  const save = () => {
    localStorage.setItem(posKey(sid), String(pos));
    const pg = segs()[pos]?.page;
    if (typeof pg === 'number') {
      const cur = store.get(`source:${sid}`);
      if (cur && isPageNote(cur.progress)) {
        const note = cur.pages ? `p. ${pg} of ${cur.pages}` : `p. ${pg}`;
        if (note !== cur.progress) store.update(`source:${sid}`, (s) => ({ ...s, progress: note }));
      }
    }
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && focus && !document.querySelector('.sheet-wrap, .pop')) setFocus(false);
  };

  // Reading time logs itself while she's active here (not while her own timer runs).
  const reading = activeWithin(5 * 60_000);
  const clock = activeTimer(() => sourceTimer()?.sid !== sid && reading(),
    (s) => { q.logAutoTime(store, id, 'Reading', s, { sourceId: sid, carry: timeCarry }); });

  drawPage();
  drawSides();
  drawTimer();
  applySize();
  hair.style.width = `${percent()}%`;

  const el = screen({
    wide: true,
    back: { href: `#/l/${id}/library`, label: 'Library' },
    tag: src.title,
    right: h('a', { class: 'pill-btn glass', href: `#/l/${id}/library/edit/${sid}` }, 'Edit'),
    body: [h('div', { class: 'rsky', 'aria-hidden': 'true' }), hair, phoneTop, root, bar],
  });
  el.classList.add('reader');
  if (focus) el.classList.add('rfocus');
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('keydown', onKey);
  // Open where she left off.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (leftOff > 0) document.getElementById('left-off')?.scrollIntoView({ block: 'center' });
    lightUp();
  }));

  return {
    el,
    update() {
      if (!store.has(`source:${sid}`) || !segs().length) return app.rerender();
      if (pageSig() !== lastPageSig) {
        drawPage();
        drawSides();
        lightUp();
      }
      drawTimer();
    },
    destroy() {
      save();
      clock.stop();
      clearInterval(timerTick);
      clearTimeout(saveTimer);
      clearTimeout(barTimer);
      removeEventListener('scroll', onScroll);
      removeEventListener('keydown', onKey);
    },
  };
}

const clip = (s, n = 34) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);
function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'link'; }
}
