// Goals: what the CEFR levels mean, her level per skill, can-do lists for the next level up
// (built in, plus her own), a rough progress estimate, and a note when she ticks one off.

import { h, screen, langNav, smallButton, sheet, field, input, textarea, icon, toast, ago } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { LEVELS, SKILLS, LEVEL_INFO, VOCAB, CAN_DO, skillProgress, vocabLevel } from '../../model/cefr.js';
import { addSheet } from './add.js';
import { everydayCards } from './words.js';

const builtinId = (langId, key) => `cefr-${langId}-${key.replace(/\./g, '-')}`;

export function goalsView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const levels = l.levels || {};
  const goals = store.list('goal:').filter((g) => g.lang === id);
  const doneKeys = new Set(goals.filter((g) => g.done && g.builtin).map((g) => g.builtin));
  const own = goals.filter((g) => !g.builtin).sort((a, b) => (a.done - b.done) || a.createdAt - b.createdAt);
  const known = q.words(store, id).filter((w) => w.stage >= 2).length;
  const vl = vocabLevel(known);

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
    setTimeout(() => note.focus(), 50);
  };
  const goalRow = (g) => h('div', { class: 'goal-row' },
    h('input', { type: 'checkbox', class: 'tick', checked: g.done || null, 'aria-label': g.text, onchange: (e) => { e.target.checked = !!g.done; tick(g, !g.done); } }),
    h('div', { class: 'grow stack', style: { gap: '2px' } },
      h('span', { style: g.done ? { color: 'var(--muted)' } : null }, g.text),
      g.done && h('span', { class: 'tiny muted' }, `done ${ago(g.doneAt)}`, g.note ? ` · “${g.note}”` : '')),
    !g.builtin && h('button', { class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => store.remove(`goal:${g.id}`) }, 'remove'));

  const skillCard = (skill) => {
    const p = skillProgress(skill, levels[skill] || null, (k) => doneKeys.has(k));
    const items = CAN_DO[p.next][skill].map((text, i) => {
      const key = `${p.next}.${skill}.${i}`;
      const gid = builtinId(id, key);
      return store.get(`goal:${gid}`) || { id: gid, lang: id, kind: 'can-do', builtin: key, text, done: false, createdAt: 0 };
    });
    return h('section', { class: 'card pad stack s' },
      h('div', { class: 'row between wrap', style: { gap: '8px' } }, h('h3', null, SKILLS[skill]),
        h('select', { class: 'inp level-sel', 'aria-label': `Your ${SKILLS[skill].toLowerCase()} level`, onchange: (e) => setLevel(skill, e.target.value) },
          h('option', { value: '' }, 'Not sure'), LEVELS.map((lv) => h('option', { value: lv, selected: levels[skill] === lv || null }, `${lv} · ${LEVEL_INFO[lv].name}`)))),
      h('span', { class: 'small muted' }, levels[skill] === 'C2' ? 'The top of the scale.' : `Toward ${p.next}: ${p.ticked} of ${p.total}`),
      h('div', { class: 'progress', style: { height: '8px' } }, h('div', { style: { width: `${Math.round(p.share * 100)}%` } })),
      items.map(goalRow));
  };

  const goalText = input({ placeholder: 'In your words: watch Valeria without subtitles' });
  const addOwn = () => {
    if (!goalText.value.trim()) return goalText.focus();
    const gid = newId();
    store.put(`goal:${gid}`, { id: gid, lang: id, kind: 'can-do', text: goalText.value.trim(), done: false, createdAt: Date.now() });
  };

  return {
    el: screen({
      title: 'Goals', kicker: [l.name, ' · what you can do, and how it’s growing'], wide: true,
      body: h('div', { class: 'dash' },
        h('div', { class: 'stack' },
          everydayCards(app, l),
          h('section', { class: 'card pad stack' },
            h('h2', null, 'Your own goals'),
            h('p', { class: 'small muted', style: { margin: 0 } }, 'What do you want to be able to do? Real things you care about beat any level.'),
            own.length ? own.map(goalRow) : null,
            h('div', { class: 'row' }, goalText, smallButton('Add', { onclick: addOwn }))),
          h('div', { class: 'skills' }, Object.keys(SKILLS).map(skillCard))),
        h('div', { class: 'stack' },
          h('section', { class: 'card pad stack s' },
            h('h2', null, 'Words'),
            h('p', { style: { margin: 0 } }, h('b', null, known.toLocaleString()), ` ${l.signed ? 'signs' : 'words'} you know.`, vl ? [' That’s about what ', h('b', null, vl), ' learners know.'] : ''),
            h('span', { class: 'small muted' }, `A rough guide: ${LEVELS.map((lv) => `${lv} ${VOCAB[lv].toLocaleString()}`).join(' · ')}.`)),
          h('section', { class: 'card pad stack s' },
            h('h2', null, 'Time and recordings'),
            h('a', { class: 'more-link', href: `#/l/${id}/time` }, h('b', null, 'Time'), h('div', { class: 'small muted' }, 'Minutes spent, by activity')),
            !l.signed && h('a', { class: 'more-link', href: `#/l/${id}/capsule` }, h('b', null, 'Time capsule'), h('div', { class: 'small muted' }, 'Record yourself once a month, and hear how far you have come')),
            h('a', { class: 'more-link', href: `#/l/${id}/placement` }, h('b', null, 'Find my level'), h('div', { class: 'small muted' }, 'A prompt for your AI assistant, then paste its answer back'))),
          cefrExplainer())),
      nav: langNav(id, 'goals', () => addSheet(app, l)),
    }),
  };
}

/** The CEFR scale in plain words. */
export function cefrExplainer() {
  return h('section', { class: 'card pad stack s', id: 'cefr' },
    h('h2', null, 'What the levels mean'),
    h('p', { class: 'small muted', style: { margin: 0 } }, 'The CEFR (Common European Framework of Reference) is the scale most courses and exams use: six levels, A1 to C2, judged separately for listening, reading, speaking and writing. You are usually a little ahead in some and behind in others.'),
    LEVELS.map((lv) => h('div', { class: 'cefr-row' }, h('b', { class: 'cefr-lv' }, lv), h('div', null, h('b', null, LEVEL_INFO[lv].name), ' ', h('span', { class: 'small muted' }, LEVEL_INFO[lv].text)))));
}

