// Measures active time for the time log: counts 5-second ticks while the page is visible and
// `active()` says so (by default: she touched, typed or scrolled in the last minute).

const TICK = 5000;
let lastInput = Date.now();
for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, () => (lastInput = Date.now()), { passive: true, capture: true });
export const recentlyActive = () => Date.now() - lastInput < 60_000;

/** Start counting. `stop()` returns the seconds counted and ends it. */
export function activeTimer(active = recentlyActive) {
  let seconds = 0;
  const id = setInterval(() => {
    if (document.visibilityState === 'visible' && active()) seconds += TICK / 1000;
  }, TICK);
  return {
    take: () => { const s = seconds; seconds = 0; return s; },
    stop: () => { clearInterval(id); return seconds; },
  };
}
