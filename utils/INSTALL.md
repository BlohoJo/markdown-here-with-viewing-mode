## Installing the unsigned builds

These packages are for the Markdown Here fork with Gmail viewing mode. If you already use the original extension, disable it while testing the fork to avoid duplicate menu items and shortcut conflicts.

### Firefox Developer Edition

1. Download the `-firefox.xpi` file. Use [Firefox Developer Edition](https://www.mozilla.org/firefox/developer/) for this unsigned build.
2. Open `about:config`, accept the warning, search for `xpinstall.signatures.required` and set it to `false`. This disables signature enforcement for **all** extensions in that profile. Use a separate test profile.
3. Open `about:addons`, click the gear menu, choose **Install Add-on From File…** and select the downloaded XPI.
4. When you finish testing, remove the unsigned extension and reset the preference to `true`.

### Chrome and Chromium

1. Download the `-chromium.zip` file and extract it to a folder you can leave in place.
2. Open **Manage extensions** (`chrome://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted folder that directly contains `manifest.json`.

Reload Gmail after installation. The default mode is **Both Viewing and Composing**. Open the extension's options to change the mode.
