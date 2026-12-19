# Credits and library sources

Markdown Here with Viewing Mode is an independent fork of Adam Pritchard’s Markdown Here. The original MIT notice is in LICENSE. The fork maintainer adapted Austin Anderson’s 2015 Markdown Here logo with new colors and an eye. See the [original contributor agreement](https://github.com/adam-p/markdown-here/blob/master/CLA-individual.md). Other inherited Markdown Here images are credited under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Theme-specific credits and license notices remain in their stylesheets.

## Bundled third-party code

- **Marked 18.4.2** — [official npm release](https://registry.npmjs.org/marked/-/marked-18.4.2.tgz), `package/lib/marked.umd.js` copied to `common/marked.js`. [Readable source](https://github.com/markedjs/marked/tree/v18.4.2/src) · [MIT and included notices](licenses/marked.txt).
- **DOMPurify 3.5.1** — [official distribution](https://github.com/cure53/DOMPurify/blob/3.5.1/dist/purify.min.js), copied to `common/vendor/dompurify.min.js`. [Readable source](https://github.com/cure53/DOMPurify/tree/3.5.1/src) · [Apache 2.0 license](licenses/dompurify.txt).
- **Highlight.js 11.13.0** — [official browser download](https://highlightjs.org/download), all 194 languages, unminified `highlight.js`. [Readable source](https://github.com/highlightjs/highlight.js/tree/11.13.0/src) · [distribution files](https://github.com/highlightjs/cdn-release/tree/11.13.0/build) · [BSD 3-Clause license](licenses/highlight-js.txt). The theme files match the release. The theme selection index `styles.json` belongs to the extension.

These three JavaScript files are unmodified. The source ZIP includes their SHA-256 checksums in `utils/vendor-sha256.json`. The extension uses its own renderer and a new DOM-based text extractor. The latter retains the filename `jsHtmlToText.js` for compatibility and contains no third-party library.

## Checking the Highlight.js download

The [project’s download service](https://github.com/highlightjs/highlightjs.org/blob/80c5e9f7a287a677a1deb9677fd4375b8dd23432/pages/api/download.ts) assembles language files in alphabetical order by language identifier. The included browser download matches the following independent reconstruction from tag `11.13.0`, commit `8c9ed72808fb2a58180a0f2a128262a0cb67280b`. These commands are optional. The extension build already includes the reviewed download.

```sh
git clone --branch 11.13.0 --depth 1 https://github.com/highlightjs/highlight.js.git
cd highlight.js
npm ci --ignore-scripts --no-audit --no-fund
node tools/build.js -t cdn --no-minify --no-esm
python3 - <<'PY'
from pathlib import Path
build = Path("build")
languages = sorted((build / "languages").glob("*.js"), key=lambda f: f.stem)
Path("all.js").write_bytes((build / "highlight.js").read_bytes() +
                          b"".join(f.read_bytes() for f in languages))
PY
sha256sum all.js
```

The official build tool includes the current year in the header. This download was built in 2026. A later rebuild may differ in the copyright year.
