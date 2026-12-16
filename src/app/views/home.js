// B: your languages, and A: a language's Today.

import { h, screen, langNav, roseButton, ghostButton, stageBar, sheet, field, input, icon, plural, toast } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { addSheet } from './add.js';
import { syncBadge } from './settings.js';

const BANDS = ['#5FAFBF', '#FCE2DA', '#96D4E4', '#E4F3F7', '#D9E8D0'];
const PRESETS = [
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
  if (!ls.length) return languages(app);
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

  return {
    el: screen({
      kicker: ['hola', s.name ? [' ', h('b', null, s.name.toLowerCase())] : '', due ? [', ', h('b', null, due), ` ${due === 1 ? 'card is' : 'cards are'} waiting`] : ''],
      title: 'Your languages',
      right: h('div', { class: 'row' }, syncBadge(app), h('a', { class: 'round glass', href: '#/settings', 'aria-label': 'Settings' }, icon('gear'))),
      body,
      foot: due > 0 && ls.length > 1 && roseButton(`Review ${ls.length === 2 ? 'both' : 'all'}, mixed · ${due} →`, { href: '#/review' }),
    }),
  };
}

function addLang(app, preset) {
  const { store } = app;
  const n = q.langs(store).length;
  const id = preset.id && !store.has(`lang:${preset.id}`) ? preset.id : newId();
  store.put(`lang:${id}`, { id, name: preset.name, code: preset.code || '', signed: !!preset.signed, goal: preset.goal || '', band: BANDS[n % BANDS.length], order: n, createdAt: Date.now() });
  app.go(`#/l/${id}`);
}

export function addLangSheet(app, existing) {
  const name = input({ placeholder: 'Italiano, LSM, Deutsch…', value: existing?.name || '' });
  const code = input({ placeholder: 'it, de, lsm…', value: existing?.code || '' });
  const goal = input({ placeholder: 'B1 by August', value: existing?.goal || '' });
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
  return {
    pre: l.signed ? 'Watch' : src.type === 'book' ? 'Read' : src.type === 'audio' ? 'Listen to' : 'Continue',
    key: src.title,
    meta: saved ? 'Saved words from it today' : timed ? 'Logged time on it today' : ticked ? 'Done for today' : 'From your Library · tap the circle when done',
    done: saved || timed || ticked,
    href: `#/l/${l.id}/source/${src.id}`,
    toggle: saved || timed ? null : () => store.update(`source:${src.id}`, (x) => ({ ...x, doneOn: ticked ? null : dayKey(now) })),
  };
}

/** The Review row on Today: done once the day's due cards are reviewed (cards coming back later
 *  stay a small line instead of unticking it); when nothing is due, when the next ones come. */
function reviewRow(rs, id, now, mins, newWords) {
  const href = rs.due.length ? `#/review?lang=${id}` : null;
  if (rs.done) {
    const meta = rs.again ? `Done · ${plural(rs.again, 'card')} back now` : rs.later ? `Done · ${rs.later} more later today` : 'All done for today';
    return { pre: 'Review', key: 'done', meta, done: true, href };
  }
  if (rs.due.length) return { pre: 'Review', key: plural(rs.fresh.length || rs.due.length, 'card'), meta: `≈ ${Math.max(1, mins)} min${newWords ? ` · ${plural(newWords, 'new card')}` : ''}`, done: false, href };
  if (rs.next) return { pre: 'Review', key: 'nothing due', meta: `Next: ${plural(rs.nextCount, 'card')} ${q.whenText(rs.next, now)}`, done: false, href: null };
  return { pre: 'Review', key: 'nothing yet', meta: 'Save some words to make cards', done: false, href: null };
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
  const diaryToday = !l.signed && q.entries(store, id).some((e) => e.createdAt >= q.startOfDay(now));
  const rs = q.reviewStatus(store, id, now);
  const minutesWeek = q.minutesSince(store, id, now - 7 * DAY);
  const mistakes = store.list('mistake:').filter((m) => m.lang === id);
  const newWords = due.filter((c) => c.fsrs.state === 'new').length;

  const plan = [
    reviewRow(rs, id, now, mins, newWords),
    !l.signed && { pre: 'Write in your', key: 'diario', meta: diaryToday ? 'Written today' : '≈ 5 min · use words you are learning', done: diaryToday, href: `#/l/${id}/diario/new` },
    inbox.length && { pre: 'Sort', key: plural(inbox.length, 'capture'), post: 'in your inbox', meta: 'Add meanings, make cards', done: false, href: `#/l/${id}/inbox` },
    using[0] && sourceRow(store, l, using[0], now),
  ].filter(Boolean);

  const planCard = h('section', { class: 'card pad stack', style: { gap: '14px' } },
    h('div', { class: 'row between' }, h('h2', null, "Today's plan"), h('span', { class: 'small muted' }, minutesWeek ? [h('b', null, minutesWeek), ' min this week'] : '')),
    plan.map((p) => h('div', { class: 'plan-row' },
      p.toggle
        ? h('button', { class: `plan-dot${p.done ? ' done' : ''}`, 'aria-label': p.done ? 'Not done after all' : 'Mark done for today', 'aria-pressed': String(!!p.done), onclick: p.toggle }, p.done && icon('check', 14))
        : h('span', { class: `plan-dot${p.done ? ' done' : ''}` }, p.done && icon('check', 14)),
      h(p.href ? 'a' : 'div', { class: 'grow', href: p.href, style: { textDecoration: 'none' } },
        h('div', null, p.pre, ' ', h('b', null, p.key), p.post ? ' ' + p.post : ''),
        h('div', { class: 'small muted' }, p.meta)))),
    due.length ? roseButton('Start review →', { href: `#/review?lang=${id}` }) : roseButton(l.signed ? '+ Save a sign' : '+ Find words in your Library', { href: l.signed ? `#/l/${id}/sign` : `#/l/${id}/library` }));

  const words = h('a', { class: 'card s pad-s stack s', href: `#/l/${id}/words`, style: { textDecoration: 'none' } },
    h('span', { class: 'small muted' }, l.signed ? 'Signs' : 'Words'),
    h('span', { class: 'big-num' }, total.toLocaleString()),
    stageBar(counts, 8),
    h('span', { class: 'small muted' }, h('b', { style: { color: 'var(--ink)' } }, counts[4] + counts[5]), ' you use or know'));

  const side = h('div', { class: 'stack', style: { gap: '12px' } },
    h('a', { class: 'card s', href: `#/l/${id}/cards?kind=fix`, style: { padding: '12px 14px', textDecoration: 'none' } },
      h('div', { class: 'small muted' }, 'Mistake bank'),
      h('div', null, mistakes.length ? [h('b', null, mistakes.filter((m) => !m.carded).length), ' not on cards yet'] : 'Note one down')),
    h('a', { class: 'card s', href: `#/l/${id}/goals`, style: { padding: '12px 14px', textDecoration: 'none' } },
      h('div', { class: 'small muted' }, 'Goals and time'),
      h('div', null, minutesWeek ? [h('b', null, minutesWeek), ' min this week'] : 'Log some time')));

  return {
    el: screen({
      kicker: greeting(l, s.name),
      title: 'Today',
      right: h('a', { class: 'chip glass', href: `#/l/${id}/more` }, 'More ⋯'),
      wide: true,
      body: h('div', { class: 'dash' }, planCard, h('div', { class: 'grid2 dash-side' }, words, side)),
      nav: langNav(id, 'today', () => addSheet(app, l)),
    }),
  };
}

/** Everything else for a language: notebook, import, placement, settings for it. */
export function more(app, { lang: id }) {
  const l = q.lang(app.store, id);
  const link = (href, title, sub) => h('a', { class: 'more-link', href }, h('b', null, title), h('div', { class: 'small muted' }, sub));
  const group = (title, ...links) => h('section', { class: 'card pad stack s' }, h('h2', null, title), links);
  return {
    el: screen({
      back: { href: `#/l/${id}`, label: 'Today' }, tag: l.name, title: 'More',
      wide: true,
      body: h('div', { class: 'stack' },
        h('div', { class: 'more-grid' },
          group('Your progress',
            link(`#/l/${id}/goals`, 'Goals', 'Your own goals, your level for each skill, and what A1 to C2 mean'),
            link(`#/l/${id}/time`, 'Time', 'Minutes spent, by activity'),
            !l.signed && link(`#/l/${id}/capsule`, 'Time capsule', 'Record yourself once a month, and hear how far you have come')),
          group('Your notes',
            link(`#/l/${id}/notes`, 'Notebook', 'Grammar notes, class notes, anything you want to keep'),
            !l.signed && link(`#/l/${id}/cards?kind=fix`, 'Mistakes', 'Every mistake and its fix (each also shows on its word)')),
          group('Bring words in',
            link(`#/l/${id}/import`, 'Import words', 'From Anki, a spreadsheet, markdown or a messy list'),
            link(`#/l/${id}/placement`, 'Find my level', 'A prompt for your AI assistant, then paste its answer back'))),
        h('h3', { class: 'more-h' }, l.name),
        h('div', { class: 'row wrap' }, h('button', { class: 'btn-small', onclick: () => addLangSheet(app, l) }, `Edit name and goal`),
        h('button', {
          class: 'btn-link small', style: { color: 'var(--muted)' },
          onclick: () => {
            if (!confirm(`Remove ${l.name} from your languages? Its words and cards stay saved, and adding it back brings them back.`)) return;
            app.store.remove(`lang:${id}`);
            toast(`${l.name} removed.`);
            app.go('#/languages');
          },
        }, `Remove ${l.name}`))),
      nav: langNav(id, null, () => addSheet(app, l)),
    }),
  };
}

export { BANDS, ghostButton };
