# Bundled word lists (personal use)

Built by `node scripts/build-wordlists.mjs <frequency.csv> <signdata.csv>`.

- `es/frequency.json`: ~9,920 most common Spanish base words (`rev: 2`), with dictionary-verified
  short English meanings and part-of-speech tags for every entry (source of truth in
  `scripts/es-words.tsv`, built by `node scripts/build-definitions.mjs`; her own meaning always
  wins). `es/forms.json` maps each form (aproveché, tuvimos, casas) to its base word.
  Built by `node scripts/build-spanish-list.mjs <dir>` from a blend of three sources, so no one
  corpus skews it (weights: subtitles 50%, news 30%, Wikipedia 20%):
  - `subs.txt`: OpenSubtitles 2018 word counts, `content/2018/es/es_50k.txt` from
    https://github.com/hermitdave/FrequencyWords (CC BY-SA 4.0);
  - `news.txt`: Leipzig Corpora Collection, Spanish news 2023 (300K sentences),
    `spa_news_2023_300K-words.txt` from https://wortschatz.uni-leipzig.de (CC BY 4.0);
  - `wiki.txt`: `results/eswiki-2022-08-29.txt` from
    https://github.com/IlyaSemenov/wikipedia-word-frequency (MIT);
  - `doozan.csv`: which base word each form belongs to, `frequency.csv` from
    https://github.com/doozan/spanish_data (CC BY-SA);
  - Definitions & POS: verified against English Wiktionary Spanish entries via Kaikki
    (https://kaikki.org/dictionary/Spanish/, CC BY-SA 4.0).
  Small words stay themselves (su, mi, la, eso), old accents go (ése → ese), and names, English,
  acronyms, interjections and vosotros are left out (retired words keep their forms & meanings so
  existing saved words never break).
- `asl/frequency.json`: 2,297 ASL signs, ranked by how often deaf signers rated seeing them (1–7).
  ASL-LEX 2.0 (Sehyr, Caselli, Cohen-Goldberg & Emmorey, 2021), `signdata.csv` from
  https://osf.io/zpha4/, CC BY 4.0. Glosses are lower-cased, with variant numbers dropped
  (`want_2` → `want`) and `_` as `-`.

The ASL ranking is people's judgment, not counts, so the app shows "known of the top 1,000"
for ASL instead of a coverage percentage.
