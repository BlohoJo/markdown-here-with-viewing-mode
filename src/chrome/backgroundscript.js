/*
 * Copyright Adam Pritchard 2016
 * MIT License : https://adampritchard.mit-license.org/
 */

"use strict";

/*global chrome:false, browser:false, OptionsStore:false, MarkdownRender:false,
  marked:false, hljs:false, Utils:false, CommonLogic:false, ContentPermissions:false */
/*jshint devel:true, browser:true*/

if (typeof browser === "undefined") {
  // Chrome does not support the browser namespace yet.
  // See https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background
  globalThis.browser = chrome;
}

// We supply a #hash to the background page, so that we know when we're
// loaded via `background.page` (manifest V2 and Firefox manifest V3) vs
// `background.service_worker` (manifest V3 in Chrome).
var backgroundPage = !!location.hash;

if (!backgroundPage) {
  // When loaded via a background page, the support scripts are already
  // present. When loaded via a service worker, we need to import them.
  // (`importScripts` is only available in service workers.)
  importScripts('../common/vendor/dompurify.min.js');
  importScripts('../common/utils.js');
  importScripts('../common/common-logic.js');
  importScripts('../common/marked.js');
  importScripts('../common/highlightjs/highlight.js');
  importScripts('../common/markdown-render.js');
  importScripts('../common/options-store.js');
  importScripts('../common/content-permissions.js');
}

// Note that this file is both the script for a background page _and_ for a service
// worker. The way these things work are quite different, and we must be cognizant of that
// while writing this file.
//
// The key difference is that a background page is loaded once per browser session; a
// service worker is loaded when extension-related events occur, and then is torn down
// after 30 seconds of inactivity (with lifecycle caveats). This means that we can't rely
// on global variables to store state, and we must be mindful about how we handle
// messages.

const COMPOSE_MENU = 'markdown-here-context-menu';
const VIEW_MENU = 'markdown-here-gmail-view';

function updateMenuMode() {
  OptionsStore.get(prefs => {
    chrome.contextMenus.update(COMPOSE_MENU, {visible: prefs['toggle-mode'] !== 'viewing'});
    chrome.contextMenus.update(VIEW_MENU, {visible: prefs['toggle-mode'] !== 'composing'});
  });
}

chrome.storage.onChanged.addListener(changes => {
  if (changes['toggle-mode']) updateMenuMode();
});

browser.permissions.onRemoved?.addListener(permissions => {
  if (permissions.data_collection?.includes('personalCommunications')) {
    OptionsStore.math.clearGrant().catch(() => {
      console.error('Unable to clear the local TeX permission.');
    });
  }
});

// For the background page, this listener is added once and remains active for the browser
// session; for the service worker, this listener is added every time the service worker
// is loaded, and is torn down when the service worker is torn down.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason !== 'install' && details.reason !== 'update') {
    return;
  }

  // Create the context menu that will signal our main code.
  // This must be called only once, when installed or updated, so we do it here.
  chrome.contextMenus.create({
    id: COMPOSE_MENU,
    contexts: ['editable'],
    title: Utils.getMessage('context_menu_item')
  });
  chrome.contextMenus.create({
    id: VIEW_MENU,
    contexts: ['page', 'selection', 'link', 'image'],
    documentUrlPatterns: ['https://mail.google.com/*'],
    title: Utils.getMessage('viewing_menu_item')
  }, updateMenuMode);

  // Note: If we find that the upgrade info page opens too often, we may
  // need to add delays. See: https://github.com/adam-p/markdown-here/issues/119
  upgradeCheck(details.previousVersion);
});

function upgradeCheck(previousVersion) {
  OptionsStore.get(function(options) {
    const version = chrome.runtime.getManifest().version;
    // Prefer the actual update event. A synced profile can already contain
    // the current version when this browser installs the update.
    const previous = previousVersion || options['last-version'];
    if (previous === version) return;
    OptionsStore.set({ 'last-version': version }, async function() {
      if (!previous) {
        chrome.tabs.create({ url: Utils.getLocalURL('/common/options.html') });
        return;
      }
      const popup = Utils.getLocalURL('/chrome/upgrade-notification-popup.html') +
        '?prevVer=' + encodeURIComponent(previous);
      try {
        await browser.action.setPopup({ popup });
        await browser.action.openPopup();
      } catch {
        // Some browsers require a user gesture to open a popup.
      } finally {
        // Never let a blocked or dismissed notification take over the toolbar.
        await browser.action.setPopup({ popup: '' });
      }
    });
  });
}

// Handle context menu clicks.
chrome.contextMenus.onClicked.addListener(async function(info, tab) {
  if (info.menuItemId === COMPOSE_MENU || info.menuItemId === VIEW_MENU) {
    await handleActionClick(tab, info);
  }
});

// Handle rendering requests from the content script. Note that incoming messages will
// revive the service worker, then process the message, then tear down the service worker.
// See the comment in markdown-render.js for why we use these requests.
chrome.runtime.onMessage.addListener(function(request, sender, responseCallback) {
  // The content script can load in a not-real tab (like the search box), which
  // has an invalid `sender.tab` value. We should just ignore these pages.
  if (typeof(sender.tab) === 'undefined' ||
      typeof(sender.tab.id) === 'undefined' || sender.tab.id < 0) {
    return false;
  }

  if (request.action === 'render' || request.action === 'render-view') {
    const viewing = request.action === 'render-view';
    OptionsStore.get(async function(prefs) {
      if ((viewing && prefs['toggle-mode'] === 'composing') ||
          (!viewing && request.draft && prefs['toggle-mode'] === 'viewing')) {
        responseCallback(null);
        return;
      }
      try {
        // Never generate a remote equation image just by opening Options or
        // viewing received mail. Ignore any legacy synced TeX enablement.
        prefs['math-enabled'] = false;
        if (!viewing && request.draft === true) {
          const math = await OptionsStore.math.get();
          prefs['math-enabled'] = math.enabled;
          prefs['math-value'] = math.template;
        }
        responseCallback({
          html: MarkdownRender.markdownRender(request.mdText, prefs, marked, hljs, viewing),
          css: prefs['main-css'] + '\n' + prefs['syntax-css']
        });
      } catch (e) {
        // A parser failure must leave the original message untouched.
        responseCallback(null);
      }
    });
    return true;
  }
  else if (request.action === 'get-options') {
    OptionsStore.get(function(prefs) { responseCallback(prefs); });
    return true;
  }
  else if (request.action === 'get-forgot-to-render-prompt') {
    CommonLogic.getForgotToRenderPromptContent(function(html) {
      responseCallback({html: html});
    });
    return true;
  }
  else if (request.action === 'open-tab') {
    chrome.tabs.create({
        'url': request.url
    });
    return false;
  }
  else if (request.action === 'test-request') {
    responseCallback('test-request-good');
    return false;
  }
  else {
    throw 'unmatched request action: ' + request.action;
  }
});

// Add the browserAction (the button in the browser toolbar) listener.
// This also handles the _execute_action keyboard command automatically.
chrome.action.onClicked.addListener(async function(tab) {
  await handleActionClick(tab);
});

chrome.tabs.onUpdated.addListener(async function(tabId, changeInfo, tab) {
  // Only proceed when the tab has finished loading and has a valid URL
  if (changeInfo.status === 'complete' && tab.url) {
    // Auto-inject scripts for domains where we already have permission.
    // This allows us to run _before_ the user clicks the button, enabling features
    // such as the "forgot to render" prompt.
    try {
      if (await ContentPermissions.hasPermission(tab.url)) {
        await Injector.injectScripts(tabId);
      }
    } catch (e) {
      // Invalid URL or other error -- just skip
    }
  }
});

// Handle a click on the action button or context menu item
async function handleActionClick(tab, info = undefined) {
  // Check if the current tab is the options page
  const optionsPageUrl = Utils.getLocalURL('/common/options.html');

  if (tab.url && tab.url.startsWith(optionsPageUrl)) {
    // For the options page, send a runtime message directly without injection
    // (because injection won't work on the options page).
    chrome.tabs.sendMessage(tab.id, {
      action: 'button-click',
      info: info
    });
    return true;
  }

  // For all other pages, proceed with the normal injection flow
  const injected = await Injector.injectScripts(tab.id);

  if (!injected) {
    console.error('Failed to inject scripts');
    return false;
  }

  // Read the current mode for every action, even in long-lived Gmail tabs.
  OptionsStore.get(prefs => {
    chrome.tabs.sendMessage(tab.id, {
      action: 'button-click',
      mode: prefs['toggle-mode'],
      intent: !info ? 'toolbar' : info.menuItemId === VIEW_MENU ? 'viewing' : 'composing'
    });
  });

  return true;
}

const Injector = {
  // Scripts to inject in order
  CONTENT_SCRIPTS: [
    '/common/vendor/dompurify.min.js',
    '/common/utils.js',
    '/common/common-logic.js',
    '/common/jsHtmlToText.js',
    '/common/marked.js',
    '/common/mdh-html-to-text.js',
    '/common/markdown-here.js',
    '/chrome/gmail-target.js',
    '/chrome/gmail-view.js',
    '/chrome/contentscript.js'
  ],

  // A page load and an action click can request injection concurrently.
  // Share the in-flight operation and mark the document only after success.
  pending: new Map(),

  async injectScripts(tabId) {
    if (!this.pending.has(tabId)) {
      this.pending.set(tabId, this.load(tabId).finally(() => this.pending.delete(tabId)));
    }
    return this.pending.get(tabId);
  },

  async load(tabId) {
    try {
      const target = { tabId };
      const [state] = await browser.scripting.executeScript({
        target,
        func: () => globalThis.markdownHereInjected === true
      });
      if (!state?.result) {
        const [loaded] = await browser.scripting.executeScript({ target, files: this.CONTENT_SCRIPTS });
        // Firefox can resolve the promise with a per-frame script error.
        if (!loaded || loaded.error) return false;
      }
      return true;
    } catch (e) {
      console.error('Error injecting scripts:', e);
      return false;
    }
  }
};
