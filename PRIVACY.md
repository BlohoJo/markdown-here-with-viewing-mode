# Privacy for Markdown Here with Viewing Mode

Effective December 19, 2026 for version 2.17.1. This independent browser extension is maintained by [BlohoJo](https://github.com/BlohoJo/markdown-here-with-viewing-mode). It renders Markdown in received desktop Gmail messages and rich-text drafts. It has no analytics, advertising, developer-operated message server or inbox archive.

## Reading Gmail

The extension requests access to `https://mail.google.com/*` so a listener can remember which element you clicked or right-clicked before you use the toolbar or menu. It holds a temporary reference to that element in the tab. It does not scan your inbox or automatically convert incoming messages.

When you request a preview, the visible text of that message body passes to the extension’s background renderer inside your browser. A temporary preview hides the original body. Toggle again or reload the tab to remove the preview. The extension does not save the preview to Gmail or transmit the message to its developer.

The viewer escapes raw HTML, filters the rendered output and suppresses Markdown images and external math rendering. Opening a link takes you to its destination. Gmail may already have loaded resources in the original message.

## Composing

On other sites the extension uses temporary access to the active tab when you invoke it. It reads your rich-text selection or draft and renders it locally. To support undo, the extension embeds the source in the converted block. **The embedded source can travel with the message.** Remove sensitive text before rendering and sending. The mail provider and recipients control their copies.

If enabled, the forgot-to-render reminder checks your draft locally when you try to send. It is off by default and paused in Viewing Only mode. Images you insert in drafts and external URLs you specify in custom CSS may contact their hosts. These sites can see normal request information such as your IP address.

## Optional draft equations

Remote TeX rendering is off by default. Enabling it authorizes the HTTPS image service displayed in Options to receive your equation text in the image URL when you render a draft. By default this is [CodeCogs](https://www.codecogs.com/pages/agreements/privacy_policy.php). If you supply a different service, its terms and retention practices apply. A service can see the request URL and normal connection information. Do not include confidential material in remote equations.

This choice applies to the approved template on this browser profile. Firefox also requests optional permission for personal communications. You can turn TeX off in Options or revoke the Firefox permission in the extension’s Permissions and data settings. Changing the template requires fresh approval. Previously saved or sent images can still be loaded by mail clients and recipients. Disabling the feature prevents new conversions from generating these remote images. Received-message previews and the Options sample never use this service.

## Storage, removal and external links

The browser stores settings such as the mode, styles, reminder preference and last installed version in extension storage. Browser sync may copy preferences across your signed-in profiles. This version stores the new TeX template and approval locally. A legacy synced setting cannot enable remote rendering.

You can change settings in Options. Uninstall the extension to remove its local extension data. If you use sync, manage synced copies through your browser account. The developer has no copy of your preferences to retrieve or delete. Closing the tab ends its temporary message state.

Both donation controls support the original author, Adam Pritchard. Opening Options does not load a PayPal tracking image. Choosing a donation control opens PayPal or the original author’s donation page. These sites handle the information you provide under their own policies.

## Limited Use and support

Markdown Here with Viewing Mode uses and transfers user data only for the user-facing features described here and complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including its Limited Use requirements. The maintainer does not sell user data, use it for advertising or credit decisions, or receive copies of your email.

Direct privacy questions to the [fork maintainer](https://github.com/BlohoJo/markdown-here-with-viewing-mode). Keep private messages and account details out of public reports.
