// The full-screen sign-in: the first thing on a new device, so her words are in her account from
// the start. Sign in, create an account, a reset link, a new password, or try it on this device
// first (words stay here until she signs in). Then Today; the "pick a language" first run is parked
// while the app is Spanish only (why: model/features.js).

import { h, fill, input, icon, MARK, clouds, toast } from '../ui.js';
import * as q from '../../data/queries.js';
import { addLang, PRESETS, addLangSheet } from './home.js';

export const DEVICE_ONLY = 'palabrista.deviceOnly';
export const deviceOnly = () => !!localStorage.getItem(DEVICE_ONLY);

const mailFor = (email) => {
  const d = (email.split('@')[1] || '').toLowerCase();
  if (/^(gmail|googlemail)\./.test(d)) return 'https://mail.google.com/';
  if (/^(outlook|hotmail|live|msn)\./.test(d)) return 'https://outlook.live.com/mail/';
  if (/^(icloud|me|mac)\./.test(d)) return 'https://www.icloud.com/mail/';
  if (/^yahoo\./.test(d)) return 'https://mail.yahoo.com/';
  return null;
};
const wrongPassword = (m) => /invalid login|invalid credentials|invalid_grant|wrong password/i.test(m || '');

// Sample words for the sky on the desktop sign-in (decoration, not her words).
const FLOATS = [
  ['se me olvidó', 'I forgot (it slipped my mind)', 'Hoy Hablamos · 412', 'Seen', 'f1'],
  ['aprovechar', 'to make the most of', 'Valeria · S2 E3', 'Recall', 'f2'],
  ['la madrugada', 'the small hours', 'Valeria · S2 E3', 'Recognize', 'f3'],
];

function brand(big) {
  return h('div', { class: `si-brand${big ? ' big' : ''}` },
    h('div', { class: 'si-logo' }, h('span', { class: 'ic', html: MARK.replace('width="30" height="25"', big ? 'width="54" height="44"' : 'width="36" height="30"') }), h('span', null, 'palabrista')),
    h('p', null, 'Words you meet, kept in the sentence you met them.'));
}

/** Sky, the brand (a cloud on the left on desktop, above the card on phones) and a card. */
function frame(card) {
  const wide = matchMedia('(min-width: 900px)').matches;
  return h('div', { class: 'screen signin' },
    clouds(),
    wide
      ? h('main', { class: 'si-wide' },
        h('div', { class: 'si-hero' },
          h('div', { class: 'si-cloud', 'aria-hidden': 'true' }),
          brand(true),
          FLOATS.map(([w, en, from, st, cls]) => h('div', { class: `si-float ${cls}`, 'aria-hidden': 'true' }, h('div', { class: 'row between' }, h('b', null, w), h('span', { class: 'si-st' }, st)), h('span', null, en), h('span', { class: 'tiny' }, from)))),
        card)
      : h('main', { class: 'si-narrow' }, h('div', { class: 'si-phone-cloud' }, brand(false)), card));
}

export function signInView(app, query = {}) {
  const { cloud, store } = app;
  let mode = query.mode || 'in'; // in · up · sent · forgot · forgotSent · local · reset
  let busy = false;
  let error = '';
  let decided = null; // 'add' | 'out', once she has chosen what happens to the words on this device
  const root = h('div', { class: 'si-card card' });
  const email = input({ type: 'email', autocomplete: 'username', placeholder: 'you@example.com', 'aria-label': 'Email' });
  const pw = input({ type: 'password', autocomplete: 'current-password', placeholder: '••••••••', 'aria-label': 'Password' });
  const npw = input({ type: 'password', autocomplete: 'new-password', placeholder: '••••••••', 'aria-label': 'New password' });
  const showNpw = h('input', { type: 'checkbox', class: 'tick', onchange: (e) => (npw.type = e.target.checked ? 'text' : 'password') });
  // every language, hidden ones too: "leave them out" clears them from this device
  const localWords = () => q.allLangs(store).reduce((a, l) => a.concat(q.words(store, l.id)), []);

  const label = (t, el, hint) => h('label', { class: 'si-field' }, h('b', null, t), el, hint);
  const busyText = { 'Sign in': 'Signing in', 'Create account': 'Creating your account', 'Send reset link': 'Sending', 'Save and sign in': 'Saving', 'Add them to my account': 'Signing in' };
  const primary = (text, onclick, { disabled } = {}) => h('button', { class: `si-primary${busy ? ' busy' : ''}`, type: onclick ? 'button' : 'submit', disabled: disabled || busy || null, onclick }, busy ? [h('span', { class: 'spin', 'aria-hidden': 'true' }), ` ${busyText[text] || text}…`] : text);
  const tabs = () => h('div', { class: 'si-tabs', role: 'tablist' },
    h('button', { type: 'button', role: 'tab', class: mode === 'in' ? 'on' : '', 'aria-selected': String(mode === 'in'), onclick: () => setMode('in') }, 'Sign in'),
    h('button', { type: 'button', role: 'tab', class: mode === 'up' ? 'on' : '', 'aria-selected': String(mode === 'up'), onclick: () => setMode('up') }, 'Create account'));
  const offline = () => !navigator.onLine && h('div', { class: 'si-offline' }, h('span', null, h('b', null, "You're offline. "), 'Try it on this device for now; it syncs the moment you sign in.'));
  const tryLocal = () => { localStorage.setItem(DEVICE_ONLY, '1'); location.hash = '#/'; app.rerender(); };
  const tryHere = () => [
    h('div', { class: 'si-or' }, h('span', null, 'or')),
    h('button', { type: 'button', class: 'si-ghost', onclick: tryLocal }, 'Try it on this device first'),
    h('p', { class: 'tiny muted si-center' }, 'Your words stay here until you sign in, then they sync.')];
  const setMode = (m) => { mode = m; error = ''; draw(); };

  const run = async (fn) => {
    busy = true;
    error = '';
    draw();
    try {
      await fn();
    } catch (e) {
      error = e.message || String(e);
    } finally {
      busy = false;
      if (root.isConnected) draw();
    }
  };
  const finish = () => {
    localStorage.removeItem(DEVICE_ONLY);
    location.hash = '#/';
    app.rerender();
  };
  const signIn = () => run(async () => {
    // Tried it on this device first? Ask what happens to those words before they meet the account.
    if (deviceOnly() && !decided && localWords().length) { mode = 'local'; return; }
    // Never wipe local words until signIn succeeds!
    await cloud.signIn(email.value.trim(), pw.value, { forgetLocal: decided === 'out' });
    finish();
  });

  function draw() {
    const err = error && h('p', { class: 'si-error', role: 'alert' }, wrongPassword(error) ? 'That password doesn’t match. Try again, or reset it.' : error);
    const off = !navigator.onLine;
    if (mode === 'in') {
      pw.setAttribute('autocomplete', 'current-password');
      pw.classList.toggle('bad', wrongPassword(error));
      return fill(root, h('form', { class: 'stack si-form', onsubmit: (e) => { e.preventDefault(); signIn(); } },
        tabs(), offline() || [h('h1', null, 'Bienvenida de vuelta'), h('p', { class: 'si-sub' }, 'Welcome back. Your words are waiting.')],
        label('Email', email), label('Password', pw), err,
        primary('Sign in', null, { disabled: off }),
        !off && h('div', { class: 'row between si-links' }, h('button', { type: 'button', class: 'btn-link small', onclick: () => setMode('forgot') }, 'Forgot password?'), h('span', { class: 'tiny muted' }, 'Same account as Executive Function')),
        off ? h('button', { type: 'button', class: 'si-ghost', onclick: tryLocal }, 'Try it on this device first') : tryHere()));
    }
    if (mode === 'up') {
      pw.setAttribute('autocomplete', 'new-password');
      pw.classList.remove('bad');
      return fill(root, h('form', { class: 'stack si-form', onsubmit: (e) => { e.preventDefault(); run(async () => { if (pw.value.length < 8) throw new Error('8 or more characters, please.'); if (await cloud.signUp(email.value.trim(), pw.value)) finish(); else mode = 'sent'; }); } },
        tabs(), offline() || [h('h1', null, 'Empieza aquí'), h('p', { class: 'si-sub' }, 'Start here. One account for your phone and laptop.')],
        label('Email', email), label('Password', pw, h('span', { class: 'tiny muted' }, '8 or more characters')), err,
        primary('Create account', null, { disabled: off }),
        h('p', { class: 'tiny muted si-center' }, 'Already use Executive Function? ', h('button', { type: 'button', class: 'btn-link tiny', onclick: () => setMode('in') }, 'Sign in with that account')),
        tryHere()));
    }
    if (mode === 'sent') {
      const mail = mailFor(email.value);
      return fill(root, h('div', { class: 'stack si-form' },
        h('span', { class: 'si-badge' }, icon('inbox', 22)),
        h('h1', null, 'Mira tu correo'), h('p', { class: 'si-sub' }, 'Check your email.'),
        h('p', { style: { margin: 0 } }, 'We sent a link to ', h('b', null, email.value.trim()), '. Tap it to confirm your account, then come back here.'),
        mail && h('a', { class: 'si-ghost', href: mail, target: '_blank', rel: 'noopener' }, 'Open mail'),
        h('div', { class: 'row between' },
          h('button', { type: 'button', class: 'btn-link small', style: { fontWeight: 800, textDecoration: 'none' }, onclick: () => run(async () => { await cloud.signUp(email.value.trim(), pw.value); toast('Sent again.'); }) }, 'Send it again'),
          h('button', { type: 'button', class: 'btn-link small', style: { color: 'var(--muted)', textDecoration: 'none' }, onclick: () => setMode('up') }, 'Use a different email')),
        err,
        h('p', { class: 'tiny muted', style: { margin: 0 } }, 'It comes from ', h('b', null, 'Supabase Auth'), ' (the sign-in service Palabrista uses), not from “Palabrista”. Nothing after a minute? Look in spam or promotions.')));
    }
    if (mode === 'forgot' || mode === 'forgotSent') {
      return fill(root, h('form', { class: 'stack si-form', onsubmit: (e) => { e.preventDefault(); run(async () => { await cloud.resetPassword(email.value.trim()); mode = 'forgotSent'; }); } },
        h('button', { type: 'button', class: 'btn-link small si-back', onclick: () => setMode('in') }, '‹ Back to sign in'),
        h('h1', null, '¿Olvidaste la contraseña?'), h('p', { class: 'si-sub' }, 'Forgot your password? It happens.'),
        label('Email', email),
        mode === 'forgotSent'
          ? h('p', { class: 'si-note' }, 'Sent. If that account exists, a link is on its way from Supabase Auth. Tap it to choose a new password.')
          : h('p', { class: 'small muted', style: { margin: 0 } }, 'We’ll send a link to choose a new one.'),
        err, mode === 'forgot' && primary('Send reset link', null, { disabled: off })));
    }
    if (mode === 'local') {
      const ws = localWords();
      return fill(root, h('div', { class: 'stack si-form' },
        h('button', { type: 'button', class: 'btn-link small si-back', onclick: () => setMode('in') }, '‹ Back to sign in'),
        h('span', { class: 'si-badge rose', html: MARK }),
        h('h1', null, `${ws.length} ${ws.length === 1 ? 'word' : 'words'} on this device`), h('p', { class: 'si-sub' }, 'You saved these before signing in.'),
        h('div', { class: 'chips' }, ws.slice(0, 4).map((w) => h('span', { class: 'chip-p', style: { fontWeight: 800 } }, w.lemma)), ws.length > 4 && h('span', { class: 'chip-p' }, `+ ${ws.length - 4} more`)),
        primary('Add them to my account', () => { decided = 'add'; mode = 'in'; signIn(); }),
        h('button', { type: 'button', class: 'si-ghost', onclick: () => { if (confirm('Leave these words out? They are removed from this device after you sign in; nothing in your account changes.')) { decided = 'out'; mode = 'in'; signIn(); } } }, 'Leave them out'),
        h('p', { class: 'tiny muted', style: { margin: 0 } }, 'Nothing is lost either way: words already in your account stay.')));
    }
    if (mode === 'reset') {
      return fill(root, h('form', { class: 'stack si-form', onsubmit: (e) => { e.preventDefault(); run(async () => { if (npw.value.length < 8) throw new Error('8 or more characters, please.'); await cloud.updatePassword(npw.value); toast('Saved. You are signed in.'); finish(); }); } },
        h('h1', null, 'Una contraseña nueva'), h('p', { class: 'si-sub' }, 'Choose a new password', cloud.user()?.email ? [' for ', cloud.user().email] : '', '.'),
        label('New password', npw, h('span', { class: 'tiny muted' }, '8 or more characters')),
        h('label', { class: 'row', style: { gap: '10px' } }, showNpw, h('span', { class: 'small' }, 'Show password')),
        err, primary('Save and sign in', null, { disabled: off })));
    }
    mode = 'in';
    return draw();
  }
  draw();
  const redraw = () => root.isConnected && draw();
  addEventListener('online', redraw);
  addEventListener('offline', redraw);
  return { el: frame(root), destroy: () => { removeEventListener('online', redraw); removeEventListener('offline', redraw); } };
}

/** Signed in on a new device, before the first sync has brought her words down. */
export function openingView(app) {
  const { cloud } = app;
  const card = h('section', { class: 'card pad stack opening-card', role: 'status' });
  const draw = () => {
    const stuck = ['offline', 'error'].includes(cloud.status.state);
    fill(card,
      h('div', { class: 'opening-brand' }, h('span', { class: 'ic', html: MARK }), h('span', null, 'palabrista')),
      h('h2', null, stuck ? 'Your words aren’t here yet' : 'Getting your words…'),
      h('p', { class: 'small muted', style: { margin: 0 } }, cloud.status.state === 'offline' ? 'You’re offline. Connect once to load them on this device.' : stuck ? 'Sync had trouble. Your words are safe in your account.' : 'This only happens the first time on a device.'),
      stuck && h('button', { type: 'button', class: 'btn-small solid', onclick: () => cloud.syncNow() }, 'Try again'));
  };
  draw();
  return { el: h('div', { class: 'screen' }, clouds(), h('main', { class: 'col opening' }, card)), destroy: cloud.onStatus(draw) };
}

/** First run: what is she learning? One tap, then Today. Parked while the app is Spanish only. */
export function firstRunView(app) {
  const { cloud } = app;
  let pick = 'es';
  const OPTIONS = [
    { id: 'es', ic: 'Ñ', name: 'Español', sub: 'Spanish: words, sentences, conjugation' },
    { id: 'asl', ic: '🤟', name: 'ASL', sub: 'American Sign Language: signs and videos' },
    { id: 'other', ic: '+', name: 'Something else', sub: 'Name it; you can add more later' },
  ];
  const list = h('div', { class: 'stack fr-list' });
  const go = h('button', { class: 'si-primary fr-go' });
  const draw = () => {
    fill(list, OPTIONS.map((o) => h('button', { type: 'button', class: `fr-opt${pick === o.id ? ' on' : ''}`, 'aria-pressed': String(pick === o.id), onclick: () => { pick = o.id; draw(); } },
      h('span', { class: 'fr-ic' }, o.ic), h('span', { class: 'grow stack', style: { gap: '2px', textAlign: 'left' } }, h('b', null, o.name), h('span', { class: 'small muted' }, o.sub)), pick === o.id && h('span', { class: 'fr-check' }, '✓'))));
    go.textContent = pick === 'other' ? 'Name it →' : `Start with ${OPTIONS.find((o) => o.id === pick).name} →`;
  };
  go.onclick = () => (pick === 'other' ? addLangSheet(app) : addLang(app, PRESETS.find((p) => p.id === pick)));
  draw();
  const local = cloud?.configured && !cloud.user();
  return {
    el: h('div', { class: 'screen signin firstrun' }, clouds(),
      h('div', { class: 'fr-top' },
        h('span', { class: 'fr-brand glass' }, h('span', { class: 'ic', html: MARK }), h('span', null, 'palabrista')),
        local && h('a', { class: 'fr-local glass', href: '#/signin' }, 'On this device only · ', h('b', null, 'Sign in to sync'))),
      h('main', { class: 'fr-col' },
        h('span', { class: 'eyebrow fr-step' }, 'Step 1 of 1'),
        h('h1', { class: 'fr-title' }, 'What are you learning?'),
        h('p', { class: 'fr-sub' }, 'Pick one to start. Your Library, words and diario are kept per language.'),
        list, go)),
  };
}
