// Spoken audio with the device's own voices (Web Speech API): free, nothing stored.
// Sign languages have no voice; `canSpeak` says when a speaker button makes sense.

import { h, icon, toast } from './ui.js';
import { SILENT_HINT, pickVoice, speakWith } from '../model/speech.js';

export { SILENT_HINT, pickVoice, speakWith };

export const canSpeak = (l) => !!l && !l.signed && typeof speechSynthesis !== 'undefined';

// Warm up the voice list early: iPhone Safari often returns [] until getVoices() is called once.
if (typeof speechSynthesis !== 'undefined') {
  try { speechSynthesis.getVoices?.(); } catch { /* ignore */ }
}

export function speak(text, l, opts = {}) {
  if (!canSpeak(l) || !text) {
    if (l && !l.signed && text) opts.onError?.(SILENT_HINT, 'unavailable');
    return false;
  }
  return speakWith(speechSynthesis, SpeechSynthesisUtterance, text, l, {
    onError: opts.onError || ((msg) => toast(msg)),
    timeoutMs: opts.timeoutMs,
  });
}

/** A small round speaker button; nothing for sign languages. */
export const speakButton = (text, l, label = 'Listen', opts = {}) => canSpeak(l) && text
  ? h('button', { type: 'button', class: 'speak', 'aria-label': `${label}: ${text}`, title: label, onclick: (e) => { e.stopPropagation(); opts.onStart?.(); speak(text, l, opts); } }, icon('sound', 15))
  : null;
