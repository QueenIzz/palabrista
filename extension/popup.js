const $ = (id) => document.getElementById(id);

chrome.storage.local.get(['token', 'lang']).then(({ token = '', lang = 'es' }) => {
  $('token').value = token;
  if (['es', 'asl'].includes(lang)) $('lang').value = lang;
  else {
    $('lang').value = 'other';
    $('other').value = lang;
    $('otherWrap').hidden = false;
  }
  if (token) $('msg').textContent = 'Ready. Highlight a word on any page.';
});

$('lang').addEventListener('change', () => ($('otherWrap').hidden = $('lang').value !== 'other'));

$('save').addEventListener('click', async () => {
  const lang = $('lang').value === 'other' ? $('other').value.trim() : $('lang').value;
  const token = $('token').value.trim();
  if (token && !token.startsWith('pal_')) {
    $('msg').textContent = 'That does not look like a capture token (they start with pal_).';
    return;
  }
  await chrome.storage.local.set({ token, lang: lang || 'es' });
  $('msg').className = 'ok';
  $('msg').textContent = 'Saved.';
});
