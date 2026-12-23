# Palabrista on your iPhone: “Save to Palabrista”

This Shortcut puts a word in your Palabrista Inbox from any app's Share button: a highlighted
sentence in Safari or Kindle, a YouTube or Instagram link, a podcast episode. It also works from
the Action button or a Home Screen icon while you're watching TV. It sends straight to your
account with your capture token, so it works even when Palabrista isn't open.

**Before you start:** in Palabrista go to Settings → Phone & browser capture → **Make a capture
token**, then tap **Copy Shortcut settings** and paste it into a note. You need three values from
it: the URL, the apikey and the token. Don't share the token. If it ever leaks, make a new one;
that turns the old one off.

## Build it (about 5 minutes)

Open **Shortcuts** → **+** → name it **Save to Palabrista**.

1. Tap the **ⓘ** (details) → turn on **Show in Share Sheet**. Under the share sheet types, keep
   **Text**, **URLs** and **Safari web pages**.
   In the first block (“Receive … from Share Sheet”), set *If there's no input* → **Ask For Text**.
2. Add **Get URLs from Input** (input: Shortcut Input).
3. Add **Get Text from Input** (input: Shortcut Input).
4. Add **Ask for Input**: question **Which word?**, type Text. Leave the default answer empty.
   *(Leave it blank and tap Done to save the whole line and pick the word later in the Inbox.)*
5. Add **Get Contents of URL**:
   - URL: the **URL** line from your note (ends in `/rest/v1/rpc/palabrista_capture`).
   - Method: **POST**.
   - Headers: add `apikey` = the **apikey** line, and `Content-Type` = `application/json`.
   - Request Body: **JSON**, with these fields:
     - `p_token` (Text) = your **token**
     - `p_item` (Dictionary), containing:
       - `lang` (Text) = `es` (the **lang** line in your note; the app is Spanish only for now)
       - `heard` (Text) = the **Text** from step 3
       - `word` (Text) = **Provided Input** from step 4
       - `url` (Text) = the **URLs** from step 2
6. Add **Show Notification**: “Saved to Palabrista ✓”.

## Use it

- **Reading in Safari or Kindle:** select the sentence → Share → **Save to Palabrista** → type the
  word → Done.
- **YouTube or Instagram:** Share → **Save to Palabrista** → type the word. The link is filed under
  a Library item for that video or post.
- **Watching TV:** run it from the Action button, the Home Screen or Siri (“Save to Palabrista”):
  type or dictate the line you heard, then the word.

Everything lands in **Library → Inbox**. There you fix the spelling, add the meaning (or ask Claude
for a batch of them), and make cards.

## If it doesn't work

- “Unknown capture token”: make a new token in Settings and paste it into step 5.
- Nothing arrives: check that `p_item` is a **Dictionary** inside the JSON body, not Text.
- A Spanish Shortcut for each language: duplicate the Shortcut and change `lang`.
