'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const manifest = require('../src/manifest.json');
const messages = require('../src/_locales/en/messages.json');
const gmail = { id: 7, url: 'https://mail.google.com/mail/u/0/#inbox/thread' };
const compose = 'markdown-here-context-menu';
const view = 'markdown-here-gmail-view';
const flush = () => new Promise(resolve => setImmediate(resolve));
const event = () => ({ addListener(callback) { this.fire = callback; } });

// Load the real background entry point, renderer, storage and helper scripts.
// Only the browser APIs and the content-script injection boundary are simulated.
function background(firefox = false) {
  const menus = {};
  const sent = [];
  const loads = [];
  const injected = new Set();
  const storage = {
    'last-version': JSON.stringify(manifest.version),
    'main-css': '"p{}"',
    'syntax-css': '"code{}"'
  };
  const chrome = {
    runtime: {
      onInstalled: event(), onMessage: event(), getManifest: () => manifest,
      getURL: file => 'chrome-extension://test' + file
    },
    i18n: { getMessage: key => messages[key]?.message },
    storage: { onChanged: event(), sync: { get(keys, done) { done({ ...storage }); } } },
    contextMenus: {
      onClicked: event(),
      create(item, done) { menus[item.id] = structuredClone(item); done?.(); },
      update(id, changes) { Object.assign(menus[id], changes); }
    },
    action: { onClicked: event() },
    tabs: {
      onUpdated: event(),
      sendMessage(id, payload) { sent.push({ id, ...payload }); }
    },
    permissions: { contains: async ({ origins }) => origins[0].startsWith('https://mail.google.com/') },
    scripting: {
      async executeScript({ target: { tabId }, func, files }) {
        if (func) return [{ result: injected.has(tabId) }];
        loads.push({ tabId, files: Array.from(files) });
        injected.add(tabId);
        return [{ result: true }];
      }
    }
  };
  const location = { hash: firefox ? '#background-page' : '' };
  const scope = vm.createContext({ chrome, location, setTimeout: queueMicrotask });
  const read = file => fs.readFileSync(path.join(__dirname, '../src/chrome', file), 'utf8');
  const run = file => vm.runInContext(read(file), scope, { filename: file });
  if (firefox) {
    for (const [, script] of read('background.html').matchAll(/<script src="([^"]+)"/g)) run(script);
  } else {
    scope.importScripts = (...files) => files.forEach(run);
    run('backgroundscript.js');
  }

  async function changeMode(mode) {
    storage['toggle-mode'] = JSON.stringify(mode);
    chrome.storage.onChanged.fire({ 'toggle-mode': { newValue: storage['toggle-mode'] } }, 'sync');
    await flush();
  }
  return { chrome, menus, sent, loads, changeMode };
}

test('the Gmail menu is site-specific and both menus follow live changes to the mode', async () => {
  const { chrome, menus, changeMode } = background();
  chrome.runtime.onInstalled.fire({ reason: 'install' });
  await flush();
  assert.deepEqual(menus[compose].contexts, ['editable']);
  assert.deepEqual(menus[view].documentUrlPatterns, ['https://mail.google.com/*']);
  assert.ok(menus[view].contexts.includes('page') && menus[view].contexts.includes('selection'));
  assert.ok(menus[view].visible && menus[compose].visible);
  for (const mode of ['viewing', 'composing', 'both']) {
    await changeMode(mode);
    assert.equal(menus[view].visible, mode !== 'composing');
    assert.equal(menus[compose].visible, mode !== 'viewing');
  }
});

test('the worker forwards an explicit intent without forwarding selected email text', async () => {
  const { chrome, sent, loads, changeMode } = background();
  chrome.runtime.onInstalled.fire({ reason: 'update' });
  await chrome.contextMenus.onClicked.fire({ menuItemId: view, selectionText: 'private' }, gmail);
  await chrome.contextMenus.onClicked.fire({ menuItemId: compose, editable: true }, gmail);
  await chrome.contextMenus.onClicked.fire({ menuItemId: 'unknown' }, gmail);
  await changeMode('viewing');
  await chrome.action.onClicked.fire(gmail);
  await flush();
  assert.deepEqual(sent, [
    { id: 7, action: 'button-click', mode: 'both', intent: 'viewing' },
    { id: 7, action: 'button-click', mode: 'both', intent: 'composing' },
    { id: 7, action: 'button-click', mode: 'viewing', intent: 'toolbar' }
  ]);
  assert.equal(loads.length, 1);
});

test('a tab load and simultaneous actions share one injection per tab', async () => {
  const { chrome, sent, loads } = background();
  await Promise.all([
    chrome.tabs.onUpdated.fire(gmail.id, { status: 'complete' }, gmail),
    chrome.action.onClicked.fire(gmail),
    chrome.action.onClicked.fire(gmail),
    chrome.action.onClicked.fire({ id: 8, url: 'https://example.test/' })
  ]);
  await flush();
  assert.deepEqual(loads.map(load => load.tabId).sort(), [7, 8]);
  assert.deepEqual(sent.map(message => message.id).sort(), [7, 7, 8]);
  const files = loads[0].files;
  assert.ok(files.includes('/chrome/gmail-view.js'));
  assert.equal(files.at(-1), '/chrome/contentscript.js');
  for (const file of files) assert.ok(fs.existsSync(path.join(__dirname, '../src', file)), file);
});

test('failed injection sends no action and a later click retries', async () => {
  const { chrome, sent } = background();
  const execute = chrome.scripting.executeScript;
  chrome.scripting.executeScript = async () => { throw new Error('Tab closed'); };
  await chrome.action.onClicked.fire(gmail);
  assert.equal(sent.length, 0);
  chrome.scripting.executeScript = async args => args.func ? [{result:false}] : [{error: 'script failed'}];
  await chrome.action.onClicked.fire(gmail);
  await flush();
  assert.equal(sent.length, 0);
  chrome.scripting.executeScript = execute;
  await chrome.action.onClicked.fire(gmail);
  await flush();
  assert.equal(sent.length, 1);
});

for (const firefox of [false, true]) {
  test((firefox ? 'Firefox page' : 'Chromium worker') + ' separates received mail from compose rendering', async () => {
    const { chrome, changeMode } = background(firefox);
    chrome.runtime.onInstalled.fire({ reason: 'update' });
    const send = (action, mdText) => new Promise(resolve => {
      assert.equal(chrome.runtime.onMessage.fire({ action, mdText }, { tab: gmail }, resolve), true);
    });
    const md = '**Hi** ![logo](https://example.test/logo.png)';
    const preview = await send('render-view', md);
    assert.match(preview.html, /<strong>Hi<\/strong>/);
    assert.doesNotMatch(preview.html, /<img\b/);
    assert.equal(preview.css, 'p{}\ncode{}');
    assert.match((await send('render', md)).html, /<img\b/);
    assert.equal(await send('render-view', null), null);
    assert.equal(chrome.runtime.onMessage.fire({ action: 'render-view' }, {}, assert.fail), false);
    await changeMode('composing');
    assert.equal((await send('get-options'))['toggle-mode'], 'composing');
    assert.equal(await send('render-view', md), null);
  });
}
