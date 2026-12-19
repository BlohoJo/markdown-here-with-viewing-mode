"""Temporarily install the built XPI in a fresh, offline Firefox profile."""

from contextlib import closing, suppress
from http.client import HTTPConnection
import json
from pathlib import Path
import socket
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "src/manifest.json").read_bytes())
XPI = ROOT / "dist" / f"markdown-here-viewing-mode-{MANIFEST['version']}-firefox.xpi"

# Inspect only the extension's own page and its packaged Markdown sample.
OPTIONS = """
const mode = document.getElementById('toggle-mode');
const tex = document.getElementById('math-enable');
const preview = document.getElementById('rendered-markdown')?.contentDocument;
if (!mode || mode.disabled || !tex || !document.getElementById('math-destination')?.textContent)
  return null;
return {
  choices: Array.from(mode.options, option => option.value),
  selected: mode.value,
  tex: tex.checked,
  preview: !!preview?.querySelector('.markdown-here-wrapper strong')
};
"""


def main():
    if not XPI.is_file():
        raise FileNotFoundError(f"Run python3 utils/build_release.py first. Missing {XPI}")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        host, port = sock.getsockname()

    def request(method, path, data=None):
        with closing(HTTPConnection(host, port, timeout=40)) as connection:
            body = json.dumps(data) if data is not None else None
            connection.request(method, path, body, {"Content-Type": "application/json"})
            response = connection.getresponse()
            value = json.load(response)["value"]
            if response.status != 200:
                raise RuntimeError(f"geckodriver {path} returned {response.status}: {value}")
            return value

    # geckodriver creates and removes its own temporary profile. Keep the
    # HTTP and HTTPS proxies on an unused local port to prevent site access.
    driver = subprocess.Popen(["geckodriver", "--host", host, "--port", str(port)])
    session = None
    try:
        deadline = time.monotonic() + 10
        while True:
            if driver.poll() is not None or time.monotonic() > deadline:
                raise RuntimeError("geckodriver did not start")
            with suppress(ConnectionRefusedError):
                if request("GET", "/status")["ready"]:
                    break
            time.sleep(0.1)

        result = request("POST", "/session", {"capabilities": {"alwaysMatch": {
            "browserName": "firefox",
            "moz:firefoxOptions": {"args": ["-headless"]},
            "proxy": {"proxyType": "manual", "httpProxy": "127.0.0.1:9", "sslProxy": "127.0.0.1:9"}
        }}})
        session = "/session/" + result["sessionId"]
        print("Testing Firefox", result["capabilities"]["browserVersion"])
        addon = request("POST", session + "/moz/addon/install", {"path": str(XPI), "temporary": True})
        if addon != MANIFEST["browser_specific_settings"]["gecko"]["id"]:
            raise RuntimeError(f"Unexpected installed add-on ID {addon!r}")

        deadline = time.monotonic() + 25
        state = None
        while time.monotonic() < deadline:
            urls = []
            for handle in request("GET", session + "/window/handles"):
                request("POST", session + "/window", {"handle": handle})
                url = request("GET", session + "/url")
                urls.append(url)
                if url.startswith("moz-extension://") and url.endswith("/common/options.html"):
                    state = request("POST", session + "/execute/sync", {"script": OPTIONS, "args": []})
                    if state == {"choices": ["viewing", "composing", "both"],
                                 "selected": "both", "tex": False, "preview": True}:
                        print("Firefox XPI loaded with both modes, TeX off and the sample rendered")
                        return
            time.sleep(0.2)
        raise RuntimeError(f"Firefox options did not initialize. Tabs {urls}, last state {state}")
    finally:
        if session:
            with suppress(OSError, RuntimeError):
                request("DELETE", session)
        driver.terminate()
        try:
            driver.wait(timeout=5)
        except subprocess.TimeoutExpired:
            driver.kill()
            driver.wait()


if __name__ == "__main__":
    main()
