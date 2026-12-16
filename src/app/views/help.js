// "How Palabrista works": the ? in the header, the ? key, and once by itself the first time.
// Two short pages, then Shortcuts and tips.

import { h, fill, sheet, icon } from '../ui.js';

const SEEN = 'palabrista.helpSeen';
export const helpSeen = () => !!localStorage.getItem(SEEN);

const step = (n, title, text) => h('div', { class: 'help-step' }, h('span', { class: 'help-n' }, n), h('div', null, h('b', null, title), ' ', h('span', { class: 'muted' }, text)));

const PAGES = [
  {
    label: '1 · The daily loop',
    steps: [
      ['Watch, read, listen.', 'Add a show, video or book to your Library. Real things you enjoy are the lessons.'],
      ["Tap a word you don't know.", "It's saved with the sentence and the moment you met it, and becomes cards."],
      ['Study a little every day.', "Cards come back just before you'd forget them. Grade honestly: Again is useful, not a failure."],
      ['Watch words grow.', 'Seen → Recognize (you know it when you see it) → Recall (you can say it) → Use (you wrote it in your diario). Each word shows its next step.'],
    ],
  },
  {
    label: '2 · Making it yours',
    steps: [
      ['Use them.', "Write a few lines in your diario with words you're learning. Writing a word is what moves it to Use."],
      ['Set goals that mean something to you.', 'Say what you want to be able to do, like "watch Valeria without subtitles", and Palabrista helps you get there.'],
      ["Hear how far you've come.", 'Once a month, record yourself talking for a minute (the time capsule) and play it next to your first one.'],
    ],
  },
];

const KEYS = [
  ['Show the answer', ['Space']],
  ['Again · Hard · Good · Easy', ['1', '2', '3', '4']],
  ['Pressed the wrong grade? Take it back', ['Z']],
  ['Add something', ['A']],
  ['Go to Today · Words · Study · Diario · Library', ['G', 'then', 'T', 'W', 'S', 'D', 'L']],
  ['This help', ['?']],
];

const TIPS = [
  ['Ten minutes a day beats an hour on Sunday.', 'Cards are timed for daily visits.'],
  ['Already know a word?', 'Mark it known and it stops coming up in review and in your Library to-dos.'],
  ['Save words from anywhere.', 'The browser extension (Alt Shift P picks a word from the caption line) and the iPhone Share sheet send words to your inbox. Set them up in Settings.'],
  ['What do A1 to C2 mean?', 'The Goals page (More → Goals) explains the levels in plain words, with can-do lists for each.'],
  ['Let an AI assistant fill in the rest.', 'Connect any assistant that supports connectors (MCP) in Settings, and it can add examples, grammar notes and pictures to new words.'],
];

export function openHelp(start = 0) {
  localStorage.setItem(SEEN, '1');
  const body = h('div', { class: 'stack', style: { gap: '12px' } });
  const s = sheet(body, { label: 'How Palabrista works' });
  body.closest('.sheet')?.classList.add('help');
  const head = (title, sub) => h('div', { class: 'sheet-head' },
    h('div', { class: 'stack', style: { gap: '12px', alignItems: 'flex-start' } }, h('h2', { class: 'help-title' }, title), sub),
    h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16)));
  const dots = (i) => h('div', { class: 'help-dots', 'aria-label': `Page ${i + 1} of 2` }, PAGES.map((_, k) => h('span', { class: k === i ? 'on' : '' })));
  const page = (i) => {
    const p = PAGES[i];
    let n = PAGES.slice(0, i).reduce((a, x) => a + x.steps.length, 0);
    fill(body,
      head('How Palabrista works', h('span', { class: 'help-pill' }, p.label)),
      p.steps.map(([t, x]) => step(++n, t, x)),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        dots(i),
        h('span', { class: 'grow' }),
        i > 0 ? h('button', { class: 'btn-small', onclick: () => page(i - 1) }, '← Back') : h('button', { class: 'btn-small', onclick: tips }, 'Shortcuts and tips'),
        i < PAGES.length - 1 ? h('button', { class: 'btn-small solid', onclick: () => page(i + 1) }, 'Next: making it yours →') : h('button', { class: 'btn-small solid', onclick: () => s.close() }, 'Got it')));
  };
  const tips = () => fill(body,
    head('Shortcuts and tips', h('button', { class: 'btn-link small', onclick: () => page(0) }, '← How Palabrista works')),
    h('h3', null, 'Keyboard'),
    h('div', { class: 'stack s' }, KEYS.map(([what, keys]) => h('div', { class: 'row between help-key' }, h('span', null, what), h('span', { class: 'row', style: { gap: '4px' } }, keys.map((k) => (k === 'then' ? h('span', { class: 'tiny muted' }, 'then') : h('kbd', null, k))))))),
    h('h3', { style: { marginTop: '6px' } }, 'Tips'),
    TIPS.map(([t, x]) => h('div', { class: 'help-step' }, h('div', null, h('b', null, t), ' ', h('span', { class: 'muted' }, x)))),
    h('a', { class: 'btn-small', href: '#/settings?s=capture', onclick: () => s.close(), style: { alignSelf: 'flex-start' } }, 'Set up saving from anywhere →'));
  start === 'tips' ? tips() : page(start);
  return s;
}
