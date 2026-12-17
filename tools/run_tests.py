#!/usr/bin/env python3
"""Run the AllergenLedger browser test suite (tests.html) headlessly.

Serves work/allergen-ledger under a /allergen-ledger/ sub-path (the GitHub Pages
layout) so relative asset paths are exercised too.
"""
import http.server
import json
import os
import socketserver
import sys
import threading

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SITE = os.path.join(ROOT, "allergen-ledger")
PORT = int(os.environ.get("AL_PORT", "8731"))

CHROME = "/workspace/.pw/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell"


class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        # serve /allergen-ledger/... from SITE
        path = path.split("?", 1)[0].split("#", 1)[0]
        prefix = "/allergen-ledger/"
        if path == "/allergen-ledger":
            path = prefix
        if not path.startswith(prefix):
            return os.path.join(SITE, "__not_found__")
        rel = path[len(prefix):]
        return os.path.join(SITE, rel)

    def log_message(self, *args):
        pass


def serve():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    return httpd


def main():
    from playwright.sync_api import sync_playwright

    httpd = serve()
    base = f"http://127.0.0.1:{PORT}/allergen-ledger/"
    failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}), args=["--disable-dev-shm-usage", "--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1440, "height": 950})
        page = ctx.new_page()
        messages = []
        page.on("console", lambda m: messages.append((m.type, m.text)))
        page.on("pageerror", lambda e: messages.append(("pageerror", str(e))))

        page.goto(base + "tests.html", wait_until="load")
        page.wait_for_function("window.TEST_RESULTS !== undefined", timeout=30000)
        data = page.evaluate("window.TEST_RESULTS")
        print(f"tests: {data['passed']}/{data['total']} passed, {data['failed']} failed")
        for r in data["results"]:
            if not r["ok"]:
                failures.append(f"[{r['group']}] {r['name']}: {r['error']}")
                print("  FAIL", r["group"], "|", r["name"], "->", r["error"])
        errs = [m for m in messages if m[0] in ("error", "pageerror")]
        if errs:
            print("console errors on tests page:", errs)
            failures.extend([f"console: {e}" for e in errs])

        browser.close()
    httpd.shutdown()

    if failures:
        print("\n".join(failures))
        return 1
    print("OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
