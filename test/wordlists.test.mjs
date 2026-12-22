// Step 1 foundation tests: safe-auto bundled definition sync, atomic meaning merge,
// listLemma / dictionary-guarded lemmatization, and POS verb-table guard.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStore, memoryBackend } from '../src/data/store.js';
import { syncOnce } from '../src/sync/engine.js';
import { mergeRecord } from '../src/sync/merge.js';
import * as q from '../src/data/queries.js';
import { setLists } from '../src/data/wordlists.js';
import { primaryPos } from '../src/model/synonyms.js';
import { verbTableFor } from '../src/model/conjugate.js';

function fakeServer() {
  const rows = new Map();
  let clock = Date.UTC(2026, 0, 1);
  return {
    rows,
    remote: {
      async upsert(batch) {
        for (const r of batch) {
          const old = rows.get(r.key);
          if (old && Date.parse(r.mtime) < Date.parse(old.mtime)) continue;
          rows.set(r.key, { ...structuredClone(r), server_ts: new Date(++clock).toISOString() });
        }
      },
      async pull(since) {
        return [...rows.values()].filter((r) => r.server_ts > since).sort((a, b) => a.server_ts.localeCompare(b.server_ts)).map((r) => structuredClone(r));
      },
    },
  };
}

function device(name, start) {
  let t = start;
  const store = createStore({ backend: memoryBackend(), deviceId: name, now: () => (t += 1000) });
  return { store, tick: (ms) => (t += ms), now: () => t };
}

test('mergeRecord: user edit beats bundled list auto-fill in both sync orders and never relabels meaningFrom', () => {
  // Case 1: Phone edits a list-sourced meaning; laptop auto-upgrades it later with a newer mtime.
  const base = { lemma: 'hablar', meaning: 'to speak', meaningFrom: 'list', meaningRev: 1 };
  const phone = { ...base, meaning: 'to chat with friends', meaningFrom: null };
  const laptop = { ...base, meaning: 'to speak; to talk', meaningFrom: 'list', meaningRev: 2 };

  // Laptop is local & newer (preferLocal = true): phone's user edit must still win!
  const m1 = mergeRecord('word:es:hablar', base, laptop, phone, true);
  assert.equal(m1.meaning, 'to chat with friends');
  assert.equal(m1.meaningFrom, null);
  assert.equal(m1.meaningRev, undefined);

  // Reverse order (phone is local, laptop is remote & newer): phone's user edit still wins!
  const m2 = mergeRecord('word:es:hablar', base, phone, laptop, false);
  assert.equal(m2.meaning, 'to chat with friends');
  assert.equal(m2.meaningFrom, null);
  assert.equal(m2.meaningRev, undefined);

  // Case 2: Blank meaning concurrently filled by list on one device and user (or connector) on the other.
  const blank = { lemma: 'desfile', meaning: '' };
  const autoFill = { ...blank, meaning: 'parade', meaningFrom: 'list', meaningRev: 2 };
  const userFill = { ...blank, meaning: 'fashion show', meaningFrom: null };
  const claudeFill = { ...blank, meaning: 'parade; fashion show' };

  const m3 = mergeRecord('word:es:desfile', undefined, autoFill, userFill, true);
  assert.equal(m3.meaning, 'fashion show');
  assert.equal(m3.meaningFrom, null);
  assert.equal(m3.meaningRev, undefined);

  const m4 = mergeRecord('word:es:desfile', undefined, autoFill, claudeFill, true);
  assert.equal(m4.meaning, 'parade; fashion show');
  assert.equal(m4.meaningFrom, undefined);
  assert.equal(m4.meaningRev, undefined);
});

test('two app versions (rev 1 vs rev 2) syncing repeatedly converge monotonically without flip-flopping', async () => {
  const srv = fakeServer();
  const oldTab = device('old', 1e12);
  const newTab = device('new', 1e12);

  oldTab.store.put('lang:es', { id: 'es', code: 'es', name: 'Español' });
  oldTab.store.put('word:es:llevar', { lang: 'es', lemma: 'llevar', meaning: 'to carry', meaningFrom: 'list', meaningRev: 1, notes: '' });
  await syncOnce(oldTab.store, srv.remote, oldTab.now);
  await syncOnce(newTab.store, srv.remote, newTab.now);

  // New tab has rev 2 and upgrades
  setLists('es', { frequency: { rev: 2, words: ['llevar'], meanings: { llevar: 'to carry; to wear; to take (time)' } }, forms: { forms: {} } });
  assert.equal(q.syncBundledMeanings(newTab.store, 'es'), 1);
  await syncOnce(newTab.store, srv.remote, newTab.now);

  // Old tab still on rev 1 pulls rev 2 and runs syncBundledMeanings -> must NOT downgrade!
  oldTab.tick(60_000);
  await syncOnce(oldTab.store, srv.remote, oldTab.now);
  setLists('es', { frequency: { rev: 1, words: ['llevar'], meanings: { llevar: 'to carry' } }, forms: { forms: {} } });
  assert.equal(q.syncBundledMeanings(oldTab.store, 'es'), 0);
  assert.equal(oldTab.store.get('word:es:llevar').meaning, 'to carry; to wear; to take (time)');
  assert.equal(oldTab.store.get('word:es:llevar').meaningRev, 2);

  // Even a concurrent conflict between rev 1 (newer mtime) and rev 2 picks rev 2
  const m = mergeRecord(
    'word:es:llevar',
    { lemma: 'llevar', meaning: 'to carry', meaningFrom: 'list' },
    { lemma: 'llevar', meaning: 'to carry', meaningFrom: 'list', meaningRev: 1 },
    { lemma: 'llevar', meaning: 'to carry; to wear; to take (time)', meaningFrom: 'list', meaningRev: 2 },
    true,
  );
  assert.equal(m.meaning, 'to carry; to wear; to take (time)');
  assert.equal(m.meaningRev, 2);
});

test('ensureWord: supplied user meaning replaces a list meaning and clears meaningFrom/meaningRev', () => {
  const store = createStore({ backend: memoryBackend() });
  store.put('lang:es', { id: 'es', code: 'es', name: 'Español' });
  setLists('es', { frequency: { rev: 2, words: ['parar'], meanings: { parar: 'to stop' } }, forms: { forms: {} } });

  q.ensureWord(store, 'es', 'parar');
  assert.equal(store.get('word:es:parar').meaning, 'to stop');
  assert.equal(store.get('word:es:parar').meaningFrom, 'list');
  assert.equal(store.get('word:es:parar').meaningRev, 2);

  // Now she supplies her own meaning (e.g. from Add a word or Import): hers must win.
  q.ensureWord(store, 'es', 'parar', { meaning: 'to stop; to stand up (LatAm)' });
  const after = store.get('word:es:parar');
  assert.equal(after.meaning, 'to stop; to stand up (LatAm)');
  assert.equal(after.meaningFrom, null);
  assert.equal(after.meaningRev, undefined);

  // Another call with a different supplied meaning does NOT overwrite her own meaning.
  q.ensureWord(store, 'es', 'parar', { meaning: 'ignored' });
  assert.equal(store.get('word:es:parar').meaning, 'to stop; to stand up (LatAm)');
});

test('syncBundledMeanings: fills blank meanings, upgrades list meanings, protects user meanings, and respects upgradeStudied=false', () => {
  const store = createStore({ backend: memoryBackend() });
  store.put('lang:es', { id: 'es', code: 'es', name: 'Español' });
  setLists('es', {
    frequency: {
      rev: 2,
      words: ['creencia', 'llevar', 'caminar', 'resetear', 'propio'],
      meanings: {
        creencia: 'belief',
        llevar: 'to carry; to wear; to take (time)',
        caminar: 'to walk',
        resetear: 'to reset',
        propio: 'own; typical',
      },
    },
    forms: { forms: {} },
  });

  // 1. Saved earlier with blank meaning (#3,001+)
  store.put('word:es:creencia', { lang: 'es', lemma: 'creencia', meaning: '', notes: '' });
  // 2. Studied list word (has reps > 0)
  store.put('word:es:llevar', { lang: 'es', lemma: 'llevar', meaning: 'to carry', meaningFrom: 'list', notes: '' });
  store.put('card:c1', { id: 'c1', lang: 'es', kind: 'recognize', wordKey: 'word:es:llevar', fsrs: { state: 'review', reps: 4, due: 0 } });
  // 3. Reset card: reps === 0, but review: record still exists!
  store.put('word:es:resetear', { lang: 'es', lemma: 'resetear', meaning: 'old reset', meaningFrom: 'list', notes: '' });
  store.put('card:c2', { id: 'c2', lang: 'es', kind: 'recognize', wordKey: 'word:es:resetear', fsrs: { state: 'new', reps: 0, due: 0 } });
  store.put('review:c2:100', { cardId: 'c2', lang: 'es', at: 100, grade: 3, before: 'new' });
  // 4. Truly unstudied list word (new card, 0 reps, 0 reviews)
  store.put('word:es:caminar', { lang: 'es', lemma: 'caminar', meaning: 'walk', meaningFrom: 'list', notes: '' });
  store.put('card:c3', { id: 'c3', lang: 'es', kind: 'recognize', wordKey: 'word:es:caminar', fsrs: { state: 'new', reps: 0, due: 0 } });
  // 5. User-edited word (meaningFrom: null)
  store.put('word:es:propio', { lang: 'es', lemma: 'propio', meaning: 'my custom meaning', meaningFrom: null, notes: '' });

  // First test strict mode (upgradeStudied: false): only blank + truly unstudied change; reset card stays untouched!
  const nStrict = q.syncBundledMeanings(store, 'es', { upgradeStudied: false });
  assert.equal(nStrict, 2);
  assert.equal(store.get('word:es:creencia').meaning, 'belief');
  assert.equal(store.get('word:es:creencia').meaningFrom, 'list');
  assert.equal(store.get('word:es:caminar').meaning, 'to walk');
  assert.equal(store.get('word:es:llevar').meaning, 'to carry'); // studied -> skipped in strict mode
  assert.equal(store.get('word:es:resetear').meaning, 'old reset'); // has review: history -> skipped in strict mode
  assert.equal(store.get('word:es:propio').meaning, 'my custom meaning');

  // Now default mode (upgradeStudied: true): studied list words upgrade too, user-edited NEVER touched!
  const nFull = q.syncBundledMeanings(store, 'es');
  assert.equal(nFull, 2);
  assert.equal(store.get('word:es:llevar').meaning, 'to carry; to wear; to take (time)');
  assert.equal(store.get('word:es:resetear').meaning, 'to reset');
  assert.equal(store.get('word:es:propio').meaning, 'my custom meaning');

  // Re-running is idempotent (0 writes)
  assert.equal(q.syncBundledMeanings(store, 'es'), 0);
});

test('listLemma and dictionary-guarded lemmatizer: saving caso/puerto/caminar never hides casa/puerta/camino', () => {
  const store = createStore({ backend: memoryBackend() });
  store.put('lang:es', { id: 'es', code: 'es', name: 'Español' });
  setLists('es', {
    frequency: {
      rev: 1,
      words: ['caso', 'casa', 'puerto', 'puerta', 'caminar', 'camino'],
      meanings: {},
    },
    forms: { forms: { casas: 'casa', caminaba: 'caminar' } },
  });

  // User has saved caso, puerto, caminar — NOT casa, puerta, camino
  q.ensureWord(store, 'es', 'caso', { meaning: 'case' });
  q.ensureWord(store, 'es', 'puerto', { meaning: 'port' });
  q.ensureWord(store, 'es', 'caminar', { meaning: 'to walk' });

  const listLem = q.listLemma(store, 'es');
  assert.equal(listLem('casa'), 'casa');
  assert.equal(listLem('puerta'), 'puerta');
  assert.equal(listLem('camino'), 'camino');

  // Even the text lemmatizer must not collapse dictionary words casa/puerta/camino onto saved caso/puerto/caminar
  const lem = q.lemmatizer(store, 'es');
  assert.equal(lem('casa'), 'casa');
  assert.equal(lem('puerta'), 'puerta');
  assert.equal(lem('camino'), 'camino');
  // Real inflected forms still resolve properly
  assert.equal(lem('casas'), 'casa');
  assert.equal(lem('caminaba'), 'caminar');
});

test('primaryPos & verbTable: adverb "ayer" never gets a verb table', () => {
  assert.equal(primaryPos('adverb'), 'adv');
  assert.equal(primaryPos('adverbio'), 'adv');
  assert.equal(primaryPos('verb, -er'), 'verb');
  assert.equal(primaryPos('verbo'), 'verb');

  const es = { id: 'es', code: 'es', name: 'Español', signed: false };
  const forms = { como: 'comer' };
  const freqPos = { ayer: 'adv', comer: 'verb' };

  // Explicit pos: 'adverb' must not match 'verb'
  assert.equal(verbTableFor(es, 'ayer', 'adverb', forms, freqPos), null);
  // Bundled pos: 'adv' fallback also blocks verb table when word.pos is empty
  assert.equal(verbTableFor(es, 'ayer', '', forms, freqPos), null);
  // Real verbs still get their conjugation table
  assert.ok(verbTableFor(es, 'comer', 'verb, -er', forms, freqPos));
  assert.ok(verbTableFor(es, 'comer', '', forms, freqPos));
});

test('bundled data/es/frequency.json has complete, clean, non-spoiling definitions with zero vos/vosotros', () => {
  const freq = JSON.parse(readFileSync(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
  assert.ok(freq.rev >= 2, 'frequency.json should carry rev >= 2');
  assert.ok(freq.words.length >= 9000, 'should have ~10k ranked Spanish words');
  assert.equal(new Set(freq.words).size, freq.words.length, 'no duplicate lemmas in words');

  const vosRe = /\b(?:vosotros|vosotras|vos|vuestro|vuestra|vuestros|vuestras)\b/i;
  const metaRe = /\b(?:alternative spelling|clipping of|plural of|feminine of|masculine of|ellipsis of|misspelling|obsolete form|inflection of|synonym of|diminutive of|augmentative of)\b/i;

  for (const w of freq.words) {
    const m = freq.meanings?.[w];
    assert.ok(m && m.trim().length > 0, `missing meaning for "${w}"`);
    assert.ok(!/:/.test(m), `colon/phrase spoiler in "${w}": ${m}`);
    assert.ok(!vosRe.test(w) && !vosRe.test(m), `vos/vosotros leak in "${w}": ${m}`);
    assert.ok(!metaRe.test(m), `Wiktionary meta-text in "${w}": ${m}`);
    assert.equal((m.match(/\(/g) || []).length, (m.match(/\)/g) || []).length, `unbalanced parens in "${w}": ${m}`);
    assert.ok(m.length <= 85, `gloss too long for "${w}": ${m}`);
  }
});

test('bundled phrases and hide/flag word helpers work cleanly with zero vos/vosotros', () => {
  const freq = JSON.parse(readFileSync(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(freq.phrases) && freq.phrases.length >= 100, 'should include curated phrases');
  const vosRe = /\b(?:vosotros|vosotras|vos|vuestro|vuestra|vuestros|vuestras)\b/i;
  for (const p of freq.phrases) {
    assert.ok(p.text && /\s/.test(p.text), `phrase should be multi-word: ${p.text}`);
    assert.ok(p.meaning && p.meaning.trim().length > 0, `missing meaning for phrase "${p.text}"`);
    assert.ok(Number.isInteger(p.at) && p.at >= 1 && p.at <= 10000, `invalid rank for "${p.text}"`);
    assert.ok(!vosRe.test(p.text) && !vosRe.test(p.meaning), `vos/vosotros in phrase "${p.text}"`);
  }

  const store = createStore({ backend: memoryBackend() });
  store.put('lang:es', { id: 'es', code: 'es', name: 'Español' });
  setLists('es', { frequency: freq, forms: { forms: {}, ambiguous: {} } });

  assert.equal(q.bundledMeaning(store, 'es', 'a lo mejor'), 'maybe, perhaps');
  q.ensureWord(store, 'es', 'a lo mejor');
  assert.equal(store.get('word:es:a lo mejor').meaning, 'maybe, perhaps');
  assert.equal(store.get('word:es:a lo mejor').meaningFrom, 'list');

  // Hide & unhide ("Not useful")
  q.hideWord(store, 'es', 'estofado');
  assert.equal(q.hiddenWords(store, 'es').has('estofado'), true);
  q.unhideWord(store, 'es', 'estofado');
  assert.equal(q.hiddenWords(store, 'es').has('estofado'), false);

  // Flag & unflag meaning
  q.flagMeaning(store, 'es', 'bota', { meaning: 'boot', note: 'also wineskin' });
  assert.equal(store.get('wordflag:es:bota').note, 'also wineskin');
  q.unflagMeaning(store, 'es', 'bota');
  assert.equal(store.get('wordflag:es:bota'), undefined);
});

test('ambiguous homographs: strong-cue context guessing and no global lemmafix pollution', () => {
  const freq = JSON.parse(readFileSync(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
  const forms = JSON.parse(readFileSync(new URL('../data/es/forms.json', import.meta.url), 'utf8'));
  assert.ok(forms.ambiguous && Object.keys(forms.ambiguous).length >= 100, 'should have curated ambiguous table');
  for (const w of ['camino', 'cena', 'vino', 'traje', 'llamada']) {
    assert.ok(Array.isArray(forms.ambiguous[w]) && forms.ambiguous[w].length >= 2, `ambiguous entry missing for ${w}`);
  }

  const store = createStore({ backend: memoryBackend() });
  store.put('lang:es', { id: 'es', code: 'es', name: 'Español' });
  setLists('es', { frequency: freq, forms });

  // Strong noun vs strong verb cues
  const sNoun = 'El camino hacia el parque es largo.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 'camino', sNoun, sNoun.indexOf('camino')).lemma, 'camino');

  const sVerb = 'Yo camino todos los días.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 'camino', sVerb, sVerb.indexOf('camino')).lemma, 'caminar');

  const sWine = 'Un vino tinto, por favor.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 'vino', sWine, sWine.indexOf('vino')).lemma, 'vino');

  const sCame = 'Él vino ayer por la noche.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 'vino', sCame, sCame.indexOf('vino')).lemma, 'venir');

  const sSuit = 'Mi traje nuevo es azul.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 'traje', sSuit, sSuit.indexOf('traje')).lemma, 'traje');

  const sBrought = 'No traje paraguas hoy.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 'traje', sBrought, sBrought.indexOf('traje')).lemma, 'traer');

  // Weak cue ("La visita"): keeps default lemma without guessing falsely
  const sWeak = 'La visita me sorprendió.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 'visita', sWeak, sWeak.indexOf('visita')).lemma, 'visita');

  // Saving an ambiguous capture under "caminar" must NOT write a global lemmafix or pollute future lookups
  q.saveCapture(store, { id: 'cap1', lang: 'es', text: 'camino', lemma: 'caminar', sentence: sVerb, span: [3, 9], createdAt: 100 }, [], { suggested: 'camino' });
  assert.equal(store.get('lemmafix:es:camino'), undefined);
  assert.equal(q.lemmatizer(store, 'es')('camino'), 'camino');
  assert.equal(q.suggestLemmaInContext(store, 'es', 'camino', sNoun, sNoun.indexOf('camino')).lemma, 'camino');
});

test('scripts/es-meanings.txt matches frequency.json headwords and rejects enclitics, duplicates, and Wiktionary meta-text', () => {
  const freq = JSON.parse(readFileSync(new URL('../data/es/frequency.json', import.meta.url), 'utf8'));
  const lines = readFileSync(new URL('../scripts/es-meanings.txt', import.meta.url), 'utf8').trim().split(/\r?\n/);
  const wordSet = new Set(freq.words);
  assert.equal(lines.length, freq.words.length, 'es-meanings.txt line count must match frequency.json.words');

  const metaBadRe = /\b(?:see\s+[a-záéíóúüñ]+|accented form of|said while|in set phrase)\b/i;
  const encliticRe = /(?:ar|er|ir)(?:le|les|lo|los|la|las|me|te|nos)$/;

  for (const line of lines) {
    const i = line.indexOf(':');
    assert.ok(i > 0, `malformed line in es-meanings.txt: ${line}`);
    const w = line.slice(0, i);
    const m = line.slice(i + 1).trim();
    assert.ok(wordSet.has(w), `es-meanings.txt word "${w}" missing from frequency.json.words`);
    assert.ok(!metaBadRe.test(m), `meta/placeholder phrase in "${w}": ${m}`);
    // Real standalone words like "parte" are fine, but enclitic verb+pronoun forms like "ponerle"/"pasarlo" must never sneak in
    if (encliticRe.test(w) && w !== 'parte') {
      const base = w.replace(/(?:le|les|lo|los|la|las|me|te|nos)$/, '');
      assert.ok(!wordSet.has(base), `enclitic verb form "${w}" (of "${base}") must not be a list lemma`);
    }
    // No duplicate exact gloss items (e.g. "wardrobe; wardrobe" or "alibi; excuse, alibi")
    const toks = m.toLowerCase().split(/[;,]\s*/).map((s) => s.replace(/^to\s+/, '').replace(/\([^)]*\)/g, '').trim()).filter(Boolean);
    assert.equal(new Set(toks).size, toks.length, `duplicate gloss token in "${w}": ${m}`);
  }

  // Spot-check specific regressions caught by cross-model review
  assert.equal(wordSet.has('miro'), false);
  assert.equal(wordSet.has('mato'), false);
  assert.equal(wordSet.has('ponerle'), false);
  assert.equal(wordSet.has('boy'), false);
  assert.equal(wordSet.has('pete'), false);
  assert.equal(wordSet.has('mateo'), false);
  assert.match(freq.meanings.papa, /potato.*dad.*pope/i);
  assert.equal(freq.meanings.pepino, 'cucumber');
  assert.equal(freq.meanings.higo, 'fig (fruit)');
  assert.equal(freq.meanings.pene, 'penis');
  assert.equal(freq.meanings.armario, 'closet, wardrobe');
  assert.equal(freq.meanings.embarazado, 'pregnant');
});

test('round-2 review fixes: capture preserving list meaning, separate freq caches, verb-verb disambiguation, unrecognized POS fallback, and deliberate blank clears', () => {
  const store = createStore({ backend: memoryBackend() });
  store.put('lang:es', { id: 'es', code: 'es', name: 'Español' });
  const freqObj = {
    rev: 2,
    words: ['parar', 'comer', 'casa'],
    retired: ['mio', 'bond'],
    meanings: { parar: 'to stop', comer: 'to eat', casa: 'house' },
    pos: { parar: 'verb', comer: 'verb', casa: 'noun' },
  };
  const formsObj = {
    forms: { como: 'comer', ve: 'ver', fue: 'ser' },
    ambiguous: {
      ve: [{ lemma: 'ir', pos: 'verb' }, { lemma: 'ver', pos: 'verb' }],
      fue: [{ lemma: 'ir', pos: 'verb' }, { lemma: 'ser', pos: 'verb' }],
    },
  };
  setLists('es', { frequency: freqObj, forms: formsObj });

  // 1. Saving a capture that passes back the unchanged list meaning must keep meaningFrom: 'list'
  q.ensureWord(store, 'es', 'parar');
  assert.equal(store.get('word:es:parar').meaningFrom, 'list');
  q.ensureWord(store, 'es', 'parar', { meaning: 'to stop' });
  assert.equal(store.get('word:es:parar').meaningFrom, 'list');
  assert.equal(store.get('word:es:parar').meaningRev, 2);

  // 2. Warming lemmatizer() first must not stop namesIn() from recognizing retired words
  const lem = q.lemmatizer(store, 'es');
  assert.equal(lem('casa'), 'casa');
  const isName = q.namesIn(store, 'es', [{ text: 'Mio camino aquí. Carlos vino.' }]);
  assert.equal(isName('Mio', 'Mio camino aquí. Carlos vino.', 0), false);
  assert.equal(isName('Carlos', 'Mio camino aquí. Carlos vino.', 17), true);

  // 3. Verb-vs-verb ambiguous forms ("no ve", "él fue") must NOT override defaultLemma to options[0]
  const sVe = 'Él no ve nada.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 've', sVe, sVe.indexOf('ve')).lemma, 'ver');
  const sFue = 'Ella fue feliz.';
  assert.equal(q.suggestLemmaInContext(store, 'es', 'fue', sFue, sFue.indexOf('fue')).lemma, 'ser');

  // 4. Unrecognized verb-like POS tags ("-ar", "transitive") still fall back to the form table
  const es = { id: 'es', code: 'es', name: 'Español', signed: false };
  assert.ok(verbTableFor(es, 'comer', '-er', formsObj.forms, freqObj.pos));
  assert.ok(verbTableFor(es, 'comer', 'transitive', formsObj.forms, freqObj.pos));

  // 5. Deliberate blank clear (meaning: '', meaningFrom: 'user') survives syncBundledMeanings & mergeRecord
  store.put('word:es:casa', { lang: 'es', lemma: 'casa', meaning: '', meaningFrom: 'user', notes: '' });
  assert.equal(q.syncBundledMeanings(store, 'es'), 0);
  assert.equal(store.get('word:es:casa').meaning, '');
  const merged = mergeRecord(
    'word:es:casa',
    { lemma: 'casa', meaning: 'house', meaningFrom: 'list', meaningRev: 1 },
    { lemma: 'casa', meaning: 'house, home', meaningFrom: 'list', meaningRev: 2 },
    { lemma: 'casa', meaning: '', meaningFrom: 'user' },
    true,
  );
  assert.equal(merged.meaning, '');
  assert.equal(merged.meaningFrom, 'user');
  assert.equal(merged.meaningRev, undefined);

  // 6. Cardless unstudied list word upgrades even when upgradeStudied: false
  store.put('word:es:comer', { lang: 'es', lemma: 'comer', meaning: 'eat', meaningFrom: 'list', meaningRev: 1, notes: '' });
  assert.equal(q.syncBundledMeanings(store, 'es', { upgradeStudied: false }), 1);
  assert.equal(store.get('word:es:comer').meaning, 'to eat');

  // 7. Hidden words leave coverage denominator
  q.hideWord(store, 'es', 'casa');
  const hidden = q.hiddenWords(store, 'es');
  const active = freqObj.words.filter((w) => !hidden.has(w));
  assert.deepEqual(active, ['parar', 'comer']);
});
