// Connecting Spotify, with a fake Spotify and throwaway storage. Nothing here touches the network.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import {
  CALLBACK_KEY, PENDING_KEY, PENDING_MS, buildAuthorizeUrl, clearAllSpotifyAuth, clearSpotifyTokensForUser,
  createSpotifyAuth, parsePastedCallback, pkceChallenge, randomString, tokenKey,
} from '../src/app/spotifyAuth.js';
import { SPOTIFY_CLIENT_ID, SPOTIFY_SCOPES, spotifyConfigured, spotifyRedirectUri } from '../src/app/spotifyConfig.js';
import { createCloud } from '../src/app/cloud.js';
import { createStore, memoryBackend } from '../src/data/store.js';

const file = (path) => new URL(`../${path}`, import.meta.url);
const REDIRECT = 'http://127.0.0.1:5190/spotify.html';

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    keys: () => [...map.keys()],
    json: (k) => JSON.parse(map.get(k) ?? 'null'),
  };
}

const json = (body, status = 200, headers = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers });

/** `answer(url, opts)` gives a Response, or throws like an offline fetch. */
function setup({ answer = () => json({}), token, storage = fakeStorage(), locks = null } = {}) {
  const s = { user: 'isa', now: 1_000_000, calls: [], storage, answer };
  if (token) storage.setItem(tokenKey('isa'), JSON.stringify({ accessToken: 'a1', refreshToken: 'r1', expiresAt: s.now + 3600_000, scope: '', profile: null, ...token }));
  s.auth = createSpotifyAuth({
    clientId: 'client', getUserId: () => s.user, storage, locks, now: () => s.now, redirectUri: REDIRECT,
    fetchImpl: async (url, opts) => {
      const u = new URL(url);
      s.calls.push({ url: u, body: new URLSearchParams(opts.body || ''), bearer: opts.headers?.Authorization, opts });
      return s.answer(u, opts, s.calls.length);
    },
  });
  s.tokenCalls = () => s.calls.filter((c) => c.url.pathname === '/api/token');
  return s;
}

const spotify = (url) => (url.pathname === '/api/token'
  ? json({ access_token: 'a1', refresh_token: 'r1', expires_in: 3600, scope: 'user-library-read' })
  : json({ id: 'isa-sp', display_name: 'Isa', product: 'premium' }));

const code = (c) => (e) => e.code === c;

describe('spotifyConfig', () => {
  it('stays off until there is a client id', () => {
    assert.equal(spotifyConfigured(' '), false);
    assert.equal(spotifyConfigured('abc'), true);
    assert.equal(spotifyConfigured(), !!SPOTIFY_CLIENT_ID);
  });

  it('spotifyRedirectUri sits next to index.html, without query or hash', () => {
    const at = (href) => spotifyRedirectUri(new URL(href));
    const live = 'https://queenizz.github.io/palabrista/spotify.html';
    assert.equal(at('https://queenizz.github.io/palabrista/'), live);
    assert.equal(at('https://queenizz.github.io/palabrista/index.html?x=1#/settings'), live);
    assert.equal(at('http://127.0.0.1:5190/'), REDIRECT);
    assert.equal(at('http://127.0.0.1:5190/#/settings?a=b'), REDIRECT);
  });
});

describe('PKCE helpers', () => {
  it('pkceChallenge matches the example in RFC 7636', async () => {
    assert.equal(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('randomString is URL-safe, the right length and different each time', () => {
    assert.match(randomString(64), /^[A-Za-z0-9_-]{64}$/);
    assert.notEqual(randomString(32), randomString(32));
  });

  it('buildAuthorizeUrl carries everything Spotify needs', () => {
    const u = new URL(buildAuthorizeUrl({ clientId: 'client', redirectUri: REDIRECT, state: 'st', challenge: 'ch', scopes: SPOTIFY_SCOPES }));
    assert.equal(u.origin + u.pathname, 'https://accounts.spotify.com/authorize');
    assert.deepEqual(Object.fromEntries(u.searchParams), {
      client_id: 'client', response_type: 'code', redirect_uri: REDIRECT, state: 'st',
      scope: SPOTIFY_SCOPES.join(' '), code_challenge_method: 'S256', code_challenge: 'ch',
    });
  });

  it('parsePastedCallback reads every shape she could paste, and nothing else', () => {
    const want = { code: 'AQ-c_1', state: 'st-1' };
    assert.deepEqual(parsePastedCallback('  AQ-c\n_1.st-1 '), want);
    assert.deepEqual(parsePastedCallback(`${REDIRECT}?code=AQ-c_1&state=st-1#_=_`), want);
    assert.deepEqual(parsePastedCallback('code=AQ-c_1&state=st-1'), want);
    assert.deepEqual(parsePastedCallback('?state=st-1&code=AQ-c_1'), want);
    for (const bad of ['', null, undefined, 'hola', 'code=abc', '.st', 'abc.', REDIRECT, `${REDIRECT}?error=access_denied&state=st-1`]) {
      assert.equal(parsePastedCallback(bad), null, String(bad));
    }
  });
});

describe('connecting', () => {
  it('goes from start to a token kept only under her user id', async () => {
    const s = setup({ answer: spotify });
    s.storage.setItem(CALLBACK_KEY, '{"code":"old","state":"old"}');
    const url = new URL(await s.auth.startConnect({ returnTo: '#/library' }));
    const pending = s.storage.json(PENDING_KEY);
    assert.equal(s.storage.getItem(CALLBACK_KEY), null);
    assert.equal(url.searchParams.get('state'), pending.state);
    assert.equal(url.searchParams.get('code_challenge'), await pkceChallenge(pending.verifier));
    assert.equal(pending.userId, 'isa');
    assert.equal(s.auth.hasPendingAuth(), true);
    assert.equal(s.auth.connected(), false);

    const res = await s.auth.finishCallback(`thecode.${pending.state}`);
    assert.deepEqual(res, { account: { displayName: 'Isa', id: 'isa-sp', product: 'premium' }, returnTo: '#/library' });
    assert.deepEqual(Object.fromEntries(s.tokenCalls()[0].body), {
      client_id: 'client', grant_type: 'authorization_code', code: 'thecode', redirect_uri: REDIRECT, code_verifier: pending.verifier,
    });
    assert.deepEqual(s.storage.keys(), [tokenKey('isa')]);
    assert.equal(s.storage.json(tokenKey('isa')).expiresAt, s.now + 3600_000);
    assert.equal(s.auth.connected(), true);
    assert.equal(s.auth.hasPendingAuth(), false);
    assert.deepEqual(s.auth.account(), res.account);
  });

  it('needs a client id and a signed-in user', async () => {
    const s = setup();
    s.user = null;
    await assert.rejects(s.auth.startConnect(), code('sign_in_required'));
    await assert.rejects(s.auth.finishCallback('a.b'), code('sign_in_required'));
    await assert.rejects(createSpotifyAuth({ clientId: '', getUserId: () => 'isa', storage: fakeStorage() }).startConnect(), code('not_configured'));
  });

  it('rejects a wrong state, another user, a late answer and junk without asking Spotify', async () => {
    const s = setup({ answer: spotify });
    await assert.rejects(s.auth.finishCallback('a.b'), code('no_pending'));
    await s.auth.startConnect();
    const { state } = s.storage.json(PENDING_KEY);
    await assert.rejects(s.auth.finishCallback('hola'), code('invalid_code'));
    await assert.rejects(s.auth.finishCallback({ code: 'c', state: 'other' }), code('state_mismatch'));
    assert.equal(s.auth.hasPendingAuth(), true);
    s.user = 'ana';
    assert.equal(s.auth.hasPendingAuth(), false);
    await assert.rejects(s.auth.finishCallback({ code: 'c', state }), code('wrong_account'));
    s.user = 'isa';
    s.now += PENDING_MS;
    assert.equal(s.auth.hasPendingAuth(), false);
    await assert.rejects(s.auth.finishCallback({ code: 'c', state }), code('expired'));
    assert.equal(s.calls.length, 0);
    assert.deepEqual(s.storage.keys(), []);
  });

  it('consumePendingCallback finishes once even when every tab asks, and waits for sign-in', async () => {
    const s = setup({ answer: spotify });
    assert.equal(await s.auth.consumePendingCallback(), null);
    await s.auth.startConnect();
    const { state } = s.storage.json(PENDING_KEY);
    s.storage.setItem(CALLBACK_KEY, JSON.stringify({ code: 'c', state, receivedAt: s.now }));
    s.user = null;
    assert.equal(await s.auth.consumePendingCallback(), null);
    assert.ok(s.storage.getItem(CALLBACK_KEY));
    s.user = 'isa';
    const res = await Promise.all([s.auth.consumePendingCallback(), s.auth.consumePendingCallback()]);
    assert.equal(res.filter(Boolean).length, 1);
    assert.equal(s.tokenCalls().length, 1);
  });

  it('keeps the code for another try when offline, and drops it when Spotify says it is used up', async () => {
    const s = setup({ answer: () => { throw new TypeError('offline'); } });
    await s.auth.startConnect();
    const { state } = s.storage.json(PENDING_KEY);
    s.storage.setItem(CALLBACK_KEY, JSON.stringify({ code: 'c', state }));
    await assert.rejects(s.auth.consumePendingCallback(), (e) => e.code === 'network' && e.transient);
    assert.ok(s.storage.getItem(CALLBACK_KEY) && s.auth.hasPendingAuth());
    s.answer = () => json({ error: 'invalid_grant' }, 400);
    await assert.rejects(s.auth.consumePendingCallback(), code('code_expired'));
    assert.deepEqual(s.storage.keys(), []);
  });

  it('signing out while Spotify answers leaves no token behind', async () => {
    const s = setup();
    s.answer = (url) => { clearAllSpotifyAuth(s.storage); s.user = null; return spotify(url); };
    await s.auth.startConnect();
    await assert.rejects(s.auth.finishCallback({ code: 'c', state: s.storage.json(PENDING_KEY).state }), code('cancelled'));
    assert.deepEqual(s.storage.keys(), []);
  });

  it('connects even when the profile cannot be read', async () => {
    const s = setup({ answer: (url) => (url.pathname === '/api/token' ? spotify(url) : json({}, 500)) });
    await s.auth.startConnect();
    await s.auth.finishCallback({ code: 'c', state: s.storage.json(PENDING_KEY).state });
    assert.equal(s.auth.connected(), true);
    assert.equal(s.auth.account(), null);
  });
});

describe('two people on one device', () => {
  it('never see each other\'s connection', () => {
    const s = setup({ token: { profile: { id: 'x', displayName: 'Isa' } } });
    s.user = 'ana';
    assert.equal(s.auth.connected(), false);
    assert.equal(s.auth.account(), null);
    s.storage.setItem(tokenKey('ana'), '{"accessToken":"ana"}');
    s.auth.disconnect();
    assert.deepEqual(s.storage.keys(), [tokenKey('isa')]);
  });

  it('clearing one user or everyone leaves the rest of the storage alone', () => {
    const storage = fakeStorage({ 'palabrista.session': 's', [tokenKey('a')]: '1', [tokenKey('b')]: '1', [PENDING_KEY]: '1', [CALLBACK_KEY]: '1' });
    clearSpotifyTokensForUser('a', storage);
    assert.equal(storage.getItem(tokenKey('a')), null);
    assert.ok(storage.getItem(tokenKey('b')));
    clearAllSpotifyAuth(storage);
    assert.deepEqual(storage.keys(), ['palabrista.session']);
  });

  it('cloud.js wipes Spotify on sign-out and on an account switch, not on signing in again', async (t) => {
    const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const storage = fakeStorage();
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
    t.after(() => { if (saved) Object.defineProperty(globalThis, 'localStorage', saved); else delete globalThis.localStorage; });
    let id = 'isa';
    t.mock.method(globalThis, 'fetch', async (url) => (String(url).includes('/auth/v1/token')
      ? json({ access_token: 'x', refresh_token: 'y', expires_in: 3600, user: { id, email: 'test@example.com' } })
      : json([])));
    const store = createStore({ backend: memoryBackend() });
    await store.load();
    const cloud = createCloud(store);
    const connect = () => { storage.setItem(tokenKey(id), '1'); storage.setItem(PENDING_KEY, '1'); };
    const left = () => storage.keys().filter((k) => k.startsWith('palabrista.spotify.'));

    await cloud.signIn('test@example.com', 'pw');
    connect();
    await cloud.signIn('test@example.com', 'pw');
    assert.equal(left().length, 2);
    await cloud.syncNow();
    id = 'ana';
    await cloud.signIn('test@example.com', 'pw');
    assert.deepEqual(left(), []);
    connect();
    assert.equal((await cloud.signOut()).ok, true);
    assert.deepEqual(left(), []);
  });
});

describe('refreshing', () => {
  const nearlyOver = { expiresAt: 1_000_000 + 59_000, profile: { id: 'x' } };
  const refreshed = (n) => json({ access_token: `a${n + 1}`, refresh_token: `r${n + 1}`, expires_in: 3600 });

  it('leaves a good token alone', async () => {
    const s = setup({ token: {} });
    assert.equal(await s.auth.getAccessToken(), 'a1');
    assert.equal(s.calls.length, 0);
  });

  for (const [name, locks] of [
    ['without Web Locks', null],
    ['with Web Locks', (() => { let last = Promise.resolve(); return { request: (_, fn) => (last = last.then(fn)) }; })()],
  ]) {
    it(`two calls at once refresh once and save the new refresh token (${name})`, async () => {
      const s = setup({ token: nearlyOver, locks, answer: (u, o, n) => refreshed(n) });
      assert.deepEqual(await Promise.all([s.auth.getAccessToken(), s.auth.getAccessToken()]), ['a2', 'a2']);
      assert.deepEqual(s.calls.map((c) => Object.fromEntries(c.body)), [{ client_id: 'client', grant_type: 'refresh_token', refresh_token: 'r1' }]);
      const { refreshToken, profile } = s.storage.json(tokenKey('isa'));
      assert.equal(refreshToken, 'r2');
      assert.deepEqual(profile, { id: 'x' });
    });
  }

  it('keeps the old refresh token when Spotify does not send a new one', async () => {
    const s = setup({ token: nearlyOver, answer: () => json({ access_token: 'a2', expires_in: 3600 }) });
    await s.auth.getAccessToken();
    assert.equal(s.storage.json(tokenKey('isa')).refreshToken, 'r1');
  });

  it('invalid_grant disconnects and asks her to connect again', async () => {
    const s = setup({ token: nearlyOver, answer: () => json({ error: 'invalid_grant' }, 400) });
    await assert.rejects(s.auth.getAccessToken(), code('reconnect_required'));
    assert.equal(s.auth.connected(), false);
    await assert.rejects(s.auth.getAccessToken(), code('not_connected'));
  });

  it('offline, a 500, a garbled answer or another refusal keep her connected', async () => {
    const s = setup({ token: nearlyOver });
    for (const answer of [() => { throw new TypeError('offline'); }, () => json({}, 500), () => new Response('<html>')]) {
      s.answer = answer;
      await assert.rejects(s.auth.getAccessToken(), (e) => e.transient === true);
    }
    s.answer = () => json({ error: 'invalid_client' }, 400);
    await assert.rejects(s.auth.getAccessToken(), code('token_refused'));
    assert.equal(s.storage.json(tokenKey('isa')).refreshToken, 'r1');
  });

  it('disconnecting during a refresh does not bring the token back', async () => {
    const s = setup({ token: nearlyOver });
    s.answer = (u, o, n) => { s.auth.disconnect(); return refreshed(n); };
    await assert.rejects(s.auth.getAccessToken(), code('not_connected'));
    assert.deepEqual(s.storage.keys(), []);
  });
});

describe('reading from Spotify', () => {
  const track = { type: 'track', id: 't1', name: 'Rosas', artists: [{ name: 'La Oreja' }, { name: 'Otra' }], album: { name: 'Lo que', images: [{ url: 'https://i/a' }] }, duration_ms: 235_600 };
  const episode = { type: 'episode', id: 'e1', name: 'Capítulo 1', show: { name: 'Radio', images: [{ url: 'https://i/s' }] }, images: [], duration_ms: 60_000 };
  const TRACK = { kind: 'track', type: 'song', spotifyId: 't1', url: 'https://open.spotify.com/track/t1', title: 'Rosas', artist: 'La Oreja, Otra', album: 'Lo que', artwork: 'https://i/a', durationSec: 236 };
  const EPISODE = { kind: 'episode', type: 'audio', spotifyId: 'e1', url: 'https://open.spotify.com/episode/e1', title: 'Capítulo 1', showTitle: 'Radio', artwork: 'https://i/s', durationSec: 60 };
  const reading = (body, status, headers) => setup({ token: {}, answer: () => json(body, status, headers) });
  const asked = (s) => s.calls[0].url.pathname + s.calls[0].url.search;

  it('getNowPlaying: nothing, a song, an episode, an ad', async () => {
    assert.equal(await reading(null, 204).auth.getNowPlaying(), null);
    const s = reading({ item: track });
    assert.deepEqual(await s.auth.getNowPlaying(), TRACK);
    assert.equal(asked(s), '/v1/me/player/currently-playing?additional_types=track%2Cepisode');
    assert.equal(s.calls[0].bearer, 'Bearer a1');
    assert.deepEqual(await reading({ item: episode }).auth.getNowPlaying(), EPISODE);
    assert.equal(await reading({ item: null, currently_playing_type: 'ad' }).auth.getNowPlaying(), null);
  });

  it('getLikedSongs and getSavedEpisodes page through her library', async () => {
    const s = reading({ items: [{ track }, { track: null }], next: 'https://more', limit: 2, total: 9 });
    assert.deepEqual(await s.auth.getLikedSongs({ limit: 2, offset: 4 }), { items: [TRACK], nextOffset: 6, total: 9 });
    assert.equal(asked(s), '/v1/me/tracks?limit=2&offset=4');
    const e = reading({ items: [{ episode }], next: null, total: 1 });
    assert.deepEqual(await e.auth.getSavedEpisodes(), { items: [EPISODE], nextOffset: null, total: 1 });
    assert.equal(asked(e), '/v1/me/episodes?limit=20&offset=0');
  });

  it('getPlaylists reads the count from the old and the new field', async () => {
    const p = { id: 'p1', name: 'Mía', owner: { display_name: 'Isa' }, images: null };
    const s = reading({ items: [{ ...p, items: { total: 3 } }, { ...p, tracks: { total: 4 } }], next: null, total: 2 });
    const { items } = await s.auth.getPlaylists();
    assert.deepEqual(items[0], { id: 'p1', name: 'Mía', owner: 'Isa', image: '', count: 3, url: 'https://open.spotify.com/playlist/p1' });
    assert.equal(items[1].count, 4);
  });

  it('getPlaylistItems uses /items, reads `item` or `track`, and skips local files', async () => {
    const s = reading({ items: [{ item: track }, { track: episode }, { item: { type: 'track', id: null, name: 'local' } }, { item: null }], next: null, total: 4 });
    assert.deepEqual((await s.auth.getPlaylistItems('p1')).items, [TRACK, EPISODE]);
    assert.equal(asked(s), '/v1/playlists/p1/items?limit=20&offset=0&additional_types=track%2Cepisode');
  });

  it('searchEpisodes asks for episodes only, 10 at a time, and skips empty results', async () => {
    const { show, ...bare } = episode;
    const s = reading({ episodes: { items: [{ ...bare, release_date: '2026-12-29' }, null], next: 'https://more' } });
    const got = await s.auth.searchEpisodes('radio', { offset: 10 });
    assert.deepEqual(got, { items: [{ ...EPISODE, showTitle: '', artwork: '', date: '2026-12-29' }], nextOffset: 20 });
    assert.equal(asked(s), '/v1/search?q=radio&type=episode&limit=10&offset=10');
    assert.deepEqual(await reading({}).auth.searchEpisodes('x'), { items: [], nextOffset: null });
  });

  it('a playlist Spotify hides says so; a refused one is a different error', async () => {
    await assert.rejects(reading({ error: { status: 404 } }, 404).auth.getPlaylistItems('p1'), (e) => e.code === 'editorial_playlist' && /editorial playlists/.test(e.message));
    await assert.rejects(reading({ error: { status: 403 } }, 403).auth.getPlaylistItems('p1'), code('forbidden'));
  });

  it('getTrack and getEpisode look up one link', async () => {
    const s = reading(track);
    assert.deepEqual(await s.auth.getTrack('t1'), TRACK);
    assert.equal(asked(s), '/v1/tracks/t1');
    assert.deepEqual(await reading(episode).auth.getEpisode('e1'), EPISODE);
    await assert.rejects(reading({}, 404).auth.getTrack('nope'), code('not_found'));
  });

  it('a 401 refreshes and tries again once, never twice', async () => {
    const s = setup({ token: {} });
    s.answer = (u, o) => (u.pathname === '/api/token' ? json({ access_token: 'a2', expires_in: 3600 }) : o.headers.Authorization === 'Bearer a2' ? json(track) : json({}, 401));
    assert.deepEqual(await s.auth.getTrack('t1'), TRACK);
    assert.equal(s.calls.length, 3);
    const bad = setup({ token: {}, answer: (u) => (u.pathname === '/api/token' ? json({ access_token: 'a2', expires_in: 3600 }) : json({}, 401)) });
    await assert.rejects(bad.auth.getTrack('t1'), code('reconnect_required'));
    assert.equal(bad.calls.length, 3);
  });

  it('a 429 is reported, with how long to wait, and not tried again', async () => {
    const s = reading({ error: { status: 429 } }, 429, { 'Retry-After': '30' });
    await assert.rejects(s.auth.getLikedSongs(), (e) => e.code === 'rate_limited' && e.retryAfterSec === 30);
    assert.equal(s.calls.length, 1);
    const q = reading({ error: { status: 429, reason: 'QUOTA_EXCEEDED' } }, 429);
    await assert.rejects(q.auth.getLikedSongs(), (e) => e.code === 'quota_exceeded' && e.retryAfterSec === null);
    assert.equal(q.calls.length, 1);
    assert.equal(q.auth.connected(), true);
  });
});

describe('spotify.html', () => {
  const scripts = [...readFileSync(file('spotify.html'), 'utf8').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');

  function open(search, storage = fakeStorage(), { standalone = false } = {}) {
    const els = {};
    const log = { stripped: null, went: null, copied: null };
    const el = () => ({ hidden: true, textContent: '', value: '', on: {}, addEventListener(type, f) { this.on[type] = f; }, focus() {}, select() {}, setSelectionRange() {} });
    vm.runInNewContext(scripts, {
      URLSearchParams, JSON, Date, localStorage: storage,
      location: { search, pathname: '/palabrista/spotify.html', replace: (to) => { log.went = to; } },
      history: { replaceState: (a, b, to) => { log.stripped = to; } },
      navigator: { standalone, clipboard: { writeText: async (s) => { log.copied = s; } } },
      matchMedia: () => ({ matches: false }),
      document: { getElementById: (id) => (els[id] ||= el()) },
    });
    return { els, log, storage, shown: ['done', 'paste', 'problem'].filter((id) => els[id] && !els[id].hidden) };
  }
  const waiting = (extra) => fakeStorage({ [PENDING_KEY]: JSON.stringify({ state: 'st', ...extra }) });

  it('hands a matching answer to the app and goes back', () => {
    const p = open('?code=c&state=st', waiting());
    assert.deepEqual(p.shown, ['done']);
    assert.equal(p.log.stripped, '/palabrista/spotify.html');
    assert.equal(p.log.went, './#/settings?spotify=callback');
    const { code: c, state, receivedAt } = p.storage.json(CALLBACK_KEY);
    assert.deepEqual([c, state], ['c', 'st']);
    assert.ok(receivedAt > 0);
  });

  it('stays put in a browser sheet over the Home Screen app', () => {
    const p = open('?code=c&state=st', waiting({ standalone: true }));
    assert.ok(p.storage.getItem(CALLBACK_KEY));
    assert.equal(p.log.went, null);
    assert.equal(open('?code=c&state=st', waiting({ standalone: true }), { standalone: true }).log.went, './#/settings?spotify=callback');
  });

  it('offers the code to copy when the sign-in is not in this storage', async () => {
    for (const storage of [fakeStorage(), waiting({ state: 'other' })]) {
      const p = open('?code=c&state=st', storage);
      assert.deepEqual(p.shown, ['paste']);
      assert.equal(p.storage.getItem(CALLBACK_KEY), null);
      await p.els.copy.on.click();
      assert.equal(p.log.copied, 'c.st');
      assert.deepEqual(parsePastedCallback(p.log.copied), { code: 'c', state: 'st' });
      assert.match(p.els.copied.textContent, /done/);
    }
  });

  it('explains a refusal and ends that sign-in; says so when opened by itself', () => {
    const p = open('?error=access_denied&state=st', waiting());
    assert.deepEqual(p.shown, ['problem']);
    assert.equal(p.storage.getItem(PENDING_KEY), null);
    assert.deepEqual(open('').shown, ['problem']);
  });
});

describe('sw.js', () => {
  const listeners = {};
  const context = { self: { addEventListener: (type, f) => { listeners[type] = f; } }, location: { origin: 'https://queenizz.github.io' }, URL, caches: { open: () => new Promise(() => {}) } };
  const files = vm.runInNewContext(`${readFileSync(file('sw.js'), 'utf8')}\nFILES`, context);

  it('never touches spotify.html while it carries a code', () => {
    const handles = (path) => {
      let took = false;
      listeners.fetch({ request: { method: 'GET', url: `https://queenizz.github.io/palabrista/${path}` }, respondWith: () => { took = true; } });
      return took;
    };
    assert.equal(handles('spotify.html?code=c&state=st'), false);
    assert.equal(handles('spotify.html'), true);
    assert.equal(handles('index.html?x=1'), true);
  });

  it('lists only files that exist (one missing file would stop every update)', () => {
    assert.deepEqual([...files].filter((f) => !existsSync(file(f))), []);
    for (const f of ['spotify.html', 'src/app/spotifyAuth.js', 'src/app/spotifyConfig.js', 'src/app/player.js']) assert.ok(files.includes(f), f);
  });
});
