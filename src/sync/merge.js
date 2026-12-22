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

// A word's meaning and its provenance (`meaning`, `meaningFrom`, `meaningRev`) are one unit:
// a meaning she (or her AI assistant) wrote always beats a list-provided one, and between two
// list-provided meanings the newer list revision wins so two app versions never ping-pong.
function meaningUnit(w) {
  if (!isObj(w)) return null;
  return {
    meaning: w.meaning ?? '',
    meaningFrom: w.meaningFrom,
    meaningRev: w.meaningRev,
  };
}
const hasMeaning = (u) => !!String(u?.meaning || '').trim();
const isListUnit = (u) => !!u && u.meaningFrom === 'list';
const isUserUnit = (u) => !!u && (u.meaningFrom === 'user' || (hasMeaning(u) && !isListUnit(u)));

function mergeMeaning(base, local, remote, preferLocal) {
  const bu = meaningUnit(base);
  const lu = meaningUnit(local);
  const ru = meaningUnit(remote);
  if (same(lu, ru)) return lu;
  if (bu && same(lu, bu)) return ru;
  if (bu && same(ru, bu)) return lu;
  // Both sides changed (or no common base): a non-list meaning always beats a list one.
  if (isUserUnit(lu) && !isUserUnit(ru)) return lu;
  if (isUserUnit(ru) && !isUserUnit(lu)) return ru;
  // Both are list meanings: higher list revision wins monotonically.
  if (isListUnit(lu) && isListUnit(ru)) {
    const lr = Number(lu.meaningRev) || 0;
    const rr = Number(ru.meaningRev) || 0;
    if (lr !== rr) return lr > rr ? lu : ru;
  }
  if (!bu) {
    if (hasMeaning(lu) && !hasMeaning(ru)) return lu;
    if (hasMeaning(ru) && !hasMeaning(lu)) return ru;
  }
  return preferLocal ? lu : ru;
}

export function mergeRecord(key, base, local, remote, preferLocal) {
  const kind = kindOf(key);
  if (kind === 'transcript') return preferLocal ? local : remote; // a whole text: the newer one
  const out = merge3(base ?? undefined, local, remote, preferLocal);
  if (kind === 'card' && isObj(out)) out.fsrs = laterSchedule(local?.fsrs, remote?.fsrs);
  if (kind === 'word' && isObj(out) && (isObj(local) || isObj(remote))) {
    const hadMeaningField = (isObj(local) && 'meaning' in local) || (isObj(remote) && 'meaning' in remote);
    if (hadMeaningField) {
      const m = mergeMeaning(base, local, remote, preferLocal);
      if (m) {
        out.meaning = m.meaning;
        if (m.meaningFrom === undefined) delete out.meaningFrom;
        else out.meaningFrom = m.meaningFrom;
        if (m.meaningFrom !== 'list' || m.meaningRev === undefined) delete out.meaningRev;
        else out.meaningRev = m.meaningRev;
      }
    }
  }
  return out;
}
