// The local-first store: every record lives in memory and on the device (IndexedDB on the web,
// a plain object in tests), and each edit is marked for the next sync. Nothing waits on the
// network: the app reads and writes here, and sync (sync/engine.js) catches up in the background.
//
// A record's bookkeeping: { value, mtime, deleted, dirty, base, baseMtime }
//   mtime      when it was last changed (epoch ms; always moves forward, even if the clock is behind)
//   dirty      changed here since the last upload
//   base       the version both this device and the server last agreed on (for three-way merges)

const clone = (v) => (v === undefined ? undefined : structuredClone(v));

export function createStore({ backend, now = () => Date.now(), deviceId } = {}) {
  const recs = new Map();
  const meta = { deviceId: deviceId || Math.random().toString(36).slice(2, 10), cursor: null, userId: null, lastSync: null };
  const listeners = new Set();
  const pending = new Set();
  let timer = null;

  function persist(keys) {
    for (const k of keys) pending.add(k);
    if (!backend) return;
    clearTimeout(timer);
    timer = setTimeout(() => flush().catch((e) => console.warn('store flush', e)), 150);
  }

  async function flush() {
    clearTimeout(timer);
    if (!backend) return pending.clear();
    const keys = [...pending];
    pending.clear();
    try {
      if (!keys.length) return await backend.saveMeta(meta);
      await backend.save(keys.map((key) => [key, recs.get(key) || null]), meta);
    } catch (e) {
      for (const k of keys) pending.add(k);
      throw e;
    }
  }

  let rev = 0; // bumps on every change, so views can cache what they compute from the records
  const emit = (keys) => {
    if (!keys.length) return;
    rev++;
    listeners.forEach((f) => f(keys));
  };

  function write(key, value, deleted) {
    const r = recs.get(key);
    const mtime = Math.max(now(), (r?.mtime ?? 0) + 1, (r?.baseMtime ?? 0) + 1);
    recs.set(key, { value: deleted ? null : clone(value), mtime, deleted, dirty: true, base: r?.base ?? null, baseMtime: r?.baseMtime ?? null });
    persist([key]);
    emit([key]);
  }

  return {
    meta,
    get rev() {
      return rev;
    },
    async load() {
      if (!backend) return;
      const { records, meta: m } = await backend.load();
      for (const [k, r] of records) recs.set(k, r);
      if (m) Object.assign(meta, m);
      rev++;
    },
    flush,

    /** The value, or undefined if missing or deleted. A copy: edit it and `put` it back. */
    get(key) {
      const r = recs.get(key);
      return r && !r.deleted ? clone(r.value) : undefined;
    },
    has: (key) => !!recs.get(key) && !recs.get(key).deleted,
    /** Every live value whose key starts with `prefix` ("card:", "word:es:"). */
    list(prefix) {
      const out = [];
      for (const [k, r] of recs) if (!r.deleted && k.startsWith(prefix)) out.push(clone(r.value));
      return out;
    },
    keys(prefix = '') {
      return [...recs.keys()].filter((k) => k.startsWith(prefix) && !recs.get(k).deleted);
    },
    put: (key, value) => write(key, value, false),
    /** Change a record in place: `fn` gets a copy of the current value (or undefined). */
    update(key, fn) {
      const next = fn(this.get(key));
      if (next !== undefined) write(key, next, false);
      return next;
    },
    remove(key) {
      if (recs.has(key) && !recs.get(key).deleted) write(key, null, true);
    },
    /**
     * Forget every record on this device, with no tombstones: nothing is deleted from the account.
     * For "Leave them out" when she signs in after trying it on this device.
     */
    forget() {
      const keys = [...recs.keys()];
      recs.clear();
      Object.assign(meta, { cursor: null, userId: null, lastSync: null });
      persist(keys);
      emit(keys);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    // For sync only.
    _records: recs,
    _changed(keys) {
      persist(keys);
      emit(keys);
    },
  };
}

/** Keeps everything in a plain object (tests; also a stand-in before IndexedDB opens). */
export function memoryBackend(initial = { records: [], meta: null }) {
  const data = { records: new Map(initial.records), meta: initial.meta };
  return {
    data,
    async load() {
      return { records: [...data.records].map(([k, r]) => [k, structuredClone(r)]), meta: data.meta && { ...data.meta } };
    },
    async save(entries, meta) {
      for (const [k, r] of entries) r ? data.records.set(k, structuredClone(r)) : data.records.delete(k);
      data.meta = { ...meta };
    },
    async saveMeta(meta) {
      data.meta = { ...meta };
    },
  };
}
