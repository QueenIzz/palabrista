// The bundled word lists (data/, built by scripts/build-wordlists.mjs): a frequency list per
// language, and for Spanish a form → base-word table. Fetched once, when a language needs them,
// then kept in memory (and cached for offline use by the service worker).

const lists = new Map(); // folder → { frequency, forms } once loaded
const loading = new Map();

/** Which bundled folder a language uses, or null. */
export function folderFor(l) {
  if (!l) return null;
  if (/^es\b/i.test(l.code || '')) return 'es';
  if (l.signed && (l.code === 'ase' || l.id === 'asl' || /^asl$/i.test(l.name))) return 'asl';
  return null;
}

/** Load a language's lists. Resolves to true when something new arrived. */
export function loadLists(l, fetcher = globalThis.fetch) {
  const folder = folderFor(l);
  if (!folder || lists.has(folder)) return Promise.resolve(false);
  if (!loading.has(folder)) {
    const base = new URL(`../../data/${folder}/`, import.meta.url);
    const get = (name) => fetcher(new URL(name, base)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    loading.set(folder, Promise.all([get('frequency.json'), folder === 'es' ? get('forms.json') : null]).then(([frequency, forms]) => {
      loading.delete(folder);
      if (frequency || forms) {
        lists.set(folder, { frequency, forms });
        return true;
      }
      return false;
    }));
  }
  return loading.get(folder);
}

/** True once any bundled word list for `l` has loaded (or immediately when `l` has no bundled list). */
export const listsReady = (l) => !folderFor(l) || lists.has(folderFor(l));

/** The bundled frequency list ({ name, credit, words, ranked? }), if loaded. */
export const builtInFrequency = (l) => lists.get(folderFor(l))?.frequency || null;

/** The bundled form → base-word table ({} until loaded, or for languages without one). */
export const builtInForms = (l) => lists.get(folderFor(l))?.forms?.forms || {};

/** Bundled ambiguous surface forms → [{ lemma, pos }, …] ({} until loaded). */
export const builtInAmbiguous = (l) => lists.get(folderFor(l))?.forms?.ambiguous || {};

/** For tests: put lists in place without fetching. */
export function setLists(folder, data) {
  lists.set(folder, data);
}
