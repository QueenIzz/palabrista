// B: your languages, and A: a language's Today.

import { h, screen, langNav, roseButton, ghostButton, stageBar, sheet, field, input, icon, plural, toast, langEn, STAGE } from '../ui.js';
import { LEVELS, SKILLS, CAN_DO, skillProgress, skillLevels } from '../../model/cefr.js';
import { coverage } from './words.js';
import { goalsView } from './goals.js';
import * as q from '../../data/queries.js';
import { playableOf } from '../../model/playable.js';
import { newId } from '../../data/keys.js';
import { addSheet } from './add.js';
import { firstRunView } from './signin.js';
import { syncBadge } from './settings.js';
import * as feel from '../feel.js';

let justTickedTitle = null;

const BANDS = ['#5FAFBF', '#FCE2DA', '#96D4E4', '#E4F3F7', '#D9E8D0'];
export const PRESETS = [
  { id: 'es', name: 'Español', code: 'es', signed: false },
  { id: 'asl', name: 'ASL', code: 'ase', signed: true },
];
const DAY = 86_400_000;

export const unit = (l, n) => (l.signed ? (n === 1 ? 'sign' : 'signs') : n === 1 ? 'word' : 'words');

function greeting(l, name) {
  const hr = new Date().getHours();
  const who = name ? [', ', h('b', null, name.toLowerCase())] : '';
  if (l?.code === 'es') return [hr < 12 ? 'buenos días' : hr < 20 ? 'buenas tardes' : 'buenas noches', who];
  return [hr < 12 ? 'good morning' : hr < 18 ? 'good afternoon' : 'good evening', who];
}

/** Home: the last language's Today (her languages list when there are none yet). */
export function home(app, params, query) {
  const ls = q.langs(app.store);
  if (!ls.length) return firstRunView(app);
  const last = localStorage.getItem('palabrista.lastLang');
  const id = ls.some((l) => l.id === last) ? last : ls[0].id;
  history.replaceState(null, '', `#/l/${id}`);
  return today(app, { lang: id }, query);
}

export function languages(app) {
  const { store } = app;
  const ls = q.langs(store);
  const due = q.dueQueue(store, null).length;
  const s = q.settings(store);
  const now = Date.now();

  const cards = ls.map((l, i) => {
    const counts = q.stageCounts(store, l.id);
    const n = counts.slice(1).reduce((a, b) => a + b, 0);
    const days = Math.max(1, Math.round((now - l.createdAt) / DAY) + 1);
    return h('a', { class: 'card lang-card', href: `#/l/${l.id}` },
      h('div', { class: 'lang-band', style: { background: l.band || BANDS[i % BANDS.length] } },
        h('span', { class: 'tag glass' }, l.name),
        l.goal && h('span', { class: 'tag glass goal' }, l.goal),
        h('span', { class: 'since' }, `day ${days}`)),
      h('div', { class: 'stack', style: { padding: '16px 18px 18px', gap: '12px' } },
        h('div', { class: 'row between', style: { alignItems: 'flex-end' } },
          h('div', { class: 'row', style: { alignItems: 'baseline', gap: '6px' } }, h('span', { class: 'huge-num' }, n.toLocaleString()), h('span', { class: 'muted' }, unit(l, n))),
          h('span', { style: { paddingBottom: '4px' } }, h('b', null, q.dueQueue(store, l.id).length), ' due →')),
        stageBar(counts),
        h('div', { class: 'stage-names' }, h('span', null, 'Seen'), h('span', null, 'Recognize'), h('span', null, 'Recall'), h('span', null, h('b', null, 'Use')))));
  });

  const body = h('div', { class: 'stack', style: { gap: '18px' } },
    ls.length ? cards : h('div', { class: 'card pad stack' },
      h('h2', null, 'Start with a language'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'Each language gets its own Library, words, review and diario.'),
      h('div', { class: 'row wrap' }, PRESETS.map((p) => h('button', { class: 'btn-small solid', onclick: () => addLang(app, p) }, '+ ', p.name)))),
    h('button', { class: 'btn-ghost glass', onclick: () => addLangSheet(app) }, '+ Add a language'));

  const lastLang = localStorage.getItem('palabrista.lastLang');
  const hasHeader = !!(lastLang && store.get(`lang:${lastLang}`));
  return {
    el: screen({
      kicker: ['hola', s.name ? [' ', h('b', null, s.name.toLowerCase())] : '', due ? [', ', h('b', null, due), ' to review'] : ''],
      title: 'Your languages',
      right: h('div', { class: 'row' }, syncBadge(app), !hasHeader && h('a', { class: 'round glass', href: '#/settings', 'aria-label': 'Settings' }, icon('gear'))),
      body,
      foot: due > 0 && ls.length > 1 && roseButton(`Review ${ls.length === 2 ? 'both' : 'all'}, mixed · ${due} →`, { href: '#/review' }),
    }),
  };
}

export function addLang(app, preset) {
  const { store } = app;
  const n = q.langs(store).length;
  const id = preset.id && !store.has(`lang:${preset.id}`) ? preset.id : newId();
  store.put(`lang:${id}`, { id, name: preset.name, code: preset.code || '', signed: !!preset.signed, goal: preset.goal || '', band: BANDS[n % BANDS.length], order: n, createdAt: Date.now() });
  app.go(`#/l/${id}`);
}

export function addLangSheet(app, existing) {
  const name = input({ placeholder: 'Italiano, LSM, Deutsch…', value: existing?.name || '' });
  const code = input({ placeholder: 'it, de, lsm…', value: existing?.code || '' });
  const goal = input({ placeholder: 'Watch Valeria without subtitles', value: existing?.goal || '' });
  const signed = h('input', { type: 'checkbox', checked: existing?.signed });
  const have = new Set(q.langs(app.store).map((l) => l.id));
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, existing ? `Edit ${existing.name}` : 'Add a language'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    !existing && h('div', { class: 'row wrap' }, PRESETS.filter((p) => !have.has(p.id)).map((p) => h('button', { class: 'btn-small', onclick: () => { s.close(); addLang(app, p); } }, p.name))),
    field('Name', name),
    field('Language code', code, 'For links to dictionaries and voices (es, it, ase…). Optional.'),
    field('Goal', goal, 'Shows on its card. Optional.'),
    h('label', { class: 'row small' }, signed, 'A signed language (signs, video clips, no diario writing)'),
    roseButton(existing ? 'Save' : 'Add it', {
      onclick: () => {
        if (!name.value.trim()) return name.focus();
        if (existing) {
          app.store.put(`lang:${existing.id}`, { ...existing, name: name.value.trim(), code: code.value.trim(), goal: goal.value.trim(), signed: signed.checked });
          s.close();
        } else {
          s.close();
          addLang(app, { name: name.value.trim(), code: code.value.trim(), goal: goal.value.trim(), signed: signed.checked });
        }
      },
    })), { label: 'Add a language' });
}

const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

/** "Continue <Library item>": done once she saves a word from it or logs time on it today, or ticks it herself. */
function sourceRow(store, l, src, now) {
  const since = q.startOfDay(now);
  const saved = q.captures(store, l.id).some((c) => c.sourceId === src.id && c.createdAt >= since);
  const timed = store.list('time:').some((t) => t.sourceId === src.id && t.at >= since);
  const ticked = src.doneOn === dayKey(now);
  const logsItself = ['youtube', 'audio'].includes(playableOf(src)?.kind);
  return {
    title: `${l.signed ? 'Watch' : src.type === 'book' ? 'Read' : ['audio', 'song'].includes(src.type) ? 'Listen to' : 'Continue'} ${src.title}`,
    meta: saved ? 'Saved words from it today' : timed ? 'Logged time on it today' : ticked ? 'Done for today' : 'From your Library · tap the circle when done',
    done: saved || timed || ticked,
    href: `#/l/${l.id}/source/${src.id}`,
    toggle: saved || timed ? null : () => store.update(`source:${src.id}`, (x) => ({ ...x, doneOn: ticked ? null : dayKey(now) })),
    // Hand-logging is one tap from Today (a show on the TV or in the Spotify app doesn't log itself).
    action: !logsItself && { label: 'Log time', href: `#/l/${l.id}/time?new=1&source=${src.id}` },
  };
}

/** The Review row on Today: done once the day's due cards are reviewed (cards coming back later
 *  stay a small line instead of unticking it); when nothing is due, when the next ones come. */
function reviewRow(rs, id, now, mins) {
  const href = rs.due.length || rs.overflowCount ? `#/review?lang=${id}` : null;
  if (rs.done) {
    const meta = rs.again ? `Done · ${rs.again} back now` : rs.later ? `Done · ${rs.later} more later today` : 'All done for today';
    return { title: 'Review', meta, done: true, href };
  }
  const bd = rs.breakdown || {};
  const newN = (bd.newWords || 0) + (bd.patterns || 0);
  if (rs.due.length) return { title: `${plural(rs.fresh.length || rs.due.length, 'card')} ${rs.doneToday ? 'left ' : ''}today`, meta: `≈ ${Math.max(1, mins)} min${newN ? ` · ${newN} new` : ''}`, done: false, href, go: 'Review' };
  if (rs.next) return { title: 'Review', meta: `Nothing due · next: ${rs.nextCount} ${q.whenText(rs.next, now)}`, done: true, quiet: true, href: null };
  return null;
}

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** The next thing to aim for: her own open goal first, else the first open can-do a level up in her weakest skill. */
export function nextCanDo(store, l) {
  const goals = store.list('goal:').filter((g) => g.lang === l.id);
  const own = goals.filter((g) => !g.builtin && !g.done).sort((a, b) => a.createdAt - b.createdAt)[0];
  if (own) return { text: own.text, sub: 'Your goal' };
  const done = new Set(goals.filter((g) => g.done && g.builtin).map((g) => g.builtin));
  const levels = skillLevels(l);
  const order = Object.keys(SKILLS).sort((a, b) => LEVELS.indexOf(levels[a] || 'A0') - LEVELS.indexOf(levels[b] || 'A0'));
  for (const sk of order) {
    const p = skillProgress(sk, levels[sk] || null, (k) => done.has(k));
    if (!p.next || p.level === 'C2') continue;
    const i = CAN_DO[p.next][sk].findIndex((_, j) => !done.has(`${p.next}.${sk}.${j}`));
    if (i >= 0) return { text: CAN_DO[p.next][sk][i], sub: `Toward ${p.next} · ${SKILLS[sk].toLowerCase()}` };
  }
  return null;
}

function planItem(p, isNext, store, allOthersDone) {
  const fresh = p.done && justTickedTitle === p.title;
  const onToggle = p.toggle && (() => {
    const turningOn = !p.done;
    if (turningOn) {
      justTickedTitle = p.title;
      setTimeout(() => { if (justTickedTitle === p.title) justTickedTitle = null; }, 650);
      if (allOthersDone) feel.complete(store);
      else feel.check(store);
    } else {
      justTickedTitle = null;
      feel.tap(store);
    }
    p.toggle();
  });
  const mark = onToggle
    ? h('button', { class: `plan-dot${p.done ? ' done' : ''}${fresh ? ' just-ticked' : ''}`, 'aria-label': p.done ? 'Not done after all' : 'Mark done for today', 'aria-pressed': String(!!p.done), onclick: onToggle }, p.done && icon('check', 14))
    : h('span', { class: `plan-dot${p.done ? ' done' : ''}`, 'aria-hidden': 'true' }, p.done && icon('check', 14));
  return h('div', { class: `plan-item${p.done && !p.quiet ? ' done' : ''}${isNext ? ' next' : ''}` },
    mark,
    h(p.href ? 'a' : 'div', { class: 'plan-txt', href: p.href },
      h('b', null, p.title),
      h('span', { class: 'small muted' }, p.meta)),
    p.action && h('a', { class: 'plan-act', href: p.action.href }, p.action.label),
    p.go ? h('a', { class: 'btn-coral plan-go', href: p.href }, p.go) : isNext && h('span', { class: 'next-tag' }, 'Next'));
}

export function today(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  if (!l) return { el: screen({ back: { href: '#/languages', label: 'Languages' }, body: h('p', null, 'That language is gone.') }) };
  const now = Date.now();
  const s = q.settings(store);
  const due = q.dueQueue(store, id, now);
  const counts = q.stageCounts(store, id);
  const total = counts.slice(1).reduce((a, b) => a + b, 0);
  const inbox = q.inbox(store, id);
  const using = q.sources(store, id).filter((x) => x.status === 'using');
  const mins = Math.round(due.length * 0.4);
  const since = q.startOfDay(now);
  const diaryToday = !l.signed && q.entries(store, id).some((e) => e.createdAt >= since);
  const rs = q.reviewStatus(store, id, now);
  const cando = nextCanDo(store, l);
  const tickedToday = store.list('goal:').some((g) => g.lang === id && g.done && g.doneAt >= since);
  const capsule = store.get(`capsule:${id}:${monthKey()}`);
  const monthName = new Date().toLocaleDateString('en', { month: 'long' });

  const plan = [
    reviewRow(rs, id, now, mins),
    !total && { title: l.signed ? 'Save your first sign' : 'Find words in your Library', meta: l.signed ? 'Mark a moment in a video and add the gloss' : 'Tap any word in a transcript to save it', done: false, href: l.signed ? `#/l/${id}/sign` : `#/l/${id}/library` },
    !l.signed && { title: 'Write in your diario', meta: diaryToday ? 'Written today' : '≈ 5 min · use words you are learning', done: diaryToday, href: `#/l/${id}/diario/new` },
    using[0] && sourceRow(store, l, using[0], now),
    inbox.length && { title: `Sort ${plural(inbox.length, 'capture')} in your inbox`, meta: 'Add meanings and start practising', done: false, href: `#/l/${id}/inbox` },
    cando && { title: cando.sub === 'Your goal' ? cando.text : `Try a can-do: ${cando.text.charAt(0).toLowerCase()}${cando.text.slice(1)}`, meta: tickedToday ? 'Ticked one off today' : cando.sub, done: tickedToday, href: `#/l/${id}/goals` },
    (!capsule || capsule.at >= since) && { title: `Record your ${monthName} capsule`, meta: capsule ? `Done · ${l.signed ? 'watch' : 'hear'} how far you have come →` : 'One minute, once a month', done: !!capsule, href: `#/l/${id}/capsule` },
  ].filter(Boolean);
  const counted = plan.filter((p) => !p.quiet);
  const doneN = counted.filter((p) => p.done).length;
  const allDone = counted.length > 0 && doneN === counted.length;
  const nextI = plan.findIndex((p) => !p.done && p.href);

  const planCard = h('section', { class: `card pad stack plan-card${allDone ? ' all-done' : ''}` },
    h('div', { class: 'row between' },
      h('h2', null, "Today's plan"),
      allDone
        ? h('span', { class: 'today-all-done' }, '✓ All set for today')
        : h('span', { class: 'small muted' }, `${doneN} of ${counted.length} done`)),
    h('div', { class: 'progress thin' }, h('div', { style: { width: `${counted.length ? Math.round((doneN / counted.length) * 100) : 0}%` } })),
    plan.map((p, i) => planItem(p, i === nextI, store, !p.done && doneN + 1 >= counted.length)));

  // Words: the stage bar and the four stages, each opening its words.
  const stageLink = (i) => h('a', { class: 'stage-link', href: `#/l/${id}/words?stage=${i}` },
    h('span', { class: 'row', style: { gap: '8px' } }, h('span', { class: 'dot', style: { background: STAGE[i].bg, boxShadow: `inset 0 0 0 1px ${STAGE[i].bd}` } }), STAGE[i].name),
    h('b', null, counts[i].toLocaleString()));
  const leeches = q.cards(store, id).filter((c) => !c.suspended && q.isScheduled(c) && (c.fsrs.lapses || 0) >= 4).length;
  const wordsCard = h('section', { class: 'card pad stack t-words' },
    h('div', { class: 'row between' }, h('h2', null, l.signed ? 'Signs' : 'Words'), h('a', { class: 'more-a', href: `#/l/${id}/words` }, 'See all →')),
    h('div', { class: 'row', style: { alignItems: 'baseline', gap: '8px' } }, h('span', { class: 'big-num' }, total.toLocaleString()), h('span', { class: 'small muted' }, `${unit(l, total)} · tap a stage`)),
    stageBar(counts, 12),
    h('div', { class: 'grid2 stage-links' }, [1, 2, 3, 4].map(stageLink)),
    h('span', { class: 'tiny muted' }, h('b', { style: { color: 'var(--ink)' } }, counts[5].toLocaleString()), ' known', leeches ? ` · ${leeches} keep slipping (need a new hint)` : ''));

  // Goals: how much of everyday speech she knows, and the next can-do.
  const freq = q.frequencyList(store, id)?.words || [];
  const stages = q.stageMap(store, id);
  const lem = q.listLemma(store, id);
  const hidden = q.hiddenWords(store, id);
  const activeFreq = hidden.size ? freq.filter((w) => !hidden.has(lem(w))) : freq;
  const pct = !l.signed && activeFreq.length ? Math.round(coverage(activeFreq, (w) => stages.get(lem(w))) * 100) : null;
  const goalsCard = h('a', { class: 'card pad stack s t-goals', href: `#/l/${id}/goals` },
    h('div', { class: 'row between' }, h('h2', null, 'Goals'), h('span', { class: 'more-a' }, 'Open →')),
    pct != null
      ? h('div', { class: 'row', style: { alignItems: 'baseline', gap: '6px' } }, h('span', { class: 'big-num' }, `${pct}%`), h('span', { class: 'small muted' }, `of everyday ${langEn(l)}`))
      : h('div', { class: 'row', style: { alignItems: 'baseline', gap: '6px' } }, h('span', { class: 'big-num' }, (counts[4] + counts[5]).toLocaleString()), h('span', { class: 'small muted' }, 'you use or know')),
    pct != null && h('div', { class: 'progress thin' }, h('div', { style: { width: `${pct}%` } })),
    cando && h('span', { class: 'small' }, 'Next: ', h('b', null, cando.text)));

  // Due in the next 7 days.
  const week = q.dueByDay(store, id, now);
  const most = Math.max(1, ...week.map((d) => d.n));
  const dueCard = h('section', { class: 'card pad stack s t-due' },
    h('div', { class: 'row between' }, h('h2', null, 'Due this week'), h('span', { class: 'small muted' }, `up to ${rs.dailyCards} a day`)),
    h('div', { class: 'due-chart' }, week.map((d, i) => h('div', { class: 'due-col', title: `${d.n} on ${new Date(d.at).toLocaleDateString('en', { weekday: 'long' })}` },
      h('span', { class: 'tiny muted' }, d.n),
      h('span', { class: `due-bar${i === 0 ? ' now' : ''}`, style: { height: `${Math.max(3, Math.round((d.n / most) * 54))}px` } }),
      h('span', { class: 'tiny muted due-day' }, h('span', { class: 'dl-full' }, i === 0 ? 'Today' : new Date(d.at).toLocaleDateString('en', { weekday: 'short' })), h('span', { class: 'dl-short', 'aria-hidden': 'true' }, i === 0 ? 'Now' : new Date(d.at).toLocaleDateString('en', { weekday: 'short' }).slice(0, 2)))))));

  // Quick study: ready-made practice, one tap each.
  const caps = q.captures(store, id);
  const practiceHref = (f) => `#/review?${new URLSearchParams({ lang: id, practice: '1', from: 'today', ...f })}`;
  const lastSrc = q.sources(store, id).filter((x) => caps.some((c) => c.sourceId === x.id)).sort((a, b) => (b.touchedAt || b.createdAt || 0) - (a.touchedAt || a.createdAt || 0))[0];
  const quick = [
    lastSrc && [lastSrc.title, { src: lastSrc.id }],
    !l.signed && ['Conjugation', { kind: 'conj' }],
    ['Hardest 20', { hardest: '1' }],
    ['Past mistakes', { kind: 'fix' }],
    ['New this week', { recent: '7' }],
  ].filter(Boolean).map(([label, f]) => ({ label, f, n: q.practiceCards(store, id, { ...f, limit: 9999 }, now).length })).filter((x) => x.n);
  const quickCard = h('section', { class: 'card pad stack s t-quick' },
    h('div', { class: 'row between' }, h('h2', null, 'Quick study'), h('a', { class: 'more-a', href: `#/l/${id}/study` }, 'Build your own →')),
    quick.length
      ? h('div', { class: 'row wrap', style: { gap: '8px' } }, quick.map((x) => h('a', { class: 'qchip', href: practiceHref({ ...x.f, limit: '20' }), title: x.label }, h('span', { class: 'qchip-l' }, x.label), ' · ', x.n > 20 ? `20 of ${x.n}` : x.n)))
      : h('span', { class: 'small muted' }, 'Practice sessions show up here once you save some words.'));

  const head = h('div', { class: 'today-head' },
    h('div', null,
      h('p', { class: 'kicker' }, greeting(l, s.name), counted.length ? [' · ', h('b', null, `${doneN} of ${counted.length} done`)] : ''),
      h('h1', { class: 'title' }, 'Today')),
    !l.signed && h('a', { class: 'btn-glass desk-only', href: `#/l/${id}/diario/new` }, 'Write in your diario →'));

  return {
    el: screen({
      wide: true,
      body: [head, h('div', { class: 'today-grid' }, planCard, h('div', { class: 'today-side' }, wordsCard, goalsCard, dueCard, quickCard))],
      nav: langNav(id, 'today', () => addSheet(app, l)),
    }),
  };
}

/** The old More page is gone: its pieces live on Goals (progress, time, capsule, level), in Add
 *  (import) and in Settings (languages). Old links land on Goals. */
export function more(app, { lang: id }, query) {
  history.replaceState(null, '', `#/l/${id}/goals`);
  return goalsView(app, { lang: id }, query);
}

export { BANDS, ghostButton };
