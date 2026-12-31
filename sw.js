// Offline support: the app's own files are cached on install and served cache-first, then
// refreshed in the background (so a new version shows up on the next open). Fonts are cached as
// they're fetched. Supabase and YouTube always go to the network.
// Bump VERSION when the file list changes.

const VERSION = 'palabrista-v101';
const FILES = [
  './', 'index.html', 'spotify.html', 'app.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/mark.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  'src/app/main.js', 'src/app/routes.js', 'src/app/ui.js', 'src/app/feel.js', 'src/app/cloud.js', 'src/app/youtube.js', 'src/app/recorder.js', 'src/app/speech.js', 'src/app/timer.js',
  'src/app/player.js', 'src/app/podcastJobs.js', 'src/app/episodeLookup.js', 'src/app/spotify.js', 'src/app/spotifyConfig.js', 'src/app/spotifyAuth.js',
  'src/app/books.js', 'src/app/views/reader.js', 'src/app/views/home.js', 'src/app/views/add.js', 'src/app/views/settings.js', 'src/app/views/library.js', 'src/app/views/podcastPicker.js', 'src/app/views/review.js',
  'src/app/views/words.js', 'src/app/views/common.js', 'src/app/views/diario.js', 'src/app/views/capture.js', 'src/app/views/extras.js', 'src/app/views/help.js', 'src/app/views/cards.js', 'src/app/views/study.js', 'src/app/views/pick.js', 'src/app/views/mistakes.js', 'src/app/views/conjugation.js', 'src/app/views/patterns.js', 'src/app/views/goals.js', 'src/app/views/signin.js',
  'src/data/store.js', 'src/data/idb.js', 'src/data/keys.js', 'src/data/queries.js', 'src/data/wordlists.js', 'src/data/discover.js',
  'data/es/frequency.json', 'data/es/forms.json',
  'src/model/features.js', 'src/model/text.js', 'src/model/synonyms.js', 'src/model/transcript.js', 'src/model/lemma.js', 'src/model/fsrs.js', 'src/model/capture.js', 'src/model/stages.js', 'src/model/names.js',
  'src/model/epub.js', 'src/model/zip.js', 'src/model/pdftext.js', 'src/model/speech.js', 'src/model/media.js', 'src/model/playable.js', 'src/model/podcast.js', 'src/model/lyrics.js', 'src/model/arrival.js', 'src/model/importer.js', 'src/model/claude.js', 'src/model/mistakes.js', 'src/model/conjugate.js', 'src/model/patterns.js', 'src/model/cefr.js',
  'src/sync/engine.js', 'src/sync/merge.js', 'src/sync/supabase.js', 'src/sync/config.js',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache, or a new version could store old files
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const own = url.origin === location.origin;
  const font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!own && !font) return;
  // Spotify's answer has a one-time code in its address: never intercept it or keep it in a cache.
  if (own && url.pathname.endsWith('/spotify.html') && url.search) return;
  // Fonts: cache first. The app's own files: the network first (always the latest version when
  // online), the cached copy when offline.
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = () => cache.match(e.request, { ignoreSearch: own });
    if (font) return (await hit()) || fetch(e.request).then((res) => { if (res.ok) cache.put(e.request, res.clone()); return res; });
    try {
      const res = await fetch(e.request, { cache: 'no-cache' });
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await hit()) || Response.error();
    }
  }));
});
