# Palabrista for Chrome and Brave

Save words while you browse, each with the sentence it came in.

- **Any page:** highlight a word or phrase → click **+ Palabrista** (or right-click → Save to Palabrista).
- **YouTube, Netflix, Disney+, Prime, Max, any video with captions:** press **Alt+Shift+P**. The video
  pauses and the caption line shows up as words. Tap the word, or tap a neighbor to make it a phrase
  (shift-click to pick a longer stretch), then **Save to inbox**. The moment in the video and the
  line before it are saved too. YouTube words get a Library item for the video, so you can
  replay the clip from the card.

Everything lands in Palabrista → Library → **Inbox**.

## Install (once)

1. Open `chrome://extensions` (Brave: `brave://extensions`) and turn on **Developer mode** (top right).
2. Click **Load unpacked** and pick this `extension` folder.
3. Pin it: puzzle-piece icon → pin **Palabrista**.
4. Click the Palabrista button and paste your capture token (Palabrista → Settings → Make a capture
   token). Everything saves to Spanish for now (why: `src/model/features.js`).

To change the shortcut: `chrome://extensions/shortcuts`.

After you edit files here, click the ↻ on the extension's card in `chrome://extensions`, then reload
any open tabs.

## Notes

- It only sends what you choose to save, and only to your own Palabrista account.
- `config.js` is a copy of `src/sync/config.js` (a test checks they match).
- Caption grabbing reads what the site shows on screen, so a site redesign can break it. If that
  happens, highlighting still works wherever text can be selected.
