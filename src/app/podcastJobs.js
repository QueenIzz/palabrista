// Gets a podcast episode's audio and transcript in the background: finds it in the podcast's feed, uses
// the transcript published there, or has one made from the audio. One job per Library item, kept here
// rather than in the screen, so leaving, coming back or a sync redraw never asks twice.
// No DOM: the screen (views/library.js) watches the jobs and draws them.

import { isPodcastEpisode, knowsEpisode, problemCode, problemText, resolveRequest, rssOf, transcriptFromRss } from '../model/podcast.js';

const FUNCTION = 'palabrista-media';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A job: { sid, url, user, phase, message?, errorCode?, retry?, candidates?, triedAuto }.
 * phase: 'resolving' | 'transcribing' | 'choose' (she picks from `candidates`) | 'failed' | 'done'.
 *   onReady(sid)               a transcript arrived where there was none
 *   onReplaced(app, sid, old, next) a new one took the place of `old`
 *   onProblem(message)         it failed while a transcript is on screen (otherwise the job says so)
 *   lookUp(app, src)           an episode saved without its name: { title, showTitle?, … } or null
 */
export function createPodcastJobs({ onReady, onReplaced, onProblem, lookUp, pollMs = 10_000, giveUpMs = 160_000, droppedAfterMs = 5_000 } = {}) {
  const jobs = new Map();
  const watchers = new Set();
  const tell = (sid) => watchers.forEach((f) => f(sid));
  const userId = (app) => app.cloud?.user?.()?.id ?? null;
  const busy = (job) => job?.phase === 'resolving' || job?.phase === 'transcribing';

  /** This item's job, unless it was for another link or another account. */
  const get = (app, src) => {
    const job = src && jobs.get(src.id);
    return job && job.url === (src.url || '') && job.user === userId(app) ? job : null;
  };

  /** Start, unless this item's job is already running. mode: 'auto' | 'pick' (with `candidate`) | 'refind' | 'again'. */
  function start(app, l, src, { mode = 'auto', candidate = null } = {}) {
    const old = get(app, src);
    if (busy(old)) return old.promise;
    const job = { sid: src.id, url: src.url || '', user: userId(app), triedAuto: true, phase: mode === 'again' ? 'transcribing' : 'resolving' };
    jobs.set(job.sid, job);
    job.promise = work(app, l, job, { mode, candidate }).catch((e) => fail(app, job, problemCode(e)));
    tell(job.sid);
    return job.promise;
  }

  /** Stop caring about this item's job: whatever it was doing changes nothing here any more. */
  function cancel(sid) {
    const job = jobs.get(sid);
    if (!job) return;
    jobs.set(sid, { sid, url: job.url, user: job.user, triedAuto: true, phase: 'done' });
    tell(sid);
  }

  const source = (app, job) => app.store.get(`source:${job.sid}`);
  const transcript = (app, job) => app.store.get(`transcript:${job.sid}`);
  const live = (app, job) => get(app, source(app, job)) === job;
  const set = (app, job, patch) => {
    if (!live(app, job)) return;
    Object.assign(job, patch);
    tell(job.sid);
  };
  const fail = (app, job, code) => {
    if (!live(app, job)) return;
    const { message, retry } = problemText(code);
    if (transcript(app, job)?.segments?.length) {
      set(app, job, { phase: 'done' });
      onProblem?.(message);
    } else set(app, job, { phase: 'failed', errorCode: code, message, retry });
  };

  async function work(app, l, job, { mode, candidate }) {
    const { store, cloud } = app;
    // Her account may already have a transcript this device hasn't seen, and the function reads the
    // item's saved state: agree with the server first.
    await cloud.syncNow();
    if (!live(app, job)) return;
    if (['offline', 'error'].includes(cloud.status?.state)) return fail(app, job, 'network');
    if (mode === 'again') return transcribe(app, l, job, { replace: true });
    if (mode !== 'refind' && transcript(app, job)?.segments?.length) return set(app, job, { phase: 'done' });
    if (mode === 'auto' && knowsEpisode(source(app, job))) return transcribe(app, l, job);

    if (!candidate && /^(https?|spotify):/i.test(source(app, job).title || 'https:')) {
      const about = await lookUp?.(app, source(app, job));
      if (!live(app, job)) return;
      if (!about?.title) return fail(app, job, 'no_title');
      const more = Object.fromEntries(['title', 'showTitle', 'artwork', 'durationSec'].filter((k) => about[k]).map((k) => [k, about[k]]));
      store.update(`source:${job.sid}`, (s) => ({ ...s, ...more }));
    }
    const res = await cloud.client.invoke(FUNCTION, resolveRequest(source(app, job), candidate), { timeoutMs: 45_000 });
    if (!live(app, job)) return;
    const candidates = res?.candidates?.length ? res.candidates : res?.match ? [{ ...res.match, feedUrl: res.feedUrl }] : [];
    // She asked to look again because the one we had was wrong, so she picks.
    if (mode === 'refind' || !res?.match) {
      if (!candidates.length) return fail(app, job, 'no_match');
      return set(app, job, { phase: 'choose', candidates, message: 'We found a few matching episodes — pick the right one to load its transcript.' });
    }
    // A transcript turned up meanwhile: she pasted one, or took back changing the episode (then its audio stays too).
    const has = !!transcript(app, job)?.segments?.length;
    if (!has || mode === 'auto') store.update(`source:${job.sid}`, (s) => ({ ...s, rss: rssOf(res.match, res.feedUrl) }));
    if (has) return set(app, job, { phase: 'done' });
    const published = transcriptFromRss(res, { sourceId: job.sid });
    if (published) {
      store.put(`transcript:${job.sid}`, published);
      set(app, job, { phase: 'done' });
      return onReady?.(job.sid);
    }
    if (!source(app, job).rss.audioUrl || !res.match.guid) return fail(app, job, 'no_audio');
    return transcribe(app, l, job);
  }

  /**
   * Have the transcript made from the audio. The function saves it to her account even if this request
   * drops (a locked phone), so syncing every few seconds also brings it, and a dropped request keeps
   * waiting instead of asking, and paying, twice.
   */
  async function transcribe(app, l, job, { replace = false } = {}) {
    const { cloud } = app;
    set(app, job, { phase: 'transcribing' });
    await cloud.syncNow();
    if (!live(app, job)) return;
    const old = transcript(app, job);
    if (old?.segments?.length && !replace) return set(app, job, { phase: 'done' });
    const { feedUrl, guid } = source(app, job).rss || {};
    const arrived = () => {
      const tr = transcript(app, job);
      return !!tr?.segments?.length && tr.addedAt !== old?.addedAt;
    };
    const began = Date.now();
    let timer;
    const landed = new Promise((resolve) => {
      timer = setInterval(async () => {
        await cloud.syncNow();
        if (arrived() || !live(app, job)) resolve();
      }, pollMs);
    });
    let code = null;
    try {
      await Promise.race([landed, cloud.client.invoke(FUNCTION, { action: 'transcribe', sourceId: job.sid, feedUrl, guid, lang: l.code || 'es', ...(replace ? { replace: true } : {}) }, { timeoutMs: 150_000 })]);
    } catch (e) {
      code = problemCode(e);
      if (!e?.status && Date.now() - began >= droppedAfterMs) {
        await cloud.syncNow();
        while (live(app, job) && !arrived() && Date.now() - began < giveUpMs) await sleep(Math.min(pollMs, 1000));
      }
    } finally {
      clearInterval(timer);
    }
    if (!live(app, job)) return;
    if (!arrived()) await cloud.syncNow();
    if (!live(app, job)) return;
    if (!arrived()) return fail(app, job, code || 'network');
    set(app, job, { phase: 'done' });
    if (old?.segments?.length) onReplaced?.(app, job.sid, old, transcript(app, job));
    else onReady?.(job.sid);
  }

  return {
    get,
    busy,
    start,
    cancel,
    watch: (f) => { watchers.add(f); return () => watchers.delete(f); },
    /** Opening an episode with no transcript gets one, once, unless she removed it herself. */
    auto(app, l, src) {
      if (!isPodcastEpisode(src) || src.autoTranscript === false || !userId(app)) return;
      if (get(app, src)?.triedAuto || app.store.get(`transcript:${src.id}`)?.segments?.length) return;
      start(app, l, src);
    },
  };
}
