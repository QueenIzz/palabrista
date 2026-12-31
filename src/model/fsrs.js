// Spaced review: FSRS-5 (the scheduler modern Anki uses) with its published default weights,
// aiming for 85% recall. Pure: a card's schedule is a small object, `schedule` returns the
// four possible next states and `review` picks one.
//
// Card schedule: { state: 'new'|'learning'|'review'|'relearning', due, stability, difficulty,
//                  reps, lapses, last }   (due / last are epoch ms)
// Grades: 1 Again, 2 Hard, 3 Good, 4 Easy.
//
// New and lapsed cards get short same-day steps (Again 1 min, Hard 6 min, relearn 10 min);
// Good or Easy on a new card goes straight to days.

export const W = [0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621];
const DECAY = -0.5;
const FACTOR = 19 / 81; // with DECAY, makes retrievability 0.9 when elapsed time = stability
export const RETENTION = 0.85;
const MAX_DAYS = 36500;
const MIN = 60_000;
const DAY = 86_400_000;

const clampD = (d) => Math.min(10, Math.max(1, d));
const initS = (g) => Math.max(0.1, W[g - 1]);
const initD = (g) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);

/** Chance of recalling it now (0..1), given days since the last review and stability. */
export const forgetting = (days, s) => Math.pow(1 + (FACTOR * days) / s, DECAY);

export function retrievability(card, now) {
  if (!card.last || !card.stability) return 0;
  return forgetting(Math.max(0, (now - card.last) / DAY), card.stability);
}

/** Days until recall drops to RETENTION. */
export function intervalDays(s) {
  const days = (s / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1);
  return Math.min(MAX_DAYS, Math.max(1, Math.round(days)));
}

function nextD(d, g) {
  const delta = -W[6] * (g - 3);
  const damped = d + (delta * (10 - d)) / 9;
  return clampD(W[7] * initD(4) + (1 - W[7]) * damped);
}

function recallS(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1;
  const easy = g === 4 ? W[16] : 1;
  return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
}

function forgetS(d, s, r) {
  const f = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
  return Math.min(f, s);
}

// A review on the same day as the last one (learning steps) moves stability a little.
const shortS = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18]));

export const newSchedule = (now) => ({ state: 'new', due: now, stability: 0, difficulty: 0, reps: 0, lapses: 0, last: null });

/** All four outcomes: { 1: schedule, 2: …, 3: …, 4: … }. */
export function schedule(card, now) {
  const out = {};
  const days = card.last ? Math.max(0, (now - card.last) / DAY) : 0;
  const base = { reps: card.reps + 1, last: now };

  if (card.state === 'new') {
    for (const g of [1, 2, 3, 4]) {
      const s = initS(g);
      const d = initD(g);
      out[g] = g <= 2
        ? { ...base, lapses: card.lapses, state: 'learning', stability: s, difficulty: d, due: now + (g === 1 ? 1 : 6) * MIN }
        : { ...base, lapses: card.lapses, state: 'review', stability: s, difficulty: d, due: now + intervalDays(s) * DAY };
    }
  } else if (card.state === 'learning' || card.state === 'relearning' || days < 1) {
    // Same-day steps (and a review card looked at again the same day).
    const s0 = Math.max(0.1, card.stability || 0.1);
    const r0 = forgetting(days, s0);
    for (const g of [1, 2, 3, 4]) {
      const s = Math.max(0.1, shortS(s0, g));
      const d = nextD(card.difficulty, g);
      if (g <= 2 && card.state !== 'review') {
        const mins = card.state === 'relearning' ? (g === 1 ? 5 : 10) : (g === 1 ? 1 : 6);
        out[g] = { ...base, lapses: card.lapses, state: card.state, stability: s, difficulty: d, due: now + mins * MIN };
      } else if (g === 1) {
        out[g] = { ...base, lapses: card.lapses + 1, state: 'relearning', stability: Math.max(0.1, forgetS(card.difficulty, s0, r0)), difficulty: d, due: now + 10 * MIN };
      } else {
        out[g] = { ...base, lapses: card.lapses, state: 'review', stability: s, difficulty: d, due: now + intervalDays(s) * DAY };
      }
    }
  } else {
    const s0 = Math.max(0.1, card.stability || 0.1);
    const r = forgetting(days, s0);
    for (const g of [1, 2, 3, 4]) {
      const d = nextD(card.difficulty, g);
      if (g === 1) {
        out[g] = { ...base, lapses: card.lapses + 1, state: 'relearning', stability: Math.max(0.1, forgetS(card.difficulty, s0, r)), difficulty: d, due: now + 10 * MIN };
      } else {
        const s = Math.max(0.1, recallS(card.difficulty, s0, r, g));
        out[g] = { ...base, lapses: card.lapses, state: 'review', stability: s, difficulty: d, due: now + intervalDays(s) * DAY };
      }
    }
  }
  return order(out, now);
}

// Keep the buttons in order: Hard never later than Good, Easy at least a day past Good.
function order(out, now) {
  const days = (g) => Math.round((out[g].due - now) / DAY);
  if (out[2].state === 'review' && out[3].state === 'review' && days(2) > days(3)) out[2].due = out[3].due;
  if (out[3].state === 'review' && out[4].state === 'review' && days(4) <= days(3)) out[4].due = out[3].due + DAY;
  return out;
}

export const review = (card, grade, now) => schedule(card, now)[grade];

/** Button labels: "< 1 min", "6 min", "3 days", "2 wks", "4 mo". */
export function whenLabel(due, now) {
  const m = Math.round((due - now) / MIN);
  if (m < 1) return '< 1 min';
  if (m < 60) return `${m} min`;
  const d = Math.round((due - now) / DAY);
  if (d < 1) return `${Math.round(m / 60)} h`;
  if (d === 1) return '1 day';
  if (d < 14) return `${d} days`;
  if (d < 60) return `${Math.round(d / 7)} wks`;
  if (d < 365) return `${Math.round(d / 30)} mo`;
  return `${(d / 365).toFixed(1).replace(/\.0$/, '')} yr`;
}
