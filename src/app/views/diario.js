// The diario: short entries written in the language, from a prompt, trying out words she's
// learning. Any of her words written here (in any form) counts as Use.

import { usedInEntry, lemmasIn } from '../../model/stages.js';
import { h, undoToast, fill, screen, langNav, roseButton, smallButton, sheet, textarea, icon, toast, plural, copyText } from '../ui.js';
import * as q from '../../data/queries.js';
import { activeTimer, activeWithin, timeCarry } from '../timer.js';
import { mistakesOf, mistakeCard, gotIt } from './mistakes.js';
import { pickDiarioMistake, cleanAlts } from '../../model/mistakes.js';
import { newId } from '../../data/keys.js';
import { tokenize, findPhrases, lemmasOf } from '../../model/text.js';
import { extractJson } from '../../model/claude.js';
import { addSheet } from './add.js';
import * as feel from '../feel.js';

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
  '¿Qué te gustaría decirle a alguien y todavía no le has dicho?',  '¿Qué fue lo mejor de tu día, y lo peor?',
  'Describe lo que ves ahora mismo por la ventana.',
  '¿Qué compraste esta semana? ¿Lo necesitabas?',
  'Cuenta cómo conociste a tu mejor amiga.',
  '¿Qué hacías los domingos cuando eras pequeña?',
  'Escribe tres cosas que quieres hacer antes del verano.',
  '¿Qué consejo le darías a alguien que empieza a aprender español?',
  'Describe un olor que te recuerda a casa.',
  '¿Qué te costó trabajo hoy? ¿Cómo lo resolviste?',
  'Cuenta el último sueño que recuerdas.',
  '¿Con quién hablaste hoy, y de qué?',
  'Describe tu ropa favorita y cuándo te la pones.',
  '¿Qué harías si ganaras un viaje a cualquier país hispanohablante?',
  'Escribe sobre un error que cometiste y que ahora te da risa.',
  '¿Qué te gustaba hacer el verano pasado?',
  'Cuenta qué vas a hacer este fin de semana.',
  'Describe a tu familia en cinco frases.',
  '¿Qué aprendiste hoy que no sabías ayer?',
  'Escribe sobre un lugar al que nunca volverías, y por qué.',
  '¿Qué te gustaría que fuera diferente mañana?',
  'Explica tu trabajo o tus estudios a un niño de seis años.',
  '¿Cuál fue la última vez que te sentiste orgullosa de ti misma?',
];
const PROMPTS_OTHER = [
  'What did you do this morning, step by step?',
  'Describe your kitchen to someone who has never seen it.',
  'Write about the last meal you really enjoyed.',
  'Tell a story that starts with "I never thought…"',
  'What would you do with a whole free day tomorrow?',
];

// The prompt changes at local midnight (not UTC), for any Spanish code ("es", "es-MX"), and some
// days it is built from her own week: a word she's learning, the last thing she watched.
const localDay = (t = Date.now()) => Math.floor((t - new Date(t).getTimezoneOffset() * 60_000) / 86_400_000);
const isSpanish = (l) => /^es\b/i.test(l?.code || '') || /espa/i.test(l?.name || '');
export const promptFor = (l, offset = 0, store = null) => {
  const day = localDay() + offset;
  if (store && l && isSpanish(l) && day % 3 === 0) {
    const src = q.sources(store, l.id).filter((x) => x.touchedAt).sort((a, b) => b.touchedAt - a.touchedAt)[0];
    const w = wordsToTry(store, l.id, 1)[0];
    if (day % 2 === 0 && src) return `Escribe sobre «${src.title}»: ¿qué pasó, y qué te pareció?`;
    if (w) return `Cuenta algo de tu día usando «${w.lemma}».`;
  }
  const list = isSpanish(l) ? PROMPTS_ES : PROMPTS_OTHER;
  return list[((day % list.length) + list.length) % list.length];
};

/** Words to try today: ones she can recognize or recall but hasn't used yet, the newest first. */
function wordsToTry(store, id, n = 4) {
  return q.words(store, id).filter((w) => w.stage === 2 || w.stage === 3).sort((a, b) => b.createdAt - a.createdAt).slice(0, n);
}

// Words she is learning (not ones she marked as already known): these are the ones worth marking.
const learning = (store, id) => new Set(q.words(store, id).filter((w) => !w.knownAt || w.usedAt).map((w) => w.lemma));

/** Entry text with the words and saved phrases she's learning marked: writing them moves them to Use. */
function highlighted(store, id, text, known = learning(store, id), lem = q.lemmatizer(store, id)) {
  const phrases = [...known].filter((w) => /\s/.test(w));
  const pHits = phrases.length ? findPhrases(text, phrases, lem, { typed: true }) : [];
  const hitAt = new Map(pHits.map((m) => [m.startIdx, m]));
  const toks = tokenize(text);
  const out = [];
  let pos = 0;
  for (let k = 0; k < toks.length; k++) {
    const pm = hitAt.get(k);
    if (pm) {
      if (pm.start > pos) out.push(text.slice(pos, pm.start));
      out.push(h('mark', { class: 'used', title: pm.phrase }, text.slice(pm.start, pm.end)));
      pos = pm.end;
      k = pm.endIdx;
      continue;
    }
    const t = toks[k];
    if (t.start > pos) out.push(text.slice(pos, t.start));
    const hit = lemmasOf(lem, t.text).find((x) => known.has(x));
    out.push(hit ? h('mark', { class: 'used', title: hit }, t.text) : t.text);
    pos = t.end;
  }
  out.push(text.slice(pos));
  return out;
}

const wordCount = (text) => tokenize(text || '').length;
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const wideScreen = () => matchMedia('(min-width: 900px)').matches;
const locale = (l) => (isSpanish(l) ? 'es' : undefined);
const weekdayDay = (l, t) => cap1(new Date(t).toLocaleDateString(locale(l), { weekday: 'long', day: 'numeric' }).replace(',', ''));
const longDate = (l, t) => new Date(t).toLocaleDateString(locale(l), { weekday: 'long', day: 'numeric', month: 'long' });
const wordsWord = (l) => (isSpanish(l) ? 'palabras' : 'words');
const freeTitle = (l) => (isSpanish(l) ? 'Escribe libremente' : 'Write freely');
const HEADS_ES = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const HEADS_EN = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Today's entry, if she has started one. */
const todays = (store, id) => q.entries(store, id).find((e) => dayKey(e.createdAt) === dayKey(Date.now()));

/** One past entry as a card: day, word count, two lines, the words she's learning that it used. */
function entryCard(l, e, known, lem, href, on) {
  const phrases = [...known].filter((w) => /\s/.test(w));
  const used = [...usedInEntry(e, lem, phrases)].filter((x) => known.has(x)).slice(0, 4);
  return h('a', { class: `dentry${on ? ' on' : ''}`, href },
    h('div', { class: 'row between' }, h('b', { class: 'small' }, weekdayDay(l, e.createdAt)), h('span', { class: 'tiny muted' }, `${wordCount(e.text)} ${wordsWord(l)}`)),
    h('span', { class: 'dentry-text' }, e.text),
    used.length > 0 && h('div', { class: 'chips' }, used.map((x) => h('span', { class: 'wchip' }, x))));
}

/** A month: days with entries filled, today in rose. */
function monthCal(l, id, list, month, chosen, href) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday first
  const byDay = new Map();
  for (const e of list) if (!byDay.has(dayKey(e.createdAt))) byDay.set(dayKey(e.createdAt), e);
  const today = dayKey(Date.now());
  const inMonth = list.filter((e) => monthKey(new Date(e.createdAt)) === monthKey(month));
  const step = (n) => monthKey(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push(h('span'));
  for (let d = 1; d <= days; d++) {
    const t = new Date(month.getFullYear(), month.getMonth(), d).getTime();
    const k = dayKey(t);
    const e = byDay.get(k);
    const cls = `cday${e ? ' has' : ''}${k === today ? ' today' : ''}${chosen && k === dayKey(chosen) ? ' on' : ''}`;
    cells.push(e || k === today ? h('a', { class: cls, href: href(e && k !== today ? e : null) }, d) : h('span', { class: cls }, d));
  }
  return h('section', { class: 'card pad stack s dcal' },
    h('div', { class: 'row between' },
      h('a', { class: 'round-s', href: `#/l/${id}/diario?m=${step(-1)}`, 'aria-label': 'Last month' }, '‹'),
      h('b', null, cap1(month.toLocaleDateString(locale(l), { month: 'long', year: 'numeric' }))),
      h('a', { class: 'round-s', href: `#/l/${id}/diario?m=${step(1)}`, 'aria-label': 'Next month' }, '›')),
    h('div', { class: 'cgrid' }, (isSpanish(l) ? HEADS_ES : HEADS_EN).map((x) => h('span', { class: 'chead' }, x)), cells),
    h('span', { class: 'small muted' }, h('b', { style: { color: 'var(--ink)' } }, plural(inMonth.length, 'entry', 'entries')), ' this month · ', inMonth.reduce((n, e) => n + wordCount(e.text), 0).toLocaleString(), ' words'));
}

/**
 * The writer: the prompt, a text box that marks the words she's learning as she types, and it
 * saves itself as she goes.
 */
// Remember today's chosen prompt (including "Write freely") before the user types anything.
const draftPromptKey = (id) => `palabrista.diarioPrompt.${id}.${dayKey(Date.now())}`;
function readDraftPrompt(id) {
  try {
    const raw = localStorage.getItem(draftPromptKey(id));
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && ('prompt' in p) ? { prompt: p.prompt ?? null, offset: Number(p.offset) || 0 } : null;
  } catch { return null; }
}
function saveDraftPrompt(id, prompt, offset) {
  try { localStorage.setItem(draftPromptKey(id), JSON.stringify({ prompt: prompt ?? null, offset })); } catch {}
}

function writer(app, l, { entry, use }) {
  const { store } = app;
  const id = l.id;
  const lem = q.lemmatizer(store, id);
  const known = learning(store, id);
  const eid = entry?.id || newId();
  const savedDraft = entry ? null : readDraftPrompt(id);
  let prompt = entry ? entry.prompt ?? null : savedDraft ? savedDraft.prompt : promptFor(l, 0, store);
  let offset = savedDraft ? savedDraft.offset : 0;
  let savedAt = entry ? entry.updatedAt : 0;
  let ms = entry?.writeMs || 0;
  let since = Date.now();
  const isToday = !entry || dayKey(entry.createdAt) === dayKey(Date.now());
  const promptEyebrow = h('span', { class: 'eyebrow' }, prompt ? (isToday ? "Today's prompt" : 'Prompt') : 'Free write');
  const promptEl = h('h2', { class: 'dprompt' }, prompt || freeTitle(l));
  const ta = h('textarea', { class: 'dtext', placeholder: isSpanish(l) ? 'Escribe aquí…' : 'Write here…', lang: l.code || null, spellcheck: 'false', 'aria-label': 'Your entry' });
  ta.value = entry?.text || '';
  const back = h('div', { class: 'dtext dback', 'aria-hidden': 'true' });
  const drawMarks = () => fill(back, highlighted(store, id, ta.value + '​', known, lem));
  const status = h('span');
  const saved = h('span');
  const drawStatus = () => {
    fill(status, h('b', null, wordCount(ta.value)), ` ${wordsWord(l)} · `, h('b', null, Math.round((ms + (Date.now() - since)) / 60000)), ' min', savedAt ? ' · saved' : '');
    saved.textContent = savedAt ? ' · saved' : '';
  };
  // The box grows with the text, so the marks behind it never scroll out of line.
  const grow = () => {
    const scroller = ta.closest('.dpage') || document.scrollingElement;
    const prevTop = scroller ? scroller.scrollTop : 0;
    const winY = window.scrollY;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
    if (scroller && scroller !== document.scrollingElement) scroller.scrollTop = prevTop;
    else if (window.scrollY !== winY) window.scrollTo(window.scrollX, winY);
  };
  const save = () => {
    const text = ta.value.trim();
    if (!text) return false;
    const now = Date.now();
    ms += Math.min(Math.max(0, now - since), 5 * 60_000);
    since = now;
    const was = store.get(`entry:${eid}`);
    store.put(`entry:${eid}`, { ...(was || {}), id: eid, lang: id, prompt, text, writeMs: ms, createdAt: was?.createdAt || entry?.createdAt || now, updatedAt: now });
    savedAt = now;
    drawStatus();
    return true;
  };
  let t = 0;
  const tried = () => {
    const out = lemmasIn(ta.value, lem);
    const phrases = (use || []).map((x) => x.lemma).filter((x) => /\s/.test(x));
    if (phrases.length) for (const m of findPhrases(ta.value, phrases, lem, { typed: true })) out.add(m.phrase);
    return out;
  };
  ta.addEventListener('input', () => { grow(); drawMarks(); drawStatus(); clearTimeout(t); t = setTimeout(save, 900); });
  ta.addEventListener('scroll', () => (back.scrollTop = ta.scrollTop));
  const flushNow = () => {
    clearTimeout(t);
    const cur = store.get(`entry:${eid}`);
    if (ta.value.trim() && (ta.value.trim() !== (cur?.text || '') || (cur && cur.prompt !== prompt))) save();
  };
  const onHide = () => { if (document.visibilityState === 'hidden') flushNow(); };
  window.addEventListener('resize', grow);
  window.addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', onHide);
  document.fonts?.ready.then(() => { if (ta.isConnected) grow(); });
  drawMarks();
  drawStatus();
  requestAnimationFrame(grow);
  const another = () => { offset++; prompt = promptFor(l, offset, store); promptEyebrow.textContent = isToday ? "Today's prompt" : 'Prompt'; promptEl.textContent = prompt; saveDraftPrompt(id, prompt, offset); if (ta.value.trim()) save(); };
  const free = () => { prompt = null; promptEyebrow.textContent = 'Free write'; promptEl.textContent = freeTitle(l); saveDraftPrompt(id, null, offset); if (ta.value.trim()) save(); ta.focus(); };
  const done = () => {
    clearTimeout(t);
    if (!save()) { ta.focus(); return null; }
    const used = (use || []).filter((w) => tried().has(w.lemma));
    const n = wordCount(ta.value);
    toast(used.length ? ['Saved. ', h('b', null, used.map((w) => w.lemma).join(', ')), ' moved to Use.'] : `Saved · ${n} ${wordsWord(l)}`);
    return eid;
  };
  const stop = () => {
    window.removeEventListener('resize', grow);
    window.removeEventListener('pagehide', flushNow);
    document.removeEventListener('visibilitychange', onHide);
    flushNow();
  };
  const field = h('div', { class: 'dfield', onclick: (e) => { if (e.target === field) ta.focus(); } }, back, ta);
  return { ta, promptEyebrow, promptEl, status, saved, another, free, save, done, stop, tried, eid, field };
}

/** The past mistake to get right today: a recent one she hasn't retired, her "Me cuesta" kinds first. */
const todaysMistake = (store, l) => pickDiarioMistake(mistakesOf(store, l.id), { day: localDay(), categories: store.get(`mistakecats:${l.id}`)?.categories });

/** Today's hints besides the words: a tense she drills, a past mistake to get right. */
function hintParts(store, l) {
  const tenses = store.get(`conjdrill:${l.id}`)?.tenses || [];
  return { pastMistake: todaysMistake(store, l), tense: tenses.length ? tenses[localDay() % tenses.length] : null };
}
const TENSE_PROMPT = { pres: ['present', 'what is true now'], pret: ['preterite', 'what happened, step by step'], impf: ['imperfect', 'how things used to be'], fut: ['future', 'what will happen'], cond: ['conditional', 'what you would do'], subj: ['present subjunctive', 'ojalá que…, quiero que…'] };

function tryListFor(store, id, query) {
  const asked = query.use ? q.words(store, id).find((w) => w.lemma === query.use) : null;
  return [...(asked ? [asked] : []), ...wordsToTry(store, id).filter((w) => w.lemma !== asked?.lemma)];
}

export function diarioView(app, { lang: id }, query = {}) {
  const { store } = app;
  const l = q.lang(store, id);
  const list = q.entries(store, id);
  const lem = q.lemmatizer(store, id);
  const known = learning(store, id);
  const nav = langNav(id, 'diario', () => addSheet(app, l));
  const now = new Date();
  const month = query.m ? new Date(Number(query.m.split('-')[0]), Number(query.m.split('-')[1]) - 1, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
  if (!wideScreen()) return phoneList(app, l, list, known, lem, month, query, nav);

  // Desktop: calendar and past entries | the page | hints.
  const chosen = query.e ? store.get(`entry:${query.e}`) : null;
  const todayEntry = todays(store, id);
  const candidate = chosen || (todayEntry && doneToday.has(todayEntry.id) ? todayEntry : null);
  const viewing = candidate && (dayKey(candidate.createdAt) !== dayKey(Date.now()) || doneToday.has(candidate.id)) && !edits.has(candidate.id) ? candidate : null;
  const current = viewing ? null : chosen || todayEntry;
  const tryList = tryListFor(store, id, query);
  const focus = localStorage.getItem('palabrista.diario.focus') === '1';
  const past = list.filter((e) => dayKey(e.createdAt) !== dayKey(Date.now()));
  const mq = query.m ? `&m=${query.m}` : '';

  const left = h('div', { class: 'stack dleft' },
    monthCal(l, id, list, month, (viewing || current)?.createdAt || Date.now(), (e) => (e ? `#/l/${id}/diario?e=${e.id}${mq}` : `#/l/${id}/diario${query.m ? `?m=${query.m}` : ''}`)),
    h('section', { class: 'card pad stack s dpast' },
      h('h3', null, 'Past entries'),
      past.length ? h('div', { class: 'stack s dpast-list' }, past.map((e) => entryCard(l, e, known, lem, `#/l/${id}/diario?e=${e.id}${mq}`, viewing?.id === e.id)))
        : h('span', { class: 'small muted' }, 'Your entries will be here. A few lines a day is plenty.')));

  let center;
  let right = null;
  let stop = () => {};
  let clock = null;
  let drawFix = () => {};
  if (viewing) {
    const isTodayViewing = dayKey(viewing.createdAt) === dayKey(Date.now());
    center = h('section', { class: 'card dpage stack' },
      h('div', { class: 'row between wrap', style: { gap: '8px' } }, h('span', { class: 'eyebrow' }, longDate(l, viewing.createdAt)),
        h('div', { class: 'row', style: { gap: '8px' } },
          h('button', { class: 'pill-btn', onclick: () => { doneToday.delete(viewing.id); edits.add(viewing.id); app.rerender(); } }, 'Edit'),
          !isTodayViewing && h('a', { class: 'pill-btn', href: `#/l/${id}/diario` }, 'Back to today'))),
      h('h2', { class: 'dprompt' }, viewing.prompt || freeTitle(l)),
      h('div', { class: 'dtext-view' }, highlighted(store, id, viewing.text, known, lem)),
      h('div', { class: 'dfoot row between wrap' },
        h('span', { class: 'small muted' }, h('b', null, wordCount(viewing.text)), ` ${wordsWord(l)}`, viewing.writeMs ? [' · ', h('b', null, Math.round(viewing.writeMs / 60000)), ' min'] : '', ' · ', h('mark', { class: 'used' }, 'marked'), ' = words you’re learning'),
        h('div', { class: 'row', style: { gap: '8px' } },
          h('button', { class: 'btn-link small', style: { color: 'var(--muted)', textDecoration: 'none' }, onclick: () => { doneToday.delete(viewing.id); undoToast('Entry deleted.', store, () => store.remove(`entry:${viewing.id}`)); app.go(`#/l/${id}/diario`); } }, 'Delete'),
          h('button', { class: 'btn-soft', onclick: () => correctSheet(app, l, viewing, { onSaved: () => app.rerender() }) }, 'Ask for corrections'))),
      entryCorrections(app, l, viewing));
  } else {
    clock = activeTimer(activeWithin(5 * 60_000), (s) => { q.logAutoTime(store, id, 'Writing', s, { carry: timeCarry }); });
    const w = writer(app, l, { entry: current, use: tryList });
    stop = w.stop;
    const { tense } = hintParts(store, l);
    // Drawn on its own, so "Got it" (and its Undo) swaps the hint without touching what she's writing.
    const fixBox = h('section', { class: 'hint-card stack s' });
    drawFix = () => {
      const m = todaysMistake(store, l);
      fixBox.hidden = !m;
      fill(fixBox, m && [
        h('h3', null, 'Get this one right today'),
        h('span', null, h('s', { class: 'muted' }, m.wrong), ' → ', h('b', null, m.right)),
        h('div', { class: 'row between' },
          h('span', { class: 'tiny muted' }, m.where ? `From your ${String(m.where).toLowerCase()}` : ''),
          h('button', { type: 'button', class: 'btn-link small', style: { color: 'var(--muted)' }, title: 'Retire this mistake and show another', onclick: () => { gotIt(store, m); drawFix(); } }, 'Got it'))]);
    };
    drawFix();
    const checks = h('div', { class: 'stack s' });
    const count = h('span', { class: 'tiny muted' });
    let prevHit = new Set(tryList.filter((x) => w.tried().has(x.lemma)).map((x) => x.lemma));
    const drawChecks = (live = false) => {
      const t = w.tried();
      const nowHit = new Set(tryList.filter((x) => t.has(x.lemma)).map((x) => x.lemma));
      const newlyHit = live ? [...nowHit].filter((lm) => !prevHit.has(lm)) : [];
      if (newlyHit.length) feel.check(store);
      prevHit = nowHit;
      fill(checks, tryList.map((x) => h('div', { class: `dtry${t.has(x.lemma) ? ' done' : ''}${newlyHit.includes(x.lemma) ? ' just-hit' : ''}` }, h('span', { class: 'dcheck' }, t.has(x.lemma) ? '✓' : ''), defWord(store, id, x))));
      fill(count, `${nowHit.size} of ${tryList.length} used`);
    };
    drawChecks(false);
    w.ta.addEventListener('input', () => drawChecks(true));
    center = h('section', { class: 'card dpage stack' },
      h('div', { class: 'row between wrap', style: { gap: '8px' } },
        h('span', { class: 'eyebrow' }, longDate(l, current?.createdAt || Date.now())),
        h('div', { class: 'row', style: { gap: '8px' } }, h('button', { class: 'pill-btn', onclick: w.another }, '↻ Another prompt'), h('button', { class: 'pill-btn', onclick: w.free }, 'Write freely'))),
      w.promptEl, w.field,
      h('div', { class: 'dfoot row between wrap' },
        h('span', { class: 'small muted' }, w.status, ' · ', h('mark', { class: 'used' }, 'marked'), ' = words you’re learning'),
        h('button', { class: 'btn-soft strong', onclick: () => { const done = w.done(); if (done) { feel.complete(store); edits.delete(done); doneToday.add(done); const n = (store.get(`entry:${done}`)?.text || '').split(/\s+/).filter(Boolean).length; app.go(`#/l/${id}/diario?e=${done}`); toast(`Saved · ${n} ${n === 1 ? 'palabra' : 'palabras'}`); } } }, 'Done for today')));
    const hideBtn = h('button', { class: 'pill-btn glass', style: { alignSelf: 'flex-start' }, onclick: () => { localStorage.setItem('palabrista.diario.focus', '1'); app.rerender(); } }, 'Hide hints · focus mode');
    right = focus
      ? h('div', { class: 'stack dright' }, h('button', { class: 'pill-btn glass', style: { alignSelf: 'flex-start' }, onclick: () => { localStorage.removeItem('palabrista.diario.focus'); app.rerender(); } }, 'Show hints'))
      : h('div', { class: 'stack dright' },
        tryList.length > 0 && h('section', { class: 'hint-card stack s' }, h('div', { class: 'row between' }, h('h3', null, 'Try these words'), count), checks, h('span', { class: 'tiny muted' }, 'Hover a word to see where you met it.')),
        tense && h('section', { class: 'hint-card stack s' }, h('h3', null, 'Tense to try'), h('span', { class: 'small' }, 'The ', h('b', null, TENSE_PROMPT[tense][0]), ': ', TENSE_PROMPT[tense][1], '.')),
        fixBox,
        h('section', { class: 'hint-card stack s' }, h('h3', null, "When you're done"), h('span', { class: 'small muted' }, 'Get corrections from your AI assistant. Each fix is added to your practice.'),
          h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start', fontWeight: 800, textDecoration: 'none' }, onclick: () => { w.save(); const e = store.get(`entry:${w.eid}`); e ? correctSheet(app, l, e, { onSaved: () => { doneToday.add(e.id); edits.delete(e.id); app.go(`#/l/${id}/diario?e=${e.id}`); } }) : toast('Write a few lines first.'); } }, 'Ask for corrections →')),
        hideBtn);
  }
  return {
    el: screen({ wide: true, body: h('div', { class: `dgrid${focus && !viewing ? ' focus' : ''}${viewing ? ' viewing' : ''}` }, left, center, right), nav }),
    // Saving as she types must not redraw the page under her cursor: only the mistake hint keeps up.
    update: viewing ? undefined : () => drawFix(),
    destroy: () => { stop(); clock?.stop(); if (current) edits.delete(current.id); },
  };
}

/** Phones: a week strip, today's prompt, this week's entries, earlier months (or one month). */
function phoneList(app, l, list, known, lem, month, query, nav) {
  const { store } = app;
  const id = l.id;
  const now = new Date();
  const today = dayKey(Date.now());
  if (query.m) {
    const inMonth = list.filter((e) => monthKey(new Date(e.createdAt)) === monthKey(month));
    return {
      el: screen({
        back: { href: `#/l/${id}/diario`, label: 'Diario' },
        body: [
          monthCal(l, id, list, month, null, (e) => (e ? `#/l/${id}/diario/${e.id}` : `#/l/${id}/diario/new`)),
          inMonth.length > 0
            ? h('section', { class: 'card dentry-card' }, inMonth.map((e) => entryCard(l, e, known, lem, `#/l/${id}/diario/${e.id}`)))
            : h('p', { class: 'small muted', style: { margin: '0 4px' } }, 'No entries this month.'),
        ],
      }),
    };
  }
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const strip = h('div', { class: 'wstrip glass' }, (isSpanish(l) ? HEADS_ES : HEADS_EN).map((x, i) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const k = dayKey(d.getTime());
    const e = list.find((x2) => dayKey(x2.createdAt) === k);
    const cls = `wday${k === today ? ' today' : ''}${e ? ' has' : ''}${d > now ? ' future' : ''}`;
    const href = k === today ? `#/l/${id}/diario/new` : e ? `#/l/${id}/diario/${e.id}` : null;
    return h(href ? 'a' : 'span', { class: cls, href }, h('span', null, x), h('b', null, d.getDate()));
  }));
  const tryNow = wordsToTry(store, id, 3);
  const mine = todays(store, id);
  const week = list.filter((e) => e.createdAt >= monday.getTime() && e !== mine);
  const earlier = [];
  for (const e of list.filter((x) => x.createdAt < monday.getTime())) {
    const d = new Date(e.createdAt);
    const last = earlier.at(-1);
    if (last?.k === monthKey(d)) last.n++;
    else earlier.push({ k: monthKey(d), d, n: 1 });
  }
  // Today's prompt can be swapped here too; the writer opens with the one showing.
  const draft = readDraftPrompt(id);
  const promptEl = h('h2', { class: 'dprompt' }, mine ? mine.prompt || freeTitle(l) : draft ? draft.prompt || freeTitle(l) : promptFor(l, 0, store));
  const another = () => {
    const offset = (readDraftPrompt(id)?.offset || 0) + 1;
    const next = promptFor(l, offset, store);
    saveDraftPrompt(id, next, offset);
    promptEl.textContent = next;
  };
  const thisMonth = list.filter((e) => monthKey(new Date(e.createdAt)) === monthKey(now)).length;
  return {
    el: screen({
      kicker: [h('b', null, plural(thisMonth, 'entry', 'entries')), ` in ${now.toLocaleDateString(undefined, { month: 'long' })}`], title: 'Diario',
      body: [strip,
        h('section', { class: 'card pad stack dtoday' },
          h('div', { class: 'row between' }, h('span', { class: 'eyebrow' }, mine ? 'Today' : "Today's prompt"),
            !mine && h('button', { type: 'button', class: 'pill-btn', 'aria-label': 'Another prompt', onclick: another }, '↻ Another')),
          promptEl,
          mine ? h('span', { class: 'small muted' }, `${wordCount(mine.text)} ${wordsWord(l)} so far`) : tryNow.length > 0 && h('span', { class: 'small muted' }, 'Try: ', tryNow.map((w) => w.lemma).join(' · ')),
          h('div', { class: 'row wrap', style: { gap: '8px' } },
            h('a', { class: 'btn-big grow', href: mine ? `#/l/${id}/diario/${mine.id}` : `#/l/${id}/diario/new`, onclick: () => mine && doneToday.add(mine.id) }, mine ? 'View today’s entry' : 'Start writing'),
            mine && h('a', { class: 'btn-small', style: { alignSelf: 'center' }, href: `#/l/${id}/diario/new` }, 'Keep writing'))),
        h('div', { class: 'row between sec-head' }, h('h2', null, week.length > 0 ? 'This week' : 'Entries'), h('a', { class: 'small', style: { fontWeight: 800, textDecoration: 'none' }, href: `#/l/${id}/diario?m=${monthKey(now)}` }, 'Calendar →')),
        week.length > 0 && h('section', { class: 'card dentry-card' }, week.map((e) => entryCard(l, e, known, lem, `#/l/${id}/diario/${e.id}`))),
        earlier.length > 0 && h('h2', { class: 'sec-head' }, 'Earlier'),
        earlier.length > 0 && h('div', { class: 'stack s' }, earlier.map((m) => h('a', { class: 'dmonth', href: `#/l/${id}/diario?m=${m.k}` }, h('span', null, h('b', null, cap1(m.d.toLocaleDateString(locale(l), { month: 'long' }))), h('span', { class: 'small muted' }, ` · ${plural(m.n, 'entry', 'entries')}`)), '›'))),
        !list.length && h('p', { class: 'small muted', style: { margin: '0 4px' } }, 'Your entries will be here. A few lines a day is plenty.')],
      nav,
    }),
  };
}

function defInfo(store, id, w) {
  const met = q.captures(store, id).filter((c) => c.lemma === w.lemma).sort((a, b) => b.createdAt - a.createdAt);
  const freqM = q.frequencyList(store, id)?.meanings?.[w.lemma] || '';
  const meaning = w.meaning || met.find((c) => c.meaning)?.meaning || freqM || '';
  const example = met.find((c) => c.sentence)?.sentence || w.examples?.[0]?.text || '';
  return { meaning, example };
}

/** A suggested word with its meaning (and where she met it) on hover, or on tap without leaving the text box. */
function defWord(store, id, w) {
  const { meaning, example } = defInfo(store, id, w);
  const pop = h('span', { class: 'def-pop', role: 'tooltip' },
    h('b', null, w.lemma),
    h('span', null, meaning || 'No meaning saved yet.'),
    example && h('i', { class: 'small' }, `“${example}”`));
  const el = h('span', {
    class: 'def', tabindex: '0',
    onmouseenter: () => place(),
    onfocus: () => place(),
    // a tap opens it without taking the cursor out of the entry
    onpointerdown: (e) => { if (e.pointerType !== 'mouse') { e.preventDefault(); place(); el.classList.toggle('open'); } },
  }, h('b', { class: 'def-w' }, w.lemma), meaning && h('span', { class: 'def-sub' }, meaning), pop);
  const place = () => el.classList.toggle('flip', el.getBoundingClientRect().left > window.innerWidth / 2);
  return el;
}

export function entryView(app, { lang: id, entry: eid }, query = {}) {
  const { store } = app;
  const l = q.lang(store, id);
  const isNew = eid === 'new';
  // Desktop shows entries in the Diario page itself.
  if (wideScreen()) {
    const e = isNew ? null : store.get(`entry:${eid}`);
    setTimeout(() => app.go(`#/l/${id}/diario${e ? `?e=${e.id}` : query.use ? `?use=${encodeURIComponent(query.use)}` : ''}`), 0);
    return { el: h('div') };
  }
  const old = isNew ? todays(store, id) || null : store.get(`entry:${eid}`);
  if (!isNew && !old) return { el: screen({ back: { href: `#/l/${id}/diario`, label: 'Diario' }, body: h('div', { class: 'card pad' }, 'That entry is gone.') }) };

  if (!isNew && !edits.has(eid) && (dayKey(old.createdAt) !== dayKey(Date.now()) || doneToday.has(eid))) {
    return {
      el: screen({ back: { href: `#/l/${id}/diario`, label: 'Diario' }, title: weekdayDay(l, old.createdAt),
        body: h('section', { class: 'card pad stack' },
          h('h2', { class: 'dprompt' }, old.prompt || freeTitle(l)),
          h('div', { class: 'dtext-view' }, highlighted(store, id, old.text)),
          h('span', { class: 'tiny muted' }, `${wordCount(old.text)} ${wordsWord(l)} · `, h('mark', { class: 'used' }, 'marked'), ' = words you’re learning. Writing them moves them to Use.'),
          h('div', { class: 'row wrap' },
            smallButton('Ask for corrections', { onclick: () => correctSheet(app, l, old, { onSaved: () => app.rerender() }) }),
            smallButton('Edit', { class: 'btn-small plain', onclick: () => editEntry(app, id, old.id) }),
            h('button', { class: 'btn-link small', style: { color: 'var(--muted)', marginLeft: 'auto' }, onclick: () => { doneToday.delete(old.id); undoToast('Entry deleted.', store, () => store.remove(`entry:${old.id}`)); app.go(`#/l/${id}/diario`); } }, 'Delete')),
          entryCorrections(app, l, old)) }),
    };
  }

  // Phones: the writing page. Close, the day and "saved", Done; the page; a tray of hints.
  const tryList = tryListFor(store, id, query);
  // Writing time logs itself (5 minutes from the last keystroke: thinking counts too).
  const clock = activeTimer(activeWithin(5 * 60_000), (s) => { q.logAutoTime(store, id, 'Writing', s, { carry: timeCarry }); });
  const w = writer(app, l, { entry: old, use: tryList });
  const { tense } = hintParts(store, l);
  let peeked = null; // lemma currently tapped in the tray (shown inline without closing the keyboard)
  const peekEl = h('div', { class: 'tray-peek', hidden: true });
  const chipsEl = h('div', { class: 'tray-chips' });
  const drawPeek = () => {
    const item = peeked ? tryList.find((x) => x.lemma === peeked) : null;
    peekEl.hidden = !item;
    if (!item) return fill(peekEl);
    const { meaning, example } = defInfo(store, id, item);
    fill(peekEl,
      h('div', { class: 'grow stack', style: { gap: '2px', minWidth: 0 } },
        h('div', { class: 'small' }, h('b', null, item.lemma), ' — ', meaning || h('span', { class: 'muted' }, 'No meaning saved yet.')),
        example && h('span', { class: 'tiny muted', style: { fontStyle: 'italic' } }, `“${example}”`)),
      h('button', {
        type: 'button', class: 'tray-peek-x', 'aria-label': 'Hide meaning',
        onpointerdown: (e) => e.preventDefault(),
        onclick: () => { peeked = null; drawChips(); drawPeek(); },
      }, icon('close', 13)));
  };
  const drawChips = () => {
    const t = w.tried();
    fill(chipsEl, tryList.map((x) => {
      const done = t.has(x.lemma);
      const on = peeked === x.lemma;
      return h('button', {
        type: 'button',
        class: `tchip${done ? ' done' : ''}${on ? ' peeked' : ''}`,
        'aria-pressed': String(on),
        onpointerdown: (e) => e.preventDefault(), // keep keyboard open while peeking meanings
        onclick: () => { peeked = peeked === x.lemma ? null : x.lemma; drawChips(); drawPeek(); },
      }, done ? '✓ ' : '', x.lemma);
    }));
  };
  drawChips();
  drawPeek();
  w.ta.addEventListener('input', drawChips);
  const top = h('div', { class: 'row dwrite-top' },
    h('a', { class: 'round glass', href: `#/l/${id}/diario`, 'aria-label': 'Close' }, icon('close', 18)),
    h('span', { class: 'grow small dwrite-day' }, weekdayDay(l, old?.createdAt || Date.now()), w.saved),
    h('button', { class: 'btn-done', onclick: () => { const done = w.done(); if (done) { edits.delete(done); doneToday.add(done); app.go(`#/l/${id}/diario/${done}`); } } }, 'Done'));
  // The past mistake, with "Got it". Redrawn only when it's a different one, so autosave never moves the button mid-tap.
  const fixEl = h('div', { class: 'row between dtray-fix' });
  const tenseEl = tense && h('span', { class: 'tiny dtray-note' }, h('b', null, 'Tense: '), TENSE_PROMPT[tense][0]);
  const metaEl = h('div', { class: 'dtray-meta' }, tenseEl, fixEl);
  let metaOpen = false;
  let metaCount = tense ? 1 : 0;
  const hintsBtn = h('button', {
    type: 'button', class: 'hints-tog', 'aria-expanded': 'false',
    onpointerdown: (e) => e.preventDefault(), // keep keyboard open while toggling hints
    onclick: () => { metaOpen = !metaOpen; syncMetaToggle(); },
  });
  const trayRow = h('div', { class: `dtray-row${tryList.length ? '' : ' no-chips'}` },
    tryList.length > 0 && chipsEl,
    hintsBtn);
  const tray = h('div', { class: 'dtray' }, peekEl, trayRow, metaEl);
  const syncMetaToggle = () => {
    tray.classList.toggle('meta-open', metaOpen);
    hintsBtn.hidden = !metaCount;
    hintsBtn.setAttribute('aria-expanded', String(metaOpen));
    hintsBtn.textContent = metaOpen ? 'Hints ▾' : `Hints · ${metaCount} ▴`;
    metaEl.hidden = !metaCount;
  };
  let fixShown;
  const drawFix = () => {
    const m = todaysMistake(store, l);
    const sig = m ? `${m.id}|${m.wrong}|${m.right}` : '';
    if (sig === fixShown) return;
    fixShown = sig;
    fixEl.hidden = !m;
    metaCount = (tense ? 1 : 0) + (m ? 1 : 0);
    if (!metaCount) metaOpen = false;
    syncMetaToggle();
    tray.hidden = !m && !tryList.length && !tense;
    fill(fixEl, m && [
      h('span', { class: 'tiny dtray-note' }, h('b', null, 'Fix: '), h('s', { class: 'muted' }, m.wrong), ' → ', m.right),
      h('button', {
        type: 'button', class: 'btn-link small dtray-got', 'aria-label': 'Got it: retire this mistake',
        onpointerdown: (e) => e.preventDefault(), // keep the keyboard open
        onclick: () => { gotIt(store, m); drawFix(); },
      }, 'Got it')]);
  };
  drawFix();
  return {
    el: h('div', { class: 'screen dwrite' }, h('main', { class: 'col' }, top,
      h('section', { class: 'card dpage stack' },
        h('div', { class: 'dprompt-head' },
          h('div', { class: 'dprompt-bar' },
            w.promptEyebrow,
            h('div', { class: 'dprompt-acts' },
              h('button', { type: 'button', class: 'pill-btn', onclick: w.another }, '↻ Another'),
              h('button', { type: 'button', class: 'pill-btn', onclick: w.free }, 'Free'))),
          w.promptEl),
        w.field,
        h('div', { class: 'dstatus tiny muted' }, w.status)),
      tray)),
    update: () => drawFix(),
    destroy: () => {
      w.stop();
      edits.delete(eid);
      clock.stop();
    },
  };
}

// Entries opened for editing (Edit on the entry page) and today's entries finished via Done.
const edits = new Set();
const doneToday = new Set();
export function editEntry(app, id, eid) {
  doneToday.delete(eid);
  edits.add(eid);
  app.rerender();
}

/** The corrections saved for an entry (pasted, or from the AI assistant through the connector). */
function entryCorrections(app, l, entry) {
  const list = mistakesOf(app.store, l.id).filter((m) => m.entryId === entry.id);
  if (!list.length) return null;
  return h('div', { class: 'dfixes stack s' },
    h('h3', null, `Corrections · ${list.length}`),
    list.map((m) => h('div', { class: 'dfix' },
      h('span', null, h('s', null, m.wrong), ' → ', h('b', null, m.right)),
      m.why && h('span', { class: 'small muted' }, m.why))),
    h('span', { class: 'tiny muted' }, 'Each one is saved on its word to practise.'));
}

/** Corrections: just ask the AI assistant when the connector is set up; otherwise copy a prompt and paste the reply. */
function correctSheet(app, l, entry, { onSaved } = {}) {
  const isToday = new Date(entry.createdAt).toDateString() === new Date().toDateString();
  const phrase = `Correct my ${isToday ? 'diario from today' : `diario from ${new Date(entry.createdAt).toLocaleDateString('en', { month: 'long', day: 'numeric' })}`} in Palabrista`;
  const hasConn = q.connectorUsed(app.store);
  const viaConnector = hasConn && h('div', { class: 'ask-ai stack s' },
    h('b', null, 'Ask your AI assistant'),
    h('span', { class: 'small' }, '“', phrase, '”'),
    h('span', { class: 'tiny muted' }, 'It reads the entry, shows you a rewrite and saves each mistake here to practise. They show up at the next sync.'),
    smallButton('Copy that', { class: 'btn-small solid', onclick: async () => toast((await copyText(phrase)) ? 'Copied. Paste it into your AI assistant.' : 'Copy failed.') }));
  const prompt = [
    `Please correct this ${isSpanish(l) ? 'Spanish' : l.name} diary entry I wrote. First rewrite it the way a native speaker would say it, keeping my meaning and my level.`,
    isSpanish(l) ? "I don't have a Spanish keyboard, so ignore missing or wrong accents and ñ (write them correctly in your rewrite, but don't list them as mistakes)." : null,
    'Then list each real mistake (not style choices) as JSON in a code block. Include enough surrounding words in "wrong" and "right" so each card makes sense on its own, and give one clean fix in "right" (if another fix is equally right, put it in an optional "alts" array instead of using "a / b"):',
    '```json\n[{"wrong": "what I wrote (with context)", "right": "one clean fix", "alts": ["optional other fix"], "why": "the rule, in a short English sentence"}]\n```',
    '',
    entry.text,
  ].filter((x) => x !== null).join('\n');
  const reply = textarea({ placeholder: "Paste your AI assistant's reply", style: { minHeight: '140px' } });
  const pasteFlow = [
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Copy the prompt, paste it into your AI assistant, then paste the reply here. Each mistake goes on its word to practise.'),
    smallButton('Copy the prompt', { class: 'btn-small solid', style: { alignSelf: 'flex-start' }, onclick: async () => toast((await copyText(prompt)) ? 'Copied.' : 'Copy failed.') }),
    reply,
    roseButton('Add to my mistakes', {
      onclick: () => {
        const list = extractJson(reply.value);
        if (!Array.isArray(list) || !list.length) return toast("Couldn't find the list of mistakes in that.");
        const now = Date.now();
        let savedCount = 0;
        for (const m of list) {
          if (!m || typeof m !== 'object' || !m.wrong || !m.right) continue;
          const mid = newId(now);
          const alts = cleanAlts(m.alts, m.right);
          app.store.put(`mistake:${mid}`, { id: mid, lang: l.id, wrong: String(m.wrong), right: String(m.right), ...(alts.length ? { alts } : {}), why: String(m.why || ''), where: 'Diario', entryId: entry.id, createdAt: now });
          savedCount++;
        }
        if (!savedCount) return toast("Couldn't find any valid mistakes in that.");
        for (const m of mistakesOf(app.store, l.id).filter((x) => x.entryId === entry.id)) mistakeCard(app.store, m, now);
        s.close();
        toast(`${plural(savedCount, 'mistake')} added to practise.`);
        onSaved?.();
      },
    }),
  ];
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, 'Corrections'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    viaConnector,
    hasConn
      ? h('details', { class: 'pl-prompt' }, h('summary', { class: 'small' }, 'Or copy and paste instead'), h('div', { class: 'stack', style: { marginTop: '10px' } }, ...pasteFlow))
      : pasteFlow), { label: 'Corrections' });
}
