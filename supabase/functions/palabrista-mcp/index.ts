// The Claude connector: a small MCP server so Claude can read her words, fill in example sentences,
// grammar notes and pictures, and fix misfiled words. Same pattern as Executive Function's ef-mcp.
// It is added in the Claude app as a custom connector, with the private link made in Settings → Claude:
//   https://<project>.supabase.co/functions/v1/palabrista-mcp/<key>
// The key in the link is the only credential, so the database stores just its SHA-256
// (palabrista_connector_keys, supabase/connector.sql). A link that matches no key answers 404.
//
// The tools are in src/connector/logic.js. `npm run build:mcp` copies it and the modules it needs
// into ./app (generated: don't edit it there). Deploy with --no-verify-jwt (see CLAUDE.md).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
// @ts-ignore: plain JS, shared with the app
import { callTool, handleRpc } from './app/connector/logic.js'

const TABLE = 'palabrista_records'
type Row = Record<string, unknown>

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const notFound = () => new Response('not found', { status: 404 })

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** What logic.js needs from the database (see the top of that file). */
function recordsDb(db: SupabaseClient, userId: string) {
  const must = <T>(r: { data: T; error: { message: string } | null }): T => {
    if (r.error) throw new Error(r.error.message)
    return r.data
  }
  const cols = 'key, value, mtime, deleted'
  const escape = (p: string) => p.replace(/[\\%_]/g, '\\$&')
  return {
    list: async (prefix: string) => {
      const out: Row[] = []
      for (let from = 0; ; from += 1000) {
        const page = must(await db.from(TABLE).select(cols).eq('user_id', userId).eq('deleted', false).like('key', escape(prefix) + '%').order('key').range(from, from + 999)) ?? []
        out.push(...page)
        if (page.length < 1000) return out
      }
    },
    get: async (key: string) => must(await db.from(TABLE).select(cols).eq('user_id', userId).eq('key', key).maybeSingle()),
    put: async (key: string, value: unknown, expect: string | null, deleted: boolean, mtime: string) => {
      const row = { value, deleted, mtime }
      if (expect === null) {
        const r = await db.from(TABLE).insert({ user_id: userId, key, ...row })
        if (r.error?.code === '23505') return false // a device made it first
        must(r)
        return true
      }
      const done = must(await db.from(TABLE).update(row).eq('user_id', userId).eq('key', key).eq('mtime', expect).select('key'))
      return !!done?.length
    },
  }
}

Deno.serve(async (req) => {
  const key = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? ''
  if (!/^[A-Za-z0-9_-]{40,100}$/.test(key)) return notFound()

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const keyHash = await sha256Hex(key)
  const { data: link, error } = await db.from('palabrista_connector_keys').select('user_id').eq('key_hash', keyHash).maybeSingle()
  if (error) {
    console.error('palabrista_connector_keys lookup failed', error.message)
    return new Response('unavailable', { status: 503 })
  }
  if (!link) return notFound()

  // this server only answers POSTs (no server-initiated stream)
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405, headers: { allow: 'POST' } })

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400)
  }

  const records = recordsDb(db, link.user_id)
  let used = false
  const call = (name: string, args: Row) => {
    used = true
    return callTool(records, name, args)
  }

  const messages = (Array.isArray(body) ? body : [body]) as Row[]
  const answers: Row[] = []
  for (const m of messages) {
    const a = await handleRpc(m, call)
    if (a) answers.push(a)
  }
  if (used) await db.from('palabrista_connector_keys').update({ last_used_at: new Date().toISOString() }).eq('key_hash', keyHash)

  if (!answers.length) return new Response(null, { status: 202 })
  return json(Array.isArray(body) ? answers : answers[0])
})
