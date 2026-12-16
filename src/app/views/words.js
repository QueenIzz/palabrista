// C: the Words tab (a map of the frequency list colored by stage, or her own words), the word page,
// and adding a word by hand.

import { h, fill, screen, langNav, roseButton, ghostButton, smallButton, sheet, field, input, textarea, icon, toast, plural, toggles, marked, STAGE, copyText } from '../ui.js';
import * as q from '../../data/queries.js';
import { newId } from '../../data/keys.js';
import { fold } from '../../model/text.js';
import { lemmasIn } from '../../model/stages.js';
import { formatTime } from '../../model/transcript.js';
import { captureFromText, WORD_KINDS } from '../../model/capture.js';
import { meaningsPrompt, parseMeanings } from '../../model/claude.js';
import { addSheet } from './add.js';
import { lookupUrl, lastMake, rememberMake } from './library.js';

/** Estimated share of running text she knows, from the list's ranks (Zipf: a word's share ∝ 1/rank). */
export function coverage(list, stageOf, minStage = 2) {
  let known = 0;
  let all = 0;
  list.forEach((w, i) => {
    const share = 1 / (i + 1);
    all += share;
    if ((stageOf(w) ?? 0) >= minStage) known += share;
  });
  return all ? known / all : 0;
}

export function wordsView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const ws = q.words(store, id);
  const stages = q.stageMap(store, id);
  const lem = q.lemmatizer(store, id);
  const freqList = q.frequencyList(store, id);
  const freq = freqList?.words || [];
  const stageOfWord = (w) => stages.get(lem(w));
  const unitName = l.signed ? 'signs' : 'words';
  const counts = q.stageCounts(store, id);
  const filter = query.stage != null ? Number(query.stage) : null;
  const search = query.q || '';

  let mapCard;
  let headline;
  if (freq.length) {
    const top = freq.slice(0, 1000);
    const per = top.length > 200 ? 5 : 1;
    const detail = h('div', { class: 'small', style: { minHeight: '20px' } }, 'Tap a dot to see its words.');
    const dots = [];
    for (let i = 0; i < top.length; i += per) {
      const group = top.slice(i, i + per);
      const st = group.map((w) => stageOfWord(w) ?? 0);
      // the stage most of the group is at (ties go to the lower stage)
      const tally = [0, 0, 0, 0, 0];
      st.forEach((s) => tally[s]++);
      const mode = tally.indexOf(Math.max(...tally));
      dots.push(h('button', {
        title: `#${i + 1}${per > 1 ? `–${i + group.length}` : ''}: ${group.join(', ')}`,
        style: { background: STAGE[mode].bg, boxShadow: `inset 0 0 0 1px ${STAGE[mode].bd}` },
        onclick: () => fill(detail, h('b', null, `#${i + 1}${per > 1 ? `–${i + group.length}` : ''} `),
          ...group.flatMap((w, k) => [k ? ', ' : '', h('a', { href: `#/l/${id}/word/${encodeURIComponent(lem(w))}`, style: { fontWeight: (st[k] || 0) >= 3 ? 800 : 400 } }, w)]),
          ' · ', STAGE[mode].name),
      }));
    }
    if (l.signed) {
      // ASL-LEX ranks by how often signers say they see a sign, not by counts: no coverage %.
      const top1k = freq.slice(0, 1000);
      const knownTop = top1k.filter((w) => (stageOfWord(w) ?? 0) >= 2).length;
      headline = ['You know ', h('b', null, knownTop), ` of the ${top1k.length.toLocaleString()} most common signs.`];
    } else {
      const pct = Math.round(coverage(freq, stageOfWord) * 100);
      headline = ['You know ', h('b', null, `≈${pct}%`), ' of the words in everyday ', l.name, '.'];
    }
    const nextFive = freq.filter((w) => stageOfWord(w) == null).slice(0, 5);
    mapCard = [
      h('section', { class: 'card pad stack' },
        h('div', { class: 'row between' }, h('h2', null, `Top ${top.length.toLocaleString()} ${unitName}`), h('span', { class: 'small muted' }, per > 1 ? `1 dot = ${per} ${unitName}` : '')),
        h('div', { class: 'dots' }, dots),
        detail,
        legend(),
        h('span', { class: 'tiny muted' }, l.signed ? 'Recognize and up counts as known.' : 'Estimated from the list’s ranks: common words count for more. Recognize and up counts as known.'),
        freqList.credit && h('span', { class: 'tiny muted' }, freqList.name, ' · ', freqList.credit)),
      nextFive.length > 0 && h('div', { class: 'grid2' },
        h('button', { class: 'card s pad-s stack s', style: { border: 'none', textAlign: 'left' }, onclick: () => learnSheet(app, l, nextFive) },
          h('span', { class: 'small muted' }, 'Next 5 to learn'), h('span', null, nextFive.join(', '))),
        h('div', { class: 'card s pad-s stack s' }, h('span', { class: 'small muted' }, 'In your list'), h('span', null, h('b', null, freq.length.toLocaleString()), ` ${unitName}, `, h('b', null, freq.filter((w) => stageOfWord(w) != null).length), ' met'))),
    ];
  } else {
    headline = [h('b', null, ws.length.toLocaleString()), ` ${unitName}, `, h('b', null, counts[4]), ' you know or use.'];
    mapCard = h('section', { class: 'card pad stack' },
      h('h2', null, `Your ${unitName}`),
      ws.length ? h('div', { class: 'dots' }, [...ws].sort((a, b) => a.createdAt - b.createdAt).slice(-400).map((w) => h('button', { title: `${w.lemma} · ${STAGE[w.stage].name}`, style: { background: STAGE[w.stage].bg, boxShadow: `inset 0 0 0 1px ${STAGE[w.stage].bd}` }, onclick: () => app.go(`#/l/${id}/word/${encodeURIComponent(w.lemma)}`) }))) : h('p', { class: 'muted', style: { margin: 0 } }, `No ${unitName} yet.`),
      legend(),
      !l.signed && h('p', { class: 'small muted', style: { margin: 0 } }, 'Import a frequency list (Import → Frequency list) to see how much of everyday ', l.name, ' you know, and what to learn next.'));
  }

  const list = ws
    .filter((w) => (filter == null || w.stage === filter) && (!search || w.lemma.includes(fold(search)) || (w.meaning || '').toLowerCase().includes(search.toLowerCase())))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 300);
  const searchBox = input({ placeholder: `Search your ${unitName}`, value: search, type: 'search', onchange: (e) => app.go(`#/l/${id}/words?${new URLSearchParams({ ...(filter != null ? { stage: filter } : {}), q: e.target.value })}`) });
  const due = q.dueQueue(store, id).length;

  return {
    el: screen({
      back: { href: `#/l/${id}`, label: 'Today' }, tag: `${l.name} · ${l.signed ? 'Signs' : 'Words'}`,
      title: h('span', { class: 'title m', style: { display: 'block' } }, headline),
      body: [
        mapCard,
        h('section', { class: 'card pad stack' },
          searchBox,
          h('div', { class: 'seg' }, [['', 'All'], ...STAGE.slice(1).map((s, i) => [String(i + 1), `${s.name} ${counts[i + 1]}`])].map(([k, label]) => h('a', { class: `segl${(filter == null ? '' : String(filter)) === k ? ' on' : ''}`, href: `#/l/${id}/words${k ? `?stage=${k}` : ''}` }, label))),
          list.length ? h('div', null, list.map((w) => h('a', { class: 'word-row', href: `#/l/${id}/word/${encodeURIComponent(w.lemma)}` },
            h('span', { class: 'dot', style: { background: STAGE[w.stage].bg, boxShadow: `inset 0 0 0 1px ${STAGE[w.stage].bd}` } }),
            h('b', null, l.signed ? w.lemma.toUpperCase() : w.lemma),
            h('span', { class: 'small muted grow ellipsis' }, w.meaning),
            h('span', { class: 'tiny muted' }, STAGE[w.stage].name)))) : h('p', { class: 'muted small', style: { margin: 0 } }, 'Nothing matches.')),
      ],
      foot: [ghostButton('+ Add', { href: `#/l/${id}/word-new`, style: { flex: 'none' } }), due ? roseButton(`Review ${due} →`, { href: `#/review?lang=${id}` }) : null],
      nav: langNav(id, 'words', () => addSheet(app, l)),
    }),
  };
}

const legend = () => h('div', { class: 'row wrap small muted', style: { gap: '6px 14px' } },
  STAGE.map((s, i) => h('span', { class: 'row', style: { gap: '5px' } }, h('span', { class: 'dot', style: { background: s.bg, boxShadow: `inset 0 0 0 1px ${s.bd}` } }), i === 0 ? 'Not met' : s.name)));

/** "Learn these": meanings (hers, looked up, or from Claude), then cards. */
function learnSheet(app, l, list) {
  const rows = list.map((w) => ({ w, meaning: input({ placeholder: 'meaning' }) }));
  const reply = textarea({ placeholder: "Or paste Claude's reply", style: { minHeight: '70px' } });
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, 'Learn these'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    rows.map((r) => h('div', { class: 'row' }, h('b', { style: { width: '120px', flex: 'none' } }, r.w), r.meaning, h('a', { href: lookupUrl(l, r.w), target: '_blank', rel: 'noopener', class: 'small', style: { flex: 'none' } }, '↗'))),
    h('div', { class: 'row wrap' }, smallButton('Copy a prompt for Claude', { onclick: async () => toast((await copyText(meaningsPrompt(list.map((w) => ({ text: w, lemma: w })), l.name))) ? 'Copied.' : 'Copy failed.') })),
    reply,
    roseButton('Make cards', {
      onclick: () => {
        const got = parseMeanings(reply.value, list.length);
        got.forEach((g) => (rows[g.index].meaning.value ||= g.meaning));
        for (const r of rows) {
          q.ensureWord(app.store, l.id, r.w, { meaning: r.meaning.value.trim() });
          q.addWordCards(app.store, l.id, r.w, r.meaning.value.trim() ? ['recognize', 'produce'] : ['recognize']);
        }
        s.close();
        toast(`${plural(rows.length, 'word')} added to today's new cards.`);
      },
    })), { label: 'Learn these' });
}

/* ── Word page ────────────────────────────────────────────────────────────────────────────── */

export function wordView(app, { lang: id, lemma: raw }) {
  const { store } = app;
  const l = q.lang(store, id);
  const lemma = fold(raw);
  const key = `word:${id}:${lemma}`;
  const w = q.words(store, id).find((x) => x.lemma === lemma);
  if (!w) {
    return {
      el: screen({
        back: { href: `#/l/${id}/words`, label: 'Words' }, tag: l.name, title: lemma,
        body: h('section', { class: 'card pad stack' }, h('p', { style: { margin: 0 } }, 'Not in your words yet.'),
          h('div', { class: 'row wrap' }, smallButton('Add it', { class: 'btn-small solid', href: `#/l/${id}/word-new?w=${encodeURIComponent(lemma)}` }), smallButton('I know it', { onclick: () => q.markKnown(store, id, lemma) }))),
      }),
    };
  }
  const caps = q.captures(store, id).filter((c) => c.lemma === lemma).sort((a, b) => a.createdAt - b.createdAt);
  const lem = q.lemmatizer(store, id);
  const used = q.entries(store, id).filter((e) => lemmasIn(e.text || '', lem).has(lemma));
  const save = (patch) => store.update(key, (x) => ({ ...x, ...patch }));
  const meaning = input({ value: w.meaning || '', placeholder: 'meaning', onchange: (e) => save({ meaning: e.target.value.trim() }) });
  const pos = input({ value: w.pos || '', placeholder: 'noun, f. · verb, -ar…', onchange: (e) => save({ pos: e.target.value.trim() }) });
  const notes = textarea({ value: w.notes || '', placeholder: 'Notes: register, where it is used, a mnemonic…', style: { minHeight: '70px' }, onchange: (e) => save({ notes: e.target.value }) });

  const tiles = h('div', { class: 'grid2', style: { gap: '8px' } }, STAGE.slice(1).map((s, i) => {
    const k = i + 1;
    const why = k === 1 ? `${plural(caps.length, 'sentence')} saved` : k === 2 ? 'Recognition card holding' : k === 3 ? 'Recall card holding' : used.length ? `In ${plural(used.length, 'diario entry', 'diario entries')}` : w.usedAt ? 'Marked as used' : w.stageOverride === 4 ? 'Marked as known' : 'Use it in your diario';
    return h('div', { style: { borderRadius: '14px', padding: '10px 12px', background: k <= w.stage ? s.bg : 'var(--soft)', color: k === 4 && w.stage >= 4 ? '#fff' : 'var(--ink)' } },
      h('div', { style: { fontWeight: k === w.stage ? 800 : 500 } }, s.name), h('div', { class: 'tiny', style: { opacity: 0.85 } }, why));
  }));

  const cardsList = w.cards.map((c) => h('div', { class: 'word-row' },
    h('b', { style: { flex: 'none' } }, { recognize: 'Word → meaning', produce: 'Meaning → word', cloze: 'Fill-in', listen: 'Listening', 'sign-recognize': 'Sign → meaning', 'sign-produce': 'Meaning → sign' }[c.kind]),
    h('span', { class: 'small muted grow' }, c.suspended ? 'paused' : c.fsrs.state === 'new' ? 'new' : `next ${new Date(c.fsrs.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${c.fsrs.reps} reviews`),
    smallButton(c.suspended ? 'Resume' : 'Pause', { class: 'btn-small plain', onclick: () => store.put(`card:${c.id}`, { ...c, suspended: !c.suspended }) }),
    h('button', { class: 'x', style: { width: '32px', height: '32px' }, 'aria-label': 'Delete card', onclick: () => store.remove(`card:${c.id}`) }, icon('trash', 14))));
  const missing = (l.signed ? ['sign-recognize', 'sign-produce'] : ['recognize', 'produce']).filter((k) => !w.cards.some((c) => c.kind === k));

  return {
    el: screen({
      back: { href: `#/l/${id}/words`, label: 'Words' }, tag: l.name,
      title: l.signed ? w.lemma.toUpperCase() : w.lemma,
      body: [
        h('section', { class: 'card pad stack' },
          h('div', { class: 'grid2', style: { gap: '8px' } }, field('Meaning', meaning), field('Kind of word', pos)),
          h('a', { href: lookupUrl(l, w.lemma), target: '_blank', rel: 'noopener', class: 'small', style: { fontWeight: 700 } }, 'Look it up ↗'),
          notes),
        h('section', { class: 'card pad stack' }, h('h2', null, 'Progress'), tiles,
          h('div', { class: 'row wrap' },
            w.stage < 4 && smallButton("I've used it", { class: 'btn-small plain', onclick: () => save({ usedAt: Date.now() }) }),
            w.stageOverride != null && smallButton('Unpin the stage', { class: 'btn-small plain', onclick: () => save({ stageOverride: null, usedAt: null }) }))),
        caps.length > 0 && h('section', { class: 'card pad stack' }, h('h2', null, `Where you met it · ${caps.length}`),
          caps.map((c) => {
            const src = c.sourceId ? store.get(`source:${c.sourceId}`) : null;
            return h('div', { class: 'ctx' },
              c.sentence ? h('span', null, marked(c.sentence, c.span)) : h('span', null, c.text),
              h('span', { class: 'tiny muted' }, [src ? h('a', { href: `#/l/${id}/source/${src.id}` }, src.title) : c.via === 'phone' ? 'from your phone' : 'quick capture', c.t != null ? ` · ${formatTime(c.t)}` : '', c.page ? ` · ${c.page}` : '', c.meaning ? ` · “${c.meaning}”` : '']),
              h('button', { class: 'btn-link tiny', style: { alignSelf: 'flex-start', color: 'var(--muted)' }, onclick: () => confirm('Delete this sentence? Cards made from it go too.') && (store.list('card:').filter((k) => k.captureId === c.id).forEach((k) => store.remove(`card:${k.id}`)), store.remove(`capture:${c.id}`)) }, 'delete'));
          })),
        h('section', { class: 'card pad stack' }, h('h2', null, 'Cards'),
          w.cards.length ? h('div', null, cardsList) : h('p', { class: 'muted small', style: { margin: 0 } }, 'No cards yet.'),
          missing.length > 0 && h('div', { class: 'row wrap' }, missing.map((k) => smallButton(`+ ${k.includes('recognize') ? (l.signed ? 'Sign → meaning' : 'Word → meaning') : l.signed ? 'Meaning → sign' : 'Meaning → word'}`, { onclick: () => q.addWordCards(store, id, lemma, [k]) })))),
        h('button', {
          class: 'btn-link small', style: { alignSelf: 'center', color: 'var(--muted)' },
          onclick: () => {
            if (!confirm(`Delete “${lemma}”, its ${plural(w.cards.length, 'card')} and ${plural(caps.length, 'saved sentence')}?`)) return;
            w.cards.forEach((c) => store.remove(`card:${c.id}`));
            caps.forEach((c) => store.remove(`capture:${c.id}`));
            store.remove(key);
            app.go(`#/l/${id}/words`);
          },
        }, 'Delete this word'),
      ],
    }),
  };
}

/* ── A word by hand ───────────────────────────────────────────────────────────────────────── */

export function newWordView(app, { lang: id }, query) {
  const { store } = app;
  const l = q.lang(store, id);
  const word = input({ placeholder: l.signed ? 'Gloss: FINISH, HAVE-TO…' : 'la madrugada, aprovechar…', value: query.w || '' });
  const meaning = input({ placeholder: 'meaning' });
  const example = textarea({ placeholder: l.signed ? 'An example (glossed), optional' : 'A sentence with it, optional (makes a fill-in card possible)', style: { minHeight: '70px' } });
  const make = l.signed ? { 'sign-recognize': true, 'sign-produce': false } : { recognize: true, produce: true, cloze: false };
  const kinds = l.signed ? [['sign-recognize', 'Sign → meaning'], ['sign-produce', 'Meaning → sign']] : [['recognize', 'Word → meaning'], ['produce', 'Meaning → word'], ['cloze', 'Fill-in (needs the sentence)']];

  const save = (again) => {
    const text = word.value.trim();
    if (!text) return word.focus();
    const lemma = fold(text);
    q.ensureWord(store, id, lemma, { meaning: meaning.value.trim() });
    const chosen = kinds.filter(([k]) => make[k]).map(([k]) => k);
    let made = q.addWordCards(store, id, lemma, chosen.filter((k) => WORD_KINDS.includes(k))).length;
    const ex = example.value.trim();
    if (ex) {
      const at = ex.toLocaleLowerCase().indexOf(text.toLocaleLowerCase());
      const cap = captureFromText({ id: newId(), lang: id, text: ex, selStart: Math.max(0, at), selEnd: at >= 0 ? at + text.length : 0, lemma, meaning: meaning.value.trim(), now: Date.now() });
      if (at < 0) cap.span = null;
      made += q.saveCapture(store, cap, chosen.filter((k) => k === 'cloze')).length;
    }
    toast(['Added ', h('b', null, lemma), made ? ` with ${plural(made, 'card')}.` : '.']);
    if (again) {
      word.value = meaning.value = example.value = '';
      word.focus();
    } else app.go(`#/l/${id}/word/${encodeURIComponent(lemma)}`);
  };

  return {
    el: screen({
      back: { href: `#/l/${id}/words`, label: 'Words' }, tag: l.name, title: l.signed ? 'Add a sign' : 'Add a word',
      body: h('section', { class: 'card pad stack' },
        field(l.signed ? 'Sign (gloss)' : 'Word or phrase', word),
        field('Meaning', meaning),
        field('Example', example),
        h('div', { class: 'field' }, h('span', { class: 'field-l' }, 'Cards'), toggles(kinds, make)),
        h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => save(true) }, 'Save and add another')),
      foot: roseButton('Save', { onclick: () => save(false) }),
    }),
  };
}

export { rememberMake, lastMake };
