// What a link points at, so the Library can file it and the reader can play it.

const SPOTIFY_TYPE = 'track|episode|album|playlist|show';
// Locale and embed prefixes ("/intl-es/", "/embed/") point at the same thing as the plain path.
const SPOTIFY_PATH = new RegExp(`^/(?:(?:intl-[\\w-]+|embed|embed-podcast)/)*(${SPOTIFY_TYPE})/([A-Za-z0-9]+)(?:/|$)`);
const SPOTIFY_URI = new RegExp(`^(${SPOTIFY_TYPE}):([A-Za-z0-9]+)$`);

/**
 * { kind: 'youtube'|'instagram'|'netflix'|'spotify'|'web', id?, t?, url } (url: canonical, without the time).
 * Spotify gives { kind, spotifyType, spotifyId, t, url } and never an `id`: `sourceIdForUrl` hashes
 * `spotify:<url>` for it, and an `id` would change the Library id of everything already saved.
 * spotifyType: 'track' | 'episode' | 'album' | 'playlist' | 'show', 'short' (a spotify.link address,
 * which has to be looked up to know what it is), or null (another page, like an artist).
 */
export function parseMediaUrl(raw) {
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return null;
  }
  const spotify = (type, id, t) => ({ kind: 'spotify', spotifyType: type, spotifyId: id, t, url: `https://open.spotify.com/${type}/${id}` });
  const host = u.hostname.replace(/^(www\.|m\.|music\.)/, '');
  const t = parseT(u.searchParams.get('t') || u.searchParams.get('start') || (u.hash.match(/t=([^&]+)/) || [])[1]);
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0];
    return id ? { kind: 'youtube', id, t, url: `https://www.youtube.com/watch?v=${id}` } : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/);
    const id = m ? m[1] : u.searchParams.get('v');
    if (id) return { kind: 'youtube', id, t, url: `https://www.youtube.com/watch?v=${id}` };
  }
  if (host === 'instagram.com') {
    const m = u.pathname.match(/^\/(?:p|reel|reels|tv)\/([\w-]+)/);
    if (m) return { kind: 'instagram', id: m[1], t, url: `https://www.instagram.com/reel/${m[1]}/` };
  }
  if (host === 'netflix.com') {
    const m = u.pathname.match(/\/(?:watch|title)\/(\d+)/);
    if (m) return { kind: 'netflix', id: m[1], t, url: `https://www.netflix.com/watch/${m[1]}` };
  }
  if (u.protocol === 'spotify:') {
    const m = u.pathname.match(SPOTIFY_URI);
    if (m) return spotify(m[1], m[2], t);
  }
  if (host === 'open.spotify.com') {
    const m = u.pathname.match(SPOTIFY_PATH);
    if (m) return spotify(m[1], m[2], t);
    return { kind: 'spotify', spotifyType: null, spotifyId: null, t, url: `https://open.spotify.com${u.pathname}` };
  }
  if (host === 'spotify.link') return { kind: 'spotify', spotifyType: 'short', spotifyId: null, t, url: `https://spotify.link${u.pathname}` };
  u.hash = '';
  for (const p of [...u.searchParams.keys()]) if (/^utm_|^fbclid$|^gclid$/.test(p)) u.searchParams.delete(p);
  return { kind: 'web', t, url: u.toString() };
}

function parseT(v) {
  if (!v) return null;
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  const m = String(v).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m || !m[0]) return null;
  return (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0);
}

/** A Spotify link to a list of things (album, playlist, podcast), not one thing to play and read along with. */
export const isSpotifyCollection = (m) => m?.kind === 'spotify' && ['album', 'playlist', 'show'].includes(m.spotifyType);

/** Library type from a link. */
export const typeForLink = (m) => (!m ? 'other' : m.kind === 'youtube' || m.kind === 'netflix' ? 'video' : m.kind === 'instagram' ? 'social' : m.kind === 'spotify' ? (m.spotifyType === 'track' ? 'song' : 'audio') : 'article');

/** A short stable hash (FNV-1a, base 36): the same link gives the same Library id on every device. */
export function hashId(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** The Library id for a link (so captures from the extension and the phone find their source). */
export const sourceIdForUrl = (m) => 'u' + hashId(m.kind === 'web' ? m.url : `${m.kind}:${m.id || m.url}`);

/**
 * The Library item already saved for a link, or null. Usually its id is the link's own; an item saved
 * before Spotify links were normalized ("/intl-es/track/…") has the id of its old address, so
 * otherwise compare where each item's link points now.
 */
export function findSourceForMedia(sources, media) {
  if (!media) return null;
  const all = [...(sources || [])].filter(Boolean);
  const id = sourceIdForUrl(media);
  return all.find((s) => s.id === id)
    || all.find((s) => s.url && parseMediaUrl(s.url)?.url === media.url)
    || null;
}

/**
 * A song or episode from her Spotify → the Library item to save. `existing` is the item she already
 * has for it, if any: everything she did there stays (place, notes, status, title, its podcast audio)
 * and only what was missing is filled in. `id`: for when the link's own id is taken.
 */
export function sourceFromSpotifyItem(item, { lang, existing = null, id = null, now = Date.now() }) {
  const media = parseMediaUrl(item.url);
  const old = existing || {};
  const oldTitle = /^(https?:\/\/|spotify:)/i.test(old.title || '') ? '' : old.title; // saved before we knew its name
  return {
    ...old,
    id: old.id || id || sourceIdForUrl(media),
    lang,
    // Songs were filed as audio before they had a type of their own.
    type: !old.type || old.type === 'audio' ? item.type : old.type,
    title: oldTitle || item.title || media.url,
    url: media.url,
    youtubeId: null,
    artist: old.artist || item.artist || '',
    showTitle: old.showTitle || item.showTitle || '',
    artwork: old.artwork || item.artwork || '',
    durationSec: old.durationSec || item.durationSec || null,
    status: old.status || 'using',
    createdAt: old.createdAt || now,
    touchedAt: now,
  };
}
