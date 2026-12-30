import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSafeUrl, assertSpotifyUrl, canonicalSpotifyUrl, decodeXmlEntities, extractRssItem, findEpisodeInRss,
  isPrivateIp, jwtExpiry, normalizeTitle, parseDurationSec, scanRssChunks, segmentsFromDeepgram, stripCdata,
} from '../supabase/functions/palabrista-media/lib.js';
import { supabaseClient } from '../src/sync/supabase.js';

const isBadUrl = (e) => e.status === 400 && e.code === 'bad_url';

// ── Addresses ──

test('assertSafeUrl: public https passes, http only when asked', () => {
  assert.equal(assertSafeUrl(' https://feeds.example.com/a?b=1 ').href, 'https://feeds.example.com/a?b=1');
  assert.equal(assertSafeUrl('https://example.com:443/').hostname, 'example.com');
  assert.throws(() => assertSafeUrl('http://example.com/a.mp3'), isBadUrl);
  assert.equal(assertSafeUrl('http://example.com/a.mp3', { allowHttp: true }).protocol, 'http:');
});

test('assertSafeUrl: refuses anything that could reach inside', () => {
  for (const bad of [
    '', null, 'nope', 'ftp://example.com/', 'file:///etc/passwd', 'javascript:alert(1)',
    'https:example.com', 'https:\\\\example.com', 'https://exa\nmple.com/', 'https:///x',
    'https://user:pw@example.com/', 'https://user@example.com/', 'https://example.com:8080/', 'https://example.com:22/',
    'https://127.0.0.1/', 'https://8.8.8.8/', 'https://2130706433/', 'https://0x7f000001/', 'https://0177.0.0.1/', 'https://127.1/',
    'https://169.254.169.254/latest/meta-data', 'https://[::1]/', 'https://[2606:4700::1111]/', 'https://[::ffff:127.0.0.1]/',
    'https://localhost/', 'https://LOCALHOST./', 'https://a.localhost/', 'https://printer.local/', 'https://metadata.google.internal/',
    'https://metadata.google.internal./', 'https://1.0.0.127.in-addr.arpa/', 'https://intranet/',
  ]) assert.throws(() => assertSafeUrl(bad, { allowHttp: true }), isBadUrl, String(bad));
});

test('isPrivateIp', () => {
  for (const ip of [
    '10.1.2.3', '127.0.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '100.64.0.1', '100.127.0.1', '0.0.0.0',
    '224.0.0.1', '255.255.255.255', '::', '::1', '0:0:0:0:0:0:0:1', 'fc00::1', 'fdab::1', 'fe80::1', 'fe80::1%eth0', 'ff02::1',
    '::ffff:10.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', '64:ff9b::10.0.0.1', '2002:7f00:1::', '', 'example.com', '300.1.1.1', ':::', null,
  ]) assert.equal(isPrivateIp(ip), true, String(ip));
  for (const ip of ['8.8.8.8', '172.15.0.1', '172.32.0.1', '100.63.0.1', '100.128.0.1', '192.167.1.1', '2606:4700:4700::1111', '64:ff9b::8.8.8.8']) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});

test('assertSpotifyUrl and canonicalSpotifyUrl', () => {
  const canon = (s) => canonicalSpotifyUrl(assertSpotifyUrl(s));
  assert.equal(canon('https://open.spotify.com/intl-es/episode/abc123?si=x'), 'https://open.spotify.com/episode/abc123');
  assert.equal(canon('https://open.spotify.com/embed/track/abc'), 'https://open.spotify.com/track/abc');
  assert.equal(canon('https://open.spotify.com/artist/abc'), null);
  assert.equal(assertSpotifyUrl('https://spotify.link/xyz').hostname, 'spotify.link');
  for (const bad of [
    'http://open.spotify.com/track/a', 'https://spotify.com/track/a', 'https://open.spotify.com.evil.com/track/a', 'https://evil.com/open.spotify.com',
    'https://a@open.spotify.com/track/a', 'https://open.spotify.com:80/track/a', 'https://xopen.spotify.com/track/a',
  ]) assert.throws(() => assertSpotifyUrl(bad), isBadUrl, bad);
});

test('jwtExpiry reads exp, and gives 0 for junk', () => {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  assert.equal(jwtExpiry(`${part({})}.${part({ exp: 1234, name: 'ñ?>' })}.sig`), 1234);
  assert.equal(jwtExpiry('junk'), 0);
  assert.equal(jwtExpiry(null), 0);
});

// ── Feeds ──

test('parseDurationSec', () => {
  for (const [raw, want] of [
    ['1845', 1845], [' 1845 ', 1845], ['42.5', 42.5], ['30:45', 1845], ['90:00', 5400], ['1:02:15', 3735], ['01:02:15', 3735], [60, 60],
    ['0', null], ['00:00', null], ['', null], [null, null], ['abc', null], ['-5', null], ['1:2:3:4', null], ['1:75', null], ['12:', null], ['1e5', null], ['Infinity', null],
  ]) assert.equal(parseDurationSec(raw), want, String(raw));
});

test('entities and CDATA', () => {
  assert.equal(decodeXmlEntities('A &amp; B &lt;i&gt; &quot;x&quot; &apos;y&apos;&nbsp;z'), 'A & B <i> "x" \'y\' z');
  assert.equal(decodeXmlEntities('It&#8217;s &#x2019; &#X41; a&ntilde;o'), 'It’s ’ A año');
  assert.equal(decodeXmlEntities('&amp;lt;'), '&lt;'); // once, not twice
  assert.equal(decodeXmlEntities('[&#0;&#xD800;&#x110000;&#99999999999999;]'), '[]');
  assert.equal(decodeXmlEntities('&bogus; &constructor; & co'), '&bogus; &constructor; & co');
  assert.equal(stripCdata('a<![CDATA[ <b> $1 ]]>c<![CDATA[d]]>'), 'a <b> $1 cd');
});

const ITEM = `<item>
  <description><![CDATA[<title>Falso</title> <enclosure url="https://x.com/no.mp3" type="audio/mpeg"/> fin]]></description>
  <!-- <guid>old</guid> -->
  <title><![CDATA[Ep. 12: El Año & la "ñ" &#8217;]]></title>
  <guid isPermaLink="false"> abc-12 </guid>
  <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
  <itunes:duration>30:45</itunes:duration>
  <enclosure length="1" type='audio/mpeg' url="https://cdn.example.com/12.mp3?a=1&amp;b=2" />
  <podcast:transcript url="https://t.example.com/12.json" type="application/json" />
  <podcast:transcript url="https://t.example.com/12.html" type="text/html" />
  <podcast:transcript url="https://t.example.com/12.srt" type="application/x-subrip" />
  <podcast:transcript url="https://t.example.com/12.vtt" type="text/vtt" />
  <podcast:transcript url="https://t.example.com/12.txt" type="text/plain" />
</item>`;

test('extractRssItem reads an item, and not the HTML in its show notes', () => {
  const it = extractRssItem(ITEM);
  assert.equal(it.title, 'Ep. 12: El Año & la "ñ" ’');
  assert.equal(it.guid, 'abc-12');
  assert.equal(it.pubDate, 'Tue, 01 Dec 2026 10:00:00 GMT');
  assert.equal(it.durationSec, 1845);
  assert.equal(it.audioUrl, 'https://cdn.example.com/12.mp3?a=1&b=2');
  assert.equal(it.audioType, 'audio/mpeg');
  assert.deepEqual(it.transcripts.map((t) => t.url.split('.').pop()), ['vtt', 'srt', 'json', 'txt', 'html']);
});

test('extractRssItem: bare items, and itunes:title when there is no title', () => {
  assert.deepEqual(extractRssItem('<item></item>'), { title: '', guid: null, pubDate: null, durationSec: null, audioUrl: null, audioType: null, transcripts: [] });
  assert.equal(extractRssItem('<item><itunes:title>Hola</itunes:title></item>').title, 'Hola');
  assert.equal(extractRssItem('<item><title>Uno</title><itunes:title>Dos</itunes:title></item>').title, 'Uno');
});

test('transcripts: Spanish comes first when there are several languages, then the format', () => {
  const urls = (...ts) => extractRssItem(`<item>${ts.map(([u, type, lang]) => `<podcast:transcript url="${u}" type="${type}"${lang ? ` language="${lang}"` : ''}/>`).join('')}</item>`).transcripts.map((t) => t.url);
  assert.deepEqual(urls(['en.vtt', 'text/vtt', 'en'], ['es.json', 'application/json', 'es-MX'], ['es.srt', 'application/srt', 'es']), ['es.srt', 'es.json', 'en.vtt']);
  // One named language: only the format counts.
  assert.deepEqual(urls(['a.json', 'application/json', 'es'], ['b.vtt', 'text/vtt', '']), ['b.vtt', 'a.json']);
});

const item = (n, extra = '') => `<item><title>Ep. ${n}: T${n}</title><guid>g${n}</guid>${extra}</item>`;
const feed = (...items) => `<?xml version="1.0"?><rss><channel><title>S</title>${items.join('\n')}</channel></rss>`;
const collect = async (chunks, opts) => {
  const out = [];
  for await (const xml of scanRssChunks(chunks, opts)) out.push(xml);
  return out;
};
const cut = (s, n) => s.match(new RegExp(`[\\s\\S]{1,${n}}`, 'g'));

test('scanRssChunks: the same items however the feed is cut up', async () => {
  const tricky = item(2, '<description><![CDATA[a </item> <item> b]]></description><!-- </item> --><itunes:summary>ñ</itunes:summary>');
  const items = [item(1), tricky, `<item rdf:about="x">z</item >`, item(3)];
  const xml = feed('<!-- <item>no</item> --><items>no</items>', ...items);
  for (const n of [1, 2, 3, 7, 10, 64, xml.length]) assert.deepEqual(await collect(cut(xml, n)), items, `chunks of ${n}`);
  assert.deepEqual(await collect([feed(item(1)) + '<item><title>cut off']), [item(1)]);
});

test('scanRssChunks: stops the download at the guid', async () => {
  let sent = 0;
  let closed = false;
  async function* source() {
    try {
      for (let n = 1; n <= 50; n++) {
        sent = n;
        yield item(n);
      }
    } finally {
      closed = true;
    }
  }
  const got = await collect(source(), { guid: 'g3' });
  assert.equal(got.length, 3);
  assert.equal(sent, 3);
  assert.equal(closed, true);
  // Only the exact guid: g1 isn't g10.
  assert.equal((await collect([item(10) + item(1) + item(2)], { guid: 'g1' })).length, 2);
});

test('scanRssChunks: stops at the size cap', async () => {
  const one = item(1);
  assert.equal((await collect([one, one, one, one], { maxBytes: one.length * 2 })).length, 2);
  assert.equal((await collect([one + one + one], { maxBytes: one.length * 2 + 5 })).length, 2);

  let sent = 0;
  function* endless() {
    const mb = `<item>${'x'.repeat(1024 * 1024 - 13)}</item>`;
    for (;;) {
      sent++;
      yield mb;
    }
  }
  assert.equal((await collect(endless())).length, 15); // 15 MB unless told otherwise
  assert.equal(sent, 15);
});

const ep = (title, guid, durationSec = null) => ({ title, guid, pubDate: null, durationSec, audioUrl: `https://x.com/${guid}.mp3`, audioType: null, transcripts: [] });

test('findEpisodeInRss: the guid wins over the title', () => {
  const items = [ep('Hola', 'a'), ep('Otro', 'b')];
  const { match, candidates } = findEpisodeInRss(items, { guid: 'b', episodeTitle: 'Hola' });
  assert.equal(match, items[1]);
  assert.deepEqual(candidates[0], { title: 'Otro', guid: 'b', pubDate: null, durationSec: null, audioUrl: 'https://x.com/b.mp3', transcript: null });
  assert.equal(findEpisodeInRss(items, { guid: 'zzz' }).match, null);
  assert.equal(findEpisodeInRss(items, { guid: 'zzz', episodeTitle: 'hola' }).match, items[0]);
});

test('findEpisodeInRss: titles match without case, accents, punctuation or episode numbers', () => {
  assert.equal(normalizeTitle('¿Qué  PASÓ, año?'), 'que paso ano');
  const find = (title, episodeTitle) => !!findEpisodeInRss([ep(title, 'a')], { episodeTitle }).match;
  for (const t of ['Ep. 12: ¿Qué pasó?', '#12 - Qué pasó', '12. Qué pasó', 'Episodio 12 | Qué pasó', 'S2 E12: Qué pasó', 'T2E12 Qué pasó', 'Capítulo 12 – Qué pasó', 'QUE PASO']) {
    assert.equal(find(t, 'Qué pasó'), true, t);
    assert.equal(find('Qué pasó', t), true, t);
  }
  assert.equal(find('Ep. 12: Qué pasó', '#12 - ¿Qué pasó?'), true);
  assert.equal(find('Ep. 12: Noticias', 'Ep. 13: Noticias'), false);
  assert.equal(find('Episodio 12', 'Episodio 13'), false);
  assert.equal(find('Ellos', 'Ella'), false);
  assert.equal(find('', ''), false);
});

test('findEpisodeInRss: length settles equal titles; still tied means no guess', () => {
  const items = [ep('Noticias', 'a', 300), ep('Noticias', 'b', 610), ep('Noticias', 'c')];
  assert.equal(findEpisodeInRss(items, { episodeTitle: 'noticias', durationSec: 600 }).match.guid, 'b');
  const tied = findEpisodeInRss(items, { episodeTitle: 'noticias' });
  assert.equal(tied.match, null);
  assert.equal(tied.candidates.length, 3);
});

test('findEpisodeInRss: at most 5 candidates, nearest first', () => {
  const items = [ep('Nada que ver', 'x'), ...[1, 2, 3, 4, 5, 6].map((n) => ep(`Viaje a Perú parte ${n}`, `p${n}`)), ep('Viaje a Perú con Ana', 'y')];
  const { match, candidates } = findEpisodeInRss(items, { episodeTitle: 'Viaje a Perú con Ana y Luis' });
  assert.equal(match, null);
  assert.equal(candidates.length, 5);
  assert.equal(candidates[0].guid, 'y');
  assert.ok(!candidates.some((c) => c.guid === 'x'));
});

// ── Deepgram ──

/** Words half a second long, back to back; a number in the list is a pause of that many seconds. */
function dg(list, extra = {}) {
  let t = 0;
  const words = [];
  for (const w of list) {
    if (typeof w === 'number') t += w;
    else {
      words.push({ word: w.toLowerCase().replace(/[^\p{L}]/gu, ''), punctuated_word: w, start: t, end: t + 0.5 });
      t += 0.5;
    }
  }
  return { metadata: { duration: 99.129 }, results: { channels: [{ alternatives: [{ words }] }], ...extra } };
}
const texts = (r) => r.segments.map((s) => s.text);
const many = (n, w = 'a') => Array(n).fill(w);

test('segmentsFromDeepgram: a sentence per line', () => {
  const r = segmentsFromDeepgram(dg(['Hola.', '¿Qué', 'tal?', '¡Muy', 'bien!', 'Pues…', 'El', 'Sr.', 'López', 'dijo', '«sí».', 'Y', 'ya']));
  assert.deepEqual(texts(r), ['Hola.', '¿Qué tal?', '¡Muy bien!', 'Pues…', 'El Sr. López dijo «sí».', 'Y ya']);
  assert.deepEqual(r.segments[1], { t: 0.5, end: 1.5, text: '¿Qué tal?' });
  assert.equal(r.durationSec, 99.13);
});

test('segmentsFromDeepgram: a pause splits only once there are 6 words', () => {
  assert.deepEqual(texts(segmentsFromDeepgram(dg([...many(6), 1, 'b']))), ['a a a a a a', 'b']);
  assert.deepEqual(texts(segmentsFromDeepgram(dg([...many(5), 1, 'b']))), ['a a a a a b']);
  assert.deepEqual(texts(segmentsFromDeepgram(dg([...many(6), 0.8, 'b']))), ['a a a a a a b']);
});

test('segmentsFromDeepgram: long sentences split at 12 s or 28 words, at a comma when there is one', () => {
  const none = segmentsFromDeepgram(dg(many(60)));
  assert.deepEqual(none.segments.map((s) => s.text.split(' ').length), [24, 24, 12]);
  assert.ok(none.segments.every((s) => s.end - s.t <= 12));

  const comma = segmentsFromDeepgram(dg([...many(15), 'coma,', ...many(14)]));
  assert.deepEqual(comma.segments.map((s) => s.text.split(' ').length), [16, 14]);
  assert.ok(comma.segments[0].text.endsWith('coma,'));

  // A comma right at the start would leave a scrap, so it's ignored.
  assert.equal(segmentsFromDeepgram(dg(['Pues,', ...many(30)])).segments[0].text.split(' ').length, 24);

  const fast = segmentsFromDeepgram(dg(many(30)), { maxSegSec: 1000 });
  assert.deepEqual(fast.segments.map((s) => s.text.split(' ').length), [28, 2]);
});

test('segmentsFromDeepgram: utterances when there are no words, times rounded, blanks dropped', () => {
  const utterances = [{ start: 0.123456, end: 1.987654, transcript: ' Hola. ' }, { start: 2, end: 3, transcript: ' ' }];
  assert.deepEqual(segmentsFromDeepgram({ results: { utterances } }), { segments: [{ t: 0.12, end: 1.99, text: 'Hola.' }], durationSec: 1.99 });
  assert.deepEqual(texts(segmentsFromDeepgram(dg([], { utterances }))), ['Hola.']);
  assert.equal(segmentsFromDeepgram({ results: { channels: [{ alternatives: [{ words: [{ word: 'hola', start: 1.005, end: 1.236 }] }] }] } }).segments[0].end, 1.24);
  for (const empty of [null, {}, { results: {} }]) assert.deepEqual(segmentsFromDeepgram(empty), { segments: [], durationSec: null });
});

// ── supabaseClient.invoke ──

const realFetch = globalThis.fetch;
const realTimeout = AbortSignal.timeout;
afterEach(() => {
  globalThis.fetch = realFetch;
  AbortSignal.timeout = realTimeout;
});

/** A signed-in client on a fake server: `answer(path, options, n)` gives [status, body] for the n-th function call. */
async function client(answer) {
  const calls = [];
  const timeouts = [];
  let session = { access_token: 'old', refresh_token: 'r', expires_at: Date.now() / 1000 + 3600, user: { id: 'u', email: 'x@example.com' } };
  AbortSignal.timeout = (ms) => {
    timeouts.push(ms);
    return new AbortController().signal;
  };
  globalThis.fetch = async (url, options) => {
    const path = url.replace('https://db.example.com', '');
    calls.push({ path, method: options.method, auth: options.headers.Authorization, body: options.body && JSON.parse(options.body) });
    const [status, body] = path.startsWith('/auth/')
      ? [200, { access_token: 'new', refresh_token: 'r2', expires_in: 3600, user: { id: 'u', email: 'x@example.com' } }]
      : answer(calls.filter((c) => c.path.startsWith('/functions/')).length);
    return new Response(JSON.stringify(body), { status });
  };
  const sb = supabaseClient('https://db.example.com', 'key', { get: async () => session, set: async (s) => { session = s; } });
  await sb.init();
  return { sb, calls, timeouts };
}

test('invoke posts JSON as the signed-in user, with its own timeout', async () => {
  const { sb, calls, timeouts } = await client(() => [200, { ok: 1 }]);
  assert.deepEqual(await sb.invoke('palabrista-media', { action: 'oembed' }), { ok: 1 });
  await sb.invoke('a/b', {}, { timeoutMs: 150_000 });
  assert.deepEqual(calls[0], { path: '/functions/v1/palabrista-media', method: 'POST', auth: 'Bearer old', body: { action: 'oembed' } });
  assert.equal(calls[1].path, '/functions/v1/a%2Fb');
  assert.deepEqual(timeouts, [20_000, 150_000]);
});

test('invoke refreshes the sign-in once on a 401', async () => {
  const { sb, calls } = await client((n) => (n === 1 ? [401, { error: 'x', code: 'unauthorized' }] : [200, { ok: 1 }]));
  assert.deepEqual(await sb.invoke('f', {}), { ok: 1 });
  assert.deepEqual(calls.map((c) => c.path.split('?')[0]), ['/functions/v1/f', '/auth/v1/token', '/functions/v1/f']);
  assert.equal(calls[2].auth, 'Bearer new');

  const always = await client(() => [401, { error: 'No.', code: 'unauthorized' }]);
  await assert.rejects(always.sb.invoke('f', {}), { status: 401, code: 'unauthorized' });
  assert.equal(always.calls.length, 3);
});

test('invoke keeps status and code, and leaves the sign-in alone on other failures', async () => {
  const { sb, calls } = await client(() => [502, { error: 'Feed down.', code: 'upstream' }]);
  await assert.rejects(sb.invoke('f', {}), { message: 'Feed down.', status: 502, code: 'upstream' });
  assert.equal(calls.length, 1);
  const plain = await client(() => [500, { error: 'Oops.' }]);
  await assert.rejects(plain.sb.invoke('f', {}), { status: 500, code: null });
});
