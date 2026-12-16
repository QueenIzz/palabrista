// The diario: short entries written in the language, from a prompt, trying out words she's
// learning. Any of her words written here (in any form) counts as Use.

import { h, fill, screen, langNav, roseButton, smallButton, sheet, textarea, icon, toast, plural, copyText, ago } from '../ui.js';
import * as q from '../../data/queries.js';
import { activeTimer } from '../timer.js';
import { mistakesOf, mistakeCard } from './mistakes.js';
import { newId } from '../../data/keys.js';
import { tokenize } from '../../model/text.js';
import { extractJson } from '../../model/claude.js';
import { addSheet } from './add.js';

const PROMPTS_ES = [
  '¿Qué hiciste esta mañana, paso a paso?',
  'Describe tu cocina como si alguien nunca la hubiera visto.',
  '¿Qué te gustaría aprender este año, y por qué?',
  'Cuenta algo que te hizo reír esta semana.',
  'Si pudieras vivir en otra ciudad un mes, ¿cuál sería?',
  'Describe a una persona que admiras sin decir su nombre.',
  '¿Qué harías con un día entero libre mañana?',
  'Escribe sobre la última comida que de verdad disfrutaste.',
  '¿Qué serie, libro o video te enseñó algo nuevo últimamente?',
  'Cuenta un recuerdo de cuando eras niña.',
  '¿Qué te pone nerviosa, y qué haces para calmarte?',
  'Describe el tiempo que hace hoy y cómo te afecta.',
  'Escribe una carta corta a tu yo de hace un año.',
  '¿Cuál es tu rutina antes de dormir?',
  'Imagina que te mudas mañana: ¿qué te llevas y qué dejas?',
  'Cuenta una conversación que tuviste hoy.',
  '¿Qué opinas de las redes sociales? Da dos razones.',
  'Describe tu lugar favorito para estar tranquila.',
  '¿Qué tradición de tu familia te gusta más?',
  'Si fueras experta en algo de repente, ¿en qué te gustaría que fuera?',
  'Escribe sobre algo que salió mal y lo que aprendiste.',
  '¿Qué harías si no tuvieras miedo?',
  'Describe tu semana ideal.',
  'Cuenta una historia que empiece con: «Nunca pensé que…»',
  '¿Qué cambiarías de tu barrio?',
  'Escribe sobre una canción que significa algo para ti.',
  'Explica cómo se hace tu receta favorita.',
  '¿Qué te gustaría decirle a alguien y todavía no le has dicho?',
];
const PROMPTS_OTHER = [
  'What did you do this morning, step by step?',
  'Describe your kitchen to someone who has never seen it.',
  'Write about the last meal you really enjoyed.',
  'Tell a story that starts with "I never thought…"',
  'What would you do with a whole free day tomorrow?',
];

const dayIndex = () => Math.floor(Date.now() / 86_400_000);
export const promptFor = (l, offset = 0) => {
  const list = l.code === 'es' ? PROMPTS_ES : PROMPTS_OTHER;
  return list[(dayIndex() + offset) % list.length];
};

/** Words to try today: ones she can recognize or recall but hasn't used yet, the newest first. */
function wordsToTry(store, id, n = 4) {
  return q.words(store, id).filter((w) => w.stage === 2 || w.stage === 3).sort((a, b) => b.createdAt - a.createdAt).slice(0, n);
}

// Words she is learning (not ones she marked as already known): these are the ones worth marking.
const learning = (store, id) => new Set(q.words(store, id).filter((w) => !w.knownAt || w.usedAt).map((w) => w.lemma));

/** Entry text with the words she's learning marked: writing them is what moves them to Use. */
function highlighted(store, id, text) {
  const lem = q.lemmatizer(store, id);
  const known = learning(store, id);
  const out = [];
  let pos = 0;
  for (const t of tokenize(text)) {
    if (t.start > pos) out.push(text.slice(pos, t.start));
    out.push(known.has(lem(t.text)) ? h('span', { class: 'used', title: lem(t.text) }, t.text) : t.text);
    pos = t.end;
  }
  out.push(text.slice(pos));
  return out;
}

export function diarioView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const list = q.entries(store, id);
  const lem = q.lemmatizer(store, id);
  const known = learning(store, id);
  return {
    el: screen({
      back: { href: `#/l/${id}`, label: 'Today' }, tag: l.name, title: 'Diario',
      body: [
        h('a', { class: 'card pad stack s', href: `#/l/${id}/diario/new`, style: { textDecoration: 'none' } },
          h('span', { class: 'small muted' }, "Today's prompt"),
          h('span', { style: { fontSize: '20px', fontWeight: 700, lineHeight: 1.3 } }, promptFor(l))),
        list.length ? h('div', { class: 'stack' }, list.map((e) => {
          const usedHere = new Set(tokenize(e.text).map((t) => lem(t.text)).filter((x) => known.has(x)));
          return h('a', { class: 'card s pad-s stack s', href: `#/l/${id}/diario/${e.id}`, style: { textDecoration: 'none' } },
            h('div', { class: 'row between' }, h('span', { class: 'tiny muted' }, ago(e.createdAt)), h('span', { class: 'tiny muted' }, usedHere.size ? plural(usedHere.size, 'word you are learning', 'words you are learning') : '')),
            e.prompt && h('span', { class: 'small muted ellipsis' }, e.prompt),
            h('span', { style: { display: '-webkit-box', WebkitLineClamp: '3', WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, e.text));
        })) : h('div', { class: 'card pad empty-note muted' }, 'Your entries will be here. A few lines a day is plenty.'),
      ],
      foot: roseButton('Write today’s entry', { href: `#/l/${id}/diario/new` }),
      nav: langNav(id, 'diario', () => addSheet(app, l)),
    }),
  };
}

/** A suggested word with its meaning (and where she met it) on hover, or on tap without leaving the text box. */
function defWord(store, id, w, done) {
  const met = q.captures(store, id).filter((c) => c.lemma === w.lemma).sort((a, b) => b.createdAt - a.createdAt);
  const meaning = w.meaning || met.find((c) => c.meaning)?.meaning || '';
  const example = met.find((c) => c.sentence)?.sentence || '';
  const pop = h('span', { class: 'def-pop', role: 'tooltip' },
    h('b', null, w.lemma),
    h('span', null, meaning || 'No meaning saved yet.'),
    example && h('i', { class: 'small' }, `“${example}”`));
  const el = h('span', {
    class: 'def', tabindex: '0',
    style: { textDecoration: done ? 'line-through' : 'none', color: done ? 'var(--muted)' : 'var(--ink)' },
    onmouseenter: () => place(),
    onfocus: () => place(),
    // a tap opens it without taking the cursor out of the entry
    onpointerdown: (e) => { if (e.pointerType !== 'mouse') { e.preventDefault(); place(); el.classList.toggle('open'); } },
  }, w.lemma, pop);
  const place = () => el.classList.toggle('flip', el.getBoundingClientRect().left > window.innerWidth / 2);
  return el;
}

export function entryView(app, { lang: id, entry: eid }, query = {}) {
  const { store } = app;
  const l = q.lang(store, id);
  const isNew = eid === 'new';
  const old = isNew ? null : store.get(`entry:${eid}`);
  let offset = 0;
  let prompt = old?.prompt ?? promptFor(l);
  const promptEl = h('span', { style: { fontSize: '19px', fontWeight: 700, lineHeight: 1.3 } }, prompt);
  const text = textarea({ value: old?.text || '', placeholder: 'Escribe aquí…', style: { minHeight: '260px', fontSize: '17px', background: '#fff', boxShadow: 'inset 0 0 0 1px var(--line)' }, lang: l.code || undefined, spellcheck: 'false' });
  const live = h('div', { class: 'small muted' });
  // "Write with it" on a word page puts that word first in the list to try.
  const asked = query.use ? q.words(store, id).find((w) => w.lemma === query.use) : null;
  const tryList = [...(asked ? [asked] : []), ...wordsToTry(store, id).filter((w) => w.lemma !== asked?.lemma)];
  const lem = q.lemmatizer(store, id);
  const tried = () => new Set(tokenize(text.value).map((t) => lem(t.text)));
  const drawTry = () => {
    const t = tried();
    fill(live, tryList.length ? ['Try: ', ...tryList.flatMap((w, i) => [i ? ', ' : '', defWord(store, id, w, t.has(w.lemma))])] : '');
  };
  text.addEventListener('input', drawTry);
  const clock = activeTimer(); // writing time logs itself
  // One past mistake to get right this time (a different one most days).
  const ms = isNew ? mistakesOf(store, id) : [];
  const pastMistake = ms.length ? ms[Math.floor(Date.now() / 864e5) % ms.length] : null;
  // A tense she's drilling, to try in writing.
  const tenses = isNew ? (store.get(`conjdrill:${id}`)?.tenses || []) : [];
  const tense = tenses.length ? tenses[Math.floor(Date.now() / 864e5) % tenses.length] : null;
  const TENSE_PROMPT = { pres: 'the present', pret: 'the preterite (what happened)', impf: 'the imperfect (how things used to be)', fut: 'the future', cond: 'the conditional (what you would do)', subj: 'the subjunctive (ojalá que…, quiero que…)' };
  const tenseHint = tense && h('div', { class: 'small', style: { background: 'var(--soft)', borderRadius: '12px', padding: '8px 12px' } }, h('b', null, 'Tense to try: '), TENSE_PROMPT[tense], '.');
  const mistakeHint = pastMistake && h('div', { class: 'small', style: { background: 'var(--sky3)', borderRadius: '12px', padding: '8px 12px' } },
    h('b', null, 'Get this one right today: '), h('s', { class: 'muted' }, pastMistake.wrong), ' → ', h('b', null, pastMistake.right));
  drawTry();
  const id2 = old?.id || newId();

  const save = () => {
    if (!text.value.trim()) return text.focus();
    const now = Date.now();
    store.put(`entry:${id2}`, { id: id2, lang: id, prompt, text: text.value.trim(), createdAt: old?.createdAt || now, updatedAt: now });
    const used = tryList.filter((w) => tried().has(w.lemma));
    toast(used.length ? ['Saved. ', h('b', null, used.map((w) => w.lemma).join(', ')), ' moved to Use.'] : 'Saved.');
    app.go(`#/l/${id}/diario/${id2}`);
  };

  const view = !isNew && old && h('section', { class: 'card pad stack' },
    h('span', { class: 'tiny muted' }, new Date(old.createdAt).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
    old.prompt && h('span', { class: 'small muted' }, old.prompt),
    h('div', { class: 'entry-text' }, highlighted(store, id, old.text)),
    h('span', { class: 'tiny muted' }, 'Dark: words you are learning. Writing them moves them to Use.'),
    h('div', { class: 'row wrap' },
      smallButton('Ask Claude to correct it', { onclick: () => correctSheet(app, l, old) }),
      smallButton('Edit', { class: 'btn-small plain', onclick: () => editEntry(app, id, old.id) }),
      h('button', { class: 'btn-link small', style: { color: 'var(--muted)', marginLeft: 'auto' }, onclick: () => confirm('Delete this entry?') && (store.remove(`entry:${old.id}`), app.go(`#/l/${id}/diario`)) }, 'Delete')));

  if (!isNew && !old) return { el: screen({ back: { href: `#/l/${id}/diario`, label: 'Diario' }, body: h('div', { class: 'card pad' }, 'That entry is gone.') }) };
  if (!isNew && !edits.has(eid)) {
    return {
      el: screen({ back: { href: `#/l/${id}/diario`, label: 'Diario' }, tag: l.name, title: 'Entry', body: view }),
    };
  }
  return {
    el: screen({
      back: { href: `#/l/${id}/diario`, label: 'Diario' }, tag: l.name,
      body: [
        h('section', { class: 'card pad stack' },
          h('div', { class: 'row between', style: { alignItems: 'flex-start' } }, promptEl,
            isNew && h('button', { class: 'x', 'aria-label': 'Another prompt', title: 'Another prompt', onclick: () => { offset++; prompt = promptFor(l, offset); promptEl.textContent = prompt; } }, '↻')),
          text, live, tenseHint, mistakeHint),
      ],
      foot: roseButton('Save entry', { onclick: save }),
    }),
    destroy: () => {
      edits.delete(eid);
      q.logAutoTime(store, id, 'Writing', clock.stop());
    },
  };
}

// Entries opened for editing (Edit on the entry page). Kept outside the view so a redraw keeps it.
const edits = new Set();
export function editEntry(app, id, eid) {
  edits.add(eid);
  app.rerender();
}

/** A correction prompt for Claude; the reply's fixes go to the mistake bank. */
function correctSheet(app, l, entry) {
  const prompt = [
    `Please correct this ${l.code === 'es' ? 'Spanish' : l.name} diary entry I wrote. First rewrite it the way a native speaker would say it, keeping my meaning and my level.`,
    "I don't have a Spanish keyboard, so ignore missing or wrong accents and ñ (write them correctly in your rewrite, but don't list them as mistakes).",
    'Then list each real mistake (not style choices) as JSON in a code block:',
    '```json\n[{"wrong": "what I wrote", "right": "the fix", "why": "the rule, in a short English sentence"}]\n```',
    '',
    entry.text,
  ].join('\n');
  const reply = textarea({ placeholder: "Paste Claude's reply", style: { minHeight: '140px' } });
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, 'Corrections from Claude'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Copy the prompt, paste it into Claude, then paste the reply here. Each mistake goes on its word, with a card to practice the fix.'),
    smallButton('Copy the prompt', { class: 'btn-small solid', onclick: async () => toast((await copyText(prompt)) ? 'Copied.' : 'Copy failed.') }),
    reply,
    roseButton('Add to my mistake bank', {
      onclick: () => {
        const list = extractJson(reply.value);
        if (!Array.isArray(list) || !list.length) return toast("Couldn't find the list of mistakes in that.");
        const now = Date.now();
        for (const m of list) {
          if (!m.wrong || !m.right) continue;
          const mid = newId(now);
          app.store.put(`mistake:${mid}`, { id: mid, lang: l.id, wrong: String(m.wrong), right: String(m.right), why: String(m.why || ''), where: 'Diario', entryId: entry.id, createdAt: now });
        }
        for (const m of mistakesOf(app.store, l.id).filter((x) => x.entryId === entry.id)) mistakeCard(app.store, m, now);
        s.close();
        toast(`${plural(list.length, 'mistake')} added, each on its word and with a card.`);
      },
    })), { label: 'Corrections' });
}
