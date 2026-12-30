// Account + background sync for the web app. Sync runs a few seconds after an edit, every minute,
// when the tab comes back, and when the network does. Nothing here blocks the app: when signed
// out or offline, everything still saves on the device.

import { supabaseClient } from '../sync/supabase.js';
import { SUPABASE_URL, SUPABASE_KEY, cloudConfigured } from '../sync/config.js';
import { syncOnce, pendingCount, safeSignOut } from '../sync/engine.js';
import { clearBlobs } from '../data/idb.js';
import { clearAllSpotifyAuth } from './spotifyAuth.js';

const SESSION_KEY = 'palabrista.session';

export function createCloud(store, { onSynced, onSyncComplete } = {}) {
  const storage = {
    get: async () => JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'),
    set: async (s) => (s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY)),
  };
  const client = cloudConfigured() ? supabaseClient(SUPABASE_URL, SUPABASE_KEY, storage) : null;
  const status = { state: client ? 'signed-out' : 'off', error: null, lastSync: store.meta.lastSync };
  const listeners = new Set();
  let running = null;
  let again = false;
  let soon = null;

  const emit = () => listeners.forEach((f) => f(status));
  const set = (patch) => {
    Object.assign(status, patch);
    emit();
  };

  async function run() {
    if (!client?.session()) return;
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      set({ state: 'syncing' });
      try {
        do {
          again = false;
          const res = await syncOnce(store, client.remote(client.session().user.id));
          if (res.pulled) onSynced?.(res);
        } while (again);
        set({ state: 'synced', error: null, lastSync: store.meta.lastSync });
        onSyncComplete?.();
      } catch (e) {
        set({ state: navigator.onLine === false ? 'offline' : 'error', error: e.message });
      } finally {
        running = null;
      }
    })();
    return running;
  }

  function schedule(ms = 3000) {
    clearTimeout(soon);
    soon = setTimeout(run, ms);
  }

  async function signedIn({ forgetLocal = false } = {}) {
    const user = client.session().user;
    if (forgetLocal || (store.meta.userId && store.meta.userId !== user.id)) {
      clearAllSpotifyAuth(); // the last person's Spotify never carries over
      store.forget();
      await clearBlobs().catch(() => {});
    }
    store.meta.userId = user.id;
    await store.flush();
    set({ state: 'synced', email: user.email });
    run();
  }

  return {
    status,
    onStatus: (f) => (listeners.add(f), () => listeners.delete(f)),
    pending: () => pendingCount(store),
    configured: !!client,
    user: () => client?.session()?.user || null,
    client,
    async init() {
      if (!client) return;
      try {
        const kind = location.hash.includes('access_token=') || location.hash.includes('error_description=') ? await client.fromUrlHash(location.hash) : null;
        if (kind) history.replaceState(null, '', location.pathname + (kind === 'recovery' ? '#/reset' : '#/'));
      } catch (e) {
        set({ error: e.message });
      }
      await client.init();
      client.onChange((event) => {
        if (event === 'SIGNED_OUT') set({ state: 'signed-out', email: null });
      });
      if (client.session()) await signedIn();
      store.subscribe(() => client.session() && schedule());
      setInterval(() => client.session() && document.visibilityState === 'visible' && run(), 60_000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && run());
      addEventListener('online', () => run());
    },
    syncNow: run,
    async signIn(email, password, opts = {}) {
      await client.signIn(email, password);
      await signedIn(opts);
    },
    async signUp(email, password, opts = {}) {
      const ready = await client.signUp(email, password, location.origin + location.pathname);
      if (ready) await signedIn(opts);
      return ready;
    },
    resetPassword: (email) => client.resetPassword(email, location.origin + location.pathname),
    updatePassword: (pw) => client.updatePassword(pw),
    async signOut({ force = false } = {}) {
      const res = await safeSignOut({
        store,
        sync: run,
        signOutRemote: () => client.signOut(),
        clearLocalBlobs: clearBlobs,
        force,
      });
      if (!res.ok) return res;
      clearAllSpotifyAuth();
      localStorage.removeItem('palabrista.lastLang');
      localStorage.removeItem('palabrista.deviceOnly');
      return res;
    },
  };
}
