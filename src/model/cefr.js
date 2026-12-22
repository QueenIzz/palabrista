// The CEFR scale in plain words (A1 to C2), can-do statements per level and skill, and a rough
// progress estimate. The statements are our own wording of the kind of thing each level means.

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const SKILLS = { listening: 'Listening', reading: 'Reading', speaking: 'Speaking', writing: 'Writing' };

export const LEVEL_INFO = {
  A1: { name: 'Beginner', text: 'Simple everyday phrases about yourself and what is right in front of you, if people speak slowly and help.' },
  A2: { name: 'Elementary', text: 'Routine things: shopping, family, work, directions. Short, simple exchanges.' },
  B1: { name: 'Intermediate', text: 'The main points of clear speech on familiar topics. You can get by while travelling and tell a story or explain a plan.' },
  B2: { name: 'Upper intermediate', text: 'Most TV and films in a standard accent. Talk with native speakers without strain on both sides, and argue a point.' },
  C1: { name: 'Advanced', text: 'Long, demanding material, including what is implied. Speak fluently and flexibly for social, study and work life.' },
  C2: { name: 'Mastery', text: 'Virtually everything, with fine shades of meaning, like an educated native speaker.' },
};

// Rough vocabulary sizes (base words known) linked to each level in research on learners.
export const VOCAB = { A1: 500, A2: 1000, B1: 2000, B2: 4000, C1: 8000, C2: 16000 };

export const CAN_DO = {
  A1: {
    listening: ['Catch numbers, prices and times when said slowly', 'Follow simple instructions said clearly'],
    reading: ['Read signs, menus and simple notices', 'Get the gist of a short postcard or message'],
    speaking: ['Introduce yourself and say where you are from', 'Order food and ask how much something costs'],
    writing: ['Fill in a form with your details', 'Write a short note or text message'],
  },
  A2: {
    listening: ['Follow short, clear announcements', 'Understand the main point of a slow conversation about daily life'],
    reading: ['Find what you need in an ad, timetable or menu', 'Read a short personal letter or email'],
    speaking: ['Talk about your routine, family and work', 'Ask for and follow directions'],
    writing: ['Write a short message about plans', 'Describe your day in a few simple sentences'],
  },
  B1: {
    listening: ['Follow the main points of a podcast or show on a familiar topic', 'Understand a conversation at normal speed, if it is clear'],
    reading: ['Read a blog post or news story on a topic you know', 'Follow the plot of a simple novel'],
    speaking: ['Tell a story about something that happened', 'Handle most situations while travelling'],
    writing: ['Write an email describing an experience and how you felt', 'Write a few paragraphs about your plans or opinions'],
  },
  B2: {
    listening: ['Watch a series without subtitles and follow it', 'Follow a lively conversation between native speakers'],
    reading: ['Read articles about current events', 'Read a novel for pleasure, looking up only a few words'],
    speaking: ['Argue for your view and answer objections', 'Chat with native speakers without them slowing down'],
    writing: ['Write a clear essay or review giving reasons', 'Write a formal email or complaint'],
  },
  C1: {
    listening: ['Understand films with slang and fast, overlapping speech', 'Follow a lecture or debate on an unfamiliar topic'],
    reading: ['Read long, complex texts and catch the implied meaning', 'Read specialised articles in your field'],
    speaking: ['Speak fluently without searching for words', 'Use humour and change your tone to fit the moment'],
    writing: ['Write a well-structured report on a complex subject', 'Write in different styles for different readers'],
  },
  C2: {
    listening: ['Understand any spoken language, any accent or speed', 'Catch wordplay and cultural references'],
    reading: ['Read literature and abstract or technical texts with ease', 'Notice fine differences in style and register'],
    speaking: ['Express fine shades of meaning precisely', 'Step back and rephrase smoothly when something trips you'],
    writing: ['Write complex texts that read naturally', 'Summarise and rebuild arguments from several sources'],
  },
};

/** Every built-in can-do, keyed `A1.listening.0`. */
export const canDoList = () => LEVELS.flatMap((lv) => Object.keys(SKILLS).flatMap((sk) => CAN_DO[lv][sk].map((text, i) => ({ key: `${lv}.${sk}.${i}`, level: lv, skill: sk, text }))));

/**
 * Where she stands in one skill. `level`: what she says she is (or null); `done(key)`: ticked.
 * Returns { level, next, ticked, total, share } for the next level up.
 */
export function skillProgress(skill, level, done) {
  let at = level ? LEVELS.indexOf(level) : -1;
  // Every can-do of the next level ticked off: she's at that level now, so the next one up is the goal (up to C2).
  while (at < LEVELS.length - 1 && CAN_DO[LEVELS[at + 1]][skill].every((_, i) => done(`${LEVELS[at + 1]}.${skill}.${i}`))) at++;
  const reached = at >= 0 ? LEVELS[at] : null;
  const next = LEVELS[Math.min(at + 1, LEVELS.length - 1)];
  const items = CAN_DO[next][skill].map((_, i) => `${next}.${skill}.${i}`);
  const ticked = items.filter(done).length;
  return { level: reached, next, ticked, total: items.length, share: items.length ? ticked / items.length : 0 };
}

/** Her level per skill (a language record's): `levels`, or an older single `level` for every skill. */
export function skillLevels(l) {
  if (l.levels && Object.values(l.levels).some(Boolean)) return l.levels;
  const one = /^[ABC][12]/.test(String(l.level || '')) ? String(l.level).slice(0, 2) : null;
  return one ? Object.fromEntries(Object.keys(SKILLS).map((k) => [k, one])) : {};
}

/** A rough level from how many words she knows. */
export function vocabLevel(known) {
  let lv = null;
  for (const l of LEVELS) if (known >= VOCAB[l]) lv = l;
  return lv;
}
