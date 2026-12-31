// Which podcast each search result is from. Spotify's search leaves it out, so every episode takes a
// request of its own: a couple at a time, none she no longer needs, and none after Spotify asks for a break.
// No DOM: views/podcastPicker.js draws what's found.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BREAK_SEC = { rate_limited: 60, quota_exceeded: 600 }; // when Spotify doesn't say how long

/** `ask(id)` gives an episode. Answers are kept, so nothing is asked twice. */
export function createEpisodeLookup(ask, { atOnce = 2, gapMs = 150, now = Date.now } = {}) {
  const known = new Map();
  const flying = new Map();
  const failed = new Set(); // not asked again by itself
  let restUntil = 0;
  let running = Promise.resolve();

  /** The episode: known, already on its way, or asked for now (she tapped + Add). */
  function get(id) {
    if (known.has(id)) return Promise.resolve(known.get(id));
    if (!flying.has(id)) {
      flying.set(id, Promise.resolve().then(() => ask(id)).then((item) => {
        if (item) known.set(id, item);
        return item;
      }, (e) => {
        failed.add(id);
        if (BREAK_SEC[e?.code]) restUntil = now() + (e.retryAfterSec || BREAK_SEC[e.code]) * 1000;
        throw e;
      }).finally(() => flying.delete(id)));
    }
    return flying.get(id);
  }

  return {
    get,
    peek: (id) => known.get(id) || null,
    /** Look these up quietly, one list after another, while `live()`. `onEach` after every one found. */
    fill(ids, { live = () => true, onEach } = {}) {
      const queue = [...ids];
      const work = async () => {
        while (queue.length && live() && now() >= restUntil) {
          const id = queue.shift();
          if (known.has(id) || failed.has(id)) continue;
          const item = await get(id).catch(() => null);
          if (item && live()) onEach?.(item);
          if (queue.length) await sleep(gapMs);
        }
      };
      running = running.then(() => Promise.all(Array.from({ length: atOnce }, work)));
      return running;
    },
  };
}
