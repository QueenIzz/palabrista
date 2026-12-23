// Hash routes → screens. The first one is also where unknown links land.

import { languages, today, more, home } from './views/home.js';
import { settingsView } from './views/settings.js';
import { libraryView, newSourceView, sourceView, inboxView } from './views/library.js';
import { reviewView } from './views/review.js';
import { wordsView, wordView, newWordView } from './views/words.js';
import { diarioView, entryView } from './views/diario.js';
import { studyView } from './views/study.js';
import { pickCardsView } from './views/pick.js';
import { goalsView } from './views/goals.js';
import { commonView } from './views/common.js';
import { signView, captureLinkView } from './views/capture.js';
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
  // All cards is retired into Words (Mistakes, Patterns, Keep slipping, Paused & bulk Select).
  ['/l/:lang/cards', (app, params, query) => {
    const stage = query.kind === 'fix' ? 'mistakes' : query.kind?.includes('pattern') ? 'patterns' : query.state === 'slipping' ? 'slipping' : query.state === 'paused' ? 'paused' : '';
    const qs = stage ? `?stage=${stage}` : '';
    history.replaceState(null, '', `#/l/${params.lang}/words${qs}`);
    return wordsView(app, params, stage ? { stage } : {});
  }],
  ['/l/:lang/study', studyView],
  ['/l/:lang/study/pick', pickCardsView],
  ['/l/:lang/goals', goalsView],
  ['/l/:lang/common', commonView],
  ['/l/:lang/word/:lemma', wordView],
  ['/l/:lang/word-new', newWordView],
  ['/l/:lang/diario', diarioView],
  ['/l/:lang/diario/:entry', entryView],
  // Quick capture is retired; redirect old links to Inbox (for extension & phone captures).
  ['/l/:lang/quick', (app, params) => {
    history.replaceState(null, '', `#/l/${params.lang}/inbox`);
    return inboxView(app, params);
  }],
  ['/l/:lang/sign', signView],
  ['/l/:lang/import', importView],
  ['/l/:lang/placement', placementView],
  // Mistakes live inside Words › Mistakes (plus a sheet to add one).
  ['/l/:lang/mistakes', (app, params, query) => {
    history.replaceState(null, '', `#/l/${params.lang}/words?stage=mistakes`);
    if (query.new) setTimeout(() => import('./views/mistakes.js').then((m) => {
      const l = app.store.get(`lang:${params.lang}`);
      if (l && location.hash.startsWith(`#/l/${params.lang}/words`)) m.mistakeSheet(app, l);
    }), 0);
    return wordsView(app, params, { stage: 'mistakes' });
  }],
  ['/l/:lang/time', timeView],
  ['/l/:lang/notes', notesView],
  ['/l/:lang/notes/:note', noteView],
  ['/l/:lang/capsule', capsuleView],
];
