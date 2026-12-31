// Settings: account and sync, the capture token for the phone and the extension, backup.

import { h, undoToast, screen, field, input, roseButton, smallButton, toast, copyText, icon, plural } from '../ui.js';
import * as q from '../../data/queries.js';
import { practicePrefs } from '../../model/capture.js';
import { ONLY_LANG } from '../../model/features.js';
import { addLangSheet } from './home.js';
import { openHelp } from './help.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../../sync/config.js';
import * as feel from '../feel.js';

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

// Spanish-only hides everything about choosing a language (why: model/features.js).
const SECTIONS = [['you', 'You'], ...(ONLY_LANG ? [] : [['languages', 'Languages']]), ['study', 'Study'], ['capture', 'Save words from anywhere'], ['ai', 'AI assistant connector'], ['spotify', 'Spotify'], ['account', 'Account & sync'], ['backup', 'Backup'], ['help', 'Help']];
const stepRow = (n, text, action) => h('div', { class: 'set-step' }, h('span', { class: 'help-n s' }, n), h('span', { class: 'grow' }, text), action);

// Keep newly minted one-time secrets visible across background sync rerenders while the user copies them.
let recentToken = null; // { userId, token }
let recentLink = null; // { userId, url }
let spotifyPaste = { value: '', error: '' }; // the code she's pasting, and why the last try didn't work

export function settingsView(app, params, query) {
  const { store, cloud } = app;
  const s = q.settings(store);
  const user = cloud?.user();
  const save = (patch) => store.put('settings', { ...(store.get('settings') || {}), ...patch });

  const name = input({ value: s.name, placeholder: 'What should Palabrista call you?', onchange: (e) => save({ name: e.target.value.trim() }) });
  const cardsPerDay = input({ type: 'number', min: '1', max: '200', value: String(s.dailyCards), onchange: (e) => save({ dailyCards: Math.max(1, Math.min(200, Math.round(Number(e.target.value)) || 25)) }) });
  const perDay = input({ type: 'number', min: '0', max: '200', value: String(s.newPerDay), onchange: (e) => save({ newPerDay: Math.max(0, Math.min(200, Number(e.target.value) || 0)) }) });
  const patPerDay = input({ type: 'number', min: '0', max: '50', value: String(s.newPatternsPerDay), onchange: (e) => save({ newPatternsPerDay: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }) });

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
      roseButton('Save password', { onclick: attempt(async () => { if (npw.value.length < 8) return 'Use at least 8 characters.'; await cloud.updatePassword(npw.value); app.go('#/settings'); return 'Saved.'; }) }));
  } else if (user) {
    const st = cloud.status;
    account = h('div', { class: 'stack' },
      h('div', null, 'Signed in as ', h('b', null, user.email)),
      h('div', { class: 'small muted' }, st.state === 'error' ? `Sync trouble: ${st.error}` : st.lastSync ? `Last synced ${new Date(st.lastSync).toLocaleString()}` : 'Syncing…', cloud.pending() ? ` · ${cloud.pending()} changes waiting` : ''),
      st.state === 'error' && /palabrista_records|relation|does not exist|schema cache/i.test(st.error || '') && h('p', { class: 'small', style: { margin: 0, background: 'var(--rose-soft)', borderRadius: '12px', padding: '10px 12px', color: 'var(--rose-ink)' } },
        'The cloud table is not there yet: paste supabase/schema.sql into Supabase → SQL Editor and run it once.'),
      h('div', { class: 'row wrap' },
        smallButton('Sync now', { onclick: () => cloud.syncNow().then(() => app.rerender()) }),
        smallButton('Sign out', { onclick: async () => {
          const res = await cloud.signOut();
          if (res && !res.ok) {
            const msgText = `${res.unsynced} unsynced ${res.unsynced === 1 ? 'change hasn’t' : 'changes haven’t'} reached the cloud yet. Sign out anyway and discard ${res.unsynced === 1 ? 'it' : 'them'} on this device?`;
            if (!confirm(msgText)) return toast('Sign out cancelled — your local changes are still safe.');
            await cloud.signOut({ force: true });
          }
          recentToken = null;
          recentLink = null;
          app.rerender();
        } })));
  } else {
    account = h('form', { class: 'stack', onsubmit: (e) => e.preventDefault() },
      h('p', { class: 'small muted', style: { margin: 0 } }, 'Sign in to keep your phone and laptop in step. Same account as Executive Function.'),
      email, pw, msg,
      h('div', { class: 'row wrap' },
        smallButton('Sign in', { class: 'btn-small solid', type: 'submit', onclick: attempt(async () => { await cloud.signIn(email.value.trim(), pw.value); localStorage.removeItem('palabrista.deviceOnly'); app.rerender(); }) }),
        smallButton('Create account', { type: 'button', onclick: attempt(async () => { if (pw.value.length < 8) return 'Use at least 8 characters.'; const ok = await cloud.signUp(email.value.trim(), pw.value); if (ok) { localStorage.removeItem('palabrista.deviceOnly'); app.rerender(); return ''; } return 'Check your email to confirm, then sign in.'; }) }),
        h('button', { type: 'button', class: 'btn-link small', onclick: attempt(async () => { await cloud.resetPassword(email.value.trim()); return 'Sent a reset link, if that account exists.'; }) }, 'Forgot password')));
  }

  // capture token
  const tokenOut = h('div', { class: 'stack s' });
  const renderToken = (token) => tokenOut.replaceChildren(
    h('p', { class: 'small', style: { margin: 0 } }, 'Copy it now: it is shown only once. Paste it into the extension and the Shortcut.'),
    h('code', { class: 'ctx', style: { wordBreak: 'break-all', fontSize: '13px' } }, token),
    h('div', { class: 'row wrap' },
      smallButton('Copy token', { onclick: async () => toast((await copyText(token)) ? 'Copied.' : 'Copy it by hand.') }),
      smallButton('Copy Shortcut settings', { onclick: async () => toast((await copyText(shortcutSettings(token, q.langs(store)))) ? 'Copied: paste it when the Shortcut asks.' : 'Copy failed.') }),
      h('button', { type: 'button', class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => { recentToken = null; tokenOut.replaceChildren(); } }, 'Hide')));
  if (user && recentToken?.userId === user.id) renderToken(recentToken.token);
  const makeToken = async () => {
    const token = randomToken();
    try {
      await cloud.client.upsertOwn('palabrista_capture_tokens', { user_id: user.id, token_hash: await sha256hex(token), created_at: new Date().toISOString() }, 'user_id');
    } catch (e) {
      tokenOut.replaceChildren(h('p', { class: 'small' }, `Couldn't save it: ${e.message}`));
      return;
    }
    recentToken = { userId: user.id, token };
    renderToken(token);
  };
  const tokenCard = h('section', { class: 'card pad stack set-card', id: 'set-capture' },
    h('div', null, h('h2', null, 'Save words from anywhere'), h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, 'Words you save outside the app land in your inbox, with their sentence and a link back.')),
    h('h3', null, 'Browser extension (Chrome, Brave)'),
    h('div', { class: 'set-steps' },
      stepRow('1', 'Download Palabrista and unzip it: the extension is the “extension” folder', h('a', { class: 'btn-small', href: 'https://github.com/QueenIzz/palabrista/archive/refs/heads/main.zip' }, 'Download ↓')),
      stepRow('2', ['Open ', h('code', { class: 'kbd-code' }, 'chrome://extensions'), ', turn on Developer mode, click Load unpacked, pick the folder'], null),
      stepRow('3', 'Paste your capture token into the extension once (step below)', null)),
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Then highlight any word to save it, or press ', h('b', { style: { color: 'var(--ink)' } }, 'Alt Shift P'), ' on a video to pick a word from the caption line. ', h('a', { href: 'https://github.com/QueenIzz/palabrista/blob/main/extension/README.md', target: '_blank', rel: 'noopener' }, 'More help ', icon('external', 12))),
    h('h3', null, 'iPhone Share sheet'),
    h('div', { class: 'set-steps' },
      stepRow('1', 'Get the Palabrista Shortcut', h('a', { class: 'btn-small', href: 'https://github.com/QueenIzz/palabrista/blob/main/docs/IOS-SHORTCUT.md', target: '_blank', rel: 'noopener' }, 'Open the guide →')),
      stepRow('2', 'Paste its settings when the Shortcut asks (they hold your capture token)', null)),
    h('div', { class: 'set-token' },
      h('span', { class: 'grow' }, h('b', null, 'Capture token'), h('span', { class: 'small muted' }, ' · lets the extension and the Shortcut save to your account without signing in. A new one turns off the old one.')),
      user ? smallButton('Make a new one', { onclick: makeToken }) : h('span', { class: 'small' }, 'Sign in first.')),
    tokenOut);

  // Claude connector: a private link for the Claude app (supabase/functions/palabrista-mcp)
  const linkOut = h('div', { class: 'stack s' });
  const renderLink = (url) => linkOut.replaceChildren(
    h('p', { class: 'small', style: { margin: 0 } }, 'Copy it now: it is shown only once. Anyone with this link can change your words, so keep it private.'),
    h('code', { class: 'ctx', style: { wordBreak: 'break-all', fontSize: '13px' } }, url),
    h('div', { class: 'row wrap' },
      smallButton('Copy link', { onclick: async () => toast((await copyText(url)) ? 'Copied.' : 'Copy it by hand.') }),
      h('button', { type: 'button', class: 'btn-link tiny', style: { color: 'var(--muted)' }, onclick: () => { recentLink = null; linkOut.replaceChildren(); } }, 'Hide')));
  if (user && recentLink?.userId === user.id) renderLink(recentLink.url);
  const KEYS = 'palabrista_connector_keys';
  const claudeCard = h('section', { class: 'card pad stack set-card', id: 'set-ai' },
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
          recentLink = { userId: user.id, url };
          renderLink(url);
        },
      }),
      smallButton('Turn off', {
        class: 'btn-small plain',
        onclick: async () => {
          try {
            await cloud.client.deleteOwn(KEYS, 'user_id', user.id);
            recentLink = null;
            linkOut.replaceChildren(h('p', { class: 'small', style: { margin: 0 } }, 'Off. The old link no longer works.'));
          } catch (e) {
            linkOut.replaceChildren(h('p', { class: 'small', style: { margin: 0 } }, `Couldn't turn it off: ${e.message}`));
          }
        },
      })) : h('p', { class: 'small', style: { margin: 0 } }, 'Sign in first.'),
    linkOut);

  // Spotify: the sign-in lives on this device only (spotifyAuth.js)
  const spotifyCard = (langId) => {
    const sp = app.spotify;
    const privacy = h('p', { class: 'sp-note' }, 'Your Spotify sign-in stays on this device only and is cleared when you sign out of Palabrista.');
    const body = () => {
      if (!sp?.configured?.()) {
        return h('p', { class: 'sp-status sp-note' }, h('span', null, 'Spotify connect isn’t turned on yet — add a Spotify Client ID in ', h('code', { class: 'kbd-code' }, 'src/app/spotifyConfig.js'), ' to enable it. You can still paste Spotify links in your Library.'));
      }
      if (!user) {
        return [h('p', { class: 'sp-status sp-note' }, 'Sign in to Palabrista first so your Spotify connection stays tied to your account on this device.'),
          h('div', null, smallButton('Sign in', { href: '#/signin' }))];
      }
      if (sp.connected()) {
        const acc = sp.account();
        return [
          h('div', { class: 'sp-status on' },
            h('span', { class: 'sp-dot', 'aria-hidden': 'true' }),
            h('b', { class: 'sp-who' }, acc?.displayName ? `Connected as ${acc.displayName}` : 'Connected to Spotify'),
            acc?.product === 'premium' && h('span', { class: 'sp-plan' }, 'Spotify Premium'),
            h('button', { type: 'button', class: 'btn-small sp-off', onclick: () => { sp.disconnect(); toast('Spotify disconnected.'); app.rerender(); } }, 'Disconnect')),
          privacy,
          langId && h('div', null, smallButton('Import from Spotify →', { href: `#/l/${langId}/library?spotify=import` })),
        ];
      }
      const connect = h('button', { type: 'button', class: 'btn-coral', onclick: async () => {
        connect.disabled = true;
        try {
          const url = await sp.startConnect();
          spotifyPaste = { value: '', error: '' };
          location.assign(url);
          // Still here? On iPhone, Spotify opened over the app: have the box for the code ready.
          setTimeout(() => location.hash.startsWith('#/settings') && !spotifyPaste.value && app.rerender(), 1500);
        } catch (e) {
          connect.disabled = false;
          toast(e.message);
        }
      } }, 'Connect Spotify');
      return [h('div', null, connect), privacy, sp.hasPendingAuth() && pasteCard()];
    };
    const pasteCard = () => {
      const error = h('p', { class: 'sp-error', role: 'alert' }, spotifyPaste.error);
      const box = input({ class: 'inp sp-code', value: spotifyPaste.value, placeholder: 'Paste code from Spotify', 'aria-label': 'Code from Spotify', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', oninput: (e) => { spotifyPaste.value = e.target.value; } });
      const done = h('button', { type: 'submit', class: 'btn-coral' }, 'Finish connecting');
      const say = (text) => { error.textContent = spotifyPaste.error = text; };
      return h('form', { class: 'sp-paste', onsubmit: async (e) => {
        e.preventDefault();
        if (done.disabled) return;
        done.disabled = true;
        say('');
        try {
          const { account: acc, returnTo } = await sp.finishCallback(box.value);
          spotifyPaste = { value: '', error: '' };
          toast(acc?.displayName ? `Spotify connected as ${acc.displayName}.` : 'Spotify connected.');
          if (location.hash.startsWith('#/settings')) returnTo?.startsWith('#/l/') ? app.go(returnTo) : app.rerender();
        } catch (err) {
          say(err.message);
          done.disabled = false;
        }
      } },
      h('h3', null, 'Finish connecting on iPhone'),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'If Spotify opened in Safari, paste the code you copied here.'),
      box, error, h('div', null, done));
    };
    return h('section', { class: 'card pad stack set-card', id: 'set-spotify' },
      h('h2', null, 'Spotify'),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'Import liked songs, playlists, saved podcast episodes and what’s playing right now into your Library.'),
      body());
  };

  // backup
  const backup = h('section', { class: 'card pad stack set-card', id: 'set-backup' },
    h('h2', null, 'Backup'),
    h('p', { class: 'small muted', style: { margin: 0 } }, 'Everything as one file, for safe keeping. Restoring adds what is missing and keeps newer edits.'),
    h('div', { class: 'row wrap' },
      smallButton('Download backup', { onclick: () => downloadBackup(store) }),
      h('label', { class: 'btn-small' }, 'Restore from file', h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: (e) => restoreBackup(store, e.target.files[0]) }))));

  const synced = user && cloud.status?.state !== 'error';
  const ls = q.langs(store);
  const curLangId = localStorage.getItem('palabrista.lastLang') || ls[0]?.id || '';
  const curLang = ls.find((l) => l.id === curLangId) || ls[0];
  const curWords = curLang ? q.words(store, curLang.id).length : 0;
  const syncText = synced && cloud.status?.lastSync
    ? `Synced · ${Math.max(1, Math.round((Date.now() - cloud.status.lastSync) / 60000))} min ago`
    : synced ? 'Synced' : 'On this device';
  const langSelect = !ONLY_LANG && ls.length > 0 && h('select', {
    class: 'inp',
    onchange: (e) => {
      localStorage.setItem('palabrista.lastLang', e.target.value);
      toast(`Switched active language to ${ls.find((l) => l.id === e.target.value)?.name || e.target.value}.`);
      app.rerender();
    },
  }, ls.map((l) => h('option', { value: l.id, selected: l.id === curLang?.id || null }, `${l.name}${l.code ? ` (${l.code.toUpperCase()})` : ''}`)));
  const dailyTarget = h('select', {
    class: 'inp',
    onchange: (e) => {
      save({ dailyMinutes: Number(e.target.value) });
      toast(`Daily target set to ${e.target.value} min / day.`);
    },
  }, [10, 15, 20, 25, 30, 45].map((m) => h('option', { value: String(m), selected: Number(s.dailyMinutes) === m || null }, `${m} min / day`)));

  const youCards = h('div', { class: 'stack', style: { gap: '16px' } },
    h('section', { class: 'card pad stack set-card' },
      h('div', { class: 'row between' }, h('h2', null, 'You'), h('span', { class: 'tiny muted' }, syncText)),
      field('Name', name)),
    h('section', { class: 'card pad stack set-card' },
      h('h2', null, 'Learning defaults'),
      h('div', { class: 'set-grid2' },
        langSelect && field('Active language', langSelect),
        field('Daily target', dailyTarget))),
    h('section', { class: 'card pad set-card set-summary' },
      h('div', { class: 'stack', style: { gap: '2px' } },
        h('b', null, ONLY_LANG ? 'Your data' : 'Your languages & data'),
        h('span', { class: 'small muted' }, ONLY_LANG ? plural(curWords, 'word') : `${plural(ls.length, 'active language')}${curLang ? ` · ${curWords.toLocaleString()} ${curLang.name} ${curLang.signed ? 'signs' : 'words'}` : ''}`)),
      h('div', { class: 'row wrap', style: { gap: '8px' } },
        !ONLY_LANG && smallButton('Manage languages', { class: 'btn-small solid', href: '#/settings?s=languages' }),
        smallButton('Export JSON', { onclick: () => downloadBackup(store) }))));

  const cards = {
    you: youCards,
    study: h('section', { class: 'card pad stack set-card' }, h('h2', null, 'Study'),
      field(`Cards per day${ONLY_LANG ? '' : ', per language'}`, cardsPerDay, 'Reviews come first. New words fill any room left.'),
      field(`New words per day${ONLY_LANG ? '' : ', per language'}`, perDay, 'You may get fewer on days with lots of reviews.'),
      field(`New patterns per day${ONLY_LANG ? '' : ', per language'}`, patPerDay, 'Separate from your daily new words so patterns show up even with a word backlog. Set to 0 to turn off.'),
      h('label', { class: 'row', style: { gap: '10px' } }, h('input', { type: 'checkbox', class: 'tick', checked: q.settings(store).typeAnswers !== false || null, onchange: (e) => store.put('settings', { ...(store.get('settings') || {}), typeAnswers: e.target.checked }) }), h('span', null, 'Type answers on Recall, Conjugation, mistake and pattern prompts ', h('span', { class: 'small muted' }, '(accents never count)'))),
      h('label', { class: 'row', style: { gap: '10px' } }, h('input', {
        type: 'checkbox', class: 'tick', checked: s.sounds !== false || null,
        onchange: (e) => {
          save({ sounds: e.target.checked });
          if (e.target.checked) feel.check({ sounds: true });
        },
      }), h('span', null, 'Tactile sounds & haptics ', h('span', { class: 'small muted' }, '(soft card flicks, chimes and taps)'))),
      (() => {
        const cur = practicePrefs(s.practice);
        const toggleMode = (k, on) => save({ practice: { ...practicePrefs(store.get('settings')?.practice), [k]: on } });
        const modes = [
          ['recognize', 'Word → meaning', 'See the word, say what it means'],
          ['produce', 'Meaning → word', 'See the meaning, say the word'],
          ['listen', 'Listening', 'Hear the clip, when saved from a timed video'],
        ];
        return h('div', { class: 'stack s', style: { marginTop: '6px' } },
          h('span', { class: 'field-l' }, 'How new words are practised'),
          modes.map(([k, label, sub]) => h('label', { class: 'sv-way' },
            h('input', { type: 'checkbox', class: 'tick', checked: cur[k] || null, onchange: (e) => toggleMode(k, e.target.checked) }),
            h('span', { class: 'stack', style: { gap: '0' } }, h('b', null, label), h('span', { class: 'tiny muted' }, sub)))));
      })()),
    account: h('section', { class: 'card pad stack set-card' }, h('h2', null, 'Account & sync'), account),
    languages: !ONLY_LANG && h('section', { class: 'card pad stack set-card' }, h('h2', null, 'Languages'),
      q.langs(store).map((l) => h('div', { class: 'row between lang-row' },
        h('span', null, h('b', null, l.name), l.goal ? h('span', { class: 'small muted' }, ` · ${l.goal}`) : ''),
        h('span', { class: 'row', style: { gap: '6px' } },
          smallButton('Edit', { onclick: () => addLangSheet(app, l) }),
          h('button', { class: 'btn-link small', style: { color: 'var(--muted)' }, onclick: () => {
            undoToast(`${l.name} removed. Its words and cards stay saved.`, store, () => {
              store.remove(`lang:${l.id}`);
              if (localStorage.getItem('palabrista.lastLang') === l.id) {
                const nextLang = q.langs(store).find((x) => x.id !== l.id);
                if (nextLang) localStorage.setItem('palabrista.lastLang', nextLang.id);
                else localStorage.removeItem('palabrista.lastLang');
              }
            });
          } }, 'Remove')))),
      h('div', null, smallButton('+ Add a language', { onclick: () => addLangSheet(app) }))),
    capture: tokenCard,
    ai: claudeCard,
    spotify: spotifyCard(curLang?.id),
    backup,
    help: h('section', { class: 'card pad stack set-card' }, h('h2', null, 'Help'),
      h('div', { class: 'row wrap' }, smallButton('How Palabrista works', { onclick: () => openHelp(0) }), smallButton('Shortcuts and tips', { onclick: () => openHelp('tips') })),
      h('p', { class: 'tiny muted', style: { margin: 0 } }, `Device ${store.meta.deviceId}`)),
  };
  const wide = matchMedia('(min-width: 900px)').matches;
  const chosen = cards[query.s] ? query.s : wide ? 'you' : null;
  const badge = (sid) => (sid === 'languages' ? h('span', { class: 'muted' }, q.langs(store).length) : sid === 'account' && synced ? h('span', { class: 'sync-ok', title: 'Synced' }, icon('cloud', 14), '✓') : null);
  const nav = h('nav', { class: 'set-nav card', 'aria-label': 'Settings sections' }, SECTIONS.map(([sid, label]) => h('a', { class: `set-link${chosen === sid ? ' on' : ''}`, href: `#/settings?s=${sid}` }, h('span', { class: 'grow' }, label), badge(sid), !wide && h('span', { class: 'muted' }, '›'))));
  if (!wide && chosen) {
    return { el: screen({ back: { href: '#/settings', label: 'Settings' }, title: SECTIONS.find(([k]) => k === chosen)[1], body: h('div', { class: 'set-detail' }, cards[chosen]) }) };
  }
  return {
    el: screen({
      // With a language there is a header to get back by; without one, a way back to the start.
      back: q.langs(store).length ? null : { href: '#/', label: 'Languages' }, title: 'Settings', wide: true,
      body: wide ? h('div', { class: 'settings' }, nav, h('div', { class: 'stack set-body' }, cards[chosen])) : nav,
    }),
  };
}

function shortcutSettings(token, langs) {
  return [
    'Palabrista Shortcut settings',
    `URL: ${SUPABASE_URL}/rest/v1/rpc/palabrista_capture`,
    `apikey header: ${SUPABASE_KEY}`,
    `token: ${token}`,
    ONLY_LANG ? `lang: ${langs[0]?.id || ONLY_LANG}` : `languages: ${langs.map((l) => `${l.name} = ${l.id}`).join(', ')}`,
  ].join('\n');
}

function downloadBackup(store) {
  const records = Object.fromEntries([...store._records].filter(([, r]) => !r.deleted).map(([k, r]) => [k, { value: r.value, mtime: r.mtime }]));
  const blob = new Blob([JSON.stringify({ app: 'palabrista', version: 1, at: new Date().toISOString(), records })], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `palabrista-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
