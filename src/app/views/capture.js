// Saving without a transcript: quick capture (TV, class), an ASL sign from a video, and the
// capture link (#/capture?lang=…&text=…&word=…&url=…) for bookmarklets and other apps.

import { h, fill, screen, roseButton, smallButton, field, input, textarea, toast, toggles, icon } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { quickCapture, captureFromClip } from '../../model/capture.js';
import { formatTime, parseTime } from '../../model/transcript.js';
import { parseMediaUrl, sourceIdForUrl, typeForLink } from '../../model/media.js';
import { youtubePlayer } from '../youtube.js';
import { recorderWidget } from '../recorder.js';
import { lastMake, rememberMake, practiseRows, WAYS } from './library.js';

function sourcePicker(store, id, selected, filterFn = () => true) {
  const sel = h('select', { class: 'inp' },
    h('option', { value: '' }, 'Not from the Library'),
    q.sources(store, id).filter(filterFn).map((s) => h('option', { value: s.id, selected: s.id === selected }, s.title)));
  return sel;
}

/* ── Quick capture ────────────────────────────────────────────────────────────────────────── */

// The episode timer keeps running while she moves around the app, and survives a reload or the
// phone closing the app (its start time is saved on the device). One left over from more than
// 6 hours ago is a finished episode: it starts again from zero.
const QT_KEY = 'palabrista.quickTimer';
const STALE = 6 * 3600 * 1000;
const timer = (() => {
  try {
    const t = JSON.parse(localStorage.getItem(QT_KEY));
    if (t && Date.now() - (t.startedAt || t.pausedAt || 0) < STALE) return t;
  } catch {}
  return { startedAt: null, base: 0, pausedAt: null };
})();
const keepTimer = () => { try { localStorage.setItem(QT_KEY, JSON.stringify(timer)); } catch {} };
const resetIfStale = () => {
  const ref = timer.startedAt || timer.pausedAt || 0;
  if (ref && Date.now() - ref >= STALE) {
    timer.startedAt = null;
    timer.base = 0;
    timer.pausedAt = null;
    keepTimer();
  }
};
const elapsed = () => {
  resetIfStale();
  return timer.base + (timer.startedAt ? (Date.now() - timer.startedAt) / 1000 : 0);
};

export function quickView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  resetIfStale();
  const src = sourcePicker(store, id, query.source || '', (s) => !s.youtubeId || !store.has(`transcript:${s.id}`));
  const heard = textarea({ placeholder: 'What you heard, roughly: “llegué de madrugada, como siempre”', style: { minHeight: '80px', fontSize: '17px' }, value: query.text || '' });
  const word = input({ placeholder: 'The word to learn from it (optional)', value: query.word || '' });
  const at = input({ placeholder: 'm:ss', inputmode: 'numeric', style: { width: '110px', flex: 'none', fontVariantNumeric: 'tabular-nums' } });
  const clock = h('span', { class: 'big-num', style: { fontVariantNumeric: 'tabular-nums' } }, formatTime(elapsed()));
  const startBtn = smallButton(timer.startedAt ? 'Pause' : elapsed() ? 'Resume' : 'Start the timer', { class: 'btn-small solid' });
  const resetBtn = smallButton('Reset', { class: 'btn-small plain', hidden: !(timer.startedAt || elapsed()) || null });
  const syncTimerBtns = () => {
    const e = elapsed();
    clock.textContent = formatTime(e);
    startBtn.textContent = timer.startedAt ? 'Pause' : e ? 'Resume' : 'Start the timer';
    resetBtn.hidden = !(timer.startedAt || e);
  };
  const unsure = { unsure: false };
  const unsureBox = h('div');
  const drawUnsure = () => fill(unsureBox, toggles([['unsure', 'Not sure of the spelling']], unsure));
  drawUnsure();
  let tick = setInterval(syncTimerBtns, 500);
  startBtn.onclick = () => {
    if (timer.startedAt) {
      timer.base = elapsed();
      timer.startedAt = null;
      timer.pausedAt = Date.now();
    } else {
      // A running timer counts from base, so its 6 hours start when it was last (re)started.
      timer.startedAt = Date.now();
    }
    keepTimer();
    syncTimerBtns();
  };
  resetBtn.onclick = () => {
    timer.startedAt = null;
    timer.base = 0;
    timer.pausedAt = null;
    keepTimer();
    syncTimerBtns();
  };

  const save = () => {
    if (!heard.value.trim() && !word.value.trim()) return heard.focus();
    const t = at.value.trim() ? parseTime(at.value.trim()) : elapsed() ? Math.round(elapsed()) : null;
    const lemma = word.value.trim() ? q.lemmatizer(store, id)(word.value.trim()) : '';
    const c = quickCapture({ id: newId(), lang: id, sourceId: src.value || null, heard: heard.value.trim() || word.value.trim(), word: word.value.trim(), lemma, t, unsure: unsure.unsure, now: Date.now() });
    store.put(`capture:${c.id}`, c);
    if (lemma) q.ensureWord(store, id, lemma);
    if (c.sourceId) store.update(`source:${c.sourceId}`, (s) => s && { ...s, touchedAt: Date.now() });
    heard.value = word.value = at.value = '';
    unsure.unsure = false;
    drawUnsure();
    toast(['In your inbox', t != null ? ` at ${formatTime(t)}` : '', '. Sort it when the episode ends.']);
    heard.focus();
  };

  return {
    el: screen({
      back: { href: query.source ? `#/l/${id}/source/${query.source}` : `#/l/${id}`, label: 'Back' }, tag: l.name, title: 'Quick capture',
      body: [
        h('section', { class: 'card pad stack' },
          h('div', { class: 'row between' }, h('div', { class: 'stack s' }, h('span', { class: 'small muted' }, 'Episode timer'), clock), h('div', { class: 'row', style: { gap: '8px' } }, resetBtn, startBtn)),
          h('span', { class: 'tiny muted' }, 'Start it with the episode, and every capture gets its moment. Or type the time yourself.')),
        h('section', { class: 'card pad stack' },
          field('From', src),
          heard, word,
          h('div', { class: 'row wrap' }, at, unsureBox),
          h('span', { class: 'tiny muted' }, 'Fast and rough is fine: it waits in your inbox, and you fix it later.')),
      ],
      foot: [smallButton('Inbox', { href: `#/l/${id}/inbox`, class: 'btn-ghost glass', style: { flex: 'none', height: '54px' } }), roseButton('Save to inbox', { onclick: save })],
    }),
    update: () => {},
    destroy: () => clearInterval(tick),
  };
}

/* ── An ASL sign from a video ─────────────────────────────────────────────────────────────── */

export function signView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const pre = query.source ? store.get(`source:${query.source}`) : null;
  let activeSourceId = pre?.id || null;
  const link = input({ placeholder: 'YouTube or Instagram link', value: pre?.url || '', inputmode: 'url' });
  const fromLib = q.sources(store, id).filter((s) => s.url);
  const libPick = fromLib.length > 0 && h('select', { class: 'inp', onchange: (e) => { const s = store.get(`source:${e.target.value}`); activeSourceId = s?.id || null; if (s) { link.value = s.url; mount(); } } },
    h('option', { value: '' }, 'Or pick from your Library'), fromLib.map((s) => h('option', { value: s.id, selected: s.id === pre?.id }, s.title)));
  const gloss = input({ placeholder: 'FINISH, HAVE-TO…', style: { textTransform: 'uppercase', fontWeight: 800, fontSize: '20px' } });
  const meaning = input({ placeholder: 'Meaning' });
  const note = textarea({ placeholder: 'Handshape, movement, where it is signed, how it differs from a similar sign…', style: { minHeight: '70px' } });
  const tin = input({ placeholder: 'in m:ss', style: { width: '100px', flex: 'none' } });
  const tout = input({ placeholder: 'out m:ss', style: { width: '100px', flex: 'none' } });
  const playerBox = h('div', { class: 'player', hidden: true });
  let player = null;
  let recording = null;
  let mediaFor = null;

  const mount = () => {
    const m = parseMediaUrl(link.value);
    if (m?.kind === 'youtube' && m.id !== mediaFor) {
      player?.destroy();
      mediaFor = m.id;
      playerBox.hidden = false;
      player = youtubePlayer(playerBox, m.id, { start: m.t || 0 });
    } else if (m?.kind !== 'youtube') {
      player?.destroy();
      player = null;
      mediaFor = null;
      playerBox.hidden = true;
    }
  };
  link.addEventListener('input', () => {
    const curSrc = activeSourceId ? store.get(`source:${activeSourceId}`) : null;
    if (!curSrc || curSrc.url !== link.value.trim()) activeSourceId = null;
    mount();
  });
  const mark = (box) => {
    if (!player) return box.focus();
    const nowT = Math.max(0, player.time());
    const whole = Math.floor(nowT);
    const tenths = Math.min(9, Math.floor((nowT - whole) * 10));
    box.value = `${formatTime(whole)}.${tenths}`;
  };
  const rec = recorderWidget({ kind: 'video', onSaved: (bid) => (recording = bid) });

  const save = () => {
    if (!gloss.value.trim()) return gloss.focus();
    const m = link.value.trim() ? parseMediaUrl(link.value) : null;
    let sourceId = activeSourceId;
    if (m && !sourceId) {
      let sid = sourceIdForUrl(m);
      const ex = store.get(`source:${sid}`);
      if (ex && ex.lang !== id) sid = newId();
      sourceId = sid;
      if (!store.has(`source:${sourceId}`)) store.put(`source:${sourceId}`, { id: sourceId, lang: id, type: typeForLink(m), title: m.url, url: m.url, youtubeId: m.kind === 'youtube' ? m.id : null, status: 'using', createdAt: Date.now() });
    }
    const start = tin.value.trim() ? parseTime(tin.value) : m?.t ?? null;
    const end = tout.value.trim() ? parseTime(tout.value) : start != null ? start + 3 : null;
    const curSrc = sourceId ? store.get(`source:${sourceId}`) : null;
    const c = captureFromClip({ id: newId(), lang: id, sourceId, start, end, gloss: gloss.value.trim(), meaning: meaning.value.trim(), note: note.value.trim(), url: m?.url || curSrc?.url || null, recording, now: Date.now() });
    const made = q.saveCapture(store, c, ['sign-recognize', 'sign-produce']);
    toast(['Saved ', h('b', null, c.text), made.length ? ' to practise.' : ' with your signs.']);
    gloss.value = meaning.value = note.value = tin.value = tout.value = '';
    recording = null;
    rec.clear?.();
    gloss.focus();
  };

  setTimeout(mount, 0);
  return {
    el: screen({
      back: { href: pre ? `#/l/${id}/source/${pre.id}` : `#/l/${id}`, label: 'Back' }, tag: l.name, title: 'Save a sign',
      body: [
        h('section', { class: 'card pad stack' }, field('Video', link), libPick, playerBox,
          h('div', { class: 'row wrap' },
            smallButton('Mark in', { onclick: () => mark(tin) }), tin,
            smallButton('Mark out', { onclick: () => mark(tout) }), tout,
            h('button', { type: 'button', class: 'btn-small plain', onclick: () => player && tin.value && player.playClip(parseTime(tin.value), tout.value ? parseTime(tout.value) : parseTime(tin.value) + 3) }, icon('play', 12), ' Check the clip')),
          h('span', { class: 'tiny muted' }, 'Play to the sign, tap Mark in at its start and Mark out at its end. For Instagram, type the time you see.')),
        h('section', { class: 'card pad stack' }, field('Gloss', gloss), field('Meaning', meaning), field('Notes', note),
          h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'You, signing it (stays on this device)'), rec),
          h('span', { class: 'tiny muted' }, 'Automatically creates Sign → meaning and Meaning → sign cards.')),
      ],
      foot: roseButton('Save the sign', { onclick: save }),
    }),
    update: () => {},
    destroy: () => {
      player?.destroy();
      rec.destroy();
    },
  };
}

/* ── The capture link ─────────────────────────────────────────────────────────────────────── */

export function captureLinkView(app, params, query) {
  const { store } = app;
  const ls = q.langs(store);
  if (!ls.length) return { el: screen({ title: 'Palabrista', body: h('div', { class: 'card pad' }, 'Add a language first.', h('p', null, h('a', { href: '#/' }, 'Your languages'))) }) };
  const l = ls.find((x) => x.id === query.lang) || ls[0];
  const m = query.url ? parseMediaUrl(query.url) : null;
  const done = () => {
    const raw = { id: newId(), arrived: true, lang: l.id, heard: query.text || '', word: query.word || '', url: query.url || null, title: query.title || '', createdAt: Date.now() };
    store.put(`capture:${raw.id}`, raw);
    q.fileArrivals(store);
    toast('Saved to your inbox.');
    app.go(`#/l/${l.id}/inbox`);
  };
  return {
    el: screen({
      tag: l.name, title: 'Save this?',
      body: h('section', { class: 'card pad stack' },
        query.text && h('p', { style: { margin: 0, fontSize: '18px' } }, '“', query.text, '”'),
        query.word && h('p', { style: { margin: 0 } }, 'Word: ', h('b', null, query.word)),
        m && h('p', { class: 'small muted', style: { margin: 0 } }, query.title || m.url),
        h('div', { class: 'row wrap' }, ls.map((x) => smallButton(x.name, { class: `btn-small${x.id === l.id ? ' solid' : ''}`, href: `#/capture?${new URLSearchParams({ ...query, lang: x.id })}` })))),
      foot: roseButton('Save to inbox', { onclick: done }),
    }),
  };
}

export { icon };
