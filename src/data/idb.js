// The store's backend in the browser: one IndexedDB database with three object stores,
// `records` (one row per record, keyed by its key), `meta` (sync cursor, device id, account) and
// `blobs` (her own recordings: signing clips, time capsules). Blobs stay on this device; they
// don't sync (a record says one exists, and where).

const DB = 'palabrista';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('records')) db.createObjectStore('records');
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = tx.onabort = () => reject(tx.error);
});

let shared = null;
const db = () => (shared ||= open());

export async function putBlob(id, blob) {
  const tx = (await db()).transaction('blobs', 'readwrite');
  tx.objectStore('blobs').put(blob, id);
  return done(tx);
}

export async function getBlob(id) {
  const tx = (await db()).transaction('blobs', 'readonly');
  return new Promise((resolve) => {
    const req = tx.objectStore('blobs').get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

export async function deleteBlob(id) {
  const tx = (await db()).transaction('blobs', 'readwrite');
  tx.objectStore('blobs').delete(id);
  return done(tx);
}

export function idbBackend() {
  const ready = db();
  return {
    async load() {
      const db = await ready;
      const tx = db.transaction(['records', 'meta'], 'readonly');
      const records = [];
      const meta = await new Promise((resolve) => {
        const req = tx.objectStore('meta').get('meta');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      await new Promise((resolve, reject) => {
        const req = tx.objectStore('records').openCursor();
        req.onsuccess = () => {
          const cur = req.result;
          if (!cur) return resolve();
          records.push([cur.key, cur.value]);
          cur.continue();
        };
        req.onerror = () => reject(req.error);
      });
      return { records, meta };
    },
    async save(entries, meta) {
      const db = await ready;
      const tx = db.transaction(['records', 'meta'], 'readwrite');
      const store = tx.objectStore('records');
      for (const [k, r] of entries) r ? store.put(r, k) : store.delete(k);
      tx.objectStore('meta').put({ ...meta }, 'meta');
      return done(tx);
    },
    async saveMeta(meta) {
      const db = await ready;
      const tx = db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ ...meta }, 'meta');
      return done(tx);
    },
  };
}
