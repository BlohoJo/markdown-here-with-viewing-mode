// Reading mail must never go through the editor's range/MDH: restoration path.
// Keep the original Gmail nodes (including listeners and collapsed quotes) in
// place and show a temporary, isolated preview beside the original body.
/* global DOMPurify, Utils, chrome */
'use strict';

const GmailView = (() => {
  const previews = new WeakMap();
  const originals = new WeakMap();
  const pending = new WeakMap();

  function isMessage(body) {
    return body && body.isConnected && body.matches('.a3s') &&
      !body.isContentEditable && !body.closest('[contenteditable="true"], [role="textbox"]') &&
      !body.querySelector('[contenteditable="true"], [role="textbox"]');
  }

  function visible(body) {
    if (!isMessage(body)) return false;
    const node = previews.get(body)?.host || body;
    return node.getClientRects().length > 0 &&
      getComputedStyle(node).visibility === 'visible' &&
      !node.closest('[hidden], [aria-hidden="true"]');
  }

  function messageAt(node) {
    const elem = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    const body = originals.get(elem) || elem?.closest?.('.a3s');
    return visible(body) ? body : null;
  }

  function findMessage(contextMenu) {
    const target = globalThis.markdownHereTarget;
    if (contextMenu) {
      // Never redirect a right click on Gmail's chrome to a different message.
      const clicked = target?.contextmenu?.deref();
      if (target) delete target.contextmenu;
      return messageAt(clicked);
    }

    const selection = window.getSelection();
    const selected = messageAt(selection?.focusNode);
    if (selection && !selection.isCollapsed) {
      return selected && messageAt(selection.anchorNode) === selected ? selected : null;
    }
    const pointed = messageAt(target?.click?.deref()) || messageAt(document.activeElement);
    if (pointed || selected) return pointed || selected;

    // On opening a conversation the user often goes straight to the toolbar.
    // Prefer the only expanded body on screen. Ask if the choice is ambiguous.
    const bodies = Array.from(document.querySelectorAll('.a3s')).filter(visible);
    if (bodies.length === 1) return bodies[0];
    const inView = bodies.filter(body => {
      const rect = (previews.get(body)?.host || body).getBoundingClientRect();
      return rect.bottom > 0 && rect.top < window.innerHeight;
    });
    return inView.length === 1 ? inView[0] : null;
  }

  function createPreview(html, css) {
    const fragment = DOMPurify.sanitize(html, {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS: ['a', 'blockquote', 'br', 'code', 'del', 'em', 'h1', 'h2',
        'h3', 'h4', 'h5', 'h6', 'hr', 'li', 'ol', 'p', 'pre', 'span', 'strong',
        'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul'],
      ALLOWED_ATTR: ['href', 'title', 'class'],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false
    });
    for (const link of fragment.querySelectorAll('a')) {
      if (!/^(https?:\/\/|mailto:)/i.test(link.getAttribute('href') || '')) {
        link.removeAttribute('href');
      } else {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
    }
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = css;
    const wrapper = document.createElement('div');
    wrapper.className = 'markdown-here-wrapper';
    wrapper.dataset.mdUrl = location.hostname;
    wrapper.append(fragment);
    root.append(style, wrapper);
    return host;
  }

  function show(body, host) {
    // CSSOM edits can normalize Gmail's inline CSS or leave style="" on an
    // originally unstyled element. Keep the exact attribute, including null.
    const originalStyle = body.getAttribute('style');
    const display = body.style.display;
    const priority = body.style.getPropertyPriority('display');

    function restore() {
      observer.disconnect();
      host.remove();
      if (body.getAttribute('style') === hiddenStyle) {
        if (originalStyle === null) body.removeAttribute('style');
        else body.setAttribute('style', originalStyle);
      } else if (body.style.display === 'none' &&
                 body.style.getPropertyPriority('display') === 'important') {
        // Gmail changed other styles during the preview. Undo only our edit.
        body.style.setProperty('display', display, priority);
      }
      previews.delete(body);
      originals.delete(host);
    }

    // Gmail may replace a body in place as a conversation changes. Never
    // restore a stale copy or leave the next message hidden behind a preview.
    const observer = new MutationObserver(records => {
      if (!host.isConnected || host.parentNode !== body.parentNode ||
          records.some(record => body.contains(record.target))) {
        restore();
      }
    });
    body.before(host);
    body.style.setProperty('display', 'none', 'important');
    const hiddenStyle = body.getAttribute('style');
    previews.set(body, {host, restore});
    originals.set(host, body);
    observer.observe(body, {
      subtree: true, childList: true, characterData: true,
      attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'contenteditable']
    });
    observer.observe(body.parentNode, {childList: true});
  }

  function messageText(body) {
    // innerText preserves Gmail's block and <br> line breaks and excludes
    // hidden history. Undo the nonbreaking spaces Gmail inserts for indentation.
    return body.innerText.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
  }

  function toggle(body) {
    // Keep the same message selected for the next toolbar toggle in a thread.
    if (globalThis.markdownHereTarget) {
      globalThis.markdownHereTarget.click = new WeakRef(body);
    }
    if (previews.has(body)) {
      previews.get(body).restore();
      return;
    }
    // A second toggle while the service worker is waking cancels the first.
    if (pending.delete(body)) return;
    const text = messageText(body);
    if (!text.trim()) {
      alert(Utils.getMessage('nothing_to_render'));
      return;
    }
    const token = {};
    pending.set(body, token);
    chrome.runtime.sendMessage({action: 'render-view', mdText: text}, response => {
      const error = chrome.runtime.lastError;
      if (pending.get(body) !== token) return;
      pending.delete(body);
      if (!visible(body) || text !== messageText(body)) return;
      try {
        if (error || !response?.html) throw new Error('No preview');
        show(body, createPreview(response.html, response.css));
      } catch (e) {
        alert(Utils.getMessage('viewing_failed'));
      }
    });
  }

  function reset() {
    for (const body of document.querySelectorAll('.a3s')) {
      pending.delete(body);
      previews.get(body)?.restore();
    }
  }

  if (location.origin === 'https://mail.google.com') {
    window.addEventListener('hashchange', reset);
  }

  return {findMessage, toggle, reset};
})();
