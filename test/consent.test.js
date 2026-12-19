'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const manifest = require('../src/manifest.json');
const read = name => fs.readFileSync(path.join(__dirname, '../src', name), 'utf8');
const template = '<img src="https://example.test/math?q={urlmathcode}" alt="{mathcode}">';
const event = () => ({ addListener(fn) { this.fire = fn; } });

// Simulate only storage, permissions, browser events and rendering. Exercise the
// real settings code and the final consent gate in the background entry point.
function profile(firefox = true) {
  const local = {};
  const sync = { 'math-enabled': 'true', 'math-value': JSON.stringify(template),
    'last-version': JSON.stringify(manifest.version) };
  const grants = new Set();
  const popups = [];
  const chrome = {
    runtime: {
      getURL: file => (firefox ? 'moz-extension:' : 'chrome-extension:') + '//test' + file,
      getManifest: () => manifest, onInstalled: event(), onMessage: event()
    },
    storage: {
      onChanged: event(),
      sync: {
        get(keys, done) { done({ ...sync }); },
        set(values, done) { Object.assign(sync, values); done(); },
        remove(keys, done) { keys.forEach(key => delete sync[key]); done(); }
      },
      local: {
        async get() { return { ...local }; },
        async set(values) { Object.assign(local, values); },
        async remove(key) { delete local[key]; }
      }
    },
    permissions: {
      onRemoved: event(),
      async getAll() { return { data_collection: [...grants] }; },
      async request({data_collection}) {
        assert.deepEqual([...data_collection], ['personalCommunications']);
        grants.add('personalCommunications');
        return true;
      },
      async remove() { grants.clear(); return true; }
    },
    action: {
      onClicked: event(),
      async setPopup({popup}) { popups.push(popup); },
      async openPopup() { throw Error('User gesture required'); }
    },
    contextMenus: { onClicked: event(), create() {} },
    tabs: { onUpdated: event() }
  };
  const scope = vm.createContext({
    URL, chrome, location: { hash: '#background-page' }, marked: {}, hljs: {},
    Utils: {
      nextTick: queueMicrotask,
      getLocalFile(file, type, done) { done(''); },
      getMessage: key => key, getLocalURL: chrome.runtime.getURL
    },
    MarkdownRender: {
      markdownRender(text, prefs) { return prefs['math-enabled'] ? prefs['math-value'] : text; }
    }
  });
  if (firefox) scope.browser = chrome;
  vm.runInContext(read('common/options-store.js'), scope);
  vm.runInContext(read('chrome/backgroundscript.js'), scope);
  const render = (action = 'render', draft = true) => new Promise(resolve => {
    chrome.runtime.onMessage.fire({ action, draft, mdText: '$x$' }, { tab: {id: 1} },
      result => resolve(result.html));
  });
  return { chrome, local, grants, popups, scope, render, math: scope.OptionsStore.math };
}

test('Firefox declares optional personal communications and no required transmission', () => {
  assert.deepEqual(manifest.browser_specific_settings.gecko.data_collection_permissions,
    { required: ['none'], optional: ['personalCommunications'] });
});

for (const firefox of [false, true]) {
  test((firefox ? 'Firefox' : 'Chromium') + ' never trusts a synced flag or sends sample or received equations', async () => {
    const { math, render, grants } = profile(firefox);
    assert.equal(await render(), '$x$');
    assert.equal(await math.enable(template), true);
    assert.equal(grants.size, firefox ? 1 : 0);
    assert.equal(await render(), template);
    assert.equal(await render('render-view'), '$x$');
    assert.equal(await render('render', false), '$x$');
    await math.edit(template.replace('example.test', 'another.test'));
    assert.equal(await render(), '$x$');
    await math.enable(template);
    await math.disable();
    assert.equal(grants.size, 0);
    assert.equal(await render(), '$x$');
  });
}

test('Firefox denial, revocation, unavailable permission data and storage errors keep math local', async () => {
  const { chrome, math, render, grants } = profile();
  const request = chrome.permissions.request;
  chrome.permissions.request = async () => false;
  assert.equal(await math.enable(template), false);
  assert.equal(await render(), '$x$');
  chrome.permissions.request = request;
  await math.enable(template);
  grants.clear();
  assert.equal(await render(), '$x$'); // also before onRemoved is delivered
  chrome.permissions.onRemoved.fire({data_collection: ['personalCommunications']});
  grants.add('personalCommunications');
  assert.equal(await render(), '$x$');
  await math.enable(template);
  chrome.permissions.getAll = async () => ({});
  assert.equal((await math.get()).supported, false);
  assert.equal(await render(), '$x$');
  chrome.storage.local.get = async () => { throw Error('Unavailable'); };
  assert.equal(await render(), '$x$');
});

test('templates accept a fixed HTTPS image source and reject insecure or ambiguous destinations', async () => {
  const { math, scope } = profile();
  assert.equal(math.destination(scope.OptionsStore.defaults['math-value']), 'https://latex.codecogs.com');
  assert.equal(math.destination(template), 'https://example.test');
  for (const invalid of [
    template.replace('https:', 'http:'), template.replace('example.test', 'example.test@other.test'),
    template.replace('{urlmathcode}', '{mathcode}'), template + template,
    template.replace('alt=', 'srcset='), template.replace('math?q=', '{mathcode}?q=')
  ]) {
    assert.equal(math.destination(invalid), null);
    assert.equal(await math.enable(invalid), false);
  }
});

test('the options page has no automatic PayPal request, broken test link or remote sample resources', () => {
  assert.doesNotMatch(read('common/options.html'), /paypalobjects|test\/index\.html|src="https?:/i);
  assert.doesNotMatch(read('common/options.js'), /test\/index\.html/);
  assert.match(read('common/options-iframe.html'), /default-src 'self';.*img-src 'self' data:/);
});

test('a blocked upgrade popup uses the previous version and releases the toolbar', async () => {
  const { chrome, popups } = profile();
  chrome.runtime.onInstalled.fire({reason: 'update', previousVersion: '2.17.0'});
  await new Promise(resolve => setImmediate(resolve));
  assert.match(popups[0], /upgrade-notification-popup\.html\?prevVer=2\.17\.0$/);
  assert.equal(popups.at(-1), '');
});

test('checkbox requests Firefox consent on the user event and locks the approved destination', async () => {
  const { chrome, scope, render } = profile();
  const controls = {};
  const control = id => controls[id] ||= {
    addEventListener(type, callback) { this[type] = callback; },
    classList: { add() {} }
  };
  scope.document = {
    addEventListener() {}, querySelector: control, getElementById: control
  };
  scope.setTimeout = scope.clearTimeout = () => {};
  vm.runInContext(read('common/options.js'), scope);
  await vm.runInContext(`
    mathEnable = document.getElementById('math-enable');
    mathEdit = document.getElementById('math-edit');
    savedMsg = document.getElementById('saved-msg');
    initMathOptions('${template}');
  `, scope);
  const checkbox = control('math-enable');
  const editor = control('math-edit');
  assert.equal(checkbox.checked, false);
  assert.equal(control('math-destination').textContent, 'https://example.test');
  const request = chrome.permissions.request;
  let requested = false;
  chrome.permissions.request = async () => { requested = true; return false; };
  checkbox.checked = true;
  const denied = checkbox.change();
  assert.equal(requested, true);
  await denied;
  assert.equal(checkbox.checked, false);
  assert.equal(control('math-status').textContent, 'options_page__tex_denied');
  chrome.permissions.request = request;
  checkbox.checked = true;
  await checkbox.change();
  assert.equal(checkbox.checked, true);
  assert.equal(editor.disabled, true);
  assert.equal(await render(), template);
  checkbox.checked = false;
  await checkbox.change();
  assert.equal(editor.disabled, false);
  editor.value = 'http://insecure.test';
  editor.input();
  assert.equal(checkbox.disabled, true);
  control('math-reset-button').click();
  assert.equal(checkbox.disabled, false);
  assert.equal(control('math-destination').textContent, 'https://latex.codecogs.com');
  assert.equal(await render(), '$x$');
});
