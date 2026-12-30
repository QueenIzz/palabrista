// A podcast episode's automatic transcript: what's asked for, what's kept, and that nothing is asked twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStore } from '../src/data/store.js';
import { createPodcastJobs } from '../src/app/podcastJobs.js';
import {
  computeOffsetSec, isAutoTranscript, isPodcastEpisode, problemCode, problemText, resolveRequest, rssOf, timingLabel, transcriptFromPaste, transcriptFromRss,
} from '../src/model/podcast.js';
import { hasTimingDrift, playableOf, transcriptOffsetSec } from '../src/model/playable.js';
import { findConditionalReplaceChildren } from '../scripts/check.mjs';

const URL_EP = 'https://open.spotify.com/episode/512ojhOuo1ktJprKbVcKyQ';
const FEED = 'https://feeds.example.com/show.xml';
const AUDIO = 'https://cdn.example.com/a.mp3';
const VTT = 'WEBVTT\n\n00:01.000 --> 00:03.000\nHola a todos\n\n00:04.000 --> 00:06.000\nEmpezamos';
const LANG = { id: 'es', code: 'es' };
const match = { title: 'Ep 1', guid: 'g1', audioUrl: AUDIO, durationSec: 1800 };
const cand = (guid, title = guid) => ({ title, guid, audioUrl: AUDIO, durationSec: 1800, feedUrl: FEED });
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** An app with a memory store and a made-up server. `server`: rows waiting there, brought by the next sync. */
function setup({ src = {}, answer = {}, jobs = {} } = {}) {
  const store = createStore({ deviceId: 'test' });
  store.put('source:s1', { id: 's1', lang: 'es', type: 'audio', title: 'Ep 1', showTitle: 'Mi podcast', url: URL_EP, ...src });
  const calls = [];
  const heard = [];
  const server = new Map();
  const app = {
    store,
    cloud: {
      status: { state: 'synced' },
      user: () => app.signedIn && { id: app.signedIn },
      async syncNow() {
        await tick();
        for (const [k, v] of server) store.put(k, v);
        server.clear();
      },
      client: {
        async invoke(name, body) {
          calls.push(body);
          const a = answer[body.action];
          const out = typeof a === 'function' ? await a(body, { server, store }) : a;
          if (out instanceof Error) throw out;
          return out;
        },
      },
    },
    signedIn: 'u1',
  };
  const pod = createPodcastJobs({
    pollMs: 5, giveUpMs: 200, droppedAfterMs: 0,
    onReady: () => heard.push('ready'), onReplaced: (_, __, old, next) => heard.push(['replaced', old.addedAt, next.addedAt]), onProblem: (m) => heard.push(m), ...jobs,
  });
  const src1 = () => store.get('source:s1');
  return { app, store, calls, heard, server, pod, src: src1, job: () => pod.get(app, src1()), run: (opts) => pod.start(app, LANG, src1(), opts) };
}
const made = (addedAt = 50) => ({ sourceId: 's1', format: 'deepgram', source: 'deepgram', timeline: 'rss', audioDurationSec: 1800, segments: [{ t: 1, end: 2, text: 'Hola' }], addedAt });
const saves = (addedAt) => (_, { server }) => { server.set('transcript:s1', made(addedAt)); return { status: 'done' }; };
const failure = (props) => Object.assign(new Error('x'), props);

test('timing: the offset puts the tapped line at the moment she hears it', () => {
  assert.equal(computeOffsetSec(75.34, 60), 15.3);
  assert.equal(computeOffsetSec(10, 12.54), -2.5);
  assert.ok(Object.is(computeOffsetSec(5, 5.01), 0), 'never -0');
  assert.equal(computeOffsetSec(5, null), null);
  assert.equal(computeOffsetSec(undefined, 5), null);
  assert.equal(timingLabel({ offset: 15.3 }), 'Timing adjusted (+15.3s)');
  assert.equal(timingLabel({ offset: -2 }), 'Timing adjusted (-2.0s)');
  assert.equal(timingLabel({ drifted: true }), 'Timing looks off (podcast ads)');
  assert.equal(timingLabel(), 'Adjust transcript timing');
});

test('timing: "Looks right" (a fix of 0) settles the drift for this text only', () => {
  const tr = { addedAt: 5, audioDurationSec: 1800 };
  assert.equal(hasTimingDrift({}, tr, 1830), true);
  const src = { transcriptOffset: { sec: 0, addedAt: 5 } };
  assert.equal(hasTimingDrift(src, tr, 1830), false);
  assert.equal(transcriptOffsetSec(src, tr), 0);
  assert.equal(hasTimingDrift(src, { ...tr, addedAt: 6 }, 1830), true);
});

test('which items are podcast episodes', () => {
  assert.equal(isPodcastEpisode({ type: 'audio', url: URL_EP }), true);
  assert.equal(isPodcastEpisode({ type: 'other', rss: { feedUrl: FEED } }), true);
  assert.equal(isPodcastEpisode({ type: 'audio', url: 'https://open.spotify.com/show/512ojhOuo1ktJprKbVcKyQ' }), false);
  assert.equal(isPodcastEpisode({ type: 'song', url: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC' }), false);
  assert.equal(isPodcastEpisode(null), false);
});

test('what is asked for and kept', () => {
  assert.deepEqual(resolveRequest({ title: 'Ep 1' }), { action: 'resolve-podcast', showTitle: '', episodeTitle: 'Ep 1', durationSec: null });
  assert.deepEqual(resolveRequest({}, cand('g2')), { action: 'resolve-podcast', feedUrl: FEED, guid: 'g2' });
  assert.deepEqual(resolveRequest({}, cand(null, 'Ep 9')), { action: 'resolve-podcast', feedUrl: FEED, episodeTitle: 'Ep 9', durationSec: 1800 });
  assert.deepEqual(rssOf(cand('g2')), { feedUrl: FEED, guid: 'g2', audioUrl: AUDIO, durationSec: 1800 });
  assert.equal(rssOf({ ...match, audioUrl: 'http://x.com/a.mp3' }, FEED).audioUrl, null, 'the page can’t play http');
});

test('her own transcript counts in what plays now, and only when it has times', () => {
  const timed = transcriptFromPaste(VTT, { sourceId: 's1', timeline: 'rss', now: 9 });
  assert.deepEqual([timed.source, timed.timeline, timed.format, timed.addedAt, timed.segments.length], ['paste', 'rss', 'vtt', 9, 2]);
  assert.equal(transcriptFromPaste('Hola a todos. Empezamos.', { sourceId: 's1', timeline: 'rss' }).timeline, null);
  assert.equal(transcriptFromPaste('  ', { sourceId: 's1' }), null);
  assert.equal(isAutoTranscript(timed), false);
  assert.equal(isAutoTranscript(made()), true);
});

test('failures are said in plain words', () => {
  assert.equal(problemCode(failure({ status: 502, code: 'no_credits' })), 'no_credits');
  assert.equal(problemCode(failure({ name: 'TimeoutError' })), 'timeout');
  assert.equal(problemCode(new TypeError('Failed to fetch')), 'network');
  assert.equal(problemCode(failure({ status: 500, code: 'internal' })), 'other');
  assert.equal(problemCode(failure({ status: 500, code: 'constructor' })), 'other');
  for (const code of ['not_configured', 'forbidden', 'too_long', 'timeout', 'no_credits', 'no_audio', 'whatever']) {
    const { message } = problemText(code);
    assert.ok(message && !/deepgram|rss|api|token|http|server|function/i.test(message), message);
  }
  assert.equal(problemText('too_long').retry, false);
});

test('a published transcript is used, and nothing is transcribed', async () => {
  const x = setup({ answer: { 'resolve-podcast': { match, feedUrl: FEED, candidates: [], transcript: { text: VTT, format: 'vtt' } } } });
  await x.run();
  assert.deepEqual(x.calls.map((c) => c.action), ['resolve-podcast']);
  const tr = x.store.get('transcript:s1');
  assert.deepEqual([tr.source, tr.timeline, tr.audioDurationSec, tr.segments[0].text], ['rss', 'rss', 1800, 'Hola a todos']);
  assert.equal(playableOf(x.src()).kind, 'audio');
  assert.deepEqual(x.heard, ['ready']);
});

test('no published transcript (or an unreadable one): made from the audio, and brought by the sync', async () => {
  for (const transcript of [null, { text: '{"nothing":1}', format: 'p2json' }]) {
    assert.equal(transcriptFromRss({ match, transcript }, { sourceId: 's1' }), null);
    const x = setup({ answer: { 'resolve-podcast': { match, feedUrl: FEED, candidates: [], transcript }, transcribe: saves() } });
    await x.run();
    assert.deepEqual(x.calls[1], { action: 'transcribe', sourceId: 's1', feedUrl: FEED, guid: 'g1', lang: 'es' });
    assert.equal(x.store.get('transcript:s1').source, 'deepgram');
    assert.deepEqual(x.heard, ['ready']);
  }
});

test('opening the page again never asks twice, whether it is running or has failed', async () => {
  const x = setup({ answer: { 'resolve-podcast': async () => { await tick(10); return { match: null, candidates: [] }; } } });
  const open = () => x.pod.auto(x.app, LANG, x.src());
  open();
  const p = x.job().promise;
  open();
  assert.equal(x.run(), p);
  await p;
  open();
  assert.equal(x.calls.length, 1);
  assert.equal(x.job().phase, 'failed');
  assert.equal(x.job().errorCode, 'no_match');
});

test('auto stays quiet when signed out, when she removed it, and when there is one', async () => {
  const out = setup();
  out.app.signedIn = null;
  out.pod.auto(out.app, LANG, out.src());
  const removed = setup({ src: { autoTranscript: false } });
  removed.pod.auto(removed.app, LANG, removed.src());
  const has = setup();
  has.store.put('transcript:s1', made());
  has.pod.auto(has.app, LANG, has.src());
  await tick(20);
  for (const x of [out, removed, has]) assert.deepEqual([x.job(), x.calls.length], [null, 0]);
});

test('a transcript from another device is found before anything is asked', async () => {
  const x = setup();
  x.server.set('transcript:s1', { ...made(7), source: 'paste' });
  await x.run();
  assert.equal(x.calls.length, 0);
  assert.equal(x.store.get('transcript:s1').addedAt, 7);
});

test('a known episode skips the search', async () => {
  const x = setup({ src: { rss: { feedUrl: FEED, guid: 'g1', audioUrl: AUDIO } }, answer: { transcribe: saves() } });
  await x.run();
  assert.deepEqual(x.calls.map((c) => c.action), ['transcribe']);
});

test('no public audio: says so, keeps the feed, transcribes nothing', async () => {
  const x = setup({ answer: { 'resolve-podcast': { match: { ...match, audioUrl: null }, feedUrl: FEED, candidates: [], transcript: null } } });
  await x.run();
  assert.equal(x.job().errorCode, 'no_audio');
  assert.equal(x.calls.length, 1);
  assert.equal(playableOf(x.src()).kind, 'spotify');
});

test('not sure which episode: she picks one, and that exact one is fetched', async () => {
  const x = setup({
    answer: {
      'resolve-podcast': (b) => (b.guid ? { match: { ...match, guid: b.guid }, feedUrl: FEED, candidates: [], transcript: null } : { match: null, candidates: [cand('g1'), cand('g2')] }),
      transcribe: saves(),
    },
  });
  await x.run();
  assert.equal(x.job().phase, 'choose');
  assert.equal(x.job().candidates.length, 2);
  await x.run({ mode: 'pick', candidate: x.job().candidates[1] });
  assert.equal(x.src().rss.guid, 'g2');
  assert.equal(x.calls.at(-1).guid, 'g2');
  assert.ok(x.store.get('transcript:s1'));
});

test('looking again always lets her choose, even with a sure match', async () => {
  const x = setup({ answer: { 'resolve-podcast': { match, feedUrl: FEED, candidates: [], transcript: null } } });
  x.store.put('transcript:s1', made());
  await x.run({ mode: 'refind' });
  assert.equal(x.job().phase, 'choose');
  assert.equal(x.job().candidates[0].feedUrl, FEED);
  assert.equal(x.src().rss, undefined, 'nothing changes until she picks');
});

test('a dropped request (locked phone) waits for the sync instead of failing or asking again', async () => {
  const x = setup({
    src: { rss: { feedUrl: FEED, guid: 'g1' } },
    answer: { transcribe: (_, { server }) => { setTimeout(() => server.set('transcript:s1', made()), 30); return new TypeError('Load failed'); } },
  });
  await x.run();
  assert.equal(x.calls.length, 1);
  assert.ok(x.store.get('transcript:s1'));
  assert.deepEqual(x.heard, ['ready']);
});

test('a request that never answers ends when the transcript arrives', async () => {
  const x = setup({ src: { rss: { feedUrl: FEED, guid: 'g1' } }, answer: { transcribe: (_, { server }) => { server.set('transcript:s1', made()); return new Promise(() => {}); } } });
  await x.run();
  assert.deepEqual(x.heard, ['ready']);
});

test('transcribing again asks for a replacement; when it fails the old one stays', async () => {
  const src = { rss: { feedUrl: FEED, guid: 'g1' } };
  const ok = setup({ src, answer: { transcribe: saves(99) } });
  ok.store.put('transcript:s1', made(1));
  await ok.run({ mode: 'again' });
  assert.equal(ok.calls[0].replace, true);
  assert.deepEqual(ok.heard, [['replaced', 1, 99]]);

  const bad = setup({ src, answer: { transcribe: failure({ status: 502, code: 'no_credits' }) } });
  bad.store.put('transcript:s1', made(1));
  await bad.run({ mode: 'again' });
  assert.equal(bad.store.get('transcript:s1').addedAt, 1);
  assert.deepEqual(bad.heard, [problemText('no_credits').message]);
  assert.equal(bad.job().phase, 'done');
});

test('hers wins: pasted while the lookup runs, or the job cancelled', async () => {
  const x = setup({ answer: { 'resolve-podcast': (_, { store }) => { store.put('transcript:s1', { ...made(3), source: 'paste' }); return { match, feedUrl: FEED, transcript: { text: VTT, format: 'vtt' } }; } } });
  await x.run();
  assert.equal(x.store.get('transcript:s1').addedAt, 3);

  const y = setup({ answer: { 'resolve-podcast': async () => { await tick(10); return { match, feedUrl: FEED, transcript: { text: VTT, format: 'vtt' } }; } } });
  const p = y.run();
  await tick(5);
  y.pod.cancel('s1');
  await p;
  assert.equal(y.store.get('transcript:s1'), undefined);
  assert.equal(y.src().rss, undefined);
});

test('a job belongs to one link and one account', async () => {
  const x = setup({ answer: { 'resolve-podcast': async () => { await tick(10); return { match, feedUrl: FEED, transcript: { text: VTT, format: 'vtt' } }; } } });
  const p = x.run();
  x.store.update('source:s1', (s) => ({ ...s, url: 'https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk' }));
  assert.equal(x.job(), null);
  await p;
  assert.equal(x.store.get('transcript:s1'), undefined);

  const y = setup({ answer: { 'resolve-podcast': { match: null, candidates: [] } } });
  await y.run();
  y.app.signedIn = 'u2';
  assert.equal(y.job(), null);
});

test('an item saved as a bare link gets its name first', async () => {
  const x = setup({ src: { title: URL_EP, showTitle: '' }, answer: { 'resolve-podcast': { match: null, candidates: [] } }, jobs: { lookUp: async () => ({ title: 'Ep 1', showTitle: 'Mi podcast' }) } });
  await x.run();
  assert.equal(x.calls[0].episodeTitle, 'Ep 1');
  assert.equal(x.src().title, 'Ep 1');
  const y = setup({ src: { title: URL_EP }, jobs: { lookUp: async () => null } });
  await y.run();
  assert.equal(y.job().errorCode, 'no_title');
  assert.equal(y.calls.length, 0);
});

test('offline: says so, asks nothing', async () => {
  const x = setup();
  x.app.cloud.status.state = 'offline';
  await x.run();
  assert.equal(x.job().errorCode, 'network');
  assert.equal(x.calls.length, 0);
});

test('no conditional replaceChildren in the library or the jobs', () => {
  for (const f of ['src/app/views/library.js', 'src/app/podcastJobs.js']) {
    assert.deepEqual(findConditionalReplaceChildren(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), []);
  }
});
