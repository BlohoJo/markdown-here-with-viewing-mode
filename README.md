# <img alt="" src="src/common/images/icon128.png" width="48" height="48"> Markdown Here with Viewing Mode

This independent fork of [Adam Pritchard’s Markdown Here](https://github.com/adam-p/markdown-here) adds a reversible Markdown preview for **received messages in desktop Gmail**. The existing rich-text editor toggle remains available for drafts and replies. Please direct questions and bug reports about this build to [the fork](https://github.com/BlohoJo/markdown-here-with-viewing-mode). Both donation controls in Options still support Adam Pritchard.

## Install the unsigned builds

Get the Firefox XPI or Chromium ZIP from [Releases](https://github.com/BlohoJo/markdown-here-with-viewing-mode/releases) or the artifacts for a successful [build](https://github.com/BlohoJo/markdown-here-with-viewing-mode/actions/workflows/release.yml). Follow the [installation instructions](utils/INSTALL.md). Use Firefox Developer Edition with a separate test profile, or load the extracted Chromium folder in Developer mode.

Disable the store version while testing to avoid duplicate menus and conflicting shortcuts. Allow site access for `mail.google.com` and reload any open Gmail tabs. The fork has its own extension identity, so the original extension’s saved preferences do not carry over.

## Read a message

1. Expand a Gmail message containing Markdown.
2. Right-click inside its body and choose **Toggle Markdown in Gmail message**. Alternatively, click in the message, then use the toolbar icon, the extension menu or **Alt+Shift+M**.
3. Toggle again to show the original. The preview changes only your current view. It does not edit your mailbox.

A selection identifies the message to preview. The preview covers the **whole visible message body**, even if only a few words are selected. When several messages are expanded, click the one you want first. With a single expanded message, you can go straight to the toolbar.

Rendering is manual. The preview interprets the visible text, including line breaks, headings, lists, tables, quotes and fenced code. Gmail’s original HTML formatting and collapsed history stay in the original view. For privacy, the preview shows image descriptions and literal math, treats raw HTML as text and limits clickable links to HTTP, HTTPS and mailto. See [Privacy](PRIVACY.md).

## Write a message

Use a rich-text editor with Gmail’s plain text mode turned off. Type Markdown such as `**Hello** from *Markdown Here*`, then click the toolbar icon, press **Alt+Shift+M** or right-click in the editor and choose **Markdown Toggle**. Review the formatted draft before sending.

- With no selection, the extension toggles the draft. Select a complete paragraph to convert only that part.
- To undo a conversion, place the cursor in the rendered block and toggle again. Edits made inside the rendered block may be lost on reverting.
- To leave previous messages untouched in a reply, select only your new text. The converter also excludes blockquoted replies and recognizes signatures separated by a line containing two dashes and a space.
- Specify a language after the opening triple backticks for syntax highlighting. Styles, highlighting themes, line breaks and optional math rendering are configurable in Options.

### Privacy and optional TeX

Draft equations can use an external HTTPS image service. **Remote TeX is off by default.** Review the service in Options and enable it separately in each profile, including after upgrading from 2.17.0. Firefox also asks for optional permission for personal communications. This feature needs Firefox desktop 140 or newer. Refusing the permission leaves regular Markdown formatting available. Turn the checkbox off before editing the template. Received messages and the sample preview never send equations to the service.

The original Markdown may travel with a formatted draft so it can be restored. Read [Privacy and Limited Use](PRIVACY.md) before rendering sensitive information.

## Choose a mode

Open the extension’s **Options** page and change **Toggle Mode**. Changes are saved immediately.

| Mode | Received Gmail messages | Rich-text drafts |
| --- | --- | --- |
| **Both Viewing and Composing** (default) | Yes | Yes |
| **Viewing Only** | Yes | No |
| **Composing Only** | No | Yes |

Viewing Only pauses the optional forgot-to-render reminder without changing its saved setting. Switching to Composing Only closes open previews. The sample on the Options page remains available in every mode.

If a shortcut does nothing, check for conflicts in your browser’s extension shortcut settings. If Gmail cannot identify a target, expand the message and right-click its text. The viewer relies on Gmail’s desktop message layout, which Google can change.

## Build and test

Run these commands in the repository root. The build uses the Python 3.9+ standard library. Tests use Node.js 20 or later and a local Chrome or Chromium executable.

```sh
node --test test/*.test.js
CHROME_BIN=google-chrome node test/browser-smoke.js
python3 utils/build_release.py
python3 test/check_packages.py
```

The browser test runs the content scripts against a local sample conversation with simulated extension APIs. It requires no Gmail account. The build puts both unsigned packages, `SHA256SUMS.txt` and an offline review source ZIP in `dist/`. The package test rebuilds from the source ZIP in a clean directory and checks for identical bytes.

The workflow also tests temporary installation in fresh browser profiles. For these additional tests on Linux use `python3 test/firefox_smoke.py` with Firefox and geckodriver, and `CHROME_BIN=google-chrome node test/extension-smoke.js` with a current Chrome and unzip. The sample conversation contains fictional mail.

### GitHub Actions

#### Publish an unsigned GitHub release

1. Check the version in [src/manifest.json](src/manifest.json). For each new release after the first, commit a higher version.
2. Open [Actions → Build unsigned extensions](https://github.com/BlohoJo/markdown-here-with-viewing-mode/actions/workflows/release.yml) and select **Run workflow**.
3. Select the branch to release (normally `master`), leave **Publish a GitHub release** checked, and click **Run workflow**.
4. After the tests and checksum checks pass, follow the link in the run summary to [Releases](https://github.com/BlohoJo/markdown-here-with-viewing-mode/releases). The release includes the Firefox XPI, Chromium ZIP, SHA-256 checksums and [installation instructions](utils/INSTALL.md).

The manual run creates a tag such as `v2.17.1` at the exact commit it tested. It stops if the release already exists or if the tag points to another commit. You can also publish by pushing a `v` tag that matches the manifest version.

For downloadable artifacts only, uncheck the publishing option. Ordinary branch pushes that change extension, test, build or workflow files also run the build without publishing. GitHub releases do not submit the extension to either browser store.

#### Store submission materials

Download the `-review-source.zip` and **store-listing-kit** from the same successful Actions run as the two packages. The former is the matching Mozilla [source submission](utils/REVIEW.md). The latter contains the fork icon, screenshots, privacy policy, store description, Chrome permission explanations and Mozilla reviewer notes. See [store materials](store-assets/README.md).

## Credits and license

Adam Pritchard created Markdown Here. The extension uses Marked, Highlight.js and DOMPurify. See the [library releases and licenses](src/common/vendor/NOTICES.md).

- The extension code is covered by the [MIT License](LICENSE).
- The fork maintainer adapted the 2015 logo by [Austin Anderson](https://www.angerson.org/) with new colors and an eye. The original was licensed to Markdown Here under the [contributor license agreement](CLA-individual.md).
- Other images are licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
