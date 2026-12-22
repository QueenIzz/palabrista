// Pure Web Speech helpers (no DOM): pick the best voice for a language, avoid canceling when idle
// (iPhone Safari drops the following speak()), wait up to 1 s for voiceschanged when voices start
// empty, and report real failures with a hint about the iPhone silent switch.

export const SILENT_HINT = 'Couldn’t play the voice. On iPhone, check the silent switch on the side.';

const normLang = (code) => String(code || '').replace(/_/g, '-').toLowerCase();

/** Pick the best voice for a language code (exact match, then same language prefix). */
export function pickVoice(voices, code) {
  const list = voices || [];
  const want = normLang(code);
  if (!want) return null;
  const prefix = want.split('-')[0];
  return list.find((v) => normLang(v.lang) === want)
    || list.find((v) => normLang(v.lang).startsWith(`${prefix}-`))
    || list.find((v) => normLang(v.lang) === prefix)
    || list.find((v) => normLang(v.lang).startsWith(prefix))
    || null;
}

function waitForVoices(synth, timeoutMs = 1000) {
  return new Promise((resolve) => {
    let settled = false;
    let wrapped = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (typeof synth.removeEventListener === 'function') synth.removeEventListener('voiceschanged', onChange);
      else if (synth.onvoiceschanged === wrapped) synth.onvoiceschanged = prev;
      resolve(synth.getVoices?.() || []);
    };
    const onChange = () => {
      if ((synth.getVoices?.() || []).length) finish();
    };
    const prev = synth.onvoiceschanged;
    const timer = setTimeout(finish, timeoutMs);
    if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', onChange);
    else {
      wrapped = () => { prev?.(); onChange(); };
      synth.onvoiceschanged = wrapped;
    }
    if ((synth.getVoices?.() || []).length) finish();
  });
}

/** Speak `text` for language `l` using the given `synth` and `Utterance` constructor. */
export function speakWith(synth, Utterance, text, l, { onError, timeoutMs = 1000 } = {}) {
  if (!synth || !Utterance || !l || l.signed || !text) return false;
  const code = l.code || l.id || '';
  if (synth.speaking || synth.pending) synth.cancel?.();
  if (synth.paused) synth.resume?.();

  const fire = (voices) => {
    try {
      const u = new Utterance(text);
      if (code) u.lang = code;
      const v = pickVoice(voices, code);
      if (v) u.voice = v;
      u.rate = 0.9;
      u.onerror = (ev) => {
        const err = ev?.error;
        if (err === 'canceled' || err === 'interrupted') return;
        onError?.(SILENT_HINT, err);
      };
      synth.speak(u);
    } catch (e) {
      onError?.(SILENT_HINT, e);
    }
  };

  const voices = synth.getVoices?.() || [];
  if (voices.length) {
    fire(voices);
    return true;
  }
  waitForVoices(synth, timeoutMs).then(fire);
  return true;
}
