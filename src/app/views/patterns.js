// Patterns on Study: her patterns with their stage, and the common ones ready to add (like the
// common words). Adding one makes its two cards; they come up in review like any other card.

import { h, fill, smallButton, roseButton, toast, plural, STAGE, sheet, field, input, icon, focusSoon } from '../ui.js';
import * as q from '../../data/queries.js';
import { startersFor, matchFromName, PATTERN_Q } from '../../model/patterns.js';

export function patternsSection(app, l, { startersOnly = false } = {}) {
  const { store } = app;
  const box = h('section', { class: 'card pad stack', id: 'patterns' });
  let more = false;
  const draw = () => {
    const mine = q.patterns(store, l.id);
    const have = new Set(mine.map((p) => p.starter).filter(Boolean));
    const left = startersFor(l).filter((s) => !have.has(s.starter));
    if (startersOnly && !left.length) {
      box.hidden = true;
      return fill(box);
    }
    box.hidden = false;
    const stageTag = (p) => { const s = STAGE[p.stage] || STAGE[1]; return h('span', { class: 'tag', style: { background: s.bg, border: `1px solid ${s.bd}`, padding: '3px 9px', fontSize: '12px' } }, s.name); };
    const row = (p, saved) => h('div', { class: 'row between', style: { gap: '10px', padding: '8px 0', borderTop: '1px solid var(--line, #EEF0EE)' } },
      h('div', { class: 'stack', style: { gap: '2px', minWidth: 0 } }, h('b', null, p.name), p.meaning && h('span', { class: 'small muted' }, p.meaning)),
      saved ? stageTag(p) : smallButton('+ Add', { class: 'btn-small', onclick: () => { q.addPattern(store, l.id, p); toast(`Added ${p.name}: two cards, in your next reviews.`); draw(); } }));
    const shown = more ? left : left.slice(0, 4);
    if (startersOnly) {
      return fill(box,
        h('div', { class: 'row between' }, h('h2', null, 'Common patterns to add'), h('span', { class: 'tiny muted' }, `${left.length} left`)),
        h('div', null, shown.map((p) => row(p, false))),
        h('div', { class: 'row wrap', style: { gap: '10px' } },
          left.length > shown.length && h('button', { class: 'btn-link small', onclick: () => { more = true; draw(); } }, `Show all ${left.length}`),
          left.length > 1 && smallButton(`Add all ${plural(left.length, 'pattern')}`, { class: 'btn-small plain', onclick: () => { for (const s of left) q.addPattern(store, l.id, s); toast(`${plural(left.length, 'pattern')} added. New cards start at your daily pace.`); draw(); } })));
    }
    fill(box,
      h('div', { class: 'row between' }, h('h2', null, mine.length ? `Patterns · ${mine.length}` : 'Patterns'), mine.length > 0 && h('a', { class: 'small', style: { fontWeight: 700 }, href: `#/review?${new URLSearchParams({ lang: l.id, practice: '1', from: 'words', kind: PATTERN_Q })}` }, 'Practice patterns →')),
      smallButton('+ Add your own', { class: 'btn-small', style: { alignSelf: 'flex-start' }, onclick: () => patternSheet(app, l, null, { onSaved: draw }) }),
      h('p', { class: 'small muted', style: { margin: 0 } }, 'Structures, not single words. Each gets two cards and climbs Seen → Recognize → Recall → Use; it reaches Use when you write it in your diario.'),
      mine.length > 0 && h('div', null, mine.map((p) => row(p, true))),
      left.length > 0 && h('div', { class: 'stack s' },
        h('b', { class: 'small' }, mine.length ? 'More common patterns' : 'Common patterns to start with'),
        h('div', null, shown.map((p) => row(p, false))),
        left.length > shown.length && h('button', { class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { more = true; draw(); } }, `Show all ${left.length}`),
        left.length > 1 && smallButton(`Add all ${plural(left.length, 'pattern')}`, { class: 'btn-small plain', style: { alignSelf: 'flex-start' }, onclick: () => { for (const s of left) q.addPattern(store, l.id, s); toast(`${plural(left.length, 'pattern')} added. New cards start at your daily pace.`); draw(); } })));
  };
  draw();
  return box;
}

/**
 * Add a pattern of her own, or edit one (`p`). `sentence`/`en`: a first example to start from
 * (a saved sentence, a mistake's fix). The pattern as written is also the rule the app uses to
 * find it in her diario; each sentence shows ✓ when that rule finds it there.
 */
export function patternSheet(app, l, p = null, { sentence = '', en = '', onSaved } = {}) {
  const { store } = app;
  const name = input({ value: p?.name || '', placeholder: 'tan … como', style: { fontWeight: 700 } });
  const meaning = input({ value: p?.meaning || '', placeholder: 'as … as' });
  const hint = input({ value: p?.hint || '', placeholder: 'optional: tan + adjective + como' });
  const rows = [];
  const list = h('div', { class: 'stack', style: { gap: '12px' } });
  // A pattern's own rule (the common ones have hand-made ones) holds until she renames it.
  const ruleOf = () => (p?.match && name.value.trim() === p.name ? p.match : matchFromName(name.value));
  const found = () => { const m = ruleOf(); return (text) => !!(m && text.trim() && q.patternSpan(store, l.id, { match: m }, text)); };
  const rule = h('span', { class: 'small muted' });
  const drawRule = () => {
    const m = ruleOf();
    fill(rule, m ? ['The app looks for ', h('b', { style: { color: 'var(--ink)' } }, name.value.trim()), ' in your diario. Write … where words go; words like adjective, infinitive or subjunctive are slots.']
      : 'Write it the way you’d note it: tan … como, acabar de + infinitive, lo + adjective + que.');
    const has = found();
    for (const r of rows) fill(r.check, r.text.value.trim() ? (has(r.text.value) ? h('span', { style: { color: '#2E7D6B', fontWeight: 700 } }, `✓ has ${name.value.trim() || 'the pattern'}`) : h('span', { class: 'muted' }, 'The app can’t find the pattern here')) : '');
  };
  const addRow = (ex = {}) => {
    const r = { text: input({ value: ex.text || '', placeholder: 'A sentence in ' + l.name, lang: l.code || null }), en: input({ value: ex.en || '', placeholder: 'Its English' }), alts: [], check: h('span', { class: 'tiny' }) };
    const altBox = h('div', { class: 'stack', style: { gap: '6px' } });
    const addAlt = (v = '') => { const a = input({ value: v, placeholder: 'Another right way to say it' }); r.alts.push(a); altBox.append(a); return a; };
    (ex.alts || []).forEach(addAlt);
    r.text.addEventListener('input', drawRule);
    rows.push(r);
    list.append(h('div', { class: 'row', style: { gap: '8px', alignItems: 'flex-start' } },
      h('b', { class: 'muted', style: { width: '18px', paddingTop: '12px' } }, String(rows.length)),
      h('div', { class: 'stack grow', style: { gap: '6px', minWidth: 0 } }, r.text, r.en, altBox,
        h('div', { class: 'row between' }, r.check, h('button', { type: 'button', class: 'btn-link tiny', onclick: () => addAlt().focus() }, '+ another way to say it')))));
  };
  const start = p?.examples?.length ? p.examples : [sentence || en ? { text: sentence, en } : {}, {}];
  start.forEach(addRow);
  if (start.length < 3) addRow();
  name.addEventListener('input', drawRule);
  drawRule();

  const save = () => {
    const nm = name.value.trim();
    if (!nm) return name.focus();
    const examples = rows.map((r) => ({ text: r.text.value.trim(), en: r.en.value.trim(), alts: r.alts.map((a) => a.value.trim()).filter(Boolean) }))
      .filter((e) => e.text).map(({ alts, ...e }) => (alts.length ? { ...e, alts } : e));
    if (examples.length < 1) return toast('Add at least one example sentence.');
    const noEn = rows.find((r) => r.text.value.trim() && !r.en.value.trim());
    if (noEn) { toast('Add the English: the say-it card asks for it.'); return noEn.en.focus(); }
    const spec = { name: nm, meaning: meaning.value.trim(), hint: hint.value.trim(), match: ruleOf(), examples };
    if (p) {
      store.update(p.key || `pattern:${l.id}:${p.id}`, (x) => x && { ...x, ...spec });
      toast('Saved.');
    } else {
      q.addPattern(store, l.id, spec);
      toast(`Added ${nm}: two cards, in your next reviews.`);
    }
    s.close();
    onSaved?.();
  };
  const s = sheet(h('div', { class: 'stack' },
    h('div', { class: 'sheet-head' }, h('h2', null, p ? 'Edit the pattern' : 'Add a pattern'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => s.close() }, icon('close', 16))),
    field('The pattern', name), rule,
    field('What it means', meaning),
    field('Hint', hint, 'Optional. Hidden on the card until you ask for it.'),
    h('div', { class: 'stack s' }, h('b', { class: 'small' }, 'Sentences ', h('span', { class: 'muted', style: { fontWeight: 500 } }, '· 1 or more; extra sentences rotate in review')), list,
      h('button', { type: 'button', class: 'btn-link small', style: { alignSelf: 'flex-start' }, onclick: () => { addRow(); drawRule(); rows.at(-1).text.focus(); } }, '+ another sentence')),
    h('div', { class: 'row wrap', style: { gap: '12px' } }, h('button', { class: 'btn-coral full', onclick: save }, p ? 'Save pattern' : 'Add pattern · 2 cards'), !p && h('span', { class: 'small muted' }, 'Starts at Seen, with your new cards'))), { label: p ? 'Edit the pattern' : 'Add a pattern' });
  focusSoon(p ? meaning : name);
  return s;
}
