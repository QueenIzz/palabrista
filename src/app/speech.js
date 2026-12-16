// Spoken audio with the device's own voices (Web Speech API): free, nothing stored.
// Sign languages have no voice; `canSpeak` says when a speaker button makes sense.

import { h, icon } from './ui.js';

export const canSpeak = (l) => !!l && !l.signed && typeof speechSynthesis !== 'undefined';

function voiceFor(code) {
  const voices = speechSynthesis.getVoices();
  const want = String(code || '').toLowerCase();
  return voices.find((v) => v.lang.toLowerCase() === want)
    || voices.find((v) => v.lang.toLowerCase().startsWith(want.split('-')[0] + '-'))
    || voices.find((v) => v.lang.toLowerCase().startsWith(want.split('-')[0]));
}

export function speak(text, l) {
  if (!canSpeak(l) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const code = l.code || l.id;
  u.lang = code;
  const v = voiceFor(code);
  if (v) u.voice = v;
  u.rate = 0.9;
  speechSynthesis.speak(u);
}

/** A small round speaker button; nothing for sign languages. */
export const speakButton = (text, l, label = 'Listen') => canSpeak(l) && text
  ? h('button', { type: 'button', class: 'speak', 'aria-label': `${label}: ${text}`, title: label, onclick: (e) => { e.stopPropagation(); speak(text, l); } }, icon('sound', 15))
  : null;
