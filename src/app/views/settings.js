// Settings: account and sync, the capture token for the phone and the extension, backup.

import { h, screen, field, input, roseButton, smallButton, toast, copyText, icon } from '../ui.js';
import * as q from '../../data/queries.js';
import { addLangSheet } from './home.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../../sync/config.js';

export function syncBadge(app) {
  const c = app.cloud;
  if (!c || !c.configured || c.status.state === 'off') return null;
  const st = c.status.state;
  const label = { 'signed-out': 'Not syncing', syncing: 'Syncing…', synced: 'Synced', error: 'Sync trouble', offline: 'Offline' }[st] || st;
  return h('a', { class: 'tag glass small', href: '#/settings', style: { fontWeight: 500, textDecoration: 'none' }, title: c.status.error || '' }, label);
}

async function sha256hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return 'pal_' + btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ '+': 'x', '/': 'y', '=': '' })[c]);
}

const SECTIONS = [['you', 'You and your study'], ['account', 'Account and sync'], ['languages', 'Languages'], ['capture', 'Save words from anywhere'], ['ai', 'AI assistant connector'], ['backup', 'Backup']];

export function settingsView(app, params, query) {
  const { store, cloud } = app;
  const s = q.settings(store);
  const user = cloud?.user();
  const save = (patch) => store.put('settings', { ...(store.get('settings') || {}), ...patch });

  const name = input({ value: s.name, placeholder: 'What should Palabrista call you?', onchange: (e) => save({ name: e.target.value.trim() }) });
  const perDay = input({ type: 'number', min: '0', max: '200', value: String(s.newPerDay), onchange: (e) => save({ newPerDay: Math.max(0, Math.min(200, Number(e.target.value) || 0)) }) });

  // account
  const email = input({ type: 'email', autocomplete: 'username', placeholder: 'email' });
  const pw = input({ type: 'password', autocomplete: 'current-password', placeholder: 'password' });
  const msg = h('p', { class: 'small', style: { margin: 0 } });
  const attempt = (fn) => async () => {
    msg.textContent = '…';
    try {
      msg.textContent = (await fn()) || '';
    } catch (e) {
      msg.textContent = e.message;
    }
  };
  let account;
  if (!cloud?.configured) {
    account = h('p', { class: 'muted' }, 'Sync is not set up in this copy.');
  } else if (query.reset && user) {
    const npw = input({ type: 'password', autocomplete: 'new-password', placeholder: 'new password (8+ characters)' });
    account = h('div', { class: 'stack' }, h('b', null, 'Choose a new password'), npw, msg,
      roseButton('Save password', { onclick: attempt(async () => { await cloud.updatePassword(npw.value); app.go('#/settings'); return 'Saved.'; }) }));
  } else if (user) {
    const st = cloud.status;
    account = h('div', { class: 'stack' },
      h('div', null, 'Signed in as ', h('b', null, user.email)),
      h('div', { class: 'small muted' }, st.state === 'error' ? `Sync trouble: ${st.error}` : st.lastSync ? `Last synced ${new Date(st.lastSync).toLocaleString()}` : 'Syncing…', cloud.pending() ? ` · ${cloud.pending()} changes waiting` : ''),
      st.state === 'error' && /palabrista_records|relation|does not exist|schema cache/i.test(st.error || '') && h('p', { class: 'small', style: { margin: 0, background: 'var(--rose-soft)', borderRadius: '12px', padding: '10px 12px', color: 'var(--rose-ink)' } },
        'The cloud table is not there yet: paste supabase/schema.sql into Supabase → SQL Editor and run it once.'),
      h('div', { class: 'row wrap' },
        smallButton('Sync now', { onclick: () => cloud.syncNow().then(() => app.rerender()) }),
        smallButton('Sign out', { onclick: () => cloud.signOut().then(() => app.rerender()) })));
  } else {
    account = h('form', { class: 'stack', onsubmit: (e) => e.preventDefault() },
      h('p', { class: 'small muted', style: { margin: 0 } }, 'Sign in to keep your phone and laptop in step. Same account as Executive Function.'),
      email, pw, msg,
      h('div', { class: 'row wrap' },
        smallButton('Sign in', { class: 'btn-small solid', type: 'submit', onclick: attempt(async () => { await cloud.signIn(email.value.trim(), pw.value); app.rerender(); }) }),
        smallButton('Create account', { type: 'button', onclick: attempt(async () => ((await cloud.signUp(email.value.trim(), pw.value)) ? (app.rerender(), '') : 'Check your email to confirm, then sign in.')) }),
        h('button', { type: 'button', class: 'btn-link small', onclick: attempt(async () => { await cloud.resetPassword(email.value.trim()); return 'Sent a reset link, if that account exists.'; }) }, 'Forgot password')));
  }

  // capture token
  const tokenOut = h('div', { class: 'stack s' });
  const how = (title, ...body) => h('div', { class: 'how' }, h('b', null, title), ...body);
  const tokenCard = h('section', { class: 'card pad stack', id: 'set-capture' },
    h('h2', null, 'Save words from anywhere'),
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Words you save outside Palabrista land in your Inbox, with their sentence and a link back.'),
    how('In Chrome or Brave', h('span', { class: 'small muted' }, 'The browser extension: highlight a word on any page to save it, or press Alt Shift P on a video to pick a word from the caption line. '), h('a', { class: 'small', href: 'https://github.com/QueenIzz/palabrista/blob/main/extension/README.md', target: '_blank', rel: 'noopener' }, 'How to install it ↗')),
    how('On iPhone', h('span', { class: 'small muted' }, 'A Share-sheet Shortcut: share a page or selected text to Palabrista. '), h('a', { class: 'small', href: 'https://github.com/QueenIzz/palabrista/blob/main/docs/IOS-SHORTCUT.md', target: '_blank', rel: 'noopener' }, 'How to set it up ↗')),
    how('Both need a capture token', h('span', { class: 'small muted' }, 'It lets them save to your account without signing in. Making a new one turns off the old one.')),
    user ? smallButton('Make a capture token', {
      onclick: async () => {
        const token = randomToken();
        try {
          await cloud.client.upsertOwn('palabrista_capture_tokens', { user_id: user.id, token_hash: await sha256hex(token), created_at: new Date().toISOString() }, 'user_id');
        } catch (e) {
          tokenOut.replaceChildren(h('p', { class: 'small' }, `Couldn't save it: ${e.message}`));
          return;
        }
        tokenOut.replaceChildren(
          h('p', { class: 'small', style: { margin: 0 } }, 'Copy it now: it is shown only once. Paste it into the extension and the Shortcut.'),
          h('code', { class: 'ctx', style: { wordBreak: 'break-all', fontSize: '13px' } }, token),
          h('div', { class: 'row wrap' },
            smallButton('Copy token', { onclick: async () => toast((await copyText(token)) ? 'Copied.' : 'Copy it by hand.') }),
            smallButton('Copy Shortcut settings', { onclick: async () => toast((await copyText(shortcutSettings(token, q.langs(store)))) ? 'Copied: paste into Notes, then follow docs/IOS-SHORTCUT.md.' : 'Copy failed.') })));
      },
    }) : h('p', { class: 'small', style: { margin: 0 } }, 'Sign in first.'),
    tokenOut);

  // Claude connector: a private link for the Claude app (supabase/functions/palabrista-mcp)
  const linkOut = h('div', { class: 'stack s' });
  const KEYS = 'palabrista_connector_keys';
  const claudeCard = h('section', { class: 'card pad stack', id: 'set-ai' },
    h('h2', null, 'AI assistant connector'),
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Lets an AI assistant that supports custom connectors (MCP), such as Claude, fill your words with example sentences, grammar notes and pictures, and fix words filed under the wrong base word. Add the link where your assistant adds custom connectors (in Claude: Settings → Connectors → Add custom connector). Making a new link turns off the old one.'),
    user ? h('div', { class: 'row wrap' },
      smallButton('Make a connector link', {
        onclick: async () => {
          const bytes = crypto.getRandomValues(new Uint8Array(32));
          const key = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          try {
            await cloud.client.deleteOwn(KEYS, 'user_id', user.id);
            await cloud.client.upsertOwn(KEYS, { key_hash: await sha256hex(key), user_id: user.id }, 'key_hash');
          } catch (e) {
            linkOut.replaceChildren(h('p', { class: 'small', style: { margin: 0 } }, /palabrista_connector_keys|relation|schema cache/i.test(e.message)
              ? 'The connector table is not there yet: paste supabase/connector.sql into Supabase → SQL Editor and run it once.'
              : `Couldn't save it: ${e.message}`));
            return;
          }
          const url = `${SUPABASE_URL}/functions/v1/palabrista-mcp/${key}`;
          linkOut.replaceChildren(
            h('p', { class: 'small', style: { margin: 0 } }, 'Copy it now: it is shown only once. Anyone with this link can change your words, so keep it private.'),
            h('code', { class: 'ctx', style: { wordBreak: 'break-all', fontSize: '13px' } }, url),
            smallButton('Copy link', { onclick: async () => toast((await copyText(url)) ? 'Copied.' : 'Copy it by hand.') }));
        },
      }),
      smallButton('Turn off', {
        class: 'btn-small plain',
        onclick: async () => {
          try {
            await cloud.client.deleteOwn(KEYS, 'user_id', user.id);
            linkOut.replaceChildren(h('p', { class: 'small', style: { margin: 0 } }, 'Off. The old link no longer works.'));
          } catch (e) {
            linkOut.replaceChildren(h('p', { class: 'small', style: { margin: 0 } }, `Couldn't turn it off: ${e.message}`));
          }
        },
      })) : h('p', { class: 'small', style: { margin: 0 } }, 'Sign in first.'),
    linkOut);

  // backup
  const backup = h('section', { class: 'card pad stack', id: 'set-backup' },
    h('h2', null, 'Backup'),
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Everything as one file, for safe keeping. Restoring adds what is missing and keeps newer edits.'),
    h('div', { class: 'row wrap' },
      smallButton('Download backup', { onclick: () => downloadBackup(store) }),
      h('label', { class: 'btn-small' }, 'Restore from file', h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => restoreBackup(store, e.target.files[0]) }))));

  if (query.s) setTimeout(() => document.getElementById(`set-${query.s}`)?.scrollIntoView({ block: 'start' }), 50);
  return {
    el: screen({
      back: { href: '#/', label: q.langs(store).length ? 'Today' : 'Languages' }, title: 'Settings', wide: true,
      body: h('div', { class: 'settings' },
        h('nav', { class: 'set-nav', 'aria-label': 'Settings sections' }, SECTIONS.map(([sid, label]) => h('button', { class: `set-link${query.s === sid ? ' on' : ''}`, onclick: (e) => {
          e.currentTarget.parentNode.querySelectorAll('.set-link').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
          document.getElementById(`set-${sid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } }, label))),
        h('div', { class: 'stack set-body' },
          h('section', { class: 'card pad stack', id: 'set-you' }, h('h2', null, 'You and your study'), field('Name', name), field('New cards per day, per language', perDay, 'Reviews of cards you already know are never capped.'),
            h('label', { class: 'row', style: { gap: '10px' } }, h('input', { type: 'checkbox', class: 'tick', checked: q.settings(store).typeAnswers || null, onchange: (e) => store.put('settings', { ...(store.get('settings') || {}), typeAnswers: e.target.checked }) }), h('span', null, 'Type answers on Recall, Fill-in and Conjugation cards ', h('span', { class: 'small muted' }, '(accents never count)')))),
          h('section', { class: 'card pad stack', id: 'set-account' }, h('h2', null, 'Account and sync'), account),
          h('section', { class: 'card pad stack', id: 'set-languages' }, h('h2', null, 'Languages'),
            q.langs(store).map((l) => h('div', { class: 'row between lang-row' },
              h('span', null, h('b', null, l.name), l.goal ? h('span', { class: 'small muted' }, ` · ${l.goal}`) : ''),
              h('span', { class: 'row', style: { gap: '6px' } },
                smallButton('Edit', { onclick: () => addLangSheet(app, l) }),
                h('button', { class: 'btn-link small', style: { color: 'var(--muted)' }, onclick: () => {
                  if (!confirm(`Remove ${l.name} from your languages? Its words and cards stay saved, and adding it back brings them back.`)) return;
                  store.remove(`lang:${l.id}`);
                  toast(`${l.name} removed.`);
                } }, 'Remove')))),
            h('div', null, smallButton('+ Add a language', { onclick: () => addLangSheet(app) }))),
          tokenCard,
          claudeCard,
          backup,
          h('p', { class: 'tiny muted', style: { textAlign: 'center' } }, `Device ${store.meta.deviceId}`))),
    }),
  };
}

function shortcutSettings(token, langs) {
  return [
    'Palabrista Shortcut settings',
    `URL: ${SUPABASE_URL}/rest/v1/rpc/palabrista_capture`,
    `apikey header: ${SUPABASE_KEY}`,
    `token: ${token}`,
    `languages: ${langs.map((l) => `${l.name} = ${l.id}`).join(', ')}`,
  ].join('\n');
}

function downloadBackup(store) {
  const records = Object.fromEntries([...store._records].filter(([, r]) => !r.deleted).map(([k, r]) => [k, { value: r.value, mtime: r.mtime }]));
  const blob = new Blob([JSON.stringify({ app: 'palabrista', version: 1, at: new Date().toISOString(), records })], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `palabrista-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
}

async function restoreBackup(store, file) {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'palabrista') throw new Error('Not a Palabrista backup.');
    let n = 0;
    for (const [k, r] of Object.entries(data.records || {})) {
      const mine = store._records.get(k);
      if (mine && mine.mtime >= r.mtime && !mine.deleted) continue;
      store.put(k, r.value);
      n++;
    }
    toast(`Restored ${n} records.`);
  } catch (e) {
    toast(`Couldn't restore: ${e.message}`);
  }
}

export { icon };
