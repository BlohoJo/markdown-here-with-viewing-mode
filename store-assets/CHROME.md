# Chrome Web Store submission notes

## Single purpose

Render and restore Markdown on demand while reading desktop Gmail messages or composing in a rich-text editor.

## Permissions

| Permission | Justification |
| --- | --- |
| `activeTab` | Access the active editor temporarily when the user invokes the extension on a page. |
| `contextMenus` | Offer the relevant right-click command for received messages and editable drafts. |
| `storage` | Store mode, styles, reminder preferences and the local TeX template and consent. |
| `scripting` | Load the packaged toggle and rendering scripts into the target page. |
| `https://mail.google.com/*` | Identify the clicked Gmail message before a menu action and support the optional local send reminder. Tracking the target before the browser command distinguishes messages within a conversation. |

## Privacy practices

Review each answer against the current build. The extension handles personal communications and website content, including Gmail text and selected rich-text drafts. Message rendering is local. Browser sync may copy preferences. Optional remote draft TeX sends the equation to a user-approved service as an HTTPS image request. Images in drafts, external resources in custom styles and links a user opens can contact their destinations. No remotely hosted executable code is loaded.

Use the public [privacy policy](https://github.com/BlohoJo/markdown-here-with-viewing-mode/blob/master/PRIVACY.md) after the changes have reached master. Read the certification text before agreeing. Use your own contact information.

## Test instructions

Open Options after installation. Confirm **Both Viewing and Composing** is selected and the Markdown sample renders. Refresh desktop Gmail and expand a received message containing `**Coffee**`. Click inside the message, click the extension toolbar icon and confirm bold text appears. Click again to restore the original. In a rich-text draft, enter the same text and toggle twice using Alt+Shift+M. Switch to each single mode to confirm the opposite action is disabled. TeX is optional and can remain off. No payment or mail sending is necessary.

Use only the private reviewer fields for any required test account information. Keep credentials out of this file.
