# Palabrista: saving media and mining words in context

This is the part to get right first, because everything else hangs off it.
Cards, the word page, the frequency map and the diario all point back to
"where did I meet this?". If the data shape is right from day one, every
other feature can show context for free.

## The idea in one line

Every word you learn should keep the real sentence, and the real moment, where
you met it. You should be able to go back to that moment with one tap.

## The pieces (data model)

```
Language ─┬─ Source        a thing you learn from: an episode, video, book, podcast, article, class, conversation
          │    └─ Segment  one line of it: a subtitle line, a sentence, a page paragraph (with time or page)
          │         └─ Capture   what you saved: the highlighted word(s) in that segment
          │                       + the line before and after, a translation, a note
          ├─ Word (lemma)  "aprovechar". All its forms (aproveché, aprovechando) point here
          │    └─ stage: Seen / Recognize / Recall / Use
          └─ Card          made FROM a capture, so it always knows its sentence and source
```

Rules that make this work:
- **Source = Library item.** I'd merge "shelf" and "media diary" into one
  **Library**. A book on your shelf is also the thing you mine from and log time
  against. Each item has a status (want / using / finished), progress (episode,
  page, timestamp) and its captures.
- **A capture always keeps its context**: the full line, the line before and
  after, where it was (14:22 / p. 88), and a link back. Even a rushed capture
  keeps the source and time.
- **Words are stored by lemma.** Tapping "aproveché" files it under
  *aprovechar*, so one word collects every sentence you've met it in. The app
  ships an offline Spanish lemma table plus a frequency list. Open lists exist
  for both; their licenses need checking before shipping.
- **Meeting a word in media counts.** Capturing it marks it *Seen*; capturing it
  again in a new place is logged on its word page.

## Four ways in, all landing in the same place

### 1. With a transcript: tap any word (the main way)
You open a Source's **reader**: the video or audio at the top, the transcript
below. Every word is tinted by its stage, so unknown words stand out, and you
tap one to capture it.
- **Where the text comes from**:
  - YouTube's own "Show transcript" panel: copy and paste it, and the app
    reads the `0:14 text` timestamps.
  - Subtitle files (.srt / .vtt).
  - Podcast transcripts (Hoy Hablamos, Radio Ambulante and many others publish them).
  - Pasted article or book text.
  - Markdown made by Claude on the side, for example from a photo of a book
    page.
- **YouTube plays inside Palabrista** through YouTube's embed player, which
  lets the app read the current time and jump to a timestamp. Captures know
  their exact second, and later a card can replay that moment (start/end
  clip).
- **"Just one new word" lines**: the reader marks lines where you know every
  word but one. Those are the best sentences to mine, because they're
  understandable with exactly one thing to learn.

### 2. No transcript, mid-episode: quick capture
For Netflix on the TV, a conversation, or class: a big phone button opens a
capture sheet that's already filled in with the Source you're "watching" and
a running timestamp you can nudge (±10 s).
- You type or dictate (Spanish voice typing) what you heard. Spelling can be
  rough; you tidy it later.
- It goes to an **Inbox** you sort later. Sorting means fixing spelling,
  confirming the word and adding a translation.

### 3. While browsing on a computer: the Palabrista extension (Chrome + Brave)
Brave runs Chrome extensions, so one extension covers both. It's a private
extension you load yourself (Developer mode); it doesn't need to be in the
Chrome Web Store.
- **Articles and any web page**: highlight a word or phrase, then right-click
  "Save to Palabrista" (or press a shortcut). It saves the whole sentence
  around your highlight, the page title and the link, plus the paragraph for
  context.
- **YouTube**: while the video plays, a small Palabrista button sits on the
  player. It reads the caption line on screen right now plus the video's
  current second. Click a word in the captions to save it in that sentence.
  It can also "send this whole video to my Library" with its transcript, so
  the reader screen is filled in for you.
- **Netflix in the browser** (not the TV): subtitles are drawn on the page, so
  the extension can read the line on screen the same way.
- **Instagram / TikTok / other video**: saves the link and the video's current
  time; you type the gloss or line.
- **Where saves go**: straight into the same captures as the app (through
  Supabase), so they show up on your phone too. If you're offline, they wait
  and send later.
- **Honest cost**: the extension reads each site's page layout. When YouTube
  or Netflix change their pages, a site may stop working until I update it.
  Plain article saving almost never breaks.

### 4. From anywhere else: the capture link
One web address, `palabrista.app/capture?text=…&url=…&t=…`, that anything can open.
- **On a computer:** a bookmark button (bookmarklet). Highlight text on any
  page and click it. On a YouTube or other video page it also grabs the
  video's current time. This covers most of what a browser extension would do,
  for almost no work.
- **On Android:** Palabrista shows up in the phone's share menu.
- **On iPhone:** web apps can't join the share menu, so a small iOS Shortcut
  ("Share to Palabrista") opens the capture link instead. I'd write it for
  you.

### 5. ASL: signs aren't text, so capture the moment
You can't tap a word in a signed video, so an ASL capture is a **clip**:
- **What you save**: mark in and out points on the video (YouTube embeds can
  loop that range), type a gloss (FINISH) and the meaning, and optionally
  record yourself copying the sign with the camera.
- **Videos that can't be embedded** (Instagram, TikTok): save the link and
  timestamp, and your own recording becomes the card's video. Copying the sign
  yourself is good practice anyway.

## What a capture turns into
One capture can make any of these cards (you pick; defaults remembered):
- **Fill-in-the-blank**: the real sentence with the word blanked.
- **Listening** (YouTube or a recorded clip): play the line, then ask "what did they say?"
- **Word card**: meaning ↔ word, using this sentence as the example.
- **Changing examples**: each time the word card comes up, it shows a
  *different* sentence you've met it in. Seeing a word in varied contexts
  helps it transfer to real use.

## Honest limits
- **Netflix and other streaming apps** can't be embedded or read from, so
  they use quick capture or a pasted subtitle file. Tools like Language
  Reactor export saved words as CSV, which Palabrista can import (later).
- **YouTube captions** for other people's videos can't be downloaded through
  YouTube's official API. Pasting from the Show transcript panel works
  reliably; auto-fetching would be fragile.
- **Personal use only.** Palabrista stores snippets and your notes, not
  whole episodes.

## Build order (updated with Isabel's answers, 2026-12-16)
1. The data model above, with offline storage and sync (Supabase).
2. Library + Source pages + Inbox.
3. Reader: paste transcript or .srt, words tinted by stage, tap to capture, lemma lookup.
   (She watches YouTube on a laptop and listens to podcasts, so this comes first.)
4. YouTube player inside the reader (timestamps, replaying clips on cards).
5. The Chrome/Brave extension: article highlights, YouTube captions, Netflix-in-browser.
6. ASL clip capture (in/out points, recording yourself), including Instagram links.
7. Quick capture on the phone + the iOS "Share to Palabrista" Shortcut (she has an iPhone).
8. Later: photo of a page → text in the app (OCR) for books, Language Reactor import.
9. Later: conjugation practice (Spanish). Drill verbs by tense and person, starting with the verbs
   already in her words, and use the sentences she saved as the prompts where possible.

## Built (2026-12-15)
Steps 1–7 are built, plus the tools around them (diario, import, Claude placement and meanings,
mistake bank, time & goals, notebook, time capsule). Not yet: 8 (OCR, Language Reactor import),
9 (conjugation practice), a bundled Spanish form list (forms are guessed only against her own words
for now), and syncing her own recordings (they stay on the device they were made on).

## Decided (2026-12-16)
- **Phone**: iPhone, so phone sharing uses an iOS Shortcut.
- **Where she watches**: YouTube on a laptop, podcasts, books / articles /
  Instagram. She asked for a Chrome/Brave extension to grab words while
  browsing.
- **Meanings**: both. She types them when she knows them (with a one-tap
  dictionary link); the rest go to Claude in a batch: export the unsorted
  words, Claude fills them in chat, paste back.
- **Library**: one Library, with shelf and media diary merged.
