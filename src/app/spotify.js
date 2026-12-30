// Spotify's embed through its iFrame API, with the same controls as the YouTube player. Spotify only
// reports where it is now and then, so a clock fills in the time between reports. Loads the API once,
// on first use.

let apiReady = null;

function loadApi() {
  apiReady ||= new Promise((resolve, reject) => {
    const prev = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (api) => {
      prev?.(api);
      resolve(api);
    };
    const s = document.createElement('script');
    s.src = 'https://open.spotify.com/embed/iframe-api/v1';
    s.async = true;
    s.onerror = () => {
      apiReady = null;
      s.remove();
      reject(new Error('Spotify could not load (offline?)'));
    };
    document.head.append(s);
  });
  return apiReady;
}

const ms = (v) => (Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Where the embed is, from its `playback_update` reports ({ position, duration } in ms, isPaused,
 * isBuffering). Between reports the time runs on by itself while playing. Every `now` is in ms.
 */
export function createSpotifyClock() {
  const s = { positionMs: 0, durationMs: 0, isPaused: true, isBuffering: false, updatedAt: 0 };
  const running = () => !s.isPaused && !s.isBuffering;
  const currentMs = (now) => {
    const at = s.positionMs + (running() ? Math.max(0, now - s.updatedAt) : 0);
    return s.durationMs > 0 ? Math.min(at, s.durationMs) : at;
  };
  return {
    /** A new report replaces everything the clock had worked out. */
    update(data = {}, now = Date.now()) {
      s.positionMs = ms(data.position);
      s.durationMs = ms(data.duration);
      s.isPaused = !!data.isPaused;
      s.isBuffering = !!data.isBuffering;
      s.updatedAt = now;
    },
    /** We just asked for this place: count from there until Spotify reports. */
    seek(sec, now = Date.now()) {
      s.positionMs = ms(sec * 1000);
      s.updatedAt = now;
    },
    /** We just asked for a pause: hold the time here until Spotify reports. */
    pause(now = Date.now()) {
      s.positionMs = currentMs(now);
      s.isPaused = true;
      s.updatedAt = now;
    },
    currentSec: (now = Date.now()) => currentMs(now) / 1000,
    durationSec: () => s.durationMs / 1000,
    isPlaying: running,
    /** YouTube's numbers: 1 playing, 2 paused, 3 buffering. */
    state: () => (s.isPaused ? 2 : s.isBuffering ? 3 : 1),
    snapshot: () => ({ ...s }),
  };
}

/**
 * Is Spotify only playing its 30-second preview (she isn't signed in to Spotify in this browser)?
 * A song that really is that short doesn't count, when we know its length.
 */
export const isLikelyPreview = (reportedDurationSec, expectedDurationSec) => reportedDurationSec > 0
  && reportedDurationSec <= 35
  && (expectedDurationSec == null || expectedDurationSec >= 45);

/**
 * Mount Spotify's embed inside `host`. `onReady({ duration })` waits for a real length, which Spotify
 * may only send once it plays; `onPreview` fires once if it's just the preview.
 */
export function spotifyPlayer(host, playable, { start = 0, autoplay = false, onTime, onError, onReady, onPreview } = {}) {
  const box = document.createElement('div');
  // Spotify swaps the element it's given for its iframe, so it gets one inside the box we remove.
  const target = document.createElement('div');
  box.append(target);
  host.append(box);

  const clock = createSpotifyClock();
  const expectedDuration = playable.durationSec ?? null;
  let controller = null;
  let ready = false;
  let destroyed = false;
  let started = false;
  let saidReady = false;
  let saidPreview = false;
  let clip = null; // { from, to, landed, askedAt }
  let timer = null;
  const queue = [];
  const whenReady = (fn) => { if (!destroyed) { if (ready) fn(); else queue.push(fn); } };

  const stopTick = () => { clearInterval(timer); timer = null; };
  const pauseNow = () => {
    controller.pause();
    clock.pause();
    stopTick();
  };
  const report = () => {
    const t = clock.currentSec();
    // Right after the seek, Spotify can still report the old place: that mustn't end the clip.
    if (clip && !clip.landed && Date.now() - clip.askedAt > 3000) clip.landed = true;
    if (clip?.landed && clock.isPlaying() && t >= clip.to) {
      clip = null;
      pauseNow();
    }
    onTime?.(t, clock.state());
  };
  const markReady = () => {
    if (ready || destroyed) return;
    ready = true;
    queue.splice(0).forEach((f) => f());
  };
  const seekTo = (sec) => {
    const to = Math.max(0, Math.floor(sec));
    controller.seek(to);
    clock.seek(to);
  };

  const onUpdate = (e) => {
    if (destroyed) return;
    clock.update(e?.data);
    markReady();
    if (clock.isPlaying()) started = true;
    const duration = clock.durationSec();
    if (clip && !clip.landed) {
      const at = clock.currentSec();
      if (at >= clip.from - 1 && at < clip.to) clip.landed = true;
    }
    if (duration > 0 && !saidReady) {
      saidReady = true;
      onReady?.({ duration });
    }
    if (!destroyed && !saidPreview && isLikelyPreview(duration, expectedDuration)) {
      saidPreview = true;
      onPreview?.({ duration, expectedDuration, isPreview: true });
    }
    if (destroyed) return; // a callback may have swapped the player
    report();
    if (destroyed) return;
    if (!clock.isPlaying()) stopTick();
    else timer ??= setInterval(report, 250);
  };

  // First in the queue, so a seek asked for before it's ready still wins.
  if (start > 0) queue.push(() => seekTo(start));
  if (autoplay) queue.push(() => controller.play());

  loadApi().then((api) => {
    if (destroyed) return;
    api.createController(target, { uri: playable.uri, width: '100%', height: 152 }, (c) => {
      if (destroyed) { try { c.destroy?.(); } catch { /* already gone */ } return; }
      controller = c;
      c.addListener('ready', markReady);
      c.addListener('playback_update', onUpdate);
    });
  }).catch((e) => {
    if (destroyed) return;
    box.className = 'player-off';
    box.textContent = e.message;
    onError?.({ code: 'spotify', message: e.message });
  });

  return {
    seek: (sec, play = true) => whenReady(() => {
      clip = null;
      seekTo(sec);
      if (play) controller.resume();
    }),
    /** Whole seconds only, and it can run a little over: fine for a line's replay, not for a card's clip. */
    playClip: (from, to) => whenReady(() => {
      clip = { from: Math.max(0, Math.floor(from)), to, landed: false, askedAt: Date.now() };
      seekTo(from);
      controller.resume();
    }),
    // `resume` continues something already started; the very first time it has to be `play`.
    play: () => whenReady(() => (started ? controller.resume() : controller.play())),
    pause: () => whenReady(pauseNow),
    toggle: () => whenReady(() => controller.togglePlay()),
    time: () => (destroyed ? 0 : clock.currentSec()),
    duration: () => (destroyed ? 0 : clock.durationSec()),
    playing: () => !destroyed && clock.isPlaying(),
    isPreview: () => isLikelyPreview(clock.durationSec(), expectedDuration),
    setRate: () => {}, // Spotify's embed has no speed control
    destroy() {
      if (destroyed) return;
      destroyed = true;
      queue.length = 0;
      stopTick();
      try {
        controller?.destroy?.();
      } catch {
        /* already gone */
      }
      box.remove();
    },
  };
}
