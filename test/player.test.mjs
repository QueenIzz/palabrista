import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpotifyClock, isLikelyPreview } from '../src/app/spotify.js';
import { createPlayedTimeTracker, mountPlayer } from '../src/app/player.js';
import { videoPlayer } from '../src/app/youtube.js';

// ---- a tiny stand-in for the browser: elements, a media element that plays when told to ----

class El extends EventTarget {
  constructor(tag) { super(); this.tag = tag; this.children = []; }
  append(...kids) { for (const k of kids) { k.parent = this; this.children.push(k); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  removeAttribute(name) { delete this[name]; }
}
class Media extends El {
  paused = true; ended = false; currentTime = 0; duration = NaN; readyState = 0; plays = 0;
  fire(type) { this.dispatchEvent(new Event(type)); }
  play() { this.plays++; if (this.paused) { this.paused = false; this.fire('play'); } return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.fire('pause'); } }
  load() {}
  loaded(duration) { this.duration = duration; this.readyState = 4; this.fire('loadedmetadata'); }
  at(sec) { this.currentTime = sec; this.fire('timeupdate'); }
}
const head = new El('head');
globalThis.window = new EventTarget();
globalThis.document = { head, createElement: (tag) => (tag === 'audio' || tag === 'video' ? new Media(tag) : new El(tag)) };
const session = { metadata: null, handlers: {}, setActionHandler(a, fn) { if (a === 'seekto' && this.noSeekTo) throw new TypeError(a); this.handlers[a] = fn; } };
Object.defineProperty(globalThis, 'navigator', { value: { mediaSession: session }, configurable: true });
globalThis.MediaMetadata = class { constructor(x) { Object.assign(this, x); } };

const CONTRACT = ['seek', 'playClip', 'play', 'pause', 'toggle', 'time', 'duration', 'playing', 'setRate', 'destroy'];
const settle = () => new Promise((r) => setImmediate(r));

// ---- Spotify's clock ----

test('spotify clock: ms become seconds, and time runs on while playing', () => {
  const c = createSpotifyClock();
  assert.equal(c.currentSec(5000), 0);
  assert.equal(c.state(), 2);
  c.update({ position: 12_500, duration: 200_000, isPaused: false, isBuffering: false }, 1000);
  assert.equal(c.currentSec(1000), 12.5);
  assert.equal(c.currentSec(1250), 12.75);
  assert.equal(c.currentSec(3000), 14.5);
  assert.equal(c.currentSec(900), 12.5);
  assert.equal(c.durationSec(), 200);
  assert.equal(c.state(), 1);
});

test('spotify clock: frozen while paused or buffering', () => {
  const c = createSpotifyClock();
  c.update({ position: 8000, duration: 60_000, isPaused: true, isBuffering: false }, 0);
  assert.equal(c.currentSec(9000), 8);
  assert.equal(c.state(), 2);
  c.update({ position: 8000, duration: 60_000, isPaused: false, isBuffering: true }, 0);
  assert.equal(c.currentSec(9000), 8);
  assert.equal(c.state(), 3);
  assert.equal(c.isPlaying(), false);
});

test('spotify clock: stays inside the recording, when its length is known', () => {
  const c = createSpotifyClock();
  c.update({ position: 59_000, duration: 60_000, isPaused: false }, 0);
  assert.equal(c.currentSec(5000), 60);
  c.update({ position: 59_000, duration: 0, isPaused: false }, 0);
  assert.equal(c.currentSec(5000), 64);
  c.update({ position: -20, duration: 60_000, isPaused: true }, 0);
  assert.equal(c.currentSec(0), 0);
});

test('spotify clock: each report starts over; our own seek and pause hold until the next one', () => {
  const c = createSpotifyClock();
  c.update({ position: 10_000, duration: 60_000, isPaused: false }, 0);
  assert.equal(c.currentSec(2000), 12);
  c.update({ position: 11_700, duration: 60_000, isPaused: false }, 2000);
  assert.equal(c.currentSec(2000), 11.7);
  assert.equal(c.currentSec(2300), 12);
  c.seek(30, 2300);
  assert.equal(c.currentSec(2800), 30.5);
  c.pause(2800);
  assert.equal(c.currentSec(9000), 30.5);
});

test('isLikelyPreview: a preview, a full track, a really short one, and an unknown length', () => {
  assert.equal(isLikelyPreview(29.7, 214), true);
  assert.equal(isLikelyPreview(214, 214), false);
  assert.equal(isLikelyPreview(28, 28), false);
  assert.equal(isLikelyPreview(30, null), true);
  assert.equal(isLikelyPreview(30, undefined), true);
  assert.equal(isLikelyPreview(214, null), false);
  assert.equal(isLikelyPreview(0, 214), false);
  assert.equal(isLikelyPreview(35, 45), true);
  assert.equal(isLikelyPreview(35.1, 45), false);
  assert.equal(isLikelyPreview(30, 44), false);
});

// ---- played time ----

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≈ ${b}`);

test('played time: adds up what played, and take() starts over without losing the place', () => {
  const t = createPlayedTimeTracker();
  for (let s = 100; s <= 110; s += 0.25) t.sample(s, true);
  near(t.seconds(), 10);
  near(t.take(), 10);
  assert.equal(t.take(), 0);
  t.sample(110.5, true);
  near(t.take(), 0.5);
});

test('played time: seeks either way do not count', () => {
  const t = createPlayedTimeTracker();
  t.sample(10, true); t.sample(11, true);
  t.sample(300, true); t.sample(301, true);
  t.sample(5, true); t.sample(6, true);
  near(t.take(), 3);
  t.jump(8); t.sample(8.5, true); // a small known jump
  near(t.take(), 0.5);
});

test('played time: a pause ends the stretch, and nothing counts until it plays again', () => {
  const t = createPlayedTimeTracker();
  t.sample(10, true);
  t.sample(10.2, false); // played up to the pause
  t.sample(11, false);
  t.sample(12, true);
  t.sample(13, true);
  near(t.take(), 1.2);
  t.sample(NaN, true);
  assert.equal(t.take(), 0);
});

test('played time: several stretches on a locked phone, with slow updates', () => {
  const t = createPlayedTimeTracker();
  let logged = 0;
  for (let s = 0; s <= 180; s += 2) { t.sample(s, true); if (t.seconds() >= 60) logged += t.take(); }
  t.sample(180, false);
  for (let s = 600; s <= 660; s += 1) t.sample(s, true);
  near(logged + t.take(), 240);
});

test('played time: iOS lockscreen throttled wake counts real elapsed playback, still rejects seeks', () => {
  const t = createPlayedTimeTracker();
  t.sample(10, true, { now: 0, rate: 1 });
  // Screen locked for 3 minutes (no intermediate timeupdate), wakes at +180s
  t.sample(190, true, { now: 180_000, rate: 1 });
  near(t.take(), 180);
  // 0.75x playback for 80 wall seconds = 60 media seconds
  t.sample(250, true, { now: 260_000, rate: 0.75 });
  near(t.take(), 60);
  // Instant +120s jump in 0.5s wall time is a seek, not playback
  t.sample(370, true, { now: 260_500, rate: 1 });
  assert.equal(t.take(), 0);
});

// ---- mounting ----

test('mountPlayer: nothing to play gives null', () => {
  const host = new El('div');
  for (const p of [null, undefined, {}, { kind: 'article' }, { kind: 'toString' }]) assert.equal(mountPlayer(host, p), null);
  assert.equal(host.children.length, 0);
});

const episode = { kind: 'audio', url: 'https://cdn.example/ep.mp3', title: 'Ep 1', artist: 'Show', artwork: '', canRate: true, canClip: true, canProgress: true, canSeek: true };

test('every kind of player has the same controls and caps', () => {
  const host = new El('div');
  for (const p of [episode, { ...episode, kind: 'youtube', videoId: 'v' }, { ...episode, kind: 'spotify', uri: 'spotify:track:a' }]) {
    const player = mountPlayer(host, p);
    for (const m of CONTRACT) assert.equal(typeof player[m], 'function', `${p.kind}.${m}`);
    assert.deepEqual(player.caps, { canRate: true, canClip: true, canProgress: true, canSeek: true });
    assert.equal(player.duration(), 0);
    assert.equal(player.playing(), false);
    player.destroy();
  }
  assert.equal(host.children.length, 0);
});

test('videoPlayer has duration() and playing()', () => {
  const p = videoPlayer(new El('div'), 'https://x.example/a.mp4');
  assert.equal(p.duration(), 0);
  p.el.duration = Infinity;
  assert.equal(p.duration(), 0);
  p.el.duration = 12;
  assert.equal(p.duration(), 12);
  assert.equal(p.playing(), false);
  p.play();
  assert.equal(p.playing(), true);
  p.el.ended = true;
  assert.equal(p.playing(), false);
});

// ---- the audio player ----

test('audio: plays inside the tap, and a seek before it has loaded waits', () => {
  const host = new El('div');
  const ready = [];
  const p = mountPlayer(host, episode, { onReady: (x) => ready.push(x) });
  const a = host.children[0];
  assert.equal('crossOrigin' in a, false);
  p.seek(90);
  assert.equal(a.plays, 1);
  assert.equal(a.currentTime, 0);
  assert.equal(p.time(), 90);
  a.loaded(600);
  assert.equal(a.currentTime, 90);
  assert.deepEqual(ready, [{ duration: 600 }]);
  a.duration = Infinity;
  assert.equal(p.duration(), 0);
  p.destroy();
});

test('audio: a clip stops at its end between timeupdates, and a seek cancels it', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const host = new El('div');
  const p = mountPlayer(host, episode);
  const a = host.children[0];
  p.playClip(20, 22);
  a.currentTime = 50;
  t.mock.timers.tick(100);
  assert.equal(a.paused, false); // still waiting to seek
  a.loaded(600);
  a.currentTime = 21.9;
  t.mock.timers.tick(100);
  assert.equal(a.paused, false);
  a.currentTime = 22.02;
  t.mock.timers.tick(100);
  assert.equal(a.paused, true);
  p.playClip(20, 22);
  p.seek(100);
  t.mock.timers.tick(500);
  assert.equal(a.paused, false);
  p.destroy();
});

test('audio: states, played time and errors reach the page', () => {
  const host = new El('div');
  const states = [], played = [], errors = [];
  const p = mountPlayer(host, episode, { onTime: (s, st) => states.push([s, st]), onPlayed: (s) => played.push(s), onError: (e) => errors.push(e) });
  const a = host.children[0];
  a.loaded(600);
  p.play();
  a.fire('playing');
  for (let s = 1; s <= 61; s++) a.at(s);
  assert.deepEqual(played, [60]);
  assert.deepEqual(states.at(-1), [61, 1]);
  a.readyState = 2;
  a.fire('waiting');
  assert.deepEqual(states.at(-1), [61, 3]);
  a.readyState = 4;
  a.currentTime = 62;
  p.pause();
  assert.deepEqual(played, [60, 2]);
  assert.deepEqual(states.at(-1), [62, 2]);
  p.play();
  a.fire('playing');
  a.at(63);
  a.error = { code: 4, message: 'gone' };
  a.fire('error');
  assert.deepEqual(errors, [{ code: 4, message: 'gone' }]);
  p.destroy();
  assert.deepEqual(played, [60, 2, 1]);
  a.at(64);
  assert.deepEqual(played, [60, 2, 1]);
});

test('audio: lock screen buttons, kept by the newest player', () => {
  const host = new El('div');
  const one = mountPlayer(host, episode);
  const two = mountPlayer(host, { ...episode, title: 'Ep 2', artwork: 'https://x.example/a.jpg' });
  one.destroy();
  assert.equal(session.metadata.title, 'Ep 2');
  assert.deepEqual(session.metadata.artwork, [{ src: 'https://x.example/a.jpg' }]);
  const a = host.children[0];
  a.loaded(100);
  a.currentTime = 50;
  session.handlers.seekbackward({});
  assert.equal(a.currentTime, 40);
  session.handlers.seekforward({});
  assert.equal(a.currentTime, 55);
  session.handlers.seekto({ seekTime: 7 });
  assert.equal(a.currentTime, 7);
  assert.equal(a.paused, true);
  two.destroy();
  assert.equal(session.metadata, null);
  assert.ok(Object.values(session.handlers).every((h) => h === null));
});

// ---- the Spotify player, with a stand-in for its API ----

test('spotify: waits until ready, reports time between updates, spots a preview, ends a clip', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 });
  const calls = [], on = {};
  const controller = { addListener: (n, fn) => { on[n] = fn; } };
  for (const m of ['play', 'pause', 'resume', 'togglePlay', 'seek', 'destroy']) controller[m] = (...a) => calls.push([m, ...a]);
  const host = new El('div');
  const times = [], ready = [], previews = [];
  const p = mountPlayer(host, { kind: 'spotify', uri: 'spotify:track:a', durationSec: 200 }, {
    onTime: (s, st) => times.push([s, st]), onReady: (x) => ready.push(x), onPreview: (x) => previews.push(x),
  });
  let mounted = null;
  window.onSpotifyIframeApiReady({ createController: (el, o, cb) => { mounted = o; cb(controller); } });
  await settle();
  assert.deepEqual(mounted, { uri: 'spotify:track:a', width: '100%', height: 152 });
  assert.equal(head.children.filter((s) => /open\.spotify\.com/.test(s.src)).length, 1);

  p.seek(12.8);
  assert.deepEqual(calls, []);
  on.ready();
  assert.deepEqual(calls.splice(0), [['seek', 12], ['resume']]);

  const update = (position, more = {}) => on.playback_update({ data: { position, duration: 200_000, isPaused: false, isBuffering: false, ...more } });
  update(0, { duration: 0, isPaused: true });
  assert.deepEqual(ready, []);
  update(12_000);
  update(12_000);
  assert.deepEqual(ready, [{ duration: 200 }]);
  t.mock.timers.tick(250);
  assert.deepEqual(times.at(-1), [12.25, 1]);

  // A clip from further on: the old place, reported late, doesn't end it.
  update(60_000);
  p.playClip(20.6, 23);
  assert.deepEqual(calls.splice(0), [['seek', 20], ['resume']]);
  update(60_100);
  assert.deepEqual(calls, []);
  update(20_000);
  t.mock.timers.tick(2750);
  assert.deepEqual(calls, []);
  t.mock.timers.tick(250);
  assert.deepEqual(calls.splice(0), [['pause']]);
  assert.equal(p.playing(), false);
  const n = times.length;
  t.mock.timers.tick(2000);
  assert.equal(times.length, n);

  assert.equal(p.isPreview(), false);
  update(0, { duration: 29_700 });
  update(500, { duration: 29_700 });
  assert.deepEqual(previews, [{ duration: 29.7, expectedDuration: 200, isPreview: true }]);
  assert.equal(p.isPreview(), true);

  p.destroy();
  assert.deepEqual(calls.splice(0), [['destroy']]);
  assert.equal(host.children.length, 0);
  const m = times.length;
  update(1000);
  t.mock.timers.tick(1000);
  assert.equal(times.length, m);
});
