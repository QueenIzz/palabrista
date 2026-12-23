// Sends captures to Palabrista's inbox (supabase/schema.sql `palabrista_capture`) with the
// capture token from the popup. The content script builds the item; this only delivers it.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

async function settings() {
  // Spanish only for now (why: src/model/features.js): a language saved by an older popup is ignored.
  const s = await chrome.storage.local.get(['token']);
  return { token: s.token || '', lang: 'es' };
}

async function send(item) {
  const { token, lang } = await settings();
  if (!token) return { ok: false, error: 'Add your capture token: click the Palabrista button in the toolbar.' };
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/palabrista_capture`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token, p_item: { lang, ...item } }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      return { ok: false, error: body.message || `Palabrista said ${res.status}` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'No connection. Try again in a moment.' };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'save') {
    send(msg.item).then(reply);
    return true; // reply comes later
  }
  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'palabrista-save', title: 'Save to Palabrista', contexts: ['selection'] });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'palabrista-save' && tab?.id) chrome.tabs.sendMessage(tab.id, { type: 'save-selection' }).catch(() => {});
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'save-caption') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) chrome.tabs.sendMessage(tab.id, { type: 'save-caption' }).catch(() => {});
});
