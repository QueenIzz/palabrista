// Hash routes → screens. The first one is also where unknown links land.

import { languages, today, more, home } from './views/home.js';
import { settingsView } from './views/settings.js';
import { libraryView, newSourceView, sourceView, inboxView } from './views/library.js';
import { reviewView } from './views/review.js';
import { wordsView, wordView, newWordView } from './views/words.js';
import { diarioView, entryView } from './views/diario.js';
import { cardsView } from './views/cards.js';
import { studyView } from './views/study.js';
import { goalsView } from './views/goals.js';
import { commonView } from './views/common.js';
import { quickView, signView, captureLinkView } from './views/capture.js';
import { importView, placementView, timeView, notesView, noteView, capsuleView } from './views/extras.js';

export const routes = [
  ['/', home],
  ['/languages', languages],
  ['/settings', settingsView],
  ['/review', reviewView],
  ['/capture', captureLinkView],
  ['/l/:lang', today],
  ['/l/:lang/more', more],
  ['/l/:lang/library', libraryView],
  ['/l/:lang/library/new', newSourceView],
  ['/l/:lang/library/edit/:source', newSourceView],
  ['/l/:lang/source/:source', sourceView],
  ['/l/:lang/inbox', inboxView],
  ['/l/:lang/words', wordsView],
  ['/l/:lang/cards', cardsView],
  ['/l/:lang/study', studyView],
  ['/l/:lang/goals', goalsView],
  ['/l/:lang/common', commonView],
  ['/l/:lang/word/:lemma', wordView],
  ['/l/:lang/word-new', newWordView],
  ['/l/:lang/diario', diarioView],
  ['/l/:lang/diario/:entry', entryView],
  ['/l/:lang/quick', quickView],
  ['/l/:lang/sign', signView],
  ['/l/:lang/import', importView],
  ['/l/:lang/placement', placementView],
  // The old mistake bank is now a filter of the card browser (and a sheet to add one).
  ['/l/:lang/mistakes', (app, params, query) => {
    history.replaceState(null, '', `#/l/${params.lang}/cards?kind=fix`);
    if (query.new) setTimeout(() => import('./views/mistakes.js').then((m) => m.mistakeSheet(app, app.store.get(`lang:${params.lang}`))), 0);
    return cardsView(app, params, { kind: 'fix' });
  }],
  ['/l/:lang/time', timeView],
  ['/l/:lang/notes', notesView],
  ['/l/:lang/notes/:note', noteView],
  ['/l/:lang/capsule', capsuleView],
];
