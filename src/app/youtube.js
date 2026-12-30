// A YouTube player through the IFrame API: current time for following along in the transcript,
// seeking to a line, and playing just a stretch (a card's clip). Loads the API once, on first use.

let apiReady = null;

function loadApi() {
  apiReady ||= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      apiReady = null;
      reject(new Error('YouTube could not load (offline?)'));
    };
    document.head.append(s);
  });
  return apiReady;
}

/**
 * Mount a player inside `host`. Options: { start, end, onTime(sec), rate }.
 * Returns { seek(sec, play), playClip(from, to), play(), pause(), time(), setRate(r), destroy() }.
 */
export function youtubePlayer(host, videoId, { start = 0, end = null, autoplay = false, onTime, onError } = {}) {
  const box = document.createElement('div');
  host.append(box);
  let player = null;
  let ready = false;
  let destroyed = false;
  let stopAt = null;
  let clipSeeked = false;
  let clipStartedAt = 0;
  let timer = null;
  const queue = [];
  const whenReady = (fn) => (!destroyed && (ready ? fn() : queue.push(fn)));

  loadApi().then((YT) => {
    if (destroyed) return;
    player = new YT.Player(box, {
      videoId,
      playerVars: { start: Math.floor(start || 0), end: end ? Math.ceil(end) : undefined, autoplay: autoplay ? 1 : undefined, rel: 0, modestbranding: 1, playsinline: 1, cc_load_policy: 0 },
      events: {
        onReady: () => {
          if (destroyed) { try { player?.destroy(); } catch {} return; }
          ready = true;
          queue.splice(0).forEach((f) => f());
        },
        onError: (e) => !destroyed && onError?.(e.data),
      },
    });
    timer = setInterval(() => {
      if (destroyed || !ready || typeof player.getCurrentTime !== 'function') return;
      const t = player.getCurrentTime();
      if (stopAt != null) {
        if (!clipSeeked && (t < stopAt || Date.now() - clipStartedAt > 1500)) clipSeeked = true;
        if (clipSeeked && t >= stopAt) {
          player.pauseVideo();
          stopAt = null;
        }
      }
      const state = typeof player.getPlayerState === 'function' ? player.getPlayerState() : 1;
      onTime?.(t, state);
    }, 250);
  }).catch((e) => {
    if (destroyed) return;
    box.className = 'player-off';
    box.textContent = e.message;
    onError?.(e.message);
  });

  return {
    seek: (sec, play = true) => whenReady(() => {
      stopAt = null;
      player.seekTo(sec, true);
      if (play) player.playVideo();
    }),
    playClip: (from, to) => whenReady(() => {
      stopAt = to;
      clipSeeked = false;
      clipStartedAt = Date.now();
      player.seekTo(from, true);
      player.playVideo();
    }),
    play: () => whenReady(() => player.playVideo()),
    pause: () => whenReady(() => player.pauseVideo()),
    toggle: () => whenReady(() => (player.getPlayerState() === 1 ? player.pauseVideo() : player.playVideo())),
    time: () => (ready && !destroyed ? player.getCurrentTime() : 0),
    duration: () => (ready && !destroyed && typeof player.getDuration === 'function' ? player.getDuration() : 0),
    playing: () => ready && !destroyed && typeof player.getPlayerState === 'function' && player.getPlayerState() === 1,
    setRate: (r) => whenReady(() => player.setPlaybackRate(r)),
    destroy() {
      destroyed = true;
      queue.length = 0;
      clearInterval(timer);
      try {
        player?.destroy();
      } catch {
        /* already gone */
      }
      box.remove();
    },
  };
}

/** A plain <video> (an mp4 link, or her own recording) with the same controls. */
export function videoPlayer(host, src, { onTime, onError, muted = false } = {}) {
  const v = document.createElement('video');
  v.src = src;
  v.controls = true;
  v.playsInline = true;
  v.muted = muted;
  host.append(v);
  let stopAt = null;
  const safePlay = () => Promise.resolve(v.play()).catch((e) => onError?.(e));
  v.addEventListener('timeupdate', () => {
    if (stopAt != null && v.currentTime >= stopAt) {
      v.pause();
      stopAt = null;
    }
    onTime?.(v.currentTime, v.paused ? 2 : 1);
  });
  return {
    el: v,
    seek: (s, play = true) => {
      stopAt = null;
      v.currentTime = s;
      if (play) safePlay();
    },
    playClip: (from, to) => {
      v.currentTime = from;
      stopAt = to;
      safePlay();
    },
    play: safePlay,
    pause: () => v.pause(),
    toggle: () => (v.paused ? safePlay() : v.pause()),
    time: () => v.currentTime,
    duration: () => (Number.isFinite(v.duration) ? v.duration : 0),
    playing: () => !v.paused && !v.ended,
    setRate: (r) => (v.playbackRate = r),
    destroy: () => {
      v.pause();
      if (typeof src === 'string' && src.startsWith('blob:')) URL.revokeObjectURL(src);
      v.remove();
    },
  };
}
