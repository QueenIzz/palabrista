// Goals and progress: Everyday Spanish (her top words as dots, coverage, the bands, and the way
// into Common words), her level per skill with the next can-dos, her own goals, the week's time,
// and the time capsule. Two columns on a wide screen; on a phone they stack, goals first.

import { h, fill, undoToast, screen, langNav, ghostButton, smallButton, sheet, focusSoon, field, input, textarea, icon, toast, ago, plural, langEn, STAGE } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { LEVELS, SKILLS, LEVEL_INFO, CAN_DO, skillProgress, skillLevels } from '../../model/cefr.js';
import { addSheet } from './add.js';
import { coverage } from './words.js';
import { capsulePrompt } from './extras.js';
import { getBlob } from '../recorder.js';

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

/**
 * Her whole word list as liquid (take C): a drop per word (or per few words on a long list), x by
 * rank, y from a hash of the word so it never jumps; layers of teal (yours) and rose (in progress)
 * melt together through a blur-and-threshold filter. Flat, no motion. A click opens Common words there.
 */
const LIQUID = [[[3, 4, 5], '#7CC3D1'], [[4, 5], '#2F6F7E'], [[1, 2], '#F8C9BC'], [[2], '#E8806E']];
const hash01 = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return ((x >>> 0) % 10007) / 10007; };
let liquidSeq = 0;
function wordLiquid(stageAt, words, id) {
  const N = stageAt.length;
  const k = Math.max(1, Math.ceil(N / 2500)); // words per drop
  const drops = [];
  for (let i = 0; i < N; i += k) {
    const cnt = [0, 0, 0, 0, 0, 0];
    for (let j = i; j < Math.min(N, i + k); j++) cnt[stageAt[j] || 0]++;
    const st = cnt.indexOf(Math.max(...cnt));
    if (st) drops.push({ rank: i, st, y: hash01(words[i] || String(i)), r: 0.75 + hash01(`r${words[i]}`) * 0.5 });
  }
  // Her edge: the first 100-word stretch where less than half is hers (Recall or further).
  let edgeAt = null;
  for (let i = 0; i + 100 <= N; i += 50) { const yours = stageAt.slice(i, i + 100).filter((x) => x >= 3).length; if (yours < 50) { edgeAt = i + 1; break; } }
  const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : String(n));
  const box = h('div', { class: 'liquid' });
  let lastW = 0;
  const draw = () => {
    const W = Math.round(box.clientWidth);
    if (!W || W === lastW) return;
    lastW = W;
    const small = W < 600;
    const H = phone() ? 100 : small ? 150 : 160, base = W < 400 ? 3.6 : W < 700 ? 5.5 : 8, blur = W < 400 ? 3 : W < 700 ? 4.5 : 6;
    const uid = `lq${++liquidSeq}`;
    const layer = ([set, color], li) => `<g filter="url(#${uid}f)" fill="${color}">${drops.filter((d) => set.includes(d.st)).map((d) => `<circle cx="${((d.rank / N) * W).toFixed(1)}" cy="${(d.y * (H + 16) - 8).toFixed(1)}" r="${(base * d.r).toFixed(1)}"/>`).join('')}</g>`;
    const ticks = (small ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => `<span style="left:${f * 100}%;transform:translateX(${f === 0 ? '0' : f === 1 ? '-100%' : '-50%'})">#${fmt(Math.max(1, Math.round(f * N)))}</span>`).join('');
    const cefr = [[2500, 'B1'], [4000, 'B2'], [8000, 'C1']].filter(([n]) => n < N).map(([n, t]) => `<span class="lq-cefr" title="Rough: about how many words a ${t} learner knows" style="left:${(n / N) * 100}%">▲ ${t}</span>`).join('');
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your ${N.toLocaleString('en-US')} most common words as liquid: teal is yours, rose is in progress, pale is not yet"><defs>
<filter id="${uid}f" x="-5%" y="-20%" width="110%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="${blur}"/><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11"/></filter>
<clipPath id="${uid}c"><rect width="${W}" height="${H}" rx="${small ? 12 : 16}"/></clipPath></defs>
<g clip-path="url(#${uid}c)"><rect width="${W}" height="${H}" fill="#EAF5F8"/>${LIQUID.map(layer).join('')}</g></svg>`
      + (edgeAt ? `<div class="lq-edge${edgeAt / N > 0.72 ? ' flip' : ''}" style="left:${((edgeAt - 1) / N) * 100}%"><span>Your edge · #${edgeAt.toLocaleString('en-US')}</span></div>` : '')
      + `<div class="lq-ticks">${ticks}${cefr}</div>`;
  };
  box.addEventListener('click', (e) => {
    const r = box.getBoundingClientRect();
    const rank = Math.max(1, Math.round(((e.clientX - r.left) / r.width) * N));
    const b = BANDS.find(([a, z]) => rank >= a && rank <= z) || BANDS[BANDS.length - 1];
    location.hash = `#/l/${id}/common?b=${b[0]}`;
  });
  requestAnimationFrame(draw);
  const ro = new ResizeObserver(() => { clearTimeout(box._t); box._t = setTimeout(draw, 120); });
  ro.observe(box);
  box._destroy = () => { clearTimeout(box._t); ro.disconnect(); };
  return box;
}
const liquidLegend = () => h('div', { class: 'glegend' }, [['#2F6F7E', 'Use and known'], ['#7CC3D1', 'Recall'], ['#E8806E', 'Recognize'], ['#F8C9BC', 'Seen'], ['#EAF5F8', 'Not yet']].map(([c, t]) => h('span', null, h('i', { style: { background: c } }), t)));


/** Everyday Spanish: the dots, how much of everyday speech she knows, the bands, and the way in. */
function everydayCard(app, l) {
  const { store } = app;
  const id = l.id;
  const freqList = q.frequencyList(store, id);
  const freq = freqList?.words || [];
  if (!freq.length) return null;
  const lem = q.listLemma(store, id);
  const hidden = q.hiddenWords(store, id);
  const ws = q.words(store, id);
  const byLemma = new Map(ws.map((w) => [w.lemma, w]));
  const stageAt = freq.map((w) => byLemma.get(lem(w))?.stage ?? 0);
  const sortedAt = freq.map((w) => byLemma.has(lem(w)) || hidden.has(lem(w)));
  const activeFreq = hidden.size ? freq.filter((w) => !hidden.has(lem(w))) : freq;
  const monthAgo = Date.now() - 30 * 864e5;
  const signs = !!l.signed;
  let headline;
  if (signs) {
    const top = activeFreq.slice(0, 1000).filter((w) => (byLemma.get(lem(w))?.stage ?? 0) >= 2).length;
    headline = h('div', { class: 'ev-big' }, h('span', { class: 'ev-num' }, top.toLocaleString('en-US')), h('span', { class: 'muted' }, 'of the top 1,000 signs'));
  } else {
    const now = coverage(activeFreq, (w) => byLemma.get(lem(w))?.stage);
    const then = coverage(activeFreq, (w) => { const x = byLemma.get(lem(w)); return x && (x.createdAt || 0) < monthAgo ? x.stage : 0; });
    const up = Math.round((now - then) * 100);
    headline = h('div', { class: 'ev-big' }, h('span', { class: 'ev-num' }, `${Math.round(now * 100)}%`),
      h('span', { class: 'muted' }, 'of everyday speech', h('br'), up > 0 ? `up ${up}% this month` : ''));
  }
  const bands = BANDS.filter(([a]) => a <= Math.min(freq.length, 3000));
  const pct = ([a, b]) => { const s = stageAt.slice(a - 1, b); return Math.round((100 * s.filter(Boolean).length) / (s.length || 1)); };
  const left = ([a, b]) => sortedAt.slice(a - 1, b).filter((x) => !x).length;
  const edge = BANDS.find((b) => b[0] <= freq.length && left(b) > 0) || BANDS[0];
  return h('section', { class: 'card pad ev-card' },
    h('div', { class: 'ev-dots' }, wordLiquid(stageAt, freq, id), liquidLegend(),
      h('span', { class: 'tiny muted' }, `Your ${freq.length.toLocaleString('en-US')} most common ${signs ? 'signs' : 'words'}, the most common on the left. Click a stretch to sort it.`)),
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
  const goalText = input({ class: 'inp gadd-in', placeholder: 'Add your own goal', 'aria-label': 'Add a goal in your own words' });
  const addOwn = (e) => {
    e?.preventDefault();
    if (!goalText.value.trim()) return goalText.focus();
    const gid = newId();
    store.put(`goal:${gid}`, { id: gid, lang: id, kind: 'can-do', text: goalText.value.trim(), done: false, createdAt: Date.now() });
    goalText.value = '';
    goalText.blur();
    toast('Goal added.');
    app.rerender();
  };
  // A long list stays short: the open goals first (up to 5) and the latest one done; "Show all" for the rest.
  const allOwn = !!sessionStorage.getItem(ALL_GOALS);
  const openOwn = own.filter((g) => !g.done);
  const doneOwn = own.filter((g) => g.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const baseShownCount = Math.min(openOwn.length, OWN_MAX) + (openOwn.length >= OWN_MAX ? 0 : Math.min(doneOwn.length, 1));
  const shownOwn = allOwn ? [...openOwn, ...doneOwn] : [...openOwn.slice(0, OWN_MAX), ...doneOwn.slice(0, openOwn.length >= OWN_MAX ? 0 : 1)];
  const ownCard = h('section', { class: 'card pad stack s g-own' },
    h('div', { class: 'row between' }, h('h2', null, 'Your own goals'), own.length > 0 && h('span', { class: 'small muted' }, `${own.filter((g) => g.done).length} of ${own.length} done`)),
    h('p', { class: 'small muted', style: { margin: '0 0 4px' } }, 'Real things you want to do. These beat any level.'),
    shownOwn.map((g) => h('div', { class: `grow-row${g.done ? ' done' : ''}` }, check(g, true),
      h('div', { class: 'grow stack', style: { gap: '2px' } }, h('span', null, g.text), g.done && g.note && h('span', { class: 'tiny muted' }, `“${g.note}”`), g.done && !g.note && h('span', { class: 'tiny muted' }, `done ${ago(g.doneAt)}`)),
      h('button', { class: 'gx', 'aria-label': `Remove ${g.text}`, title: 'Remove', onclick: () => undoToast('Goal removed.', store, () => store.remove(`goal:${g.id}`)) }, icon('close', 12)))),
    own.length > shownOwn.length && h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { sessionStorage.setItem(ALL_GOALS, '1'); app.rerender(); } }, `Show all ${own.length} (${own.filter((g) => g.done).length} done)`),
    allOwn && own.length > baseShownCount && h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { sessionStorage.removeItem(ALL_GOALS); app.rerender(); } }, 'Show fewer'),
    h('form', { class: 'gadd', onsubmit: addOwn }, h('span', { 'aria-hidden': 'true' }, '+'), goalText, smallButton('Add', { type: 'submit', class: 'btn-small solid' })));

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
    l.placement?.summary && h('p', { class: 'small muted', style: { margin: 0 } }, `Checked ${ago(l.placement.at)}: “${l.placement.summary}”`),
    h('div', { class: 'row wrap', style: { gap: '6px 18px' } },
      !l.signed && h('a', { class: 'small', href: `#/l/${id}/diario`, style: { fontWeight: 800 } }, 'Try one in your diario →'),
      h('a', { class: 'small', href: `#/l/${id}/placement`, style: { fontWeight: 800 } }, l.placement ? 'Find my level again →' : 'Find my level →')));

  // Time this week, by day
  const now = Date.now();
  const monday = q.weekStart(now);
  const logs = store.list('time:').filter((t) => t.lang === id && t.at >= monday);
  const kindOf = (a) => (a === 'Review' || a === 'Study' ? 0 : a === 'Writing' ? 2 : 1);
  const days = Array.from({ length: 7 }, () => [0, 0, 0]);
  for (const t of logs) days[Math.min(6, Math.floor((t.at - monday) / q.DAY))][kindOf(t.activity)] += t.minutes || 0;
  const tot = days.map((d) => d[0] + d[1] + d[2]);
  const week = tot.reduce((a, b) => a + b, 0);
  const best = Math.max(...tot);
  const bestDay = best ? new Date(monday + tot.indexOf(best) * q.DAY + 12 * 3600e3).toLocaleDateString('en', { weekday: 'long' }) : null;
  const target = Math.max(0, Number(q.settings(store).dailyMinutes) || 0);
  const todayIdx = Math.min(6, Math.max(0, Math.floor((now - monday) / q.DAY)));
  const todayMin = tot[todayIdx] || 0;
  const maxVal = Math.max(30, best, target);
  const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`);
  const TCOL = ['#5FAFBF', '#96D4E4', '#EE9786'];
  const timeCard = h('section', { class: 'card pad stack s g-time' },
    h('div', { class: 'row between' }, h('h2', null, 'Time'), h('span', { class: 'small muted' }, 'this week')),
    h('div', { class: 'ev-big' }, h('span', { class: 'ev-num' }, hm(week)), bestDay && h('span', { class: 'muted' }, `· best day ${bestDay}`)),
    target > 0 && h('div', { class: 'stack', style: { gap: '4px' } },
      h('div', { class: 'row between tiny muted' },
        h('span', null, 'Today: ', h('b', { style: { color: 'var(--ink)' } }, `${todayMin} / ${target} min`), todayMin >= target ? ' · target reached' : ''),
        h('a', { href: '#/settings', class: 'tiny muted', style: { textDecoration: 'none' } }, 'Daily target')),
      h('div', { class: 'progress thin' }, h('div', { style: { width: `${Math.min(100, Math.round((todayMin / target) * 100))}%` } }))),
    h('div', { class: 'tbars-wrap' },
      target > 0 && h('div', { class: 'ttarget-line', style: { bottom: `${Math.round((100 * target) / maxVal)}%` }, title: `Daily target: ${target} min` }, h('span', { class: 'tiny muted' }, `${target}m`)),
      h('div', { class: 'tbars' }, days.map((d, i) => h('div', { class: 'tbar' },
        h('div', { class: 'tstack', title: `${hm(tot[i])}` }, [2, 1, 0].map((k) => d[k] ? h('span', { style: { height: `${(100 * d[k]) / maxVal}%`, background: TCOL[k] } }) : null)),
        h('span', { class: `tiny${i === todayIdx ? '' : ' muted'}`, style: i === todayIdx ? { fontWeight: 700 } : null }, 'MTWTFSS'[i]))))),
    h('div', { class: 'glegend' }, ['Review & study', 'Watching & more', 'Writing'].map((t, k) => h('span', null, h('i', { style: { background: TCOL[k] } }), t))),
    h('span', { class: 'small muted' }, 'Logs itself while you review, study, watch and write. ', h('a', { href: `#/l/${id}/time`, style: { fontWeight: 800 } }, 'Add time by hand')));

  // Time capsule (upgraded card with inline playback of previous month)
  const caps = store.list('capsule:').filter((c) => c.lang === id).sort((a, b) => b.month.localeCompare(a.month));
  const nowDate = new Date();
  const month = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}`;
  const thisCap = caps.find((c) => c.month === month);
  const prevCap = caps.find((c) => c.month !== month) || thisCap;
  const shortMonth = (m) => new Date(`${m}-15`).toLocaleDateString('en', { month: 'short' });
  const fmtCapDur = (sec) => (sec ? ` (${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')})` : '');
  const promptText = capsulePrompt(l).replace(/^Habla un minuto:\s*/i, '');
  const shortPrompt = promptText.replace(/^([¿¡]?)(.)/, (_, p, c) => p + c.toUpperCase());
  let inlineAudio = null;
  let inlineUrl = null;
  let loadingAudio = false;
  let destroyed = false;
  let hearBtn = null;
  if (prevCap && !l.signed) {
    const setHearIdle = () => fill(hearBtn, icon('play', 13), ` Hear ${shortMonth(prevCap.month)}${fmtCapDur(prevCap.durationSec)}`);
    const setHearPause = () => fill(hearBtn, icon('pause', 13), ` Pause ${shortMonth(prevCap.month)}`);
    hearBtn = h('button', {
      type: 'button', class: 'cap-hear',
      onclick: async () => {
        if (loadingAudio) return;
        if (inlineAudio) {
          if (inlineAudio.paused) { inlineAudio.play().catch(() => {}); setHearPause(); }
          else { inlineAudio.pause(); setHearIdle(); }
          return;
        }
        loadingAudio = true;
        const blob = await getBlob(prevCap.blob);
        loadingAudio = false;
        if (destroyed) return;
        if (!blob) {
          toast('That recording is on another device. Opening Time capsule…');
          return app.go(`#/l/${id}/capsule`);
        }
        inlineUrl = URL.createObjectURL(blob);
        inlineAudio = new Audio(inlineUrl);
        inlineAudio.addEventListener('ended', setHearIdle);
        inlineAudio.play().then(setHearPause).catch(() => !destroyed && app.go(`#/l/${id}/capsule`));
      },
    });
    setHearIdle();
  } else if (prevCap && l.signed) {
    hearBtn = h('a', { class: 'cap-hear', href: `#/l/${id}/capsule`, style: { textDecoration: 'none' } }, icon('play', 13), ` Watch ${shortMonth(prevCap.month)}`);
  }
  const capsuleCard = h('section', { class: 'card pad g-capsule-v2' },
    h('div', { class: 'cap-top' },
      h('div', { class: 'cap-title-wrap' },
        h('span', { class: 'cap-mic' }, icon(l.signed ? 'cam' : 'mic', 18)),
        h('div', { class: 'stack', style: { gap: '1px' } },
          h('h2', null, 'Time capsule'),
          h('span', { class: 'tiny muted' }, l.signed ? '1-minute sign snapshot' : '1-minute voice snapshot'))),
      h('span', { class: `cap-pill${thisCap ? ' done' : ''}` }, `${shortMonth(month)} · ${thisCap ? 'Done' : 'Open'}`)),
    h('div', { class: 'cap-quote' }, `“${shortPrompt}”`),
    h('div', { class: 'cap-actions' },
      h('a', { class: 'btn-coral', href: `#/l/${id}/capsule` }, thisCap ? 'Open studio' : '● Record 1 min'),
      hearBtn));

  const levelsSheet = () => {
    const s = sheet(h('div', { class: 'stack' }, h('div', { class: 'sheet-head' }, h('h2', null, 'What A1–C2 mean'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))), cefrExplainer()), { label: 'What the levels mean' });
  };

  const evEl = everydayCard(app, l);
  return {
    el: screen({
      wide: true,
      body: [h('div', { class: 'page-top' },
        h('div', null, h('p', { class: 'kicker' }, l.name, ' · what you can do, and how it’s growing'), h('h1', { class: 'title' }, 'Goals and progress')),
        h('div', { class: 'row g-head-btns' }, ghostButton('What A1–C2 mean', { onclick: levelsSheet }), ghostButton('Find my level', { href: `#/l/${id}/placement` }))),
      h('div', { class: 'goals-grid' },
        h('div', { class: 'g-main' }, evEl, levelCard),
        h('div', { class: 'g-side' }, ownCard, timeCard, capsuleCard))],
      nav: langNav(id, 'goals', () => addSheet(app, l)),
    }),
    destroy: () => {
      destroyed = true;
      inlineAudio?.pause();
      if (inlineUrl) URL.revokeObjectURL(inlineUrl);
      evEl?.querySelector('.liquid')?._destroy?.();
    },
  };
}

/** The CEFR scale in plain words. */
export function cefrExplainer() {
  return h('section', { class: 'card pad stack s', id: 'cefr' },
    h('p', { class: 'small muted', style: { margin: 0 } }, 'The CEFR (Common European Framework of Reference) is the scale most courses and exams use: six levels, A1 to C2, judged separately for listening, reading, speaking and writing. You are usually a little ahead in some and behind in others.'),
    LEVELS.map((lv) => h('div', { class: 'cefr-row' }, h('b', { class: 'cefr-lv' }, lv), h('div', null, h('b', null, LEVEL_INFO[lv].name), ' ', h('span', { class: 'small muted' }, LEVEL_INFO[lv].text)))));
}
