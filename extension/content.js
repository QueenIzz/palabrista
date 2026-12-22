// Palabrista in the page. Two ways to save:
//  1. Highlight a word or phrase → a small "+ Palabrista" button appears → click it (or right-click →
//     Save to Palabrista). The paragraph around it goes along, so the app can cut out its sentence.
//  2. While a video plays (YouTube, Netflix, or any page with captions): Alt+Shift+P pauses it and
//     shows the caption line as buttons: pick the word(s), save. The line before and the moment go too.
// The UI lives in a shadow root so the page's styles can't touch it, and it touches nothing of the page.

(() => {
  if (window.__palabrista) return;
  window.__palabrista = true;

  const BLOCK = 'p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, dd, dt, figcaption, article, section, div';
  const MAX = 2400;

  const host = document.createElement('palabrista-ui');
  host.style.cssText = 'all: initial; position: fixed; z-index: 2147483647; inset: 0 auto auto 0; width: 0; height: 0;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host { all: initial; }
    * { box-sizing: border-box; font-family: 'Plus Jakarta Sans', 'Helvetica Neue', Arial, sans-serif; }
    .pill { position: fixed; height: 34px; padding: 0 14px; border-radius: 999px; border: none; background: #EE9786; color: #4A1D17; font-size: 13px; font-weight: 700; box-shadow: 0 8px 20px rgba(30,80,96,.25); cursor: pointer; }
    .toast { position: fixed; right: 20px; bottom: 20px; max-width: 340px; padding: 12px 14px; border-radius: 16px; background: rgba(255,255,255,.96); color: #24323A; font-size: 14px; line-height: 20px; box-shadow: 0 12px 32px rgba(30,80,96,.25); }
    .picker { position: fixed; left: 50%; bottom: 90px; transform: translateX(-50%); width: min(720px, calc(100vw - 40px)); padding: 14px 16px 16px; border-radius: 24px; background: #fff; color: #24323A; box-shadow: 0 16px 40px rgba(30,80,96,.3); }
    .picker .t { font-size: 12px; color: #5E6D73; margin-bottom: 8px; display: flex; justify-content: space-between; gap: 8px; }
    .words { display: flex; flex-wrap: wrap; gap: 4px; font-size: 20px; line-height: 30px; }
    .w { border: none; background: transparent; padding: 0 3px; border-radius: 6px; font-size: 20px; color: #24323A; cursor: pointer; }
    .w:hover { background: #E4F3F7; }
    .w.on { background: #FCE2DA; color: #4A1D17; font-weight: 800; }
    .row { display: flex; gap: 8px; margin-top: 12px; align-items: center; }
    .save { height: 40px; padding: 0 18px; border-radius: 999px; border: none; background: #EE9786; color: #4A1D17; font-size: 14px; font-weight: 700; cursor: pointer; }
    .save:disabled { opacity: .5; cursor: default; }
    .x { height: 40px; padding: 0 14px; border-radius: 999px; border: 1.5px solid #4A5F69; background: #fff; color: #4A5F69; font-size: 14px; font-weight: 700; cursor: pointer; }
    input { height: 40px; flex: 1; border: none; border-radius: 12px; background: #F5F6F4; padding: 0 12px; font-size: 14px; color: #24323A; }
  </style>`;
  const mount = () => {
    const target = document.fullscreenElement || document.documentElement;
    if (host.parentElement !== target) target.append(host);
  };
  document.addEventListener('fullscreenchange', () => {
    if (host.isConnected) mount();
  });
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  let toastTimer;
  function toast(text) {
    mount();
    root.querySelector('.toast')?.remove();
    const t = el('div', 'toast', text);
    root.append(t);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), 3500);
  }

  async function deliver(item) {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'save', item });
      const label = item.word || item.heard || item.text?.slice(item.selStart, item.selEnd) || item.line?.slice(item.selStart, item.selEnd) || 'item';
      toast(res?.ok ? `Saved “${label}” to your Palabrista inbox.` : res?.error || 'Could not save.');
    } catch {
      toast('Palabrista was updated: reload this page to save again.');
    }
  }

  const collapse = (s) => s.replace(/\s+/g, ' ');
  const pageTitle = () => document.title.replace(/ - YouTube$/, '').replace(/ \| Netflix$/, '').trim();

  /* ── 1. highlighted text ─────────────────────────────────────────────────────────────── */

  function selectionItem() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const picked = collapse(range.toString()).trim();
    if (!picked || picked.length > 300) return null;
    let node = range.commonAncestorContainer;
    if (node.nodeType !== 1) node = node.parentElement;
    if (!node || node.isContentEditable || node.closest('input, textarea, [contenteditable]')) return null;
    let block = node.closest(BLOCK) || document.body;
    // A tiny block (a <span>-like div) has no sentence: climb until there's some text around.
    while (block.parentElement && block !== document.body && collapse(block.textContent).trim().length < picked.length + 20) block = block.parentElement.closest(BLOCK) || document.body;
    const pre = document.createRange();
    pre.setStart(block, 0);
    pre.setEnd(range.startContainer, range.startOffset);
    const full = collapse(block.textContent);
    const lead = full.length - full.trimStart().length;
    let text = full.trim();
    let start = Math.max(0, collapse(pre.toString()).length - lead);
    // the picked text should start here; if whitespace collapsing drifted, find it nearby
    if (text.slice(start, start + picked.length) !== picked) {
      const near = text.indexOf(picked, Math.max(0, start - 40));
      start = near >= 0 ? near : Math.max(0, text.indexOf(picked));
    }
    let end = start + picked.length;
    if (text.length > MAX) {
      const from = Math.max(0, start - MAX / 2);
      text = text.slice(from, from + MAX);
      start -= from;
      end -= from;
    }
    const video = document.querySelector('video');
    return { kind: 'text', text, selStart: start, selEnd: end, url: location.href, title: pageTitle(), t: video && !video.paused ? Math.round(video.currentTime) : undefined };
  }

  let pill = null;
  const hidePill = () => {
    pill?.remove();
    pill = null;
  };
  document.addEventListener('mouseup', (e) => {
    if (e.composedPath().includes(host)) return;
    setTimeout(() => {
      hidePill();
      const item = selectionItem();
      if (!item || item.text.slice(item.selStart, item.selEnd).split(' ').length > 8) return;
      const rect = window.getSelection().getRangeAt(0).getBoundingClientRect();
      mount();
      pill = el('button', 'pill', '+ Palabrista');
      pill.style.left = `${Math.min(window.innerWidth - 130, Math.max(8, rect.left + rect.width / 2 - 55))}px`;
      pill.style.top = `${rect.bottom + 8 > window.innerHeight - 40 ? rect.top - 42 : rect.bottom + 8}px`;
      pill.addEventListener('mousedown', (ev) => ev.preventDefault()); // keep the selection
      pill.addEventListener('click', () => {
        hidePill();
        deliver(item);
      });
      root.append(pill);
    }, 10);
  });
  document.addEventListener('scroll', hidePill, { passive: true });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && (hidePill(), closePicker()));

  /* ── 2. caption on screen ───────────────────────────────────────────────────────────── */

  const CAPTIONS = [
    '.ytp-caption-window-container .ytp-caption-segment', // YouTube
    '.player-timedtext-text-container span', // Netflix
    '[data-testid="CueBoxContainer"]', // Disney+, Max
    '.atvwebplayersdk-captions-text', // Prime Video
  ];
  function captionNow() {
    for (const sel of CAPTIONS) {
      const parts = [...document.querySelectorAll(sel)].map((n) => n.textContent.trim()).filter(Boolean);
      if (parts.length) {
        const deduped = parts.filter((p, i) => i === 0 || p !== parts[i - 1]);
        return collapse(deduped.join(' ')).trim();
      }
    }
    // a page with a <track> on its video
    const v = document.querySelector('video');
    const track = v && [...v.textTracks].find((t) => t.mode === 'showing');
    const cues = track?.activeCues ? [...track.activeCues].map((c) => c.text.replace(/<[^>]+>/g, '')) : [];
    return cues.length ? collapse(cues.join(' ')).trim() : '';
  }

  // Remember the last few lines, so a saved word keeps the line before it.
  const history = [];
  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      history.length = 0;
    }
    if (!document.querySelector('video')) return;
    const line = captionNow();
    if (line && line !== history[history.length - 1]) {
      history.push(line);
      if (history.length > 6) history.shift();
    }
  }, 400);

  let picker = null;
  function closePicker() {
    picker?.remove();
    picker = null;
  }

  function showPicker() {
    const video = document.querySelector('video');
    const line = captionNow() || history[history.length - 1] || '';
    const re = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*/gu;
    const matches = line ? [...line.matchAll(re)] : [];
    const hasWords = matches.length > 0;
    const t = video ? video.currentTime : null;
    video?.pause();
    mount();
    closePicker();
    picker = el('div', 'picker');
    const head = el('div', 't');
    head.append(el('span', null, hasWords ? 'Pick the word or words to save' : 'No caption on screen: type what you heard'), el('span', null, t != null ? fmt(t) : ''));
    picker.append(head);
    let a = null;
    let b = null;
    const words = [];
    const saveBtn = el('button', 'save', 'Save to inbox');
    const typed = el('input');
    typed.placeholder = 'What you heard';
    if (hasWords) {
      const box = el('div', 'words');
      for (const m of matches) {
        const w = el('button', 'w', m[0]);
        const idx = words.length;
        words.push({ start: m.index, end: m.index + m[0].length, node: w });
        w.addEventListener('click', (e) => {
          if (e.shiftKey && a != null) b = idx;
          else if (a === idx && b === idx) a = b = null;
          else if (a != null && b === a && Math.abs(idx - a) === 1) b = idx; // tap a neighbor: grow
          else a = b = idx;
          words.forEach((x, k) => x.node.classList.toggle('on', a != null && k >= Math.min(a, b) && k <= Math.max(a, b)));
          saveBtn.disabled = a == null;
        });
        box.append(w);
      }
      picker.append(box);
      saveBtn.disabled = true;
    } else picker.append(typed);
    const close = el('button', 'x', 'Cancel');
    close.addEventListener('click', () => {
      closePicker();
      video?.play();
    });
    saveBtn.addEventListener('click', () => {
      const before = history.filter((x) => x !== line).slice(-1)[0] || '';
      if (hasWords) {
        const lo = words[Math.min(a, b)];
        const hi = words[Math.max(a, b)];
        deliver({ kind: 'caption', line, before, selStart: lo.start, selEnd: hi.end, t: t != null ? Math.round(t * 10) / 10 : null, url: cleanUrl(), title: pageTitle() });
      } else if (typed.value.trim()) {
        deliver({ heard: typed.value.trim(), t: t != null ? Math.round(t) : null, url: cleanUrl(), title: pageTitle() });
      } else return;
      closePicker();
      video?.play();
    });
    const row = el('div', 'row');
    row.append(saveBtn, close);
    picker.append(row);
    root.append(picker);
    if (!hasWords) typed.focus();
  }

  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const cleanUrl = () => {
    const u = new URL(location.href);
    for (const k of ['t', 'start', 'si', 'pp', 'feature']) u.searchParams.delete(k);
    return u.toString();
  };

  const hasMedia = () => !!document.querySelector('video') || !!captionNow() || history.length > 0;
  let pendingTopPicker = null;
  if (window === window.top) {
    window.addEventListener('message', (e) => {
      if (e.data?.type === 'palabrista-frame-handled' && pendingTopPicker) {
        clearTimeout(pendingTopPicker);
        pendingTopPicker = null;
      }
    });
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'save-caption') {
      if (window !== window.top) {
        if (!hasMedia()) return;
        try { window.top.postMessage({ type: 'palabrista-frame-handled' }, '*'); } catch {}
        showPicker();
      } else if (hasMedia()) {
        showPicker();
      } else {
        clearTimeout(pendingTopPicker);
        pendingTopPicker = setTimeout(() => { pendingTopPicker = null; showPicker(); }, 50);
      }
    }
    if (msg.type === 'save-selection') {
      const item = selectionItem();
      if (item) deliver(item);
    }
  });
})();
