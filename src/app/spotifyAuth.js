// Connecting her Spotify account (PKCE, no server and no secret) and reading her library from it.
//
// Tokens stay on this device: they live in localStorage under her Palabrista user id, never in a
// record, so they are never synced or in a backup. Signing out or switching accounts wipes them.
//
// Every error thrown here has a `code` for the screens and a `message` she can read. `transient: true`
// means nothing is wrong with the connection itself (offline, Spotify down): trying again can work.

import { SPOTIFY_CLIENT_ID, SPOTIFY_SCOPES, spotifyConfigured, spotifyRedirectUri } from './spotifyConfig.js';

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';

const PREFIX = 'palabrista.spotify.';
export const PENDING_KEY = `${PREFIX}pending`;
export const CALLBACK_KEY = `${PREFIX}callback`;
export const tokenKey = (userId) => `${PREFIX}${userId}`;

export const PENDING_MS = 15 * 60_000;
const REFRESH_EARLY_MS = 60_000;
const TIMEOUT_MS = 15_000; // a request that hangs would hold the refresh lock for every tab

const fail = (code, message, extra) => Object.assign(new Error(message), { code }, extra);

/* ---------- PKCE ---------- */

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Random and URL-safe, without a "." (which separates code and state when she pastes them). */
export const randomString = (len = 64, crypto = globalThis.crypto) => Array.from(crypto.getRandomValues(new Uint8Array(len)), (b) => ALPHABET[b & 63]).join('');

export async function pkceChallenge(verifier, crypto = globalThis.crypto) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function buildAuthorizeUrl({ clientId, redirectUri, state, challenge, scopes = SPOTIFY_SCOPES }) {
  return `${AUTHORIZE_URL}?${new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    state,
    scope: scopes.join(' '),
    code_challenge_method: 'S256',
    code_challenge: challenge,
  })}`;
}

/** What she pasted → { code, state }, or null. Takes "code.state", the whole address, or "code=…&state=…". */
export function parsePastedCallback(raw) {
  const s = String(raw ?? '').replace(/\s+/g, ''); // a long code can pick up line breaks on the way
  if (/(^|[?&])code=/.test(s)) {
    const q = new URLSearchParams(s.slice(s.indexOf('?') + 1).split('#')[0]);
    const code = q.get('code');
    const state = q.get('state');
    return code && state ? { code, state } : null;
  }
  const m = s.match(/^([\w.~-]+)\.([\w-]+)$/);
  return m ? { code: m[1], state: m[2] } : null;
}

/* ---------- storage (this device only) ---------- */

function readJson(storage, key) {
  try {
    return JSON.parse(storage.getItem(key) || 'null');
  } catch {
    return null;
  }
}

export const clearSpotifyTokensForUser = (userId, storage = globalThis.localStorage) => storage.removeItem(tokenKey(userId));

/** Sign-out and account switch: everyone's tokens, and any sign-in halfway through. */
export function clearAllSpotifyAuth(storage = globalThis.localStorage) {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const k of keys) if (k?.startsWith(PREFIX)) storage.removeItem(k);
}

/* ---------- locks ---------- */

const chains = new Map();

/** One at a time across tabs, or at least within this one where the browser has no Web Locks. */
function withLock(locks, name, fn) {
  if (locks?.request) return locks.request(name, fn);
  const run = (chains.get(name) || Promise.resolve()).then(fn);
  chains.set(name, run.catch(() => {}));
  return run;
}

/* ---------- Spotify's items → ours ---------- */

const image = (images) => images?.[0]?.url || '';
const seconds = (ms) => (ms > 0 ? Math.round(ms / 1000) : null);

/** A track or episode ready to become a Library item; null for what has no Spotify page (local files, ads, removed items). */
export function normalizeSpotifyItem(raw) {
  if (!raw?.id) return null;
  if (raw.type === 'episode' || raw.show) {
    return {
      kind: 'episode', type: 'audio', spotifyId: raw.id, url: `https://open.spotify.com/episode/${raw.id}`,
      title: raw.name || '', showTitle: raw.show?.name || '',
      artwork: image(raw.images) || image(raw.show?.images), durationSec: seconds(raw.duration_ms),
    };
  }
  return {
    kind: 'track', type: 'song', spotifyId: raw.id, url: `https://open.spotify.com/track/${raw.id}`,
    title: raw.name || '', artist: (raw.artists || []).map((a) => a?.name).filter(Boolean).join(', '),
    album: raw.album?.name || '', artwork: image(raw.album?.images), durationSec: seconds(raw.duration_ms),
  };
}

const normalizePlaylist = (p) => (p?.id ? {
  id: p.id,
  name: p.name || '',
  owner: p.owner?.display_name || p.owner?.id || '',
  image: image(p.images),
  count: p.items?.total ?? p.tracks?.total ?? null, // `tracks` was renamed `items` in 2026
  url: `https://open.spotify.com/playlist/${p.id}`,
} : null);

/* ---------- the connection ---------- */

/** Is the app running from the Home Screen? The callback page compares this with where it opened. */
const isStandalone = () => !!(globalThis.navigator?.standalone || globalThis.matchMedia?.('(display-mode: standalone)').matches);

export function createSpotifyAuth({
  clientId = SPOTIFY_CLIENT_ID,
  getUserId,
  storage = globalThis.localStorage,
  fetchImpl = (...args) => fetch(...args),
  locks = globalThis.navigator?.locks,
  crypto = globalThis.crypto,
  now = Date.now,
  redirectUri,
} = {}) {
  const user = () => getUserId?.() || null;
  const readToken = (userId) => (userId ? readJson(storage, tokenKey(userId)) : null);
  const saveToken = (userId, token) => storage.setItem(tokenKey(userId), JSON.stringify(token));
  const readPending = () => readJson(storage, PENDING_KEY);
  const expired = (pending) => !(now() - pending.createdAt < PENDING_MS);
  const clearPending = () => {
    storage.removeItem(PENDING_KEY);
    storage.removeItem(CALLBACK_KEY);
  };
  // Connecting and refreshing share one lock: both replace the stored token.
  const locked = (userId, fn) => withLock(locks, `${PREFIX}auth.${userId}`, fn);
  const notConnected = () => fail('not_connected', 'Connect Spotify in Settings first.');

  async function request(url, opts) {
    try {
      return await fetchImpl(url, { ...opts, signal: globalThis.AbortSignal?.timeout?.(TIMEOUT_MS) });
    } catch {
      throw fail('network', 'Could not reach Spotify. Check your connection and try again.', { transient: true });
    }
  }

  const unavailable = (status) => fail('unavailable', 'Spotify is having trouble right now. Try again in a bit.', { status, transient: true });

  /** Ask for tokens. Throws `transient` when it's worth trying again, else `oauthError` says why Spotify refused. */
  async function requestToken(params) {
    const res = await request(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, ...params }).toString(),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.access_token) return data;
    if (res.ok || res.status >= 500 || res.status === 429) throw unavailable(res.status);
    throw fail('token_refused', `Spotify refused to connect (${data?.error_description || data?.error || res.status}).`, { status: res.status, oauthError: data?.error || null });
  }

  /** Her name on Spotify, for Settings. Best effort: connecting works without it. */
  async function fetchProfile(accessToken) {
    try {
      const res = await request(`${API}/me`, { headers: { Authorization: `Bearer ${accessToken}` } });
      const me = res.ok ? await res.json() : null;
      if (!me?.id) return null;
      return { displayName: me.display_name || me.id, id: me.id, ...(me.email && { email: me.email }), ...(me.product && { product: me.product }) };
    } catch {
      return null;
    }
  }

  /** Runs inside the lock. */
  async function finish(input, userId) {
    const pending = readPending();
    if (!pending) throw fail('no_pending', 'Start connecting Spotify from Settings first.');
    if (pending.userId !== userId) {
      storage.removeItem(CALLBACK_KEY);
      throw fail('wrong_account', 'That Spotify sign-in was started from another Palabrista account.');
    }
    if (expired(pending)) {
      clearPending();
      throw fail('expired', 'That took too long. Connect Spotify again.');
    }
    // Her real sign-in may still be on its way, so a wrong state doesn't cancel it.
    if (input.state !== pending.state) {
      storage.removeItem(CALLBACK_KEY);
      throw fail('state_mismatch', "That code doesn't match this sign-in. Copy the newest one, or connect again.");
    }

    let data;
    try {
      data = await requestToken({ grant_type: 'authorization_code', code: input.code, redirect_uri: pending.redirectUri, code_verifier: pending.verifier });
    } catch (e) {
      if (e.transient) throw e; // the code may still be good: keep it for the next try
      clearPending();
      if (e.oauthError === 'invalid_grant') throw fail('code_expired', 'That code has expired or was already used. Connect Spotify again.');
      throw e;
    }
    // She may have signed out, switched accounts or cancelled while Spotify was answering.
    if (user() !== userId || readPending()?.state !== pending.state) throw fail('cancelled', 'Connecting Spotify was cancelled.');

    const token = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token || null,
      expiresAt: now() + (Number(data.expires_in) || 3600) * 1000,
      scope: data.scope || '',
      profile: null,
    };
    saveToken(userId, token);
    clearPending();
    const profile = await fetchProfile(token.accessToken);
    if (profile && readToken(userId)?.accessToken === token.accessToken) saveToken(userId, { ...token, profile });
    return { account: profile, returnTo: pending.returnTo };
  }

  /** `rejected`: an access token Spotify just turned down, so it's replaced even if it looks current. */
  async function accessToken(rejected = null) {
    const userId = user();
    const usable = (t) => !!t?.accessToken && t.accessToken !== rejected && t.expiresAt - now() > REFRESH_EARLY_MS;
    const stored = readToken(userId);
    if (!stored) throw notConnected();
    if (usable(stored)) return stored.accessToken;

    return locked(userId, async () => {
      const token = readToken(userId); // another call or tab may have refreshed while we waited
      if (!token) throw notConnected();
      if (usable(token)) return token.accessToken;
      const reconnect = () => {
        clearSpotifyTokensForUser(userId, storage);
        return fail('reconnect_required', 'Spotify needs you to connect again.');
      };
      if (!token.refreshToken) throw reconnect();

      let data = null;
      let error = null;
      try {
        data = await requestToken({ grant_type: 'refresh_token', refresh_token: token.refreshToken });
      } catch (e) {
        error = e;
      }
      // Disconnected or signed out meanwhile: don't bring the token back. Replaced: use the new one.
      const current = readToken(userId);
      if (!current) throw notConnected();
      if (current.refreshToken !== token.refreshToken && usable(current)) return current.accessToken;
      if (error) throw error.oauthError === 'invalid_grant' ? reconnect() : error;

      // Spotify can swap the refresh token each time, and the old one stops working: save it first.
      saveToken(userId, {
        ...current,
        accessToken: data.access_token,
        refreshToken: data.refresh_token || token.refreshToken,
        expiresAt: now() + (Number(data.expires_in) || 3600) * 1000,
        scope: data.scope || current.scope,
      });
      return data.access_token;
    });
  }

  /** GET from the Web API: its JSON, or null when there is nothing (204). Only a 401 is tried again, once. */
  async function apiFetch(path, params) {
    const qs = params ? `?${new URLSearchParams(params)}` : '';
    const get = (token) => request(`${API}${path}${qs}`, { headers: { Authorization: `Bearer ${token}` } });
    let token = await accessToken();
    let res = await get(token);
    if (res.status === 401) {
      token = await accessToken(token);
      res = await get(token);
    }
    if (res.status === 204) return null;
    const text = await res.text().catch(() => null);
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      if (res.ok) throw unavailable(res.status);
    }
    if (res.ok) {
      if (text === null) throw unavailable(res.status);
      return data;
    }

    const { status } = res;
    if (status === 401) throw fail('reconnect_required', 'Spotify needs you to connect again.', { status });
    if (status === 429) {
      const wait = Number(res.headers.get('Retry-After'));
      const retryAfterSec = wait > 0 ? wait : null;
      if (/QUOTA_EXCEEDED/i.test(text || '')) throw fail('quota_exceeded', "Palabrista has used up Spotify's limit for now. Try again later.", { status, retryAfterSec });
      throw fail('rate_limited', retryAfterSec ? `Spotify asked for a break. Try again in ${retryAfterSec < 90 ? `${retryAfterSec} seconds` : `${Math.ceil(retryAfterSec / 60)} minutes`}.` : 'Spotify asked for a break. Try again in a minute.', { status, retryAfterSec });
    }
    if (status >= 500) throw unavailable(status);
    const detail = data?.error?.message;
    if (status === 403) throw fail('forbidden', `Spotify won't share that${detail ? ` (${detail})` : ''}.`, { status });
    if (status === 404) throw fail('not_found', "Spotify couldn't find that.", { status });
    throw fail('api_error', `Spotify couldn't do that (${detail || status}).`, { status });
  }

  /** One page of a list. Items we can't use are dropped, but still counted in `nextOffset` and `total`. */
  async function page(path, { limit = 20, offset = 0 } = {}, normalize, params) {
    const size = Math.min(50, Math.max(1, Math.floor(limit) || 20));
    const from = Math.max(0, Math.floor(offset) || 0);
    const data = await apiFetch(path, { limit: size, offset: from, ...params });
    return {
      items: (data?.items || []).map(normalize).filter(Boolean),
      nextOffset: data?.next ? from + (data.limit || size) : null,
      total: data?.total ?? null,
    };
  }

  return {
    configured: () => spotifyConfigured(clientId),
    connected: () => !!readToken(user())?.accessToken,
    /** { displayName, id, email?, product? }, or null (also when connected but Spotify didn't say). */
    account: () => readToken(user())?.profile || null,
    /** A sign-in is halfway through: Settings shows the box to paste the code. */
    hasPendingAuth() {
      const pending = readPending();
      return !!pending && !!user() && pending.userId === user() && !expired(pending);
    },

    /** Gets a sign-in ready and gives Spotify's address for it; the caller goes there. */
    async startConnect({ returnTo = '#/settings' } = {}) {
      if (!spotifyConfigured(clientId)) throw fail('not_configured', "Spotify isn't set up in Palabrista yet.");
      const userId = user();
      if (!userId) throw fail('sign_in_required', 'Sign in to Palabrista before connecting Spotify.');
      const verifier = randomString(64, crypto);
      const state = randomString(32, crypto);
      const uri = redirectUri || spotifyRedirectUri();
      const challenge = await pkceChallenge(verifier, crypto);
      storage.removeItem(CALLBACK_KEY);
      storage.setItem(PENDING_KEY, JSON.stringify({ state, verifier, userId, redirectUri: uri, returnTo, createdAt: now(), standalone: isStandalone() }));
      return buildAuthorizeUrl({ clientId, redirectUri: uri, state, challenge, scopes: SPOTIFY_SCOPES });
    },

    /** From the callback ({ code, state }) or what she pasted. Gives { account, returnTo }. */
    async finishCallback(input) {
      const userId = user();
      if (!userId) throw fail('sign_in_required', 'Sign in to Palabrista before connecting Spotify.');
      const parsed = typeof input === 'string' ? parsePastedCallback(input) : input;
      if (!parsed?.code || !parsed?.state) throw fail('invalid_code', "That doesn't look like the code from Spotify. Copy it again.");
      return locked(userId, () => finish(parsed, userId));
    },

    /**
     * Finish a sign-in spotify.html left for us: { account, returnTo }, or null when there is none.
     * Safe to call from every tab at once: they take turns, and only the first finds it.
     */
    async consumePendingCallback() {
      const userId = user();
      // Not signed in (or not yet, at boot): leave it for a later call.
      if (!userId || !storage.getItem(CALLBACK_KEY)) return null;
      return locked(userId, async () => {
        const callback = readJson(storage, CALLBACK_KEY);
        if (!callback?.code || !callback.state || !readPending()) {
          storage.removeItem(CALLBACK_KEY);
          return null;
        }
        return finish(callback, userId);
      });
    },

    disconnect() {
      const userId = user();
      if (userId) clearSpotifyTokensForUser(userId, storage);
      clearPending();
    },

    getAccessToken: () => accessToken(),

    /** What's playing on her Spotify now, or null (nothing, an ad, a local file). */
    async getNowPlaying() {
      const data = await apiFetch('/me/player/currently-playing', { additional_types: 'track,episode' });
      return normalizeSpotifyItem(data?.item);
    },
    getLikedSongs: (opts) => page('/me/tracks', opts, (e) => normalizeSpotifyItem(e?.track || e?.item)),
    getSavedEpisodes: (opts) => page('/me/episodes', opts, (e) => normalizeSpotifyItem(e?.episode || e?.item)),
    getPlaylists: (opts) => page('/me/playlists', opts, normalizePlaylist),
    async getPlaylistItems(playlistId, opts) {
      try {
        return await page(`/playlists/${encodeURIComponent(playlistId)}/items`, opts, (e) => normalizeSpotifyItem(e?.item || e?.track), { additional_types: 'track,episode' });
      } catch (e) {
        if (e.code !== 'not_found') throw e;
        throw fail('editorial_playlist', 'Spotify hides its own editorial playlists from personal apps. Copy songs into one of your own playlists to import them.', { status: 404 });
      }
    },
    getTrack: async (id) => normalizeSpotifyItem(await apiFetch(`/tracks/${encodeURIComponent(id)}`)),
    /** Episodes by title or podcast, 10 at a time (Spotify's most). They don't say which podcast they're from. */
    async searchEpisodes(text, { offset = 0 } = {}) {
      const list = (await apiFetch('/search', { q: text, type: 'episode', limit: 10, offset }))?.episodes;
      return {
        items: (list?.items || []).map((e) => {
          const item = normalizeSpotifyItem(e && { ...e, type: 'episode' });
          return item && { ...item, date: e.release_date || '' };
        }).filter(Boolean),
        nextOffset: list?.next ? offset + 10 : null,
      };
    },
    getEpisode: async (id) => normalizeSpotifyItem(await apiFetch(`/episodes/${encodeURIComponent(id)}`)),
  };
}
