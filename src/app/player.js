// One player for whatever a Library item can play (`playableOf` in model/playable.js): YouTube, a
// podcast's own audio file, or Spotify's embed, all with the same controls.

import { youtubePlayer } from './youtube.js';
import { spotifyPlayer } from './spotify.js';

/**
 * Counts the seconds of audio that really played, from the player's own time. It needs no visible
 * page, so it's right with the phone locked — even when iOS Safari throttles `timeupdate` while
 * locked and reports a long stretch on wake. Jumps (a seek, either way) and pauses don't count.
 */
export function createPlayedTimeTracker({ maxStepSec = 2.5 } = {}) {
  let total = 0;
  let last = null;
  let lastAt = null;
  let wasPlaying = false;
  return {
    /**
     * The stretch since the last sample counts if it was playing when that stretch began and either
     * the media step is small (`<= maxStepSec`) or it matches elapsed wall-clock time (`now` in ms,
     * scaled by `rate`), which distinguishes locked-screen throttling from a seek.
     */
    sample(sec, playing, { now = null, rate = 1 } = {}) {
      if (!Number.isFinite(sec)) return;
      const delta = last == null ? 0 : sec - last;
      let ok = delta > 0 && delta <= maxStepSec;
      if (!ok && delta > 0 && now != null && lastAt != null) {
        const wall = Math.max(0, (now - lastAt) / 1000) * (Number.isFinite(rate) && rate > 0 ? rate : 1);
        const tol = Math.max(maxStepSec, wall * 0.25);
        ok = wall > 0 && Math.abs(delta - wall) <= tol;
      }
      if (wasPlaying && ok) total += delta;
      last = sec;
      lastAt = now;
      wasPlaying = !!playing;
    },
    /** A known jump, however small: go on counting from here. */
    jump(sec, now = null) {
      if (Number.isFinite(sec)) last = sec;
      if (now != null) lastAt = now;
    },
    seconds: () => total,
    take() {
      const s = total;
      total = 0;
      return s;
    },
  };
}

const FLUSH_SEC = 60;
const SESSION_ACTIONS = ['play', 'pause', 'seekto', 'seekbackward', 'seekforward'];
let sessionOwner = null; // the lock screen belongs to the latest audio player

/** A podcast's audio file in a plain <audio>, which keeps playing with the phone locked. */
export function audioPlayer(host, playable, { start = 0, end = null, autoplay = false, onTime, onError, onReady, onPlayed } = {}) {
  const audio = document.createElement('audio');
  audio.controls = true;
  audio.preload = 'metadata';
  audio.playsInline = true;
  // No crossOrigin: most podcast hosts don't send CORS headers, and the audio would be refused.
  audio.src = playable.url;
  host.append(audio);

  const me = {};
  const listening = new AbortController();
  const on = (type, fn) => audio.addEventListener(type, fn, { signal: listening.signal });
  const tracker = createPlayedTimeTracker();
  let destroyed = false;
  let saidReady = false;
  let pendingSeek = start > 0 ? start : null;
  let stopAt = end ?? null;
  let clipTimer = null;

  const time = () => pendingSeek ?? audio.currentTime;
  const duration = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0);
  const playing = () => !audio.paused && !audio.ended;
  // YouTube's numbers: 1 playing, 2 paused, 3 waiting for more audio.
  const state = () => (!playing() ? 2 : audio.readyState < 3 ? 3 : 1);
  const emit = () => onTime?.(time(), state());

  const flush = () => {
    const s = tracker.take();
    if (s > 0) onPlayed?.(s);
  };
  const count = () => {
    tracker.sample(audio.currentTime, playing(), { now: Date.now(), rate: audio.playbackRate || 1 });
    if (tracker.seconds() >= FLUSH_SEC) flush();
  };

  const stopClipTimer = () => { clearInterval(clipTimer); clipTimer = null; };
  const checkStop = () => {
    if (stopAt == null || pendingSeek != null || audio.currentTime < stopAt) return;
    stopAt = null;
    stopClipTimer();
    audio.pause();
  };
  // `timeupdate` only comes about four times a second: too coarse to end a short sentence on time.
  const watchClip = () => { if (stopAt != null) clipTimer ??= setInterval(checkStop, 100); };

  const goTo = (sec) => {
    const to = Math.max(0, Number(sec) || 0);
    if (audio.readyState >= 1) {
      pendingSeek = null;
      audio.currentTime = to;
    } else pendingSeek = to;
  };
  // iPhone only allows sound straight from her tap, so nothing here may wait before audio.play().
  const play = () => {
    Promise.resolve(audio.play()).catch((e) => {
      // A pause or a new seek interrupts it (fine), and a broken file has its own `error` event.
      if (!destroyed && e?.name === 'NotAllowedError') onError?.({ code: 'blocked', message: 'Tap play to start the sound.' });
    });
  };
  const seek = (sec, andPlay = true) => {
    stopAt = null;
    stopClipTimer();
    goTo(sec);
    if (andPlay) play();
  };

  const session = 'mediaSession' in navigator ? navigator.mediaSession : null;
  const setAction = (action, fn) => {
    try { session.setActionHandler(action, fn); } catch { /* this browser doesn't have that button */ }
  };
  const claimSession = () => {
    if (!session || sessionOwner === me) return;
    sessionOwner = me;
    session.metadata = new MediaMetadata({
      title: playable.title,
      artist: playable.artist,
      artwork: playable.artwork ? [{ src: playable.artwork }] : [],
    });
    const forward = () => { const to = time() + 15; return duration() ? Math.min(to, duration()) : to; };
    setAction('play', play);
    setAction('pause', () => audio.pause());
    setAction('seekto', (d) => { if (Number.isFinite(d?.seekTime)) seek(d.seekTime, false); });
    setAction('seekbackward', () => seek(time() - 10, false));
    setAction('seekforward', () => seek(forward(), false));
  };
  const releaseSession = () => {
    if (!session || sessionOwner !== me) return; // another player has it now
    sessionOwner = null;
    SESSION_ACTIONS.forEach((a) => setAction(a, null));
    session.metadata = null;
  };

  on('loadedmetadata', () => {
    if (pendingSeek != null) goTo(pendingSeek);
    if (!saidReady) {
      saidReady = true;
      onReady?.({ duration: duration() });
    }
  });
  on('play', () => { claimSession(); watchClip(); });
  on('seeking', () => tracker.jump(audio.currentTime, Date.now()));
  on('playing', () => { count(); emit(); });
  on('waiting', emit);
  on('timeupdate', () => { count(); checkStop(); emit(); });
  on('pause', () => { stopClipTimer(); count(); flush(); emit(); });
  on('ended', () => { count(); flush(); emit(); });
  on('error', () => onError?.({ code: audio.error?.code || 'audio', message: audio.error?.message || 'This audio could not load.' }));
  // Closing the app mid-episode shouldn't lose the last minute.
  window.addEventListener('pagehide', () => { count(); flush(); }, { signal: listening.signal });

  claimSession();
  if (autoplay) play();

  return {
    seek,
    playClip(from, to) {
      goTo(from);
      stopAt = to;
      play();
      watchClip();
    },
    play,
    pause: () => audio.pause(),
    toggle: () => (playing() ? audio.pause() : play()),
    time,
    duration,
    playing,
    setRate(r) {
      audio.defaultPlaybackRate = r; // loading resets the rate to this
      audio.playbackRate = r;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      count();
      flush();
      listening.abort();
      stopClipTimer();
      releaseSession();
      audio.pause();
      audio.removeAttribute('src'); // stops the download too
      audio.load();
      audio.remove();
    },
  };
}

const MOUNT = {
  youtube: (host, playable, opts) => youtubePlayer(host, playable.videoId, opts),
  audio: audioPlayer,
  spotify: spotifyPlayer,
};

/**
 * Mount the right player for `playable`, or null when there's nothing to play. Always
 * { seek, playClip, play, pause, toggle, time, duration, playing, setRate, destroy, caps }, with
 * `caps` saying what this one can do ({ canRate, canClip, canProgress, canSeek }).
 */
export function mountPlayer(host, playable, opts = {}) {
  const mount = Object.hasOwn(MOUNT, playable?.kind ?? '') ? MOUNT[playable.kind] : null;
  if (!mount) return null;
  const { canRate, canClip, canProgress, canSeek } = playable;
  return { ...mount(host, playable, opts), caps: { canRate, canClip, canProgress, canSeek } };
}
