// Captures that arrive from outside the app: the browser extension and the iPhone Shortcut send
// a loose item to the server (supabase/schema.sql `palabrista_capture`), which stores it as a
// `capture:<id>` record with `arrived: true`. The app turns it into a proper capture here, files it
// under a Library item for its link (created if new, with an id derived from the link so two
// devices filing the same thing agree), and puts it in the Inbox.
//
// Item shapes:
//   phone      { lang, heard?, word?, url?, title?, note? }
//   extension  { lang, kind: 'text', text, selStart, selEnd, url, title }
//              { lang, kind: 'caption', line, before?, after?, selStart, selEnd, t, url, title }

import { captureFromText, quickCapture } from './capture.js';
import { parseMediaUrl, typeForLink, sourceIdForUrl } from './media.js';
import { tokenize } from './text.js';

/**
 * A selection made in a browser can start or end mid-word or take in a space or a comma: widen it
 * to whole words and trim what's around them.
 */
export function snapToWords(text, start, end) {
  let a = Math.max(0, Math.min(text.length, start));
  let b = Math.max(a, Math.min(text.length, end));
  const toks = tokenize(text);
  const inside = toks.filter((t) => t.end > a && t.start < b);
  if (!inside.length) {
    const near = toks.find((t) => t.start >= a) || toks[toks.length - 1];
    return near ? [near.start, near.end] : [a, b];
  }
  return [inside[0].start, inside[inside.length - 1].end];
}

const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);

/**
 * `raw`: the arrived record's value. `lemmatize(word)`. `langs`: known language ids (an unknown one
 * falls back to `fallbackLang`). `findSource(media)` (optional): the Library item already saved for that
 * link, if any, so its id is reused (an older Spotify item has the id of its old address). Returns { capture, source } (source null when there's no link).
 */
export function normalizeArrival(raw, { lemmatize, langs = [], fallbackLang, now, findSource }) {
  const lang = langs.includes(raw.lang) ? raw.lang : fallbackLang;
  const media = raw.url ? parseMediaUrl(raw.url) : null;
  const sourceId = media ? findSource?.(media)?.id || sourceIdForUrl(media) : null;
  const t = num(raw.t) ?? media?.t ?? null;
  const createdAt = num(raw.createdAt) || now;
  const base = { id: raw.id, lang, sourceId, url: media?.url || null, now: createdAt };
  const lemmaOf = (s) => (tokenize(s).length === 1 ? lemmatize(s) : s);

  let capture;
  if (raw.kind === 'text' || raw.kind === 'caption') {
    const text = str(raw.kind === 'caption' ? raw.line : raw.text);
    const [a, b] = snapToWords(text, num(raw.selStart) ?? 0, num(raw.selEnd) ?? 0);
    capture = captureFromText({ ...base, text, selStart: a, selEnd: b, lemma: lemmaOf(text.slice(a, b)), t });
    if (raw.kind === 'caption') {
      capture.before = str(raw.before, 600);
      capture.after = str(raw.after, 600);
    }
  } else {
    // Sharing a link to the Shortcut gives the link as its text too: that's not something heard.
    const heard = /^\s*https?:\/\/\S+\s*$/.test(str(raw.heard || raw.text)) ? '' : str(raw.heard || raw.text);
    const word = str(raw.word, 200).trim();
    capture = quickCapture({ ...base, heard: heard || word, word, lemma: word ? lemmaOf(word) : '', t, unsure: !!raw.unsure });
  }
  capture.note = str(raw.note, 1000);
  capture.inbox = true;
  capture.via = raw.kind ? 'extension' : 'phone';

  const source = media && {
    id: sourceId, lang, type: typeForLink(media), title: str(raw.title, 300) || media.url,
    url: media.url, youtubeId: media.kind === 'youtube' ? media.id : null,
    status: 'using', createdAt,
  };
  return { capture, source };
}
