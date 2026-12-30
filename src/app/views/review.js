// Review: one card at a time, the prompt beside the answer (stacked on phones). Try first (say it,
// or type it: accents never count), then show, then grade. Each button shows when the card
// would come back. Word cards show a different saved sentence each time they come up.
// A brand-new word is shown first (word, sentence, meaning) and only asked a few cards later.

import { h, fill, fitText, deepNav, screen, roseButton, ghostButton, smallButton, sheet, field as uiField, input as uiInput, icon, marked, toast } from '../ui.js';
import { answerMatches, fold, sanitizeProducePrompt } from '../../model/text.js';
import { mistakeAnswers, isResolved } from '../../model/mistakes.js';
import { findOverlapCandidates, classifyAnswer } from '../../model/synonyms.js';
import * as q from '../../data/queries.js';
import { schedule, whenLabel } from '../../model/fsrs.js';
import { exampleFor, clozeParts, conjExample } from '../../model/capture.js';
import { patternExample } from '../../model/patterns.js';
import { formatTime } from '../../model/transcript.js';
import { playableOf, canClipCapture } from '../../model/playable.js';
import { videoPlayer } from '../youtube.js';
import { mountPlayer } from '../player.js';
import { getBlob } from '../recorder.js';
import { speakButton } from '../speech.js';
import { mistakeSheet, alsoRight } from './mistakes.js';
import { activeTimer, recentlyActive, timeCarry } from '../timer.js';
import { verbTable, conjPerson } from './conjugation.js';
import { isVerb, PERSONS, TENSES, TENSE_ES, tenseRule } from '../../model/conjugate.js';
import * as feel from '../feel.js';

/** Seen · Recognize · Recall · Use (or Known): passed in blue, current dark, later ones soft. */
const stageTrack = (stage) => h('div', { class: 'strack', 'aria-label': `This word is at ${['New', 'Seen', 'Recognize', 'Recall', 'Use', 'Known'][stage]}` },
  stage === 5 ? h('span', { class: 'now' }, 'Known') : ['Seen', 'Recognize', 'Recall', 'Use'].map((n, i) => h('span', { class: i + 1 < stage ? 'past' : i + 1 === stage ? 'now' : '' }, n)));

const KIND = {
  recognize: ['Recognize', (l) => `${l.name} → English`],
  produce: ['Recall', (l) => `English → ${l.name}`],
  cloze: ['Fill-in', () => 'Fill the blank'],
  listen: ['Listening', () => 'Hear it, then check'],
  'sign-recognize': ['Recognize', () => 'Sign → meaning'],
  'sign-produce': ['Recall', () => 'Meaning → sign'],
  fix: ['Mistake', () => 'One you noted'],
  conj: ['Conjugate', () => 'Say the form'],
  'pattern-recognize': ['Pattern', (l) => `${l.name} → English`],
  'pattern-produce': ['Pattern', (l) => `English → ${l.name}`],
};
const NUDGE = {
  recognize: 'Say what it means before you look.',
  produce: 'Say it out loud first. Trying is what makes it stick.',
  cloze: 'Say the whole sentence first.',
  listen: 'Play it, and catch the word before you look.',
  'sign-recognize': 'Guess the meaning before you look.',
  'sign-produce': 'Sign it first, then check.',
  fix: 'Say the right version out loud first.',
  conj: 'Say it out loud first.',
  'pattern-recognize': 'Say what it means before you look.',
  'pattern-produce': 'Say the whole sentence out loud first, with the pattern.',
};

export function reviewView(app, params, query) {
  const { store } = app;
  const langId = query.lang || null;
  const l = langId ? q.lang(store, langId) : null;
  // Practice (from Study): a fixed set of cards; grading doesn't move their schedule.
  const practice = query.practice ? q.practiceCards(store, langId, { mix: query.mix, ids: query.ids, patterns: query.patterns, src: query.src, stage: query.stage, kind: query.kind, word: query.word, hardest: query.hardest === '1', recent: Number(query.recent) || 0, limit: Number(query.limit) || (query.mix || query.ids ? 9999 : 20) }) : null;
  const skippedThisRun = new Set(); // card ids skipped ungraded (said/typed a valid synonym)
  const missedInRun = new Set(); // mistake cards missed in this run: no "Got it" on these until another day
  const deferredSiblings = new Set(); // wordKeys spaced to the end of this session after a sibling appeared
  const MEET_GAP = 4; // cards between meeting a new word and its first try
  const metUntil = new Map(); // wordKey → the step (cards shown so far) from which it may be asked
  let step = 0;
  let meeting = false; // this card introduces its word instead of asking it
  const queueNow = () => {
    const raw = (practice ? practice : q.dueQueue(store, langId)).filter((c) => !skippedThisRun.has(c.id));
    if ((!deferredSiblings.size && !metUntil.size) || raw.length < 2) return raw;
    const justMet = (c) => (metUntil.get(c.wordKey) || 0) > step;
    const waits = (c) => justMet(c) || deferredSiblings.has(c.wordKey);
    // With nothing else left, the words she just met come up early, in the order she met them.
    return [...raw.filter((c) => !waits(c)), ...raw.filter(justMet), ...raw.filter((c) => waits(c) && !justMet(c))];
  };
  const total0 = queueNow().length;
  let done = 0;
  let shown = false;
  let card = null;
  let undo = null;
  let player = null;
  let clipBox = null; // one per card, kept across redraws so the clip doesn't reload on reveal
  let clipPlayed = false;
  let clipPending = false;
  let isLocalClip = false;
  let speechErr = '';
  let context = false; // Recognize: the sentence stays hidden until she asks for it (or answers)
  let hint = false;
  let typed = null; // { text, right, alt?, candidate? } once she checks a typed answer
  let gaveUp = false; // true when she clicked "I don't know: show me" on a typed card
  let draft = ''; // live typed input preserved across hint/error redraws
  let retryNote = null; // { kind: 'alt' | 'wrong-form', matched?, message, showFirstLetter? }
  let altCount = 0;
  let altReveal = null; // { matched } when revealing after a confirmed alternative retry
  let candHit = null; // { word, shared, resolved: null | 'accepted' | 'dismissed' }
  let streak = 0; // consecutive Good/Easy grades for gentle ascending marimba pitch
  let enterAnim = null; // 'rise' | 'undo' | null
  let justRevealed = false;
  let grading = false;
  let lastStageUp = null; // { label, stage } shown briefly when a card promotes a word/pattern
  let donePlayed = false;
  let cardToken = 0;
  let destroyed = false;
  let cardTense = null; // pinned per card on entry/undo so exit animations & background sync never flip tense
  let cardPersonIdx = 0;
  const practiceAttempts = new Map(); // rotate conjugation persons across Practice repeats
  const results = []; // this session: { lemma, label, pattern, mistake, lang, grade, leech }
  // Typed answers are on unless she turns them off in Settings.
  const typing = () => q.settings(store).typeAnswers !== false;
  const LEECH = 4; // forgotten this many times: it needs a new angle, not more of the same
  const root = h('div');
  // Where the session ends: back where it started (Study, Words, or Today). A review of every language
  // ends on the last language's Today, never on the language list.
  const from = query.from || (query.practice ? 'study' : 'today');
  const homeLang = langId || localStorage.getItem('palabrista.lastLang');
  const back = homeLang && q.lang(store, homeLang)
    ? (from === 'study' ? `#/l/${homeLang}/study` : from === 'words' ? `#/l/${homeLang}/words` : `#/l/${homeLang}`)
    : '#/';
  const backLabel = back === '#/' ? 'Home' : from === 'study' ? 'Study' : from === 'words' ? 'Words' : 'Today';

  const stopSpeech = () => {
    if (typeof speechSynthesis !== 'undefined') try { speechSynthesis.cancel(); } catch {}
  };

  const resetCardState = () => {
    cardToken++;
    stopSpeech();
    player?.destroy();
    player = null;
    shown = false;
    context = false;
    hint = false;
    typed = null;
    gaveUp = false;
    retryNote = null;
    altCount = 0;
    altReveal = null;
    candHit = null;
    draft = '';
    clipPlayed = false;
    clipPending = false;
    isLocalClip = false;
    speechErr = '';
    cardTense = null;
    cardPersonIdx = 0;
    clipBox = h('div', { class: 'clip' });
  };

  const pinConjPrompt = (c) => {
    if (!c || c.kind !== 'conj') {
      cardTense = null;
      cardPersonIdx = 0;
      return;
    }
    const conjOffset = practice ? (practiceAttempts.get(c.id) || 0) : 0;
    const conjMode = !practice ? 'review' : query.hardest === '1' ? 'hardest' : 'practice';
    cardTense = q.pickConjTense(store, c, { mode: conjMode, offset: conjOffset });
    cardPersonIdx = conjPerson(c, cardTense, conjOffset);
  };

  const next = () => {
    resetCardState();
    step++;
    card = queueNow()[0] || null;
    meeting = !practice && q.needsMeeting(store, card);
    pinConjPrompt(card);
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
    const srcTr = src ? store.get(`transcript:${src.id}`) : null;
    const clipPlayable = canClipCapture(cap, src, srcTr) ? playableOf(src) : null;
    const ownClip = !!cap?.recording && (card.kind === 'sign-produce' || !src?.youtubeId);
    // Pattern cards: a structure, a different example sentence each time.
    const pat = card.patternKey ? q.patterns(store, card.lang).find((p) => p.key === card.patternKey) || { name: '?', examples: [] } : null;
    const pex = pat ? patternExample(card, pat) || { text: '', en: '' } : null;
    const pspan = pex?.text ? q.patternSpan(store, card.lang, pat, pex.text) : null;
    const pmarked = pex && (pspan ? marked(pex.text, [pspan.start, pspan.end]) : pex.text);
    const stage = pat ? pat.stage : q.stageMap(store, card.lang).get(word.lemma) ?? 1;
    const meaning = cap?.meaning || word.meaning || '';
    const [kindName, dir] = KIND[card.kind] || ['Card', () => ''];
    const now = Date.now();
    const opts = schedule(card.fsrs, now);

    const entering = enterAnim;
    const face = h('section', { class: `rcard${enterAnim ? ` enter-${enterAnim}` : ''}` });
    enterAnim = null;
    const tok = cardToken;
    const activeTense = card.kind === 'conj' ? cardTense : null;
    const personIdx = card.kind === 'conj' ? cardPersonIdx : 0;
    const say = (text, lang, label) => speakButton(text, lang, label, {
      onStart: () => { if (!destroyed && tok === cardToken && speechErr) { speechErr = ''; draw(); } },
      onError: (msg) => { if (!destroyed && tok === cardToken) { speechErr = msg; draw(); } },
    });
    const mountClip = (playNow = false) => {
      if (player) {
        if (playNow) playCurrentClip();
        return;
      }
      if (ownClip) {
        isLocalClip = true;
        if (playNow) clipPending = true;
        if (clipBox.dataset.loading) return;
        clipBox.dataset.loading = '1';
        getBlob(cap.recording).then((b) => {
          if (destroyed || tok !== cardToken) return;
          if (!b) return clipBox.replaceChildren(h('div', { class: 'pad small', style: { color: '#fff' } }, 'Your recording is on another device.'));
          player = videoPlayer(clipBox, URL.createObjectURL(b), { onError: () => { if (!destroyed && tok === cardToken) { speechErr = 'Tap the video or Play again to start the sound.'; draw(); } } });
          if (clipPending) { clipPending = false; player.play(); }
        });
      } else if (clipPlayable) {
        isLocalClip = false;
        const from = Math.max(0, cap.t - 0.3);
        const end = (cap.end ?? cap.t + 5) + 0.3;
        const audio = clipPlayable.kind === 'audio';
        clipBox.classList.toggle('clip-audio', audio);
        player = mountPlayer(clipBox, clipPlayable, {
          start: cap.t, autoplay: playNow,
          onError: audio ? (e) => { if (!destroyed && tok === cardToken) { speechErr = e.code === 'blocked' ? e.message : 'This audio could not load.'; draw(); } } : undefined,
        });
        if (playNow) player.playClip(from, end);
      } else clipBox.replaceChildren(h('div', { class: 'pad small', style: { color: '#fff' } }, src?.url ? ['Open ', h('a', { href: src.url, target: '_blank', style: { color: '#fff' } }, src.title), cap?.t != null ? ` at ${formatTime(cap.t)}` : ''] : 'No clip saved for this one.'));
    };
    const playCurrentClip = () => {
      if (!player) return mountClip(true);
      if (!isLocalClip && clipPlayable) player.playClip(Math.max(0, cap.t - 0.3), (cap.end ?? cap.t + 5) + 0.3);
      else player.playClip?.(0, 9999);
    };
    const playTap = () => {
      speechErr = '';
      clipPlayed = true;
      playCurrentClip();
      const btn = root.querySelector('.clip-play');
      if (btn) fill(btn, icon('play', 14), ' Play again');
    };
    const playBtn = () => h('button', { type: 'button', class: 'btn-soft strong clip-play', style: { alignSelf: 'flex-start' }, onclick: playTap }, icon('play', 14), clipPlayed ? ' Play again' : ' Play');
    const exampleBox = (c) => c?.sentence && h('div', { class: 'ctx' },
      shown && c.before && h('span', { class: 'tiny muted' }, c.before),
      h('div', { class: 'with-speak' }, h('span', { class: 'grow', style: { fontStyle: 'italic' } }, '“', marked(c.sentence, c.span), '”'), shown && say(c.sentence, cl, 'Hear the sentence')),
      shown && c.after && h('span', { class: 'tiny muted' }, c.after),
      shown && c.en && h('span', { class: 'small muted' }, c.en));
    if (meeting) {
      drawMeeting({ face, cl, word, cap, meaning, say, entering });
      return;
    }
    // Claude's picture stands in for the English on Recall cards (unless she turned it off for this word).
    const pic = card.kind === 'produce' && word.image?.url && word.pictureCue !== false ? word.image : null;

    const front = [];
    if (card.kind === 'recognize') {
      front.push(h('span', { class: 'small muted' }, 'What does it mean?'), h('div', { class: 'with-speak' }, fitText(h('h1', { class: 'prompt big fit' }, card.front || word.lemma), { lang: cl.code }), say(card.front || word.lemma, cl)));
      if (cap?.sentence && !shown) front.push(context ? exampleBox(cap) : h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { context = true; draw(); } }, 'Need context? Show the sentence'));
    } else if (card.kind === 'produce' && pic) {
      const cleanMeaning = sanitizeProducePrompt(meaning, card.back || word.lemma);
      front.push(h('span', { class: 'small muted' }, `Say it in ${cl.name}`), h('img', { class: 'cue-pic', src: pic.thumb || pic.url, alt: 'What is this?', style: shown ? { maxHeight: '120px' } : {} }),
        card.cue && h('span', { class: 'cue-line' }, 'Cue: ', card.cue),
        shown ? h('span', { class: 'small muted' }, meaning) : h('details', { class: 'small muted' }, h('summary', null, 'Show the English'), cleanMeaning || '—'));
    } else if (card.kind === 'produce') {
      const promptText = sanitizeProducePrompt(card.front || meaning, card.back || word.lemma);
      front.push(h('span', { class: 'small muted' }, `Say it in ${cl.name}`), h('h1', { class: 'prompt' }, promptText || '(no meaning yet: add one on the word page)'),
        card.cue && h('span', { class: 'cue-line' }, 'Cue: ', card.cue));
    } else if (card.kind === 'cloze') {
      const parts = cap && clozeParts(cap);
      front.push(h('span', { class: 'small muted' }, src ? `From ${src.title}${cap.t != null ? `, ${formatTime(cap.t)}` : ''}` : 'Fill the blank'),
        parts ? h('h1', { class: 'prompt cloze' }, parts.before, h('span', { class: 'blank' }, shown ? parts.answer : '\u00A0'), parts.after) : h('h1', { class: 'prompt' }, meaning || '(fill-in sentence missing)'),
        card.cue && h('span', { class: 'cue-line' }, 'Cue: ', card.cue),
        meaning && (hint || shown ? h('span', { class: 'small muted' }, 'hint: ', cap?.text && fold(cap.text) !== word.lemma && isVerb(word.lemma) ? [h('b', null, word.lemma), ' · '] : '', meaning) : h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { hint = true; draw(); } }, 'Need a hint?')));
    } else if (card.kind === 'listen') {
      front.push(h('span', { class: 'small muted' }, src ? `From ${src.title}` : 'Listen'));
      if (clipPlayable || ownClip) {
        // No autoplay with sound (phones block it): prepare the player quietly and start from her tap.
        front.push(clipBox, playBtn());
        mountClip(false);
      } else {
        // The clip is gone (the audio was removed, or cut differently): the device's voice reads the
        // sentence instead, with her word left blank until she answers so it's still a listening card.
        const parts = cap && clozeParts(cap);
        front.push(cap?.sentence
          ? h('div', { class: 'with-speak' }, h('h1', { class: 'prompt cloze' }, parts ? [parts.before, h('span', { class: 'blank' }, shown ? parts.answer : '\u00A0'), parts.after] : cap.sentence), say(cap.sentence, cl, 'Hear the sentence'))
          : h('span', { class: 'muted' }, 'No clip saved for this one.'),
        src?.url && h('a', { class: 'small', href: src.url, target: '_blank', rel: 'noopener' }, 'Open the source ', icon('external', 13)));
      }
    } else if (card.kind === 'sign-recognize') {
      front.push(clipBox, h('h1', { class: 'prompt', style: { fontSize: '26px' } }, 'What does this sign mean?'), playBtn());
      mountClip(false);
    } else if (card.kind === 'fix') {
      front.push(h('span', { class: 'small muted' }, 'Something is off. Say it right:'), h('h1', { class: 'prompt', style: { fontWeight: 400 } }, mistake.wrong));
    } else if (card.kind === 'conj') {
      front.push(h('span', { class: 'small muted' }, TENSES[activeTense], ' · ', TENSE_ES[activeTense]),
        fitText(h('h1', { class: 'prompt big fit' }, word.lemma), { lang: cl.code }), h('div', { class: 'conj-ask' }, PERSONS[personIdx]), word.meaning && h('span', { class: 'small muted' }, word.meaning));
    } else if (card.kind === 'pattern-recognize') {
      // The pattern isn't named or marked until the answer: spotting it is part of the card.
      front.push(h('span', { class: 'small muted' }, 'What does it say?'), h('div', { class: 'with-speak' }, h('h1', { class: 'prompt', style: { fontWeight: 500 } }, shown ? pmarked : pex.text), say(pex.text, cl)));
    } else if (card.kind === 'pattern-produce') {
      front.push(h('span', { class: 'small muted' }, `Say it in ${cl.name}`), h('h1', { class: 'prompt' }, pex.en || '(no English for this sentence)'),
        hint || shown ? h('span', { class: 'small muted' }, 'hint: ', h('b', null, pat.name), pat.hint ? ` · ${pat.hint}` : '') : h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { hint = true; draw(); } }, 'Need a hint?'));
    } else if (card.kind === 'sign-produce') {
      front.push(h('span', { class: 'small muted' }, 'Sign it'), h('h1', { class: 'prompt' }, card.front || meaning || word.lemma.toUpperCase()));
    }

    const answer = [];
    if (shown) {
      if (card.kind === 'conj') {
        const t = verbTable(cl, word.lemma, word.pos);
        const row = t?.[activeTense];
        const form = row?.[personIdx] || '?';
        const ex = conjExample(word, activeTense);
        const rule = row && tenseRule(word.lemma, activeTense, row);
        answer.push(h('div', { class: 'with-speak' }, fitText(h('div', { class: 'answer fit' }, form), { lang: cl.code }), say(form, cl)),
          row && h('p', { class: 'small muted', style: { margin: 0 } }, row.map((f, i) => (i === personIdx ? h('b', { style: { color: 'var(--ink)' } }, f) : f)).flatMap((x, i) => (i ? [' · ', x] : [x]))),
          exampleBox(ex),
          rule && h('div', { class: 'tense-rule small' }, h('b', null, 'How it works'),
            h('span', null, rule.use, '.', rule.endings && [' To build it: ', rule.from, ', then add ', h('b', null, rule.endings.map((e) => `-${e}`).join(', ')), '.'], rule.note && [' ', rule.note, '.'])));
      } else if (card.kind === 'pattern-recognize') answer.push(h('div', { class: 'answer', style: { fontSize: '26px' } }, pex.en || '—'),
        h('p', { class: 'muted', style: { margin: 0 } }, h('b', null, pat.name), pat.meaning ? ` · ${pat.meaning}` : ''), pat.hint && h('p', { class: 'small muted', style: { margin: 0 } }, pat.hint));
      else if (card.kind === 'pattern-produce') answer.push(h('div', { class: 'with-speak' }, h('div', { class: 'answer', style: { fontSize: '26px', fontWeight: 500 } }, pmarked), say(pex.text, cl)),
        h('p', { class: 'muted', style: { margin: 0 } }, h('b', null, pat.name), pat.meaning ? ` · ${pat.meaning}` : ''));
      else if (card.kind === 'fix') answer.push(h('div', { class: 'answer', style: { fontSize: '30px' } }, mistake.right), alsoRight(mistake), mistake.why && h('p', { class: 'muted', style: { margin: 0 } }, mistake.why),
        store.get(`mistake:${card.mistakeId}`) && h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => mistakeSheet(app, cl, store.get(`mistake:${card.mistakeId}`)) }, 'Edit'));
      else if (card.kind === 'recognize') answer.push(h('div', { class: 'abox' }, word.image?.url && word.pictureCue !== false && h('img', { class: 'abox-pic', src: word.image.thumb || word.image.url, alt: '' }),
        h('div', { class: 'stack', style: { gap: '4px', minWidth: 0 } }, fitText(h('div', { class: 'answer fit' }, card.back || meaning || '—')), word.grammar && h('span', { class: 'small muted' }, word.grammar))));
      else if (card.kind === 'sign-produce') {
        answer.push(fitText(h('div', { class: 'answer fit' }, card.back || word.lemma.toUpperCase())), clipBox, playBtn());
        mountClip(false);
      } else if (card.kind === 'sign-recognize') answer.push(fitText(h('div', { class: 'answer fit' }, card.back || word.lemma.toUpperCase())), meaning && h('p', { class: 'muted', style: { margin: 0 } }, meaning));
      else {
        const sub = [cap?.text && word.lemma !== cap.text && card.kind !== 'produce' ? word.lemma : '', word.pos, card.kind === 'produce' ? '' : meaning].filter(Boolean).join(' · ');
        const said = card.back || (cap?.text && card.kind !== 'produce' ? cap.text : word.lemma);
        answer.push(h('div', { class: 'with-speak' }, fitText(h('div', { class: 'answer fit' }, said), { lang: cl.code }), say(said, cl)), sub && h('p', { class: 'muted', style: { margin: 0 } }, sub),
          card.kind === 'produce' && word.grammar && h('p', { class: 'small muted', style: { margin: 0 } }, word.grammar),
          (card.kind === 'produce' || card.kind === 'cloze') && word.contrast && h('p', { class: 'small muted', style: { margin: 0 } }, h('b', { style: { color: 'var(--ink)' } }, 'Contrast: '), word.contrast));
      }
      if (card.kind !== 'cloze' && !pat && cap?.sentence) answer.push(exampleBox(cap)); // after answering, the sentence sits with the answer
      const where = [src?.title, cap?.t != null ? formatTime(cap.t) : '', cap?.example ? 'example' : cap && !src ? 'saved ' + new Date(cap.createdAt).toLocaleDateString() : ''].filter(Boolean).join(' · ');
      if (card.kind !== 'fix' && card.kind !== 'conj' && !pat) answer.push(h('span', { class: 'small muted' }, where, where ? ' · ' : '', h('a', { href: `#/l/${card.lang}/word/${encodeURIComponent(word.lemma)}`, style: { fontWeight: 700 } }, 'Edit')));
    }

    const track = card.kind === 'fix' || card.kind === 'conj' ? null : stageTrack(stage);
    const leech = q.isScheduled(card) && (card.fsrs.lapses || 0) >= LEECH;
    const leechNote = leech && h('div', { class: 'leech small' }, h('b', null, 'This one keeps slipping. '), pat
      ? 'Try writing it into your next diario entry: using it is what makes it stick.'
      : ['Try a new angle: a picture, a mnemonic or your own sentence on ', h('a', { href: `#/l/${card.lang}/word/${encodeURIComponent(word.lemma)}` }, 'its page'), '.']);

    // Typed answers (optional): the word for Recall and Fill-in cards, accents never count.
    const canType = typing() && ['produce', 'cloze', 'fix', 'conj', 'pattern-produce'].includes(card.kind);
    const parts = card.kind === 'cloze' && cap ? clozeParts(cap) : null;
    const isSynKind = (card.kind === 'produce' || card.kind === 'cloze') && !pat && !!word.lemma;
    const candidates = isSynKind ? findOverlapCandidates(word, q.words(store, card.lang), card.dismissAlts || []) : [];
    const rights = pat
      ? [pex.text, ...(pex.alts || [])]
      : card.kind === 'conj'
        ? [verbTable(cl, word.lemma, word.pos)?.[activeTense]?.[personIdx]]
        : card.kind === 'fix'
          ? mistakeAnswers(mistake)
          : card.kind === 'cloze'
            ? [parts?.answer, card.back]
            : [card.back, word.lemma, ...caps.map((c) => c.text)];
    const targetWord = (card.kind === 'cloze' ? parts?.answer : card.back) || word.lemma || '';
    let field = null;
    if (canType) {
      field = h('input', {
        class: `inp typed${retryNote ? ' nudge' : ''}`, value: shown ? (typed?.text || '') : draft,
        placeholder: card.kind === 'fix' ? 'Type the right version' : retryNote?.kind === 'alt' ? 'Try the other word…' : 'Type it (accents optional)',
        autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', lang: cl.code || null, 'aria-label': 'Your answer', disabled: shown || null,
        oninput: (e) => { draft = e.target.value; },
        onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); check(); } },
      });
    }
    function openCueSheet() {
      const firstChar = targetWord.trim().slice(0, 1);
      const cueInp = uiInput({ value: card.cue || '', placeholder: firstChar ? `e.g. "neat slice" or "starts with ${firstChar}"` : 'Short cue shown under the prompt' });
      const s = sheet(h('div', { class: 'stack' },
        h('div', { class: 'sheet-head' }, h('h2', null, 'Edit cue'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
        h('p', { class: 'small muted', style: { margin: 0 } }, 'Shown quietly under the prompt so you know this card wants ', h('b', { style: { color: 'var(--ink)' } }, targetWord || word.lemma), '.'),
        uiField('Cue', cueInp),
        firstChar && h('div', { class: 'row wrap', style: { gap: '8px' } },
          smallButton(`Use “starts with ${firstChar}”`, { class: 'btn-small plain', onclick: () => { cueInp.value = `starts with ${firstChar}`; cueInp.focus(); } }),
          card.cue && smallButton('Clear cue', { class: 'btn-small plain', onclick: () => { cueInp.value = ''; } })),
        roseButton('Save cue', {
          onclick: () => {
            const nextCue = cueInp.value.trim() || null;
            store.update(`card:${card.id}`, (x) => x && { ...x, cue: nextCue });
            card = { ...card, cue: nextCue };
            feel.check(store);
            s.close();
            draw();
            toast(nextCue ? 'Cue saved.' : 'Cue cleared.');
          },
        })), { label: 'Edit cue' });
      requestAnimationFrame(() => cueInp.focus());
    }
    function skipUngraded() {
      if (grading) return;
      skippedThisRun.add(card.id);
      if (practice) practice.shift();
      feel.flip(store);
      toast('Skipped for now — schedule untouched.');
      enterAnim = 'rise';
      next();
    }
    function check() {
      if (!field) return;
      draft = field.value;
      if (isSynKind) {
        const res = classifyAnswer({
          typed: field.value,
          rights,
          kind: card.kind,
          word,
          clozeAnswer: parts?.answer,
          acceptAlso: card.acceptAlso || [],
          candidates,
          lemmatizer: q.lemmatizer(store, card.lang),
        });
        if (res.status === 'target') {
          typed = { text: field.value, right: true };
          retryNote = null;
          feel.check(store);
          shown = true;
          justRevealed = true;
          draw();
          return;
        }
        if (res.status === 'wrong-form' && retryNote?.kind !== 'wrong-form') {
          feel.tap(store);
          typed = { text: field.value, right: false };
          retryNote = { kind: 'wrong-form', message: 'Right word — match the form in the sentence.' };
          draw();
          return;
        }
        if (res.status === 'alt') {
          deferredSiblings.add(`word:${card.lang}:${fold(res.matched)}`);
          if (altCount === 0) {
            altCount = 1;
            feel.tap(store);
            typed = null;
            draft = '';
            retryNote = {
              kind: 'alt',
              matched: res.matched,
              message: card.kind === 'cloze'
                ? `“${res.matched}” fits here too — your source used another word.`
                : `Yes, “${res.matched}” fits — try the other word.`,
              showFirstLetter: false,
            };
            draw();
            return;
          }
          altReveal = { matched: res.matched };
          typed = { text: field.value, right: false, alt: res.matched };
          retryNote = null;
          feel.flip(store);
          shown = true;
          justRevealed = true;
          draw();
          return;
        }
        if (res.status === 'candidate') {
          deferredSiblings.add(`word:${card.lang}:${res.word.lemma}`);
          candHit = { word: res.word, shared: res.shared, resolved: null };
          typed = { text: field.value, right: false, candidate: res.word.lemma };
          retryNote = null;
          feel.flip(store);
          shown = true;
          justRevealed = true;
          draw();
          return;
        }
        typed = { text: field.value, right: false };
        retryNote = null;
        feel.flip(store);
        shown = true;
        justRevealed = true;
        draw();
        return;
      }
      typed = { text: field.value, right: answerMatches(field.value, rights) };
      if (card.kind === 'fix' && !typed.right) missedInRun.add(card.id);
      // A pattern card: her own sentence counts if it uses the pattern (there's more than one right way).
      if (pat && !typed.right && pat.match && q.patternSpan(store, card.lang, pat, field.value)) typed.close = true;
      if (typed.right || typed.close) feel.check(store);
      else feel.flip(store);
      shown = true;
      justRevealed = true;
      draw();
    }
    function reveal(asGiveUp = false) {
      if (shown) return;
      if (asGiveUp === true) gaveUp = true;
      if (gaveUp && card.kind === 'fix') missedInRun.add(card.id);
      if (retryNote?.kind === 'alt') altReveal = { matched: retryNote.matched };
      retryNote = null;
      feel.flip(store);
      shown = true;
      justRevealed = true;
      draw();
    }

    const leave = (exitCls, delay) => flyOff(face, exitCls, delay, () => { done++; });
    const grade = (g) => {
      if (grading) return;
      grading = true;
      const beforeStage = stage;
      const prevStartOn = card.wordKey ? (store.get(card.wordKey)?.startOn ?? null) : null;
      undo = { card, reviewAt: Date.now(), prevStartOn, tense: activeTense, personIdx, wasMissed: missedInRun.has(card.id) };
      if (g === 1 && card.kind === 'fix') missedInRun.add(card.id);
      const label = pat ? pat.name : (word.lemma || (mistake?.wrong ? mistake.wrong.slice(0, 28) : 'Mistake'));
      results.push({ lemma: pat ? pat.name : word.lemma, label, pattern: !!pat, mistake: card.kind === 'fix' && !word.lemma, lang: card.lang, grade: g, leech: q.isScheduled(card) && (card.fsrs.lapses || 0) + (g === 1 && card.fsrs.state === 'review' ? 1 : 0) >= LEECH });
      if (practice) {
        if (card.kind === 'conj') practiceAttempts.set(card.id, (practiceAttempts.get(card.id) || 0) + 1);
        practice.shift();
        if (g === 1) practice.push(card); // missed ones come round again before the end
      } else q.recordReview(store, card, g, undo.reviewAt, { tense: activeTense });

      streak = g >= 3 ? streak + 1 : 0;
      let promoted = null;
      if (!practice && card.kind !== 'fix' && card.kind !== 'conj') {
        const afterStage = pat
          ? (q.patterns(store, card.lang).find((p) => p.key === card.patternKey)?.stage ?? beforeStage)
          : (q.stageMap(store, card.lang).get(word.lemma) ?? beforeStage);
        if (afterStage > beforeStage && afterStage <= 4) {
          promoted = { label: pat ? pat.name : word.lemma, stage: ['New', 'Seen', 'Recognize', 'Recall', 'Use', 'Known'][afterStage] };
        }
      }
      lastStageUp = promoted;
      if (promoted) feel.stageUp(store);
      else feel.grade(store, g, Math.max(0, streak - 1));

      const exitCls = ['exit-again', 'exit-hard', 'exit-good', 'exit-easy'][g - 1] || 'exit-good';
      leave(exitCls, feel.isReducedMotion() ? 0 : (g === 1 ? 230 : 195));
    };
    // "Got it" on a mistake: only in Practice, and only when she got it right the first time this run.
    const canRetire = shown && practice && card.kind === 'fix' && !isResolved(mistake)
      && !!store.get(`mistake:${card.mistakeId}`) && !missedInRun.has(card.id) && (canType ? !!typed?.right : !gaveUp);
    const retire = () => {
      if (grading) return;
      grading = true;
      const now = Date.now();
      undo = { card, reviewAt: now, retired: true, prevResolvedAt: mistake.resolvedAt ?? null };
      results.push({ lemma: word.lemma, label: word.lemma || mistake.wrong.slice(0, 28), pattern: false, mistake: !word.lemma, lang: card.lang, grade: 3, leech: false });
      store.update(`mistake:${card.mistakeId}`, (x) => x && { ...x, resolvedAt: now, updatedAt: now });
      const i = practice.findIndex((c) => c.id === card.id);
      if (i >= 0) practice.splice(i, 1);
      streak++;
      feel.grade(store, 3, Math.max(0, streak - 1));
      leave('exit-good', feel.isReducedMotion() ? 0 : 195);
    };
    const labels = [['Again', 'again'], ['Hard', 'hard'], ['Good', 'is-good'], ['Easy', 'easy']];
    // A typed answer suggests a grade (Good when right, Again when missed); "I don't know: show me" suggests Again. Enter takes it.
    const suggested = typed ? (typed.right || typed.close ? 3 : 1) : gaveUp ? 1 : 3;
    const grades = h('div', { class: 'grades' }, labels.map(([name, cls], i) => h('button', { class: `grade ${cls}${i + 1 === suggested ? ' good' : ''}`, onclick: () => grade(i + 1) },
      h('b', null, name),
      h('span', null, practice ? (i === 0 ? 'come back' : 'done') : whenLabel(opts[i + 1].due, now)),
      h('i', { class: 'gkey' }, String(i + 1)))));
    const verdict = (typed || altReveal) && (
      (typed?.alt || altReveal)
        ? h('div', { class: 'verdict cued' }, h('b', null, `You wrote “${typed?.alt || altReveal.matched}”`), ' · it fits this cue too')
        : typed?.candidate
          ? h('div', { class: 'verdict cued' }, h('b', null, `You wrote “${typed.candidate}”`), ' · another word for this in your bank')
          : h('div', { class: `verdict${typed.right || typed.close ? ' right' : ''}` }, typed.close ? [h('b', null, 'You used the pattern'), ' · compare with the sentence below'] : typed.right ? h('b', null, 'Right') : [h('b', null, 'Not quite'), typed.text.trim() ? [' · you wrote ', h('i', null, typed.text.trim())] : ''], typed.right ? ' · accents never count' : '')
    );
    const nudgeBox = !shown && retryNote && h('div', { class: 'alt-nudge', role: 'status' },
      h('span', { class: 'small' }, h('b', null, retryNote.message)),
      retryNote.kind === 'alt' && h('div', { class: 'row wrap', style: { gap: '8px' } },
        retryNote.showFirstLetter
          ? h('span', { class: 'tiny muted' }, 'Starts with ', h('b', { style: { color: 'var(--ink)' } }, targetWord.slice(0, 1).toUpperCase()))
          : targetWord && smallButton('First letter', { class: 'btn-small plain', onclick: () => { retryNote = { ...retryNote, showFirstLetter: true }; feel.tap(store); draw(); } }),
        smallButton('Show answer', { class: 'btn-small plain', onclick: reveal })));
    const candBar = shown && candHit && !candHit.resolved && h('div', { class: 'cand-bar' },
      h('span', { class: 'small' }, h('b', null, candHit.word.lemma), ` also means “${candHit.shared}”. Accept it as an alternative for this card next time?`),
      h('div', { class: 'row wrap', style: { gap: '6px' } },
        smallButton('Yes, next time', {
          class: 'btn-small solid',
          onclick: () => {
            const alts = [...new Set([...(card.acceptAlso || []), candHit.word.lemma])];
            store.update(`card:${card.id}`, (x) => x && { ...x, acceptAlso: alts });
            card = { ...card, acceptAlso: alts };
            candHit = { ...candHit, resolved: 'accepted' };
            feel.check(store);
            draw();
            toast(`Next time “${candHit.word.lemma}” will nudge you to try the other word.`);
          },
        }),
        smallButton('Edit cue', { class: 'btn-small plain', onclick: openCueSheet }),
        h('button', {
          class: 'btn-link tiny', style: { color: 'var(--muted)', marginLeft: '4px' },
          onclick: () => {
            const dis = [...new Set([...(card.dismissAlts || []), candHit.word.lemma])];
            store.update(`card:${card.id}`, (x) => x && { ...x, dismissAlts: dis });
            card = { ...card, dismissAlts: dis };
            candHit = { ...candHit, resolved: 'dismissed' };
            feel.tap(store);
            draw();
          },
        }, 'No')));
    const showCollisionTools = shown && isSynKind && (altReveal || candHit || card.cue || card.acceptAlso?.length > 0 || candidates.length > 0 || (!typed && !gaveUp));
    const collisionBar = showCollisionTools && h('div', { class: 'row wrap between', style: { gap: '8px', marginTop: '2px' } },
      (altReveal || candHit?.resolved === 'accepted' || (!typed && !gaveUp))
        ? h('button', { class: 'btn-link small', style: { color: 'var(--slate)' }, onclick: skipUngraded }, !typed ? 'I said another valid word (skip)' : 'Skip for now (ungraded)')
        : h('span'),
      h('button', { class: 'btn-link small', style: { color: 'var(--muted)' }, onclick: openCueSheet }, card.cue ? 'Edit cue' : '+ Add cue'));
    const panel = h('section', { class: `rpanel${justRevealed ? ' just-revealed' : ''}` },
      shown
        ? [verdict, ...answer.filter(Boolean), candBar, leechNote, grades, collisionBar,
          canRetire && h('button', { type: 'button', class: 'btn-link small', style: { alignSelf: 'center', color: 'var(--muted)' }, onclick: retire }, 'Got it — retire this mistake')]
        : [h('span', { class: 'small muted' }, canType ? 'Your answer' : 'Answer'), field, nudgeBox, !nudgeBox && h('p', { class: 'small', style: { margin: 0, color: '#44555D' } }, NUDGE[card.kind]),
          roseButton(canType ? 'Check' : 'Show answer', { onclick: () => (canType ? check() : reveal()) }),
          canType && !nudgeBox && h('button', { class: 'btn-link small', style: { alignSelf: 'center' }, onclick: () => reveal(true) }, "I don't know: show me"),
          h('span', { class: 'tiny muted keys-hint' }, canType ? 'Enter to check' : 'Space to show')]);
    justRevealed = false;
    const speechNote = speechErr && h('div', { class: 'leech small', role: 'status' }, speechErr);
    face.append(h('div', { class: 'rprompt' }, h('span', { class: 'tag glass rkind' }, h('b', null, kindName), ' · ', dir(cl)), q.isLowPriority(store, card) && h('span', { class: 'tag glass rlow', title: 'Low priority: it waited until your other new words were done' }, icon('clock', 12), ' Low priority'), track, ...front.filter(Boolean), speechNote), panel);
    if (field && !shown && matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => field.focus({ preventScroll: false }));
    if (shown && matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => root.querySelector('.grade.good')?.focus({ preventScroll: true }));
    mountCard(face, cl);
  }

  /** The card flies off, then the next one comes in. */
  function flyOff(face, exitCls, delay, before = () => {}) {
    const finish = () => {
      grading = false;
      enterAnim = 'rise';
      before();
      next();
    };
    if (delay) {
      face.classList.remove('enter-rise', 'enter-undo');
      face.classList.add(exitCls);
      face.parentElement?.classList.add('is-exiting');
      setTimeout(finish, delay);
    } else finish();
  }

  /** A brand-new word: what it is and what it means, before it's ever asked. */
  function drawMeeting({ face, cl, word, cap, meaning, say, entering }) {
    const key = card.wordKey;
    const choose = (exitCls, act) => {
      if (grading) return;
      grading = true;
      undo = { card, meet: true, word: store.get(key), wasUntil: metUntil.get(key) };
      act();
      flyOff(face, exitCls, feel.isReducedMotion() ? 0 : 195);
    };
    const learn = () => choose('exit-good', () => { q.meetWord(store, key); metUntil.set(key, step + 1 + MEET_GAP); feel.check(store); });
    const notNow = () => choose('exit-hard', () => { q.bumpWord(store, key); feel.tap(store); });
    const known = () => choose('exit-easy', () => { q.markKnown(store, card.lang, word.lemma); feel.tap(store); });
    const spark = (c) => h('i', { class: `spark ${c}`, 'aria-hidden': 'true' });
    const pic = word.image?.url && word.pictureCue !== false ? word.image : null;
    face.classList.add('meet');
    if (entering !== 'undo') face.classList.add('pop'); // Undo flies the card back in: no second fanfare
    face.append(
      h('div', { class: 'rprompt' }, spark('a'), spark('b'), spark('c'), spark('d'),
        h('span', { class: 'new-badge', lang: cl.code || null }, h('i', { class: 'spark', 'aria-hidden': 'true' }), cl.code === 'es' ? '¡Palabra nueva!' : 'New word!'),
        h('div', { class: 'with-speak' }, fitText(h('h1', { class: 'prompt big fit' }, word.lemma), { lang: cl.code }), say(word.lemma, cl)),
        cap?.sentence && h('div', { class: 'ctx' },
          h('span', { class: 'small muted' }, cap.example ? 'In a sentence' : 'Where you met it'),
          h('div', { class: 'with-speak' }, h('span', { class: 'grow', style: { fontStyle: 'italic' }, lang: cl.code || null }, '“', marked(cap.sentence, cap.span), '”'), say(cap.sentence, cl, 'Hear the sentence')),
          cap.en && h('span', { class: 'small muted' }, cap.en)),
        speechErr && h('div', { class: 'leech small', role: 'status' }, speechErr)),
      h('section', { class: 'rpanel' },
        h('span', { class: 'small muted' }, 'What it means'),
        h('div', { class: 'abox' }, pic && h('img', { class: 'abox-pic', src: pic.thumb || pic.url, alt: '' }),
          h('div', { class: 'stack', style: { gap: '4px', minWidth: 0 } },
            meaning ? fitText(h('div', { class: 'answer fit' }, meaning)) : h('a', { href: `#/l/${card.lang}/word/${encodeURIComponent(word.lemma)}` }, 'No meaning yet: add one'),
            word.grammar && h('span', { class: 'small muted' }, word.grammar))),
        h('button', { type: 'button', class: 'btn-coral full meet-learn', onclick: learn }, 'Learn it'),
        h('button', { type: 'button', class: 'meet-later', onclick: notNow }, 'Not now'),
        h('button', { type: 'button', class: 'btn-link small meet-known', onclick: known }, 'I know it'),
        h('span', { class: 'tiny muted meet-hint' }, 'Learn it: first try in a few cards. Not now: back of the line.')));
    mountCard(face, cl);
  }

  /** The card on its stack, under the progress bar. */
  function mountCard(face, cl) {
    const remaining = queueNow().length;
    const all = Math.max(total0, done + remaining);
    const stack = h('div', { class: 'rcard-stack' },
      remaining > 2 && h('div', { class: 'rcard-plate p2', 'aria-hidden': 'true' }),
      remaining > 1 && h('div', { class: 'rcard-plate p1', 'aria-hidden': 'true' }),
      face);
    const stagePill = lastStageUp && h('span', { class: 'stage-up-toast', role: 'status' }, '↑ ', lastStageUp.label, ' → ', lastStageUp.stage);
    lastStageUp = null;
    root.replaceChildren(h('div', { class: 'screen review-screen has-nav' },
      h('main', { class: 'col' },
        h('div', { class: 'row review-top', style: { gap: '12px' } },
          h('a', { class: 'round glass', href: back, 'aria-label': 'End review' }, icon('close', 18)),
          h('div', { class: 'progress' }, h('div', { style: { width: `${Math.round((done / Math.max(1, all)) * 100)}%` } })),
          h('b', { class: 'rcount' }, `${done} / ${all}`),
          stagePill,
          !langId && h('span', { class: 'tag glass rtag' }, cl.name),
          practice && h('span', { class: 'tag glass rtag', title: 'Practice: your schedule stays as it is' }, h('b', null, 'Practice')),
          undo && h('button', { class: 'pill-btn glass rtoggle', title: 'Undo the last answer', onclick: undoLast }, h('span', { 'aria-hidden': 'true' }, '↶'), ' Undo')),
        stack),
      deepNav(langId || undefined)));
  }

  function undoLast() {
    if (!undo || grading) return;
    if (undo.meet) return undoMeeting();
    const { card: prev, reviewAt, prevStartOn, tense: prevTense, personIdx: prevPerson, retired, prevResolvedAt, wasMissed } = undo;
    if (practice) {
      if (retired) store.update(`mistake:${prev.mistakeId}`, (x) => x && { ...x, resolvedAt: prevResolvedAt, updatedAt: Date.now() });
      else if (!wasMissed) missedInRun.delete(prev.id); // a slip of the finger on Again
      if (prev.kind === 'conj') practiceAttempts.set(prev.id, Math.max(0, (practiceAttempts.get(prev.id) || 1) - 1));
      const i = practice.lastIndexOf(prev);
      if (i >= 0 && results.at(-1)?.grade === 1) practice.splice(i, 1);
      practice.unshift(prev);
    } else {
      store.put(`card:${prev.id}`, prev);
      store.remove(`review:${prev.id}:${reviewAt}`);
      if (prev.wordKey && prevStartOn != null) store.update(prev.wordKey, (w) => w && { ...w, startOn: prevStartOn });
    }
    results.pop();
    done = Math.max(0, done - 1);
    donePlayed = false;
    undo = null;
    resetCardState();
    enterAnim = 'undo';
    lastStageUp = null;
    feel.flip(store);
    card = prev;
    meeting = false;
    if (card.kind === 'conj') {
      cardTense = prevTense;
      cardPersonIdx = prevPerson;
    }
    draw();
    toast('Undone.');
  }

  /** Take back Learn it, Not now or I know it: the word goes back to how it was, and is shown again. */
  function undoMeeting() {
    const { card: prev, word, wasUntil } = undo;
    if (word) store.put(prev.wordKey, word);
    wasUntil ? metUntil.set(prev.wordKey, wasUntil) : metUntil.delete(prev.wordKey);
    undo = null;
    step--;
    donePlayed = false;
    resetCardState();
    enterAnim = 'undo';
    feel.flip(store);
    card = prev;
    meeting = true;
    draw();
    toast('Undone.');
  }

  /** What to look at again from this session: the ones she missed, and any that keep slipping. */
  function summary() {
    const key = (r) => `${r.lang}:${r.pattern ? 'p' : r.mistake ? 'm' : 'w'}:${r.label}`;
    const missed = [...new Map(results.filter((r) => r.grade === 1).map((r) => [key(r), r])).values()];
    const leeches = [...new Map(results.filter((r) => r.leech).map((r) => [key(r), r])).values()];
    if (!missed.length && !leeches.length) return done ? h('p', { class: 'muted', style: { margin: 0 } }, 'Nothing missed. Lovely.') : null;
    const link = (r) => h('a', {
      class: 'pill', style: { fontSize: '14px', padding: '4px 10px' },
      href: r.pattern ? `#/l/${r.lang}/words?stage=patterns` : r.mistake || !r.lemma ? `#/l/${r.lang}/words?stage=mistakes` : `#/l/${r.lang}/word/${encodeURIComponent(r.lemma)}`,
    }, r.label);
    return h('div', { class: 'stack s' },
      missed.length > 0 && [h('span', { class: 'small muted' }, 'Look at these again'), h('div', { class: 'row wrap', style: { gap: '6px' } }, missed.map(link))],
      leeches.length > 0 && [h('span', { class: 'small muted' }, 'Keep slipping: give them a picture, a mnemonic or your own sentence'), h('div', { class: 'row wrap', style: { gap: '6px' } }, leeches.map(link))]);
  }

  function doneScreen() {
    if (done > 0 && !donePlayed) {
      donePlayed = true;
      feel.complete(store);
    }
    const later = q.laterToday(store, langId);
    const known = q.knownKeys(store, langId);
    const soonest = q.cards(store, langId).filter((c) => !c.suspended && q.isScheduled(c) && !q.isCardResting(store, c) && !(c.wordKey && known.has(c.wordKey)) && c.fsrs.state !== 'new' && c.fsrs.due > Date.now()).sort((a, b) => a.fsrs.due - b.fsrs.due)[0];
    const mins = soonest ? Math.max(1, Math.round((soonest.fsrs.due - Date.now()) / 60_000)) : null;
    const remembered = results.filter((r) => r.grade >= 3).length;
    const pct = done ? Math.round((remembered / done) * 100) : 0;
    const doneNumEl = h('b', null, String(done));
    const pctNumEl = h('b', null, `${pct}%`);
    if (done > 0) {
      requestAnimationFrame(() => {
        feel.animateCount(doneNumEl, done);
        feel.animateCount(pctNumEl, pct, { suffix: '%', duration: 480 });
      });
    }
    return screen({
      back: { href: back, label: backLabel }, tag: l?.name,
      title: done ? '¡Listo!' : practice ? 'Nothing to practice' : 'Nothing due',
      body: h('section', { class: 'card pad stack done-card' },
        done > 0 && h('div', { class: 'progress thin' }, h('div', { style: { width: '100%' } })),
        done > 0 && h('div', { class: 'done-stats' },
          h('div', { class: 'done-stat' }, doneNumEl, h('span', { class: 'tiny muted' }, practice ? 'practised' : 'reviewed')),
          h('div', { class: 'done-stat' }, pctNumEl, h('span', { class: 'tiny muted' }, `${remembered} remembered`))),
        practice && !done && h('p', { style: { margin: 0 } }, query.kind === 'fix' ? 'No past mistakes left to practise. Retired ones stay under Words › Mistakes.' : 'Nothing matches that. Try a wider filter on the Study page.'),
        !done && h('p', { style: { margin: 0, fontSize: '17px' } }, 'Nothing is waiting right now.'),
        summary(),
        (undo?.retired || undo?.meet) && smallButton(undo.meet ? '↶ Undo' : '↶ Undo “Got it”', { style: { alignSelf: 'flex-start' }, onclick: undoLast }),
        !practice && later > 0 && h('p', { class: 'muted', style: { margin: 0 } }, `${later} come back later today${mins && mins < 60 ? ` (the next in ${mins} min)` : ''}: short gaps while they're new.`),
        !practice && mins != null && mins < 20 && ghostButton('Do the next one now', { onclick: () => { donePlayed = false; enterAnim = 'rise'; resetCardState(); meeting = false; card = soonest; pinConjPrompt(card); draw(); } })),
      foot: roseButton(`Back to ${backLabel} →`, { href: back }),
    });
  }

  const onKey = (e) => {
    if ((!card && !undo?.retired && !undo?.meet) || grading || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('.sheet-wrap') || e.target.closest('input, textarea')) return;
    if (!card) { // the last card was a "Got it" or a new word: Z still takes it back
      if (e.key === 'z' || e.key === 'Z') undoLast();
      return;
    }
    if (meeting && (e.key === ' ' || e.key === 'Enter')) {
      if (e.repeat || e.target.closest('button, a, summary, select')) return;
      e.preventDefault();
      if (e.key === 'Enter') root.querySelector('.meet-learn')?.click();
    } else if (!shown && (e.key === ' ' || e.key === 'Enter') && !root.querySelector('.typed') && !e.target.closest('button, a, summary, select')) {
      e.preventDefault();
      feel.flip(store);
      shown = true;
      justRevealed = true;
      draw();
    } else if (shown && e.key === 'Enter' && document.activeElement?.classList.contains('grade')) {
      // Enter on the suggested grade: the browser clicks the focused button.
    } else if (shown && ['1', '2', '3', '4'].includes(e.key)) {
      root.querySelectorAll('.grade')[Number(e.key) - 1]?.click();
    } else if ((e.key === 'z' || e.key === 'Z') && undo) {
      undoLast();
    } else if (e.key === 'h' || e.key === 'H') {
      root.querySelector('.rprompt .with-speak button, .rpanel .with-speak button')?.click(); // hear it
    }
  };
  document.addEventListener('keydown', onKey);
  // Time spent reviewing logs itself (per language of the cards seen).
  // Saved as it goes; it waits until a card is answered, so it knows the language.
  const clock = activeTimer(recentlyActive, (s) => { const lang = langId || results.at(-1)?.lang; if (!results.length || !lang) return false; q.logAutoTime(store, lang, 'Review', s, { carry: timeCarry }); });
  const logClock = () => clock.stop();
  // Phones: when the keyboard slides up, keep the focused answer field scrolled into view
  // (main.js owns the global --kb CSS variable so Review and Diario stay in sync).
  const vv = window.visualViewport;
  const onViewport = () => {
    const kb = vv ? Math.max(0, innerHeight - vv.height) : 0;
    if (kb > 80) root.querySelector('.typed:focus')?.scrollIntoView({ block: 'center' });
  };
  vv?.addEventListener('resize', onViewport);
  next();
  return {
    el: root,
    update: () => {
      if (!card || grading) return; // mid-exit: the next card is about to draw anyway
      if (card.kind === 'fix') {
        if (!store.get(`card:${card.id}`) || !store.get(`mistake:${card.mistakeId}`)) {
          if (practice && practice[0]?.id === card.id) practice.shift();
          next();
          return;
        }
        if (shown) draw();
      } else if (card.kind === 'conj' && shown) {
        draw();
      }
    },
    destroy: () => {
      destroyed = true;
      stopSpeech();
      logClock();
      vv?.removeEventListener('resize', onViewport);
      document.removeEventListener('keydown', onKey);
      player?.destroy();
    },
  };
}
