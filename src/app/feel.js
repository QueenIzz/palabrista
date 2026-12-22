// Tactile micro-feedback: whisper-quiet Web Audio acoustic sounds (paper flick, warm marimba,
// soft wood tap) + subtle mobile haptics. Zero audio files; respects Settings → Study → Tactile
// sounds & haptics, skips over active TTS speech, and honors prefers-reduced-motion.

const PENTATONIC = [392.0, 440.0, 493.88, 587.33, 659.25]; // G4 A4 B4 D5 E5

let ctx = null;

/** Pentatonic pitch for consecutive Good/Easy reviews — gently climbs, caps softly at E5. */
export function pentatonicHz(streak = 0) {
  const i = Math.max(0, Math.min(PENTATONIC.length - 1, Math.floor(Number(streak) || 0)));
  return PENTATONIC[i];
}

/** Whether tactile sounds are enabled in settings (on by default). Accepts store or settings obj. */
export function soundsEnabled(storeOrSettings) {
  const s = typeof storeOrSettings?.get === 'function' ? storeOrSettings.get('settings') : storeOrSettings;
  return s?.sounds !== false;
}

/** True when the OS requests reduced motion (safe in non-browser environments). */
export function isReducedMotion() {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function audioCtx() {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function canPlay(storeOrSettings) {
  if (!soundsEnabled(storeOrSettings)) return false;
  try {
    if (typeof speechSynthesis !== 'undefined' && speechSynthesis.speaking) return false;
  } catch {}
  return true;
}

function buzz(pattern) {
  if (isReducedMotion()) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch {}
}

function tone(ac, { freq, toFreq, type = 'sine', gain = 0.04, start = 0, attack = 0.004, decay = 0.11 }) {
  const now = ac.currentTime + start;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (toFreq) osc.frequency.exponentialRampToValueAtTime(toFreq, now + decay);
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
  osc.connect(g).connect(ac.destination);
  osc.start(now);
  osc.stop(now + decay + 0.02);
}

function paperNoise(ac, { gain = 0.032, duration = 0.045, centerHz = 1800 }) {
  const len = Math.max(1, Math.floor(ac.sampleRate * duration));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = centerHz;
  filter.Q.value = 1.4;
  const g = ac.createGain();
  const now = ac.currentTime;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  src.connect(filter).connect(g).connect(ac.destination);
  src.start(now);
}

/** Ultra-soft matte wood click for chips, toggles, and peeks. */
export function tap(store) {
  buzz(6);
  if (!canPlay(store)) return;
  try {
    const ac = audioCtx();
    if (!ac) return;
    tone(ac, { freq: 520, toFreq: 260, type: 'sine', gain: 0.026, attack: 0.002, decay: 0.028 });
  } catch {}
}

/** Crisp, whisper-soft paper flick for card reveals and Undo fly-back. */
export function flip(store) {
  buzz(8);
  if (!canPlay(store)) return;
  try {
    const ac = audioCtx();
    if (!ac) return;
    paperNoise(ac, { gain: 0.034, duration: 0.048, centerHz: 1850 });
    tone(ac, { freq: 340, toFreq: 220, type: 'sine', gain: 0.016, attack: 0.002, decay: 0.035 });
  } catch {}
}

/** Organic grade feedback: 1=Again (low wood tuck), 2=Hard (neutral tap), 3=Good (marimba), 4=Easy (warm fifth). */
export function grade(store, g, streak = 0) {
  buzz(g === 1 ? 12 : g >= 3 ? 9 : 7);
  if (!canPlay(store)) return;
  try {
    const ac = audioCtx();
    if (!ac) return;
    if (g === 1) {
      tone(ac, { freq: 160, toFreq: 112, type: 'sine', gain: 0.044, attack: 0.004, decay: 0.105 });
    } else if (g === 2) {
      tone(ac, { freq: 310, toFreq: 280, type: 'triangle', gain: 0.03, attack: 0.003, decay: 0.085 });
    } else if (g === 3) {
      const f = pentatonicHz(streak);
      tone(ac, { freq: f, type: 'sine', gain: 0.042, attack: 0.004, decay: 0.14 });
      tone(ac, { freq: f * 2, type: 'sine', gain: 0.012, attack: 0.004, decay: 0.07 });
    } else {
      const f = pentatonicHz(streak);
      tone(ac, { freq: f, type: 'sine', gain: 0.038, attack: 0.004, decay: 0.15 });
      tone(ac, { freq: f * 1.498, type: 'sine', gain: 0.03, start: 0.028, attack: 0.004, decay: 0.16 });
    }
  } catch {}
}

/** Crisp ascending two-micro-note pop for Today ticks, saved words, and Diario hits. */
export function check(store) {
  buzz(10);
  if (!canPlay(store)) return;
  try {
    const ac = audioCtx();
    if (!ac) return;
    tone(ac, { freq: 440, type: 'sine', gain: 0.034, attack: 0.003, decay: 0.075 });
    tone(ac, { freq: 587.33, type: 'sine', gain: 0.036, start: 0.045, attack: 0.003, decay: 0.12 });
  } catch {}
}

/** Warm rising two-note bloom when a word or pattern levels up to a higher stage. */
export function stageUp(store) {
  buzz([10, 35, 14]);
  if (!canPlay(store)) return;
  try {
    const ac = audioCtx();
    if (!ac) return;
    tone(ac, { freq: 523.25, type: 'sine', gain: 0.04, attack: 0.005, decay: 0.18 });
    tone(ac, { freq: 659.25, type: 'sine', gain: 0.042, start: 0.075, attack: 0.005, decay: 0.24 });
  } catch {}
}

/** Calm major-9th resolving marimba chord for Review done, Today all-done, or Capsule sealed. */
export function complete(store) {
  buzz([12, 40, 16]);
  if (!canPlay(store)) return;
  try {
    const ac = audioCtx();
    if (!ac) return;
    [392.0, 493.88, 587.33, 659.25].forEach((freq, i) => {
      tone(ac, { freq, type: 'sine', gain: 0.036, start: i * 0.068, attack: 0.005, decay: 0.28 });
    });
  } catch {}
}

/** Smoothly counts a number up inside `el` (respects prefers-reduced-motion). */
export function animateCount(el, target, { suffix = '', duration = 420 } = {}) {
  const end = Math.max(0, Math.round(Number(target) || 0));
  if (!el || isReducedMotion() || end <= 1 || typeof requestAnimationFrame !== 'function') {
    if (el) el.textContent = `${end}${suffix}`;
    return;
  }
  const t0 = performance.now();
  const step = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = `${Math.round(end * eased)}${suffix}`;
    if (p < 1) requestAnimationFrame(step);
  };
  el.textContent = `0${suffix}`;
  requestAnimationFrame(step);
}
