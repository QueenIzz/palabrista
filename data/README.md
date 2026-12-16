# Bundled word lists (personal use)

Built by `node scripts/build-wordlists.mjs <frequency.csv> <signdata.csv>`.

- `es/frequency.json`: the 10,000 most common Spanish base words, from TV and film subtitles.
  `es/forms.json` maps each form (aproveché, tuvimos, casas) to its base word.
  Source: `frequency.csv` from https://github.com/doozan/spanish_data, which groups the
  OpenSubtitles 2018 counts of https://github.com/hermitdave/FrequencyWords by base word.
  License CC BY-SA. Names, English words and stray letters are dropped.
- `asl/frequency.json`: 2,297 ASL signs, ranked by how often deaf signers rated seeing them (1–7).
  ASL-LEX 2.0 (Sehyr, Caselli, Cohen-Goldberg & Emmorey, 2021), `signdata.csv` from
  https://osf.io/zpha4/, CC BY 4.0. Glosses are lower-cased, with variant numbers dropped
  (`want_2` → `want`) and `_` as `-`.

The ASL ranking is people's judgment, not counts, so the app shows "known of the top 1,000"
for ASL instead of a coverage percentage.
