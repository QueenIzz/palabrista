// "Find something new": a hand-picked starter list per language, tagged by level (CEFR). Each one
// is real and free (or on a common service). One tap adds it to the Library as "Want".
// `t` says whether it has transcripts or subtitles she can read along with.

export const DISCOVER = {
  es: [
    { title: 'Dreaming Spanish', type: 'video', url: 'https://www.youtube.com/@DreamingSpanish', from: 'A1', to: 'B2', note: 'YouTube · by level', t: true },
    { title: 'Coffee Break Spanish', type: 'audio', url: 'https://coffeebreaklanguages.com/spanish/', from: 'A1', to: 'A2', note: 'Podcast · lessons, slow and clear', t: true },
    { title: 'Destinos', type: 'show', url: 'https://www.learner.org/series/destinos-an-introduction-to-spanish/', from: 'A1', to: 'A2', note: 'Show · a mystery made for learners', t: false },
    { title: 'Extra en español', type: 'show', url: 'https://www.youtube.com/results?search_query=extra+en+espa%C3%B1ol', from: 'A2', to: 'B1', note: 'Show · sitcom for learners, Spanish subtitles', t: true },
    { title: 'Easy Spanish', type: 'video', url: 'https://www.youtube.com/@EasySpanish', from: 'A2', to: 'B2', note: 'YouTube · street interviews, subtitles', t: true },
    { title: 'Español con Juan', type: 'video', url: 'https://www.youtube.com/@espanolconjuan', from: 'A2', to: 'B1', note: 'YouTube · funny lessons, all in Spanish', t: true },
    { title: 'Hoy Hablamos', type: 'audio', url: 'https://www.hoyhablamos.com/', from: 'A2', to: 'B2', note: 'Podcast · everyday Spain, 10–20 min', t: true },
    { title: 'Notes in Spanish', type: 'audio', url: 'https://www.notesinspanish.com/', from: 'A2', to: 'B2', note: 'Podcast · real conversations', t: true },
    { title: 'El principito', type: 'book', url: '', from: 'B1', to: 'B2', note: 'Book · short, simple sentences', t: true },
    { title: 'Club de Cuervos', type: 'show', url: 'https://www.netflix.com/title/80047617', from: 'B1', to: 'C1', note: 'Show · Mexico, Spanish subtitles', t: true },
    { title: 'Las chicas del cable', type: 'show', url: 'https://www.netflix.com/title/80100172', from: 'B1', to: 'C1', note: 'Show · Spain, Spanish subtitles', t: true },
    { title: 'BBC Mundo', type: 'article', url: 'https://www.bbc.com/mundo', from: 'B1', to: 'C2', note: 'News · short articles', t: true },
    { title: 'Radio Ambulante', type: 'audio', url: 'https://radioambulante.org/', from: 'B2', to: 'C2', note: 'Podcast · Latin American stories, transcripts', t: true },
    { title: 'La casa de papel', type: 'show', url: 'https://www.netflix.com/title/80192098', from: 'B2', to: 'C2', note: 'Show · Spain, fast', t: true },
  ],
  asl: [
    { title: 'ASL That', type: 'video', url: 'https://www.youtube.com/@ASLThat', from: 'A1', to: 'B1', note: 'YouTube · Deaf-taught lessons', t: true },
    { title: 'Bill Vicars · Lifeprint', type: 'video', url: 'https://www.lifeprint.com/', from: 'A1', to: 'A2', note: 'Lessons · free course', t: true },
    { title: 'Switched at Birth', type: 'show', url: '', from: 'A2', to: 'B2', note: 'Show · lots of ASL conversation', t: true },
    { title: 'The Daily Moth', type: 'video', url: 'https://www.dailymoth.com/', from: 'B1', to: 'C1', note: 'News in ASL, with captions', t: true },
  ],
};

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** What to suggest for this language and level: ones that fit, and that she hasn't added yet. */
export function discoverFor(l, have = []) {
  const list = DISCOVER[l?.signed ? 'asl' : /^es\b/i.test(l?.code || '') ? 'es' : ''] || [];
  const level = Math.max(0, LEVELS.indexOf(String(l?.level || 'A2').slice(0, 2).toUpperCase()));
  const titles = new Set(have.map((s) => s.title.toLowerCase()));
  const fits = (x) => LEVELS.indexOf(x.from) <= level && LEVELS.indexOf(x.to) >= level;
  const fresh = list.filter((x) => !titles.has(x.title.toLowerCase()));
  return { level: LEVELS[level], fits: fresh.filter(fits), all: fresh };
}
