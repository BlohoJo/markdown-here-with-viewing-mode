"""Temporarily install the built XPI in a fresh, offline Firefox profile."""

from contextlib import closing, suppress
from http.client import HTTPConnection
import json
from pathlib import Path
import socket
import subprocess
import time
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "src/manifest.json").read_bytes())
XPI = ROOT / "dist" / f"markdown-here-viewing-mode-{MANIFEST['version']}-firefox.xpi"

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
        # Exercise the viewer and draft renderer in Firefox on a local page.
        # Never request privileged WebDriver access to the extension itself.
        with TemporaryDirectory() as folder:
            page = Path(folder) / "sample.html"
            with page.open("wb") as output:
                subprocess.run(["node", "test/browser-smoke.js", "--html"],
                               cwd=ROOT, stdout=output, check=True)
            request("POST", session + "/url", {"url": page.as_uri()})
            deadline = time.monotonic() + 10
            while request("GET", session + "/title") == "Testing" and time.monotonic() < deadline:
                time.sleep(0.1)
            if request("GET", session + "/title") != "PASS":
                error = request("POST", session + "/execute/sync", {
                    "script": "return document.querySelector('#result')?.textContent", "args": []})
                raise RuntimeError(f"Firefox conversation test failed: {error}")
            print("Firefox passed the Gmail and rich-text editor fixture")

        addon = request("POST", session + "/moz/addon/install", {"path": str(XPI), "temporary": True})
        if addon != MANIFEST["browser_specific_settings"]["gecko"]["id"]:
            raise RuntimeError(f"Unexpected installed add-on ID {addon!r}")

        deadline = time.monotonic() + 25
        while time.monotonic() < deadline:
            urls = []
            for handle in request("GET", session + "/window/handles"):
                request("POST", session + "/window", {"handle": handle})
                url = request("GET", session + "/url")
                urls.append(url)
                if url.startswith("moz-extension://") and url.endswith("/common/options.html"):
                    # Firefox exposes the URL before the extension has finished
                    # loading its styles and change log. Closing at that point
                    # aborts the local fetches. Normal WebDriver sessions can
                    # read this URL but cannot execute code in extension pages.
                    time.sleep(5)
                    if request("GET", session + "/url") == url:
                        print("Firefox installed the expected XPI and opened its Options page")
                        return
            time.sleep(0.2)
        raise RuntimeError(f"Firefox did not open Options. Tabs {urls}")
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
