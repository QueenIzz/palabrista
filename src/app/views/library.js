// The Library (sources), adding to it, a source's page with its transcript reader, and the Inbox.

import { h, fill, screen, langNav, roseButton, smallButton, sheet, field, input, textarea, icon, toast, plural, toggles, marked, ago, STAGE, copyText } from '../ui.js';
import * as q from '../../data/queries.js';
import { activeTimer } from '../timer.js';
import { newId } from '../../data/keys.js';
import { tokenize, fold } from '../../model/text.js';
import { parseTranscript, formatTime } from '../../model/transcript.js';
import { parseMediaUrl, typeForLink, sourceIdForUrl } from '../../model/media.js';
import { captureFromSegment } from '../../model/capture.js';
import { meaningsPrompt, parseMeanings } from '../../model/claude.js';
import { youtubePlayer } from '../youtube.js';
import { addSheet } from './add.js';

export const TYPES = {
  video: { label: 'Video', ic: 'YT', bg: '#E4F3F7', verb: 'Watch' },
  show: { label: 'Show / TV', ic: 'TV', bg: '#FCE2DA', verb: 'Watch' },
  audio: { label: 'Podcast / audio', ic: 'Pd', bg: '#E4F3F7', verb: 'Listen' },
  book: { label: 'Book', ic: 'Bk', bg: '#F5F6F4', verb: 'Read' },
  article: { label: 'Article / web', ic: 'Ar', bg: '#F5F6F4', verb: 'Read' },
  social: { label: 'Instagram / social', ic: 'IG', bg: '#FCE2DA', verb: 'Watch' },
  class: { label: 'Class / tutor', ic: 'Cl', bg: '#E4F3F7', verb: 'Go' },
  other: { label: 'Other', ic: '·', bg: '#F5F6F4', verb: 'Use' },
};
const STATUS = { using: 'Using', want: 'Want', done: 'Finished' };
const FILTERS = [['using', 'Using'], ['want', 'Want'], ['done', 'Finished'], ['all', 'All'], ['t:watch', 'Watch'], ['t:read', 'Read'], ['t:listen', 'Listen']];
const typeGroup = { watch: ['video', 'show', 'social'], read: ['book', 'article'], listen: ['audio'] };

export function lookupUrl(l, word) {
  const w = encodeURIComponent(word);
  if (l.code === 'es') return `https://www.spanishdict.com/translate/${w}`;
  if (l.signed) return `https://www.signasl.org/sign/${w}`;
  return `https://en.wiktionary.org/wiki/${w}`;
}

// The card kinds she ticked last time, remembered on this device.
const MAKE_KEY = 'palabrista.make';
export const lastMake = (signed) => ({ ...(signed ? { 'sign-recognize': true } : { cloze: true, listen: false, recognize: false, produce: false }), ...JSON.parse(localStorage.getItem(MAKE_KEY + (signed ? '.sign' : '')) || '{}') });
export const rememberMake = (signed, m) => localStorage.setItem(MAKE_KEY + (signed ? '.sign' : ''), JSON.stringify(m));

/* ── Library list ─────────────────────────────────────────────────────────────────────────── */

export function libraryView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const filter = query.f || 'using';
  const all = q.sources(store, id);
  const caps = q.captures(store, id);
  const bySource = new Map();
  for (const c of caps) if (c.sourceId) bySource.set(c.sourceId, [...(bySource.get(c.sourceId) || []), c]);
  const shown = all.filter((s) => (filter === 'all' ? true : filter.startsWith('t:') ? typeGroup[filter.slice(2)].includes(s.type) : (s.status || 'using') === filter));
  const inbox = q.inbox(store, id);

  const list = shown.map((s) => {
    const mined = (bySource.get(s.id) || []).sort((a, b) => b.createdAt - a.createdAt);
    const t = TYPES[s.type] || TYPES.other;
    const hasTranscript = store.has(`transcript:${s.id}`);
    return h('a', { class: 'src', href: `#/l/${id}/source/${s.id}` },
      h('span', { class: 'src-ic', style: { background: t.bg } }, t.ic),
      h('span', { class: 'grow stack', style: { gap: '2px' } },
        h('span', { class: 'row between', style: { gap: '6px' } }, h('b', { class: 'ellipsis' }, s.title), h('span', { class: 'small', style: { flex: 'none' } }, h('b', null, mined.length), ' saved')),
        h('span', { class: 'small muted' }, [t.label, s.progress, STATUS[s.status] && s.status !== 'using' ? STATUS[s.status].toLowerCase() : ''].filter(Boolean).join(' · ')),
        mined[0]?.sentence && h('span', { class: 'small ellipsis', style: { fontStyle: 'italic' } }, `“${mined[0].sentence}”`),
        h('span', { class: 'pill', style: { alignSelf: 'flex-start', marginTop: '2px' } }, hasTranscript ? 'Transcript · tap to save' : s.youtubeId ? 'Video · add a transcript' : 'Quick capture')));
  });

  return {
    el: screen({
      back: { href: `#/l/${id}`, label: 'Today' }, tag: l.name, title: 'Library',
      body: [
        h('div', { class: 'seg' }, FILTERS.map(([k, label]) => h('a', { href: `#/l/${id}/library?f=${k}`, class: `segl${filter === k ? ' on' : ''}` }, label))),
        inbox.length > 0 && h('a', { class: 'inbox-band', href: `#/l/${id}/inbox` },
          h('span', { style: { fontSize: '28px', lineHeight: '28px', fontWeight: 300 } }, inbox.length),
          h('span', { class: 'grow small' }, inbox.length === 1 ? 'capture' : 'captures', ' in your ', h('b', null, 'inbox'), inboxFrom(store, inbox)),
          h('b', null, 'Sort →')),
        inbox.length === 0 && h('a', { class: 'inbox-band', href: `#/l/${id}/inbox`, style: { opacity: 0.85 } },
          h('span', { class: 'grow small' }, h('b', null, 'Inbox'), ' is empty. Words you save from the browser extension, your phone or quick capture land here.'),
          h('b', null, '→')),
        list.length ? h('div', { class: 'stack' }, list) : h('div', { class: 'card pad empty-note muted' },
          all.length ? 'Nothing here with this filter.' : ['Add what you watch, read and listen to. Paste a YouTube link to watch with its transcript and save words as you go.']),
      ],
      foot: roseButton('+ Add to library', { href: `#/l/${id}/library/new` }),
      nav: langNav(id, 'library', () => addSheet(app, l)),
    }),
  };
}

function inboxFrom(store, inbox) {
  const names = [...new Set(inbox.map((c) => (c.sourceId ? store.get(`source:${c.sourceId}`)?.title : null) || (c.via === 'phone' ? 'your phone' : c.via === 'extension' ? 'the browser' : 'quick capture')))].slice(0, 2);
  return names.length ? [', from ', names.join(' and ')] : '';
}

/* ── Add / edit a source ──────────────────────────────────────────────────────────────────── */

export function newSourceView(app, { lang: id, source: sid }) {
  const { store } = app;
  const l = q.lang(store, id);
  const old = sid ? store.get(`source:${sid}`) : null;
  const st = { type: old?.type || (l.signed ? 'video' : 'video'), status: old?.status || 'using' };
  const link = input({ placeholder: 'Paste a link (YouTube, Instagram, podcast, article)…', value: old?.url || '', inputmode: 'url' });
  const title = input({ placeholder: 'Dreaming Spanish · La Navidad', value: old?.title || '' });
  const progress = input({ placeholder: 'S1 E3, p. 112, 18:40…', value: old?.progress || '' });
  const notes = textarea({ placeholder: 'Who recommended it, what level, anything', value: old?.notes || '', style: { minHeight: '70px' } });
  const typeRow = h('div', { class: 'toggles' });
  const statusRow = h('div', { class: 'toggles' });
  const detected = h('span', { class: 'small muted' });
  const drawChoices = () => {
    typeRow.replaceChildren(...Object.entries(TYPES).map(([k, t]) => h('button', { type: 'button', class: `tog${st.type === k ? ' on' : ''}`, onclick: () => { st.type = k; drawChoices(); } }, t.label)));
    statusRow.replaceChildren(...Object.entries(STATUS).map(([k, t]) => h('button', { type: 'button', class: `tog${st.status === k ? ' on' : ''}`, onclick: () => { st.status = k; drawChoices(); } }, t)));
  };
  drawChoices();
  link.addEventListener('input', () => {
    const m = parseMediaUrl(link.value);
    if (!m) return (detected.textContent = '');
    st.type = typeForLink(m);
    detected.textContent = m.kind === 'youtube' ? 'YouTube video: it will play next to its transcript.' : m.kind === 'instagram' ? 'Instagram: save moments by time while you watch on your phone.' : m.kind === 'netflix' ? 'Netflix: use quick capture, or the extension in the browser.' : '';
    drawChoices();
    if (!title.value && m.kind === 'youtube') fetchTitle(m.url).then((t) => t && !title.value && (title.value = t));
  });

  const save = () => {
    const m = link.value.trim() ? parseMediaUrl(link.value) : null;
    if (!title.value.trim() && !m) return title.focus();
    const newSid = old?.id || (m ? sourceIdForUrl(m) : newId());
    const existing = store.get(`source:${newSid}`);
    store.put(`source:${newSid}`, {
      ...(existing || {}), ...(old || {}),
      id: newSid, lang: id, type: st.type, status: st.status,
      title: title.value.trim() || m.url, url: m?.url || '', youtubeId: m?.kind === 'youtube' ? m.id : null,
      progress: progress.value.trim(), notes: notes.value.trim(),
      createdAt: old?.createdAt || existing?.createdAt || Date.now(), touchedAt: Date.now(),
    });
    app.go(`#/l/${id}/source/${newSid}`);
  };

  return {
    el: screen({
      back: { href: old ? `#/l/${id}/source/${old.id}` : `#/l/${id}/library`, label: old ? 'Back' : 'Library' }, tag: l.name, title: old ? 'Edit' : 'Add to library',
      body: h('section', { class: 'card pad stack' },
        field('Link', link), detected,
        field('Title', title),
        h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'What is it'), typeRow),
        h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'Status'), statusRow),
        field('Where you are', progress),
        field('Notes', notes),
        old && h('button', {
          class: 'btn-link small', style: { color: 'var(--muted)', alignSelf: 'flex-start' },
          onclick: () => {
            if (!confirm(`Delete “${old.title}” from your Library? Words you saved from it stay, with their sentences.`)) return;
            store.remove(`source:${old.id}`);
            store.remove(`transcript:${old.id}`);
            app.go(`#/l/${id}/library`);
          },
        }, 'Delete from Library')),
      foot: roseButton(old ? 'Save' : 'Add it', { onclick: save }),
    }),
  };
}

async function fetchTitle(url) {
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
    return r.ok ? (await r.json()).title : null;
  } catch {
    return null;
  }
}

/* ── A source: player + transcript reader ─────────────────────────────────────────────────── */

export function sourceView(app, { lang: id, source: sid }) {
  const { store } = app;
  const l = q.lang(store, id);
  const src = store.get(`source:${sid}`);
  if (!src) return { el: screen({ back: { href: `#/l/${id}/library`, label: 'Library' }, body: h('div', { class: 'card pad' }, 'This item is not in your Library any more.') }) };

  let player = null;
  let follow = true;
  let nowIdx = -1;
  let picked = null; // { seg, start, end }
  const playerBox = h('div', { class: 'player' });
  const transcriptBox = h('div');
  const savedBox = h('div', { class: 'stack' });
  const rateBtn = smallButton('1×', { class: 'btn-small plain' });
  let rate = 1;
  rateBtn.onclick = () => {
    rate = rate === 1 ? 0.75 : rate === 0.75 ? 0.5 : 1;
    rateBtn.textContent = `${rate}×`;
    player?.setRate(rate);
  };

  const transcript = () => store.get(`transcript:${sid}`);

  function onTime(t) {
    const segs = transcript()?.segments;
    if (!segs) return;
    let i = -1;
    for (let k = 0; k < segs.length; k++) if (segs[k].t != null && segs[k].t <= t + 0.15) i = k;
    if (i === nowIdx) return;
    transcriptBox.querySelector('.line.now')?.classList.remove('now');
    nowIdx = i;
    const el = transcriptBox.querySelector(`[data-i="${i}"]`);
    el?.classList.add('now');
    if (follow && el && !document.querySelector('.sheet-wrap')) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function drawTranscript() {
    const tr = transcript();
    if (!tr?.segments?.length) {
      transcriptBox.replaceChildren(addTranscriptCard(app, l, src));
      return;
    }
    const lem = q.lemmatizer(store, id);
    const stages = q.stageMap(store, id);
    const stageOfTok = (w) => stages.get(lem(w)) ?? 0;
    const lines = tr.segments.map((seg, i) => {
      const toks = tokenize(seg.text);
      const out = [];
      let pos = 0;
      const fresh = new Set();
      for (const [k, t] of toks.entries()) {
        if (t.start > pos) out.push(seg.text.slice(pos, t.start));
        const name = k > 0 && isName(t.text, seg.text, t.start);
        const st = name && stageOfTok(t.text) === 0 ? 4 : stageOfTok(t.text);
        if (st === 0) fresh.add(lem(t.text));
        const isPicked = picked && picked.seg === i && t.start >= picked.start && t.end <= picked.end;
        // A star on words she's studying (Seen to Recall): a tap adds this line to where she met it.
        const star = !name && st >= 1 && st <= 3;
        out.push(h('button', { class: `tok s${st}${star ? ' star' : ''}${isPicked ? ' picked' : ''}`, title: star ? `You're learning this one: tap to add this line to where you met it` : null, onclick: () => pick(i, t.start, t.end) }, t.text));
        pos = t.end;
      }
      if (pos < seg.text.length) out.push(seg.text.slice(pos));
      return h('div', { class: `line${i === nowIdx ? ' now' : ''}`, 'data-i': i },
        seg.t != null ? h('button', { class: 'line-t', title: 'Play from here', onclick: () => player?.seek(seg.t) }, formatTime(seg.t)) : null,
        h('div', { class: 'line-x' }, out, fresh.size === 1 && h('span', { class: 'pill dark', style: { marginLeft: '6px' }, title: 'Exactly one new word: the easiest kind of line to learn from' }, '1 new')));
    });
    const newCount = newLemmas(tr, lem, stageOfTok).length;
    transcriptBox.replaceChildren(h('section', { class: 'transcript' },
      h('div', { class: 'row between', style: { padding: '0 4px 6px' } }, h('h2', { style: { fontSize: '17px' } }, 'Transcript'), h('span', { class: 'tiny muted' }, 'tap any word to save it')),
      lines,
      h('div', { class: 'legend' },
        h('span', null, h('b', { class: 'tok s0', style: { padding: 0 } }, 'new')),
        h('span', null, h('span', { style: { background: STAGE[1].bg, borderRadius: '4px', padding: '0 4px', color: 'var(--ink)' } }, 'seen')),
        h('span', null, h('span', { class: 'tok s2', style: { padding: 0 } }, 'recognize')),
        h('span', null, h('span', { class: 'tok star', style: { padding: 0 } }, 'learning'), ' (tap to keep the line)'),
        h('span', { style: { color: 'var(--ink)' } }, 'plain = you know it')),
      h('div', { class: 'row wrap', style: { padding: '8px 4px 0' } },
        newCount > 0 && smallButton(`Mark the ${newCount} new as known`, { class: 'btn-small plain', onclick: () => markRestKnown(app, l, tr, lem, stageOfTok) }),
        smallButton('Replace transcript', { class: 'btn-small plain', onclick: () => { store.remove(`transcript:${sid}`); } }))));
  }

  function drawSaved() {
    const caps = q.captures(store, id).filter((c) => c.sourceId === sid).sort((a, b) => (a.t ?? a.createdAt) - (b.t ?? b.createdAt));
    fill(savedBox, caps.length ? h('section', { class: 'card pad stack' },
      h('h2', { style: { fontSize: '17px' } }, `Saved from this · ${caps.length}`),
      caps.map((c) => h('a', { class: 'word-row', href: `#/l/${id}/word/${encodeURIComponent(c.lemma)}` },
        h('b', { style: { flex: 'none' } }, c.text || c.lemma),
        h('span', { class: 'small muted grow ellipsis' }, c.sentence ? marked(c.sentence, c.span) : c.meaning),
        c.t != null && h('span', { class: 'tiny muted', style: { flex: 'none' } }, formatTime(c.t)),
        c.inbox && h('span', { class: 'pill', style: { background: 'var(--rose-soft)' } }, 'inbox')))) : null);
  }

  function pick(seg, start, end) {
    const segs = transcript().segments;
    picked = { seg, start, end };
    drawTranscript();
    if (segs[seg].t != null && player) player.pause();
    captureSheet(app, l, src, segs, picked, {
      onChange: (p) => {
        picked = p;
        drawTranscript();
      },
      onClose: () => {
        picked = null;
        drawTranscript();
        drawSaved();
      },
      replay: (from, to) => player?.playClip(from, to),
    });
  }

  if (src.youtubeId) player = youtubePlayer(playerBox, src.youtubeId, { onTime });
  // Time here logs itself: watching while the video plays, reading while she's active on a text.
  const clock = activeTimer(src.youtubeId ? () => !!player?.playing() : undefined);

  const header = h('div', { class: 'stack s' },
    src.youtubeId ? [playerBox, h('div', { class: 'player-bar' },
      smallButton('▶︎ / ❚❚', { class: 'btn-small plain', onclick: () => player?.toggle() }),
      smallButton('↺ 5 s', { class: 'btn-small plain', onclick: () => player?.seek(Math.max(0, player.time() - 5)) }),
      rateBtn,
      h('label', { class: 'row small', style: { gap: '6px', marginLeft: 'auto' } }, h('input', { type: 'checkbox', checked: true, onchange: (e) => (follow = e.target.checked) }), 'Follow along'))]
      : h('div', { class: 'card pad-s stack s' },
        h('div', { class: 'row between' },
          h('span', { class: 'small muted' }, [TYPES[src.type]?.label, src.progress].filter(Boolean).join(' · ')),
          src.url && h('a', { class: 'small', href: src.url, target: '_blank', rel: 'noopener', style: { fontWeight: 700 } }, 'Open ↗')),
        h('div', { class: 'row wrap' },
          !l.signed && smallButton('Quick capture', { href: `#/l/${id}/quick?source=${sid}` }),
          (l.signed || src.type === 'social' || src.youtubeId) && smallButton('Save a sign', { href: `#/l/${id}/sign?source=${sid}` }),
          smallButton('Log time', { href: `#/l/${id}/time?new=1&source=${sid}` }))));

  const layout = h('div', { class: 'reader-grid' }, h('div', { class: 'sticky stack' }, header, src.youtubeId && h('div', { class: 'row wrap' },
    !l.signed && smallButton('Quick capture', { href: `#/l/${id}/quick?source=${sid}` }),
    smallButton('Save a sign', { href: `#/l/${id}/sign?source=${sid}` }),
    smallButton('Log time', { href: `#/l/${id}/time?new=1&source=${sid}` })), savedBox), transcriptBox);

  drawTranscript();
  drawSaved();
  return {
    el: screen({
      wide: true,
      back: { href: `#/l/${id}/library`, label: 'Library' },
      tag: src.title,
      right: h('a', { class: 'round glass', href: `#/l/${id}/library/edit/${sid}`, 'aria-label': 'Edit' }, '⋯'),
      body: layout,
    }),
    update() {
      if (!store.has(`source:${sid}`)) return app.rerender();
      drawTranscript();
      drawSaved();
    },
    destroy: () => {
      q.logAutoTime(store, id, src.youtubeId || ['show', 'video', 'podcast'].includes(src.type) ? 'Watching' : 'Reading', clock.stop(), { sourceId: sid });
      player?.destroy();
    },
  };
}

function addTranscriptCard(app, l, src) {
  const text = textarea({ placeholder: src.youtubeId ? 'On YouTube: ⋯ under the video → Show transcript → select it all → copy → paste here.' : 'Paste a transcript, subtitles (.srt / .vtt), or the text of an article or page.', style: { minHeight: '160px' } });
  const file = h('input', { type: 'file', accept: '.srt,.vtt,.txt,text/plain', hidden: true, onchange: async (e) => { text.value = await e.target.files[0].text(); } });
  const save = () => {
    const parsed = parseTranscript(text.value);
    if (!parsed.segments.length) return toast('No lines found in that. Paste the transcript text itself.');
    app.store.put(`transcript:${src.id}`, { sourceId: src.id, format: parsed.format, segments: parsed.segments, addedAt: Date.now() });
    toast(`${parsed.segments.length} lines${parsed.format === 'text' ? '' : ' with times'}. Tap any word to save it.`);
  };
  return h('section', { class: 'card pad stack' },
    h('h2', null, 'Add the words'),
    h('p', { class: 'small muted', style: { margin: 0 } }, src.youtubeId ? 'With the transcript here, the line being said lights up as the video plays, and any word you tap is saved with its sentence and its moment.' : 'Paste the text and every word becomes tappable, tinted by how well you know it.'),
    text,
    h('div', { class: 'row wrap' }, roseButton('Use this text', { style: { width: 'auto', flexGrow: 1 }, onclick: save }), h('label', { class: 'btn-small' }, 'Load a file', file)));
}

/** A capitalized word that doesn't start a sentence: a name (Puebla, María). Not counted as new. */
function isName(word, text, start) {
  if (word[0] === word[0].toLocaleLowerCase()) return false;
  const before = text.slice(0, start).trimEnd();
  return before.length > 0 && !/[.!?…¿¡:"«“—-]$/.test(before);
}

const newLemmas = (tr, lem, stageOfTok) => [...new Set(tr.segments.flatMap((s) => tokenize(s.text).filter((t, k) => stageOfTok(t.text) === 0 && !(k > 0 && isName(t.text, s.text, t.start))).map((t) => lem(t.text))))];

function markRestKnown(app, l, tr, lem, stageOfTok) {
  const fresh = newLemmas(tr, lem, stageOfTok);
  if (!confirm(`Mark ${plural(fresh.length, 'word')} you haven't saved as known?\n\nDo this once you've saved the ones you didn't know: it tells Palabrista the rest are words you have, so new words stand out next time.`)) return;
  for (const w of fresh) q.markKnown(app.store, l.id, w);
  toast(`${plural(fresh.length, 'word')} marked as known.`);
}

/* ── The capture sheet ────────────────────────────────────────────────────────────────────── */

export function captureSheet(app, l, src, segs, picked, { onChange, onClose, replay }) {
  const { store } = app;
  const lem = q.lemmatizer(store, l.id);
  const seg = segs[picked.seg];
  const toks = tokenize(seg.text);
  let a = picked.start;
  let b = picked.end;
  const tapped = () => seg.text.slice(a, b);
  const suggest = () => (toks.filter((t) => t.start >= a && t.end <= b).length === 1 ? lem(tapped()) : fold(tapped()));
  const lemma = input({ value: suggest(), 'aria-label': 'Filed as' });
  const word = () => store.get(`word:${l.id}:${fold(lemma.value)}`);
  const meaning = input({ value: word()?.meaning || '', placeholder: 'optional, add it later or ask Claude in a batch' });
  const make = lastMake(l.signed);
  const hasTime = seg.t != null && !!src.youtubeId;
  if (!hasTime) make.listen = false;
  const info = h('div', { class: 'small muted' });
  const ctx = h('div', { class: 'ctx' });
  const lookup = h('a', { target: '_blank', rel: 'noopener', style: { fontWeight: 700 } }, 'look it up ↗');

  const drawCtx = () => {
    const w = word();
    const stage = w ? q.stageMap(store, l.id).get(w.lemma) ?? 1 : 0;
    fill(info, 'you tapped “', tapped(), '” · ', h('b', { style: { color: 'var(--ink)' } }, w ? STAGE[stage].name : 'New'), w?.meaning ? ` · ${w.meaning}` : '');
    const before = segs[picked.seg - 1]?.text || '';
    const after = segs[picked.seg + 1]?.text || '';
    fill(ctx,
      before && h('span', { class: 'tiny muted' }, before),
      h('span', null, seg.text.slice(0, a), h('b', { class: 'hl' }, tapped()), seg.text.slice(b)),
      after && h('span', { class: 'tiny muted' }, after),
      hasTime && h('button', { class: 'btn-link tiny', style: { alignSelf: 'flex-start', textDecoration: 'none' }, onclick: () => replay(seg.t, seg.end ?? seg.t + 4) }, `${formatTime(seg.t)} · ▶ replay this line`));
    lookup.href = lookupUrl(l, lemma.value || tapped());
  };
  const grow = (dir) => {
    if (dir > 0) {
      const next = toks.find((t) => t.start >= b);
      if (next) b = next.end;
    } else {
      const prev = [...toks].reverse().find((t) => t.end <= a);
      if (prev) a = prev.start;
    }
    lemma.value = suggest();
    onChange({ seg: picked.seg, start: a, end: b });
    drawCtx();
  };
  lemma.addEventListener('input', drawCtx);

  const kinds = l.signed
    ? [['sign-recognize', 'Sign → meaning'], ['sign-produce', 'Meaning → sign']]
    : [['cloze', 'Fill-in'], ['listen', 'Listening', !hasTime], ['recognize', 'Word → meaning'], ['produce', 'Meaning → word']];

  // A word she's already learning: one tap keeps this line with it, no new cards.
  const keepLine = () => {
    const capture = captureFromSegment({ id: newId(), lang: l.id, sourceId: src.id, segments: segs, segIndex: picked.seg, start: a, end: b, lemma: lemma.value.trim() || tapped(), meaning: '', url: src.url || null, now: Date.now() });
    if (src.type === 'book' && src.progress) capture.page = src.progress;
    q.saveCapture(store, capture, []);
    store.update(`capture:${capture.id}`, (c) => ({ ...c, inbox: false }));
    s.close();
    toast(['Added this line to ', h('b', null, capture.lemma), '.']);
  };
  const known = word();
  const lineSaved = known && q.captures(store, l.id).some((c) => c.lemma === known.lemma && c.sourceId === src.id && c.sentence && c.sentence.includes(seg.text.trim().slice(0, 40)));

  const save = () => {
    const capture = captureFromSegment({ id: newId(), lang: l.id, sourceId: src.id, segments: segs, segIndex: picked.seg, start: a, end: b, lemma: lemma.value.trim() || tapped(), meaning: meaning.value.trim(), url: src.url || null, now: Date.now() });
    if (src.type === 'book' && src.progress) capture.page = src.progress;
    rememberMake(l.signed, make);
    const chosen = kinds.filter(([k, , off]) => make[k] && !off).map(([k]) => k);
    const made = q.saveCapture(store, capture, chosen, { suggested: suggest() });
    if (!chosen.length) store.update(`capture:${capture.id}`, (c) => ({ ...c, inbox: true }));
    s.close();
    toast(['Saved ', h('b', null, capture.lemma), ' with its sentence', capture.t != null ? ` at ${formatTime(capture.t)}` : '', '. ', made.length ? h('b', null, plural(made.length, 'card')) : 'In your inbox', made.length ? ' made.' : ' to sort.']);
  };

  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' },
      h('div', { class: 'grow stack', style: { gap: '2px' } },
        h('label', { class: 'field-l', style: { fontSize: '12px', color: 'var(--muted)' } }, 'Filed as'),
        Object.assign(lemma, { className: 'inp', style: 'font-size:26px;font-weight:800;letter-spacing:-.03em;height:48px;background:transparent;padding:0' }),
        info),
      h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    ctx,
    h('div', { class: 'row wrap', style: { gap: '6px' } },
      smallButton('← add word before', { class: 'btn-small plain', onclick: () => grow(-1) }),
      smallButton('add word after →', { class: 'btn-small plain', onclick: () => grow(1) })),
    h('label', { class: 'field' }, h('span', { class: 'field-l' }, 'Meaning (yours, or ', lookup, ')'), meaning),
    h('div', { class: 'row wrap', style: { gap: '6px' } }, h('span', { class: 'tiny muted' }, 'Make:'), toggles(kinds, make)),
    known && !lineSaved && roseButton(`Add this line to “${known.lemma}”`, { onclick: keepLine }),
    known && lineSaved && h('p', { class: 'small muted', style: { margin: 0 } }, 'This line is already saved with ', h('b', null, known.lemma), '.'),
    roseButton(known ? 'Save with cards' : 'Save with its sentence', { onclick: save }),
    // Same size and weight as Save: marking a word known is just as common an answer.
    roseButton('I already know this one', {
      style: { background: 'var(--slate)', color: '#fff', boxShadow: 'none' },
      onclick: () => {
        q.markKnown(store, l.id, lemma.value.trim() || tapped());
        s.close();
        toast(['Marked ', h('b', null, lemma.value), ' as known.']);
      },
    })), { label: 'Save this word', onClose });
  drawCtx();
}

/* ── Inbox ────────────────────────────────────────────────────────────────────────────────── */

export function inboxView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const items = q.inbox(store, id);
  const kinds = l.signed ? [['sign-recognize', 'Sign → meaning'], ['sign-produce', 'Meaning → sign']] : [['cloze', 'Fill-in'], ['recognize', 'Word → meaning'], ['produce', 'Meaning → word']];
  const make = lastMake(l.signed);

  const row = (c) => {
    const src = c.sourceId ? store.get(`source:${c.sourceId}`) : null;
    const meaning = input({ value: c.meaning || '', placeholder: 'meaning', onchange: (e) => store.update(`capture:${c.id}`, (x) => ({ ...x, meaning: e.target.value.trim() })) });
    const lemma = input({ value: c.lemma || '', placeholder: 'filed as', style: { fontWeight: 700 }, onchange: (e) => store.update(`capture:${c.id}`, (x) => ({ ...x, lemma: fold(e.target.value) })) });
    const sentence = c.sentence && c.span ? marked(c.sentence, c.span) : c.sentence;
    return h('section', { class: 'card pad-s stack s' },
      h('div', { class: 'row between' },
        h('span', { class: 'tiny muted ellipsis' }, [src?.title || (c.via === 'phone' ? 'From your phone' : c.via === 'extension' ? 'From the browser' : 'Quick capture'), c.t != null ? formatTime(c.t) : '', ago(c.createdAt)].filter(Boolean).join(' · ')),
        h('button', { class: 'x', style: { width: '32px', height: '32px' }, 'aria-label': 'Delete', onclick: () => { store.remove(`capture:${c.id}`); } }, icon('trash', 15))),
      sentence && h('div', null, sentence),
      c.unsure && h('span', { class: 'tiny', style: { color: 'var(--rose-ink)' } }, 'Spelling not checked: fix it before making cards.'),
      c.note && h('div', { class: 'small muted' }, c.note),
      h('div', { class: 'grid2', style: { gap: '8px' } }, lemma, meaning),
      h('div', { class: 'row wrap', style: { gap: '6px' } },
        smallButton('Make cards', {
          class: 'btn-small solid',
          onclick: () => {
            const cap = { ...store.get(`capture:${c.id}`), unsure: false };
            const chosen = kinds.filter(([k]) => make[k]).map(([k]) => k);
            const made = q.saveCapture(store, { ...cap, inbox: false }, chosen);
            toast(made.length ? `${plural(made.length, 'card')} made for ${cap.lemma}.` : `Filed ${cap.lemma}.`);
          },
        }),
        src && smallButton('Open source', { class: 'btn-small plain', href: `#/l/${id}/source/${src.id}` }),
        smallButton('Look up ↗', { class: 'btn-small plain', href: lookupUrl(l, c.lemma || c.text), target: '_blank', rel: 'noopener' })));
  };

  const needMeaning = items.filter((c) => !c.meaning);
  return {
    el: screen({
      back: { href: `#/l/${id}/library`, label: 'Library' }, tag: l.name, title: 'Inbox',
      body: items.length ? [
        h('div', { class: 'card pad-s stack s' },
          h('div', { class: 'row wrap', style: { gap: '6px' } }, h('span', { class: 'tiny muted' }, 'Make:'), toggles(kinds, make, () => rememberMake(l.signed, make))),
          needMeaning.length > 0 && h('div', { class: 'row wrap' },
            smallButton(`Ask Claude for ${plural(Math.min(40, needMeaning.length), 'meaning')}`, { onclick: () => claudeMeanings(app, l, needMeaning.slice(0, 40)) }))),
        h('div', { class: 'stack' }, items.map(row)),
      ] : h('div', { class: 'card pad empty-note muted stack s' },
        h('span', null, 'Nothing to sort. Quick captures, and words from your phone or the browser, land here.'),
        app.cloud?.user?.()
          ? h('span', { class: 'small' }, 'Sent something from the browser and it isn’t here? ', h('button', { class: 'btn-link small', onclick: () => app.cloud.syncNow().then(() => app.rerender()) }, 'Check now'), '.')
          : h('span', { class: 'small' }, 'Words from the browser and your phone wait in your account until you sign in here: ', h('a', { href: '#/settings' }, 'Settings → Sign in'), '.')),
      foot: items.length > 0 && roseButton(`Make cards for all ${items.length}`, {
        onclick: () => {
          const chosen = kinds.filter(([k]) => make[k]).map(([k]) => k);
          let n = 0;
          for (const c of q.inbox(store, id)) n += q.saveCapture(store, { ...c, inbox: false, unsure: false }, chosen).length;
          toast(`${plural(n, 'card')} made.`);
        },
      }),
    }),
  };
}

/** Copy a meanings prompt for Claude, then read the pasted reply back into the captures. */
export function claudeMeanings(app, l, caps) {
  const prompt = meaningsPrompt(caps, l.code === 'es' ? 'Spanish' : l.name);
  const reply = textarea({ placeholder: "Paste Claude's reply here", style: { minHeight: '140px' } });
  const out = h('p', { class: 'small', style: { margin: 0 } });
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, 'Meanings from Claude'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    h('p', { class: 'small muted', style: { margin: 0 } }, `1. Copy the prompt (${plural(caps.length, 'word')}, each with its sentence). 2. Paste it into Claude. 3. Paste the reply below.`),
    smallButton('Copy the prompt', { class: 'btn-small solid', onclick: async () => toast((await copyText(prompt)) ? 'Copied. Paste it into Claude.' : 'Copy failed.') }),
    reply, out,
    roseButton('Fill them in', {
      onclick: () => {
        const got = parseMeanings(reply.value, caps.length);
        if (!got.length) return (out.textContent = "Couldn't find the meanings in that. Paste Claude's whole reply.");
        for (const g of got) {
          const c = caps[g.index];
          app.store.update(`capture:${c.id}`, (x) => x && { ...x, meaning: g.meaning, lemma: g.lemma ? fold(g.lemma) : x.lemma, note: [x.note, g.note].filter(Boolean).join(' · ') });
          if (g.lemma && fold(g.lemma) !== c.lemma && !/\s/.test(c.text)) app.store.put(`lemmafix:${l.id}:${fold(c.text)}`, { lang: l.id, form: fold(c.text), lemma: fold(g.lemma) });
          if (g.pos) q.ensureWord(app.store, l.id, g.lemma || c.lemma, { meaning: g.meaning, pos: g.pos });
        }
        s.close();
        toast(`Filled ${plural(got.length, 'meaning')}.`);
      },
    })), { label: 'Meanings from Claude' });
}
