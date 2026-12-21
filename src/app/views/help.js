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
      ["Tap a word you don't know.", "It's saved with the sentence and the moment you met it, ready to practise."],
      ['Study a little every day.', "Words come back just before you'd forget them. Grade honestly: Again is useful, not a failure."],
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
  [['Pressed the wrong grade? Take it back ', h('span', { class: 'tiny muted' }, '(same as ↶ Undo)')], ['Z']],
  ['Hear it', ['H']],
  ['Search words and cards', ['/']],
  ['Add something', ['A']],
  ['Go to Today · Words · Study · Diario · Library · Goals', ['G', 'then', 'T', 'W', 'S', 'D', 'L', 'O']],
  ['This help', ['?']],
];

const go = (href, label, s) => h('a', { href, onclick: () => s.close(), style: { fontWeight: 800 } }, label);
const lang = () => localStorage.getItem('palabrista.lastLang');
const TIPS = (s) => [
  ['Ten minutes a day beats an hour on Sunday.', 'Reviews are timed for daily visits.'],
  ['Need something to watch or read?', ['Library → Find something new suggests shows, YouTube channels, podcasts and books at your level. ', lang() && go(`#/l/${lang()}/library`, 'Find something →', s)]],
  ['Already know a word?', 'Mark it Known and it stops coming up in review and in your Library to-dos.'],
  ["Stars in the Library are words you're learning.", 'Tap one in a transcript to add that line to where you met it.'],
  ['Something that keeps slipping?', "Forgotten four times or more, it gets a ⚑ in All cards and a note in review. Doing it again won't help; give it a new angle: a picture, a mnemonic, your own sentence."],
  ['What do A1 to C2 mean?', ['The Goals page explains the levels in plain words, with can-do lists for each. ', lang() && go(`#/l/${lang()}/goals`, 'Goals →', s)]],
  ['Let an AI assistant fill in the rest.', ['Connect any assistant that supports connectors (MCP) and it can add examples, grammar notes and pictures to new words. ', go('#/settings?s=ai', 'Connect one →', s)]],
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
  const keyRow = (what, keys) => h('div', { class: 'row between help-key' }, h('span', null, what), h('span', { class: 'row', style: { gap: '4px', flex: 'none' } }, keys.map((k) => (k === 'then' ? h('span', { class: 'tiny muted' }, 'then') : h('kbd', null, k)))));
  const tips = () => {
    body.closest('.sheet')?.classList.add('wide-help');
    fill(body,
      h('div', { class: 'sheet-head' },
        h('div', { class: 'stack', style: { gap: '4px', alignItems: 'flex-start' } }, h('button', { class: 'btn-link small', style: { textDecoration: 'none', color: 'var(--muted)', fontWeight: 400 }, onclick: () => { body.closest('.sheet')?.classList.remove('wide-help'); page(0); } }, '← How Palabrista works'), h('h2', { class: 'help-title' }, 'Shortcuts and tips')),
        h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
      h('div', { class: 'tips-grid' },
        h('div', { class: 'stack s' },
          h('h3', null, 'Keyboard'),
          KEYS.map(([what, keys]) => keyRow(what, keys)),
          h('h3', { style: { marginTop: '10px' } }, 'Saving words from anywhere'),
          keyRow(['Browser extension: pick from the caption line ', go('#/settings?s=capture', 'Set it up →', s)], ['Alt', 'Shift', 'P']),
          h('div', { class: 'row between help-key' }, h('span', null, 'iPhone: Share → Palabrista'), go('#/settings?s=capture', 'Set it up →', s))),
        h('div', { class: 'stack s' },
          h('h3', null, 'Tips'),
          TIPS(s).map(([t, x]) => h('div', { class: 'help-step' }, h('div', null, h('b', null, t), ' ', h('span', { class: 'muted' }, x)))))));
  };
  start === 'tips' ? tips() : page(start);
  return s;
}
