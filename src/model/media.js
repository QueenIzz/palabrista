// What a link points at, so the Library can file it and the reader can play it.

/** { kind: 'youtube'|'instagram'|'netflix'|'spotify'|'web', id?, t?, url } (url: canonical, without the time). */
export function parseMediaUrl(raw) {
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return null;
  }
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
  if (host === 'open.spotify.com') return { kind: 'spotify', t, url: `https://open.spotify.com${u.pathname}` };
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

/** Library type from a link. */
export const typeForLink = (m) => (!m ? 'other' : m.kind === 'youtube' || m.kind === 'netflix' ? 'video' : m.kind === 'instagram' ? 'social' : m.kind === 'spotify' ? 'audio' : 'article');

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
