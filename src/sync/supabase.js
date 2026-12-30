// A small Supabase client over plain fetch (no bundler, so no supabase-js): email + password auth
// with token refresh, and the two calls sync needs on `palabrista_records`. Copied from
// ExecutiveFunction's sync/supabase.js (same account, same sign-in).
// `storage` keeps the session: { get(): Promise<session|null>, set(session|null): Promise } (localStorage on the web).

const TABLE = 'palabrista_records';
const PAGE = 1000;

export function supabaseClient(url, key, storage) {
  let session = null;
  let refreshing = null;
  const listeners = new Set();

  async function call(path, { method = 'POST', body, token, headers = {}, timeoutMs = 20_000 } = {}) {
    const res = await fetch(url + path, {
      method,
      headers: { apikey: key, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) {
      const err = new Error(data?.msg || data?.message || data?.error_description || data?.error || `${res.status} ${res.statusText}`);
      err.status = res.status;
      err.code = data?.code || null;
      throw err;
    }
    return data;
  }

  async function setSession(s, event) {
    session = s && s.access_token
      ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: { id: s.user.id, email: s.user.email } }
      : null;
    await storage.set(session);
    listeners.forEach((f) => f(event, session));
  }

  async function refresh() {
    const rt = session?.refresh_token;
    if (!rt) throw new Error('Not signed in.');
    refreshing ||= (async () => {
      try {
        await setSession(await call('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: rt } }), 'TOKEN_REFRESHED');
      } catch (e) {
        if (e.status === 400 || e.status === 401) await setSession(null, 'SIGNED_OUT'); // refresh token revoked or expired
        throw e;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  // Run an authed request, refreshing the token first if it's about to expire (or was rejected).
  async function authed(fn) {
    if (!session) throw new Error('Not signed in.');
    if (session.expires_at - 60 < Date.now() / 1000) await refresh();
    if (!session?.access_token) throw new Error('Not signed in.');
    try {
      return await fn(session.access_token);
    } catch (e) {
      if (e.status !== 401) throw e;
      await refresh();
      if (!session?.access_token) throw new Error('Not signed in.');
      return fn(session.access_token);
    }
  }

  return {
    async init() {
      session = await storage.get();
      return session;
    },
    session: () => session,
    onChange: (f) => listeners.add(f),

    /** Returns true if the account is ready, false if Supabase emailed a confirmation link first. */
    async signUp(email, password, redirectTo) {
      const data = await call(`/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`, { body: { email, password } });
      if (data?.access_token) await setSession(data, 'SIGNED_IN');
      return !!data?.access_token;
    },
    async signIn(email, password) {
      await setSession(await call('/auth/v1/token?grant_type=password', { body: { email, password } }), 'SIGNED_IN');
    },
    async resetPassword(email, redirectTo) {
      await call(`/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, { body: { email } });
    },
    async updatePassword(password) {
      await authed((token) => call('/auth/v1/user', { method: 'PUT', token, body: { password } }));
    },
    async signOut() {
      const token = session?.access_token;
      await setSession(null, 'SIGNED_OUT');
      if (token) await call('/auth/v1/logout', { token }).catch(() => {});
    },

    /**
     * Email links (confirm sign-up, reset password) land on the web app with the session in the
     * URL hash. Returns the link type ('signup', 'recovery', ...) or null if there wasn't one.
     */
    async fromUrlHash(hash) {
      const q = new URLSearchParams(hash.replace(/^#/, ''));
      if (q.get('error_description')) throw new Error(q.get('error_description').replace(/\+/g, ' '));
      const access = q.get('access_token');
      if (!access) return null;
      const user = await call('/auth/v1/user', { method: 'GET', token: access });
      await setSession({ access_token: access, refresh_token: q.get('refresh_token'), expires_at: Number(q.get('expires_at')) || undefined, expires_in: Number(q.get('expires_in')) || undefined, user }, q.get('type') === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN');
      return q.get('type') || 'signin';
    },

    /** Insert-or-update one of your own rows in a small table (capture token, push subscription). */
    upsertOwn(table, row, onConflict) {
      return authed((token) => call(`/rest/v1/${table}?on_conflict=${onConflict}`, {
        token, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: row,
      }));
    },
    /** Read your own rows from a small table (row-level security keeps it to yours). `query`: e.g. 'select=created_at&limit=1'. */
    selectOwn(table, query) {
      return authed((token) => call(`/rest/v1/${table}?${query}`, { method: 'GET', token }));
    },
    deleteOwn(table, column, value) {
      return authed((token) => call(`/rest/v1/${table}?${column}=eq.${encodeURIComponent(value)}`, { method: 'DELETE', token }));
    },

    /**
     * Call an Edge Function and get its JSON back. A failure throws with `status` and the function's
     * own `code` ('not_configured', 'too_long', ...). Give slow work (a transcription) a longer `timeoutMs`.
     */
    invoke(name, body, { timeoutMs = 20_000 } = {}) {
      return authed((token) => call(`/functions/v1/${encodeURIComponent(name)}`, { method: 'POST', token, body, timeoutMs }));
    },

    /** The sync engine's view of the server (see engine.js). */
    remote(userId) {
      return {
        upsert: (rows) =>
          authed((token) =>
            call(`/rest/v1/${TABLE}?on_conflict=user_id,key`, {
              token,
              headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
              body: rows.map((r) => ({ ...r, user_id: userId })),
            })),
        // Pages by (server_ts, key) rather than offset: a row updated mid-pull moves to the end
        // instead of shifting the rest down a slot (with offset, the next page skipped one).
        async pull(since) {
          const out = [];
          let filter = `server_ts=gt.${encodeURIComponent(since)}`;
          for (;;) {
            const page = await authed((token) =>
              call(`/rest/v1/${TABLE}?select=key,value,deleted,mtime,server_ts&${filter}&order=server_ts.asc,key.asc&limit=${PAGE}`, { method: 'GET', token }));
            out.push(...page);
            if (page.length < PAGE) return out;
            const last = page[page.length - 1];
            const pgQuote = (s) => encodeURIComponent(`"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
            const ts = pgQuote(last.server_ts);
            const key = pgQuote(last.key);
            filter = `or=(server_ts.gt.${ts},and(server_ts.eq.${ts},key.gt.${key}))`;
          }
        },
      };
    },
  };
}
