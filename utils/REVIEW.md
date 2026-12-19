# Rebuilding Markdown Here with Viewing Mode

This archive contains the original extension files, the dual-browser manifest, the exact vendored libraries, the license notices and all inputs to the release build. It excludes the upstream project’s unused store images, tests and development tools.

## Steps

1. Extract this ZIP to a clean directory. Open a terminal in the directory containing this README.
2. On Linux with Python 3.9 or later and the standard zlib module, run `python3 utils/build_release.py`. On Windows use `py -3 utils/build_release.py`. The build uses only the standard library. No downloads, keys or external services are needed.
3. Find the `-firefox.xpi` file in `dist/`. Compare its uncompressed contents with the uploaded unsigned XPI. In the same environment the archives themselves are reproducible. The build also produces a Chromium ZIP, SHA-256 checksums for the installable files and a copy of this review archive.

The script reads the manifest version, selects a background page for Firefox and a service worker for Chromium, and removes the Firefox-specific manifest section from Chromium. It checks the bundled JavaScript against `utils/vendor-sha256.json`, writes the browser manifest and copies the other resources without source transforms.

## Review pointers

- See [library versions and upstream source links](src/common/vendor/NOTICES.md). Library scripts are unmodified. The Markdown renderer and editor text conversion in `src/common/markdown-render.js` and `src/common/jsHtmlToText.js` are maintained in this fork.
- [Privacy](PRIVACY.md) describes how to exercise optional data sharing. The local-only viewer in `src/chrome/gmail-view.js` is separate from the draft editor. The Firefox permission request is in `src/common/options-store.js`. The background script rechecks consent before creating equation images.
- To test, reload desktop Gmail, open a received message containing `**bold**`, then right-click the message body and choose **Toggle Markdown in Gmail message**. Toggle again to restore it. In a rich-text draft, type the same text and press Alt+Shift+M twice. Check each of the three modes under Options.
