// The Library (sources), adding to it, a source's page with its transcript reader, and the Inbox.

import { h, undoToast, fitText, fill, screen, langNav, roseButton, smallButton, sheet, field, input, textarea, icon, toast, plural, toggles, marked, ago, STAGE, copyText } from '../ui.js';
import * as q from '../../data/queries.js';
import { activeTimer, activeWithin, timeCarry, sourceTimer, startSourceTimer, stopSourceTimer } from '../timer.js';
import { newId } from '../../data/keys.js';
import { tokenize, fold, findPhrases, suggestIdiom, sentenceAround } from '../../model/text.js';
import { parseTranscript, formatTime, fromChapters, isPlaceNote, placeStart, placeNote, activeSegmentIndex, followScrollTop } from '../../model/transcript.js';
import { parseMediaUrl, typeForLink, sourceIdForUrl } from '../../model/media.js';
import { captureFromSegment, clozeParts, defaultPracticeKinds } from '../../model/capture.js';
import { meaningsPrompt, parseMeanings } from '../../model/claude.js';
import { youtubePlayer } from '../youtube.js';
import { discoverFor } from '../../data/discover.js';
import { readerView } from './reader.js';
import { readBookFile, splitParagraphs } from '../books.js';
import * as feel from '../feel.js';

export const TYPES = {
  video: { label: 'Video', ic: 'YT', bg: '#E4F3F7', verb: 'Watch' },
  show: { label: 'Show / TV', ic: 'TV', bg: '#FCE2DA', verb: 'Watch' },
  audio: { label: 'Podcast / audio', ic: 'Pd', bg: '#E4F3F7', verb: 'Listen' },
  book: { label: 'Book', ic: 'Bk', bg: '#F5F6F4', verb: 'Read' },
  story: { label: 'Story', ic: 'St', bg: '#F5F6F4', verb: 'Read' },
  article: { label: 'Article / web', ic: 'Ar', bg: '#F5F6F4', verb: 'Read' },
  social: { label: 'Instagram / social', ic: 'IG', bg: '#FCE2DA', verb: 'Watch' },
  class: { label: 'Class / tutor', ic: 'Cl', bg: '#E4F3F7', verb: 'Go' },
  other: { label: 'Other', ic: '·', bg: '#F5F6F4', verb: 'Use' },
};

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

/** The ways to practise a word, as [kind, name, what it is, off?]. `sentence`: there's a line to blank out. */
export const WAYS = {
  cloze: ['cloze', 'Fill-in', 'The sentence with this word blanked out'],
  recognize: ['recognize', 'Word → meaning', 'See the word, say what it means'],
  produce: ['produce', 'Meaning → word', 'See the meaning, say the word'],
  'sign-recognize': ['sign-recognize', 'Sign → meaning', 'See the sign, say what it means'],
  'sign-produce': ['sign-produce', 'Meaning → sign', 'See the meaning, make the sign'],
};
/** "How to practise it": one ticked row per way (the save sheet's look). `make` is { kind: bool }. */
export function practiseRows(kinds, make, onChange, label = 'How to practise it') {
  return h('div', { class: 'stack s' },
    h('span', { class: 'field-l' }, label),
    kinds.map(([k, name, sub, off]) => h('label', { class: `sv-way${off ? ' off' : ''}` },
      h('input', { type: 'checkbox', class: 'tick', checked: (make[k] && !off) || null, disabled: off || null, onchange: (e) => { make[k] = e.target.checked; onChange?.(); } }),
      h('span', { class: 'stack', style: { gap: '0' } }, h('b', null, name), h('span', { class: 'tiny muted' }, sub)))));
}

/* ── Library list ─────────────────────────────────────────────────────────────────────────── */

const STATUS = { using: 'Now', want: 'Want', done: 'Finished' };
// "Now" said by type: Watching now, Reading now, Listening now.
const nowLabel = (type) => ({ Watch: 'Watching now', Read: 'Reading now', Listen: 'Listening now' })[(TYPES[type] || TYPES.other).verb] || 'Doing now';
const typeGroup = { watch: ['video', 'show', 'social', 'class'], read: ['book', 'story', 'article'], listen: ['audio'] };
const TYPE_ICON = { video: 'yt', show: 'tv', audio: 'pod', book: 'book', story: 'book', article: 'article', social: 'yt', class: 'tv', other: 'article' };
const TYPE_TINT = { video: '#E4F3F7', show: '#FCE2DA', audio: '#E4F3F7', book: '#F1EEE6', story: '#F1EEE6', article: '#F5F6F4', social: '#FCE2DA', class: '#E4F3F7', other: '#F5F6F4' };
const SHORT = { video: 'YouTube', show: 'Show', audio: 'Podcast', book: 'Book', story: 'Story', article: 'Article', social: 'Social', class: 'Class', other: 'Other' };

/** How far along, as 0–1, when the progress note says "18:40 of 42:00", "p. 38 of 96" or "14 of 25 min". */
export function progressPart(s) {
  if (s.status === 'done') return 1;
  const m = String(s.progress || '').match(/([\d:.]+)\s*(?:\/|of|de)\s*([\d:.]+)/i);
  if (!m) return null;
  const n = (x) => x.split(':').reduce((a, b) => a * 60 + Number(b), 0);
  const a = n(m[1]);
  const b = n(m[2]);
  return b > 0 && a <= b ? a / b : null;
}

export function libraryView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const f = query.f || 'using';
  const t = typeGroup[query.t] ? query.t : '';
  const sort = query.sort || 'opened';
  const all = q.sources(store, id);
  const caps = q.captures(store, id);
  const stages = q.stageMap(store, id);
  const bySource = new Map();
  for (const c of caps) if (c.sourceId) bySource.set(c.sourceId, [...(bySource.get(c.sourceId) || []), c]);
  const savedOf = (s) => (bySource.get(s.id) || []).sort((a, b) => b.createdAt - a.createdAt);
  // Lines with a word she's learning (Seen to Recall): the starred ones in the transcript.
  const starsOf = (s) => new Set(savedOf(s).filter((c) => c.sentence && (stages.get(c.lemma) ?? 0) >= 1 && (stages.get(c.lemma) ?? 0) <= 3).map((c) => c.sentence)).size;
  const opened = (s) => s.touchedAt || s.createdAt || 0;
  const going = all.filter((s) => (s.status || 'using') === 'using');
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const thisMonth = caps.filter((c) => c.sourceId && c.createdAt >= monthStart).length;
  const hero = f === 'using' && !t ? [...going].sort((a, b) => opened(b) - opened(a))[0] || null : null;
  const href = (patch) => `#/l/${id}/library?${new URLSearchParams(Object.entries({ f, t, sort, ...patch }).filter(([, v]) => v))}`;
  const shown = all.filter((s) => (f === 'all' || (s.status || 'using') === f) && (!t || typeGroup[t].includes(s.type)) && s !== hero)
    .sort({ opened: (a, b) => opened(b) - opened(a), saved: (a, b) => savedOf(b).length - savedOf(a).length, az: (a, b) => a.title.localeCompare(b.title) }[sort] || ((a, b) => opened(b) - opened(a)));
  const inbox = q.inbox(store, id);
  const wide = matchMedia('(min-width: 900px)').matches;

  const tile = (s, big) => h('div', { class: `lib-tile${big ? ' big' : ''}`, style: { background: TYPE_TINT[s.type] || TYPE_TINT.other } },
    big ? h('span', { class: 'eyebrow', style: { color: 'var(--rose-ink)' } }, 'Continue') : icon(TYPE_ICON[s.type] || 'article', 22),
    big ? h('span', { class: 'row', style: { gap: '10px' } }, h('span', { class: 'lib-play' }, icon('play', 16)), s.progress && h('b', { class: 'lib-at' }, String(s.progress)))
      : h('span', { class: 'tiny', style: { fontWeight: 700, marginLeft: 'auto', alignSelf: 'flex-end' } }, SHORT[s.type] || ''));
  const bar = (s) => { const p = progressPart(s); return p != null && h('div', { class: `lib-bar${s.status === 'done' ? ' done' : ''}` }, h('div', { style: { width: `${Math.round(p * 100)}%` } })); };
  const savedLine = (s) => { const n = savedOf(s).length; const st = starsOf(s); return n ? h('span', { class: 'small' }, h('b', null, `${n} saved`), st ? [' · ', h('span', { class: 'star-n' }, `★ ${st}`)] : '') : h('b', { class: 'small' }, 'Nothing saved yet'); };
  const sub = (s) => [s.type === 'video' ? (s.level || '') : SHORT[s.type], s.status === 'done' ? 'finished' : s.status === 'want' ? `Want to ${(TYPES[s.type] || TYPES.other).verb.toLowerCase()}` : s.progress].filter(Boolean).join(' · ');

  const card = (s) => {
    const last = savedOf(s).find((c) => c.sentence);
    return h('a', { class: 'lib-card', href: `#/l/${id}/source/${s.id}` }, tile(s),
      h('b', { class: 'lib-title' }, s.title), h('span', { class: 'small muted' }, sub(s) || ' '), bar(s), savedLine(s),
      last ? h('span', { class: 'small muted lib-quote' }, `“${last.sentence}”`) : !savedOf(s).length && h('span', { class: 'small muted' }, s.youtubeId ? 'Add a transcript to tap words as you watch.' : 'Add its link to watch it here with a transcript.'));
  };
  const row = (s) => h('a', { class: 'lib-row', href: `#/l/${id}/source/${s.id}` },
    h('span', { class: 'lib-ic', style: { background: TYPE_TINT[s.type] || TYPE_TINT.other } }, icon(TYPE_ICON[s.type] || 'article', 20)),
    h('span', { class: 'grow stack', style: { gap: '2px', minWidth: 0 } }, h('b', { class: 'ellipsis' }, s.title), h('span', { class: 'small muted ellipsis' }, sub(s)), savedLine(s), bar(s)));

  const heroCard = hero && (() => {
    const saved = savedOf(hero);
    const words = [...new Set(saved.map((c) => c.lemma))];
    const verb = (TYPES[hero.type] || TYPES.other).verb;
    return h('a', { class: 'card lib-hero', href: `#/l/${id}/source/${hero.id}` }, tile(hero, true),
      h('div', { class: 'stack', style: { gap: '8px', minWidth: 0, flex: 1 } },
        h('span', { class: 'small muted' }, [SHORT[hero.type], hero.touchedAt ? `you left off ${ago(hero.touchedAt)}` : ''].filter(Boolean).join(' · ')),
        h('b', { class: 'lib-hero-title' }, hero.title),
        bar(hero),
        h('span', { class: 'small' }, h('b', null, plural(words.length, 'word')), ' saved', starsOf(hero) ? [' · ', h('span', { class: 'star-n' }, `★ ${plural(starsOf(hero), 'line')}`), ' with words you’re learning'] : ''),
        wide && words.length > 0 && h('div', { class: 'chips' }, words.slice(0, 3).map((w) => h('span', { class: 'chip-p' }, w)), words.length > 3 && h('span', { class: 'small muted' }, `+${words.length - 3}`))),
      wide && h('b', { class: 'lib-go' }, `${{ Watch: 'Keep watching', Listen: 'Keep listening', Read: 'Keep reading' }[verb] || 'Keep going'} →`));
  })();

  const inboxCard = h('a', { class: 'lib-inbox', href: `#/l/${id}/inbox` },
    h('span', { class: 'lib-ic', style: { background: 'var(--sky3)' } }, icon('inbox', 20)),
    h('span', { class: 'grow stack', style: { gap: '2px' } },
      inbox.length ? h('b', null, plural(inbox.length, 'capture'), ' to sort') : h('b', null, 'Inbox is empty'),
      wide && h('span', { class: 'small muted' }, inbox.length ? ['From ', inboxFrom(store, inbox)] : 'Words from your phone and the browser extension land here.')),
    h('b', null, inbox.length ? 'Sort →' : '→'));

  const disc = discoverFor(l, all);
  const picks = (disc.fits.length ? disc.fits : disc.all).slice(0, 3);
  const hasPick = (x) => q.sources(store, id).some((s) => (x.url && s.url === x.url) || fold(s.title) === fold(x.title));
  const addPick = (x, btn) => {
    if (hasPick(x)) return;
    const sid = newId();
    store.put(`source:${sid}`, { id: sid, lang: id, title: x.title, type: x.type, url: x.url || '', status: 'want', notes: x.note, createdAt: Date.now() });
    if (btn) { btn.disabled = true; btn.replaceChildren(icon('check', 15)); btn.setAttribute('aria-label', `${x.title} added`); }
    toast(['Added ', h('b', null, x.title), ' to Want.']);
  };
  const pickRow = (x) => {
    const added = hasPick(x);
    const btn = h('button', {
      type: 'button', class: 'round-s', disabled: added || null,
      'aria-label': added ? `${x.title} added` : `Add ${x.title}`, title: added ? 'Already in your Library' : 'Add to Want',
      onclick: () => addPick(x, btn),
    }, icon(added ? 'check' : 'plus', 16));
    return h('div', { class: 'disc-row' },
      h('span', { class: 'lib-ic s', style: { background: TYPE_TINT[x.type] || TYPE_TINT.other } }, icon(TYPE_ICON[x.type] || 'article', 18)),
      h('span', { class: 'grow stack', style: { gap: '1px', minWidth: 0 } }, x.url ? h('a', { href: x.url, target: '_blank', rel: 'noopener', class: 'disc-title' }, x.title) : h('b', { class: 'disc-title' }, x.title), h('span', { class: 'tiny muted' }, x.note, x.t ? ' · transcripts' : '')),
      btn);
  };
  const findCard = picks.length > 0 && h('section', { class: 'card pad stack s' },
    h('div', { class: 'row between' }, h('h2', null, 'Find something new'), h('span', { class: 'tiny muted' }, `for ${disc.level}+`)),
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Picked for your level. The ones with transcripts let you tap any word to save it.'),
    picks.map(pickRow),
    h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start', fontWeight: 800, textDecoration: 'none' }, onclick: () => findSheet() }, 'More ideas, by level →'));
  const findSheet = () => {
    const s = sheet(h('div', { class: 'stack' },
      h('div', { class: 'sheet-head' }, h('h2', null, 'Find something new'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
      disc.all.length ? ['A1', 'A2', 'B1', 'B2', 'C1'].map((lv) => { const xs = disc.all.filter((x) => x.from === lv); return xs.length > 0 && h('div', { class: 'stack s' }, h('b', { class: 'small' }, `From ${lv}`), xs.map(pickRow)); })
        : h('p', { class: 'small muted' }, 'You have all of them already.')), { label: 'Find something new' });
  };
  const tip = !l.signed && h('section', { class: 'hint-card stack s' },
    h('b', { class: 'small' }, 'Tip: transcripts for any YouTube video'),
    h('span', { class: 'small muted' }, 'The ', h('a', { href: 'https://chromewebstore.google.com/detail/youtube-transcript/jgibaoklabopileepldnlkbbcibhbgmd', target: '_blank', rel: 'noopener', style: { fontWeight: 800 } }, 'YouTube Transcript'), ' extension copies the captions. Paste them on the video’s page and every word becomes tappable.'));

  const chip = (label, on, to) => h('a', { class: `chip-p${on ? ' on' : ''}`, href: href(to) }, label);
  const filters = h('div', { class: 'row lib-filters' },
    h('div', { class: 'chips nowrap' },
      ...(wide ? [chip('All', !t, { t: '' }), chip('Watch', t === 'watch', { t: 'watch' }), chip('Read', t === 'read', { t: 'read' }), chip('Listen', t === 'listen', { t: 'listen' }), h('span', { class: 'vsep' })] : []),
      chip('Now', f === 'using', { f: '' }), chip('Want', f === 'want', { f: 'want' }), chip('Finished', f === 'done', { f: 'done' }), chip('Everything', f === 'all', { f: 'all' }),
      ...(wide ? [] : [chip('Watch', t === 'watch', { t: t === 'watch' ? '' : 'watch' }), chip('Read', t === 'read', { t: t === 'read' ? '' : 'read' }), chip('Listen', t === 'listen', { t: t === 'listen' ? '' : 'listen' })])),
    wide && h('label', { class: 'mini-sel', style: { marginLeft: 'auto' } }, h('span', { class: 'muted' }, 'Sort: '),
      h('select', { onchange: (e) => app.go(href({ sort: e.target.value })) }, [['opened', 'Last opened'], ['saved', 'Most saved'], ['az', 'A–Z']].map(([v, x]) => h('option', { value: v, selected: v === sort }, x)))));
  const empty = all.length ? h('div', { class: 'card pad empty-note muted' }, 'Nothing here with this filter.')
    : h('section', { class: 'card pad lib-empty' },
      h('span', { class: 'lib-empty-cloud', html: '<svg viewBox="0 0 120 64" width="120" height="64" aria-hidden="true"><path d="M30 56c-12 0-20-7-20-17s8-17 19-17c3-11 13-18 25-18 13 0 23 8 26 20 11 0 20 7 20 16s-8 16-19 16z" fill="#E6F2F5"/></svg>' }),
      h('h2', null, 'Clear skies here'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'Add what you watch, read and listen to. Paste a YouTube link to watch it with its transcript and save words as you go.'),
      h('a', { class: 'btn-white', href: `#/l/${id}/library/new` }, '+ Add your first one'),
      h('span', { class: 'small muted' },
        h('a', { class: 'btn-link small', href: `#/l/${id}/library/new?mode=text` }, 'Add a story'), ' · ',
        h('button', { class: 'btn-link small', onclick: () => findSheet() }, 'find something new')));

  const kicker = [h('b', null, `${going.length} in progress`), ` · ${plural(thisMonth, 'word')} ${wide ? 'saved from here ' : ''}this month`];
  if (wide) {
    return {
      el: screen({
        wide: true,
        body: [
          h('div', { class: 'row between lib-head' }, h('div', null, h('p', { class: 'kicker' }, kicker), h('h1', { class: 'title' }, 'Library')),
            h('div', { class: 'row', style: { gap: '10px' } }, h('a', { class: 'btn-white main', href: `#/l/${id}/library/new` }, '+ Add to library'), h('button', { class: 'btn-glass', onclick: findSheet }, icon('search', 16), ' Find something new'))),
          h('div', { class: 'lib-grid' },
            h('div', { class: 'stack' }, heroCard, filters, shown.length ? h('div', { class: 'lib-cards' }, shown.map(card)) : !hero && empty),
            h('div', { class: 'stack' }, inboxCard, findCard, tip)),
        ],
        nav: langNav(id, 'library', () => app.go(`#/l/${id}/library/new`)),
      }),
    };
  }
  return {
    el: screen({
      body: [h('div', { class: 'row between lib-head' }, h('div', null, h('p', { class: 'kicker' }, kicker), h('h1', { class: 'title' }, 'Library')), h('div', { class: 'row', style: { gap: '8px' } }, h('button', { class: 'round glass', 'aria-label': 'Find something new', onclick: findSheet }, icon('search', 18)), h('a', { class: 'round add-round', href: `#/l/${id}/library/new`, 'aria-label': 'Add to library' }, icon('plus', 20)))),
        heroCard, inboxCard, filters, shown.length ? h('div', { class: 'stack s' }, shown.map(row)) : !hero && empty, findCard, tip],
      nav: langNav(id, 'library', () => app.go(`#/l/${id}/library/new`)),
    }),
  };
}

function inboxFrom(store, inbox) {
  const names = [...new Set(inbox.map((c) => (c.sourceId ? store.get(`source:${c.sourceId}`)?.title : null) || (c.via === 'phone' ? 'your phone' : c.via === 'extension' ? 'the browser extension' : 'your inbox')))].slice(0, 2);
  return names.join(' and ');
}

/* ── Add / edit a source ──────────────────────────────────────────────────────────────────── */

export function newSourceView(app, { lang: id, source: sid }) {
  // Board 1 on the design canvas: Add a link | Paste text | Add a file. Editing an item keeps the
  // link form.
  const { store } = app;
  const l = q.lang(store, id);
  const old = sid ? store.get(`source:${sid}`) : null;
  const MODE_KEY = 'palabrista.addMode';
  let mode = old ? 'link' : (location.hash.match(/[?&]mode=(link|text|file)/)?.[1] || localStorage.getItem(MODE_KEY) || 'link');
  const st = { type: old?.type || 'video', status: old?.status || 'using' };
  let more = !!old;
  const link = input({ placeholder: 'Paste a link (YouTube, Instagram, podcast, article)…', value: old?.url || '', inputmode: 'url' });
  const title = input({ placeholder: 'Dreaming Spanish · La Navidad', value: old?.title || '' });
  const progress = input({ placeholder: 'S1 E3, p. 112, 18:40…', value: old?.progress || '' });
  const notes = textarea({ placeholder: 'Who recommended it, what level, anything', value: old?.notes || '', style: { minHeight: '70px' } });
  const typeRow = h('div', { class: 'toggles' });
  const statusRow = h('div', { class: 'toggles' });
  const detected = h('span', { class: 'small muted' });
  const textBox = textarea({ class: 'inp area add-text', placeholder: 'Paste a story, an article or a chapter. Blank lines keep your paragraphs.' });
  const textCount = h('span', { class: 'tiny muted' });
  const fileText = textarea({ class: 'inp area add-text' });
  const body = h('div', { class: 'stack' });
  const footSub = h('span', { class: 'sv-sub' });
  // Add a file: what was read, which chapter is in the box, and edits to chapters she's checked.
  const file = { book: null, name: '', ch: 0, shown: false, busy: '', error: '' };
  const busyText = h('span', { class: 'small muted' });
  let readSeq = 0;
  let autoTitle = '';
  const normLink = (v) => {
    const s = String(v || '').trim();
    return /^(?:www\.)?(?:youtube\.com|youtu\.be|m\.youtube\.com|instagram\.com|netflix\.com)\//i.test(s) ? `https://${s}` : s;
  };

  const textTypes = ['article', 'story', 'book', 'other'];
  const drawChoices = () => {
    const keys = mode === 'link' ? Object.keys(TYPES) : textTypes;
    typeRow.replaceChildren(...keys.map((k) => h('button', { type: 'button', class: `tog${st.type === k ? ' on' : ''}`, onclick: () => { st.type = k; drawChoices(); } }, TYPES[k].label)));
    statusRow.replaceChildren(...Object.entries(STATUS).map(([k, t]) => h('button', { type: 'button', class: `tog${st.status === k ? ' on' : ''}`, onclick: () => { st.status = k; drawChoices(); } }, k === 'using' ? nowLabel(st.type) : t)));
  };
  link.addEventListener('input', () => {
    const m = parseMediaUrl(normLink(link.value));
    if (!m) return (detected.textContent = '');
    st.type = typeForLink(m);
    detected.textContent = m.kind === 'youtube' ? 'YouTube video: it will play next to its transcript.' : m.kind === 'instagram' ? 'Instagram: save moments by time while you watch on your phone.' : m.kind === 'netflix' ? 'Netflix: save lines with the browser extension while watching on a computer.' : '';
    drawChoices();
    if (!title.value && m.kind === 'youtube') fetchTitle(m.url).then((t) => t && !title.value && (title.value = t));
  });
  const countText = () => {
    const segs = parseTranscript(textBox.value, 'text').segments;
    const paras = segs.filter((s) => s.p).length;
    textCount.textContent = segs.length ? `${plural(paras, 'paragraph')} · ${plural(segs.length, 'sentence')} · blank lines keep your paragraphs` : 'Blank lines keep your paragraphs.';
  };
  textBox.addEventListener('input', countText);

  const keepFileEdit = () => {
    if (!file.book || !file.shown) return;
    const chs = file.book.chapters;
    const paras = splitParagraphs(fileText.value);
    if (paras.join('\n') !== chs[file.ch].paragraphs.join('\n')) {
      const old = chs[file.ch];
      const pages = old.pages?.length === paras.length ? old.pages : old.firstPage ? paras.map(() => old.firstPage) : undefined;
      chs[file.ch] = { ...old, paragraphs: paras, ...(pages ? { pages } : {}) };
    }
  };
  const showChapter = (k) => {
    keepFileEdit();
    file.ch = k;
    file.shown = true;
    fileText.value = file.book.chapters[k].paragraphs.join('\n\n');
  };
  async function takeFile(f) {
    if (!f) return;
    const seq = ++readSeq;
    Object.assign(file, { book: null, name: f.name, ch: 0, shown: false, busy: 'Reading the file…', error: '' });
    busyText.textContent = file.busy;
    draw();
    try {
      const book = await readBookFile(f, (p, n) => {
        if (seq !== readSeq) return;
        file.busy = `Reading page ${p} of ${n}…`;
        busyText.textContent = file.busy;
      });
      if (seq !== readSeq) return;
      file.book = book;
      file.busy = '';
      if (!title.value.trim()) { title.value = book.title; autoTitle = book.title; }
      st.type = book.kind === 'epub' || (book.pages || 0) > 12 ? 'book' : 'article';
      showChapter(0);
    } catch (e) {
      if (seq !== readSeq) return;
      Object.assign(file, { busy: '', error: e.message || 'Couldn’t read that file.' });
    }
    drawChoices();
    draw();
  }

  const fileBox = () => {
    if (file.busy) return h('div', { class: 'add-drop' }, h('b', null, file.name), busyText);
    if (!file.book) {
      const pick = h('input', { type: 'file', accept: '.txt,.pdf,.epub,text/plain,application/pdf,application/epub+zip', hidden: true, onchange: (e) => takeFile(e.target.files[0]) });
      return h('label', {
        class: 'add-drop',
        ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('over'); },
        ondragleave: (e) => e.currentTarget.classList.remove('over'),
        ondrop: (e) => { e.preventDefault(); takeFile(e.dataTransfer.files[0]); },
      }, pick,
      h('b', null, matchMedia('(pointer: coarse)').matches ? 'Choose a file' : 'Drop a file here, or choose one'),
      h('span', { class: 'small muted' }, '.txt, PDF or EPUB · text-based PDFs (a scanned page needs a photo-to-text step)'),
      file.error && h('span', { class: 'small', style: { color: 'var(--rose-ink)' } }, file.error));
    }
    const chs = file.book.chapters;
    const what = file.book.kind === 'pdf' ? plural(file.book.pages, 'page') : chs.length > 1 ? plural(chs.length, 'chapter') : plural(chs[0].paragraphs.length, 'paragraph');
    return h('div', { class: 'stack s' },
      h('div', { class: 'add-file row' },
        h('div', { class: 'grow stack', style: { gap: '0', minWidth: 0 } }, h('b', { class: 'add-fname' }, file.name), h('span', { class: 'tiny muted' }, `${what} · text found`)),
        smallButton('Change', { class: 'btn-small plain', onclick: () => { readSeq++; Object.assign(file, { book: null, name: '', ch: 0, shown: false, busy: '', error: '' }); if (autoTitle && title.value === autoTitle) { title.value = ''; autoTitle = ''; } draw(); } })),
      chs.length > 1 && h('label', { class: 'field' }, h('span', { class: 'field-l' }, 'Start with'),
        h('select', { class: 'inp', onchange: (e) => showChapter(Number(e.target.value)) },
          chs.map((c, k) => h('option', { value: k, selected: k === file.ch || null }, c.title || `Part ${k + 1}`)))),
      h('label', { class: 'field' }, h('span', { class: 'field-l' }, 'Its text · check it, fix anything odd'), fileText),
      chs.length > 1 && h('span', { class: 'tiny muted' }, 'The whole book is added; this is the part you start with.'));
  };

  function draw() {
    fill(body,
      !old && h('div', { class: 'add-modes', role: 'tablist' },
        [['link', 'Add a link'], ['text', 'Paste text'], ['file', 'Add a file']].map(([k, t]) => h('button', {
          type: 'button', role: 'tab', 'aria-selected': String(mode === k), class: `add-mode${mode === k ? ' on' : ''}`,
          onclick: () => {
            mode = k;
            localStorage.setItem(MODE_KEY, k);
            if (k !== 'link' && !textTypes.includes(st.type)) st.type = 'article';
            drawChoices();
            draw();
            if (k === 'text') textBox.focus();
          },
        }, t))),
      mode === 'link' && [field('Link', link), detected],
      mode === 'text' && h('label', { class: 'field' }, h('span', { class: 'field-l' }, 'The text · a story, an article, a chapter'), textBox, textCount),
      mode === 'file' && fileBox(),
      h('label', { class: 'field' }, h('span', { class: 'field-l' }, mode === 'link' ? 'Title' : 'Title · optional'), title),
      h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'What is it'), typeRow),
      !more && h('button', { type: 'button', class: 'add-more', onclick: () => { more = true; draw(); } }, h('b', null, 'More details ▾'), h('span', { class: 'tiny muted' }, 'status, where you are, notes')),
      more && [
        h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'Status'), statusRow),
        field('Where you are', progress),
        field('Notes', notes)],
      old && h('div', { class: 'row wrap', style: { gap: '16px' } },
        store.has(`transcript:${old.id}`) && h('button', {
          type: 'button',
          class: 'btn-link small', style: { color: 'var(--muted)' },
          onclick: () => {
            undoToast(old.youtubeId ? 'Transcript removed: paste the new one.' : 'Text removed: paste the new one.', store, () => {
              store.remove(`transcript:${old.id}`);
            });
            app.go(`#/l/${id}/source/${old.id}`);
          },
        }, old.youtubeId ? 'Replace transcript' : 'Replace text'),
        h('button', {
          type: 'button',
          class: 'btn-link small', style: { color: 'var(--muted)' },
          onclick: () => {
            undoToast(`“${old.title}” deleted. Words you saved from it stay.`, store, () => {
              store.remove(`source:${old.id}`);
              store.remove(`transcript:${old.id}`);
            });
            app.go(`#/l/${id}/library`);
          },
        }, 'Delete from Library')));
    footSub.textContent = mode === 'link' ? '' : 'tap any word to save it, right away';
    footSub.hidden = mode === 'link';
  }

  const putSource = (newSid, extra) => {
    const existing = store.get(`source:${newSid}`);
    store.put(`source:${newSid}`, {
      ...(existing || {}), ...(old || {}),
      id: newSid, lang: id, type: st.type, status: st.status,
      progress: progress.value.trim(), notes: notes.value.trim(),
      createdAt: old?.createdAt || existing?.createdAt || Date.now(), touchedAt: Date.now(),
      ...extra,
    });
  };
  const save = () => {
    if (mode === 'text') {
      const raw = textBox.value.trim();
      if (!raw) return textBox.focus();
      const parsed = parseTranscript(raw, 'text');
      const newSid = newId();
      putSource(newSid, { title: title.value.trim() || raw.split('\n')[0].trim().slice(0, 80), url: '', youtubeId: null });
      store.put(`transcript:${newSid}`, { sourceId: newSid, format: 'text', segments: parsed.segments, addedAt: Date.now() });
      return app.go(`#/l/${id}/source/${newSid}`);
    }
    if (mode === 'file') {
      if (!file.book) return toast(file.busy ? 'Still reading the file…' : 'Choose a file first.');
      keepFileEdit();
      const chosenObj = file.book.chapters[file.ch];
      const nonEmpty = file.book.chapters.filter((c) => c.paragraphs?.some((p) => p && p.trim()));
      const chosenIdx = nonEmpty.indexOf(chosenObj);
      const tr = fromChapters(file.book.chapters);
      if (!tr.segments.length) return toast('No text left to add.');
      const newSid = newId();
      putSource(newSid, { title: title.value.trim() || file.book.title, author: file.book.author || '', url: '', youtubeId: null, file: file.name, ...(file.book.pages ? { pages: file.book.pages } : {}) });
      store.put(`transcript:${newSid}`, { sourceId: newSid, format: 'text', segments: tr.segments, chapters: tr.chapters, addedAt: Date.now() });
      const start = chosenIdx >= 0 ? tr.chapters[chosenIdx]?.start : undefined;
      if (start) localStorage.setItem(`palabrista.read.${newSid}`, String(start));
      return app.go(`#/l/${id}/source/${newSid}`);
    }
    const rawLink = normLink(link.value);
    const m = rawLink ? parseMediaUrl(rawLink) : null;
    if (!title.value.trim() && !m) return title.focus();
    let newSid = old?.id || (m ? sourceIdForUrl(m) : newId());
    if (!old) {
      const ex = store.get(`source:${newSid}`);
      if (ex && ex.lang !== id) newSid = newId();
    }
    putSource(newSid, { title: title.value.trim() || m.url, url: m?.url || '', youtubeId: m?.kind === 'youtube' ? m.id : null });
    app.go(`#/l/${id}/source/${newSid}`);
  };

  if (mode !== 'link' && !textTypes.includes(st.type)) st.type = 'article';
  drawChoices();
  countText();
  draw();
  return {
    el: screen({
      back: { href: old ? `#/l/${id}/source/${old.id}` : `#/l/${id}/library`, label: old ? 'Back' : 'Library' }, tag: l.name, title: old ? 'Edit' : 'Add to library',
      body: h('section', { class: 'card pad stack add-card' }, body),
      foot: h('button', { class: 'sv-ans sv-learn', onclick: save }, h('b', null, old ? 'Save' : 'Add it'), footSub),
    }),
    destroy: () => { readSeq++; },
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
  // A text with no video and no times (a story, an article, a book) gets the reading view.
  const tr0 = store.get(`transcript:${sid}`);
  if (!src.youtubeId && tr0?.segments?.length && tr0.segments.every((x) => x.t == null)) return readerView(app, l, src);

  let player = null;
  let follow = true;
  let nowIdx = -1;
  let picked = null; // { seg, start, end }
  let linesEl = null;
  let lastTranscriptKey = null;
  let lastSavedKey = null;
  let manualUntil = 0;
  const startAt = placeStart(src.progress);
  const playerBox = h('div', { class: 'player' });
  const transcriptBox = h('div', { class: 'reader-transcript' });
  const savedBox = h('div', { class: 'stack' });
  const rateBtn = smallButton('1×', { class: 'btn-small plain' });
  let rate = 1;
  rateBtn.onclick = () => {
    rate = rate === 1 ? 0.75 : rate === 0.75 ? 0.5 : 1;
    rateBtn.textContent = `${rate}×`;
    player?.setRate(rate);
  };

  const transcript = () => store.get(`transcript:${sid}`);

  function scrollActiveLine({ instant = false } = {}) {
    if (!linesEl || nowIdx < 0) return;
    const el = linesEl.querySelector(`[data-i="${nowIdx}"]`);
    if (!el) return;
    const cRect = linesEl.getBoundingClientRect();
    const lRect = el.getBoundingClientRect();
    if (!cRect.height) return;
    const top = followScrollTop({
      lineTop: lRect.top - cRect.top + linesEl.scrollTop,
      lineHeight: lRect.height,
      scrollTop: linesEl.scrollTop,
      clientHeight: linesEl.clientHeight,
      scrollHeight: linesEl.scrollHeight,
    });
    if (top == null) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    linesEl.scrollTo({ top, behavior: instant || reduced ? 'auto' : 'smooth' });
  }

  function onTime(t, state = 1) {
    const segs = transcript()?.segments;
    if (!segs) return;
    const i = activeSegmentIndex(segs, t, { prev: nowIdx, state, startAt: startAt || 0 });
    if (i === nowIdx) return;
    linesEl?.querySelector('.line.now')?.classList.remove('now');
    nowIdx = i;
    const el = linesEl?.querySelector(`[data-i="${i}"]`);
    el?.classList.add('now');
    if (follow && el && !document.querySelector('.sheet-wrap') && Date.now() >= manualUntil && (state === 1 || state === 2)) {
      scrollActiveLine();
    }
  }

  function syncPicked() {
    if (!linesEl) return;
    for (const b of linesEl.querySelectorAll('.tok.picked')) b.classList.remove('picked');
    if (!picked) return;
    const line = linesEl.querySelector(`[data-i="${picked.seg}"]`);
    if (!line) return;
    for (const b of line.querySelectorAll('.tok')) {
      const s = Number(b.dataset.s);
      const e = Number(b.dataset.e);
      if (s >= picked.start && e <= picked.end) b.classList.add('picked');
    }
  }

  let justSaved = null;
  function drawTranscript() {
    const tr = transcript();
    if (!tr?.segments?.length) {
      if (lastTranscriptKey === 'empty') return;
      lastTranscriptKey = 'empty';
      linesEl = null;
      fill(transcriptBox, addTranscriptCard(app, l, src));
      return;
    }
    const stages = q.stageMap(store, id);
    const lemFixes = store.list(`lemmafix:${id}:`).map((x) => `${x.form}=${x.lemma}`).sort().join('|');
    const stageKey = [...stages.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}:${v}`).join('|');
    const segKey = `${tr.addedAt || ''}:${tr.segments.length}:${tr.segments[0]?.text || ''}:${tr.segments.at(-1)?.text || ''}`;
    const nextKey = `${segKey}#${justSaved || ''}#${lemFixes}#${stageKey}`;
    if (nextKey === lastTranscriptKey && linesEl) return;
    lastTranscriptKey = nextKey;

    if (nowIdx < 0 && startAt > 0) nowIdx = activeSegmentIndex(tr.segments, startAt, { state: 1 });
    const lem = q.lemmatizer(store, id);
    const stageOfTok = (w) => stages.get(lem(w)) ?? 0;
    const named = q.namesIn(store, id, tr.segments);
    const learningPhrases = [...stages.entries()].filter(([k, st]) => /\s/.test(k) && st >= 1 && st <= 3).map(([k]) => k);
    const lines = tr.segments.map((seg, i) => {
      const toks = tokenize(seg.text);
      const pHits = learningPhrases.length ? findPhrases(seg.text, learningPhrases, lem) : [];
      const hitAt = new Map(pHits.map((m) => [m.startIdx, m]));
      const out = [];
      let pos = 0;
      for (let k = 0; k < toks.length; k++) {
        const pm = hitAt.get(k);
        if (pm) {
          if (pm.start > pos) out.push(seg.text.slice(pos, pm.start));
          const st = stages.get(pm.phrase) ?? 1;
          const isPicked = picked && picked.seg === i && !(pm.end <= picked.start || pm.start >= picked.end);
          const fresh = justSaved && fold(pm.phrase) === justSaved;
          out.push(h('button', {
            class: `tok phrase-tok s${st} star${isPicked ? ' picked' : ''}${fresh ? ' just-saved' : ''}`,
            'data-s': pm.start,
            'data-e': pm.end,
            title: `You're learning “${pm.phrase}”: tap to add this line`,
            onclick: () => pick(i, pm.start, pm.end),
          }, seg.text.slice(pm.start, pm.end)));
          pos = pm.end;
          k = pm.endIdx;
          continue;
        }
        const t = toks[k];
        if (t.start > pos) out.push(seg.text.slice(pos, t.start));
        const name = named(t.text, seg.text, t.start);
        const st = name && stageOfTok(t.text) === 0 ? 4 : stageOfTok(t.text);
        const isPicked = picked && picked.seg === i && t.start >= picked.start && t.end <= picked.end;
        const fresh = justSaved && lem(t.text) === justSaved;
        // A star on words she's studying (Seen to Recall): a tap adds this line to where she met it.
        const star = !name && st >= 1 && st <= 3;
        out.push(h('button', {
          class: `tok s${st}${star ? ' star' : ''}${isPicked ? ' picked' : ''}${fresh ? ' just-saved' : ''}`,
          'data-s': t.start,
          'data-e': t.end,
          title: star ? `You're learning this one: tap to add this line to where you met it` : null,
          onclick: () => pick(i, t.start, t.end),
        }, t.text));
        pos = t.end;
      }
      if (pos < seg.text.length) out.push(seg.text.slice(pos));
      return h('div', { class: `line${i === nowIdx ? ' now' : ''}`, 'data-i': i },
        seg.t != null ? h('button', { class: 'line-t', title: 'Play from here', onclick: () => { manualUntil = 0; player?.seek(seg.t); } }, formatTime(seg.t)) : null,
        h('div', { class: 'line-x' }, out));
    });
    if (linesEl) {
      const prevTop = linesEl.scrollTop;
      fill(linesEl, lines);
      linesEl.scrollTop = prevTop;
      return;
    }

    linesEl = h('div', { class: 'transcript-lines' }, lines);
    const pauseFollow = () => { manualUntil = Date.now() + 5000; };
    linesEl.addEventListener('wheel', pauseFollow, { passive: true });
    linesEl.addEventListener('touchmove', pauseFollow, { passive: true });
    linesEl.addEventListener('pointerdown', (e) => { if (e.target === linesEl) pauseFollow(); }, { passive: true });

    fill(transcriptBox, h('section', { class: 'transcript' },
      h('div', { class: 'transcript-head row between' }, h('h2', { style: { fontSize: '17px' } }, 'Transcript'), h('span', { class: 'tiny muted' }, 'tap any word to save it')),
      linesEl,
      h('div', { class: 'legend' },
        h('span', null, h('b', { class: 'tok s0', style: { padding: 0 } }, 'new')),
        h('span', null, h('span', { style: { background: STAGE[1].bg, borderRadius: '4px', padding: '0 4px', color: 'var(--ink)' } }, 'seen')),
        h('span', null, h('span', { class: 'tok s2', style: { padding: 0 } }, 'recognize')),
        h('span', null, h('span', { class: 'tok star', style: { padding: 0 } }, 'learning'), ' (tap to keep the line)'),
        h('span', { style: { color: 'var(--ink)' } }, 'plain = you know it')),
      h('div', { class: 'row wrap', style: { padding: '8px 4px 0', flex: 'none' } },
        smallButton('Replace transcript', { class: 'btn-small plain', onclick: () => undoToast('Transcript removed: paste the new one.', store, () => store.remove(`transcript:${sid}`)) }))));

    if (nowIdx > 0) requestAnimationFrame(() => scrollActiveLine({ instant: true }));
  }

  function drawSaved() {
    const caps = q.captures(store, id).filter((c) => c.sourceId === sid).sort((a, b) => (a.t ?? a.createdAt) - (b.t ?? b.createdAt));
    const savedKey = caps.map((c) => `${c.id}:${c.lemma}:${c.text || ''}:${c.sentence || ''}:${c.meaning || ''}:${c.t ?? ''}:${c.inbox ? 1 : 0}`).join('|');
    if (savedKey === lastSavedKey) return;
    lastSavedKey = savedKey;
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
    syncPicked();
    if (segs[seg].t != null && player) player.pause();
    captureSheet(app, l, src, segs, picked, {
      onChange: (p) => {
        picked = p;
        syncPicked();
      },
      onSaved: (lm) => {
        justSaved = lm;
        setTimeout(() => { if (justSaved === lm) justSaved = null; }, 1150);
      },
      onClose: () => {
        picked = null;
        syncPicked();
        drawTranscript();
        drawSaved();
      },
      replay: (from, to) => player?.playClip(from, to),
    });
  }

  // Where she is in the video, kept in "Where you are" ("18:40 of 42:00") so Continue on Today and
  // the Library knows. Saved every 30 s while it plays, on pause and on leaving; a note she wrote
  // herself that isn't a time ("S1 E3") is left alone. The video opens where she left off.
  let kept = startAt || 0;
  const keepPlace = (force) => {
    const t = player?.time();
    const d = player?.duration();
    const cur = store.get(`source:${sid}`);
    if (t == null || !d || !cur || !isPlaceNote(cur.progress)) return;
    if (Math.abs(t - kept) < (force ? 2 : 30)) return;
    kept = t;
    const note = placeNote(t, d);
    if (note !== cur.progress) store.update(`source:${sid}`, (s) => ({ ...s, progress: note }));
  };
  if (src.youtubeId) player = youtubePlayer(playerBox, src.youtubeId, { onTime, start: startAt && startAt > 10 ? startAt - 3 : 0 });
  const placeTick = src.youtubeId && setInterval(() => keepPlace(!player?.playing()), 5000);
  const onLeave = () => keepPlace(true);
  if (src.youtubeId) addEventListener('pagehide', onLeave);
  // Time here logs itself: watching while the video plays, reading while she's active on a text
  // (5 minutes from the last touch, since reading is quiet). Not while her Start timer runs here.
  const activity = ['audio', 'podcast'].includes(src.type) ? 'Listening' : (src.youtubeId || ['show', 'video', 'social'].includes(src.type)) ? 'Watching' : 'Reading';
  const ownTimer = () => sourceTimer()?.sid === sid;
  const reading = activeWithin(5 * 60_000);
  const clock = activeTimer(src.youtubeId ? () => !!player?.playing() : () => !ownTimer() && reading(),
    (s) => { q.logAutoTime(store, id, activity, s, { sourceId: sid, carry: timeCarry }); });
  // The Start timer, for a show on the TV, a book or a podcast.
  const timerBox = h('div', { class: 'src-timer row' });
  let timerTick = null;
  const drawTimer = () => {
    clearInterval(timerTick);
    const t = sourceTimer();
    const mine = t?.sid === sid;
    const el = h('b', { class: 'src-clock' });
    const show = () => { el.textContent = formatTime((Date.now() - t.startedAt) / 1000); };
    if (mine) { show(); timerTick = setInterval(show, 1000); }
    fill(timerBox,
      mine ? [h('span', { class: 'small' }, `${activity} · `, el),
        smallButton('Stop and log', { class: 'btn-small solid', onclick: () => {
          const done = stopSourceTimer();
          const add = done ? q.logAutoTime(store, done.lang, done.activity, done.seconds, { sourceId: done.sid, carry: timeCarry }) : 0;
          toast(add ? `Logged ${add} min of ${done.activity.toLowerCase()}` : 'Under a minute: it joins your next session');
          drawTimer();
        } })]
        : [smallButton(t ? 'Start timer here' : 'Start timer', { onclick: () => {
          const prev = t && stopSourceTimer();
          if (prev) q.logAutoTime(store, prev.lang, prev.activity, prev.seconds, { sourceId: prev.sid, carry: timeCarry });
          startSourceTimer({ sid, lang: id, activity });
          drawTimer();
        } }), t && h('span', { class: 'tiny muted' }, 'stops the one running elsewhere')]);
  };
  if (!src.youtubeId) drawTimer();

  const header = h('div', { class: 'reader-player stack s' },
    src.youtubeId ? [playerBox, h('div', { class: 'player-bar' },
      h('button', { type: 'button', class: 'btn-small plain', 'aria-label': 'Play or pause', onclick: () => player?.toggle() }, icon('play', 12), ' / ', icon('pause', 12)),
      smallButton('↺ 5 s', { class: 'btn-small plain', onclick: () => { manualUntil = 0; player?.seek(Math.max(0, player.time() - 5)); } }),
      rateBtn,
      h('label', { class: 'row small', style: { gap: '6px', marginLeft: 'auto' } },
        h('input', {
          type: 'checkbox',
          checked: true,
          onchange: (e) => {
            follow = e.target.checked;
            if (follow) {
              manualUntil = 0;
              scrollActiveLine();
            }
          },
        }),
        'Follow along'))]
      : h('div', { class: 'card pad-s stack s' },
        h('div', { class: 'row between' },
          h('span', { class: 'small muted' }, [TYPES[src.type]?.label, src.progress].filter(Boolean).join(' · ')),
          src.url && h('a', { class: 'small', href: src.url, target: '_blank', rel: 'noopener', style: { fontWeight: 700 } }, 'Open ', icon('external', 13))),
        h('div', { class: 'row wrap' },
          l.signed && smallButton('Save a sign', { href: `#/l/${id}/sign?source=${sid}` }),
          smallButton('Log time', { href: `#/l/${id}/time?new=1&source=${sid}` })),
        timerBox,
        h('span', { class: 'tiny muted' }, 'The timer keeps going with the phone locked or the app closed.')));

  const extras = h('div', { class: 'reader-extras stack' },
    src.youtubeId && h('div', { class: 'row wrap' },
      l.signed && smallButton('Save a sign', { href: `#/l/${id}/sign?source=${sid}` }),
      smallButton('Log time', { href: `#/l/${id}/time?new=1&source=${sid}` })),
    savedBox);

  const layout = h('div', { class: `reader-grid${src.youtubeId ? ' has-video' : ''}` },
    h('div', { class: 'reader-stage' }, header, transcriptBox),
    extras);

  drawTranscript();
  drawSaved();
  return {
    el: screen({
      wide: true,
      back: { href: `#/l/${id}/library`, label: 'Library' },
      tag: src.title,
      right: h('a', { class: 'pill-btn glass', href: `#/l/${id}/library/edit/${sid}` }, 'Edit'),
      body: layout,
    }),
    update() {
      if (!store.has(`source:${sid}`)) return app.rerender();
      const t = transcript();
      if (!src.youtubeId && t?.segments?.length && t.segments.every((x) => x.t == null)) return app.rerender();
      drawTranscript();
      drawSaved();
    },
    destroy: () => {
      clock.stop();
      clearInterval(timerTick);
      if (placeTick) { clearInterval(placeTick); removeEventListener('pagehide', onLeave); keepPlace(true); }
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
    toast(`${plural(parsed.segments.length, 'line')}${parsed.format === 'text' ? '' : ' with times'}. Tap any word to save it.`);
  };
  return h('section', { class: 'card pad stack' },
    h('h2', null, 'Add the words'),
    h('p', { class: 'small muted', style: { margin: 0 } }, src.youtubeId ? 'With the transcript here, the line being said lights up as the video plays, and any word you tap is saved with its sentence and its moment.' : 'Paste the text and every word becomes tappable, tinted by how well you know it.'),
    text,
    h('div', { class: 'row wrap' }, roseButton('Use this text', { style: { width: 'auto', flexGrow: 1 }, onclick: save }), h('label', { class: 'btn-small' }, 'Load a file', file)));
}

/* ── The capture sheet ────────────────────────────────────────────────────────────────────── */

export function captureSheet(app, l, src, segs, picked, { onChange, onClose, onSaved, replay }) {
  // Redesigned capture sheet: inline tappable sentence for effortless phrase selection, 1-tap idiom
  // suggestion when a known phrase matches around the tapped word, homograph switcher for ambiguous
  // forms, and live stage-aware actions (never allowing "I know it" or duplicate "Learn it" on a
  // word already in the learning ladder).
  const { store } = app;
  const lem = q.lemmatizer(store, l.id);
  const seg = segs[picked.seg];
  const origA = picked.start;
  const origB = picked.end;
  const origSent = sentenceAround(seg.text, origA);
  const toks = tokenize(seg.text).filter((t) => t.start >= origSent.start && t.end <= origSent.end);
  const origText = seg.text.slice(origA, origB);
  let a = picked.start;
  let b = picked.end;
  let open = false; // "change": the filed-under box
  let edited = false; // user manually edited the lemma field
  let meaningEdited = false; // user manually edited the meaning field
  let startAt = null; // { lemma, stage } she picked for a word she's about to learn; another word starts fresh
  const tapped = () => seg.text.slice(a, b);
  const inRange = () => toks.filter((t) => t.start >= a && t.end <= b);
  const ctxGuess = () => (inRange().length === 1 ? q.suggestLemmaInContext(store, l.id, tapped(), seg.text, a) : { lemma: fold(tapped()), pos: '', options: null });
  const suggest = () => {
    const sel = inRange();
    if (sel.length === 1) return ctxGuess().lemma;
    // If a saved phrase already matches this exact span (e.g. conjugated "echo de menos"), use its stored lemma.
    const stages = q.stageMap(store, l.id);
    const savedPhrases = [...stages.keys()].filter((k) => /\s/.test(k));
    const hit = savedPhrases.length && findPhrases(seg.text, savedPhrases, lem).find((m) => m.start === a && m.end === b);
    return hit ? hit.phrase : fold(tapped());
  };
  const lemma = input({ value: suggest(), 'aria-label': 'Filed under' });
  const word = () => store.get(`word:${l.id}:${fold(lemma.value.trim() || tapped())}`);
  const freqMeaning = (key) => q.bundledMeaning(store, l.id, key) || '';
  const meaningPlaceholder = () => freqMeaning(lemma.value.trim() || tapped()) || 'in your words';
  const meaning = input({ value: word()?.meaning || '', placeholder: meaningPlaceholder() });
  const hasTime = seg.t != null && !!src.youtubeId;
  const lookup = h('a', { target: '_blank', rel: 'noopener', class: 'small sv-lookup' }, 'look it up', icon('external', 13));
  // The stage a new (or known) word starts at: her pick, never below what it has already earned.
  const target = () => fold(lemma.value.trim() || tapped());
  const startStage = () => Math.max(1, startAt?.lemma === target() ? startAt.stage : 1, q.earnedStage(store, l.id, target()));
  const chosen = () => {
    const st = startStage();
    return defaultPracticeKinds({ signed: l.signed, hasSentence: !!seg.text.trim(), hasTime, stage: st, prefs: q.settings(store).practice });
  };

  const head = h('div', { class: 'sheet-head' });
  const sentenceBox = h('div', { class: 'stack s' });
  const actionsBox = h('div', { class: 'stack' });
  const meaningField = h('label', { class: 'field' }, h('span', { class: 'field-l row between' }, 'What it means (optional)', lookup), meaning);

  const isLineSaved = (w) => {
    if (!w) return false;
    const sent = origSent.text.trim();
    return q.captures(store, l.id).some((c) => c.lemma === w.lemma && c.sourceId === src.id && c.sentence && c.sentence.trim() === sent);
  };

  function syncMeaning(override = null) {
    meaning.placeholder = meaningPlaceholder();
    if (override != null) {
      meaning.value = override;
      meaningEdited = false;
      return;
    }
    if (meaningEdited) return;
    const w = word();
    meaning.value = w?.meaning || '';
  }

  function renderInlineSentence() {
    const nodes = [];
    let pos = 0;
    let hlWrap = null;
    const flushHl = () => { if (hlWrap) { nodes.push(hlWrap); hlWrap = null; } };
    for (const t of toks) {
      const inside = t.start >= a && t.end <= b;
      const gap = seg.text.slice(pos, t.start);
      if (inside) {
        if (!hlWrap) {
          if (gap) nodes.push(gap);
          hlWrap = h('span', { class: 'sv-hl' });
        } else if (gap) {
          hlWrap.append(gap);
        }
        hlWrap.append(h('button', { type: 'button', class: 'sv-tok on', onclick: () => togglePhrase(t) }, t.text));
      } else {
        flushHl();
        if (gap) nodes.push(gap);
        nodes.push(h('button', { type: 'button', class: 'sv-tok', onclick: () => togglePhrase(t) }, t.text));
      }
      pos = t.end;
    }
    flushHl();
    if (pos < seg.text.length) nodes.push(seg.text.slice(pos));
    return nodes;
  }

  function drawHead() {
    const curLemma = fold(lemma.value.trim() || tapped());
    const w = store.get(`word:${l.id}:${curLemma}`);
    const stage = w ? q.stageMap(store, l.id).get(w.lemma) ?? 1 : 0;
    const guess = ctxGuess();
    const ambigOpts = guess.options;
    const curOpt = ambigOpts?.find((o) => o.lemma === curLemma) || null;
    const altOpt = ambigOpts && curOpt ? ambigOpts[(ambigOpts.indexOf(curOpt) + 1) % ambigOpts.length] : ambigOpts?.[0] || null;
    const lineSaved = isLineSaved(w);
    const isPhrase = inRange().length > 1 || /\s/.test(curLemma);
    lookup.href = lookupUrl(l, lemma.value.trim() || tapped());
    meaning.placeholder = meaningPlaceholder();
    const ambigPill = !open && !isPhrase && ambigOpts && altOpt && altOpt.lemma !== curLemma && h('button', {
      type: 'button',
      class: 'sv-ambig',
      onclick: () => {
        feel.tap(store);
        lemma.value = altOpt.lemma;
        edited = true;
        meaningEdited = false;
        syncMeaning();
        draw();
      },
    }, `${curOpt?.pos || 'word'} · switch to ${altOpt.pos} (${altOpt.lemma})`);
    fill(head,
      h('div', { class: 'grow stack', style: { gap: '2px', minWidth: 0 } },
        open
          ? [h('label', { class: 'field-l' }, 'Filed under'), lemma, h('span', { class: 'tiny muted' }, 'The dictionary form, e.g. tener for tienes')]
          : [h('div', { class: 'row', style: { gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' } },
            h('b', { class: 'sv-word', lang: l.code }, lemma.value.trim() || tapped()),
            h('button', { type: 'button', class: 'sv-change', onclick: () => { open = true; drawHead(); lemma.focus(); } }, '✎ change')),
          h('span', { class: 'small muted' },
            isPhrase ? 'phrase · '
              : [inRange().length === 1 && fold(tapped()) !== curLemma ? 'filed under its dictionary form · ' : '', 'you tapped “', tapped(), '” · '],
            h('b', { style: { color: 'var(--ink)' } }, w ? STAGE[stage].name : 'New'),
            lineSaved ? ' · already saved from this line' : ''),
          ambigPill]),
      h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16)));
  }

  function drawBody() {
    const curLemma = fold(lemma.value.trim() || tapped());
    const w = store.get(`word:${l.id}:${curLemma}`);
    const stage = w ? q.stageMap(store, l.id).get(w.lemma) ?? 1 : 0;
    const inLearning = !!w && stage >= 1 && stage <= 4;
    const isKnown = !!w && stage === 5;
    const lineSaved = isLineSaved(w);
    const isPhrase = inRange().length > 1 || /\s/.test(curLemma);
    const changedRange = a !== origA || b !== origB;
    const gloss = w?.meaning || freqMeaning(curLemma);
    const idiom = inRange().length === 1 ? suggestIdiom(seg.text, a, b, gloss, lem) : null;
    const meaningDirty = !!w && meaning.value.trim() !== (w.meaning || '').trim();

    fill(sentenceBox,
      h('div', { class: 'ctx sv-sent-box' },
        h('div', { class: 'sv-sent' }, renderInlineSentence()),
        toks.length > 1 && h('div', { class: 'row between sv-sent-foot' },
          h('span', { class: 'tiny muted' }, inRange().length > 1 ? 'Tap neighboring words to adjust' : 'Tap neighboring words to grab a phrase'),
          changedRange && h('button', {
            type: 'button', class: 'btn-link tiny sv-reset',
            onclick: () => {
              a = origA;
              b = origB;
              edited = false;
              meaningEdited = false;
              lemma.value = suggest();
              syncMeaning();
              onChange?.({ seg: picked.seg, start: a, end: b });
              draw();
            },
          }, `Reset to “${origText}”`)),
        hasTime && replay && h('button', { type: 'button', class: 'btn-link tiny', style: { alignSelf: 'flex-start', textDecoration: 'none' }, onclick: () => replay(seg.t, seg.end ?? seg.t + 4) }, `${formatTime(seg.t)} · `, icon('play', 12), ' replay this line')),
      idiom && h('button', {
        type: 'button', class: 'sv-idiom',
        onclick: () => {
          a = idiom.start;
          b = idiom.end;
          edited = false;
          lemma.value = idiom.phrase;
          const existing = store.get(`word:${l.id}:${idiom.phrase}`);
          syncMeaning(existing?.meaning || (freqMeaning(idiom.phrase) ? '' : idiom.meaning));
          onChange?.({ seg: picked.seg, start: a, end: b });
          draw();
        },
      }, h('span', null, 'Select phrase ', h('b', null, `“${idiom.phrase}”`)), h('span', { class: 'sv-idiom-arr', 'aria-hidden': 'true' }, '→')));

    const earned = q.earnedStage(store, l.id, w?.lemma || curLemma);
    // Seen, Recognize or Recall. Nothing below `min` can be picked; at Recall there's nothing left to pick.
    const stagePick = (label, cur, min, onPick, hint) => min < 3 && h('div', { class: 'stack s sv-stage' },
      h('span', { class: 'field-l' }, label),
      h('div', { class: 'seg-pill', role: 'group', 'aria-label': label }, [1, 2, 3].map((k) => h('button', {
        type: 'button', class: `seg-pill-b${k === cur ? ' on' : ''}`, 'aria-pressed': String(k === cur), disabled: k < min || null,
        onclick: () => { if (k !== cur) onPick(k); },
      }, STAGE[k].name))),
      h('span', { class: 'tiny muted' }, hint));
    const startPick = () => stagePick('Start it at', startStage(), earned, (k) => { startAt = { lemma: target(), stage: k }; feel.tap(store); drawBody(); },
      startStage() > 1 ? 'Skips word → meaning practice. Reviews can still move it up.' : 'Practises it from the beginning.');
    const movePick = () => stagePick('Move it up to', stage, stage, moveTo, 'Skips word → meaning practice.'); // up only: her decision

    const wordHref = `#/l/${l.id}/word/${encodeURIComponent(w?.lemma || curLemma)}`;
    const openWordLink = h('a', { class: 'btn-link small sv-open-link', href: wordHref, onclick: () => s.close() }, 'Open word page →');

    if (inLearning && !lineSaved) {
      fill(actionsBox,
        h('button', { type: 'button', class: 'sv-ans sv-learn', onclick: keepLine },
          h('b', null, `Add this line to “${w.lemma}”`),
          h('span', { class: 'sv-sub' }, 'saves this sentence as an extra example · no new cards')),
        movePick(),
        openWordLink);
    } else if (inLearning && lineSaved) {
      fill(actionsBox,
        meaningDirty
          ? h('button', { type: 'button', class: 'sv-ans sv-learn', onclick: saveMeaningOnly },
            h('b', null, 'Save meaning'),
            h('span', { class: 'sv-sub' }, `updates “${w.lemma}”`))
          : h('a', { class: 'sv-ans sv-soft-cta', href: wordHref, onclick: () => s.close() },
            h('b', null, `Open “${w.lemma}” →`),
            h('span', { class: 'sv-sub' }, 'view stages, forms and cards')),
        movePick(),
        h('span', { class: 'tiny muted', style: { textAlign: 'center' } }, `This sentence is already saved on “${w.lemma}”.`));
    } else if (isKnown) {
      fill(actionsBox,
        startPick(),
        h('button', { type: 'button', class: 'sv-ans sv-learn', onclick: learnAgain },
          h('b', null, 'Learn it after all'),
          h('span', { class: 'sv-sub' }, 'brings it back into review, with this sentence')),
        openWordLink);
    } else {
      const sub = chosen().length || startStage() > 1
        ? `saves ${isPhrase ? 'this phrase' : 'the word'}, with this sentence, to practise`
        : 'saved to your Inbox, to practise later';
      fill(actionsBox,
        startPick(),
        h('button', { type: 'button', class: 'sv-ans sv-learn', onclick: () => save() }, h('b', null, 'Learn it'), h('span', { class: 'sv-sub' }, sub)),
        h('button', { type: 'button', class: 'sv-ans glass', onclick: markKnown }, h('b', null, 'I know it'), h('span', { class: 'sv-sub' }, 'counts as known · out of review')));
    }
  }

  function draw() {
    drawHead();
    drawBody();
  }

  function togglePhrase(t) {
    const inside = t.start >= a && t.end <= b;
    const ends = inside && (t.start === a || t.end === b);
    if (!inside) { a = Math.min(a, t.start); b = Math.max(b, t.end); }
    else if (ends && inRange().length > 1) {
      if (t.start === a) a = toks.find((x) => x.start > t.start).start;
      else b = [...toks].reverse().find((x) => x.end < t.end).end;
    } else return;
    if (!edited) lemma.value = suggest();
    meaningEdited = false;
    syncMeaning();
    onChange?.({ seg: picked.seg, start: a, end: b });
    draw();
  }
  lemma.addEventListener('input', () => {
    edited = true;
    lookup.href = lookupUrl(l, lemma.value.trim() || tapped());
    if (!meaningEdited) syncMeaning();
    drawBody();
  });
  meaning.addEventListener('input', () => {
    meaningEdited = true;
    drawBody();
  });

  function newCapture(withMeaning) {
    const capture = captureFromSegment({ id: newId(), lang: l.id, sourceId: src.id, segments: segs, segIndex: picked.seg, start: a, end: b, lemma: lemma.value.trim() || tapped(), meaning: withMeaning ? meaning.value.trim() : '', url: src.url || null, now: Date.now() });
    if (capture.page == null && src.type === 'book' && src.progress) capture.page = src.progress;
    return capture;
  }
  // A word she's already learning: one tap keeps this line with it (and any meaning edit), no new cards.
  function keepLine() {
    const capture = newCapture(true);
    const key = `word:${l.id}:${capture.lemma}`;
    const trimmed = meaning.value.trim();
    if (trimmed && store.get(key) && trimmed !== (store.get(key).meaning || '').trim()) {
      store.update(key, (x) => ({ ...x, meaning: trimmed, meaningFrom: null }));
    }
    q.saveCapture(store, capture, []);
    store.update(`capture:${capture.id}`, (c) => ({ ...c, inbox: false }));
    feel.check(store);
    onSaved?.(fold(capture.lemma));
    s.close();
    toast(['Added this line to ', h('b', null, capture.lemma), '.']);
  }
  function saveMeaningOnly() {
    const curLemma = fold(lemma.value.trim() || tapped());
    const key = `word:${l.id}:${curLemma}`;
    const trimmed = meaning.value.trim();
    if (store.get(key)) store.update(key, (x) => ({ ...x, meaning: trimmed, meaningFrom: null }));
    s.close();
    toast(['Updated ', h('b', null, curLemma), '.']);
  }
  // Move a word she's already learning up, at once, with Undo. Its cards keep their schedules.
  function moveTo(stage) {
    const curLemma = fold(lemma.value.trim() || tapped());
    const trimmed = meaning.value.trim();
    feel.tap(store);
    // before closing, so the text behind repaints with the new stage
    undoToast([h('b', null, curLemma), ` moved to ${STAGE[stage].name}.`], store, () => {
      const key = `word:${l.id}:${curLemma}`;
      if (meaningEdited && trimmed && trimmed !== (store.get(key)?.meaning || '').trim()) store.update(key, (x) => ({ ...x, meaning: trimmed, meaningFrom: null }));
      q.setWordStage(store, l.id, curLemma, stage);
    });
    onSaved?.(curLemma);
    s.close();
  }
  function learnAgain() {
    save({ again: true });
  }
  function save({ again = false } = {}) {
    const stage = startStage();
    const capture = newCapture(true);
    const key = `word:${l.id}:${capture.lemma}`;
    const trimmed = meaning.value.trim();
    const ways = chosen();
    q.saveCapture(store, capture, ways, { suggested: suggest() });
    if (trimmed && store.get(key) && trimmed !== (store.get(key).meaning || '').trim()) {
      store.update(key, (x) => ({ ...x, meaning: trimmed, meaningFrom: null }));
    }
    // Past Seen (or back from Known) the word is placed, which also gives it a card if it has none.
    const placed = stage > 1 || again;
    if (placed) q.setWordStage(store, l.id, capture.lemma, stage);
    const practised = placed || ways.length > 0;
    store.update(`capture:${capture.id}`, (c) => ({ ...c, inbox: !practised }));
    feel.check(store);
    onSaved?.(fold(capture.lemma));
    s.close();
    toast(practised ? ['Saved ', h('b', null, capture.lemma), stage > 1 ? ` at ${STAGE[stage].name}, with this sentence, to practise.` : ', with this sentence, to practise.'] : ['Saved ', h('b', null, capture.lemma), ' to your Inbox.']);
  }
  function markKnown() {
    const lm = lemma.value.trim() || tapped();
    q.markKnown(store, l.id, lm);
    feel.check(store);
    onSaved?.(fold(lm));
    s.close();
    toast(['Counted ', h('b', null, lm), ' as known.']);
  }

  const s = sheet(h('div', { class: 'stack sv' }, head, sentenceBox, meaningField, actionsBox), { label: 'Save this word', onClose });
  draw();
}

/* ── Inbox ────────────────────────────────────────────────────────────────────────────────── */

export function inboxView(app, { lang: id }) {
  const { store } = app;
  const l = q.lang(store, id);
  const items = q.inbox(store, id);
  const waysFor = (c) => {
    const src = c.sourceId ? store.get(`source:${c.sourceId}`) : null;
    const st = c.lemma ? q.stageMap(store, id).get(fold(c.lemma)) ?? 0 : 0;
    return defaultPracticeKinds({ signed: l.signed, hasSentence: !!clozeParts(c), hasTime: c.t != null && !!src?.youtubeId, stage: st, prefs: q.settings(store).practice });
  };

  const row = (c) => {
    const src = c.sourceId ? store.get(`source:${c.sourceId}`) : null;
    const meaning = input({ value: c.meaning || '', placeholder: 'meaning', onchange: (e) => store.update(`capture:${c.id}`, (x) => ({ ...x, meaning: e.target.value.trim() })) });
    const lemma = input({ value: c.lemma || '', placeholder: 'filed as', style: { fontWeight: 700 }, onchange: (e) => store.update(`capture:${c.id}`, (x) => ({ ...x, lemma: fold(e.target.value) })) });
    const sentence = c.sentence && c.span ? marked(c.sentence, c.span) : c.sentence;
    return h('section', { class: 'card pad-s stack s' },
      h('div', { class: 'row between' },
        h('span', { class: 'tiny muted ellipsis' }, [src?.title || (c.via === 'phone' ? 'From your phone' : c.via === 'extension' ? 'From the browser' : 'Saved by hand'), c.t != null ? formatTime(c.t) : '', ago(c.createdAt)].filter(Boolean).join(' · ')),
        h('button', { class: 'x', style: { width: '32px', height: '32px' }, 'aria-label': 'Delete', onclick: () => undoToast('Capture deleted.', store, () => store.remove(`capture:${c.id}`)) }, icon('trash', 15))),
      sentence && h('div', null, sentence),
      c.unsure && h('span', { class: 'tiny', style: { color: 'var(--rose-ink)' } }, 'Spelling not checked: fix it before learning.'),
      c.note && h('div', { class: 'small muted' }, c.note),
      h('div', { class: 'grid2', style: { gap: '8px' } }, lemma, meaning),
      h('div', { class: 'row wrap', style: { gap: '6px' } },
        smallButton('Learn it', {
          class: 'btn-small solid',
          onclick: () => {
            const cap = { ...store.get(`capture:${c.id}`), unsure: false };
            if (!(cap.lemma || cap.text || '').trim()) { lemma.focus(); return toast('Add the word first.'); }
            const made = q.saveCapture(store, { ...cap, inbox: false }, waysFor(cap));
            toast(made.length ? ['Saved ', h('b', null, cap.lemma || cap.text), ' to practise.'] : ['Filed ', h('b', null, cap.lemma || cap.text), ' with your words, nothing to practise yet.']);
          },
        }),
        src && smallButton('Open source', { class: 'btn-small plain', href: `#/l/${id}/source/${src.id}` }),
        h('a', { class: 'btn-small plain', href: lookupUrl(l, c.lemma || c.text), target: '_blank', rel: 'noopener' }, 'Look up ', icon('external', 12))));
  };

  const needMeaning = items.filter((c) => !c.meaning);
  return {
    el: screen({
      back: { href: `#/l/${id}/library`, label: 'Library' }, tag: l.name, title: 'Inbox',
      body: items.length ? [
        needMeaning.length > 0 && h('div', { class: 'card pad-s row wrap' },
          smallButton(`Fill ${plural(Math.min(40, needMeaning.length), 'meaning')}`, { onclick: () => claudeMeanings(app, l, needMeaning.slice(0, 40)) })),
        h('div', { class: 'stack' }, items.map(row)),
      ] : h('div', { class: 'card pad empty-note muted stack s' },
        h('span', null, 'Nothing to sort. Words you save from the browser extension or your phone land here.'),
        app.cloud?.user?.()
          ? h('span', { class: 'small' }, 'Sent something from the browser and it isn’t here? ', h('button', { class: 'btn-link small', onclick: () => app.cloud.syncNow().then(() => app.rerender()) }, 'Check now'), '.')
          : h('span', { class: 'small' }, 'Words from the browser and your phone wait in your account until you sign in here: ', h('a', { href: '#/settings' }, 'Settings → Sign in'), '.')),
      foot: items.length > 0 && roseButton(`Learn all ${items.length}`, {
        onclick: () => {
          const all = q.inbox(store, id).filter((c) => (c.lemma || c.text || '').trim());
          if (!all.length) return toast('Add a word to each capture first.');
          let any = 0;
          for (const c of all) any += q.saveCapture(store, { ...c, inbox: false, unsure: false }, waysFor(c)).length;
          toast(any ? `Saved ${plural(all.length, 'word')} to practise.` : `Filed ${plural(all.length, 'word')} with your words.`);
        },
      }),
    }),
  };
}

/** Fill meanings: ask the AI assistant directly when the connector is set up, with copy-and-paste collapsed underneath. */
export function claudeMeanings(app, l, caps) {
  const hasConn = q.connectorUsed(app.store);
  const phrase = `Fill in meanings for my unsorted ${l.code === 'es' ? 'Spanish' : l.name} words in Palabrista`;
  const viaConnector = hasConn && h('div', { class: 'ask-ai stack s' },
    h('b', null, 'Ask your AI assistant'),
    h('span', { class: 'small' }, '“', phrase, '”'),
    h('span', { class: 'tiny muted' }, 'It fills in meanings, examples and notes on your words. They show up at the next sync.'),
    smallButton('Copy that', { class: 'btn-small solid', onclick: async () => toast((await copyText(phrase)) ? 'Copied. Paste it into your AI assistant.' : 'Copy failed.') }));
  const prompt = meaningsPrompt(caps, l.code === 'es' ? 'Spanish' : l.name);
  const reply = textarea({ placeholder: "Paste your AI assistant's reply here", style: { minHeight: '140px' } });
  const out = h('p', { class: 'small', style: { margin: 0 } });
  const pasteFlow = [
    h('p', { class: 'small muted', style: { margin: 0 } }, `1. Copy the prompt (${plural(caps.length, 'word')}, each with its sentence). 2. Paste it into your AI assistant. 3. Paste the reply below.`),
    smallButton('Copy the prompt', { class: 'btn-small solid', onclick: async () => toast((await copyText(prompt)) ? 'Copied. Paste it into your AI assistant.' : 'Copy failed.') }),
    reply, out,
    roseButton('Fill them in', {
      onclick: () => {
        const got = parseMeanings(reply.value, caps.length);
        if (!got.length) return (out.textContent = "Couldn't find the meanings in that. Paste the assistant's whole reply.");
        for (const g of got) {
          const c = caps[g.index];
          app.store.update(`capture:${c.id}`, (x) => x && { ...x, meaning: g.meaning, lemma: g.lemma ? fold(g.lemma) : x.lemma, note: [x.note, g.note].filter(Boolean).join(' · ') });
          const rawText = (c.text || '').trim();
          if (g.lemma && rawText && fold(g.lemma) !== c.lemma && !/\s/.test(rawText)) app.store.put(`lemmafix:${l.id}:${fold(rawText)}`, { lang: l.id, form: fold(rawText), lemma: fold(g.lemma) });
          if (g.pos) q.ensureWord(app.store, l.id, g.lemma || c.lemma, { meaning: g.meaning, pos: g.pos });
        }
        s.close();
        toast(`Filled ${plural(got.length, 'meaning')}.`);
      },
    }),
  ];
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, 'Fill in meanings'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    viaConnector,
    hasConn
      ? h('details', { class: 'pl-prompt' }, h('summary', { class: 'small' }, 'Or copy and paste instead'), h('div', { class: 'stack', style: { marginTop: '10px' } }, ...pasteFlow))
      : pasteFlow), { label: 'Fill in meanings' });
}
