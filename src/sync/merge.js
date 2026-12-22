// Three-way merges for when two devices both changed the same record before syncing
// (adapted from ExecutiveFunction's sync/merge.js). `base` is the version both last agreed on
// (undefined if never), `preferLocal` breaks ties: the newer edit wins.

import { kindOf } from '../data/keys.js';

const isObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Plain objects merge key by key; anything else (numbers, strings, arrays) is one value. */
export function merge3(base, local, remote, preferLocal) {
  if (same(local, remote)) return local;
  // Nothing agreed on yet and one side never set it: keep the side that did.
  // Explicit `null` clears are intentional values and must not be treated as unset (`undefined`).
  if (base === undefined && local === undefined) return remote;
  if (base === undefined && remote === undefined) return local;
  if (base !== undefined && same(local, base)) return remote;
  if (base !== undefined && same(remote, base)) return local;
  if (isObj(local) && isObj(remote)) {
    const out = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const v = merge3(isObj(base) ? base[k] : undefined, local[k], remote[k], preferLocal);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return preferLocal ? local : remote;
}

// A card's schedule is one unit: mixing fields from two reviews would make a schedule neither
// device computed. The one from the later review wins (then the one with more reviews).
function laterSchedule(a, b) {
  if (!a) return b;
  if (!b) return a;
  if ((a.last || 0) !== (b.last || 0)) return (a.last || 0) > (b.last || 0) ? a : b;
  return (a.reps || 0) >= (b.reps || 0) ? a : b;
}

export function mergeRecord(key, base, local, remote, preferLocal) {
  const kind = kindOf(key);
  if (kind === 'transcript') return preferLocal ? local : remote; // a whole text: the newer one
  const out = merge3(base ?? undefined, local, remote, preferLocal);
  if (kind === 'card' && isObj(out)) out.fsrs = laterSchedule(local?.fsrs, remote?.fsrs);
  return out;
}
