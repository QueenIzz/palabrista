// Media helper for the Library: the things a web page can't do itself, because of CORS or a secret key.
//   oembed           { url }                                              → { canonicalUrl, title, artwork }
//   resolve-podcast  { showTitle?, episodeTitle, durationSec?, feedUrl?, guid? }
//                                                                         → { match, candidates, feedUrl, transcript }
//   transcribe       { sourceId, feedUrl, guid, lang?, replace? }         → { status: 'done' | 'exists', … }
// POST JSON with `action`. Failures are { error, code }.
//
// Deployed with --no-verify-jwt, so every request is checked here: a signed-in user (their JWT) whose
// id is in MEDIA_ALLOWED_USER_IDS (comma-separated; unset means nobody). The database is only touched
// with the caller's own JWT, so row-level security applies; there is no service role here.
// 401 is only ever about the caller's sign-in, because the app answers a 401 by refreshing it.
//
// Secrets: MEDIA_ALLOWED_USER_IDS, DEEPGRAM_API_KEY (only for transcribe).
// SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  assertSafeUrl, assertSpotifyUrl, canonicalSpotifyUrl, extractRssItem, findEpisodeInRss, isPrivateIp, jwtExpiry,
  MAX_FEED_BYTES, MediaError, normalizeTitle, scanRssChunks, segmentsFromDeepgram, transcriptFormat,
} from './lib.js'

const TABLE = 'palabrista_records'
const ORIGINS = ['https://queenizz.github.io', 'http://localhost:5190', 'http://127.0.0.1:5190']
const MAX_TRANSCRIPT_BYTES = 3 * 1024 * 1024
const MAX_JSON_BYTES = 1024 * 1024
const MAX_EPISODE_SEC = 2 * 3600
const MAX_REDIRECTS = 5
const DEEPGRAM_TIMEOUT_MS = 130_000
// Supabase stops a function after 150 s, so finding the episode and Deepgram share this much.
const TRANSCRIBE_BUDGET_MS = 140_000
const UPSTREAM_HEADERS = { 'user-agent': 'Mozilla/5.0 (compatible; PodcastReader/1.0)' }

type Body = Record<string, unknown>
type Item = ReturnType<typeof extractRssItem>
type Caller = { db: SupabaseClient; userId: string; jwt: string }

const str = (v: unknown, max = 2000): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const positive = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

// ── Fetching other people's servers ──────────────────────────────────────────────────────────

/** Refuse a host whose DNS points inside a private network. */
async function assertPublicDns(host: string) {
  if (typeof Deno.resolveDns !== 'function') return
  const look = async (type: 'A' | 'AAAA'): Promise<string[]> => {
    try {
      return await Deno.resolveDns(host, type)
    } catch (e) {
      if (e instanceof Deno.errors.NotFound) return []
      throw e
    }
  }
  let ips: string[]
  try {
    ips = (await Promise.all([look('A'), look('AAAA')])).flat()
  } catch (e) {
    if (e instanceof Deno.errors.NotSupported) return // this runtime has no DNS lookups
    throw new MediaError(502, 'upstream', `Could not look up ${host}.`)
  }
  if (!ips.length) throw new MediaError(502, 'upstream', `Could not find ${host}.`)
  if (ips.some((ip) => isPrivateIp(ip))) throw new MediaError(400, 'bad_url', "That address can't be used: it is on a private network.")
}

/** http:// → https://, for feeds and redirects that still give old addresses to servers that have both. */
function httpsOf(raw: string | URL): URL {
  const u = assertSafeUrl(raw, { allowHttp: true })
  u.protocol = 'https:'
  return assertSafeUrl(u)
}

/** A failed or timed-out request, as an error for the app (never a 401). */
function upstreamError(e: unknown): MediaError {
  if (e instanceof MediaError) return e
  const name = (e as Error)?.name
  if (name === 'TimeoutError' || name === 'AbortError') return new MediaError(504, 'timeout', 'The other site took too long to answer.')
  return new MediaError(502, 'upstream', "Couldn't reach the other site.")
}

type FetchOptions = { method?: 'GET' | 'HEAD'; headers?: Record<string, string>; timeoutMs?: number; until?: (u: URL) => boolean }

/**
 * Fetch over https, following redirects by hand so every address is checked first. The timeout covers
 * reading the body too. `until`: stop at the first address it accepts, without fetching it (`res` null).
 */
async function safeFetch(raw: string | URL, { method = 'GET', headers = {}, timeoutMs = 15_000, until }: FetchOptions = {}): Promise<{ url: URL; res: Response | null }> {
  const signal = AbortSignal.timeout(timeoutMs)
  let url = httpsOf(raw)
  for (let hops = 0; ; hops++) {
    if (until?.(url)) return { url, res: null }
    await assertPublicDns(url.hostname)
    let res: Response
    try {
      res = await fetch(url, { method, headers: { ...UPSTREAM_HEADERS, ...headers }, redirect: 'manual', signal })
    } catch (e) {
      throw upstreamError(e)
    }
    if (![301, 302, 303, 307, 308].includes(res.status)) return { url, res }
    await res.body?.cancel()
    const next = res.headers.get('location')
    if (!next) throw new MediaError(502, 'upstream', 'The other site sent a broken redirect.')
    if (hops >= MAX_REDIRECTS) throw new MediaError(502, 'upstream', 'The other site redirected too many times.')
    let target: URL
    try {
      target = new URL(next, url)
    } catch {
      throw new MediaError(502, 'upstream', 'The other site sent a broken redirect.')
    }
    url = httpsOf(target)
  }
}

/** A response's bytes, up to `maxBytes`. Past that: stop quietly (`cut`), or a 422. */
async function* limited(res: Response, maxBytes: number, cut = false): AsyncGenerator<Uint8Array> {
  if (!res.body) return
  const reader = res.body.getReader()
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      total += value.length
      if (total > maxBytes) {
        if (!cut) throw new MediaError(422, 'too_large', 'That file is too big.')
        yield value.subarray(0, value.length - (total - maxBytes))
        return
      }
      yield value
    }
  } catch (e) {
    throw upstreamError(e)
  } finally {
    await reader.cancel().catch(() => {})
  }
}

/** Bytes → text, in the charset the server or the XML declaration names (UTF-8 otherwise). */
async function* decoded(res: Response, bytes: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  let decoder: TextDecoder | null = null
  for await (const chunk of bytes) {
    if (!decoder) {
      const named = res.headers.get('content-type')?.match(/charset\s*=\s*"?([\w-]+)/i)?.[1]
        ?? new TextDecoder().decode(chunk.subarray(0, 200)).match(/^\W*<\?xml[^>]*encoding=["']([\w-]+)/)?.[1]
      try {
        decoder = new TextDecoder(named || 'utf-8')
      } catch {
        decoder = new TextDecoder()
      }
    }
    yield decoder.decode(chunk, { stream: true })
  }
  if (decoder) yield decoder.decode()
}

async function okBody(raw: string | URL, what: string, timeoutMs?: number): Promise<Response> {
  const { res } = await safeFetch(raw, { timeoutMs })
  if (res!.ok) return res!
  await res!.body?.cancel()
  throw new MediaError(502, 'upstream', `${what} answered ${res!.status}.`)
}

async function fetchText(raw: string | URL, what: string, maxBytes: number): Promise<string> {
  const res = await okBody(raw, what)
  let out = ''
  for await (const part of decoded(res, limited(res, maxBytes))) out += part
  return out
}

async function fetchJson(raw: string | URL, what: string): Promise<Body> {
  const text = await fetchText(raw, what, MAX_JSON_BYTES)
  try {
    return JSON.parse(text)
  } catch {
    throw new MediaError(502, 'upstream', `${what} sent something unreadable.`)
  }
}

// ── oembed ───────────────────────────────────────────────────────────────────────────────────

async function oembed(body: Body) {
  let url = assertSpotifyUrl(body.url)
  if (url.hostname === 'spotify.link') {
    const end = await safeFetch(url, { until: (u) => u.hostname === 'open.spotify.com' })
    await end.res?.body?.cancel()
    if (end.res) throw new MediaError(422, 'unresolved', "That short link didn't lead to Spotify. Paste the full link instead.")
    url = assertSpotifyUrl(end.url)
  }
  const canonicalUrl = canonicalSpotifyUrl(url)
  if (!canonicalUrl) throw new MediaError(400, 'bad_url', 'That is not a link to a song, episode, album, playlist or show.')
  const data = await fetchJson(`https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`, 'Spotify')
  const art = str(data.thumbnail_url)
  return { canonicalUrl, title: str(data.title), artwork: art.startsWith('https://') ? art : null }
}

// ── resolve-podcast ──────────────────────────────────────────────────────────────────────────

/** A feed's items, newest first, stopping at `guid` when it turns up. */
async function readFeed(feedUrl: string | URL, guid: string | null): Promise<Item[]> {
  const res = await okBody(feedUrl, 'The podcast feed')
  const items: Item[] = []
  for await (const xml of scanRssChunks(decoded(res, limited(res, MAX_FEED_BYTES, true)), { guid })) items.push(extractRssItem(xml))
  return items
}

/** The enclosure over https, or null: the app's page can't play http. An http one is tried over https first. */
async function httpsAudio(raw: string | null): Promise<string | null> {
  if (!raw) return null
  try {
    const url = httpsOf(raw)
    if (/^https:/i.test(raw)) return url.href
    for (const attempt of [{ method: 'HEAD' }, { method: 'GET', headers: { range: 'bytes=0-1' } }] as FetchOptions[]) {
      const res = await safeFetch(url, { ...attempt, timeoutMs: 8_000 }).then((r) => r.res!, () => null)
      await res?.body?.cancel()
      if (res?.ok) return url.href
    }
  } catch {
    // not an address we'd hand out
  }
  return null
}

/** The feed's own transcript for an episode: the best one that loads, or null. */
async function feedTranscript(item: Item) {
  const usable = item.transcripts.filter((t) => transcriptFormat(t)).slice(0, 3)
  for (const t of usable) {
    try {
      const text = await fetchText(t.url, 'The transcript', MAX_TRANSCRIPT_BYTES)
      if (text.trim()) return { text, format: transcriptFormat(t), url: httpsOf(t.url).href, language: t.language }
    } catch (e) {
      console.warn('feed transcript skipped:', (e as Error).message)
    }
  }
  return null
}

type Feed = { url: string; show: string }

/** Podcasts that might have the episode, from Apple's directory: by show, or by episode when there's no show name. */
async function searchFeeds(showTitle: string, episodeTitle: string): Promise<Feed[]> {
  const q = new URLSearchParams({ media: 'podcast', entity: showTitle ? 'podcast' : 'podcastEpisode', limit: '5', term: showTitle || episodeTitle })
  const data = await fetchJson(`https://itunes.apple.com/search?${q}`, 'The podcast directory')
  const feeds = new Map<string, Feed>()
  for (const r of (Array.isArray(data.results) ? data.results : []) as Body[]) {
    const url = str(r.feedUrl)
    if (url && !feeds.has(url)) feeds.set(url, { url, show: str(r.collectionName) })
  }
  const want = normalizeTitle(showTitle)
  const exact = (f: Feed) => (want && normalizeTitle(f.show) === want ? 0 : 1)
  return [...feeds.values()].sort((a, b) => exact(a) - exact(b))
}

async function resolvePodcast(body: Body) {
  const showTitle = str(body.showTitle, 300)
  const episodeTitle = str(body.episodeTitle, 500)
  const givenFeed = str(body.feedUrl)
  const guid = str(body.guid) || null
  const durationSec = positive(body.durationSec)
  if (!episodeTitle && !(givenFeed && guid)) throw new MediaError(400, 'bad_request', 'An episode title is needed.')

  const feeds: Feed[] = givenFeed ? [{ url: givenFeed, show: '' }] : await searchFeeds(showTitle, episodeTitle)
  const wantShow = normalizeTitle(showTitle)
  const sameShow = (show: string) => {
    const s = normalizeTitle(show)
    return !!wantShow && !!s && (s.includes(wantShow) || wantShow.includes(s))
  }

  const started = Date.now()
  const others: Body[] = []
  let found: { item: Item; feedUrl: string } | null = null
  let readAny = false
  let lastError: unknown = null
  for (const feed of feeds) {
    if (Date.now() - started > 30_000) break
    let items: Item[]
    let feedUrl: string
    try {
      feedUrl = httpsOf(feed.url).href
      items = await readFeed(feedUrl, guid)
      readAny = true
    } catch (e) {
      lastError = e
      continue
    }
    const { match, candidates } = findEpisodeInRss(items, { guid, episodeTitle, durationSec })
    // "Tráiler" is in every feed: in a show found by searching, the show's name or the length must fit too.
    const close = !!match && durationSec != null && match.durationSec != null && Math.abs(match.durationSec - durationSec) <= 60
    const sure = !!match && (!!givenFeed || (!!guid && match.guid === guid) || sameShow(feed.show) || close
      || (!wantShow && durationSec == null && feeds.length === 1))
    const mine = candidates.map((c) => ({ ...c, audioUrl: /^https:/i.test(c.audioUrl ?? '') ? c.audioUrl : null, feedUrl }))
    if (sure) {
      found = { item: match!, feedUrl }
      others.unshift(...mine)
      break
    }
    others.push(...mine)
  }
  if (!found && !readAny && lastError) throw upstreamError(lastError)

  const candidates = others.slice(0, 5)
  if (!found) return { match: null, candidates, feedUrl: null, transcript: null }
  const { transcripts, ...item } = found.item
  const [audioUrl, transcript] = await Promise.all([httpsAudio(item.audioUrl), feedTranscript(found.item)])
  return { match: { ...item, audioUrl, transcript: transcripts[0] ?? null }, candidates, feedUrl: found.feedUrl, transcript }
}

// ── transcribe ───────────────────────────────────────────────────────────────────────────────

type Row = { mtime: string; deleted: boolean }

const dbError = (e: { message: string }) => {
  console.error('palabrista_records failed:', e.message)
  return new MediaError(502, 'db_error', "Couldn't reach your saved records.")
}

async function readRow({ db, userId }: Caller, key: string): Promise<Row | null> {
  const { data, error } = await db.from(TABLE).select('mtime, deleted').eq('user_id', userId).eq('key', key).maybeSingle()
  if (error) throw dbError(error)
  return data
}

/**
 * Save the transcript unless a live one appeared meanwhile (one she pasted, or a second request):
 * `before` is the row as it was when we started, the only live one that may be replaced.
 */
async function saveTranscript(caller: Caller, key: string, value: Body, before: Row | null): Promise<boolean> {
  const { db, userId } = caller
  for (let i = 0; i < 4; i++) {
    const row = await readRow(caller, key)
    if (row && !row.deleted && row.mtime !== before?.mtime) return false
    const next = { value, deleted: false, mtime: new Date(Math.max(Date.now(), row ? Date.parse(row.mtime) + 1 : 0)).toISOString() }
    if (!row) {
      const { error } = await db.from(TABLE).insert({ user_id: userId, key, ...next })
      if (!error) return true
      if (error.code !== '23505') throw dbError(error) // 23505: a device made it first, so look again
      continue
    }
    const { data, error } = await db.from(TABLE).update(next).eq('user_id', userId).eq('key', key).eq('mtime', row.mtime).select('key')
    if (error) throw dbError(error)
    if (data?.length) return true
  }
  throw new MediaError(502, 'db_error', "Couldn't save the transcript: it kept changing.")
}

async function deepgram(apiKey: string, audioUrl: string, lang: string, timeoutMs: number): Promise<unknown> {
  const q = new URLSearchParams({ model: 'nova-3', language: lang, smart_format: 'true', utterances: 'true', punctuate: 'true' })
  try {
    const res = await fetch(`https://api.deepgram.com/v1/listen?${q}`, {
      method: 'POST',
      headers: { authorization: `Token ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ url: audioUrl }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res.ok) return await res.json()
    console.error('deepgram answered', res.status, (await res.text()).slice(0, 500))
    if (res.status === 402) throw new MediaError(502, 'no_credits', 'The transcription account is out of credits.')
    if (res.status === 408 || res.status === 504) throw new MediaError(504, 'timeout', 'The transcription took too long.')
    throw new MediaError(502, 'deepgram_error', "The transcription service couldn't read this episode.")
  } catch (e) {
    throw upstreamError(e)
  }
}

async function transcribe(body: Body, caller: Caller) {
  const started = Date.now()
  const sourceId = str(body.sourceId)
  const feedUrl = str(body.feedUrl)
  const guid = str(body.guid)
  const lang = str(body.lang) || 'es'
  const replace = body.replace === true
  if (!/^[\w-]{1,100}$/.test(sourceId) || !feedUrl || !guid) throw new MediaError(400, 'bad_request', 'sourceId, feedUrl and guid are needed.')
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,4})?$/.test(lang)) throw new MediaError(400, 'bad_request', "That language code isn't valid.")

  const apiKey = Deno.env.get('DEEPGRAM_API_KEY')
  if (!apiKey) throw new MediaError(503, 'not_configured', "Transcription isn't set up yet.")

  // Saving needs this same sign-in minutes from now. If it would run out first, a 401 now makes the
  // app refresh it and ask again, before any credits are spent.
  if (jwtExpiry(caller.jwt) * 1000 < started + TRANSCRIBE_BUDGET_MS + 20_000) throw new MediaError(401, 'unauthorized', 'Your sign-in is about to run out.')

  const key = `transcript:${sourceId}`
  const before = await readRow(caller, key)
  if (before && !before.deleted && !replace) return { status: 'exists' }

  // Always the feed's own address for the audio, never one the request names.
  const items = await readFeed(feedUrl, guid)
  const { match } = findEpisodeInRss(items, { guid })
  if (!match) throw new MediaError(422, 'not_found', "That episode isn't in the podcast's feed any more.")
  if (match.durationSec != null && match.durationSec > MAX_EPISODE_SEC) throw new MediaError(422, 'too_long', 'Episodes over 2 hours are too long to transcribe.')
  const audioUrl = await httpsAudio(match.audioUrl)
  if (!audioUrl) throw new MediaError(422, 'no_audio', 'That episode has no audio file we can use.')

  const left = started + TRANSCRIBE_BUDGET_MS - Date.now()
  const { segments, durationSec } = segmentsFromDeepgram(await deepgram(apiKey, audioUrl, lang, Math.min(DEEPGRAM_TIMEOUT_MS, left)))
  if (!segments.length) throw new MediaError(422, 'no_speech', 'No speech was found in that episode.')
  const audioDurationSec = durationSec ?? match.durationSec
  const saved = await saveTranscript(caller, key, {
    sourceId, format: 'deepgram', source: 'deepgram', timeline: 'rss', audioDurationSec, segments, addedAt: Date.now(),
  }, before)
  return saved ? { status: 'done', segmentCount: segments.length, audioDurationSec } : { status: 'exists' }
}

/** Let work finish even if the phone locks and the connection drops; sync then brings the transcript. */
function keepAlive(job: Promise<unknown>) {
  const quiet = job.catch(() => {}) // the request itself reports the failure
  try {
    // deno-lint-ignore no-explicit-any
    ;(globalThis as any).EdgeRuntime?.waitUntil?.(quiet)
  } catch (e) {
    console.warn('waitUntil unavailable:', (e as Error).message)
  }
}

// ── Requests ─────────────────────────────────────────────────────────────────────────────────

async function authenticate(req: Request): Promise<Caller> {
  const jwt = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
  if (!jwt) throw new MediaError(401, 'unauthorized', 'Sign in first.')
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await db.auth.getUser(jwt)
  if (error && (!error.status || error.status >= 500 || error.status === 429)) throw new MediaError(502, 'auth_unavailable', "Couldn't check your sign-in. Try again.")
  if (error || !data?.user?.id) throw new MediaError(401, 'unauthorized', 'Sign in again.')
  const allowed = (Deno.env.get('MEDIA_ALLOWED_USER_IDS') ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
  if (!allowed.includes(data.user.id.toLowerCase())) throw new MediaError(403, 'forbidden', "This account can't use media lookups.")
  return { db, userId: data.user.id, jwt }
}

async function handle(req: Request): Promise<unknown> {
  if (req.method !== 'POST') throw new MediaError(405, 'method_not_allowed', 'Use POST.')
  const caller = await authenticate(req)
  const body = await req.json().catch(() => null) as Body | null
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new MediaError(400, 'bad_request', 'Send a JSON object.')
  if (body.action === 'oembed') return oembed(body)
  if (body.action === 'resolve-podcast') return resolvePodcast(body)
  if (body.action === 'transcribe') {
    const job = transcribe(body, caller)
    keepAlive(job)
    return job
  }
  throw new MediaError(400, 'bad_request', 'Unknown action.')
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? ''
  const headers: Record<string, string> = { vary: 'Origin' }
  if (ORIGINS.includes(origin)) {
    headers['access-control-allow-origin'] = origin
    headers['access-control-allow-methods'] = 'POST, OPTIONS'
    headers['access-control-allow-headers'] = 'authorization, apikey, content-type'
    headers['access-control-max-age'] = '86400'
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'content-type': 'application/json' } })
  try {
    return json(await handle(req))
  } catch (e) {
    if (e instanceof MediaError) return json({ error: e.message, code: e.code }, e.status)
    console.error('palabrista-media failed:', e)
    return json({ error: 'Something went wrong.', code: 'internal' }, 500)
  }
})
