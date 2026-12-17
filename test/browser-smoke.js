// Run the actual content scripts against a small Gmail-shaped DOM in Chrome.
// The only substitutions are a synthetic origin and browser-extension APIs.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

const scripts = [
  'common/vendor/dompurify.min.js', 'common/utils.js', 'common/common-logic.js',
  'common/jsHtmlToText.js', 'common/marked.js', 'common/mdh-html-to-text.js',
  'common/markdown-here.js', 'common/highlightjs/highlight.js', 'common/markdown-render.js',
  'chrome/gmail-target.js', 'chrome/gmail-view.js', 'chrome/contentscript.js'
];
const tags = scripts.map(name => {
  const code = read('src/' + name).replaceAll('location.origin', 'fixtureOrigin');
  return '<script src="data:text/javascript;charset=utf-8;base64,' +
    Buffer.from(code).toString('base64') + '"></script>';
});
const html = read('test/gmail.html').replace('<!-- load extension -->', tags.join('\n'));
if (process.argv[2] === '--html') {
  process.stdout.write(html);
  process.exit(0);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdh-test-'));
try {
  const file = path.join(dir, 'test.html');
  fs.writeFileSync(file, html);
  const result = spawnSync(process.env.CHROME_BIN || 'google-chrome', [
    '--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--user-data-dir=' + dir, '--dump-dom', 'file://' + file
  ], { encoding: 'utf8', timeout: 45000, maxBuffer: 8 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status || !result.stdout.includes('<title>PASS</title>')) {
    const detail = result.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
    // Headless Chrome also reports unrelated desktop service warnings.
    // Keep its diagnostics for launch failures, and surface assertion errors directly.
    if (result.status || !detail || detail === 'Running tests') console.error(result.stderr);
    throw new Error('Gmail browser smoke test failed\n' + (detail || 'No test result'));
  }
  console.log('Gmail browser smoke test passed');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
