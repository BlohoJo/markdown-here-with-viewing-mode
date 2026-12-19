/*
 * Copyright Adam Pritchard 2025
 * MIT License : https://adampritchard.mit-license.org/
 */

"use strict";
/*global chrome:false, Utils:false */

/*
 * Handles the upgrade notification popup behavior
 */

function onLoad() {
  const previous = new URLSearchParams(location.search).get('prevVer');
  const link = document.getElementById('upgrade-notification-link');
  const close = document.getElementById('upgrade-notification-close');
  document.getElementById('upgrade-notification-text').textContent =
    Utils.getMessage('upgrade_notification_text');
  link.title = Utils.getMessage('upgrade_notification_changes_tooltip');
  close.title = Utils.getMessage('upgrade_notification_dismiss_tooltip');

  const options = new URL(Utils.getLocalURL('/common/options.html'));
  if (previous) options.searchParams.set('prevVer', previous);
  link.href = options.href;
  link.addEventListener('click', event => {
    event.preventDefault();
    chrome.tabs.create({ url: link.href });
    window.close();
  });
  close.addEventListener('click', event => {
    event.preventDefault();
    window.close();
  });
}
document.addEventListener('DOMContentLoaded', onLoad, false);
