import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playableOf, transcriptOffsetSec, hasTimingDrift, canClipCapture, effectiveSegmentTime } from '../src/model/playable.js';

const track = { title: 'Luna de papel', artist: 'Los Faroles', artwork: 'https://img.example/a.jpg', durationSec: 180, url: 'https://open.spotify.com/intl-es/track/abc123' };
const episode = { title: 'Ep. 1', showTitle: 'Charlas', url: 'spotify:episode:ep1' };
const rss = { ...episode, durationSec: 590, rss: { audioUrl: 'https://cdn.example/ep1.mp3', durationSec: 600 } };

test('YouTube first, then the RSS file, then Spotify', () => {
  const yt = playableOf({ ...rss, youtubeId: 'vid1' });
  assert.equal(yt.kind, 'youtube');
  assert.equal(yt.videoId, 'vid1');
  const audio = playableOf(rss);
  assert.deepEqual(audio, {
    kind: 'audio', key: 'rss:https://cdn.example/ep1.mp3', timeline: 'rss', url: 'https://cdn.example/ep1.mp3',
    title: 'Ep. 1', artist: 'Charlas', artwork: '', durationSec: 600, canRate: true, canClip: true, canProgress: true, canSeek: true,
  });
  assert.deepEqual(playableOf(track), {
    kind: 'spotify', key: 'spotify:track:abc123', timeline: 'spotify', uri: 'spotify:track:abc123', spotifyType: 'track',
    title: 'Luna de papel', artist: 'Los Faroles', artwork: 'https://img.example/a.jpg', durationSec: 180,
    canRate: false, canClip: false, canProgress: false, canSeek: true,
  });
  assert.equal(playableOf(episode).canProgress, true);
});

test('an RSS file must be https, and its length falls back to the item\'s', () => {
  assert.equal(playableOf({ ...rss, rss: { audioUrl: 'http://cdn.example/ep1.mp3' } }).kind, 'spotify');
  assert.equal(playableOf({ ...rss, rss: { audioUrl: rss.rss.audioUrl } }).durationSec, 590);
  assert.equal(playableOf({ rss: rss.rss, title: 'x' }).kind, 'audio');
});

test('nothing to play: collections, short links, web pages, nothing', () => {
  for (const url of ['spotify:playlist:p1', 'spotify:album:p1', 'spotify:show:p1', 'https://spotify.link/x', 'https://example.org/a', 'bad', '']) assert.equal(playableOf({ url }), null, url);
  assert.equal(playableOf(null), null);
});

test('the key only changes with the thing played', () => {
  assert.equal(playableOf(track).key, playableOf({ ...track, title: 'Otro', url: 'spotify:track:abc123' }).key);
  assert.notEqual(playableOf(rss).key, playableOf(episode).key);
});

test('a timing fix counts only for the transcript it was made for', () => {
  const src = { transcriptOffset: { sec: -1.5, addedAt: 10 } };
  assert.equal(transcriptOffsetSec(src, { addedAt: 10 }), -1.5);
  assert.equal(transcriptOffsetSec(src, { addedAt: 11 }), 0);
  assert.equal(transcriptOffsetSec({ transcriptOffset: { sec: 5 } }, {}), 0, 'no addedAt on either side is not a match');
  assert.equal(transcriptOffsetSec({ transcriptOffset: { sec: 'x', addedAt: 10 } }, { addedAt: 10 }), 0);
  assert.equal(transcriptOffsetSec(null, null), 0);
});

test('timing drift', () => {
  const tr = { audioDurationSec: 600, addedAt: 10 };
  assert.equal(hasTimingDrift({ durationSec: 602 }, tr), false, 'exactly 2 s is fine');
  assert.equal(hasTimingDrift({ durationSec: 603 }, tr), true);
  assert.equal(hasTimingDrift({ durationSec: 603, rss: { durationSec: 600 } }, tr), false, 'the RSS file is what plays');
  assert.equal(hasTimingDrift({ durationSec: 600 }, tr, 640), true, 'the real length wins');
  assert.equal(hasTimingDrift({ durationSec: 640, transcriptOffset: { sec: 0, addedAt: 10 } }, tr), false);
  assert.equal(hasTimingDrift({ durationSec: 640, transcriptOffset: { sec: 4, addedAt: 9 } }, tr), true);
  assert.equal(hasTimingDrift({}, tr), false);
  assert.equal(hasTimingDrift({ durationSec: 640 }, { addedAt: 10 }), false);
  assert.equal(hasTimingDrift({ durationSec: 0 }, tr), false);
  assert.equal(hasTimingDrift({ durationSec: 640 }, tr, NaN), false);
});

test('a capture replays only on its own recording', () => {
  const yt = { youtubeId: 'v' };
  assert.equal(canClipCapture({ t: 0 }, yt), true, 'older captures have no timeline');
  assert.equal(canClipCapture({ t: null }, yt), false);
  assert.equal(canClipCapture({ t: 4, timeline: 'rss' }, yt), false);
  assert.equal(canClipCapture({ t: 4, timeline: 'rss' }, rss), true);
  assert.equal(canClipCapture({ t: 4 }, rss), false);
  assert.equal(canClipCapture({ t: 4, timeline: 'spotify' }, rss), false);
  assert.equal(canClipCapture({ t: 4, timeline: 'spotify' }, track), false);
  assert.equal(canClipCapture({ t: 4 }, null), false);
  const drifted = { audioDurationSec: 660, addedAt: 1 };
  assert.equal(canClipCapture({ t: 4, timeline: 'rss' }, rss, drifted), false);
  assert.equal(canClipCapture({ t: 4, timeline: 'rss' }, { ...rss, transcriptOffset: { sec: 3, addedAt: 1 } }, drifted), true);
  assert.equal(canClipCapture({ t: 4 }, { ...yt, durationSec: 100 }, drifted), true, 'drift only matters for RSS');
});

test('effective line time', () => {
  assert.equal(effectiveSegmentTime(10, 2.5), 12.5);
  assert.equal(effectiveSegmentTime(1, -5), 0);
  assert.equal(effectiveSegmentTime(0), 0);
  assert.equal(effectiveSegmentTime(null, 5), null);
  assert.equal(effectiveSegmentTime(undefined), null);
  assert.equal(effectiveSegmentTime(3, 'x'), 3);
});
