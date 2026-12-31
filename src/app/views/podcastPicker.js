// Add to library → Podcast: search Spotify for an episode without leaving the page. Before she types, the
// episodes she saved there. Only episodes: a podcast itself is never added (Isabel, 2026-12-30).
// Also the pieces it shares with Import from Spotify (views/library.js).

import { h, fill, icon, input, smallButton, toast } from '../ui.js';
import * as q from '../../data/queries.js';
import * as feel from '../feel.js';
import { newId } from '../../data/keys.js';
import { formatTime } from '../../model/transcript.js';
import { episodeDate } from '../../model/podcast.js';
import { createEpisodeLookup } from '../episodeLookup.js';
import { parseMediaUrl, findSourceForMedia, sourceFromSpotifyItem, sourceIdForUrl } from '../../model/media.js';

/** The Library item for a Spotify song or episode, if she has it. */
export const findSpotifySource = (app, l, item) => findSourceForMedia(q.sources(app.store, l.id), parseMediaUrl(item.url));

/** Put it in the Library (or fill in the one she has) and give back the item. */
export function addSpotifyItem(app, l, item) {
  const { store } = app;
  const existing = findSpotifySource(app, l, item);
  let sid = existing?.id || sourceIdForUrl(parseMediaUrl(item.url));
  if (!existing && store.has(`source:${sid}`)) sid = newId(); // another language's
  const src = sourceFromSpotifyItem(item, { lang: l.id, existing, id: sid });
  store.put(`source:${src.id}`, src);
  feel.check(store);
  return src;
}

export const spotifyArt = (src, ic) => h('span', { class: 'sp-art' }, icon(ic, 20), src && h('img', { src, alt: '', loading: 'lazy', onerror: (e) => e.currentTarget.remove() }));
export const spotifyText = (title, sub) => h('span', { class: 'sp-text' }, h('b', { class: 'ellipsis' }, title), h('span', { class: 'small muted ellipsis' }, sub));

// Kept while the app is open, so coming back to this screen doesn't ask again.
let lookup = null;

/**
 * The picker, kept while the Add screen is open. `returnTo` is where to come back to after connecting;
 * `onConnected` runs when Spotify's connection comes or goes.
 *   { el, connected(), update(), destroy() }
 */
export function podcastPicker(app, l, { returnTo, onConnected }) {
  const sp = app.spotify;
  lookup ||= createEpisodeLookup((id) => sp.getEpisode(id));
  let gone = false;
  let wait = null;
  let adding = '';
  let drawnFor = ''; // connected, or signed in, or neither: what `el` was last built for
  let lost = false; // Spotify was connected on this screen and no longer is
  const newList = (ask) => ({ ask, items: [], next: 0, loading: false, error: null });
  const newSaved = () => newList((offset) => sp.getSavedEpisodes({ offset, limit: 10 }));
  let saved = newSaved();
  let found = null; // the search's own list, with its `query`

  const search = input({
    type: 'search', class: 'inp search', placeholder: 'Title, podcast, or both', 'aria-label': 'Search for an episode', autocomplete: 'off',
    oninput: () => {
      const query = search.value.trim();
      if (query === (found?.query || '')) return;
      clearTimeout(wait);
      found = query ? { ...newList((offset) => sp.searchEpisodes(query, { offset })), query, waiting: true } : null;
      draw();
      if (found) wait = setTimeout(load, 500, found);
    },
    onkeydown: (e) => { // Enter, or Search on a phone's keyboard: look now, and put the keyboard away
      if (e.key !== 'Enter') return;
      e.preventDefault();
      clearTimeout(wait);
      if (found?.waiting) load(found);
      search.blur();
    },
  });
  const content = h('div', { class: 'stack' });
  const el = h('div', { class: 'stack pp' });

  async function load(list) {
    if (list.loading || list.next == null) return;
    Object.assign(list, { loading: true, waiting: false, error: null });
    draw();
    try {
      const page = await list.ask(list.next);
      const have = new Set(list.items.map((x) => x.url));
      list.items.push(...page.items.filter((x) => !have.has(x.url)));
      list.next = page.nextOffset;
    } catch (e) {
      list.error = e;
    }
    list.loading = false;
    if (gone) return;
    draw();
    // Search doesn't say which podcast an episode is from, so that arrives after the results.
    if (list === found) lookup.fill(list.items.map((x) => x.spotifyId), { live: () => !gone && found === list, onEach: draw });
  }
  async function add(item) {
    if (adding) return;
    adding = item.url;
    draw();
    // The transcript is looked up by the podcast's name too.
    const full = item.showTitle ? item : await lookup.get(item.spotifyId).catch(() => null) || item;
    if (gone) return;
    app.go(`#/l/${l.id}/source/${addSpotifyItem(app, l, full).id}`);
  }

  /* drawing */
  const note = (text, action) => h('div', { class: 'pp-note', role: 'status' }, h('p', { class: 'sp-note' }, text), action);
  const problem = (e, retry) => (['reconnect_required', 'not_connected'].includes(e.code) ? note('Spotify needs you to connect again.', connectButton('Connect again'))
    : note(e.message, smallButton('Try again', { type: 'button', onclick: retry })));
  const episodeRow = (item) => {
    const src = findSpotifySource(app, l, item);
    const more = lookup.peek(item.spotifyId);
    const show = item.showTitle || more?.showTitle;
    const when = [episodeDate(item.date), formatTime(item.durationSec)].filter(Boolean).join(' · ');
    return h('div', { class: 'sp-row' }, spotifyArt(item.artwork || more?.artwork, 'pod'),
      h('span', { class: 'sp-text' }, h('b', { class: 'pp-title' }, item.title), show && h('span', { class: 'small muted ellipsis' }, show), when && h('span', { class: 'small muted' }, when)),
      src ? smallButton('Added ✓', { class: 'btn-small sp-added', href: `#/l/${l.id}/source/${src.id}`, 'aria-label': `${item.title}: already in your Library, open it` })
        : smallButton(adding === item.url ? 'Adding…' : '+ Add', { type: 'button', class: 'btn-small sp-add', disabled: !!adding || null, 'aria-label': `Add ${item.title}`, onclick: () => add(item) }));
  };
  const rows = (list, empty) => [
    list.items.length > 0 && h('div', { class: 'pp-list' }, list.items.map(episodeRow)),
    list.loading || list.waiting ? h('p', { class: 'sp-note sp-loading', role: 'status' }, 'Asking Spotify…')
      : list.error ? problem(list.error, () => load(list))
        : list.next != null ? h('div', { class: 'sp-more' }, smallButton('Show more', { type: 'button', onclick: () => load(list) }))
          : !list.items.length && h('p', { class: 'sp-note', role: 'status' }, empty)];

  function connectButton(label) {
    const b = h('button', { type: 'button', class: 'btn-coral', onclick: async () => {
      b.disabled = true;
      try {
        location.assign(await sp.startConnect({ returnTo }));
        // On an iPhone's Home Screen app Spotify opens over this one, and Settings has the box for its code.
        // Its timers can wait until Spotify closes: by then she may be connected, or have said no.
        if (navigator.standalone) setTimeout(() => !gone && !sp.connected() && sp.hasPendingAuth() && app.go('#/settings?s=spotify'), 1500);
      } catch (e) {
        b.disabled = false;
        toast(e.message);
      }
    } }, label);
    return b;
  }
  const connectCard = () => {
    const signedIn = !!app.cloud?.user?.();
    return h('section', { class: 'pp-connect' }, h('h2', { class: 'pp-h' }, 'Search Spotify for an episode'),
      h('p', { class: 'sp-note' }, lost && signedIn ? 'Spotify needs you to connect again. Everything you already added is safe.' : signedIn ? 'Connect once to search from here and see the episodes you saved.' : 'Sign in to Palabrista first, then connect Spotify to search from here.'),
      signedIn ? connectButton('Connect Spotify') : h('a', { class: 'btn-coral', href: '#/signin' }, 'Sign in'));
  };

  function draw() {
    if (gone) return;
    const on = sp.connected();
    const drawFor = on ? 'on' : app.cloud?.user?.() ? 'signed in' : 'signed out';
    if (drawFor !== drawnFor) {
      const before = drawnFor;
      drawnFor = drawFor;
      lost = before === 'on' && !on;
      if (lost) { // the next connection may be another account
        clearTimeout(wait);
        saved = newSaved();
        found = null;
        search.value = '';
      }
      if (on) fill(el, h('section', { class: 'stack s' }, h('h2', { class: 'pp-h' }, 'Search for an episode'), search), content);
      else fill(el, connectCard());
      if (before) onConnected?.();
    }
    if (!on) return;
    fill(content, found ? rows(found, `No episodes on Spotify for “${found.query}”.`)
      : h('section', { class: 'stack s' }, h('h2', { class: 'pp-h' }, 'Episodes you saved on Spotify'), rows(saved, 'Nothing saved yet. Search above, or save an episode in Spotify and it shows up here.')));
  }

  return {
    el,
    connected: () => sp.connected(),
    /** Draw it, asking for her saved episodes the first time. Also after a sync, or once Spotify is connected. */
    update() {
      if (gone) return;
      draw();
      if (sp.connected() && saved.next === 0 && !saved.error && !saved.loading) load(saved);
    },
    destroy() {
      gone = true;
      clearTimeout(wait);
    },
  };
}
