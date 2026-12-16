// Review: one card at a time. Try first, then show, then grade. Each button shows when the card
// would come back. Word cards show a different saved sentence each time they come up.

import { h, screen, roseButton, ghostButton, icon, marked, toast } from '../ui.js';
import * as q from '../../data/queries.js';
import { schedule, whenLabel } from '../../model/fsrs.js';
import { exampleFor, clozeParts } from '../../model/capture.js';
import { formatTime } from '../../model/transcript.js';
import { youtubePlayer, videoPlayer } from '../youtube.js';
import { getBlob } from '../recorder.js';
import { speakButton } from '../speech.js';

const KIND = {
  recognize: ['Recognize', (l) => `${l.name} → English`],
  produce: ['Recall', (l) => `English → ${l.name}`],
  cloze: ['Fill-in', () => 'Fill the blank'],
  listen: ['Listening', () => 'Hear it, then check'],
  'sign-recognize': ['Recognize', () => 'Sign → meaning'],
  'sign-produce': ['Recall', () => 'Meaning → sign'],
  fix: ['Fix it', () => 'From your mistake bank'],
};
const NUDGE = {
  recognize: 'Say what it means before you look.',
  produce: 'Say it out loud first. Trying is what makes it stick.',
  cloze: 'Say the whole sentence first.',
  listen: 'Play it, and catch the word before you look.',
  'sign-recognize': 'Guess the meaning before you look.',
  'sign-produce': 'Sign it first, then check.',
  fix: 'Say the right version out loud first.',
};

export function reviewView(app, params, query) {
  const { store } = app;
  const langId = query.lang || null;
  const l = langId ? q.lang(store, langId) : null;
  const total0 = q.dueQueue(store, langId).length;
  let done = 0;
  let shown = false;
  let card = null;
  let undo = null;
  let player = null;
  let clipBox = null; // one per card, kept across redraws so the clip doesn't reload on reveal
  const root = h('div');
  const back = langId ? `#/l/${langId}` : '#/';

  const next = () => {
    player?.destroy();
    player = null;
    shown = false;
    clipBox = h('div', { class: 'clip' });
    const queue = q.dueQueue(store, langId);
    card = queue[0] || null;
    draw();
  };

  function draw() {
    if (!card) return root.replaceChildren(doneScreen());
    const cl = q.lang(store, card.lang) || { name: '?' };
    const word = (card.wordKey && store.get(card.wordKey)) || { lemma: card.wordKey ? card.wordKey.split(':').slice(2).join(':') : '', meaning: '' };
    const mistake = card.kind === 'fix' ? store.get(`mistake:${card.mistakeId}`) || { wrong: '?', right: '?' } : null;
    const caps = word.lemma ? q.captures(store, card.lang).filter((c) => c.lemma === word.lemma) : [];
    const cap = card.captureId ? store.get(`capture:${card.captureId}`) : exampleFor(card, caps, word);
    const src = cap?.sourceId ? store.get(`source:${cap.sourceId}`) : null;
    const stage = q.stageMap(store, card.lang).get(word.lemma) ?? 1;
    const meaning = cap?.meaning || word.meaning || '';
    const [kindName, dir] = KIND[card.kind] || ['Card', () => ''];
    const now = Date.now();
    const opts = schedule(card.fsrs, now);

    const face = h('section', { class: 'rcard' });
    const mountClip = (autoplay) => {
      if (player) return;
      if (cap?.recording && (card.kind === 'sign-produce' || !src?.youtubeId)) {
        getBlob(cap.recording).then((b) => {
          if (!b) return clipBox.replaceChildren(h('div', { class: 'pad small', style: { color: '#fff' } }, 'Your recording is on another device.'));
          player = videoPlayer(clipBox, URL.createObjectURL(b), {});
          if (autoplay) player.play();
        });
      } else if (src?.youtubeId && cap?.t != null) {
        player = youtubePlayer(clipBox, src.youtubeId, { start: cap.t });
        const end = cap.end ?? cap.t + 5;
        if (autoplay) player.playClip(Math.max(0, cap.t - 0.3), end + 0.3);
      } else clipBox.replaceChildren(h('div', { class: 'pad small', style: { color: '#fff' } }, src?.url ? ['Open ', h('a', { href: src.url, target: '_blank', style: { color: '#fff' } }, src.title), cap?.t != null ? ` at ${formatTime(cap.t)}` : ''] : 'No clip saved for this one.'));
    };
    const replay = () => (player && cap?.t != null && src?.youtubeId ? player.playClip(Math.max(0, cap.t - 0.3), (cap.end ?? cap.t + 5) + 0.3) : player?.playClip?.(0, 99));
    const exampleBox = (c) => c?.sentence && h('div', { class: 'ctx' },
      shown && c.before && h('span', { class: 'tiny muted' }, c.before),
      h('div', { class: 'with-speak' }, h('span', { class: 'grow', style: { fontStyle: 'italic' } }, '“', marked(c.sentence, c.span), '”'), shown && speakButton(c.sentence, cl, 'Hear the sentence')),
      shown && c.after && h('span', { class: 'tiny muted' }, c.after),
      shown && c.en && h('span', { class: 'small muted' }, c.en));
    // Claude's picture stands in for the English on Recall cards (unless she turned it off for this word).
    const pic = card.kind === 'produce' && word.image?.url && word.pictureCue !== false ? word.image : null;

    const front = [];
    if (card.kind === 'recognize') {
      front.push(h('span', { class: 'small muted' }, 'What does it mean?'), h('div', { class: 'with-speak' }, h('h1', { class: 'prompt' }, word.lemma), speakButton(word.lemma, cl)));
      if (cap?.sentence) front.push(exampleBox(cap));
    } else if (card.kind === 'produce' && pic) {
      front.push(h('span', { class: 'small muted' }, `Say it in ${cl.name}`), h('img', { class: 'cue-pic', src: pic.thumb || pic.url, alt: 'What is this?', style: shown ? { maxHeight: '120px' } : {} }),
        shown ? h('span', { class: 'small muted' }, meaning) : h('details', { class: 'small muted' }, h('summary', null, 'Show the English'), meaning || '—'));
    } else if (card.kind === 'produce') {
      front.push(h('span', { class: 'small muted' }, `Say it in ${cl.name}`), h('h1', { class: 'prompt' }, meaning || '(no meaning yet: add one on the word page)'));
    } else if (card.kind === 'cloze') {
      const parts = cap && clozeParts(cap);
      front.push(h('span', { class: 'small muted' }, src ? `From ${src.title}${cap.t != null ? `, ${formatTime(cap.t)}` : ''}` : 'Fill the blank'),
        parts ? h('h1', { class: 'prompt cloze' }, parts.before, h('span', { class: 'blank' }, shown ? parts.answer : ' '), parts.after) : h('h1', { class: 'prompt' }, word.lemma),
        meaning && h('span', { class: 'small muted' }, 'hint: ', meaning));
    } else if (card.kind === 'listen') {
      front.push(h('span', { class: 'small muted' }, src ? `From ${src.title}` : 'Listen'), clipBox, h('button', { class: 'btn-small', style: { alignSelf: 'flex-start' }, onclick: replay }, '▶ Play again'));
      mountClip(true);
    } else if (card.kind === 'sign-recognize') {
      front.push(clipBox, h('h1', { class: 'prompt', style: { fontSize: '26px' } }, 'What does this sign mean?'), h('button', { class: 'btn-small', style: { alignSelf: 'flex-start' }, onclick: replay }, '▶ Play again'));
      mountClip(true);
    } else if (card.kind === 'fix') {
      front.push(h('span', { class: 'small muted' }, 'Something is off. Say it right:'), h('h1', { class: 'prompt', style: { fontWeight: 400 } }, mistake.wrong));
    } else if (card.kind === 'sign-produce') {
      front.push(h('span', { class: 'small muted' }, 'Sign it'), h('h1', { class: 'prompt' }, meaning || word.lemma.toUpperCase()));
    }

    const answer = [];
    if (shown) {
      answer.push(h('div', { style: { height: '1px', background: 'var(--line)' } }));
      if (card.kind === 'fix') answer.push(h('div', { class: 'answer', style: { fontSize: '30px' } }, mistake.right), mistake.why && h('p', { class: 'muted', style: { margin: 0 } }, mistake.why));
      else if (card.kind === 'recognize') answer.push(h('div', { class: 'answer' }, meaning || '—'), word.grammar && h('p', { class: 'small muted', style: { margin: 0 } }, word.grammar));
      else if (card.kind === 'sign-produce') {
        answer.push(h('div', { class: 'answer' }, word.lemma.toUpperCase()), clipBox);
        mountClip(true);
      } else if (card.kind === 'sign-recognize') answer.push(h('div', { class: 'answer' }, word.lemma.toUpperCase()), meaning && h('p', { class: 'muted', style: { margin: 0 } }, meaning));
      else {
        const sub = [cap?.text && word.lemma !== cap.text && card.kind !== 'produce' ? word.lemma : '', word.pos, card.kind === 'produce' ? '' : meaning].filter(Boolean).join(' · ');
        const said = cap?.text && card.kind !== 'produce' ? cap.text : word.lemma;
        answer.push(h('div', { class: 'with-speak' }, h('div', { class: 'answer' }, said), speakButton(said, cl)), sub && h('p', { class: 'muted', style: { margin: 0 } }, sub),
          card.kind === 'produce' && word.grammar && h('p', { class: 'small muted', style: { margin: 0 } }, word.grammar));
      }
      if (card.kind !== 'recognize' && cap?.sentence) answer.push(exampleBox(cap));
      const where = [src?.title, cap?.t != null ? formatTime(cap.t) : '', cap?.example ? 'example by Claude' : cap && !src ? 'saved ' + new Date(cap.createdAt).toLocaleDateString() : ''].filter(Boolean).join(' · ');
      if (card.kind !== 'fix') answer.push(h('span', { class: 'small muted' }, where, where ? ' · ' : '', h('a', { href: `#/l/${card.lang}/word/${encodeURIComponent(word.lemma)}`, style: { fontWeight: 700 } }, 'Edit')));
    }

    const ladder = h('div', { style: { marginTop: 'auto' }, class: 'stack s' },
      h('div', { class: 'ladder' }, [1, 2, 3, 4].map((k) => h('div', { class: `bar${k < stage ? ' past' : k === stage ? ' now' : ''}` }))),
      h('div', { class: 'ladder' }, ['Seen', 'Recognize', 'Recall', 'Use'].map((n, k) => h('span', { class: k + 1 === stage ? 'now' : '' }, n))));
    face.append(...front.filter(Boolean), ...answer.filter(Boolean), card.kind === 'fix' ? h('a', { class: 'small', style: { marginTop: 'auto', fontWeight: 700 }, href: `#/l/${card.lang}/mistakes` }, 'Mistake bank') : ladder);

    const grade = (g) => {
      undo = { card, reviewAt: Date.now() };
      q.recordReview(store, card, g, undo.reviewAt);
      done++;
      next();
    };
    const labels = [['Again', 'again'], ['Hard', ''], ['Good', 'good'], ['Easy', '']];
    const bottom = shown
      ? h('div', { class: 'grades' }, labels.map(([name, cls], i) => h('button', { class: `grade ${cls}`, onclick: () => grade(i + 1) }, h('b', null, name), h('span', null, whenLabel(opts[i + 1].due, now)))))
      : h('div', { class: 'stack s', style: { width: '100%' } }, h('p', { class: 'small', style: { margin: 0, textAlign: 'center', color: '#44555D' } }, NUDGE[card.kind]), ghostButton('Show answer', { onclick: () => { shown = true; draw(); } }));

    const remaining = q.dueQueue(store, langId).length;
    const all = Math.max(total0, done + remaining);
    root.replaceChildren(h('div', { class: 'screen has-foot' },
      h('main', { class: 'col' },
        h('div', { class: 'row', style: { gap: '12px' } },
          h('a', { class: 'round glass', href: back, 'aria-label': 'End review' }, icon('close', 18)),
          h('div', { class: 'progress' }, h('div', { style: { width: `${Math.round((done / Math.max(1, all)) * 100)}%` } })),
          h('b', null, `${done} / ${all}`)),
        h('div', { class: 'row wrap', style: { gap: '8px' } },
          h('span', { class: 'tag glass', style: { fontWeight: 500 } }, cl.name),
          h('span', { class: 'tag glass', style: { fontWeight: 500 } }, h('b', null, kindName), ' · ', dir(cl)),
          undo && h('button', { class: 'tag glass', style: { fontWeight: 500, border: 'none', marginLeft: 'auto' }, onclick: undoLast }, '↶ Undo')),
        face),
      h('div', { class: 'foot' }, bottom)));
  }

  function undoLast() {
    if (!undo) return;
    const { card: prev, reviewAt } = undo;
    store.put(`card:${prev.id}`, prev);
    store.remove(`review:${prev.id}:${reviewAt}`);
    done = Math.max(0, done - 1);
    undo = null;
    player?.destroy();
    player = null;
    clipBox = h('div', { class: 'clip' });
    shown = false;
    card = prev;
    draw();
    toast('Undone.');
  }

  function doneScreen() {
    const later = q.laterToday(store, langId);
    const soonest = q.cards(store, langId).filter((c) => !c.suspended && c.fsrs.state !== 'new' && c.fsrs.due > Date.now()).sort((a, b) => a.fsrs.due - b.fsrs.due)[0];
    const mins = soonest ? Math.max(1, Math.round((soonest.fsrs.due - Date.now()) / 60_000)) : null;
    return screen({
      back: { href: back, label: l ? 'Today' : 'Languages' }, tag: l?.name,
      title: done ? '¡Listo!' : 'Nothing due',
      body: h('section', { class: 'card pad stack' },
        h('p', { style: { margin: 0, fontSize: '17px' } }, done ? ['You reviewed ', h('b', null, done), done === 1 ? ' card.' : ' cards.'] : 'No cards are waiting right now.'),
        later > 0 && h('p', { class: 'muted', style: { margin: 0 } }, `${later} come back later today${mins && mins < 60 ? ` (the next in ${mins} min)` : ''}: short gaps while they're new.`),
        mins != null && mins < 20 && ghostButton('Do the next one now', { onclick: () => { card = soonest; shown = false; clipBox = h('div', { class: 'clip' }); draw(); } })),
      foot: roseButton(l ? (l.signed ? 'Save more signs →' : 'Back to your Library →') : 'Back to your languages', { href: l ? `#/l/${l.id}/library` : '#/' }),
    });
  }

  const onKey = (e) => {
    if (!card || e.target.closest('input, textarea')) return;
    if (!shown && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      shown = true;
      draw();
    } else if (shown && ['1', '2', '3', '4'].includes(e.key)) {
      root.querySelectorAll('.grade')[Number(e.key) - 1]?.click();
    } else if ((e.key === 'z' || e.key === 'Z') && undo) {
      undoLast();
    }
  };
  document.addEventListener('keydown', onKey);
  next();
  return {
    el: root,
    update: () => {}, // the card on screen stays put while syncing; the next one is picked fresh
    destroy: () => {
      document.removeEventListener('keydown', onKey);
      player?.destroy();
    },
  };
}
