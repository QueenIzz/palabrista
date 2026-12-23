const $ = (id) => document.getElementById(id);

chrome.storage.local.get(['token']).then(({ token = '' }) => {
  $('token').value = token;
  if (token) $('msg').textContent = 'Ready. Highlight a word on any page.';
});

$('save').addEventListener('click', async () => {
  const token = $('token').value.trim();
  if (token && !token.startsWith('pal_')) {
    $('msg').textContent = 'That does not look like a capture token (they start with pal_).';
    return;
  }
  await chrome.storage.local.set({ token });
  $('msg').className = 'ok';
  $('msg').textContent = 'Saved.';
});
