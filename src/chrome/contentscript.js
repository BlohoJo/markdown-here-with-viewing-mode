/*
 * Copyright Adam Pritchard 2013
 * MIT License : https://adampritchard.mit-license.org/
 */

"use strict";
/* global chrome, markdownHere, CommonLogic, Utils, MdhHtmlToText, marked, GmailView */

// Never let a Gmail reading action invoke the editor's selection-based
// replacement code. Conversely, an unavailable editor must not cause the
// extension to format a message in the background.
function requestHandler(request) {
  if (request?.action !== 'button-click') return false;

  const focused = markdownHere.findFocusedElem(document);
  const editor = focused && markdownHere.elementCanBeRendered(focused);
  const gmail = location.origin === 'https://mail.google.com';
  const view = request.intent === 'viewing' ||
    (request.intent === 'toolbar' && gmail && !editor &&
     !focused?.matches('input, textarea, [role="textbox"]'));

  if (view) {
    if (!gmail) return false;
    if (request.mode === 'composing') {
      alert(Utils.getMessage('viewing_disabled'));
      return false;
    }
    const body = GmailView.findMessage(request.intent === 'viewing');
    if (body) GmailView.toggle(body);
    else alert(Utils.getMessage('viewing_target_missing'));
    return false;
  }

  if (request.mode === 'viewing') {
    alert(Utils.getMessage('composing_disabled'));
    return false;
  }
  if (!editor) {
    alert(Utils.getMessage('invalid_field'));
    return false;
  }
  const selection = focused.ownerDocument.defaultView.getSelection();
  if (selection.rangeCount && !focused.contains(selection.getRangeAt(0).commonAncestorContainer)) {
    alert(Utils.getMessage('cursor_into_compose'));
    return false;
  }

  const result = markdownHere(document, requestMarkdownConversion, null, markdownRenderComplete);
  if (typeof result === 'string') alert(result);
  return false;
}
chrome.runtime.onMessage.addListener(requestHandler);

// The rendering service provided to the content script.
// See the comment in markdown-render.js for why we do this.
function requestMarkdownConversion(elem, range, callback) {
  var mdhHtmlToText = new MdhHtmlToText.MdhHtmlToText(elem, range);

  // Send a request to the add-on script to actually do the rendering.
  Utils.makeRequestToPrivilegedScript(
    document,
    { action: 'render', draft: true, mdText: mdhHtmlToText.get() },
    function(response) {
      if (chrome.runtime.lastError || !response) {
        alert(Utils.getMessage('render_failed'));
        return;
      }
      var renderedMarkdown = mdhHtmlToText.postprocess(response.html);
      callback(renderedMarkdown, response.css);
    });
}


// When rendering (or unrendering) completed
function markdownRenderComplete(elem, rendered) {
  // No-op for now
}


/*
 * Forgot-to-render check
 * Sets up hooks on send buttons to check for unrendered Markdown
 */

// Existing send-button listeners close over this object. Update it in
// place so disabled checks also stop in drafts that were already open.
const sendCheckPrefs = {};
let prefsRequest = 0;
function refreshPreferences() {
  const sequence = ++prefsRequest;
  Utils.makeRequestToPrivilegedScript(document, {action: 'get-options'}, prefs => {
    if (chrome.runtime.lastError || !prefs || sequence !== prefsRequest) return;
    Object.assign(sendCheckPrefs, prefs);
    if (prefs['toggle-mode'] === 'composing' && location.origin === 'https://mail.google.com') {
      GmailView.reset();
    }
  });
}

chrome.storage.onChanged.addListener(changes => {
  if (changes['toggle-mode'] || changes['forgot-to-render-check-enabled-2']) {
    refreshPreferences();
  }
});
refreshPreferences();

// Run the check every 2 seconds to catch dynamically loaded elements.
setInterval(function() {
  if (sendCheckPrefs['toggle-mode'] === 'viewing' ||
      !sendCheckPrefs['forgot-to-render-check-enabled-2']) return;

  const focused = markdownHere.findFocusedElem(document);
  if (focused) {
    CommonLogic.forgotToRenderIntervalCheck(
      focused, markdownHere, MdhHtmlToText, marked, sendCheckPrefs);
  }
}, 2000);

globalThis.markdownHereInjected = true;
