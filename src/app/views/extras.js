// The tools around the core: import, placement with Claude, the mistake bank, time & goals,
// the notebook and the monthly time capsule.

import { h, fill, screen, roseButton, smallButton, field, input, textarea, toast, toggles, icon, plural, copyText, ago } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { fold, tokenize } from '../../model/text.js';
import { parseImport } from '../../model/importer.js';
import { placementPrompt, parsePlacement } from '../../model/claude.js';
import { recorderWidget, getBlob } from '../recorder.js';

function playback(kind, blobId) {
  const box = h('div', { class: 'small muted' }, '…');
  getBlob(blobId).then((b) => box.replaceChildren(b ? h(kind, { src: URL.createObjectURL(b), controls: true, style: { width: '100%' } }) : 'Recorded on another device.'));
  return box;
}
import { newSchedule } from '../../model/fsrs.js';

const back = (id, label = 'Today') => ({ href: `#/l/${id}`, label });

/* ── Import ───────────────────────────────────────────────────────────────────────────────── */

/** A frequency list: one word per line (extra columns like rank or count are skipped). */
export function parseFrequency(raw) {
  const seen = new Set();
  const out = [];
  for (const line of String(raw).replace(/\r/g, '').split('\n')) {
    const w = tokenize(line)[0]?.text;
    if (!w) continue;
    const f = fold(w);
    if (!seen.has(f)) {
      seen.add(f);
      out.push(f);
    }
  }
  return out;
}

export function importView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const st = { mode: 'words' };
  const text = textarea({ placeholder: 'Paste here: one per line. “palabra – meaning”, tab or comma separated, a markdown table, an Anki export…', style: { minHeight: '180px' } });
  const file = h('input', { type: 'file', accept: '.txt,.csv,.tsv,.md,text/*', hidden: true, onchange: async (e) => { text.value = await e.target.files[0].text(); preview(); } });
  const out = h('div', { class: 'stack s' });
  const make = l.signed ? { 'sign-recognize': true } : { recognize: true, produce: true };
  const kinds = l.signed ? [['sign-recognize', 'Sign → meaning'], ['sign-produce', 'Meaning → sign']] : [['recognize', 'Word → meaning'], ['produce', 'Meaning → word']];
  const modes = h('div', { class: 'toggles' });
  const drawModes = () => modes.replaceChildren(...[['words', 'Words to learn'], ['known', 'Words I already know'], ['freq', 'Frequency list']].map(([k, label]) => h('button', { type: 'button', class: `tog${st.mode === k ? ' on' : ''}`, onclick: () => { st.mode = k; drawModes(); preview(); } }, label)));
  drawModes();

  function preview() {
    if (!text.value.trim()) return out.replaceChildren();
    if (st.mode === 'freq') {
      const list = parseFrequency(text.value);
      return out.replaceChildren(h('p', { class: 'small', style: { margin: 0 } }, h('b', null, list.length.toLocaleString()), ' words, most common first: ', list.slice(0, 12).join(', '), list.length > 12 ? '…' : ''));
    }
    const { rows, format, skipped } = parseImport(text.value);
    fill(out,
      h('p', { class: 'small', style: { margin: 0 } }, h('b', null, rows.length), ` rows (${format})`, skipped && st.mode === 'words' ? `, ${skipped} without a meaning` : ''),
      h('div', { class: 'ctx small' }, rows.slice(0, 8).map((r) => h('div', null, h('b', null, r.front), r.back ? ` — ${r.back}` : '', r.extra ? h('span', { class: 'muted' }, ` · ${r.extra}`) : ''))));
  }
  text.addEventListener('input', preview);

  const run = () => {
    if (st.mode === 'freq') {
      const list = parseFrequency(text.value);
      if (!list.length) return toast('No words found.');
      store.put(`freq:${id}`, { lang: id, words: list.slice(0, 20000), at: Date.now() });
      toast(`Frequency list saved: ${list.length.toLocaleString()} words.`);
      return app.go(`#/l/${id}/words`);
    }
    const { rows } = parseImport(text.value);
    if (!rows.length) return toast('Nothing to import.');
    const chosen = kinds.filter(([k]) => make[k]).map(([k]) => k);
    let cards = 0;
    for (const r of rows) {
      if (st.mode === 'known') {
        q.markKnown(store, id, r.front);
        continue;
      }
      q.ensureWord(store, id, r.front, { meaning: r.back });
      if (r.extra) store.update(`word:${id}:${fold(r.front)}`, (w) => (w.notes ? w : { ...w, notes: r.extra }));
      cards += q.addWordCards(store, id, r.front, r.back ? chosen : chosen.filter((k) => k.includes('recognize'))).length;
    }
    toast(st.mode === 'known' ? `${plural(rows.length, 'word')} marked as known.` : `${plural(rows.length, 'word')} in, ${plural(cards, 'card')} made. New cards come in at your daily pace.`);
    app.go(`#/l/${id}/words`);
  };

  return {
    el: screen({
      back: back(id), tag: l.name, title: 'Import',
      body: [
        h('section', { class: 'card pad stack' }, modes, text,
          h('div', { class: 'row wrap' }, h('label', { class: 'btn-small' }, 'Load a file', file)),
          out,
          st.mode !== 'freq' && h('div', { class: 'row wrap', style: { gap: '6px' } }, h('span', { class: 'tiny muted' }, 'Make:'), toggles(kinds, make))),
        h('section', { class: 'card pad-s small muted stack s' },
          h('span', null, h('b', null, 'Anki: '), 'File → Export → “Notes in Plain Text”, then load the .txt here.'),
          h('span', null, h('b', null, 'Google Sheets / Quizlet: '), 'copy the two columns and paste, or export as CSV.'),
          h('span', null, h('b', null, 'A messy list: '), 'ask Claude to turn it into “word – meaning” lines, then paste.'),
          h('span', null, h('b', null, 'Frequency list: '), 'one word per line, most common first. Check the list’s license if you share it.')),
      ],
      foot: roseButton('Import', { onclick: run }),
    }),
  };
}

/* ── Placement with Claude ────────────────────────────────────────────────────────────────── */

export function placementView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const prompt = placementPrompt(l.code === 'es' ? 'Spanish' : l.name, l.signed);
  const reply = textarea({ placeholder: "When you're done with Claude, paste its last reply (with the JSON block) here.", style: { minHeight: '160px' } });
  const out = h('p', { class: 'small', style: { margin: 0 } });
  const apply = () => {
    const p = parsePlacement(reply.value);
    if (!p) return (out.textContent = "Couldn't find the JSON block. Paste Claude's whole last reply.");
    const now = Date.now();
    store.put(`lang:${id}`, { ...l, level: p.level, levelSummary: p.summary, placedAt: now, goal: l.goal || (p.level ? `${p.level} now` : '') });
    for (const text of p.canDo) {
      const gid = newId(now);
      store.put(`goal:${gid}`, { id: gid, lang: id, kind: 'can-do', text, done: true, doneAt: now, createdAt: now });
    }
    for (const text of p.next) {
      const gid = newId(now);
      store.put(`goal:${gid}`, { id: gid, lang: id, kind: 'can-do', text, done: false, createdAt: now });
    }
    for (const w of p.known) q.markKnown(store, id, w, now);
    for (const w of p.learning) {
      q.ensureWord(store, id, w.word, { meaning: w.meaning, now });
      q.addWordCards(store, id, w.word, l.signed ? ['sign-recognize'] : w.meaning ? ['recognize', 'produce'] : ['recognize'], now);
    }
    toast(`Level ${p.level || 'saved'}: ${plural(p.known.length, 'known word')}, ${plural(p.learning.length, 'word')} to learn.`);
    app.go(`#/l/${id}`);
  };
  return {
    el: screen({
      back: back(id), tag: l.name, title: 'Find my level',
      body: [
        l.level && h('section', { class: 'card pad stack s' }, h('span', { class: 'small muted' }, `Last placed ${ago(l.placedAt)}`), h('h2', null, l.level), l.levelSummary && h('p', { style: { margin: 0 } }, l.levelSummary)),
        h('section', { class: 'card pad stack' },
          h('p', { style: { margin: 0 } }, '1. Copy the prompt and paste it into a new chat with Claude.'),
          h('p', { style: { margin: 0 } }, '2. Answer its questions and its rounds of testing.'),
          h('p', { style: { margin: 0 } }, '3. Paste its last reply here. Your level, what you can do, the words you know and the ones to learn next all come in.'),
          smallButton('Copy the prompt', { class: 'btn-small solid', onclick: async () => toast((await copyText(prompt)) ? 'Copied. Paste it into Claude.' : 'Copy failed.') }),
          h('details', null, h('summary', { class: 'small' }, 'See the prompt'), h('pre', { class: 'ctx tiny', style: { whiteSpace: 'pre-wrap' } }, prompt))),
        h('section', { class: 'card pad stack' }, reply, out),
      ],
      foot: roseButton('Bring it in', { onclick: apply }),
    }),
  };
}

/* ── Mistake bank ─────────────────────────────────────────────────────────────────────────── */

export function mistakesView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const list = store.list('mistake:').filter((m) => m.lang === id).sort((a, b) => b.createdAt - a.createdAt);
  const wrong = input({ placeholder: 'What you said: Soy aburrida' });
  const right = input({ placeholder: 'The fix: Estoy aburrida' });
  const why = input({ placeholder: 'Why (optional): estar for how you feel now' });
  const card = (m) => {
    const cid = `fix-${m.id}`;
    store.put(`card:${cid}`, { id: cid, lang: id, kind: 'fix', wordKey: null, captureId: null, mistakeId: m.id, fsrs: newSchedule(Date.now()), suspended: false, createdAt: Date.now() });
    store.put(`mistake:${m.id}`, { ...m, carded: true });
  };
  const add = () => {
    if (!wrong.value.trim() || !right.value.trim()) return (wrong.value.trim() ? right : wrong).focus();
    const mid = newId();
    const m = { id: mid, lang: id, wrong: wrong.value.trim(), right: right.value.trim(), why: why.value.trim(), where: '', createdAt: Date.now() };
    store.put(`mistake:${mid}`, m);
    card(m);
    wrong.value = right.value = why.value = '';
    toast('Added, with a card to practice the fix.');
    wrong.focus();
  };
  return {
    el: screen({
      back: back(id), tag: l.name, title: 'Mistake bank',
      body: [
        h('section', { class: 'card pad stack' }, h('h2', null, 'Note one down'), wrong, right, why, smallButton('Add it', { class: 'btn-small solid', onclick: add })),
        list.length ? h('div', { class: 'stack' }, list.map((m) => h('section', { class: 'card s pad-s stack s' },
          h('div', null, h('s', { class: 'muted' }, m.wrong), ' → ', h('b', null, m.right)),
          m.why && h('span', { class: 'small muted' }, m.why),
          h('div', { class: 'row' },
            h('span', { class: 'tiny muted grow' }, [m.where, ago(m.createdAt)].filter(Boolean).join(' · ')),
            !m.carded && smallButton('Make a card', { class: 'btn-small plain', onclick: () => card(m) }),
            h('button', { class: 'x', style: { width: '32px', height: '32px' }, 'aria-label': 'Delete', onclick: () => { store.remove(`mistake:${m.id}`); store.remove(`card:fix-${m.id}`); } }, icon('trash', 14)))))) : h('p', { class: 'muted', style: { textAlign: 'center' } }, 'Mistakes from your diario corrections land here too.'),
      ],
    }),
    focus: query.new && wrong,
  };
}

/* ── Time & goals ─────────────────────────────────────────────────────────────────────────── */

const ACTIVITIES = ['Watching', 'Listening', 'Reading', 'Class', 'Conversation', 'Review', 'Writing', 'Other'];

export function timeView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const now = Date.now();
  const logs = store.list('time:').filter((t) => t.lang === id).sort((a, b) => b.at - a.at);
  const goals = store.list('goal:').filter((g) => g.lang === id).sort((a, b) => a.createdAt - b.createdAt);
  const st = { activity: query.source ? 'Watching' : 'Watching' };
  const minutes = input({ type: 'number', min: '1', placeholder: 'minutes', style: { width: '120px', flex: 'none' } });
  const src = h('select', { class: 'inp' }, h('option', { value: '' }, 'Not from the Library'), q.sources(store, id).map((s) => h('option', { value: s.id, selected: s.id === query.source }, s.title)));
  const acts = h('div', { class: 'toggles' });
  const drawActs = () => acts.replaceChildren(...ACTIVITIES.map((a) => h('button', { type: 'button', class: `tog${st.activity === a ? ' on' : ''}`, onclick: () => { st.activity = a; drawActs(); } }, a)));
  drawActs();
  const week = q.minutesSince(store, id, now - 7 * 86_400_000);
  const total = logs.reduce((a, t) => a + (t.minutes || 0), 0);
  const goalText = input({ placeholder: 'I can order at a restaurant · Watch Valeria without subtitles…' });

  return {
    el: screen({
      back: back(id), tag: l.name, title: 'Time & goals',
      body: [
        h('div', { class: 'grid2' },
          h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'This week'), h('span', { class: 'big-num' }, week), h('span', { class: 'small muted' }, 'minutes')),
          h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'All time'), h('span', { class: 'big-num' }, (total / 60).toFixed(total >= 600 ? 0 : 1)), h('span', { class: 'small muted' }, 'hours'))),
        h('section', { class: 'card pad stack' }, h('h2', null, 'Log time'), acts, h('div', { class: 'row' }, minutes, src),
          smallButton('Log it', {
            class: 'btn-small solid',
            onclick: () => {
              const n = Number(minutes.value);
              if (!n) return minutes.focus();
              const tid = newId();
              store.put(`time:${tid}`, { id: tid, lang: id, activity: st.activity, minutes: n, sourceId: src.value || null, at: Date.now() });
              toast(`${n} min logged.`);
            },
          })),
        h('section', { class: 'card pad stack' }, h('h2', null, 'Can-do goals'),
          goals.length ? goals.map((g) => h('label', { class: 'row', style: { alignItems: 'flex-start' } },
            h('input', { type: 'checkbox', checked: g.done, onchange: (e) => store.put(`goal:${g.id}`, { ...g, done: e.target.checked, doneAt: e.target.checked ? Date.now() : null }) }),
            h('span', { class: 'grow', style: { textDecoration: g.done ? 'none' : 'none' } }, g.text, g.done && g.doneAt ? h('span', { class: 'tiny muted' }, ` · ${ago(g.doneAt)}`) : ''),
            h('button', { class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => store.remove(`goal:${g.id}`) }, 'remove'))) : h('p', { class: 'small muted', style: { margin: 0 } }, 'Things you want to be able to do. Tick them off when you can.'),
          h('div', { class: 'row' }, goalText, smallButton('Add', { onclick: () => { if (!goalText.value.trim()) return; const gid = newId(); store.put(`goal:${gid}`, { id: gid, lang: id, kind: 'can-do', text: goalText.value.trim(), done: false, createdAt: Date.now() }); } }))),
        logs.length > 0 && h('section', { class: 'card pad stack s' }, h('h2', null, 'Logged'),
          logs.slice(0, 30).map((t) => h('div', { class: 'word-row' }, h('b', { style: { width: '60px', flex: 'none' } }, `${t.minutes} min`), h('span', { class: 'grow small' }, t.activity, t.sourceId ? ` · ${store.get(`source:${t.sourceId}`)?.title || ''}` : ''), h('span', { class: 'tiny muted' }, ago(t.at)), h('button', { class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => store.remove(`time:${t.id}`) }, '×')))),
      ],
    }),
  };
}

/* ── Notebook ─────────────────────────────────────────────────────────────────────────────── */

export function notesView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const notes = store.list('note:').filter((n) => n.lang === id).sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    el: screen({
      back: back(id), tag: l.name, title: 'Notebook',
      body: notes.length ? h('div', { class: 'stack' }, notes.map((n) => h('a', { class: 'card s pad-s stack s', href: `#/l/${id}/notes/${n.id}`, style: { textDecoration: 'none' } }, h('b', null, n.title || 'Untitled'), h('span', { class: 'small muted ellipsis' }, n.body.split('\n')[0]), h('span', { class: 'tiny muted' }, ago(n.updatedAt))))) : h('div', { class: 'card pad empty-note muted' }, 'Grammar rules, verb patterns, class notes: anything you want to keep.'),
      foot: roseButton('+ New page', { href: `#/l/${id}/notes/new` }),
    }),
  };
}

export function noteView(app, { lang: id, note: nid }) {
  const { store } = app;
  const l = q.lang(store, id);
  const real = nid === 'new' ? newId() : nid;
  const old = store.get(`note:${real}`);
  const title = input({ value: old?.title || '', placeholder: 'Ser vs estar', style: { fontSize: '22px', fontWeight: 800, background: 'transparent', padding: 0 } });
  const body = textarea({ value: old?.body || '', placeholder: 'Write it the way you’d explain it to yourself.', style: { minHeight: '50vh', fontSize: '16px' } });
  const save = () => {
    if (!title.value.trim() && !body.value.trim()) return;
    store.put(`note:${real}`, { id: real, lang: id, title: title.value.trim(), body: body.value, createdAt: old?.createdAt || Date.now(), updatedAt: Date.now() });
  };
  title.addEventListener('change', save);
  body.addEventListener('change', save);
  return {
    el: screen({
      back: { href: `#/l/${id}/notes`, label: 'Notebook' }, tag: l.name,
      body: h('section', { class: 'card pad stack' }, title, body,
        old && h('button', { class: 'btn-link small', style: { color: 'var(--muted)', alignSelf: 'flex-start' }, onclick: () => confirm('Delete this page?') && (store.remove(`note:${real}`), app.go(`#/l/${id}/notes`)) }, 'Delete page')),
    }),
    destroy: save,
  };
}

/* ── Time capsule ─────────────────────────────────────────────────────────────────────────── */

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

export function capsuleView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const month = monthKey();
  const caps = store.list('capsule:').filter((c) => c.lang === id).sort((a, b) => b.month.localeCompare(a.month));
  const thisMonth = caps.find((c) => c.month === month);
  const topic = l.signed ? 'Sign for a minute about your week, and one thing you are looking forward to.' : 'Habla un minuto: ¿cómo fue tu semana, y qué estás esperando con ganas?';
  const rec = recorderWidget({
    kind: l.signed ? 'video' : 'audio', maxSec: 120, existing: thisMonth?.blob,
    onSaved: (blob) => store.put(`capsule:${id}:${month}`, { lang: id, month, blob, prompt: topic, at: Date.now() }),
  });
  const older = caps.filter((c) => c.month !== month);
  return {
    el: screen({
      back: back(id), tag: l.name, title: 'Time capsule',
      body: [
        h('section', { class: 'card pad stack' },
          h('span', { class: 'small muted' }, new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
          h('h2', null, topic),
          rec,
          h('span', { class: 'tiny muted' }, 'Same prompt every month, so you can hear the difference. Recordings stay on this device.')),
        older.length > 0 && h('section', { class: 'card pad stack' }, h('h2', null, 'Earlier'),
          older.map((c) => h('div', { class: 'stack s' }, h('b', null, new Date(c.month + '-15').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })), playback(l.signed ? 'video' : 'audio', c.blob)))),
      ],
    }),
    destroy: () => rec.destroy(),
  };
}
