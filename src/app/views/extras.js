// The tools around the core: import, placement with Claude, the mistake bank, time & goals,
// the notebook and the monthly time capsule.

import { h, undoToast, fill, screen, langNav, roseButton, smallButton, field, input, textarea, toast, toggles, icon, plural, copyText, ago, langEn } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { fold, tokenize } from '../../model/text.js';
import { parseImport } from '../../model/importer.js';
import { defaultPracticeKinds, WORD_KINDS } from '../../model/capture.js';
import { placementPrompt, parsePlacement } from '../../model/claude.js';
import { SKILLS, skillLevels } from '../../model/cefr.js';
import { recorderWidget, getBlob, pickRecorderMime } from '../recorder.js';
import { putBlob } from '../../data/idb.js';
import { addSheet } from './add.js';
import { activeTimer, activeWithin, timeCarry } from '../timer.js';
import * as feel from '../feel.js';

let justSealedMonth = null;

function playback(kind, blobId, urls = null, onPlay = null) {
  const box = h('div', { class: 'small muted' }, '…');
  getBlob(blobId).then((b) => {
    if (!b) return box.replaceChildren('Recorded on another device.');
    const url = URL.createObjectURL(b);
    urls?.push(url);
    const media = h(kind, { src: url, controls: true, playsinline: true, style: { width: '100%' } });
    if (onPlay) media.addEventListener('play', () => onPlay(media));
    box.replaceChildren(media);
  });
  return box;
}
import { newSchedule } from '../../model/fsrs.js';

const back = (id, label = 'Today') => ({ href: `#/l/${id}`, label });
const toGoals = (id) => ({ href: `#/l/${id}/goals`, label: 'Goals' });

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
  const file = h('input', { type: 'file', accept: '.txt,.csv,.tsv,.md,text/*', hidden: true, onchange: async (e) => { const f = e.target.files?.[0]; if (!f) return; text.value = await f.text(); preview(); } });
  const out = h('div', { class: 'stack s' });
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
      return app.go(`#/l/${id}/common`);
    }
    const { rows } = parseImport(text.value);
    if (!rows.length) return toast('Nothing to import.');
    const chosen = defaultPracticeKinds({ signed: l.signed, hasSentence: false, hasTime: false, prefs: q.settings(store).practice }).filter((k) => WORD_KINDS.includes(k));
    let cards = 0;
    const pace = q.paceText(store, id);
    for (const r of rows) {
      if (st.mode === 'known') {
        q.markKnown(store, id, r.front);
        continue;
      }
      q.ensureWord(store, id, r.front, { meaning: r.back });
      if (r.extra) store.update(`word:${id}:${fold(r.front)}`, (w) => (w.notes ? w : { ...w, notes: r.extra }));
      cards += q.addWordCards(store, id, r.front, r.back ? chosen : chosen.filter((k) => k.includes('recognize'))).length;
    }
    toast(st.mode === 'known' ? `${plural(rows.length, 'word')} marked as known.` : cards ? `${plural(rows.length, 'word')} in, to practise. ${pace}` : `${plural(rows.length, 'word')} in.`);
    app.go(`#/l/${id}/words`);
  };

  return {
    el: screen({
      back: toGoals(id), tag: l.name, title: 'Import',
      body: [
        h('section', { class: 'card pad stack' }, modes, text,
          h('div', { class: 'row wrap' }, h('label', { class: 'btn-small' }, 'Load a file', file)),
          out),
        h('section', { class: 'card pad-s small muted stack s' },
          h('span', null, h('b', null, 'Anki: '), 'File → Export → “Notes in Plain Text”, then load the .txt here.'),
          h('span', null, h('b', null, 'Google Sheets / Quizlet: '), 'copy the two columns and paste, or export as CSV.'),
          h('span', null, h('b', null, 'A messy list: '), 'ask your AI assistant to turn it into “word – meaning” lines, then paste.'),
          h('span', null, h('b', null, 'Frequency list: '), 'one word per line, most common first. Check the list’s license if you share it.')),
      ],
      foot: roseButton('Import', { onclick: run }),
    }),
    update: () => {},
  };
}

/* ── Find my level, with Claude ───────────────────────────────────────────────────────────── */

export function placementView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const now0 = skillLevels(l);
  // The chat with Claude is study time (5 minutes from the last touch: she's off in the Claude app).
  const clock = activeTimer(activeWithin(5 * 60_000), (s) => { q.logAutoTime(store, id, 'Study', s, { carry: timeCarry }); });
  const prompt = placementPrompt(l.code === 'es' ? 'Spanish' : l.name, l.signed);
  const reply = textarea({ class: 'inp pl-reply', placeholder: 'When you’re done with your AI assistant, paste its last reply here (the one with the JSON block).' });
  const preview = h('div', { class: 'stack s' });
  const go = h('button', { class: 'btn-rose', disabled: true }, 'Set my levels');
  let parsed = null;

  const pill = (lv, unset) => h('span', { class: `lvl-pill${unset ? ' unset' : ''}` }, lv || 'Not set');
  const draw = () => {
    parsed = reply.value.trim() ? parsePlacement(reply.value) : null;
    const has = parsed && Object.keys(parsed.levels).length > 0;
    go.disabled = !has;
    if (reply.value.trim() && !has) {
      return fill(preview, h('p', { class: 'small lvl-hint' }, 'No levels found yet. Paste the assistant’s whole last reply, with the ```json block at the end.'));
    }
    fill(preview,
      h('div', { class: 'row between' }, h('h3', null, has ? 'What comes in' : 'Your levels now'), h('span', { class: 'small muted' }, has ? 'replaces what’s on Goals' : 'as on Goals')),
      h('div', { class: 'lvl-rows' }, Object.keys(SKILLS).map((k) => h('div', { class: 'pl-row' },
        h('b', null, SKILLS[k]),
        has && now0[k] && parsed.levels[k] && parsed.levels[k] !== now0[k] ? h('span', { class: 'small muted' }, now0[k], ' →') : h('span'),
        pill(has ? parsed.levels[k] || now0[k] : now0[k], !(has ? parsed.levels[k] || now0[k] : now0[k]))))),
      has && parsed.summary && h('p', { class: 'small', style: { margin: 0 } }, `“${parsed.summary}”`),
      has && (parsed.known.length > 0 || parsed.learning.length > 0) && h('p', { class: 'small muted', style: { margin: 0 } },
        parsed.known.length > 0 && [h('b', { style: { color: 'var(--ink)' } }, parsed.known.length), ` ${parsed.known.length === 1 ? 'word' : 'words'} marked as known`],
        parsed.known.length > 0 && parsed.learning.length > 0 && ' · ',
        parsed.learning.length > 0 && [h('b', { style: { color: 'var(--ink)' } }, parsed.learning.length), ` to practise`]));
  };
  reply.addEventListener('input', draw);
  draw();

  go.onclick = () => {
    if (!parsed) return;
    const now = Date.now();
    store.update(`lang:${id}`, (x) => ({
      ...x,
      levels: { ...(x.levels || {}), ...parsed.levels },
      level: parsed.level || x.level,
      placement: { summary: parsed.summary, next: parsed.next, at: now },
    }));
    for (const w of parsed.known) q.markKnown(store, id, w, now);
    for (const w of parsed.learning) {
      q.ensureWord(store, id, w.word, { meaning: w.meaning, now });
      q.addWordCards(store, id, w.word, l.signed ? ['sign-recognize'] : w.meaning ? ['recognize', 'produce'] : ['recognize'], now);
    }
    toast(`Levels set${parsed.learning.length ? `, ${plural(parsed.learning.length, 'word')} to learn` : ''}.`);
    app.go(`#/l/${id}/goals`);
  };

  const step = (n, title, text) => h('div', { class: 'pl-step' }, h('span', { class: 'pl-n' }, n), h('div', { class: 'stack', style: { gap: '2px' } }, h('b', null, title), h('span', { class: 'small muted' }, text)));
  const last = l.placement;
  const hasConn = q.connectorUsed(store);
  const pasteSteps = [
    h('div', { class: 'pl-steps' },
      step(1, 'Copy the prompt', 'Paste it into a new chat with your AI assistant.'),
      step(2, 'Answer and take the tests', 'A few questions, then short rounds that get harder. One at a time.'),
      step(3, 'Paste its last reply here', 'Each skill gets its own level on Goals, and the next can-dos follow from it.')),
    h('div', { class: 'row wrap', style: { gap: '10px' } },
      h('button', { class: 'btn-ghost ev-go', onclick: async () => toast((await copyText(prompt)) ? 'Copied. Paste it into your AI assistant.' : 'Copy failed.') }, 'Copy the prompt'),
      !hasConn && h('a', { class: 'btn-ghost ev-go', href: 'https://claude.ai/new', target: '_blank', rel: 'noopener' }, 'Open Claude ', icon('external', 12))),
    h('details', { class: 'pl-prompt' }, h('summary', { class: 'small' }, 'See the prompt'), h('pre', { class: 'ctx tiny' }, prompt)),
  ];
  const talk = h('section', { class: 'card pad stack' },
    h('div', { class: 'row between' }, h('h2', null, 'Talk it through'), h('span', { class: 'small muted' }, 'about 15 minutes')),
    hasConn && h('div', { class: 'ask-ai stack s' },
      h('b', null, 'Ask your AI assistant'),
      h('span', { class: 'small' }, `“Find my level in ${langEn(l)} for Palabrista”`),
      h('span', { class: 'tiny muted' }, 'It talks it through with you and saves a level for each skill on Goals. Nothing to paste.'),
      h('div', { class: 'row wrap', style: { gap: '8px' } },
        smallButton('Copy that', { class: 'btn-small solid', onclick: async () => toast((await copyText(`Find my level in ${langEn(l)} for Palabrista`)) ? 'Copied. Paste it into your AI assistant.' : 'Copy failed.') }),
        h('a', { class: 'btn-small', href: 'https://claude.ai/new', target: '_blank', rel: 'noopener' }, 'Open Claude ', icon('external', 12)))),
    hasConn
      ? h('details', { class: 'pl-prompt' }, h('summary', { class: 'small' }, 'Or copy and paste instead'), h('div', { class: 'stack', style: { marginTop: '10px' } }, ...pasteSteps))
      : pasteSteps);
  const lastCard = last && h('section', { class: 'card pad stack s' },
    h('div', { class: 'row between' }, h('h2', null, 'Last time'), h('span', { class: 'small muted' }, ago(last.at))),
    last.summary && h('p', { style: { margin: 0 } }, last.summary),
    last.next?.length > 0 && h('div', { class: 'cando' }, last.next.map((t) => h('div', { class: 'cando-row' }, h('span', { class: 'grow' }, t)))));
  const bring = h('section', { class: 'card pad stack' },
    h('h2', null, hasConn ? 'Your levels' : 'Bring it in'),
    hasConn
      ? [preview, h('details', { class: 'pl-prompt' }, h('summary', { class: 'small' }, 'Or paste a reply instead'), h('div', { class: 'stack', style: { marginTop: '10px' } }, reply, go))]
      : [reply, preview, go],
    h('span', { class: 'tiny muted' }, 'You can still change any level on Goals afterwards.'));

  return {
    el: screen({
      back: { href: `#/l/${id}/goals`, label: 'Goals' }, wide: true,
      body: [
        h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: `#/l/${id}/goals` }, '← Goals')),
        h('div', { class: 'page-top' },
          h('div', null, h('p', { class: 'kicker' }, l.name, ' · a level for each skill, from a chat with your AI assistant'), h('h1', { class: 'title' }, 'Find my level'))),
        h('div', { class: 'goals-grid' }, h('div', { class: 'g-main' }, talk, lastCard), h('div', { class: 'g-side' }, bring)),
      ],
      nav: langNav(id, 'goals', () => addSheet(app, l)),
    }),
    // Typing in the reply box mustn't be redrawn away by a sync.
    update: () => {},
    destroy: () => clock.stop(),
  };
}

/* ── Time & goals ─────────────────────────────────────────────────────────────────────────── */

const ACTIVITIES = ['Watching', 'Listening', 'Reading', 'Class', 'Conversation', 'Review', 'Study', 'Writing', 'Other'];

export function timeView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const now = Date.now();
  const logs = store.list('time:').filter((t) => t.lang === id).sort((a, b) => b.at - a.at);
  const goals = store.list('goal:').filter((g) => g.lang === id).sort((a, b) => a.createdAt - b.createdAt);
  const activityForSource = (sid) => {
    const s = sid ? store.get(`source:${sid}`) : null;
    if (!s) return 'Watching';
    if (['audio', 'podcast', 'song'].includes(s.type)) return 'Listening';
    if (['book', 'story', 'article'].includes(s.type)) return 'Reading';
    if (s.type === 'class') return 'Class';
    return 'Watching';
  };
  const st = { activity: activityForSource(query.source) };
  const minutes = input({ type: 'number', min: '1', placeholder: 'minutes', style: { width: '120px', flex: 'none' } });
  const src = h('select', { class: 'inp', style: { minWidth: '0', flex: '1' }, onchange: (e) => { if (e.target.value) { st.activity = activityForSource(e.target.value); drawActs(); } } },
    h('option', { value: '' }, 'Not from the Library'), q.sources(store, id).map((s) => h('option', { value: s.id, selected: s.id === query.source }, s.title)));
  const acts = h('div', { class: 'toggles' });
  const drawActs = () => acts.replaceChildren(...ACTIVITIES.map((a) => h('button', { type: 'button', class: `tog${st.activity === a ? ' on' : ''}`, onclick: () => { st.activity = a; drawActs(); } }, a)));
  drawActs();
  const week = q.minutesSince(store, id, q.weekStart(now));
  const total = logs.reduce((a, t) => a + (t.minutes || 0), 0);

  return {
    el: screen({
      back: toGoals(id), tag: l.name, title: 'Time',
      body: [
        h('div', { class: 'grid2' },
          h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'This week'), h('span', { class: 'big-num' }, week), h('span', { class: 'small muted' }, 'minutes')),
          h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'All time'), h('span', { class: 'big-num' }, (total / 60).toFixed(total >= 600 ? 0 : 1)), h('span', { class: 'small muted' }, 'hours'))),
        h('section', { class: 'card pad stack' }, h('h2', null, 'Log time'), acts, h('div', { class: 'row' }, minutes, src),
          smallButton('Log it', {
            class: 'btn-small solid',
            onclick: () => {
              const n = Number(minutes.value);
              if (!Number.isFinite(n) || n <= 0) { minutes.focus(); return toast('Enter a positive number of minutes.'); }
              const tid = newId();
              store.put(`time:${tid}`, { id: tid, lang: id, activity: st.activity, minutes: Math.round(n), sourceId: src.value || null, at: Date.now() });
              minutes.value = '';
              toast(`${Math.round(n)} min logged.`);
            },
          })),
        logs.length > 0 && h('section', { class: 'card pad stack s' }, h('h2', null, 'Logged'),
          logs.slice(0, 30).map((t) => h('div', { class: 'word-row' }, h('b', { style: { width: '60px', flex: 'none' } }, `${t.minutes} min`), h('span', { class: 'grow small' }, t.activity, t.auto ? h('span', { class: 'tiny muted', title: 'Logged by itself' }, ' · auto') : '', t.sourceId ? ` · ${store.get(`source:${t.sourceId}`)?.title || ''}` : ''), h('span', { class: 'tiny muted' }, ago(t.at)), h('button', { class: 'btn-link tiny', style: { color: 'var(--muted)', minWidth: '44px', minHeight: '44px', display: 'grid', placeItems: 'center', margin: '-10px -12px -10px 0' }, onclick: () => undoToast(`${t.minutes} min removed.`, store, () => store.remove(`time:${t.id}`)), 'aria-label': 'Remove this time' }, '×')))),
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
  let created = !!old;
  let deleted = false;
  const title = input({ value: old?.title || '', placeholder: 'Ser vs estar', style: { fontSize: '22px', fontWeight: 800, background: 'transparent', padding: 0 } });
  const body = textarea({ value: old?.body || '', placeholder: 'Write it the way you’d explain it to yourself.', style: { minHeight: '50vh', fontSize: '16px' } });
  const save = () => {
    if (deleted || (!title.value.trim() && !body.value.trim())) return;
    const prev = store.get(`note:${real}`);
    store.put(`note:${real}`, { id: real, lang: id, title: title.value.trim(), body: body.value, createdAt: prev?.createdAt || old?.createdAt || Date.now(), updatedAt: Date.now() });
    if (!created && nid === 'new') {
      created = true;
      history.replaceState(null, '', `#/l/${id}/notes/${real}`);
    }
  };
  title.addEventListener('change', save);
  body.addEventListener('change', save);
  return {
    el: screen({
      back: { href: `#/l/${id}/notes`, label: 'Notebook' }, tag: l.name,
      body: h('section', { class: 'card pad stack' }, title, body,
        old && h('button', { class: 'btn-link small', style: { color: 'var(--muted)', alignSelf: 'flex-start' }, onclick: () => { deleted = true; undoToast('Page deleted.', store, () => store.remove(`note:${real}`)); app.go(`#/l/${id}/notes`); } }, 'Delete page')),
    }),
    update: () => {},
    destroy: save,
  };
}

/* ── Time capsule ─────────────────────────────────────────────────────────────────────────── */

const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const fmtDur = (sec) => {
  if (!sec || !Number.isFinite(sec)) return '';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};
const WAVE_HEIGHTS = [10, 18, 14, 24, 30, 16, 22, 28, 12, 20, 32, 18, 26, 14, 22, 28, 16, 24, 12, 18, 26, 14, 20, 10];
const CAPSULE_TOPIC = { es: 'Habla un minuto: ¿cómo fue tu mes, y qué estás esperando con ganas?' };
export const capsulePrompt = (l) => (l.signed
  ? 'Sign for a minute about this month, and one thing you are looking forward to.'
  : CAPSULE_TOPIC[(l.code || l.id).slice(0, 2)] || 'Talk for a minute about this month, and one thing you are looking forward to.');

export function capsuleView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const month = monthKey();
  const caps = store.list('capsule:').filter((c) => c.lang === id).sort((a, b) => b.month.localeCompare(a.month));
  const thisMonth = caps.find((c) => c.month === month);
  const topic = capsulePrompt(l);
  const kind = l.signed ? 'video' : 'audio';
  const MAX_SEC = 60;

  let stream = null;
  let rec = null;
  let tick = null;
  let startedAt = 0;
  let busy = false;
  let aborted = false;
  let activeAudio = null;
  let activePlayBtn = null;
  const blobUrls = [];

  const bars = h('div', { class: 'tc-bars', 'aria-hidden': 'true' }, WAVE_HEIGHTS.map((ht) => h('i', { style: { height: `${ht}px` } })));
  const clockEl = h('span', { class: 'tc-clock' }, '01:00');
  const statusEl = h('span', { class: 'tiny muted' }, 'Recordings stay private on this device.');
  const liveBox = h('div', { hidden: true });
  const recBtn = h('button', { type: 'button', class: 'btn-coral' }, thisMonth ? '● Record again' : '● Record 1 min');

  const stopRec = () => {
    clearInterval(tick);
    tick = null;
    bars.classList.remove('live');
    if (rec?.state === 'recording') rec.stop();
  };

  const startRec = async () => {
    if (busy || aborted) return;
    busy = true;
    recBtn.disabled = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia(kind === 'video' ? { video: { facingMode: 'user' }, audio: false } : { audio: true });
    } catch (e) {
      busy = false;
      recBtn.disabled = false;
      statusEl.textContent = `No ${kind === 'video' ? 'camera' : 'microphone'}: ${e.message}`;
      return;
    }
    if (aborted) {
      stream.getTracks().forEach((t) => t.stop());
      busy = false;
      return;
    }
    const mimeType = pickRecorderMime(kind);
    try {
      rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
      busy = false;
      recBtn.disabled = false;
      statusEl.textContent = `Couldn’t start recording: ${e.message}`;
      return;
    }
    if (kind === 'video') {
      const live = h('video', { autoplay: true, muted: true, playsinline: true, style: { width: '100%', borderRadius: '14px', transform: 'scaleX(-1)' } });
      live.muted = true;
      live.srcObject = stream;
      live.play?.().catch(() => {});
      liveBox.hidden = false;
      fill(liveBox, live);
    }
    const chunks = [];
    startedAt = Date.now();
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      studioCard.classList.remove('recording');
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      if (aborted) return;
      const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
      const blob = new Blob(chunks, { type: rec.mimeType || mimeType || (kind === 'video' ? 'video/mp4' : 'audio/mp4') });
      const bid = newId();
      await putBlob(bid, blob);
      if (aborted) return;
      store.put(`capsule:${id}:${month}`, { lang: id, month, blob: bid, durationSec, prompt: topic, at: Date.now() });
      justSealedMonth = month;
      setTimeout(() => { if (justSealedMonth === month) justSealedMonth = null; }, 1200);
      feel.complete(store);
      toast('Time capsule sealed on this device.');
      app.rerender();
    };
    rec.start();
    feel.tap(store);
    studioCard.classList.add('recording');
    busy = false;
    recBtn.disabled = false;
    bars.classList.add('live');
    recBtn.textContent = '■ Stop recording';
    statusEl.textContent = 'Recording…';
    tick = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const left = Math.max(0, MAX_SEC - elapsed);
      clockEl.textContent = `00:${String(left).padStart(2, '0')}`;
      if (left <= 0) stopRec();
    }, 250);
  };

  recBtn.onclick = () => (rec?.state === 'recording' ? stopRec() : startRec());

  // Playable row for every recorded capsule (current + all past months)
  const pastRow = (c) => {
    const label = new Date(`${c.month}-15`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const recDate = c.at ? new Date(c.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
    const durEl = h('span', { class: 'tiny muted', style: { fontVariantNumeric: 'tabular-nums' } }, c.durationSec ? fmtDur(c.durationSec) : '');
    const playerSlot = h('div', { hidden: true });
    const playBtn = h('button', { type: 'button', class: 'tc-play', 'aria-label': `Play ${label}` }, icon('play', 14));
    let loaded = false;
    playBtn.onclick = async () => {
      if (activeAudio && activePlayBtn === playBtn) {
        if (activeAudio.paused) { activeAudio.play().catch(() => {}); playBtn.classList.add('playing'); fill(playBtn, icon('pause', 14)); }
        else { activeAudio.pause(); playBtn.classList.remove('playing'); fill(playBtn, icon('play', 14)); }
        return;
      }
      if (!loaded) {
        const b = await getBlob(c.blob);
        if (aborted) return;
        if (!b) {
          playerSlot.hidden = false;
          fill(playerSlot, h('span', { class: 'tiny muted' }, 'Recorded on another device.'));
          return;
        }
        const url = URL.createObjectURL(b);
        blobUrls.push(url);
        const media = h(kind, { src: url, controls: true, playsinline: true, style: { width: '100%' } });
        media.addEventListener('loadedmetadata', () => {
          if (!c.durationSec && Number.isFinite(media.duration) && media.duration > 0) durEl.textContent = fmtDur(media.duration);
        });
        media.addEventListener('ended', () => { playBtn.classList.remove('playing'); fill(playBtn, icon('play', 14)); });
        media.addEventListener('pause', () => { playBtn.classList.remove('playing'); fill(playBtn, icon('play', 14)); });
        media.addEventListener('play', () => {
          if (activeAudio && activeAudio !== media) { activeAudio.pause(); activePlayBtn?.classList.remove('playing'); if (activePlayBtn) fill(activePlayBtn, icon('play', 14)); }
          activeAudio = media;
          activePlayBtn = playBtn;
          playBtn.classList.add('playing');
          fill(playBtn, icon('pause', 14));
        });
        playerSlot.hidden = false;
        fill(playerSlot, media);
        loaded = true;
        media.play().catch(() => {});
      } else {
        const media = playerSlot.querySelector(kind);
        media?.play().catch(() => {});
      }
    };
    return h('div', { class: `tc-past-item${justSealedMonth === c.month ? ' just-sealed' : ''}` },
      h('div', { class: 'tc-past-top' },
        playBtn,
        h('div', { class: 'grow stack', style: { gap: '2px', minWidth: 0 } },
          h('b', { class: 'small ellipsis' }, label, c.month === month ? ' · this month' : ''),
          h('span', { class: 'tiny muted' }, [recDate ? `Recorded ${recDate}` : '', l.name].filter(Boolean).join(' · '))),
        durEl),
      playerSlot);
  };

  const studioCard = h('section', { class: 'card stack tc-studio' },
    h('div', { class: 'row between' },
      h('span', { class: 'small muted' }, new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
      h('span', { class: `cap-pill${thisMonth ? ' done' : ''}` }, thisMonth ? '✓ Recorded' : '• Open')),
    h('h2', { style: { fontSize: '22px', lineHeight: '1.3' } }, topic),
    liveBox,
    h('div', { class: 'tc-wave' }, bars, clockEl),
    thisMonth && playback(kind, thisMonth.blob, blobUrls, (media) => {
      if (activeAudio && activeAudio !== media) { activeAudio.pause(); activePlayBtn?.classList.remove('playing'); if (activePlayBtn) fill(activePlayBtn, icon('play', 14)); }
      activeAudio = media;
      activePlayBtn = null;
    }),
    h('div', { class: 'row between wrap', style: { gap: '12px' } }, recBtn, statusEl));

  const pastCard = h('section', { class: 'card pad stack' },
    h('div', { class: 'row between' }, h('h2', null, 'Past capsules'), h('span', { class: 'small muted' }, `${caps.length} saved`)),
    caps.length
      ? h('div', { class: 'stack s' }, caps.map(pastRow))
      : h('p', { class: 'small muted', style: { margin: 0 } }, 'Your monthly recordings show up here so you can play them back anytime.'),
    h('p', { class: 'tiny muted', style: { margin: 0 } }, 'Listen back to an older month before you record to hear your pace and vocabulary grow.'));

  return {
    el: screen({
      back: toGoals(id), wide: true,
      body: [
        h('div', { class: 'stack', style: { gap: '4px' } },
          h('h1', { class: 'title' }, 'Time capsule'),
          h('p', { class: 'small muted', style: { margin: 0 } }, `Same prompt every month, so you can hear how your ${langEn(l)} changes.`)),
        h('div', { class: 'tc-grid' }, studioCard, pastCard),
      ],
      nav: langNav(id, 'goals', () => addSheet(app, l)),
    }),
    update: () => { if (rec?.state !== 'recording' && !busy) app.rerender(); },
    destroy: () => {
      aborted = true;
      stopRec();
      stream?.getTracks().forEach((t) => t.stop());
      activeAudio?.pause();
      for (const u of blobUrls) URL.revokeObjectURL(u);
    },
  };
}
