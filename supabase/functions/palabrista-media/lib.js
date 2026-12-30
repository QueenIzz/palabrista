// The pure half of the palabrista-media function: which addresses are safe to fetch, reading podcast
// feeds, and turning Deepgram's words into transcript lines. No imports and no network, so Deno
// (index.ts) and `node --test` (test/palabrista-media.test.mjs) load this same file.

/** An error the app is told about: an HTTP status and a short `code` beside the message. */
export class MediaError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// ── Addresses ────────────────────────────────────────────────────────────────────────────────

const badUrl = (why) => new MediaError(400, 'bad_url', `That address can't be used: ${why}.`);

/** Not a public internet address. Anything that can't be read as an IP counts as private. */
export function isPrivateIp(ip) {
  const s = String(ip ?? '').trim().replace(/%.*$/, ''); // "fe80::1%eth0"
  if (!s.includes(':')) {
    const p = /^\d{1,3}(\.\d{1,3}){3}$/.test(s) ? s.split('.').map(Number) : null;
    if (!p || p.some((n) => n > 255)) return true;
    const [a, b, c] = p;
    return a === 0 || a === 10 || a === 127 || a >= 224 // this network, private, loopback, multicast and reserved
      || (a === 100 && b >= 64 && b < 128) // carrier NAT
      || (a === 169 && b === 254) // link-local, cloud metadata
      || (a === 172 && b >= 16 && b < 32)
      || (a === 192 && (b === 168 || (b === 0 && c === 0)))
      || (a === 198 && (b === 18 || b === 19)); // benchmarking
  }
  const g = ipv6Groups(s);
  if (!g) return true;
  const v4 = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  if (g.slice(0, 5).every((n) => n === 0)) return true; // ::, ::1, ::ffff:a.b.c.d, ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return isPrivateIp(v4(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return isPrivateIp(v4(g[1], g[2])); // 6to4
  return (g[0] & 0xfe00) === 0xfc00 // unique local
    || (g[0] & 0xff80) === 0xfe80 // link-local, and the old site-local
    || (g[0] & 0xff00) === 0xff00; // multicast
}

/** The eight numbers of an IPv6 address, or null. The URL parser does the checking and shortening. */
function ipv6Groups(s) {
  let host;
  try {
    host = new URL(`http://[${s}]/`).hostname.slice(1, -1);
  } catch {
    return null;
  }
  const [head, tail] = host.split('::');
  const nums = (part) => (part ? part.split(':').map((x) => parseInt(x, 16)) : []);
  const a = nums(head);
  const b = nums(tail);
  return [...a, ...Array(8 - a.length - b.length).fill(0), ...b];
}

/** A URL this server may fetch, as a URL object. Throws a MediaError (400 'bad_url') otherwise. */
export function assertSafeUrl(raw, { allowHttp = false } = {}) {
  const s = raw instanceof URL ? raw.href : String(raw ?? '').trim();
  // The URL parser quietly repairs these ("https:\\host", "https:host", a newline in the middle).
  if (!/^https?:\/\/[^/]/i.test(s) || /[\\\u0000-\u001f\u007f]/.test(s)) throw badUrl('it is not a web address');
  let u;
  try {
    u = new URL(s);
  } catch {
    throw badUrl('it is not a web address');
  }
  if (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) throw badUrl('it has to be https');
  if (u.username || u.password) throw badUrl('it has a sign-in in it');
  if (u.port && u.port !== '443' && u.port !== '80') throw badUrl('it uses an unusual port');
  // By now 2130706433, 0x7f.1 and 0177.0.0.1 have all been rewritten as 127.0.0.1.
  const host = u.hostname.replace(/\.$/, '');
  if (!host) throw badUrl('it has no host');
  if (host.startsWith('[') || /^\d+(\.\d+){3}$/.test(host)) throw badUrl('it is a bare IP address');
  if (!host.includes('.') || /\.(local|localhost|internal|arpa)$/.test(host)) throw badUrl('it is on a private network');
  return u;
}

/** A Spotify link (open.spotify.com, or a spotify.link short one), as a URL object. */
export function assertSpotifyUrl(raw) {
  const u = assertSafeUrl(raw);
  if (u.port || !['open.spotify.com', 'spotify.link'].includes(u.hostname)) throw badUrl('it is not a Spotify link');
  return u;
}

/** "https://open.spotify.com/episode/<id>" for a link to one thing, else null. Same rule as src/model/media.js. */
export function canonicalSpotifyUrl(u) {
  if (u.hostname !== 'open.spotify.com') return null;
  const m = u.pathname.match(/^\/(?:(?:intl-[\w-]+|embed|embed-podcast)\/)*(track|episode|album|playlist|show)\/([A-Za-z0-9]+)(?:\/|$)/);
  return m ? `https://open.spotify.com/${m[1]}/${m[2]}` : null;
}

/** When a sign-in token runs out (seconds since 1970), or 0 when it can't be read. Doesn't check the token. */
export function jwtExpiry(jwt) {
  try {
    const part = String(jwt).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return Number(JSON.parse(atob(part)).exp) || 0;
  } catch {
    return 0;
  }
}

// ── Podcast feeds ────────────────────────────────────────────────────────────────────────────

/** itunes:duration ("1845", "42.5", "30:45", "1:02:15") → seconds, or null. */
export function parseDurationSec(raw) {
  const s = String(raw ?? '').trim();
  if (!/^(\d+:){0,2}\d+(\.\d+)?$/.test(s)) return null;
  const parts = s.split(':').map(Number);
  if (parts.slice(1).some((n) => n >= 60)) return null;
  const secs = parts.reduce((acc, n) => acc * 60 + n, 0);
  return Number.isFinite(secs) && secs > 0 ? secs : null;
}

// XML's own five, plus the HTML ones feeds leave in Spanish titles.
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', uuml: 'ü', ntilde: 'ñ',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Uuml: 'Ü', Ntilde: 'Ñ',
  iquest: '¿', iexcl: '¡', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’',
  ndash: '–', mdash: '—', hellip: '…',
};

/** Decodes once ("&amp;lt;" → "&lt;"). Unknown names stay as they are; impossible code points are dropped. */
export function decodeXmlEntities(s) {
  return String(s ?? '').replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (all, hex, dec, name) => {
    if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : all;
    const n = hex ? parseInt(hex, 16) : Number(dec);
    const control = n < 32 && n !== 9 && n !== 10 && n !== 13;
    return control || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) ? '' : String.fromCodePoint(n);
  });
}

/** Unwraps every <![CDATA[...]]>, leaving its text. */
export const stripCdata = (s) => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');

/** The text of the first <name>…</name>, or ''. */
function tagText(xml, name) {
  const open = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>`, 'i'));
  if (!open || open[0].endsWith('/>')) return '';
  const from = open.index + open[0].length;
  const len = xml.slice(from).search(new RegExp(`</${name}\\s*>`, 'i'));
  return len < 0 ? '' : decodeXmlEntities(xml.slice(from, from + len)).replace(/\s+/g, ' ').trim();
}

/** The attributes of every <name …>, as objects with lower-case keys. */
function tagAttrs(xml, name) {
  return [...xml.matchAll(new RegExp(`<${name}\\s([^>]*)>`, 'gi'))].map(([, inside]) => {
    const out = {};
    for (const [, key, a, b] of inside.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      out[key.toLowerCase()] = decodeXmlEntities(a ?? b).trim();
    }
    return out;
  });
}

const TRANSCRIPT_FORMATS = ['vtt', 'srt', 'p2json', 'text']; // best first; the names parseTranscript uses

/** The parseTranscript format ('vtt' | 'srt' | 'p2json' | 'text') of a feed's transcript, or null (HTML, a PDF). */
export function transcriptFormat({ type, url }) {
  const mime = String(type || '').split(';')[0].trim().toLowerCase();
  if (mime === 'text/vtt') return 'vtt';
  if (/^(application|text)\/(x-)?(srt|subrip)$/.test(mime)) return 'srt';
  if (mime === 'application/json') return 'p2json';
  const ext = String(url || '').split(/[?#]/)[0].match(/\.(vtt|srt|json|txt)$/i)?.[1].toLowerCase();
  if (ext && (!mime || mime === 'text/plain' || mime === 'application/octet-stream')) return { vtt: 'vtt', srt: 'srt', json: 'p2json', txt: 'text' }[ext];
  return mime === 'text/plain' ? 'text' : null;
}

/** Best first: Spanish when the feed offers several languages, then the format with the best times. */
function rankTranscripts(list) {
  const langs = new Set(list.map((t) => t.language?.slice(0, 2).toLowerCase()).filter(Boolean));
  const langRank = (t) => (langs.size < 2 ? 0 : !t.language ? 1 : /^es\b/i.test(t.language) ? 0 : 2);
  const formatRank = (t) => {
    const i = TRANSCRIPT_FORMATS.indexOf(transcriptFormat(t));
    return i < 0 ? TRANSCRIPT_FORMATS.length : i;
  };
  return [...list].sort((a, b) => langRank(a) - langRank(b) || formatRank(a) - formatRank(b));
}

/** One "<item>…</item>" → { title, guid, pubDate, durationSec, audioUrl, audioType, transcripts: [{ url, type, language }] }. */
export function extractRssItem(itemXml) {
  // Show notes hold HTML of their own: escape the tags inside CDATA so they can't pass for the feed's.
  const xml = String(itemXml ?? '').replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, (m) => (
    m.startsWith('<!--') ? '' : stripCdata(m).replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  const files = tagAttrs(xml, 'enclosure').filter((e) => e.url);
  const audio = files.find((e) => /^audio\//i.test(e.type || ''))
    || files.find((e) => /\.(mp3|m4a|aac|ogg|opus|wav)(\?|$)/i.test(e.url))
    || files.find((e) => !/^(video|image|text)\/|pdf/i.test(e.type || ''));
  return {
    title: tagText(xml, 'title') || tagText(xml, 'itunes:title'),
    guid: tagText(xml, 'guid') || null,
    pubDate: tagText(xml, 'pubDate') || null,
    durationSec: parseDurationSec(tagText(xml, 'itunes:duration')),
    audioUrl: audio?.url || null,
    audioType: audio?.type || null,
    transcripts: rankTranscripts(tagAttrs(xml, 'podcast:transcript').filter((t) => t.url)
      .map((t) => ({ url: t.url, type: t.type || null, language: t.language || null }))),
  };
}

/** Feed text in, whole "<item>…</item>" strings out, however the text was cut up. */
function itemScanner() {
  let buf = '';
  let pos = 0; // read up to here
  let start = -1; // where the open <item> begins
  let closer = null; // inside CDATA or a comment: what ends it
  return function* (text) {
    buf += text;
    for (;;) {
      if (closer) {
        const at = buf.indexOf(closer, pos);
        if (at < 0) {
          pos = Math.max(pos, buf.length - closer.length + 1);
          break;
        }
        pos = at + closer.length;
        closer = null;
      }
      const token = /<item(?=[\s>])|<\/item\s*>|<!--|<!\[CDATA\[/g;
      token.lastIndex = pos;
      const m = token.exec(buf);
      if (!m) {
        // A tag may have been cut in half at the end: read that bit again with the next chunk.
        const lt = buf.lastIndexOf('<');
        pos = lt >= pos && buf.length - lt < 64 ? lt : buf.length;
        break;
      }
      pos = m.index + m[0].length;
      if (m[0] === '<!--') closer = '-->';
      else if (m[0] === '<![CDATA[') closer = ']]>';
      else if (m[0] === '<item') start = m.index;
      else if (start >= 0) {
        yield buf.slice(start, pos);
        start = -1;
      }
    }
    const keep = start >= 0 ? start : pos;
    buf = buf.slice(keep);
    pos -= keep;
    if (start >= 0) start = 0;
  };
}

export const MAX_FEED_BYTES = 15 * 1024 * 1024;

/**
 * Yields each "<item>…</item>" of a feed as its text arrives (`chunks`: an iterable or async iterable
 * of strings). Stops, and so stops the download, right after the item with this exact `guid`, or at
 * `maxBytes`: feeds list the newest first, so a cut-off one only loses old episodes.
 * @param {Iterable<string> | AsyncIterable<string>} chunks
 * @param {{ guid?: string | null, maxBytes?: number }} [options]
 */
export async function* scanRssChunks(chunks, { guid = null, maxBytes = MAX_FEED_BYTES } = {}) {
  const scan = itemScanner();
  const encoder = new TextEncoder();
  let bytes = 0;
  for await (const chunk of chunks) {
    const size = encoder.encode(chunk).length;
    const full = bytes + size >= maxBytes;
    for (const xml of scan(bytes + size > maxBytes ? chunk.slice(0, maxBytes - bytes) : chunk)) {
      yield xml;
      if (guid && extractRssItem(xml).guid === guid) return;
    }
    if (full) return;
    bytes += size;
  }
}

const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const wordsOnly = (s) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** A title for comparing: no case, accents or punctuation. */
export const normalizeTitle = (s) => wordsOnly(plain(s));

const EPISODE_WORD = /^\W*(?:(?:s|t|season|temporada)\s*\d+\W*)?(?:episodio|episode|ep|e|capitulo|cap|programa|#|n[.º°o]+)[\s.#:]*(\d+)(?!\p{L}|\p{N})/u;
const BARE_NUMBER = /^\W*(\d+)\s*[:.\-–—|)]/u;

/** "Ep. 12: El Año" → { full: 'ep 12 el ano', bare: 'el ano', num: 12 }. */
function titleParts(s) {
  const p = plain(s);
  const full = wordsOnly(p);
  const m = p.match(EPISODE_WORD) || p.match(BARE_NUMBER);
  const bare = m ? wordsOnly(p.slice(m[0].length)) : '';
  return bare ? { full, bare, num: Number(m[1]) } : { full, bare: full, num: null };
}

/** 3: same title. 2: same but for an episode number only one of them has. Under 1: the share of words in common. */
function titleScore(a, b) {
  if (!a.full || !b.full) return 0;
  if (a.full === b.full) return 3;
  if (a.bare === b.bare && (a.num == null || b.num == null || a.num === b.num)) return 2;
  const x = new Set(a.bare.split(' '));
  const y = new Set(b.bare.split(' '));
  return ([...x].filter((w) => y.has(w)).length / new Set([...x, ...y]).size) * 0.99;
}

/**
 * The episode in a feed's parsed items (extractRssItem): the exact `guid`, else the same title, with
 * the closest length when several share it. If that still can't tell them apart, `match` is null
 * rather than a guess, and she picks from `candidates` (the 5 nearest).
 * Returns { match: the item | null, candidates: [{ title, guid, pubDate, durationSec, audioUrl, transcript }] }.
 * @param {Iterable<ReturnType<typeof extractRssItem>>} items
 * @param {{ guid?: string | null, episodeTitle?: string, durationSec?: number | null }} [want]
 */
export function findEpisodeInRss(items, { guid = null, episodeTitle = '', durationSec = null } = {}) {
  const want = titleParts(episodeTitle);
  const scored = [];
  let match = null;
  for (const item of items) {
    const off = durationSec > 0 && item.durationSec ? Math.abs(item.durationSec - durationSec) : Infinity;
    const exact = !!guid && item.guid === guid;
    scored.push({ item, off, score: exact ? 4 : titleScore(want, titleParts(item.title)) });
    if (exact) {
      match = item;
      break;
    }
  }
  const closer = (a, b) => (a.off === b.off ? 0 : a.off - b.off); // Infinity - Infinity is NaN
  scored.sort((a, b) => b.score - a.score || closer(a, b));
  const [first, second] = scored;
  if (!match && first?.score >= 2) {
    const tied = second && second.score === first.score && second.off === first.off;
    if (!tied) match = first.item;
  }
  const candidates = scored.filter((s) => s.score > 0 || !want.full).slice(0, 5).map(({ item }) => ({
    title: item.title, guid: item.guid, pubDate: item.pubDate, durationSec: item.durationSec, audioUrl: item.audioUrl,
    transcript: item.transcripts?.[0] || null,
  }));
  return { match, candidates };
}

// ── Deepgram ─────────────────────────────────────────────────────────────────────────────────

const PAUSE_SEC = 0.85;
const PAUSE_MIN_WORDS = 6;
const SENTENCE_END = /[.?!…]["'»”’)\]]*$/;
const CLAUSE_END = /[,;:]["'»”’)\]]*$/;
const ABBREVIATION = /^[¿¡"'«“(]*(?:sra?|srta|dra?|prof|ee|mrs?|ms)\.$/i; // "el Sr. López" is one sentence
const round2 = (x) => Math.round(x * 100) / 100;

/**
 * Deepgram's answer → { segments: [{ t, end, text }], durationSec }: a sentence per line, and long ones
 * split at a pause, or at `maxSegSec` / `maxWords` (at the last comma, when there is a good one).
 */
export function segmentsFromDeepgram(dgJson, { maxSegSec = 12, maxWords = 28 } = {}) {
  const results = dgJson?.results;
  const read = (list) => (Array.isArray(list) ? list : [])
    .map((w) => ({ t: w?.start, end: Number.isFinite(w?.end) ? w.end : w?.start, text: String(w?.punctuated_word || w?.word || w?.transcript || '').trim() }))
    .filter((w) => Number.isFinite(w.t) && w.text);

  const segments = [];
  let cur = [];
  const flush = (n = cur.length) => {
    const part = cur.slice(0, n);
    cur = cur.slice(n);
    if (part.length) segments.push({ t: round2(part[0].t), end: round2(part.at(-1).end), text: part.map((w) => w.text).join(' ') });
  };

  const words = read(results?.channels?.[0]?.alternatives?.[0]?.words);
  if (words.length) {
    for (const w of words) {
      if (cur.length >= PAUSE_MIN_WORDS && w.t - cur.at(-1).end > PAUSE_SEC) flush();
      while (cur.length && (cur.length >= maxWords || w.end - cur[0].t > maxSegSec)) {
        // The last comma, unless it would leave a scrap of a line in front of it.
        const comma = cur.findLastIndex((x) => CLAUSE_END.test(x.text));
        flush(comma + 1 >= cur.length / 3 ? comma + 1 : cur.length);
      }
      cur.push(w);
      if (SENTENCE_END.test(w.text) && !ABBREVIATION.test(w.text)) flush();
    }
    flush();
  } else {
    for (const u of read(results?.utterances)) segments.push({ t: round2(u.t), end: round2(u.end), text: u.text });
  }

  const total = dgJson?.metadata?.duration;
  return { segments, durationSec: Number.isFinite(total) && total > 0 ? round2(total) : segments.at(-1)?.end ?? null };
}
