# Privacy

Markdown Here with Viewing Mode renders Markdown locally in your browser. The extension has no analytics or message archive. It stores preferences, such as the toggle mode, CSS and highlighting theme, in browser extension storage. The browser may sync those preferences if you enable sync.

## Reading Gmail

The fork requests access to `https://mail.google.com/*` so it can identify the message you click or right-click before the browser opens the extension menu. The listener remembers the clicked element in the tab. It does not scan your inbox or automatically convert incoming messages.

When you ask for a preview, the extension sends the visible text of the selected message body to its own background renderer in the browser. A temporary preview hides the original body. Toggling again restores it. Previewing does not save a modified message to Gmail or transmit message content to the extension developer.

The viewer escapes HTML, filters the rendered output and suppresses Markdown images and third-party math rendering. Following links opens their destinations. These protections apply to the preview. Gmail may already have loaded resources in the original message.

## Composing

On other sites the extension uses temporary access to the active tab when you invoke it. In a rich-text editor, it converts your selection or draft and embeds the source in the rendered block so that you can revert it. The embedded source can travel with the message. Remove sensitive text before rendering and sending.

The optional forgot-to-render reminder checks draft text locally when you attempt to send. It is disabled by default and paused in Viewing Only mode.

A draft may load images you include. If you enable TeX rendering for drafts, the configured image service receives the equation when the browser displays it. The default service is [CodeCogs](https://www.codecogs.com/pages/agreements/privacy_policy.php). Custom CSS or image templates can also reference remote resources.

## Donations

The Options page retains the original author’s PayPal form, including its PayPal-hosted pixel, and the original other-donation link. These external sites have their own privacy policies.
