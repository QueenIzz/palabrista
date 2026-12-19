# Vendored libraries

Copied in as files (no build step), loaded only when needed.

- `pdfjs/`: Mozilla's pdf.js 6.5.438, the legacy build (runs on older Safari), from the npm
  package `pdfjs-dist` (`legacy/build/pdf.min.mjs` and `pdf.worker.min.mjs`). Apache License 2.0,
  in `pdfjs/LICENSE`. https://github.com/mozilla/pdf.js. Used by Add to library → Add a file, to
  read the text of a PDF (`src/app/books.js`).
