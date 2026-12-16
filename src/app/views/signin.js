// The full-screen sign-in: the first thing on a new device, so her words are in her account from
// the start. Sign in, create an account, or get a reset link.

import { h, input, MARK } from '../ui.js';

export function signInView(app) {
  const { cloud } = app;
  let mode = 'in';
  const email = input({ type: 'email', autocomplete: 'username', placeholder: 'you@example.com', 'aria-label': 'Email' });
  const pw = input({ type: 'password', autocomplete: 'current-password', placeholder: 'Password', 'aria-label': 'Password' });
  const msg = h('p', { class: 'small', role: 'status', style: { margin: 0, minHeight: '18px' } });
  const go = h('button', { class: 'btn-rose', type: 'submit' }, 'Sign in');
  const swap = h('button', { class: 'btn-link small', type: 'button' }, 'New here? Create an account');
  const forgot = h('button', { class: 'btn-link small', type: 'button', style: { color: 'var(--muted)' } }, 'Forgot password');

  const setMode = (m) => {
    mode = m;
    go.textContent = m === 'in' ? 'Sign in' : 'Create account';
    swap.textContent = m === 'in' ? 'New here? Create an account' : 'Have an account? Sign in';
    pw.setAttribute('autocomplete', m === 'in' ? 'current-password' : 'new-password');
    pw.placeholder = m === 'in' ? 'Password' : 'Password (8+ characters)';
    msg.textContent = '';
  };
  swap.onclick = () => setMode(mode === 'in' ? 'up' : 'in');
  forgot.onclick = async () => {
    if (!email.value.trim()) return (msg.textContent = 'Type your email first, then press Forgot password.');
    msg.textContent = '…';
    try {
      await cloud.resetPassword(email.value.trim());
      msg.textContent = 'Sent a reset link, if that account exists.';
    } catch (e) {
      msg.textContent = e.message;
    }
  };
  const submit = async (e) => {
    e.preventDefault();
    go.disabled = true;
    msg.textContent = '…';
    try {
      if (mode === 'in') {
        await cloud.signIn(email.value.trim(), pw.value);
        app.rerender();
      } else if (await cloud.signUp(email.value.trim(), pw.value)) {
        app.rerender();
      } else {
        msg.textContent = 'Check your email to confirm, then sign in here.';
        setMode('in');
      }
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      go.disabled = false;
    }
  };

  return {
    el: h('div', { class: 'screen signin' },
      ...['a', 'b', 'c'].map((k) => h('div', { class: `cloud ${k}`, 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i'))),
      h('main', { class: 'signin-col' },
        h('div', { class: 'signin-brand' }, h('span', { class: 'ic', html: MARK.replace('width="30" height="25"', 'width="58" height="48"') }), h('span', null, 'palabrista')),
        h('p', { class: 'signin-sub' }, 'Your languages, learned from things you love.'),
        h('form', { class: 'card pad stack', style: { gap: '12px' }, onsubmit: submit },
          h('h1', { class: 'title m' }, 'Welcome'),
          h('p', { class: 'small muted', style: { margin: 0 } }, 'Sign in so your words, cards and diario follow you to every device. Same account as Executive Function.'),
          email, pw, msg, go,
          h('div', { class: 'row between wrap' }, swap, forgot)))),
  };
}
