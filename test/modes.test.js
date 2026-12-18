'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { markdownRender } = require('../src/common/markdown-render.js');
const marked = require('../src/common/marked.js');
const hljs = require('../src/common/highlightjs/highlight.js');
const src = path.join(__dirname, '../src');
const read = file => fs.readFileSync(path.join(src, file), 'utf8');
const options = read('common/options.html');
const modes = { viewing: 'Viewing Only', composing: 'Composing Only', both: 'Both Viewing and Composing' };

test('existing profiles default to both and all three modes persist without resetting other settings', async () => {
  const stored = { 'math-enabled': 'true' };
  const sync = {
    get(keys, done) { done({ ...stored }); },
    set(values, done) { Object.assign(stored, values); done(); },
    remove() { assert.fail('A mode change should not briefly delete the previous mode'); }
  };
  const scope = {
    chrome: { storage: { sync } },
    Utils: {
      nextTick: queueMicrotask,
      getLocalFile(file, type, done) { done(read(file)); }
    }
  };
  vm.runInNewContext(read('common/options-store.js'), scope);
  const store = scope.OptionsStore;
  const load = () => new Promise(resolve => store.get(resolve));
  assert.equal((await load())['toggle-mode'], 'both');
  for (const mode of Object.keys(modes)) {
    await new Promise(resolve => store.setToggleMode(mode, resolve));
    assert.equal(stored['toggle-mode'], JSON.stringify(mode));
    const prefs = await load();
    assert.equal(prefs['toggle-mode'], mode);
    assert.equal(prefs['math-enabled'], true);
  }
  stored['toggle-mode'] = '"unknown"';
  assert.equal((await load())['toggle-mode'], 'both');
});

test('the options selector exposes all three choices with the correct English labels', () => {
  const en = JSON.parse(read('_locales/en/messages.json'));
  const select = options.match(/<select\b[^>]*id="toggle-mode"[^>]*>([\s\S]*?)<\/select>/)[1];
  const labels = {};
  for (const [tag, value] of select.matchAll(/<option\b[^>]*value="([^"]+)"[^>]*>/g)) {
    const key = tag.match(/data-i18n="([^"]+)"/)[1];
    labels[value] = en['options_page__' + key].message;
  }
  assert.deepEqual(labels, modes);
  assert.match(en.options_page__fork_notice.message, /fork.*Adam Pritchard/i);
});

test('changing the mode saves immediately, pauses the send check and handles a failed save', () => {
  const inert = { addEventListener() {} };
  const select = { addEventListener(event, callback) { this[event] = callback; } };
  const error = {};
  const controls = { 'toggle-mode': select, 'toggle-save-error': error };
  const written = [];
  const scope = vm.createContext({
    chrome: { runtime: {} },
    document: {
      ...inert,
      querySelector: () => inert,
      getElementById: id => controls[id] || inert
    },
    OptionsStore: { setToggleMode(mode, done) { written.push(mode); done(); } },
    check: { checked: true },
    setTimeout() {}, clearTimeout() {}
  });
  vm.runInContext(read('common/options.js'), scope);
  vm.runInContext(`
    forgotToRenderCheckEnabled = check;
    savedMsg = { classList: { add() {} } };
    initToggleMode('composing');
  `, scope);
  assert.equal(select.value, 'composing');
  select.value = 'viewing';
  select.change();
  assert.deepEqual(written, ['viewing']);
  assert.equal(scope.check.disabled, true);
  assert.equal(scope.check.checked, true);
  scope.chrome.runtime.lastError = { message: 'Storage quota reached' };
  select.value = 'both';
  select.change();
  assert.equal(error.hidden, false);
  assert.equal(select.value, 'viewing');
  assert.equal(scope.check.disabled, true);
});

test('every locale resolves options text and links to the fork except for donations', () => {
  const en = JSON.parse(read('_locales/en/messages.json'));
  const keys = Array.from(options.matchAll(/data-i18n="([^"]+)"/g), m => 'options_page__' + m[1]);
  keys.push('options_page__preview_markdown');
  const fork = 'https://github.com/BlohoJo/markdown-here-with-viewing-mode';
  assert.ok(options.includes('href="' + fork + '"'));
  for (const locale of fs.readdirSync(path.join(src, '_locales'))) {
    const messages = { ...en, ...JSON.parse(read('_locales/' + locale + '/messages.json')) };
    const content = [options, read('common/options-iframe.html')];
    for (const key of keys) {
      assert.ok(messages[key]?.message, locale + ' is missing ' + key);
      content.push(messages[key].message);
    }
    for (const [, url] of content.join('\n').matchAll(/(?:href=["']|\]\()((?:https?:\/\/|mailto:)[^"'\s)]+)/gi)) {
      assert.ok(url === 'https://markdown-here.com/about.html' || url === fork ||
        url.startsWith(fork + '/') || url.startsWith(fork + '#'), locale + ' links to ' + url);
    }
  }
});

test('the original author is still the PayPal recipient and receives other donations', () => {
  const form = options.match(/<form\b[^>]*action="https:\/\/www\.paypal\.com\/cgi-bin\/webscr"[\s\S]*?<\/form>/)[0];
  assert.match(form, /method="post"/i);
  assert.match(form, /name="cmd" value="_donations"/);
  assert.match(form, /name="business" value="9PNMFUUB4WVGY"/);
  assert.match(form, /name="currency_code" value="CAD"/);
  assert.match(form, /type="submit"/);
  assert.ok(options.includes('href="https://markdown-here.com/about.html"'));
});

test('viewing preserves Markdown and syntax highlighting but does not load sender-controlled resources', () => {
  const prefs = { 'math-enabled': true, 'math-value': '<img src="https://math.invalid/{urlmathcode}">' };
  const md = [
    '**Hello**', '```javascript\nconst n = 1;\n```', '<b>literal HTML</b>',
    '![alt text](https://image.invalid/pixel)', '$x$'
  ].join('\n\n');
  const view = markdownRender(md, prefs, marked, hljs, true);
  assert.match(view, /<strong>Hello<\/strong>/);
  assert.match(view, /hljs-keyword/);
  assert.match(view, /&lt;b&gt;literal HTML&lt;\/b&gt;/);
  assert.match(view, /alt text/);
  assert.match(view, /\$x\$/);
  assert.doesNotMatch(view, /<img\b|math\.invalid|image\.invalid/i);

  const compose = markdownRender(md, prefs, marked, hljs);
  assert.match(compose, /<b>literal HTML<\/b>/);
  assert.ok(compose.includes('src="https://image.invalid/pixel"'));
  assert.ok(compose.includes('src="https://math.invalid/x"'));
});

test('viewing preserves ordinary links and keeps unsupported destinations as plain text', () => {
  const md = '[web](https://example.test) [mail](mailto:name@example.test) ' +
    '[relative](/path) [file](ftp://example.test) [internal](#anchor)';
  const view = markdownRender(md, {}, marked, hljs, true);
  assert.match(view, /<a href="https:\/\/example\.test">web<\/a>/);
  assert.match(view, /<a href="mailto:name@example\.test">mail<\/a>/);
  assert.ok(view.includes('relative file internal'));
});
