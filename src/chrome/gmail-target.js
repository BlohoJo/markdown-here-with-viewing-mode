// The contextmenu event has already fired by the time a Chromium menu click
// reaches the background worker. Remember just the target, never message text.
(function() {
  'use strict';

  if (location.origin !== 'https://mail.google.com' || globalThis.markdownHereTarget) {
    return;
  }

  const target = globalThis.markdownHereTarget = {};
  for (const type of ['contextmenu', 'click']) {
    window.addEventListener(type, event => {
      if (event.isTrusted && event.target instanceof Element) {
        target[type] = new WeakRef(event.target);
      }
    }, true);
  }
  window.addEventListener('hashchange', () => {
    delete target.click;
    delete target.contextmenu;
  });
})();
