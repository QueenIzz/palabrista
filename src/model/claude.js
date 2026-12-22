// Working with Claude on the side (no API key in the app): Palabrista writes a prompt she copies
// into Claude, and reads Claude's reply when she pastes it back. Replies are asked for as JSON in
// a code block; the parsers also accept looser shapes, since a chat reply may drift.

/** The meanings prompt for a batch of captures (each with its sentence, so the meaning fits it). */
export function meaningsPrompt(captures, langName) {
  const items = captures.map((c, i) => ({ n: i + 1, word: c.text, filed_as: c.lemma, sentence: c.sentence || undefined }));
  return [
    `I'm learning ${langName}. For each word below, give the meaning it has in its sentence (short, like a dictionary gloss, in English),`,
    `its base form if "filed_as" is wrong, and the part of speech. Keep idioms together: if the word is part of a set phrase, say so in "note".`,
    '',
    'Reply with only a JSON code block: [{"n": 1, "meaning": "...", "lemma": "...", "pos": "...", "note": "..."}]',
    '',
    '```json',
    JSON.stringify(items, null, 1),
    '```',
  ].join('\n');
}

/** Find the JSON in a pasted reply (a ```json block, or the first [ … ] / { … }). */
export function extractJson(text) {
  const s = String(text);
  const block = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  const iObj = s.indexOf('{');
  const iArr = s.indexOf('[');
  const objSlice = iObj >= 0 ? s.slice(iObj, s.lastIndexOf('}') + 1) : '';
  const arrSlice = iArr >= 0 ? s.slice(iArr, s.lastIndexOf(']') + 1) : '';
  // Try whichever outermost delimiter appears first so a JSON object containing an array isn't clipped to its inner array.
  const ordered = iObj >= 0 && (iArr < 0 || iObj < iArr) ? [objSlice, arrSlice] : [arrSlice, objSlice];
  const candidates = [block?.[1], ...ordered];
  for (const c of candidates) {
    if (!c || !c.trim()) continue;
    try {
      return JSON.parse(c);
    } catch {
      /* try the next shape */
    }
  }
  return null;
}

/** Claude's meanings reply → [{ index, meaning, lemma, pos, note }] (index into the batch). */
export function parseMeanings(text, count) {
  const data = extractJson(text);
  if (Array.isArray(data)) {
    return data
      .map((d, i) => ({ index: (Number(d.n) || i + 1) - 1, meaning: String(d.meaning || d.gloss || '').trim(), lemma: String(d.lemma || '').trim(), pos: String(d.pos || '').trim(), note: String(d.note || '').trim() }))
      .filter((d) => d.index >= 0 && d.index < count && d.meaning);
  }
  // "1. posada — Christmas party" lines
  const out = [];
  for (const line of String(text).split('\n')) {
    const m = line.match(/^\s*(\d+)[.)]\s*(?:[^:—–-]+?)\s*[:—–-]\s*(.+)$/);
    if (m && Number(m[1]) <= count) out.push({ index: Number(m[1]) - 1, meaning: m[2].trim(), lemma: '', pos: '', note: '' });
  }
  return out;
}

const SKILL_KEYS = ['listening', 'reading', 'speaking', 'writing'];
const CEFR = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/**
 * The placement prompt: Claude interviews her and tests her level, then replies with a JSON block
 * Palabrista can import: a CEFR level per skill (the four the Goals page tracks), a summary, the
 * next things to work on, and the words she already knows or should learn next.
 */
export function placementPrompt(langName, signed) {
  return [
    `I want you to find out where I am in ${langName} and help me set up my learning app. Do this as a conversation:`,
    '',
    '1. Ask me a few questions about my background: how long, how (class, apps, media, family), and what I want to be able to do.',
    signed
      ? '2. Since this is a signed language, ask me to describe which signs, handshapes and grammar features (classifiers, non-manual markers, fingerspelling speed) I am comfortable with, and quiz me with English sentences I should gloss.'
      : `2. Test me in short rounds that get harder: words I recognize from a list ordered by frequency, a short text to read, something to listen to (describe it or give me a link), then a few sentences for me to write in ${langName}. One round at a time; wait for my answers.`,
    `3. Then tell me in plain terms where I am, with a CEFR level (A1 to C2) for each of the four skills${signed ? ' (for a signed language, "listening" means understanding signing and "speaking" means signing)' : ''}: they are often different. Say what I can already do, and the next three things to work on.`,
    '',
    'When we are done, finish with one JSON code block in exactly this shape, so I can paste it into my app:',
    '```json',
    JSON.stringify({
      levels: { listening: 'A2', reading: 'B1', speaking: 'A2', writing: 'A1' },
      summary: 'one or two sentences',
      next: ['…', '…', '…'],
      known_words: ['word', 'word'],
      learning_words: [{ word: 'word', meaning: 'meaning' }],
    }, null, 1),
    '```',
    `Each level is exactly one of A1, A2, B1, B2, C1, C2. "known_words": up to 300 common words I clearly know already (base forms). "learning_words": up to 30 words I almost know or need next, with meanings.`,
  ].join('\n');
}

/** "b1+", "B1 (intermediate)" → "B1"; anything else → null. */
const cefrOf = (v) => {
  const m = String(v || '').toUpperCase().match(/\b([ABC][12])/);
  return m && CEFR.includes(m[1]) ? m[1] : null;
};

/**
 * Claude's placement reply → { levels, level, summary, next, known, learning } or null.
 * `levels` has a CEFR level per skill (missing ones left out); an older reply with one "level"
 * fills every skill with it. `level` is the overall one: the lowest of the skills.
 */
export function parsePlacement(text) {
  const d = extractJson(text);
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const list = (v) => (Array.isArray(v) ? v : []);
  const given = d.levels && typeof d.levels === 'object' ? d.levels : {};
  const overall = cefrOf(d.level);
  const levels = {};
  for (const k of SKILL_KEYS) {
    const lv = cefrOf(given[k]) || overall;
    if (lv) levels[k] = lv;
  }
  const found = Object.values(levels);
  return {
    levels,
    level: overall || (found.length ? CEFR[Math.min(...found.map((x) => CEFR.indexOf(x)))] : ''),
    summary: String(d.summary || '').trim(),
    next: list(d.next).map(String).map((x) => x.trim()).filter(Boolean),
    known: list(d.known_words).map((w) => String(w).trim()).filter(Boolean),
    learning: list(d.learning_words).map((w) => (typeof w === 'string' ? { word: w, meaning: '' } : { word: String(w.word || '').trim(), meaning: String(w.meaning || '').trim() })).filter((w) => w.word),
  };
}
