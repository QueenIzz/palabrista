// Two-way sync between the store and the cloud table (same design as ExecutiveFunction / Night Log).
// Per record, the latest edit wins, and the server enforces it too (a stale upsert is ignored by
// the trigger in supabase/schema.sql). When both devices changed a record since they last agreed,
// the versions are merged (merge.js) instead, which is why this pulls before it pushes.
//
// `remote` is { upsert(rows), pull(sinceIso) } (supabase.js, or the fake server in the tests).
// Rows on the wire: { key, value, deleted, mtime (ISO), server_ts (ISO, set by the server) }.

import { mergeRecord } from './merge.js';
import { immutable } from '../data/keys.js';

const OVERLAP_MS = 5 * 60_000; // re-read a little behind the cursor: a late commit can carry an earlier server time
const BATCH = 500;
const ms = (iso) => (iso ? Date.parse(iso) : 0);
const iso = (t) => new Date(t).toISOString();

/** Apply rows from the server to the store's records. Returns the keys whose value changed here. */
export function applyRemote(store, rows, now = Date.now()) {
  const recs = store._records;
  const meta = store.meta;
  const firstPull = !meta.cursor;
  let maxTs = ms(meta.cursor);
  const changed = [];
  for (const row of rows) {
    maxTs = Math.max(maxTs, ms(row.server_ts));
    const theirs = { value: row.deleted ? null : row.value, mtime: ms(row.mtime), deleted: !!row.deleted };
    const mine = recs.get(row.key);
    if (mine && mine.baseMtime === theirs.mtime) continue; // nothing new (often our own upload coming back)
    const agreed = { base: theirs.value, baseMtime: theirs.mtime };
    if (!mine || !mine.dirty) {
      if (mine && mine.mtime >= theirs.mtime) continue;
      recs.set(row.key, { ...theirs, dirty: false, ...agreed });
      changed.push(row.key);
      continue;
    }
    // Both sides changed it since they last agreed. On a device's very first pull its settings
    // are fresh defaults, and so is a language the app made by itself (`auto`, see ensureOnlyLang in
    // data/queries.js): the account's copy wins.
    const freshDefault = firstPull && (row.key === 'settings' || (row.key.startsWith('lang:') && !!mine.value?.auto));
    const localNewer = !freshDefault && mine.mtime >= theirs.mtime;
    if (mine.deleted || theirs.deleted || immutable(row.key)) {
      if (localNewer) Object.assign(mine, agreed);
      else {
        recs.set(row.key, { ...theirs, dirty: false, ...agreed });
        changed.push(row.key);
      }
      continue;
    }
    const value = mergeRecord(row.key, mine.base, mine.value, theirs.value, localNewer);
    // The merge is a new edit, newer than both sides, so the server takes it.
    Object.assign(mine, { value, mtime: Math.max(now, mine.mtime + 1, theirs.mtime + 1), dirty: true, ...agreed });
    changed.push(row.key);
  }
  if (rows.length) meta.cursor = iso(maxTs);
  return changed;
}

/** One full round: download and merge remote edits, then upload local ones. */
export async function syncOnce(store, remote, now = () => Date.now()) {
  const since = iso(Math.max(0, ms(store.meta.cursor) - OVERLAP_MS));
  const rows = await remote.pull(since);
  // No await between here and the upload list, so no edit can slip in between.
  const changed = applyRemote(store, rows, now());
  if (changed.length) store._changed(changed);

  const dirty = [...store._records]
    .filter(([, r]) => r.dirty)
    .map(([key, r]) => ({ key, value: r.deleted ? null : r.value, deleted: r.deleted, mtime: iso(r.mtime) }));
  for (let i = 0; i < dirty.length; i += BATCH) await remote.upsert(dirty.slice(i, i + BATCH));
  const cleaned = [];
  for (const row of dirty) {
    const r = store._records.get(row.key);
    // only clear records that weren't edited again while the upload was in flight
    if (r && iso(r.mtime) === row.mtime) {
      Object.assign(r, { dirty: false, base: r.value, baseMtime: r.mtime });
      cleaned.push(row.key);
    }
  }
  store.meta.lastSync = iso(now());
  store._changed(cleaned);
  await store.flush();
  return { pushed: dirty.length, pulled: changed.length };
}

export const pendingCount = (store) => [...store._records.values()].filter((r) => r.dirty).length;

/** Signed into a different account: forget what the server has seen so everything is exchanged again. */
export function resetSync(store) {
  store.meta.cursor = null;
  for (const r of store._records.values()) Object.assign(r, { dirty: true, base: null, baseMtime: null });
}

/**
 * Sync before signing out, and refuse to wipe local data if dirty changes failed to push
 * (e.g. offline) unless `force: true` is passed after confirming with the user.
 */
export async function safeSignOut({ store, sync, signOutRemote, clearLocalBlobs, force = false }) {
  await sync?.().catch(() => {});
  await store.flush().catch(() => {});
  const unsynced = pendingCount(store);
  if (unsynced > 0 && !force) return { ok: false, unsynced };
  await signOutRemote?.();
  store.forget();
  await store.flush().catch(() => {});
  await clearLocalBlobs?.().catch(() => {});
  return { ok: true, unsynced: 0 };
}
