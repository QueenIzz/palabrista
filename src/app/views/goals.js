// Goals and progress: Everyday Spanish (her top words as dots, coverage, the bands, and the way
// into Common words), her level per skill with the next can-dos, her own goals, the week's time,
// and the time capsule. Two columns on a wide screen; on a phone they stack, goals first.

import { h, undoToast, screen, langNav, ghostButton, smallButton, sheet, focusSoon, field, input, textarea, icon, toast, ago, plural, langEn, STAGE } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { LEVELS, SKILLS, LEVEL_INFO, CAN_DO, skillProgress, skillLevels } from '../../model/cefr.js';
import { addSheet } from './add.js';
import { coverage } from './words.js';

const builtinId = (langId, key) => `cefr-${langId}-${key.replace(/\./g, '-')}`;
const phone = () => matchMedia('(max-width: 899px)').matches;
const NOT_YET = '#EEF1EF';
const OWN_MAX = 5;
const ALL_GOALS = 'palabrista.allGoals';

/** The stretches of the list the bars and Common words use (1-based, inclusive). */
export const BANDS = [[1, 500], [501, 1000], [1001, 1500], [1501, 2000], [2001, 3000], [3001, 5000], [5001, 10000]];
export const bandLabel = ([a, b]) => `#${a.toLocaleString('en-US')}–${b.toLocaleString('en-US')}`;
const stageColor = (s) => (s ? STAGE[s].bg : NOT_YET);

/** A bar split by stage: Known, Use, Recall, Recognize, Seen, from the left. */
export function stageBar(stages) {
  const n = stages.length || 1;
  const cnt = [0, 0, 0, 0, 0, 0];
  for (const s of stages) cnt[s || 0]++;
  return h('div', { class: 'sbar' }, [5, 4, 3, 2, 1].map((s) => cnt[s] ? h('span', { style: { width: `${(100 * cnt[s]) / n}%`, background: stageColor(s) } }) : null));
}

/** Her top words, one circle each, most common first. Just a picture: the bars do the counting. */
function wordDots(stageAt, n) {
  const cols = 50;
  const shown = stageAt.slice(0, n);
  const rows = Math.ceil(shown.length / cols);
  const canvas = h('canvas', { class: 'wdots', role: 'img', 'aria-label': `Your top ${shown.length.toLocaleString('en-US')} words, most common first, coloured by stage` });
  const draw = () => {
    const w = canvas.clientWidth;
    if (!w) return;
    const dpr = devicePixelRatio || 1;
    const step = w / cols;
    canvas.style.height = `${rows * step}px`;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(rows * step * dpr);
    const g = canvas.getContext('2d');
    if (!g) return;
    g.scale(dpr, dpr);
    const r = step * 0.36;
    shown.forEach((s, i) => {
      g.fillStyle = stageColor(s);
      g.beginPath();
      g.arc((i % cols) * step + step / 2, Math.floor(i / cols) * step + step / 2, r, 0, Math.PI * 2);
      g.fill();
    });
  };
  requestAnimationFrame(draw);
  new ResizeObserver(draw).observe(canvas);
  return canvas;
}

const legend = () => h('div', { class: 'glegend' },
  [5, 4, 3, 2, 1, 0].map((s) => h('span', null, h('i', { style: { background: stageColor(s) } }), s ? STAGE[s].name : 'Not yet')));

/** Everyday Spanish: the dots, how much of everyday speech she knows, the bands, and the way in. */
function everydayCard(app, l) {
  const { store } = app;
  const id = l.id;
  const freqList = q.frequencyList(store, id);
  const freq = freqList?.words || [];
  if (!freq.length) return null;
  const lem = q.lemmatizer(store, id);
  const ws = q.words(store, id);
  const byLemma = new Map(ws.map((w) => [w.lemma, w]));
  const stageAt = freq.map((w) => byLemma.get(lem(w))?.stage ?? 0);
  const sortedAt = freq.map((w) => byLemma.has(lem(w)));
  const monthAgo = Date.now() - 30 * 864e5;
  const signs = !!l.signed;
  let headline;
  if (signs) {
    const top = stageAt.slice(0, 1000).filter((s) => s >= 2).length;
    headline = h('div', { class: 'ev-big' }, h('span', { class: 'ev-num' }, top.toLocaleString('en-US')), h('span', { class: 'muted' }, 'of the top 1,000 signs'));
  } else {
    const now = coverage(freq, (w) => byLemma.get(lem(w))?.stage);
    const then = coverage(freq, (w) => { const x = byLemma.get(lem(w)); return x && (x.createdAt || 0) < monthAgo ? x.stage : 0; });
    const up = Math.round((now - then) * 100);
    headline = h('div', { class: 'ev-big' }, h('span', { class: 'ev-num' }, `${Math.round(now * 100)}%`),
      h('span', { class: 'muted' }, 'of everyday speech', h('br'), up > 0 ? `up ${up}% this month` : 'over the last month'));
  }
  const bands = BANDS.filter(([a]) => a <= Math.min(freq.length, 3000));
  const pct = ([a, b]) => { const s = stageAt.slice(a - 1, b); return Math.round((100 * s.filter(Boolean).length) / (s.length || 1)); };
  const left = ([a, b]) => sortedAt.slice(a - 1, b).filter((x) => !x).length;
  const edge = BANDS.find((b) => b[0] <= freq.length && left(b) > 0) || BANDS[0];
  const n = phone() ? 1000 : 2000;
  return h('section', { class: 'card pad ev-card' },
    h('div', { class: 'ev-dots' }, wordDots(stageAt, n), legend(),
      h('span', { class: 'tiny muted' }, `Your top ${Math.min(n, freq.length).toLocaleString('en-US')} ${signs ? 'signs' : 'words'}, most common first, one circle each`)),
    h('div', { class: 'ev-head' },
      h('h2', null, signs ? 'Everyday ASL' : `Everyday ${langEn(l)}`),
      headline),
    h('div', { class: 'ev-side' },
      h('div', { class: 'ev-bands' }, bands.map((b) => h('a', { class: 'ev-band', href: `#/l/${id}/common?b=${b[0]}` },
        h('span', null, bandLabel(b)), stageBar(stageAt.slice(b[0] - 1, b[1])), h('span', { class: 'muted' }, `${pct(b)}%`)))),
      h('a', { class: 'btn-ghost glass ev-go', href: `#/l/${id}/common?b=${edge[0]}` }, `Go through the common ${signs ? 'signs' : 'words'} →`),
      left(edge) > 0 && h('span', { class: 'small muted' }, h('b', { style: { color: 'var(--ink)' } }, left(edge).toLocaleString('en-US')), ` left to sort in ${bandLabel(edge)}`),
      h('span', { class: 'tiny muted' }, freqList.name)));
}

export function goalsView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const levels = skillLevels(l);
  const goals = store.list('goal:').filter((g) => g.lang === id);
  const doneKeys = new Set(goals.filter((g) => g.done && g.builtin).map((g) => g.builtin));
  const own = goals.filter((g) => !g.builtin).sort((a, b) => (a.done - b.done) || a.createdAt - b.createdAt);

  const setLevel = (skill, lv) => store.update(`lang:${id}`, (x) => ({ ...x, levels: { ...(x.levels || {}), [skill]: lv || null } }));

  // Tick a goal: ask for a note (how she knows), then save.
  const tick = (g, on) => {
    if (!on) return store.put(`goal:${g.id}`, { ...g, done: false, doneAt: null });
    const note = textarea({ placeholder: 'Optional: when, and how did it go? "Watched episode 3 with no subtitles and followed it."', style: { minHeight: '90px' } });
    const s = sheet(h('div', { class: 'stack' },
      h('div', { class: 'sheet-head' }, h('h2', null, '¡Lo lograste!'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
      h('p', { style: { margin: 0 } }, h('b', null, g.text)),
      field('A note for future you', note),
      smallButton('Tick it off', { class: 'btn-small solid', onclick: () => { store.put(`goal:${g.id}`, { ...g, done: true, doneAt: Date.now(), note: note.value.trim() || null }); s.close(); toast('Ticked off.'); } })), { label: 'Goal done' });
    focusSoon(note);
  };
  const check = (g, round) => h('button', {
    class: `gcheck${round ? ' round' : ''}${g.done ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(!!g.done), 'aria-label': g.text,
    onclick: () => tick(g, !g.done),
  }, g.done ? '✓' : '');

  // Your own goals
  const goalText = input({ class: 'inp gadd-in', placeholder: 'Add a goal in your own words' });
  const addOwn = () => {
    if (!goalText.value.trim()) return goalText.focus();
    const gid = newId();
    store.put(`goal:${gid}`, { id: gid, lang: id, kind: 'can-do', text: goalText.value.trim(), done: false, createdAt: Date.now() });
  };
  goalText.addEventListener('keydown', (e) => { if (e.key === 'Enter') addOwn(); });
  // A long list stays short: the open goals first (up to 5) and the latest one done; "Show all" for the rest.
  const allOwn = !!sessionStorage.getItem(ALL_GOALS);
  const openOwn = own.filter((g) => !g.done);
  const doneOwn = own.filter((g) => g.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const shownOwn = allOwn ? [...openOwn, ...doneOwn] : [...openOwn.slice(0, OWN_MAX), ...doneOwn.slice(0, openOwn.length >= OWN_MAX ? 0 : 1)];
  const ownCard = h('section', { class: 'card pad stack s g-own' },
    h('div', { class: 'row between' }, h('h2', null, 'Your own goals'), own.length > 0 && h('span', { class: 'small muted' }, `${own.filter((g) => g.done).length} of ${own.length} done`)),
    h('p', { class: 'small muted', style: { margin: '0 0 4px' } }, 'Real things you want to do. These beat any level.'),
    shownOwn.map((g) => h('div', { class: `grow-row${g.done ? ' done' : ''}` }, check(g, true),
      h('div', { class: 'grow stack', style: { gap: '2px' } }, h('span', null, g.text), g.done && g.note && h('span', { class: 'tiny muted' }, `“${g.note}”`), g.done && !g.note && h('span', { class: 'tiny muted' }, `done ${ago(g.doneAt)}`)),
      h('button', { class: 'gx', 'aria-label': `Remove ${g.text}`, title: 'Remove', onclick: () => undoToast('Goal removed.', store, () => store.remove(`goal:${g.id}`)) }, icon('close', 12)))),
    own.length > shownOwn.length && h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { sessionStorage.setItem(ALL_GOALS, '1'); app.rerender(); } }, `Show all ${own.length} (${own.filter((g) => g.done).length} done)`),
    allOwn && own.length > OWN_MAX && h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { sessionStorage.removeItem(ALL_GOALS); app.rerender(); } }, 'Show fewer'),
    h('label', { class: 'gadd' }, h('span', { 'aria-hidden': 'true' }, '+'), goalText));

  // Your level, and the next can-dos
  const prog = Object.keys(SKILLS).map((skill) => ({ skill, ...skillProgress(skill, levels[skill] || null, (k) => doneKeys.has(k)) }));
  const nexts = [...new Set(prog.map((p) => p.next))];
  const cando = prog.flatMap((p) => CAN_DO[p.next][p.skill].map((text, i) => {
    const key = `${p.next}.${p.skill}.${i}`;
    const gid = builtinId(id, key);
    return { ...(store.get(`goal:${gid}`) || { id: gid, lang: id, kind: 'can-do', builtin: key, text, done: false, createdAt: 0 }), skill: p.skill };
  }));
  const open = cando.filter((g) => !g.done);
  const pick = [...Object.keys(SKILLS).flatMap((s) => open.filter((g) => g.skill === s).slice(0, 1)), ...cando.filter((g) => g.done).sort((a, b) => b.doneAt - a.doneAt).slice(0, 2)];
  const levelSel = (skill, shown) => h('label', { class: `lvl-pill${shown ? '' : ' unset'}`, title: 'Tap to set your level' },
    h('span', null, shown || 'Set', ' ▾'),
    h('select', { 'aria-label': `Your ${SKILLS[skill].toLowerCase()} level`, onchange: (e) => setLevel(skill, e.target.value) },
      h('option', { value: '' }, 'Not sure'), LEVELS.map((lv) => h('option', { value: lv, selected: levels[skill] === lv || null }, `${lv} · ${LEVEL_INFO[lv].name}`))));
  const levelCard = h('section', { class: 'card pad stack g-level' },
    h('div', { class: 'row between' }, h('h2', null, 'Your level'), h('span', { class: 'small muted' }, 'tap a level to change it')),
    h('button', { class: 'btn-link small phone-only', style: { alignSelf: 'flex-start' }, onclick: () => levelsSheet() }, 'What A1–C2 mean →'),
    prog.every((p) => !levels[p.skill]) && h('p', { class: 'small lvl-hint' }, 'Not set yet, so everything starts at A1. Tap ', h('b', null, 'Set'), ' beside each skill, or ', h('a', { href: `#/l/${id}/placement`, style: { fontWeight: 800 } }, 'find your level'), '.'),
    h('div', { class: 'lvl-rows' }, prog.map((p) => h('div', { class: 'lvl-row' },
      h('b', null, SKILLS[p.skill]), levelSel(p.skill, p.level),
      h('div', { class: 'progress' }, h('div', { style: { width: `${Math.round(p.share * 100)}%` } })),
      h('span', { class: 'small muted' }, p.level === 'C2' ? 'top of the scale' : `${p.ticked} of ${p.total} to ${p.next}`)))),
    h('div', { class: 'row between lvl-next' }, h('h3', null, nexts.length === 1 ? `Next up for ${nexts[0]}` : 'Next up'), h('span', { class: 'small muted' }, 'can-dos')),
    h('div', { class: 'cando' }, pick.map((g) => h('div', { class: `cando-row${g.done ? ' done' : ''}` }, check(g, false), h('span', { class: 'grow' }, g.text), h('span', { class: 'small muted' }, SKILLS[g.skill])))),
    l.placement?.summary && h('p', { class: 'small muted', style: { margin: 0 } }, `From Claude, ${ago(l.placement.at)}: “${l.placement.summary}”`),
    h('div', { class: 'row wrap', style: { gap: '6px 18px' } },
      !l.signed && h('a', { class: 'small', href: `#/l/${id}/diario`, style: { fontWeight: 800 } }, 'Try one in your diario →'),
      h('a', { class: 'small', href: `#/l/${id}/placement`, style: { fontWeight: 800 } }, l.placement ? 'Find my level again →' : 'Find my level with Claude →')));

  // Time this week, by day
  const now = Date.now();
  const d0 = new Date(q.startOfDay(now));
  const monday = q.weekStart(now);
  const logs = store.list('time:').filter((t) => t.lang === id && t.at >= monday);
  const kindOf = (a) => (a === 'Review' ? 0 : a === 'Writing' ? 2 : 1);
  const days = Array.from({ length: 7 }, () => [0, 0, 0]);
  for (const t of logs) days[Math.min(6, Math.floor((t.at - monday) / q.DAY))][kindOf(t.activity)] += t.minutes || 0;
  const tot = days.map((d) => d[0] + d[1] + d[2]);
  const week = tot.reduce((a, b) => a + b, 0);
  const best = Math.max(...tot);
  const bestDay = best ? new Date(monday + tot.indexOf(best) * q.DAY + 12 * 3600e3).toLocaleDateString('en', { weekday: 'long' }) : null;
  const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`);
  const TCOL = ['#5FAFBF', '#96D4E4', '#EE9786'];
  const timeCard = h('section', { class: 'card pad stack s g-time' },
    h('div', { class: 'row between' }, h('h2', null, 'Time'), h('span', { class: 'small muted' }, 'this week')),
    h('div', { class: 'ev-big' }, h('span', { class: 'ev-num' }, hm(week)), bestDay && h('span', { class: 'muted' }, `· best day ${bestDay}`)),
    h('div', { class: 'tbars' }, days.map((d, i) => h('div', { class: 'tbar' },
      h('div', { class: 'tstack', title: `${hm(tot[i])}` }, [2, 1, 0].map((k) => d[k] ? h('span', { style: { height: `${(100 * d[k]) / Math.max(30, best)}%`, background: TCOL[k] } }) : null)),
      h('span', { class: 'tiny muted' }, 'MTWTFSS'[i])))),
    h('div', { class: 'glegend' }, ['Review', 'Watching & more', 'Writing'].map((t, k) => h('span', null, h('i', { style: { background: TCOL[k] } }), t))),
    h('span', { class: 'small muted' }, 'Logs itself while you review, watch and write. ', h('a', { href: `#/l/${id}/time`, style: { fontWeight: 800 } }, 'Add time by hand')));

  // Time capsule
  const caps = store.list('capsule:').filter((c) => c.lang === id).sort((a, b) => a.month.localeCompare(b.month));
  const month = new Date().toISOString().slice(0, 7);
  const nextMonth = new Date(d0.getFullYear(), d0.getMonth() + 1, 1).getTime();
  const daysLeft = Math.max(1, Math.round((nextMonth - d0.getTime()) / q.DAY));
  const monthName = (m) => new Date(`${m}-15`).toLocaleDateString('en', { month: 'long' });
  const capsuleCard = h('a', { class: 'card pad stack s g-capsule', href: `#/l/${id}/capsule` },
    h('div', { class: 'row between' }, h('h2', null, 'Time capsule'), h('b', { class: 'small' }, caps.some((c) => c.month === month) ? `next one in ${plural(daysLeft, 'day')}` : 'this month’s is open')),
    h('span', { class: 'small' }, l.signed ? 'Sign for a minute about your month. Later, see how far you’ve come.' : 'Talk for a minute about your month. Later, hear how far you’ve come.'),
    caps.length > 0 && h('div', { class: 'cap-months' }, caps.slice(-2).map((c) => h('span', { class: 'cap-m' }, h('b', null, '▶ ', monthName(c.month)), h('span', { class: 'tiny muted' }, c.month === month ? 'new' : `${new Date(`${c.month}-15`).getFullYear()}`)))));

  const levelsSheet = () => {
    const s = sheet(h('div', { class: 'stack' }, h('div', { class: 'sheet-head' }, h('h2', null, 'What A1–C2 mean'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))), cefrExplainer()), { label: 'What the levels mean' });
  };

  return {
    el: screen({
      wide: true,
      body: [h('div', { class: 'page-top' },
        h('div', null, h('p', { class: 'kicker' }, l.name, ' · what you can do, and how it’s growing'), h('h1', { class: 'title' }, 'Goals and progress')),
        h('div', { class: 'row g-head-btns' }, ghostButton('What A1–C2 mean', { onclick: levelsSheet }), ghostButton('Find my level', { href: `#/l/${id}/placement` }))),
      h('div', { class: 'goals-grid' },
        h('div', { class: 'g-main' }, everydayCard(app, l), levelCard),
        h('div', { class: 'g-side' }, ownCard, timeCard, capsuleCard))],
      nav: langNav(id, 'goals', () => addSheet(app, l)),
    }),
  };
}

/** The CEFR scale in plain words. */
export function cefrExplainer() {
  return h('section', { class: 'card pad stack s', id: 'cefr' },
    h('p', { class: 'small muted', style: { margin: 0 } }, 'The CEFR (Common European Framework of Reference) is the scale most courses and exams use: six levels, A1 to C2, judged separately for listening, reading, speaking and writing. You are usually a little ahead in some and behind in others.'),
    LEVELS.map((lv) => h('div', { class: 'cefr-row' }, h('b', { class: 'cefr-lv' }, lv), h('div', null, h('b', null, LEVEL_INFO[lv].name), ' ', h('span', { class: 'small muted' }, LEVEL_INFO[lv].text)))));
}
