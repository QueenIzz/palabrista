// Measures active time for the time log: counts 5-second ticks while the page is visible and
// `active()` says so (by default: she touched, typed or scrolled in the last minute). What's
// counted is saved as it goes (every minute, and when the page is hidden or closed), so closing
// the tab or locking the phone loses nothing; the leftover seconds carry over to the next save.

const TICK = 5000;
let lastInput = Date.now();
for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']) addEventListener(ev, () => (lastInput = Date.now()), { passive: true, capture: true });
/** She touched, typed or scrolled in the last `ms` (a minute by default; 5 where she reads or writes). */
export const activeWithin = (ms = 60_000) => () => Date.now() - lastInput < ms;
export const recentlyActive = activeWithin(60_000);

/** Leftover seconds between saves, kept across reloads. */
const CARRY_KEY = 'palabrista.timeCarry';
const readCarry = () => { try { return JSON.parse(localStorage.getItem(CARRY_KEY)) || {}; } catch { return {}; } };
export const timeCarry = {
  get: (k) => readCarry()[k] || 0,
  set: (k, v) => { try { const c = readCarry(); if (v > 0) c[k] = v; else delete c[k]; localStorage.setItem(CARRY_KEY, JSON.stringify(c)); } catch {} },
};

/**
 * Start counting. `save(seconds)` is called every minute, when the page is hidden or closed, and
 * on `stop()`; it returns false to keep the seconds for later (say, before it knows the language).
 */
export function activeTimer(active = recentlyActive, save = null) {
  let seconds = 0;
  const flush = () => { if (save && seconds > 0 && save(seconds) !== false) seconds = 0; };
  let sinceSave = 0;
  const id = setInterval(() => {
    if (document.visibilityState === 'visible' && active()) seconds += TICK / 1000;
    if ((sinceSave += TICK) >= 60_000) { sinceSave = 0; flush(); }
  }, TICK);
  const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
  if (save) { document.addEventListener('visibilitychange', onHide); addEventListener('pagehide', flush); }
  return {
    take: () => { const s = seconds; seconds = 0; return s; },
    stop: () => {
      clearInterval(id);
      if (save) { document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', flush); flush(); }
      return seconds;
    },
  };
}

/**
 * The Start timer on a Library item that isn't a YouTube video (a show on the TV, a book, a
 * podcast): its start time is saved, so it keeps counting with the phone locked or the tab
 * closed, and survives a reload. One runs at a time.
 */
const SRC_KEY = 'palabrista.sourceTimer';
export function sourceTimer() { try { return JSON.parse(localStorage.getItem(SRC_KEY)) || null; } catch { return null; } }
export function startSourceTimer(t) { try { localStorage.setItem(SRC_KEY, JSON.stringify({ ...t, startedAt: Date.now() })); } catch {} }
/** Stops it and returns { ...timer, seconds } (seconds capped at 6 hours, in case it was forgotten). */
export function stopSourceTimer() {
  const t = sourceTimer();
  try { localStorage.removeItem(SRC_KEY); } catch {}
  return t && { ...t, seconds: Math.min(6 * 3600, Math.max(0, (Date.now() - t.startedAt) / 1000)) };
}
