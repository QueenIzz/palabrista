// The Library (sources), adding to it, a source's page with its transcript reader, and the Inbox.

import { h, undoToast, fitText, fill, screen, langNav, roseButton, smallButton, sheet, field, input, textarea, icon, toast, plural, toggles, marked, ago, STAGE, copyText } from '../ui.js';
import * as q from '../../data/queries.js';
import { activeTimer, activeWithin, timeCarry, sourceTimer, startSourceTimer, stopSourceTimer } from '../timer.js';
import { newId } from '../../data/keys.js';
import { tokenize, fold, findPhrases, suggestIdiom, sentenceAround } from '../../model/text.js';
import { parseTranscript, detectFormat, formatTime, fromChapters, isPlaceNote, placeStart, placeNote, activeSegmentIndex, followScrollTop } from '../../model/transcript.js';
import { parseMediaUrl, typeForLink, sourceIdForUrl, findSourceForMedia, isSpotifyCollection } from '../../model/media.js';
import { playableOf, canClipCapture, transcriptOffsetSec, effectiveSegmentTime, hasTimingDrift } from '../../model/playable.js';
import { buildLrclibGetUrl, buildLrclibSearchUrl, cleanTrackTitle, rankLrclibMatches, transcriptFromLrclib } from '../../model/lyrics.js';
import { captureFromSegment, clozeParts, defaultPracticeKinds } from '../../model/capture.js';
import { meaningsPrompt, parseMeanings } from '../../model/claude.js';
import { mountPlayer } from '../player.js';
import { createPodcastJobs } from '../podcastJobs.js';
import { podcastPicker, findSpotifySource, addSpotifyItem, spotifyArt as art, spotifyText as text } from './podcastPicker.js';
import { isPodcastEpisode, knowsEpisode, rssOf, resolveRequest, transcriptFromPaste, isAutoTranscript, computeOffsetSec, round1, timingLabel, problemCode } from '../../model/podcast.js';
import { discoverFor } from '../../data/discover.js';
import { readerView } from './reader.js';
import { readBookFile, splitParagraphs } from '../books.js';
import * as feel from '../feel.js';

// Every type an item can have. Add to library offers fewer (LINK_TYPES, TEXT_TYPES): the others stay for
// items she already has, and social for a pasted Instagram link.
export const TYPES = {
  video: { label: 'Video', ic: 'YT', bg: '#E4F3F7', verb: 'Watch' },
  show: { label: 'Show / TV', ic: 'TV', bg: '#FCE2DA', verb: 'Watch' },
  audio: { label: 'Podcast / audio', ic: 'Pd', bg: '#E4F3F7', verb: 'Listen' },
  song: { label: 'Song', ic: '♪', bg: '#FCE2DA', verb: 'Listen' },
  book: { label: 'Book', ic: 'Bk', bg: '#F5F6F4', verb: 'Read' },
  story: { label: 'Story', ic: 'St', bg: '#F5F6F4', verb: 'Read' },
  article: { label: 'Article / web', ic: 'Ar', bg: '#F5F6F4', verb: 'Read' },
  social: { label: 'Instagram / social', ic: 'IG', bg: '#FCE2DA', verb: 'Watch' },
  class: { label: 'Class / tutor', ic: 'Cl', bg: '#E4F3F7', verb: 'Go' },
  other: { label: 'Other', ic: '·', bg: '#F5F6F4', verb: 'Use' },
};

const LINK_TYPES = ['video', 'show', 'audio', 'song', 'book', 'article'];
const TEXT_TYPES = ['article', 'story', 'book'];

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
const typeGroup = { watch: ['video', 'show', 'social', 'class'], read: ['book', 'story', 'article'], listen: ['audio', 'song'] };
const TYPE_ICON = { video: 'yt', show: 'tv', audio: 'pod', song: 'music', book: 'book', story: 'book', article: 'article', social: 'yt', class: 'tv', other: 'article' };
const TYPE_TINT = { video: '#E4F3F7', show: '#FCE2DA', audio: '#E4F3F7', song: '#FCE2DA', book: '#F1EEE6', story: '#F1EEE6', article: '#F5F6F4', social: '#FCE2DA', class: '#E4F3F7', other: '#F5F6F4' };
const SHORT = { video: 'YouTube', show: 'Show', audio: 'Podcast', song: 'Song', book: 'Book', story: 'Story', article: 'Article', social: 'Social', class: 'Class', other: 'Other' };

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
  const bar = (s) => { const p = s.type === 'song' ? null : progressPart(s); return p != null && h('div', { class: `lib-bar${s.status === 'done' ? ' done' : ''}` }, h('div', { style: { width: `${Math.round(p * 100)}%` } })); };
  const savedLine = (s) => { const n = savedOf(s).length; const st = starsOf(s); return n ? h('span', { class: 'small' }, h('b', null, `${n} saved`), st ? [' · ', h('span', { class: 'star-n' }, `★ ${st}`)] : '') : h('b', { class: 'small' }, 'Nothing saved yet'); };
  const sub = (s) => [s.type === 'video' ? (s.level || '') : SHORT[s.type], s.artist || s.showTitle, s.status === 'done' ? 'finished' : s.status === 'want' ? `Want to ${(TYPES[s.type] || TYPES.other).verb.toLowerCase()}` : s.progress].filter(Boolean).join(' · ');

  const emptyHint = (s) => {
    if (s.type === 'song') return 'Open to find lyrics and tap words as you listen.';
    const kind = playableOf(s)?.kind;
    return kind ? `Add a transcript to tap words as you ${kind === 'youtube' ? 'watch' : 'listen'}.` : 'Add its link to watch it here with a transcript.';
  };
  const card = (s) => {
    const last = savedOf(s).find((c) => c.sentence);
    return h('a', { class: 'lib-card', href: `#/l/${id}/source/${s.id}` }, tile(s),
      h('b', { class: 'lib-title' }, s.title), h('span', { class: 'small muted' }, sub(s) || ' '), bar(s), savedLine(s),
      last ? h('span', { class: 'small muted lib-quote' }, `“${last.sentence}”`) : !savedOf(s).length && h('span', { class: 'small muted' }, emptyHint(s)));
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
        h('span', { class: 'small muted' }, [SHORT[hero.type], hero.artist || hero.showTitle, hero.touchedAt ? `you left off ${ago(hero.touchedAt)}` : ''].filter(Boolean).join(' · ')),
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

  const canImport = !!app.spotify?.configured?.();
  if (query.spotify === 'import') {
    // Asked for by the address (Settings): once, so take it out of there first.
    const { spotify: _, ...rest } = query;
    const clean = `#/l/${id}/library${Object.keys(rest).length ? `?${new URLSearchParams(rest)}` : ''}`;
    history.replaceState(null, '', clean);
    setTimeout(() => location.hash === clean && !document.querySelector('.sheet-wrap') && spotifyImportSheet(app, l), 0);
  }

  const chip = (label, on, to) => h('a', { class: `chip-p${on ? ' on' : ''}`, href: href(to) }, label);
  const filters = h('div', { class: 'row lib-filters' },
    // On a phone, two rows: how far along, then what kind (tap it again for all).
    h('div', { class: 'chips' },
      wide && [chip('All', !t, { t: '' }), chip('Watch', t === 'watch', { t: 'watch' }), chip('Read', t === 'read', { t: 'read' }), chip('Listen', t === 'listen', { t: 'listen' }), h('span', { class: 'vsep' })],
      chip('Now', f === 'using', { f: '' }), chip('Want', f === 'want', { f: 'want' }), chip('Finished', f === 'done', { f: 'done' }), chip('Everything', f === 'all', { f: 'all' })),
    !wide && h('div', { class: 'chips' },
      chip('Watch', t === 'watch', { t: t === 'watch' ? '' : 'watch' }), chip('Read', t === 'read', { t: t === 'read' ? '' : 'read' }), chip('Listen', t === 'listen', { t: t === 'listen' ? '' : 'listen' })),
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
            h('div', { class: 'row', style: { gap: '10px' } }, h('a', { class: 'btn-white main', href: `#/l/${id}/library/new` }, '+ Add to library'), h('button', { class: 'btn-glass', onclick: findSheet }, icon('search', 16), ' Find something new'), canImport && h('button', { class: 'btn-glass', onclick: () => spotifyImportSheet(app, l) }, icon('music', 16), ' Import from Spotify'))),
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
        canImport && h('button', { class: 'sp-open glass', onclick: () => spotifyImportSheet(app, l) }, icon('music', 16), 'Import from Spotify', h('span', { 'aria-hidden': 'true' }, '→')),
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
  const askedPodcast = !old && /[?&]type=audio/.test(location.hash); // back from connecting Spotify
  if (askedPodcast) mode = 'link';
  const st = { type: old?.type || (askedPodcast ? 'audio' : 'video'), status: old?.status || 'using' };
  let more = !!old;
  const link = input({ value: old?.url || '', inputmode: 'url' });
  const title = input({ placeholder: 'Dreaming Spanish · La Navidad', value: old?.title || '' });
  const progress = input({ placeholder: 'S1 E3, p. 112, 18:40…', value: old?.progress || '' });
  const notes = textarea({ placeholder: 'Who recommended it, what level, anything', value: old?.notes || '', style: { minHeight: '70px' } });
  const typeRow = h('div', { class: 'toggles' });
  const statusRow = h('div', { class: 'toggles' });
  const detected = h('span', { class: 'small muted' });
  const importRow = h('div', { hidden: true }); // under the hint, for a link to a whole list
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
    return /^(?:www\.)?(?:youtube\.com|youtu\.be|m\.youtube\.com|instagram\.com|netflix\.com|open\.spotify\.com|spotify\.link)\//i.test(s) ? `https://${s}` : s;
  };

  // A podcast is picked from Spotify right here, or its link pasted under that.
  let picker = null;
  const picking = () => !old && mode === 'link' && st.type === 'audio' && !!app.spotify?.configured?.();
  const linkBits = h('div', { class: 'stack' }); // what a pasted link needs, once there is one
  const linkAbout = h('div', { class: 'stack' }); // its title and details
  const linkHead = h('h2', { class: 'pp-h' });
  const foot = h('button', { class: 'sv-ans sv-learn', onclick: () => save() }, h('b', null, old ? 'Save' : 'Add it'), footSub);
  let drawnPicking = false;
  const syncPicking = () => {
    if (picking() !== drawnPicking) {
      const typingLink = document.activeElement === link;
      draw();
      if (typingLink) link.focus({ preventScroll: true });
    }
    const m = parseMediaUrl(normLink(link.value));
    const has = !!link.value.trim();
    const wholeShow = !old && mode === 'link' && m?.kind === 'spotify' && m.spotifyType === 'show';
    linkBits.hidden = picking() && !has;
    linkAbout.hidden = wholeShow;
    if (picking()) linkHead.textContent = picker.connected() ? 'Have the link already?' : 'Or paste an episode link';
    // Each episode in the list has its own + Add, and a whole podcast can't be added.
    foot.hidden = wholeShow || (picking() && !has);
  };

  const drawChoices = () => {
    const offered = mode === 'link' ? LINK_TYPES : TEXT_TYPES;
    const keys = offered.includes(st.type) ? offered : [...offered, st.type]; // what it already is always shows
    typeRow.replaceChildren(...keys.map((k) => h('button', { type: 'button', class: `tog${st.type === k ? ' on' : ''}`, onclick: () => { st.type = k; drawChoices(); syncPicking(); } }, TYPES[k].label)));
    statusRow.replaceChildren(...Object.entries(STATUS).map(([k, t]) => h('button', { type: 'button', class: `tog${st.status === k ? ' on' : ''}`, onclick: () => { st.status = k; drawChoices(); } }, k === 'using' ? nowLabel(st.type) : t)));
  };
  // What Spotify says about the link in the box: its title fills in, the rest is saved with the item.
  let meta = null; // { url, title, artist?, showTitle?, artwork?, durationSec? }
  let metaJob = null;
  let linkTitle = ''; // the title a link filled in, so the next link may replace it
  let saving = false;
  let gone = false;
  const spotifyNote = (m) => {
    if (m.spotifyType === 'show') return 'That’s the whole podcast. Paste the link of one episode instead.';
    if (isSpotifyCollection(m)) return 'Playlists and albums can be imported item-by-item from Import from Spotify.';
    if (m.spotifyType === 'track') return 'Spotify song: opens with the player and lyrics lookup.';
    if (m.spotifyType === 'episode') return 'Spotify podcast episode: opens with audio and automatic transcript lookup.';
    if (m.spotifyType !== 'short') return '';
    return app.cloud?.user?.() ? 'Spotify short link: looking it up…' : 'Spotify short link: paste the full open.spotify.com link, or sign in so Palabrista can resolve it.';
  };
  const offerImport = (m) => {
    importRow.hidden = !isSpotifyCollection(m) || m.spotifyType === 'show'; // a podcast: only its episodes can be added
    if (importRow.hidden) return;
    const playlist = m.spotifyType === 'playlist';
    fill(importRow, smallButton('Open Import from Spotify →', { type: 'button', onclick: () => spotifyImportSheet(app, l, {
      initialTab: playlist ? 'playlists' : 'liked',
      playlistId: playlist ? m.spotifyId : null,
      playlistName: playlist ? title.value.trim() : '',
    }) }));
  };
  const lookUpSpotify = (m) => {
    metaJob = spotifyMeta(app, m).then((got) => {
      if (parseMediaUrl(normLink(link.value))?.url !== m.url) return; // she has moved on to another link
      if (!got) {
        if (m.spotifyType === 'short' && app.cloud?.user?.()) detected.textContent = 'Couldn’t look that link up. Paste the full open.spotify.com link.';
        return;
      }
      meta = got;
      if (got.url !== m.url) { // a short link, now that we know where it goes
        const real = parseMediaUrl(got.url);
        link.value = got.url;
        st.type = typeForLink(real);
        detected.textContent = spotifyNote(real);
        offerImport(real);
        drawChoices();
        syncPicking();
      }
      if (got.title && (!title.value.trim() || title.value === linkTitle)) title.value = linkTitle = got.title;
    });
  };
  link.addEventListener('input', () => {
    metaJob = null;
    const m = parseMediaUrl(normLink(link.value));
    offerImport(m);
    if (!m) {
      detected.textContent = '';
      return syncPicking();
    }
    // Any other site can be a podcast's too, when she has said that's what it is.
    if (!(picking() && m.kind === 'web')) st.type = typeForLink(m);
    if (m.kind === 'spotify' && (m.spotifyType === 'short' || m.spotifyId?.length >= 22)) lookUpSpotify(m);
    detected.textContent = m.kind === 'spotify' ? spotifyNote(m) : m.kind === 'youtube' ? 'YouTube video: it will play next to its transcript.' : m.kind === 'instagram' ? 'Instagram: save moments by time while you watch on your phone.' : m.kind === 'netflix' ? 'Netflix: save lines with the browser extension while watching on a computer.' : '';
    drawChoices();
    syncPicking();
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
    const pick = drawnPicking = picking();
    if (pick) picker ||= podcastPicker(app, l, { returnTo: `#/l/${id}/library/new?type=audio`, onConnected: () => !gone && syncPicking() });
    link.placeholder = pick ? 'https://open.spotify.com/episode/…' : 'Paste a link (YouTube, Instagram, podcast, article)…';
    const what = h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'What is it'), typeRow);
    const details = [
      !more && h('button', { type: 'button', class: 'add-more', onclick: () => { more = true; draw(); } }, h('b', null, 'More details ▾'), h('span', { class: 'tiny muted' }, 'status, where you are, notes')),
      more && [
        h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'Status'), statusRow),
        field('Where you are', progress),
        field('Notes', notes)]];
    if (mode === 'link') {
      fill(linkAbout, field('Title', title), details);
      fill(linkBits, detected, importRow, linkAbout);
    }
    fill(body,
      !old && h('div', { class: 'add-modes', role: 'tablist' },
        [['link', 'Add a link'], ['text', 'Paste text'], ['file', 'Add a file']].map(([k, t]) => h('button', {
          type: 'button', role: 'tab', 'aria-selected': String(mode === k), class: `add-mode${mode === k ? ' on' : ''}`,
          onclick: () => {
            mode = k;
            localStorage.setItem(MODE_KEY, k);
            if (k !== 'link' && !TEXT_TYPES.includes(st.type)) st.type = 'article';
            if (k === 'link' && !LINK_TYPES.includes(st.type)) st.type = 'article'; // a story, back from Paste text
            drawChoices();
            draw();
            if (k === 'text') textBox.focus();
          },
        }, t))),
      mode === 'link' && [what, pick
        ? [picker.el, h('section', { class: 'stack s pp-link' },
          linkHead, link,
          h('p', { class: 'sp-note' }, 'In Spotify, open the ', h('b', null, 'episode'), ' (not the podcast), then ', h('b', null, 'Share → Copy link'), '.')), linkBits]
        : [field('Link', link), linkBits]],
      mode === 'text' && h('label', { class: 'field' }, h('span', { class: 'field-l' }, 'The text · a story, an article, a chapter'), textBox, textCount),
      mode === 'file' && fileBox(),
      mode !== 'link' && [h('label', { class: 'field' }, h('span', { class: 'field-l' }, 'Title · optional'), title), what, details],
      old && h('div', { class: 'row wrap', style: { gap: '16px' } },
        store.has(`transcript:${old.id}`) && h('button', {
          type: 'button',
          class: 'btn-link small', style: { color: 'var(--muted)' },
          onclick: () => {
            if (isPodcastEpisode(old)) removePodcastTranscript(store, old.id);
            else undoToast(old.type === 'song' ? 'Lyrics removed.' : playableOf(old) ? 'Transcript removed: paste the new one.' : 'Text removed: paste the new one.', store, () => {
              store.remove(`transcript:${old.id}`);
            });
            app.go(`#/l/${id}/source/${old.id}`);
          },
        }, old.type === 'song' ? 'Replace lyrics' : playableOf(old) ? 'Replace transcript' : 'Replace text'),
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
    if (pick) picker.update();
    syncPicking();
  }

  const putSource = (newSid, extra) => {
    const existing = store.get(`source:${newSid}`);
    store.put(`source:${newSid}`, {
      ...(old || {}), ...(existing || {}), // as it is now: a podcast's audio may have arrived while she was editing
      id: newSid, lang: id, type: st.type, status: st.status,
      // Adding a link she already has keeps her place and notes unless she typed new ones.
      progress: progress.value.trim() || (!old && existing?.progress) || '', notes: notes.value.trim() || (!old && existing?.notes) || '',
      createdAt: old?.createdAt || existing?.createdAt || Date.now(), touchedAt: Date.now(),
      ...extra,
    });
  };
  const save = async () => {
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
    if (saving) return;
    if (metaJob) { // paste and Add in one go: give Spotify a moment to say what it is
      saving = true;
      await Promise.race([metaJob, new Promise((r) => setTimeout(r, 2500))]);
      saving = false;
    }
    const rawLink = normLink(link.value);
    const m = rawLink ? parseMediaUrl(rawLink) : null;
    if (!old && m?.kind === 'spotify' && m.spotifyType === 'show') return; // a short link that turned out to be a whole podcast: the note says so
    if (!title.value.trim() && !m) return (picking() ? link : title).focus();
    let newSid = old?.id || (m ? findSourceForMedia(q.sources(store, id), m)?.id || sourceIdForUrl(m) : newId());
    if (!old) {
      const ex = store.get(`source:${newSid}`);
      if (ex && ex.lang !== id) newSid = newId();
    }
    // Another recording: what belonged to the old one goes.
    const moved = old && (m?.url || '') !== (parseMediaUrl(old.url || '')?.url || '');
    const about = meta && meta.url === m?.url ? Object.fromEntries(['artist', 'showTitle', 'artwork', 'durationSec'].filter((k) => meta[k]).map((k) => [k, meta[k]])) : {};
    putSource(newSid, {
      title: title.value.trim() || m.url, url: m?.url || '', youtubeId: m?.kind === 'youtube' ? m.id : null,
      ...(moved ? { rss: null, artwork: '', durationSec: null, artist: '', showTitle: '', transcriptOffset: null, autoTranscript: null } : {}),
      ...about,
    });
    if (!gone) app.go(`#/l/${id}/source/${newSid}`);
  };

  if (mode !== 'link' && !TEXT_TYPES.includes(st.type)) st.type = 'article';
  drawChoices();
  countText();
  draw();
  // The account can finish loading after this screen is drawn, and Spotify's connection belongs to it.
  let signedIn = !!app.cloud?.user?.();
  const offStatus = !old && app.cloud?.onStatus?.(() => {
    const now = !!app.cloud.user();
    if (now === signedIn) return;
    signedIn = now;
    if (picking()) { picker.update(); syncPicking(); }
  });
  return {
    el: screen({
      back: { href: old ? `#/l/${id}/source/${old.id}` : `#/l/${id}/library`, label: old ? 'Back' : 'Library' }, tag: l.name, title: old ? 'Edit' : 'Add to library',
      body: h('section', { class: 'card pad stack add-card' }, body),
      foot,
    }),
    // A sync mustn't wipe what she's in the middle of adding.
    ...(old ? {} : { update: () => { if (picking()) { picker.update(); syncPicking(); } } }),
    destroy: () => { readSeq++; gone = true; offStatus?.(); picker?.destroy(); },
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

/** What Spotify says about a link: from her own connection when there is one, else its public card. Null when neither answers. */
async function spotifyMeta(app, m) {
  const fromApi = async (x) => {
    if (!x.spotifyId || !app.spotify?.connected?.()) return null;
    try {
      return x.spotifyType === 'track' ? await app.spotify.getTrack(x.spotifyId) : x.spotifyType === 'episode' ? await app.spotify.getEpisode(x.spotifyId) : null;
    } catch {
      return null;
    }
  };
  const got = await fromApi(m);
  if (got) return got;
  if (!app.cloud?.user?.()) return null;
  try {
    const r = await app.cloud.client.invoke('palabrista-media', { action: 'oembed', url: m.url });
    const real = parseMediaUrl(r?.canonicalUrl) || m;
    const more = real.url === m.url ? null : await fromApi(real);
    return more || { url: real.url, title: r?.title || '', artwork: r?.artwork || '' };
  } catch {
    return null;
  }
}

/* ── Import from Spotify ──────────────────────────────────────────────────────────────────── */

const IMPORT_TABS = [['liked', 'Liked Songs'], ['playlists', 'Playlists'], ['episodes', 'Saved Episodes'], ['now', 'Now Playing']];
const IMPORT_EMPTY = {
  liked: 'No liked songs yet. Songs you like in Spotify show up here.',
  playlists: 'No playlists yet. Ones you make or follow in Spotify show up here.',
  episodes: 'No saved episodes yet. Episodes you save in Spotify show up here.',
  now: 'Nothing is playing right now. Start something in Spotify, then check again.',
  playlist: 'Nothing to import from this playlist.',
};
const EDITORIAL = 'Spotify hides its own editorial playlists from personal apps — copy songs into one of your own playlists to import them.';

/** Her liked songs, playlists, saved episodes and what's playing, each one tap from the Library. */
export function spotifyImportSheet(app, l, { initialTab = 'liked', playlistId = null, playlistName = '' } = {}) {
  const { store } = app;
  const sp = app.spotify;
  const show = (...body) => sheet(h('div', { class: 'stack sp-import' },
    h('div', { class: 'sheet-head' }, h('h2', null, 'Import from Spotify'), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    body), { label: 'Import from Spotify', onClose: () => { closed = true; } });
  const settingsButton = (label) => h('button', { type: 'button', class: 'btn-coral', onclick: () => { s.close(); app.go('#/settings?s=spotify'); } }, label);
  const message = (text, action, title) => h('div', { class: 'sp-empty', role: 'status' }, title && h('b', null, title), h('p', { class: 'sp-note' }, text), action);
  let closed = false;
  let s;
  if (!sp?.connected?.()) {
    s = show(message('Connect it once in Settings, then add your liked songs, playlists and saved podcast episodes from here.', settingsButton('Open Settings → Spotify'), 'Connect Spotify first'));
    return s;
  }

  let tab = IMPORT_TABS.some(([k]) => k === initialTab) ? initialTab : 'liked';
  let playlist = playlistId ? { id: playlistId, name: playlistName } : null; // the one she's looking into
  const nowBox = h('div', { class: 'sp-now', hidden: true });
  const tabsBox = h('div', { class: 'seg-pill sp-tabs', role: 'group', 'aria-label': 'What to import' });
  const listBox = h('div', { class: 'sp-list' });

  /* one item */
  const find = (item) => findSpotifySource(app, l, item);
  const buttons = []; // the same song can be in the banner and in a list: they change together
  const add = (item) => {
    const src = addSpotifyItem(app, l, item);
    for (const b of buttons) if (b.url === item.url) b.sync();
    toast(['Added “', src.title, '” to Library. ', h('a', { href: `#/l/${l.id}/source/${src.id}` }, h('b', null, 'Open →'))]);
  };
  const addButton = (item) => {
    let justAdded = 0; // a double tap on Add shouldn't leave the sheet
    const btn = h('button', { type: 'button', onclick: () => {
      const src = find(item);
      if (!src) { justAdded = Date.now(); add(item); } else if (Date.now() - justAdded > 700) app.go(`#/l/${l.id}/source/${src.id}`);
    } });
    const sync = () => {
      const added = !!find(item);
      btn.className = `btn-small ${added ? 'sp-added' : 'sp-add'}`;
      btn.textContent = added ? 'Added ✓' : '+ Add';
      btn.setAttribute('aria-label', added ? `${item.title}: already in your Library, open it` : `Add ${item.title}`);
    };
    sync();
    buttons.push({ url: item.url, sync });
    return btn;
  };
  const itemRow = (item, { kind = false } = {}) => h('div', { class: 'sp-row' },
    art(item.artwork, item.type === 'song' ? 'music' : 'pod'),
    text(item.title, [item.artist || item.showTitle, kind && SHORT[item.type], formatTime(item.durationSec)].filter(Boolean).join(' · ')),
    addButton(item));
  const playlistRow = (p) => h('button', { type: 'button', class: 'sp-row', onclick: () => { playlist = p; draw(); } },
    art(p.image, 'music'), text(p.name || 'Untitled playlist', [p.owner, p.count != null && plural(p.count, 'item')].filter(Boolean).join(' · ')), h('span', { class: 'muted', 'aria-hidden': 'true' }, '›'));

  /* what's playing: the banner on top, and its own tab */
  const now = { item: null, loading: false, loaded: false, error: null };
  const loadNow = async () => {
    if (now.loading) return;
    Object.assign(now, { loading: true, error: null });
    if (tab === 'now') drawList();
    try {
      now.item = await sp.getNowPlaying();
      now.loaded = true;
    } catch (e) {
      now.error = e;
    }
    now.loading = false;
    if (closed) return;
    drawNow();
    if (tab === 'now') drawList();
  };
  const drawNow = () => {
    nowBox.hidden = !now.item || tab === 'now'; // that tab says it already
    if (!nowBox.hidden) fill(nowBox, h('span', { class: 'sp-now-l' }, 'Playing now'), itemRow(now.item, { kind: true }));
  };

  /* the lists, each kept while the sheet is open */
  const lists = new Map(); // tab or playlist → { rows, seen, next, loading, error }
  const listKey = () => (tab === 'playlists' && playlist ? `playlist:${playlist.id}` : tab);
  const loadList = async (key) => {
    if (!lists.has(key)) lists.set(key, { rows: [], seen: new Set(), next: 0, loading: false, error: null });
    const list = lists.get(key);
    if (list.loading || list.next == null) return;
    Object.assign(list, { loading: true, error: null });
    if (listKey() === key) drawList();
    try {
      const opts = { offset: list.next };
      const page = await (key === 'liked' ? sp.getLikedSongs(opts) : key === 'episodes' ? sp.getSavedEpisodes(opts) : key === 'playlists' ? sp.getPlaylists(opts) : sp.getPlaylistItems(key.slice('playlist:'.length), opts));
      for (const item of page.items) {
        if (list.seen.has(item.url)) continue; // twice in a playlist, or the list moved between pages
        list.seen.add(item.url);
        list.rows.push(key === 'playlists' ? playlistRow(item) : itemRow(item));
      }
      list.next = page.nextOffset;
    } catch (e) {
      list.error = e;
    }
    list.loading = false;
    if (!closed && listKey() === key) drawList();
  };

  const problem = (e, retry) => {
    if (e.code === 'reconnect_required' || e.code === 'not_connected') return message('Spotify needs you to connect again. Everything you already added is safe.', settingsButton('Reconnect in Settings →'));
    if (e.code === 'editorial_playlist') return message(EDITORIAL);
    return message(e.message, smallButton('Try again', { type: 'button', onclick: retry }));
  };
  const loadingNote = () => h('p', { class: 'sp-note sp-loading', role: 'status' }, 'Asking Spotify…');

  function drawList() {
    if (tab === 'now') {
      fill(listBox, now.loading ? loadingNote() : now.error ? problem(now.error, loadNow)
        : now.item ? [itemRow(now.item, { kind: true }), h('div', { class: 'sp-more' }, smallButton('Check again', { type: 'button', onclick: loadNow }))]
          : message(IMPORT_EMPTY.now, smallButton('Check again', { type: 'button', onclick: loadNow })));
      return;
    }
    const key = listKey();
    const list = lists.get(key);
    const more = () => loadList(key);
    fill(listBox,
      tab === 'playlists' && playlist && h('div', { class: 'sp-crumb' },
        h('button', { type: 'button', class: 'btn-small plain', onclick: () => { playlist = null; draw(); } }, '← All playlists'),
        playlist.name && h('b', { class: 'ellipsis' }, playlist.name)),
      list?.rows,
      !list || list.loading ? loadingNote()
        : list.error ? problem(list.error, more)
          : list.next != null ? h('div', { class: 'sp-more' }, smallButton('Load more', { type: 'button', onclick: more }))
            : !list.rows.length && message(IMPORT_EMPTY[tab === 'playlists' && playlist ? 'playlist' : tab]));
  }

  function draw() {
    fill(tabsBox, IMPORT_TABS.map(([k, label]) => h('button', {
      type: 'button', class: `seg-pill-b${tab === k ? ' on' : ''}`, 'aria-pressed': String(tab === k),
      onclick: () => {
        if (k === tab && !(k === 'playlists' && playlist)) return;
        playlist = null;
        tab = k;
        draw();
        tabsBox.querySelector('.on')?.focus({ preventScroll: true });
      },
    }, label)));
    drawNow();
    drawList();
    if (tab === 'now') {
      if (!now.loaded && !now.loading && now.error?.code !== 'quota_exceeded') loadNow();
      return;
    }
    // Coming back to a list that failed tries it again, except when Spotify's limit is used up.
    const list = lists.get(listKey());
    if (!list || (list.error && list.error.code !== 'quota_exceeded')) loadList(listKey());
  }

  s = show(nowBox, tabsBox, listBox);
  draw();
  if (tab !== 'now') loadNow();
  return s;
}

/* ── A source: player + transcript reader ─────────────────────────────────────────────────── */

export function sourceView(app, { lang: id, source: sid }) {
  const { store } = app;
  const l = q.lang(store, id);
  let src = store.get(`source:${sid}`);
  if (!src) return { el: screen({ back: { href: `#/l/${id}/library`, label: 'Library' }, body: h('div', { class: 'card pad' }, 'This item is not in your Library any more.') }) };
  let playable = playableOf(src);
  // A text with nothing to play and no times (a story, an article, a book) gets the reading view.
  // Plain lyrics and untimed transcripts stay here, next to their player.
  const untimed = (tr) => !!tr?.segments?.length && tr.segments.every((x) => x.t == null);
  if (!playable && untimed(store.get(`transcript:${sid}`))) return readerView(app, l, src);
  const mountedKey = playable?.key ?? null;
  const mountedType = src.type;
  const isSong = src.type === 'song';
  const isYoutube = playable?.kind === 'youtube';
  const hasStage = playable?.kind === 'spotify' || playable?.kind === 'audio';

  let player = null;
  let follow = true;
  let nowIdx = -1;
  let picked = null; // { seg, start, end }
  let linesEl = null;
  let lastTranscriptKey = null;
  let lastSavedKey = null;
  let lastSegKey = null;
  let manualUntil = 0;
  let started = false; // it has really played on this visit
  let previewMode = false; // Spotify is only playing its 30-second preview
  let actualAudioDuration = null;
  let section = null; // the transcript card
  let nudgeOpen = false; // she opened the timing bar
  let picking = false; // "tap the line you hear"
  let lastBarKey = null;
  let recovering = false;
  let gone = false;
  const barBox = h('div', { class: 'transcript-bars', hidden: true });
  const startAt = playable && !playable.canProgress ? null : placeStart(src.progress);
  const playerBox = h('div', { class: hasStage ? `player-audio${playable.kind === 'spotify' ? ' embed' : ''}` : 'player' });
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
  // A transcript timed to another recording (the RSS cut, say, while Spotify plays) can't follow this one.
  const timing = () => {
    const tr = transcript();
    return { tr, offset: transcriptOffsetSec(src, tr), matches: !tr?.timeline || !playable || tr.timeline === playable.timeline };
  };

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
    if (state === 1) {
      started = true;
      if (hasStage && !previewMode && !notice.hidden) drawNotice(); // "Tap play" has done its job
    }
    // She signed in to Spotify and it's playing the whole thing now.
    if (previewMode && player?.duration() > 35 && !player.isPreview?.()) { previewMode = false; drawNotice(); drawFollow(); }
    const { tr, offset, matches } = timing();
    if (!tr?.segments || !matches || previewMode) return;
    const i = activeSegmentIndex(tr.segments, t - offset, { prev: nowIdx, state, startAt: startAt || 0 });
    if (i === nowIdx) return;
    linesEl?.querySelector('.line.now')?.classList.remove('now');
    nowIdx = i;
    const el = linesEl?.querySelector(`[data-i="${i}"]`);
    el?.classList.add('now');
    if (follow && !picking && el && !document.querySelector('.sheet-wrap') && Date.now() >= manualUntil && (state === 1 || state === 2)) {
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
    const { tr, offset, matches } = timing();
    drawFollow();
    if (!tr?.segments?.length) {
      const podcast = isPodcastEpisode(src);
      const emptyKey = podcast ? `empty:${podcastCardKey(app, src)}` : 'empty';
      if (lastTranscriptKey === emptyKey) return;
      lastTranscriptKey = emptyKey;
      lastSegKey = null;
      linesEl = null;
      section = null;
      nowIdx = -1;
      picking = nudgeOpen = false;
      fill(transcriptBox, isSong ? addLyricsCard(app, l, src) : podcast ? podcastCard(app, l, src, { onOptions: openOptions }) : addTranscriptCard(app, l, src));
      return;
    }
    const stages = q.stageMap(store, id);
    const lemFixes = store.list(`lemmafix:${id}:`).map((x) => `${x.form}=${x.lemma}`).sort().join('|');
    const stageKey = [...stages.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => `${k}:${v}`).join('|');
    const segKey = `${tr.addedAt || ''}:${tr.segments.length}:${tr.segments[0]?.text || ''}:${tr.segments.at(-1)?.text || ''}`;
    if (lastSegKey != null && segKey !== lastSegKey) { linesEl = null; nowIdx = -1; picking = false; } // other lyrics: start over
    lastSegKey = segKey;
    const nextKey = `${segKey}#${offset}#${matches ? 1 : 0}#${justSaved || ''}#${lemFixes}#${stageKey}`;
    if (nextKey === lastTranscriptKey && linesEl) return drawBars();
    lastTranscriptKey = nextKey;

    if (nowIdx < 0 && startAt > 0 && matches) nowIdx = activeSegmentIndex(tr.segments, startAt - offset, { state: 1 });
    const stanzas = tr.format === 'lyrics' || tr.format === 'lrc';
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
      const at = matches ? effectiveSegmentTime(seg.t, offset) : null;
      return h('div', { class: `line${i === nowIdx ? ' now' : ''}${stanzas && seg.p && i > 0 ? ' stanza-start' : ''}`, 'data-i': i },
        at != null ? h('button', { class: 'line-t', title: 'Play from here', onclick: () => playFrom(at) }, formatTime(at)) : null,
        h('div', { class: 'line-x' }, out));
    });
    if (linesEl) {
      const prevTop = linesEl.scrollTop;
      fill(linesEl, lines);
      linesEl.scrollTop = prevTop;
      return drawBars();
    }

    linesEl = h('div', { class: 'transcript-lines' }, lines);
    const pauseFollow = () => { manualUntil = Date.now() + 5000; };
    linesEl.addEventListener('wheel', pauseFollow, { passive: true });
    linesEl.addEventListener('touchmove', pauseFollow, { passive: true });
    linesEl.addEventListener('pointerdown', (e) => { if (e.target === linesEl) pauseFollow(); }, { passive: true });
    // While she's picking the line she hears, a tap anywhere on a line means that line, not a word in it.
    linesEl.addEventListener('click', (e) => {
      if (!picking) return;
      e.stopPropagation();
      e.preventDefault();
      const line = e.target.closest?.('.line');
      if (line) syncToLine(Number(line.dataset.i));
    }, true);

    fill(transcriptBox, section = h('section', { class: `transcript${isSong ? ' lyrics-panel' : ''}` },
      h('div', { class: 'transcript-head row between' }, h('h2', { style: { fontSize: '17px' } }, isSong ? 'Lyrics' : 'Transcript'), h('span', { class: 'tiny muted' }, 'tap any word to save it')),
      barBox,
      linesEl,
      h('div', { class: 'legend' },
        h('span', null, h('b', { class: 'tok s0', style: { padding: 0 } }, 'new')),
        h('span', null, h('span', { style: { background: STAGE[1].bg, borderRadius: '4px', padding: '0 4px', color: 'var(--ink)' } }, 'seen')),
        h('span', null, h('span', { class: 'tok s2', style: { padding: 0 } }, 'recognize')),
        h('span', null, h('span', { class: 'tok star', style: { padding: 0 } }, 'learning'), ' (tap to keep the line)'),
        h('span', { style: { color: 'var(--ink)' } }, 'plain = you know it')),
      h('div', { class: 'row wrap', style: { padding: '8px 4px 0', flex: 'none' } },
        isSong ? smallButton(tr.source === 'lrclib' ? 'Change lyrics' : 'Find lyrics', { class: 'btn-small plain', onclick: () => lyricsSheet(app, l, src) })
          : isPodcastEpisode(src) ? smallButton('Transcript options', { type: 'button', class: 'btn-small plain', onclick: openOptions })
            : smallButton('Replace transcript', { class: 'btn-small plain', onclick: () => undoToast('Transcript removed: paste the new one.', store, () => store.remove(`transcript:${sid}`)) }))));

    lastBarKey = null;
    drawBars();
    if (nowIdx > 0) requestAnimationFrame(() => scrollActiveLine({ instant: true }));
  }

  /* A podcast's bars, between the heading and the lines: what a lookup is doing, and the timing. */
  const canTime = () => {
    const { tr, matches } = timing();
    return playable?.kind === 'audio' && matches && !!tr?.segments?.some((x) => x.t != null);
  };
  const openOptions = () => podcastOptionsSheet(app, l, sid, {
    onTiming: canTime() ? () => { nudgeOpen = true; drawBars(); barBox.scrollIntoView({ block: 'nearest' }); } : null,
  });
  function drawBars() {
    if (!section) return;
    const { tr, offset } = timing();
    const can = canTime();
    if (!can) picking = nudgeOpen = false;
    // Only the file that's really loaded says whether its length is off: a feed's own number is often wrong.
    const drifted = can && actualAudioDuration != null && hasTimingDrift(src, tr, actualAudioDuration);
    const showTiming = can && (drifted || offset !== 0 || nudgeOpen || picking);
    const status = isPodcastEpisode(src) ? podcastCard(app, l, src, { onOptions: openOptions, inline: true }) : null;
    section.classList.toggle('picking-sync', picking);
    barBox.hidden = !status && !showTiming;
    const key = JSON.stringify([!!status && podcastCardKey(app, src), showTiming, offset, drifted, nudgeOpen, picking]);
    if (key === lastBarKey) return;
    lastBarKey = key;
    const focused = barBox.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    const btn = (k, label, onclick, props = {}) => smallButton(label, { type: 'button', class: 'btn-small plain', 'data-k': k, onclick, ...props });
    fill(barBox, status, showTiming && h('div', { class: `drift-bar${picking ? ' picking' : ''}`, role: 'group', 'aria-label': 'Transcript timing' },
      picking
        ? [h('b', { class: 'drift-label', role: 'status' }, 'Tap the line you hear right now'), btn('sync', 'Cancel', () => { picking = false; drawBars(); })]
        : [h('span', { class: 'drift-label', role: 'status' }, timingLabel({ offset, drifted })),
          h('div', { class: 'drift-btns' },
            btn('sync', 'Sync to playing line', () => { picking = true; drawBars(); }, { class: 'btn-small solid' }),
            btn('back', '-1s', () => nudge(-1), { 'aria-label': 'Lines 1 second earlier' }),
            btn('on', '+1s', () => nudge(1), { 'aria-label': 'Lines 1 second later' }),
            offset !== 0 && btn('reset', 'Reset', () => { nudgeOpen = true; setOffset(0); }),
            drifted && btn('ok', 'Looks right', () => { nudgeOpen = false; setOffset(0); }),
            nudgeOpen && !drifted && offset === 0 && btn('done', 'Done', () => { nudgeOpen = false; drawBars(); }))]));
    if (focused) (barBox.querySelector(`[data-k="${focused}"]`) || barBox.querySelector('button'))?.focus({ preventScroll: true });
  }
  /** Her timing fix for this very text. Setting it, even to 0, also settles "Timing looks off". */
  function setOffset(sec) {
    const { tr } = timing();
    if (!tr) return;
    store.update(`source:${sid}`, (s) => s && { ...s, transcriptOffset: { sec: round1(sec), addedAt: tr.addedAt } });
    src = store.get(`source:${sid}`) || src;
    drawTranscript();
  }
  function nudge(by) {
    nudgeOpen = true; // stays open when she comes back past 0
    setOffset(timing().offset + by);
    if (player && started) onTime(player.time(), 2);
  }
  function syncToLine(i) {
    const seg = timing().tr?.segments?.[i];
    if (!started) return toast('Press play first, then tap the line you hear.');
    const sec = computeOffsetSec(player?.time(), seg?.t);
    if (sec == null) return toast('That line has no time. Tap one that does.');
    picking = false;
    nowIdx = i;
    manualUntil = 0;
    setOffset(sec);
    if (follow) scrollActiveLine();
  }

  /** The podcast's audio file won't load, most often an address that ran out: ask its feed for a new one, or go back to Spotify's player. */
  async function recoverAudio() {
    const cant = 'This audio could not load.';
    const failed = src.rss?.audioUrl;
    if (recovering) return;
    if (!knowsEpisode(src) || !app.cloud?.user?.() || navigator.onLine === false) return drawNotice(cant);
    let fresh = null;
    // Each new address starts this screen over, so "once" is remembered outside it.
    if (Date.now() - (audioRefreshed.get(sid) ?? -Infinity) > 5 * 60_000) {
      audioRefreshed.set(sid, Date.now());
      recovering = true;
      drawNotice('Refreshing audio link…');
      try {
        const res = await app.cloud.client.invoke('palabrista-media', resolveRequest(src, src.rss), { timeoutMs: 45_000 });
        fresh = rssOf(res?.match).audioUrl;
      } catch (e) {
        // Her connection, not the file: keep it for next time.
        if (['network', 'timeout'].includes(problemCode(e))) return gone || drawNotice(cant);
      } finally {
        recovering = false;
      }
    }
    const cur = store.get(`source:${sid}`);
    if (!cur || cur.rss?.audioUrl !== failed) return;
    const next = { ...cur, rss: { ...cur.rss, audioUrl: fresh && fresh !== failed ? fresh : null } };
    if (!playableOf(next)) return gone || drawNotice(cant); // no Spotify link to go back to
    if (!next.rss.audioUrl) stageNotes.set(sid, 'Couldn’t load the podcast audio file — switched to Spotify player.');
    store.put(`source:${sid}`, next); // update() sees another player is needed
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

  function playFrom(sec) {
    if (previewMode) return toast('Only the 30-second preview plays here, so it can’t jump to a line.');
    manualUntil = 0;
    player?.seek(sec);
  }

  function pick(seg, start, end) {
    const { tr, offset, matches } = timing();
    // A capture keeps the moment in the recording, so her timing fix goes in here.
    const segs = offset ? tr.segments.map((x) => ({ ...x, t: effectiveSegmentTime(x.t, offset), end: effectiveSegmentTime(x.end, offset) })) : tr.segments;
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
      replay: player && matches && !previewMode ? (from, to) => player.playClip(from, to) : null,
      // The recording these times count in: the transcript's own, when it says.
      timeline: tr.timeline ?? playable?.timeline ?? null,
      audioDuration: actualAudioDuration,
    });
  }

  // Where she is in the video, kept in "Where you are" ("18:40 of 42:00") so Continue on Today and
  // the Library knows. Saved every 30 s while it plays, on pause and on leaving; a note she wrote
  // herself that isn't a time ("S1 E3") is left alone. The video opens where she left off.
  // Nothing is kept for a song or a preview, or before it has played (a fresh embed says 0:00).
  let kept = startAt || 0;
  const keepPlace = (force) => {
    if (!playable?.canProgress || previewMode || player?.isPreview?.() || (hasStage && !started)) return;
    const t = player?.time();
    const d = player?.duration();
    const cur = store.get(`source:${sid}`);
    if (t == null || !d || !cur || !isPlaceNote(cur.progress) || (playableOf(cur)?.key ?? null) !== mountedKey) return;
    if (Math.abs(t - kept) < (force ? 2 : 30)) return;
    kept = t;
    const note = placeNote(t, d);
    if (note !== cur.progress) store.update(`source:${sid}`, (s) => ({ ...s, progress: note }));
  };
  const ownTimer = () => sourceTimer()?.sid === sid;
  const notice = h('div', { class: 'preview-note', role: 'status', hidden: true });
  function drawNotice(problem = '') {
    fill(notice, previewMode ? `30s preview here — open in Spotify for the full ${playable?.spotifyType === 'episode' ? 'episode' : 'song'}` : problem);
    notice.hidden = !previewMode && !problem;
  }
  const followBox = h('label', { class: 'row small', style: { gap: '6px', marginLeft: 'auto' } },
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
    'Follow along');
  /** On audio, following only shows when there are times that fit what's playing. */
  function drawFollow() {
    if (!hasStage) return;
    const { tr, matches } = timing();
    followBox.hidden = previewMode || !matches || !tr?.segments?.some((x) => x.t != null);
  }
  player = mountPlayer(playerBox, playable, {
    onTime,
    start: playable?.canProgress && startAt > 10 ? startAt - 3 : 0,
    onReady: ({ duration }) => {
      actualAudioDuration = duration || null;
      if (playable?.kind !== 'audio' || !duration) return;
      // Review only has the saved length to tell whether a clip still fits, so keep the real one.
      const saved = store.get(`source:${sid}`);
      if (saved?.rss?.audioUrl === playable.url && Math.abs((saved.rss.durationSec || 0) - duration) > 1) {
        store.update(`source:${sid}`, (s) => ({ ...s, rss: { ...s.rss, durationSec: round1(duration) } }));
      }
      drawBars();
    },
    onPreview: () => {
      previewMode = true;
      linesEl?.querySelector('.line.now')?.classList.remove('now');
      nowIdx = -1;
      drawNotice();
      drawFollow();
    },
    onError: (e) => {
      if (playable?.kind !== 'audio') return;
      if (e.code === 'blocked') drawNotice(e.message);
      else recoverAudio();
    },
    // A podcast's own audio counts what really played, even with the phone locked.
    onPlayed: (secs) => { if (!ownTimer()) q.logAutoTime(store, id, 'Listening', secs, { sourceId: sid, carry: timeCarry }); },
  });
  if (hasStage && stageNotes.has(sid)) { drawNotice(stageNotes.get(sid)); stageNotes.delete(sid); }
  const placeTick = playable?.canProgress && setInterval(() => keepPlace(!player?.playing()), 5000);
  const onLeave = () => keepPlace(true);
  if (placeTick) addEventListener('pagehide', onLeave);
  // Time here logs itself: watching while the video plays, reading while she's active on a text
  // (5 minutes from the last touch, since reading is quiet). Not while her Start timer runs here.
  const activity = hasStage || ['audio', 'podcast', 'song'].includes(src.type) ? 'Listening' : (isYoutube || ['show', 'video', 'social'].includes(src.type)) ? 'Watching' : 'Reading';
  const reading = activeWithin(5 * 60_000);
  // (A podcast's own audio is counted by its player: see onPlayed above.)
  const clock = playable?.kind === 'audio' ? null : activeTimer(isYoutube ? () => !!player?.playing() : () => !ownTimer() && reading(),
    (s) => { q.logAutoTime(store, id, activity, s, { sourceId: sid, carry: timeCarry }); });
  // The Start timer, for a show on the TV, a book, or something playing in the Spotify app.
  const timerBox = h('div', { class: 'src-timer row' });
  let timerTick = null;
  const drawTimer = () => {
    clearInterval(timerTick);
    const t = sourceTimer();
    const mine = t?.sid === sid;
    const el = h('b', { class: 'src-clock' });
    const show = () => { el.textContent = formatTime((Date.now() - t.startedAt) / 1000); };
    // Audio that logs itself needs no timer, only a way to stop one started before.
    if (playable?.kind === 'audio' && !mine) return fill(timerBox);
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
  if (!isYoutube) drawTimer();

  // Audio: what's playing, the player, and only the controls it has.
  const logTime = () => smallButton('Log time', { href: `#/l/${id}/time?new=1&source=${sid}` });
  const stageHead = h('div', { class: 'audio-head' });
  let lastHeadKey = null;
  const drawStageHead = () => {
    const { title, artist, artwork, kind } = playable;
    const key = JSON.stringify([title, artist, artwork, src.url]);
    if (key === lastHeadKey) return;
    lastHeadKey = key;
    // The icon sits under the picture, so it shows when there's none or it can't load.
    fill(stageHead,
      h('span', { class: 'audio-art' }, icon(isSong ? 'music' : 'pod', 26), artwork && h('img', { src: artwork, alt: '', onerror: (e) => e.currentTarget.remove() })),
      h('div', { class: 'audio-about' }, h('b', { class: 'audio-title' }, title),
        h('span', { class: 'small muted' }, [artist, SHORT[src.type], kind === 'audio' ? 'RSS audio' : ''].filter(Boolean).join(' · '))),
      src.url && parseMediaUrl(src.url)?.kind === 'spotify' && h('a', { class: 'btn-small audio-open', href: src.url, target: '_blank', rel: 'noopener' }, 'Open in Spotify ', icon('external', 13)));
  };
  if (hasStage) { drawStageHead(); drawFollow(); }
  const stage = hasStage && h('section', { class: 'card pad-s audio-stage' },
    stageHead, playerBox, notice,
    h('div', { class: 'player-bar' },
      playable.canRate && rateBtn,
      timerBox,
      playable.kind === 'spotify' && logTime(),
      followBox),
    playable.kind === 'spotify' && h('span', { class: 'tiny muted' }, 'Listening in the Spotify app? The timer keeps going with the phone locked.'));

  const header = h('div', { class: 'reader-player stack s' },
    stage || (isYoutube ? [playerBox, h('div', { class: 'player-bar' },
      h('button', { type: 'button', class: 'btn-small plain', 'aria-label': 'Play or pause', onclick: () => player?.toggle() }, icon('play', 12), ' / ', icon('pause', 12)),
      smallButton('↺ 5 s', { class: 'btn-small plain', onclick: () => { manualUntil = 0; player?.seek(Math.max(0, player.time() - 5)); } }),
      rateBtn,
      followBox)]
      : h('div', { class: 'card pad-s stack s' },
        h('div', { class: 'row between' },
          h('span', { class: 'small muted' }, [TYPES[src.type]?.label, src.progress].filter(Boolean).join(' · ')),
          src.url && h('a', { class: 'small', href: src.url, target: '_blank', rel: 'noopener', style: { fontWeight: 700 } }, 'Open ', icon('external', 13))),
        h('div', { class: 'row wrap' },
          l.signed && smallButton('Save a sign', { href: `#/l/${id}/sign?source=${sid}` }),
          logTime()),
        timerBox,
        h('span', { class: 'tiny muted' }, 'The timer keeps going with the phone locked or the app closed.'))));

  const extras = h('div', { class: 'reader-extras stack' },
    isYoutube && h('div', { class: 'row wrap' },
      l.signed && smallButton('Save a sign', { href: `#/l/${id}/sign?source=${sid}` }),
      logTime()),
    savedBox);

  const layout = h('div', { class: `reader-grid${isYoutube ? ' has-video' : ''}` },
    h('div', { class: 'reader-stage' }, header, transcriptBox),
    extras);

  podcastJobs.auto(app, l, src);
  drawTranscript();
  drawSaved();
  const unwatch = podcastJobs.watch((which) => {
    if (which !== sid) return;
    src = store.get(`source:${sid}`) || src;
    // With lines on screen, new ones wait for an open sheet like any other change (main.js).
    if (linesEl && document.querySelector('.sheet-wrap')) drawBars();
    else drawTranscript();
  });
  return {
    el: screen({
      wide: true,
      back: { href: `#/l/${id}/library`, label: 'Library' },
      tag: src.title,
      right: h('a', { class: 'pill-btn glass', href: `#/l/${id}/library/edit/${sid}` }, 'Edit'),
      body: layout,
    }),
    update() {
      const cur = store.get(`source:${sid}`);
      if (!cur) return app.rerender();
      src = cur;
      playable = playableOf(src);
      // Something else to play (its link changed, a podcast's own audio turned up): start the screen
      // over, which takes this player down and mounts the right one.
      if ((playable?.key ?? null) !== mountedKey || src.type !== mountedType) return app.rerender();
      if (!playable && untimed(transcript())) return app.rerender();
      if (hasStage) drawStageHead();
      podcastJobs.auto(app, l, src);
      drawTranscript();
      drawSaved();
    },
    destroy: () => {
      gone = true;
      unwatch();
      clock?.stop();
      clearInterval(timerTick);
      if (placeTick) { clearInterval(placeTick); removeEventListener('pagehide', onLeave); keepPlace(true); }
      player?.destroy();
    },
  };
}

function addTranscriptCard(app, l, src) {
  const plays = playableOf(src);
  const text = textarea({ placeholder: src.youtubeId ? 'On YouTube: ⋯ under the video → Show transcript → select it all → copy → paste here.' : plays ? 'Paste the episode’s transcript or subtitles (.srt / .vtt).' : 'Paste a transcript, subtitles (.srt / .vtt), or the text of an article or page.', style: { minHeight: '160px' } });
  const file = h('input', { type: 'file', accept: '.srt,.vtt,.lrc,.json,.txt,text/plain,application/json', hidden: true, onchange: async (e) => { if (e.target.files[0]) text.value = await e.target.files[0].text(); } });
  const save = () => {
    const parsed = parseTranscript(text.value);
    if (!parsed.segments.length) return toast('No lines found in that. Paste the transcript text itself.');
    app.store.put(`transcript:${src.id}`, { sourceId: src.id, format: parsed.format, segments: parsed.segments, addedAt: Date.now() });
    const timed = parsed.segments.some((x) => x.t != null);
    toast(`${plural(parsed.segments.length, 'line')}${timed ? ' with times' : ''}. Tap any word to save it.`);
  };
  return h('section', { class: 'card pad stack' },
    h('h2', null, 'Add the words'),
    h('p', { class: 'small muted', style: { margin: 0 } }, src.youtubeId ? 'With the transcript here, the line being said lights up as the video plays, and any word you tap is saved with its sentence and its moment.' : plays ? 'Every word becomes tappable, tinted by how well you know it. If the transcript has times, the line being said lights up as it plays.' : 'Paste the text and every word becomes tappable, tinted by how well you know it.'),
    text,
    h('div', { class: 'row wrap' }, roseButton('Use this text', { style: { width: 'auto', flexGrow: 1 }, onclick: save }), h('label', { class: 'btn-small' }, 'Load a file', file)));
}

/* ── A podcast's transcript ───────────────────────────────────────────────────────────────── */

const podcastJobs = createPodcastJobs({
  onReady: () => toast('Transcript ready.'),
  onProblem: (message) => toast(message),
  // It's already saved: put the old one back for a moment so Undo has it to return to.
  onReplaced: ({ store }, sid, old, next) => {
    store.put(`transcript:${sid}`, old);
    undoToast('New transcript ready.', store, () => store.put(`transcript:${sid}`, next));
  },
  lookUp: (app, src) => {
    const m = parseMediaUrl(src.url || '');
    return m?.kind === 'spotify' ? spotifyMeta(app, m) : null;
  },
});
const audioRefreshed = new Map(); // source id → when we last asked its feed for a new audio address
const stageNotes = new Map(); // source id → what to say above the player that replaces this one

// Signed in as far as this device knows, while the account is still loading.
const signingIn = (app) => !app.cloud?.user?.() && !!app.cloud?.configured && !!localStorage.getItem('palabrista.session');
const podcastCardKey = (app, src) => {
  const job = podcastJobs.get(app, src);
  return JSON.stringify([job?.phase, job?.errorCode, job?.candidates?.map((c) => [c.feedUrl, c.guid, c.title]), !!app.cloud?.user?.(), signingIn(app), src.autoTranscript === false]);
};

/** Remove it, with Undo. It isn't fetched again by itself: she took it away. */
function removePodcastTranscript(store, sid) {
  podcastJobs.cancel(sid);
  undoToast('Transcript removed.', store, () => {
    store.remove(`transcript:${sid}`);
    store.update(`source:${sid}`, (s) => s && { ...s, autoTranscript: false });
  });
}

/** She asked for it (Try again, a new search…), so it may be fetched again. */
function startPodcast(app, l, sid, opts) {
  const { store } = app;
  if (store.get(`source:${sid}`)?.autoTranscript === false) store.update(`source:${sid}`, (s) => ({ ...s, autoTranscript: null }));
  const src = store.get(`source:${sid}`);
  if (src) podcastJobs.start(app, l, src, opts);
}

/** The episode she says it is. A transcript we fetched for the wrong one goes (with Undo); one she added herself stays. */
function pickEpisode(app, l, sid, candidate) {
  const { store } = app;
  const tr = store.get(`transcript:${sid}`);
  const now = store.get(`source:${sid}`)?.rss;
  const use = () => store.update(`source:${sid}`, (s) => ({ ...s, rss: rssOf(candidate) }));
  if (tr?.segments?.length) {
    const same = !!candidate.guid && now?.guid === candidate.guid && now.feedUrl === candidate.feedUrl;
    const hers = !isAutoTranscript(tr);
    if (same || hers) podcastJobs.cancel(sid);
    if (same) return toast('That’s the episode you already have.');
    undoToast(hers ? 'Episode changed. Your transcript stays.' : 'Episode changed.', store, () => {
      use();
      if (!hers) store.remove(`transcript:${sid}`);
    });
    if (hers) return;
  } else use();
  startPodcast(app, l, sid, { mode: 'pick', candidate });
}

/**
 * What's happening with an episode's transcript. As a card where the transcript will be, or `inline`
 * above one that's already there (null when there's nothing to say).
 */
function podcastCard(app, l, src, { onOptions, inline = false }) {
  const sid = src.id;
  const user = app.cloud?.user?.();
  const job = podcastJobs.get(app, src);
  const phase = job?.phase || (!inline && signingIn(app) ? 'resolving' : null);
  const box = (...kids) => h('section', { class: `pod-status${inline ? ' inline' : ' card pad'}`, role: 'status' }, kids);
  const quiet = (label, onclick) => smallButton(label, { type: 'button', class: 'btn-small plain', onclick });
  if (phase === 'resolving' || phase === 'transcribing') {
    const making = phase === 'transcribing';
    return box(h('div', { class: 'pod-row' },
      h('span', { class: 'pod-pulse', 'aria-hidden': 'true' }),
      h('div', { class: 'pod-text' }, h('b', null, making ? 'Making transcript…' : 'Getting transcript…'),
        h('span', { class: 'small muted' }, making ? 'Usually takes 20–60 seconds. You can lock your phone and come back.' : 'Looking up the episode')),
      !inline && quiet('Options', onOptions)));
  }
  if (phase === 'choose') {
    return box(h('b', { class: 'pod-title' }, 'Which episode is this?'),
      h('span', { class: 'small muted' }, job.message),
      h('div', { class: 'pod-candidates' }, job.candidates.map((c) => h('button', { type: 'button', class: 'pod-candidate', onclick: () => pickEpisode(app, l, sid, c) },
        h('b', null, c.title || 'Untitled episode'), c.durationSec && h('span', { class: 'small muted' }, formatTime(c.durationSec))))),
      h('div', { class: 'row wrap' }, inline ? quiet('Keep the one I have', () => podcastJobs.cancel(sid)) : quiet('Other options…', onOptions)));
  }
  if (inline) return null;
  const line = !user ? (app.cloud?.configured ? 'Sign in to get transcripts automatically, or add your own.' : 'Add a transcript to tap words as you listen.')
    : phase === 'failed' ? job.message : 'There’s no transcript here yet.';
  return box(h('b', { class: 'pod-title' }, 'Transcript'),
    h('span', { class: 'small muted' }, line),
    h('div', { class: 'row wrap' },
      h('button', { type: 'button', class: 'btn-coral', onclick: onOptions }, 'Transcript options'),
      !user ? app.cloud?.configured && smallButton('Sign in', { href: '#/signin' })
        : phase === 'failed' ? job.retry && smallButton('Try again', { type: 'button', onclick: () => startPodcast(app, l, sid) })
          : smallButton('Get it automatically', { type: 'button', onclick: () => startPodcast(app, l, sid) })));
}

/** Everything she can do about an episode's transcript, for when the automatic one isn't there or isn't right. */
function podcastOptionsSheet(app, l, sid, { onTiming } = {}) {
  const { store } = app;
  const src = store.get(`source:${sid}`);
  if (!src) return;
  const tr = store.get(`transcript:${sid}`);
  const has = !!tr?.segments?.length;
  const job = podcastJobs.get(app, src);
  const canAsk = !!app.cloud?.user?.() && !podcastJobs.busy(job);
  const candidates = canAsk && job?.phase === 'choose' ? job.candidates : [];
  const act = (fn) => () => { s.close(); fn(); };
  const option = (title, sub, button, fn) => h('div', { class: 'pod-option' },
    h('div', { class: 'pod-text' }, h('b', null, title), h('span', { class: 'small muted' }, sub)),
    smallButton(button, { type: 'button', onclick: act(fn) }));

  const text = textarea({ 'aria-label': 'Transcript text', placeholder: 'Paste the episode’s transcript or subtitles here.', style: { minHeight: '120px' } });
  const file = h('input', {
    type: 'file', accept: '.vtt,.srt,.json,.txt,text/vtt,text/plain,application/json', hidden: true,
    onchange: async (e) => { if (e.target.files[0]) text.value = await e.target.files[0].text(); },
  });
  const useText = () => {
    const record = transcriptFromPaste(text.value, { sourceId: sid, timeline: playableOf(store.get(`source:${sid}`))?.timeline ?? null });
    if (!record) return toast('No lines found in that. Paste the transcript text itself.');
    podcastJobs.cancel(sid);
    const put = () => store.put(`transcript:${sid}`, record);
    s.close();
    if (store.get(`transcript:${sid}`)?.segments?.length) undoToast('Transcript changed.', store, put);
    else {
      put();
      toast(`${plural(record.segments.length, 'line')}${record.segments.some((x) => x.t != null) ? ' with times' : ''}. Tap any word to save it.`);
    }
    app.cloud?.syncNow?.(); // now, so one still being made on the server finds hers and leaves it
  };

  const s = sheet(h('div', { class: 'stack pod-options' },
    h('div', { class: 'sheet-head' }, h('h2', null, 'Transcript options'), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    candidates.length > 0 && h('div', { class: 'stack s' }, h('b', null, 'Pick a different episode'),
      h('div', { class: 'pod-candidates' }, candidates.map((c) => h('button', { type: 'button', class: 'pod-candidate', onclick: act(() => pickEpisode(app, l, sid, c)) },
        h('b', null, c.title || 'Untitled episode'), c.durationSec && h('span', { class: 'small muted' }, formatTime(c.durationSec)))))),
    canAsk && option(candidates.length ? 'None of these?' : has ? 'Wrong episode?' : 'Look for the episode', 'Search the podcast again and pick the right one.', 'Re-find episode audio & transcript', () => startPodcast(app, l, sid, { mode: 'refind' })),
    canAsk && knowsEpisode(src) && option(has ? 'Transcribe again' : 'Transcribe it', has ? 'Makes a new transcript from the audio.' : 'Makes a transcript from the audio.', has ? 'Transcribe again' : 'Transcribe', () => startPodcast(app, l, sid, { mode: 'again' })),
    has && onTiming && option('Adjust timing', 'For when the lines run ahead of the audio or behind it.', 'Adjust timing', onTiming),
    h('div', { class: 'stack s' },
      h('b', null, 'Add your own transcript'),
      h('span', { class: 'small muted' }, 'A .vtt or .srt file has times, so the lines follow the audio. Plain text works too.'),
      text,
      h('div', { class: 'row wrap' }, h('button', { type: 'button', class: 'btn-coral', onclick: useText }, 'Use this text'), h('label', { class: 'btn-small' }, 'Upload .vtt / .srt file', file))),
    has && h('button', { type: 'button', class: 'btn-link small pod-remove', onclick: act(() => removePodcastTranscript(store, sid)) }, 'Remove transcript')), { label: 'Transcript options' });
}

/* ── A song's lyrics ──────────────────────────────────────────────────────────────────────── */

// What LRCLIB answered for each song this session, so opening it again doesn't ask again.
const lyricsFound = new Map(); // source id → { about, title, artist, matches }

/** LRCLIB's best matches, asked straight from the browser. Throws when it can't be reached. */
async function findLyrics({ title, artist, durationSec }) {
  const get = async (url) => {
    const r = await fetch(url, { signal: AbortSignal.timeout?.(15_000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`LRCLIB answered ${r.status}`);
    return r.json();
  };
  const clean = cleanTrackTitle(title);
  const rank = (list) => {
    const seen = new Set();
    return rankLrclibMatches(list.filter((x) => x && !seen.has(x.id) && seen.add(x.id)), { title, artist, durationSec });
  };
  // The exact song and the wider search together: she can still pick another version.
  const [exact, wide] = await Promise.allSettled([artist ? get(buildLrclibGetUrl({ title, artist, durationSec })) : null, get(buildLrclibSearchUrl({ title: clean, artist }))]);
  if (wide.status === 'rejected' && !exact.value) throw wide.reason;
  const ranked = rank([exact.value, ...(wide.value || [])]);
  return ranked.length || !artist ? ranked : rank((await get(buildLrclibSearchUrl({ query: `${clean} ${artist}` }))) || []);
}

/** Find a song's lyrics (it looks by itself the first time), or paste them. `bare`: inside a sheet, which has its own heading. */
function addLyricsCard(app, l, src, { onDone, bare = false } = {}) {
  const { store } = app;
  const sid = src.id;
  const about = `${src.title}|${src.artist || ''}`; // renamed since: look again
  const before = lyricsFound.get(sid)?.about === about ? lyricsFound.get(sid) : null;
  const onEnter = (e) => { if (e.key === 'Enter') { e.preventDefault(); search(); } };
  // A song added without its name still has its link as a title: nothing to search for.
  const title = input({ value: before?.title ?? (/^(https?|spotify):/i.test(src.title || '') ? '' : src.title || ''), placeholder: 'Song title', onkeydown: onEnter });
  const artist = input({ value: before?.artist ?? (src.artist || ''), placeholder: 'Who sings it', onkeydown: onEnter });
  const status = h('p', { class: 'small muted', role: 'status', style: { margin: 0 } });
  const list = h('div', { class: 'lrclib-list' });
  const findBtn = h('button', { type: 'button', class: 'btn-coral', onclick: () => search() }, 'Find lyrics');
  let seq = 0;

  const keep = (record) => {
    const key = `transcript:${sid}`;
    const put = () => store.put(key, record);
    if (store.get(key)?.segments?.length) undoToast('Lyrics changed.', store, put);
    else {
      put();
      toast(`${plural(record.segments.length, 'line')}${record.segments.some((x) => x.t != null) ? ' with times' : ''}. Tap any word to save it.`);
    }
    onDone?.();
  };
  const row = (m) => h('div', { class: 'lrclib-row' },
    h('div', { class: 'lrclib-about' }, h('b', null, m.trackName),
      h('span', { class: 'small muted' }, [m.artistName, m.duration ? formatTime(m.duration) : ''].filter(Boolean).join(' · '))),
    h('span', { class: `pill lrclib-kind${m.hasSynced ? ' synced' : ''}`, title: m.hasSynced ? 'Each line lights up as it’s sung' : 'Just the words, without times' }, m.hasSynced ? 'Synced' : 'Plain'),
    h('button', {
      type: 'button', class: 'btn-small solid', 'aria-label': `Use these lyrics: ${m.trackName}, ${m.artistName}`,
      onclick: () => {
        const record = transcriptFromLrclib(m, { sourceId: sid });
        if (!record) return toast('Those lyrics came out empty. Try another match.');
        keep(record);
      },
    }, 'Use these lyrics'));
  const show = (matches) => {
    status.textContent = matches.length ? '' : 'No lyrics found. Check the title and artist, or paste them below.';
    status.hidden = !!matches.length;
    fill(list, matches.slice(0, 4).map(row));
  };
  async function search() {
    const wanted = { title: title.value.trim(), artist: artist.value.trim() };
    if (!wanted.title) return title.focus();
    const mine = ++seq;
    findBtn.disabled = true;
    status.hidden = false;
    status.textContent = 'Looking for the lyrics…';
    fill(list);
    try {
      const matches = await findLyrics({ ...wanted, durationSec: src.durationSec || null });
      if (mine !== seq) return;
      lyricsFound.set(sid, { about, ...wanted, matches });
      show(matches);
    } catch {
      if (mine === seq) status.textContent = 'Couldn’t reach the lyrics search. Try again, or paste them below.';
    } finally {
      if (mine === seq) findBtn.disabled = false;
    }
  }

  const text = textarea({ placeholder: 'Paste the lyrics. Blank lines keep the verses apart, and [0:12.30] times work too.', style: { minHeight: '160px' } });
  const file = h('input', { type: 'file', accept: '.lrc,.txt,text/plain', hidden: true, onchange: async (e) => { if (e.target.files[0]) text.value = await e.target.files[0].text(); } });
  const usePasted = () => {
    const format = detectFormat(text.value);
    const parsed = parseTranscript(text.value, format === 'text' ? 'lyrics' : format); // lyrics go line by line, not by sentence
    if (!parsed.segments.length) return toast('No lines found in that. Paste the lyrics themselves.');
    keep({ sourceId: sid, format: parsed.format, segments: parsed.segments, addedAt: Date.now() });
  };

  if (before) show(before.matches);
  else if (title.value.trim()) search();
  else { status.textContent = 'Type the song’s title to look for its lyrics.'; }
  return h(bare ? 'div' : 'section', { class: `${bare ? '' : 'card pad '}stack` },
    !bare && h('h2', null, 'Add the lyrics'),
    h('div', { class: 'lyrics-find' }, field('Song', title), field('Artist', artist), findBtn),
    status, list,
    h('details', { class: 'lyrics-paste' }, h('summary', { class: 'small' }, 'Paste or load lyrics instead'),
      h('div', { class: 'stack s' }, text,
        h('div', { class: 'row wrap' }, smallButton('Use this text', { type: 'button', class: 'btn-small solid', onclick: usePasted }), h('label', { class: 'btn-small' }, 'Load a file', file)))));
}

/** Other lyrics for a song that already has some; the old ones come back with Undo. */
function lyricsSheet(app, l, src) {
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, 'Find lyrics'), h('button', { type: 'button', class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    addLyricsCard(app, l, src, { bare: true, onDone: () => s.close() })), { label: 'Find lyrics' });
}

/* ── The capture sheet ────────────────────────────────────────────────────────────────────── */

export function captureSheet(app, l, src, segs, picked, { onChange, onClose, onSaved, replay, timeline = null, audioDuration = null }) {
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
  // Can this moment be a listening card? Only on a player that plays clips, in time with these lines.
  const clipTr = store.get(`transcript:${src.id}`);
  const hasTime = canClipCapture({ t: seg.t, timeline }, src, clipTr) && !(timeline === 'rss' && hasTimingDrift(src, clipTr, audioDuration));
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
        seg.t != null && replay && h('button', { type: 'button', class: 'btn-link tiny', style: { alignSelf: 'flex-start', textDecoration: 'none' }, onclick: () => replay(seg.t, seg.end ?? seg.t + 4) }, `${formatTime(seg.t)} · `, icon('play', 12), ' replay this line')),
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
    const capture = captureFromSegment({ id: newId(), lang: l.id, sourceId: src.id, segments: segs, segIndex: picked.seg, start: a, end: b, lemma: lemma.value.trim() || tapped(), meaning: withMeaning ? meaning.value.trim() : '', url: src.url || null, timeline: seg.t != null ? timeline : null, now: Date.now() });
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
    return defaultPracticeKinds({ signed: l.signed, hasSentence: !!clozeParts(c), hasTime: canClipCapture(c, src, store.get(`transcript:${c.sourceId}`)), stage: st, prefs: q.settings(store).practice });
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
