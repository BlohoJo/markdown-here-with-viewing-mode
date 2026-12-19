// Install the actual ZIP in a fresh Chromium profile. Only the mail document
// is synthetic. No Gmail account, external requests or npm modules are needed.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

const dist = path.resolve(__dirname, '../dist');
const store = path.join(dist, 'store');
const mail = 'https://mail.google.com/fixture';
const version = require('../src/manifest.json').version;
const zip = path.join(dist, `markdown-here-viewing-mode-${version}-chromium.zip`);

async function until(description, check) {
  const deadline = Date.now() + 12000;
  do {
    const result = await check();
    if (result) return result;
    await delay(90);
  } while (Date.now() < deadline);
  throw new Error('Timed out waiting for ' + description);
}

// CDP over the child process's private pipe. Never expose a debugging port.
function connect(browser, fixture) {
  const pending = new Map();
  let next = 0;
  let buffer = '';
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++next;
      const timer = setTimeout(() => reject(new Error('No reply to ' + method)), 12000);
      pending.set(id, message => {
        clearTimeout(timer);
        pending.delete(id);
        if (message.error) reject(new Error(method + ': ' + message.error.message));
        else resolve(message.result);
      });
      browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }
  browser.stdio[4].setEncoding('utf8').on('data', data => {
    const messages = (buffer + data).split('\0');
    buffer = messages.pop();
    for (const text of messages) {
      const { id, result, error, method, params, sessionId } = JSON.parse(text);
      if (id) pending.get(id)?.({ result, error });
      if (method === 'Fetch.requestPaused') {
        const { requestId, request } = params;
        assert.equal(request.url, mail, 'Unexpected external request: ' + request.url);
        send('Fetch.fulfillRequest', {
          requestId, responseCode: 200,
          responseHeaders: [{name: 'Content-Type', value: 'text/html; charset=utf-8'}],
          body: fixture
        }, sessionId);
      }
      if (method === 'Page.javascriptDialogOpening') throw new Error('Unexpected dialog: ' + params.message);
      if (method === 'Runtime.exceptionThrown') throw new Error(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    }
  });
  return send;
}

async function test(browser, dir) {
  const icon = fs.readFileSync(path.join(dir, 'common/images/icon128.png'), 'base64');
  const html = fs.readFileSync(path.join(__dirname, 'extension-view.html'), 'utf8')
    .replace('ICON_URL', 'data:image/png;base64,' + icon);
  const send = connect(browser, Buffer.from(html).toString('base64'));
  console.log((await send('Browser.getVersion')).product);
  const { id } = await send('Extensions.loadUnpacked', { path: dir });
  const base = 'chrome-extension://' + id + '/';

  async function attach(targetId) {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const command = (method, params) => send(method, params, sessionId);
    const evaluate = async expression => {
      const response = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (response.exceptionDetails) throw new Error(response.result.description);
      return response.result.value;
    };
    await command('Runtime.enable');
    return { evaluate, command };
  }

  async function page(url) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { command, evaluate } = await attach(targetId);
    await command('Page.enable');
    await command('Emulation.setDeviceMetricsOverride', {
      width: 1280, height: 800, deviceScaleFactor: 1, mobile: false
    });
    await command('Fetch.enable', { patterns: [{ urlPattern: 'http://*' }, { urlPattern: 'https://*' }] });
    const { errorText } = await command('Page.navigate', { url });
    if (errorText) throw new Error(errorText);
    await until(url, () => evaluate(`location.href === "${url}" && document.readyState === "complete"`));
    const capture = async name => {
      await evaluate('document.fonts.ready.then(() => true)');
      const { data } = await command('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(store, name + '.png'), data, 'base64');
    };
    return { command, evaluate, capture };
  }

  const target = async (type, url) => until(type + ' ' + url, async () => {
    const { targetInfos } = await send('Target.getTargets', { filter: [{ type }] });
    return targetInfos.find(info => info.url === url)?.targetId;
  });
  const worker = await attach(await target('service_worker', base + 'chrome/backgroundscript.js'));
  // Let the first-install tab finish opening before we control the active
  // tab. Open a fresh copy under network interception for the screenshot.
  const optionsURL = base + 'common/options.html';
  const installed = await target('page', optionsURL);
  await send('Target.closeTarget', { targetId: installed });
  const options = await page(optionsURL);
  await until('options preview', () => options.evaluate(`
    !document.querySelector('#toggle-mode').disabled &&
    !!document.querySelector('#rendered-markdown').contentDocument?.querySelector('.markdown-here-wrapper strong')
  `));
  assert.equal(await options.evaluate('chrome.runtime.getManifest().version'), version);
  assert.equal(await options.evaluate('document.querySelector("#toggle-mode").value'), 'both');
  assert.equal(await options.evaluate('document.querySelector("#math-enable").checked'), false);
  assert.equal(await options.evaluate('document.querySelector("#donate-buttons form").elements.business.value'), '9PNMFUUB4WVGY');
  assert.equal(await options.evaluate('document.querySelector("#donate-buttons a").href'), 'https://markdown-here.com/about.html');
  await options.command('Page.bringToFront');
  await options.capture('options');
  for (const menuId of ['markdown-here-context-menu', 'markdown-here-gmail-view']) {
    // A no-op update fails if registration of this particular menu failed.
    await worker.evaluate(`chrome.contextMenus.update("${menuId}", { enabled: true })`);
  }
  console.log('Verified installed manifest, options preview, donation destinations and both menus');

  // Inspect generated HTML without inserting the equation image. Opening
  // Options or previewing incoming mail must never trigger an image request.
  const rendersEquation = draft => options.evaluate(`
    chrome.runtime.sendMessage({action: 'render', draft: ${draft}, mdText: '$x$'})
      .then(result => result.html.includes('https://latex.codecogs.com/'))
  `);
  assert.equal(await rendersEquation(true), false);
  for (const enabled of [true, false]) {
    await until('TeX control', () => options.evaluate('!document.querySelector("#math-enable").disabled'));
    await options.evaluate('document.querySelector("#math-enable").click()');
    await until('TeX consent ' + enabled, () => options.evaluate(`
      OptionsStore.math.get().then(state => state.enabled === ${enabled} &&
        !document.querySelector('#math-enable').disabled)
    `));
    assert.equal(await rendersEquation(true), enabled);
    assert.equal(await rendersEquation(false), false);
  }
  console.log('Verified local opt-in, sample isolation and withdrawal of TeX consent');

  const setMode = async mode => {
    await options.evaluate(`{
      const select = document.querySelector('#toggle-mode');
      select.value = "${mode}";
      select.dispatchEvent(new Event('change'));
    }`);
    await until('saved mode ' + mode, () => options.evaluate(`
      new Promise(done => OptionsStore.get(data => done(data['toggle-mode'] === "${mode}")))
    `));
  };
  await setMode('viewing');
  assert(await options.evaluate('document.querySelector("#forgot-to-render-check-enabled").disabled'));
  const conversation = await page(mail);
  const targetId = await target('tab', mail);
  await conversation.command('Page.bringToFront');
  const original = await conversation.evaluate('document.querySelector("#message").outerHTML');
  const toggle = () => send('Extensions.triggerAction', { id, targetId });
  const preview = () => conversation.evaluate('document.querySelector("#message").style.display === "none"');
  const restored = async () => await conversation.evaluate('document.querySelector("#message").outerHTML') === original;
  await toggle();
  await until('live message preview', preview);
  const { nodes } = await conversation.command('Accessibility.getFullAXTree');
  assert(nodes.some(node => node.role.value === 'table'), 'Preview table missing');
  await conversation.capture('viewing');
  await toggle();
  await until('exact original message', restored);
  await toggle();
  await until('second preview', preview);
  await setMode('composing');
  await until('automatic preview dismissal', restored);
  await setMode('both');
  console.log('Verified live toolbar, reversible preview, and mode changes in Chromium');
}

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mdh-packaged-'));
  const dir = path.join(root, 'extension');
  let browser;
  try {
    fs.mkdirSync(store, { recursive: true });
    execFileSync('unzip', ['-q', zip, '-d', dir]);
    browser = spawn(process.env.CHROME_BIN || 'chromium', [
      '--headless', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND',
      '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
      '--user-data-dir=' + path.join(root, 'profile'), '--lang=en-US', 'about:blank'
    ], { stdio: ['ignore', 'ignore', 'inherit', 'pipe', 'pipe'] });
    await once(browser, 'spawn');
    await test(browser, dir);
  } finally {
    if (browser?.pid && browser.exitCode === null && !browser.signalCode) {
      const stopped = once(browser, 'exit');
      browser.kill();
      await stopped;
    }
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
