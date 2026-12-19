#!/usr/bin/env python3
"""AllergenLedger — end-to-end verification in headless Chromium.

Checks
  1. the automated suite (tests.html) passes in a real browser
  2. the landing page renders with zero JS errors, pricing + waitlist work
  3. the app loads the sample workspace under a /allergen-ledger/ sub-path
  4. materials -> evidence -> status change -> product matrix -> label audit flow
  5. PDF spec upload is parsed on-device (PDF.js)
  6. CSV / XLSX / JSON exports download and are structurally valid
  7. the print audit report renders into a landscape A4 PDF
  8. desktop + mobile screenshots are captured for visual review
  9. guides render, internal links resolve and sitemap.xml matches the files

Run:  python3 tools/verify.py
"""
import json
import os
import socketserver
import sys
import threading
import traceback
from http.server import SimpleHTTPRequestHandler

from playwright.sync_api import sync_playwright

FC_CONF = "/workspace/tmp/fonts.conf"
if os.path.exists(FC_CONF):
    os.environ.setdefault("FONTCONFIG_FILE", FC_CONF)

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.abspath(os.path.join(HERE, ".."))
QA = os.path.join(SITE, "qa")
PORT = int(os.environ.get("AL_PORT", "8731"))
CHROME = os.environ.get(
    "AL_CHROME",
    "/workspace/.pw/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell",
)
if not os.path.exists(CHROME):
    CHROME = None  # fall back to the Chromium that Playwright manages
BASE = f"http://127.0.0.1:{PORT}/allergen-ledger/"

checks = []


def check(name, ok, detail=""):
    checks.append({"name": name, "ok": bool(ok), "detail": detail})
    print(("  PASS  " if ok else "  FAIL  ") + name + (("  — " + detail) if detail and not ok else ""))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=SITE, **kw)

    def translate_path(self, path):
        p = path.split("?", 1)[0].split("#", 1)[0]
        if p.startswith("/allergen-ledger"):
            p = p[len("/allergen-ledger"):] or "/"
        return super().translate_path(p)

    def log_message(self, *args):
        pass


def make_spec_pdf(path):
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    c = canvas.Canvas(path, pagesize=A4)
    c.setFont("Helvetica", 11)
    c.drawString(60, 790, "PRODUCT SPECIFICATION - BREWED SOY SAUCE (HF-SS-2026)")
    c.drawString(60, 770, "Supplier: Hana Foods Co. (fictional, demo only)")
    c.drawString(60, 750, "Ingredients: water, soybeans, wheat, salt.")
    c.drawString(60, 730, "Allergen statement: contains soy and wheat.")
    c.drawString(60, 700, "Page 1 of 2")
    c.showPage()
    c.setFont("Helvetica", 11)
    c.drawString(60, 790, "MANUFACTURING NOTES")
    c.drawString(60, 770, "Produced in a facility that also handles sesame and peanuts.")
    c.drawString(60, 750, "Packed on the same line as products containing egg.")
    c.drawString(60, 720, "Shelf life: 18 months. Store below 25C.")
    c.showPage()
    c.save()


def run():
    os.makedirs(QA, exist_ok=True)
    spec_pdf = os.path.join(QA, "demo-spec-soy-sauce.pdf")
    make_spec_pdf(spec_pdf)

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    console_errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}), args=["--disable-dev-shm-usage", "--no-sandbox"])
        ctx = browser.new_context(viewport={"width": 1440, "height": 960}, accept_downloads=True)
        page = ctx.new_page()
        page.on("console", lambda m: console_errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))

        # ---------- 1. test suite ----------
        page.goto(BASE + "tests.html", wait_until="load")
        page.wait_for_function("window.TEST_RESULTS !== undefined", timeout=60000)
        res = page.evaluate("window.TEST_RESULTS")
        check("automated suite passes", res["ok"], f"{res['passed']}/{res['total']}, failures: " +
              "; ".join(r["name"] for r in res["results"] if not r["ok"]))

        # ---------- 2. landing page ----------
        page.goto(BASE + "index.html", wait_until="load")
        page.wait_for_selector("h1")
        h1 = page.inner_text("h1")
        check("landing hero renders", "allergen matrix" in h1.lower(), h1)
        plans = page.locator(".plan").count()
        check("four pricing plans", plans == 4, f"found {plans}")
        check("privacy/terms/methodology links present",
              all(page.locator(f'footer a[href="{f}"]').count() >= 1 for f in ("privacy.html", "terms.html", "methodology.html")))
        og = page.get_attribute('meta[property="og:image"]', "content") or ""
        check("link preview card is declared and on disk",
              og.endswith("/assets/img/og-card.png") and os.path.exists(os.path.join(SITE, "assets", "img", "og-card.png")),
              og)
        pro_href = page.get_attribute('#pricing a[href*="gumroad.com/l/allergenledger-pro"]', "href") or ""
        check("pricing states the refund window and where the data lives, and Pro links to Gumroad",
              "14-day refund" in page.inner_text("#pricing") and "JSON file" in page.inner_text("#pricing")
              and "gumroad.com/l/allergenledger-pro" in pro_href, pro_href)
        page.click('[data-act="waitlist"][data-plan="Consultant"]')
        page.wait_for_selector("#wl-email")
        page.fill("#wl-name", "QA Tester")
        page.fill("#wl-email", "qa@example.com")
        page.click("#wl-submit")
        page.wait_for_selector("#wl-done")
        done = page.inner_text("#wl-done")
        check("waitlist modal prepares an email instead of a dead-end local save", "press send" in done and "haha4749@gmail.com" in done, done)
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        page.click('[data-billing="annual"]')
        price = page.inner_text('[data-price="pro"]')
        check("annual price toggle", "149" in price, price)
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(QA, "01-landing-hero.png"))
        page.locator("#features").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(QA, "02-landing-features.png"))
        page.locator("#pricing").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(QA, "03-landing-pricing.png"))
        page.locator("#faq").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=os.path.join(QA, "04-landing-faq.png"))

        # ---------- 3. app + sample workspace ----------
        page.goto(BASE + "app.html?sample=1", wait_until="load")
        page.wait_for_function("document.querySelector('#ws-name') && document.querySelector('#ws-name').textContent.indexOf('Cedar') !== -1", timeout=20000)
        check("sample workspace loads", True, page.inner_text("#ws-name"))
        stats = page.inner_text(".hero-strip")
        check("dashboard stats render", "materials on file" in stats, stats.replace("\n", " "))
        check("demo banner shown", page.locator(".banner.demo").count() == 1)
        page.screenshot(path=os.path.join(QA, "05-app-dashboard.png"))

        page.goto(BASE + "app.html?sample=1#/materials", wait_until="load")
        page.wait_for_selector("#materials-tbody tr")
        rows = page.locator("#materials-tbody tr").count()
        check("materials table lists 7 sample materials", rows == 7, f"{rows} rows")
        page.screenshot(path=os.path.join(QA, "06-materials.png"))

        # search filter
        page.fill('input[data-live="filter.q"]', "butter")
        page.wait_for_timeout(120)
        rows_after = page.locator("#materials-tbody tr").count()
        check("material search filters", rows_after == 1, f"{rows_after} rows")
        page.fill('input[data-live="filter.q"]', "")

        # material detail with evidence
        page.click('a[href="#/materials/mat_choc"]')
        page.wait_for_selector("text=What the spec says")
        body = page.inner_text("main")
        check("material detail shows cited evidence", "soy lecithin" in body and "p.1" in body, body[:120])
        check("material detail shows may-contain quote", "shared equipment" in body)
        # change a status and confirm persistence
        page.click('[data-act="matStatus"][data-id="peanuts"][data-material="mat_choc"][data-v="N"]')
        page.wait_for_selector(".toast.show")
        check("status change saves", "None" in page.inner_text(".toast"))
        page.wait_for_timeout(300)
        page.reload(wait_until="load")
        page.wait_for_selector("text=What the spec says")
        active = page.get_attribute('[data-act="matStatus"][data-id="peanuts"][data-material="mat_choc"][data-v="N"]', "class")
        check("status persists through a reload (IndexedDB)", "on" in (active or ""), active or "")
        # put it back to M for the rest of the run
        page.click('[data-act="matStatus"][data-id="peanuts"][data-material="mat_choc"][data-v="M"]')
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(QA, "07-material-detail.png"))

        # ---------- 4. product matrix + label audit ----------
        page.goto(BASE + "app.html?sample=1#/products/prd_cookies", wait_until="load")
        page.wait_for_selector("text=Calculated matrix")
        prod = page.inner_text("main")
        check("product matrix renders", "Brown butter chocolate chip cookies" in prod and "Calculated matrix" in prod)
        check("label audit finds the missing soy declaration", "soy" in prod.lower() and "critical" in prod.lower(), "")
        findings = page.locator(".finding").count()
        check("findings list is populated", findings >= 1, f"{findings} findings")
        check("stale butter spec is flagged", "days old" in prod)
        page.screenshot(path=os.path.join(QA, "08-product-audit.png"))
        page.screenshot(path=os.path.join(QA, "08b-product-audit-full.png"), full_page=True)

        # read the label statement back into the product
        page.goto(BASE + "app.html?sample=1#/products/prd_sourdough", wait_until="load")
        page.wait_for_selector("text=Label check")
        page.wait_for_function("!document.querySelector('.toast').classList.contains('show')", timeout=8000)
        page.click('[data-act="readLabel"][data-id="prd_sourdough"]')
        page.wait_for_function("document.querySelector('.toast').textContent.toLowerCase().indexOf('label') !== -1", timeout=8000)
        check("label statement parser runs from the UI", True, page.inner_text(".toast"))

        # ---------- 5. PDF upload ----------
        page.goto(BASE + "app.html#/materials", wait_until="load")
        page.wait_for_selector('[data-act="openMaterialModal"]')
        page.click('[data-act="openMaterialModal"]')
        page.wait_for_selector("#f-name")
        page.fill("#f-name", "Brewed soy sauce (PDF test)")
        page.click('[data-act="modalTab"][data-v="pdf"]')
        page.wait_for_selector("#f-pdf")
        page.set_input_files("#f-pdf", spec_pdf)
        page.wait_for_function("document.querySelector('#m-scan') && document.querySelector('#m-scan').textContent.indexOf('Candidates found') !== -1", timeout=30000)
        scan = page.inner_text("#m-scan")
        check("PDF text is extracted and scanned on-device", "Cereals containing gluten" in scan and "Sesame" in scan, scan[:200])
        page.screenshot(path=os.path.join(QA, "09-pdf-scan.png"))
        page.click('[data-act="saveMaterial"]')
        page.wait_for_timeout(800)
        check("material created from PDF", "Brewed soy sauce" in page.inner_text("main"))

        # ---------- 6. exports ----------
        # reset to a clean sample workspace after the PDF-created material
        page.goto(BASE + "app.html#/settings", wait_until="load")
        page.evaluate("AL.Store.clearAll()")
        page.goto(BASE + "app.html?sample=1#/matrix", wait_until="load")
        page.wait_for_selector("table.matrix")
        check("matrix view renders all products", page.locator("table.matrix tbody tr").count() >= 3)
        page.screenshot(path=os.path.join(QA, "10-matrix.png"))
        page.screenshot(path=os.path.join(QA, "10b-matrix-full.png"), full_page=True)

        # US 9 view must name the wheat column the way US labels do, not "Gluten"
        page.select_option('select[data-set="settings.preset"]', "us")
        page.wait_for_timeout(300)
        us_cols = page.inner_text("table.matrix thead")
        check("US 9 view labels the wheat column as Wheat",
              "wheat" in us_cols.lower() and "gluten" not in us_cols.lower(), us_cols.replace("\n", " | "))
        check("US 9 view has nine allergen columns",
              page.locator("table.matrix thead th.col-allergen").count() == 9,
              str(page.locator("table.matrix thead th.col-allergen").count()))
        page.select_option('select[data-set="settings.preset"]', "eu")
        page.wait_for_timeout(300)

        with page.expect_download() as dl:
            page.click('[data-act="exportMatrixCsv"]')
        csv_path = os.path.join(QA, "allergen-matrix.csv")
        dl.value.save_as(csv_path)
        raw = open(csv_path, "rb").read()
        text = raw.decode("utf-8-sig")
        check("matrix CSV downloads with BOM + header", raw[:3] == b"\xef\xbb\xbf" and text.startswith("Product,SKU,Cereals containing gluten"))
        check("matrix CSV has a row per product", text.count("\r\n") >= 4, f"{text.count(chr(13)+chr(10))} lines")

        with page.expect_download() as dl2:
            page.click('[data-act="exportMatrixXlsx"]')
        xlsx_path = os.path.join(QA, "allergen-matrix.xlsx")
        dl2.value.save_as(xlsx_path)
        try:
            import openpyxl
            wb = openpyxl.load_workbook(xlsx_path)
            sheets = wb.sheetnames
            ws = wb["Matrix"]
            header = [c.value for c in ws[1]]
            check("XLSX opens in a spreadsheet reader", sheets == ["Matrix", "Findings", "Materials"], str(sheets))
            check("XLSX matrix header names the allergens",
                  header[0] == "Product" and "Cereals containing gluten" in header, str(header))
            check("XLSX contains the cookie row",
                  any(r[0].value == "Brown butter chocolate chip cookies" for r in ws.iter_rows(min_row=2)), "")
        except Exception as exc:  # noqa: BLE001
            check("XLSX opens in a spreadsheet reader", False, repr(exc))

        page.goto(BASE + "app.html?sample=1#/products", wait_until="load")
        page.wait_for_selector('[data-act="exportFindingsCsv"]')
        with page.expect_download() as dl3:
            page.click('[data-act="exportFindingsCsv"]')
        fcsv = os.path.join(QA, "allergen-findings.csv")
        dl3.value.save_as(fcsv)
        ftxt = open(fcsv, encoding="utf-8-sig").read()
        check("findings CSV lists the critical soy finding", "MISSING_CONTAINS" in ftxt and "soy" in ftxt.lower(), ftxt[:160])

        page.goto(BASE + "app.html?sample=1#/settings", wait_until="load")
        page.wait_for_selector("text=Backup & restore")
        with page.expect_download() as dl4:
            page.click('[data-act="exportBackup"]')
        bpath = os.path.join(QA, "backup.json")
        dl4.value.save_as(bpath)
        backup = json.load(open(bpath))
        check("JSON backup carries the whole workspace",
              backup["format"] == "allergenledger-backup" and len(backup["materials"]) >= 7 and len(backup["products"]) == 3,
              json.dumps({k: (len(v) if isinstance(v, list) else v) for k, v in backup.items() if k != "settings"}))

        # ---------- 6b. settings, plan limit, blank material, product CRUD ----------
        page.goto(BASE + "app.html?sample=1#/settings", wait_until="load")
        page.wait_for_selector("text=Storage:")
        page.screenshot(path=os.path.join(QA, "13-settings.png"))
        page.on("dialog", lambda d: d.accept())
        page.click('[data-act="clearData"]')
        page.wait_for_function("document.querySelector('#ws-name').textContent.indexOf('My workspace') !== -1", timeout=10000)
        check("delete all data resets the workspace", page.locator(".empty, .card").count() > 0)
        page.goto(BASE + "app.html#/products", wait_until="load")
        page.wait_for_selector('[data-act="openProductModal"]')
        page.click('[data-act="openProductModal"]')
        page.fill("#p-name", "Free plan test product")
        page.click('[data-act="createProduct"]')
        page.wait_for_timeout(600)
        check("free plan allows the first product", "Free plan test product" in page.inner_text("main"))
        page.goto(BASE + "app.html#/products", wait_until="load")
        page.click('[data-act="openProductModal"]')
        page.wait_for_selector("text=Free plan limit reached")
        check("free plan blocks the second product with an upgrade dialog", True)
        page.click('[data-act="closeModal"]')
        page.goto(BASE + "app.html#/materials", wait_until="load")
        page.click('[data-act="openMaterialModal"]')
        page.fill("#f-name", "Blank material test")
        page.click('[data-act="saveMaterial"]')
        page.wait_for_timeout(700)
        body = page.inner_text("main")
        check("material can start with no spec (all cells CHECK)", "Blank material test" in body and "Confirm remaining as None (14)" in body, body[:160])
        check("no-spec material is flagged, not treated as allergen free", "Spec date" in body)

        # ---------- 7. print audit report ----------
        page.goto(BASE + "app.html#/settings", wait_until="load")
        page.evaluate("AL.Store.clearAll()")
        page.goto(BASE + "app.html?sample=1#/products/prd_cookies", wait_until="load")
        page.wait_for_selector("text=Findings")
        page.evaluate("window.print = function(){ window.__printCalled = true; }")
        page.click('[data-act="printAudit"]')
        page.wait_for_timeout(300)
        printed = page.evaluate("window.__printCalled === true")
        report = page.inner_text("#print-area")
        check("print audit fills the report area", printed and "Allergen audit" in report, report[:120])
        pdf_path = os.path.join(QA, "audit-report.pdf")
        page.pdf(path=pdf_path, format="A4", landscape=True, print_background=True)
        size = os.path.getsize(pdf_path)
        check("audit report renders to a PDF", size > 8000, f"{size} bytes")

        # ---------- 8. legal pages ----------
        for name, needle in (("privacy.html", "never leave your browser"),
                             ("terms.html", "not legal advice"),
                             ("refund.html", "14 days"),
                             ("methodology.html", "roll-up")):
            page.goto(BASE + name, wait_until="load")
            body = page.inner_text("main")
            check(f"{name} renders", needle.lower() in body.lower(), body[:100])

        # the three legal pages link each other, and terms sends support to the Gumroad receipt
        # and says the early access form does not send anything by itself
        legal_links_ok = True
        for name in ("privacy.html", "terms.html", "refund.html"):
            page.goto(BASE + name, wait_until="load")
            hrefs = set(page.evaluate("Array.from(document.querySelectorAll('a[href]')).map(a => a.getAttribute('href'))"))
            if not ({"privacy.html", "terms.html", "refund.html"} - {name}).issubset(hrefs):
                legal_links_ok = False
        check("privacy, terms and refund pages link each other", legal_links_ok)
        page.goto(BASE + "terms.html", wait_until="load")
        terms_body = page.inner_text("main").lower()
        check("terms sends support to the receipt and says the early access form sends nothing by itself",
              "reply to your receipt email" in terms_body and "does not send them to us" in terms_body)

        # ---------- 8b. guides ----------
        GUIDE_SLUGS = [
            "allergen-matrix-template.html",
            "eu14-us9-allergens.html",
            "supplier-specification-sheet-fields.html",
            "may-contain-vs-contains.html",
            "recheck-supplier-allergen-declarations.html",
            "allergen-spreadsheet-limits.html",
            "supplier-allergen-change-notification.html",
            "shared-lines-cross-contact-records.html",
            "sesame-major-allergen.html",
            "pre-print-allergen-label-check.html",
            "co-packer-allergen-questionnaire.html",
            "allergen-audit-trail.html",
            "supplier-allergen-questionnaire-template.html",
            "allergen-declaration-template.html",
            "allergen-risk-assessment-template.html",
            "ingredient-substitution-allergen-checklist.html",
            "customer-allergen-questionnaire-answers.html",
        ]
        page.goto(BASE + "guides/index.html", wait_until="load")
        cards = page.locator("a.guide-card").count()
        check("guides index renders with seventeen guide cards", cards == 17, f"{cards} cards")
        check("every guide is linked from the guides index",
              all(page.locator(f'a.guide-card[href="{s}"]').count() == 1 for s in GUIDE_SLUGS))
        for slug in GUIDE_SLUGS:
            page.goto(BASE + "guides/" + slug, wait_until="load")
            body = page.inner_text("main")
            # guides in EN/ES/FR carry one h1 per language block (ES/FR hidden), so count the visible one
            h1s = page.locator("h1:visible").count()
            check(f"guide {slug} renders", h1s == 1 and "not legal advice" in body.lower() and len(body) > 2500,
                  f"h1={h1s}, chars={len(body)}")
            check(f"guide {slug} links back to the guides index",
                  page.locator('main a[href="index.html"]').count() >= 1)
            check(f"guide {slug} has a canonical URL",
                  page.locator('link[rel="canonical"]').count() == 1)

        # ---------- 8b2. comparison pages ----------
        COMPARE = [
            "compare/allergen-register-vs-spreadsheet.html",
            "compare/allergen-records-vs-spec-management-software.html",
        ]
        page.goto(BASE + "compare/index.html", wait_until="load")
        compare_body = page.inner_text("main")
        check("comparisons hub renders and links both pages",
              page.locator("h1").count() == 1 and "not legal advice" in compare_body.lower()
              and all(page.locator(f'a[href="{s.split("/", 1)[1]}"]').count() >= 1 for s in COMPARE),
              compare_body[:120])
        check("comparisons hub has a canonical URL and two cards",
              page.locator('link[rel="canonical"]').count() == 1 and page.locator("a.guide-card").count() == 2)
        guides_index = page
        guides_index.goto(BASE + "guides/index.html", wait_until="load")
        check("guides index links both comparison pages",
              all(guides_index.locator(f'a[href="../{s}"]').count() >= 1 for s in COMPARE))
        FORBIDDEN_CLAIMS = ("compliant", "guaranteed", "audit-proof", "certified")
        for slug in COMPARE:
            page.goto(BASE + slug, wait_until="load")
            body = page.inner_text("main")
            low = body.lower()
            check(f"comparison {slug} renders",
                  page.locator("h1").count() == 1 and "not legal advice" in low and len(body) > 2500,
                  f"chars={len(body)}")
            check(f"comparison {slug} has a canonical URL and links back to the hub",
                  page.locator('link[rel="canonical"]').count() == 1
                  and page.locator('main a[href="index.html"]').count() >= 1
                  and page.locator('main a[href="../guides/index.html"]').count() >= 1)
            found = [w for w in FORBIDDEN_CLAIMS if w in low]
            check(f"comparison {slug} makes no over-claim (compliant/guaranteed/audit-proof/certified)",
                  not found, str(found))
            check(f"comparison {slug} states the free limit and the Pro price honestly",
                  "10 materials and 1 product" in low and "$19" in low and "gumroad" in low)
        page.goto(BASE + COMPARE[0], wait_until="load")
        check("register-vs-spreadsheet page carries the side-by-side table with four statuses",
              page.locator("main table").count() == 1
              and "Contains" in page.inner_text("main table") and "Check" in page.inner_text("main table"))

        # ---------- 8c. help centre + template download ----------
        page.goto(BASE + "help.html", wait_until="load")
        page.evaluate("document.querySelectorAll('details').forEach(function (d) { d.open = true; })")
        help_body = page.inner_text("main")
        check("help centre renders with the FAQ", page.locator("details.faq").count() >= 10 and "not legal advice" in help_body.lower(),
              f"{page.locator('details.faq').count()} faq items")
        check("help centre states the real plan limits", "300 materials and 30 products" in help_body, "")
        page.goto(BASE + "guides/index.html", wait_until="load")
        check("guides index links the template download",
              page.locator('a[href="../assets/downloads/allergen-matrix-template-v1.xlsx"]').count() >= 1)
        tpl = os.path.join(SITE, "assets", "downloads", "allergen-matrix-template-v1.xlsx")
        tpl_ok, tpl_detail = False, "file missing"
        if os.path.exists(tpl):
            try:
                import openpyxl
                twb = openpyxl.load_workbook(tpl)
                sheets = twb.sheetnames
                reg = twb["Ingredient Register"]
                headers = [reg.cell(1, c).value for c in range(10, 25)]
                dv = [str(d.formula1) for d in reg.data_validations.dataValidation]
                log = twb["Declaration Log"]
                log_headers = [log.cell(1, c).value for c in range(1, 14)]
                log_dv = [str(d.formula1) for d in log.data_validations.dataValidation]
                log_formulas = [log.cell(r, 7).value for r in range(2, 62)]
                tpl_ok = (sheets == ["README", "Ingredient Register", "Product Mapping", "Product Roll-up", "Print Matrix", "Supplier Request", "Declaration Log"]
                          and len(headers) == 15 and "Cereals containing gluten (EU)" in headers and "Sesame" in headers
                          and headers.count("Crustaceans") == 1
                          and any("Contains" in d and "Unknown" in d for d in dv)
                          and log_headers[0] == "Declaration received" and log_headers[6] == "Next review date"
                          and log_headers[12] == "Register sync check"
                          and any("Superseded" in d for d in log_dv)
                          and all(isinstance(f, str) and f.startswith("=") for f in log_formulas))
                tpl_detail = f"{sheets}, {len(headers)} allergen columns"
            except Exception as exc:  # noqa: BLE001
                tpl_detail = repr(exc)
        check("downloaded template is the seven-sheet EU14+US9 workbook with the four-state dropdown and Declaration Log", tpl_ok, tpl_detail)

        # every internal link and asset on every public page resolves
        import urllib.request
        from urllib.parse import urljoin, urlparse
        PUBLIC = ["index.html", "app.html", "help.html", "privacy.html", "terms.html", "refund.html", "methodology.html",
                  "guides/index.html", "compare/index.html"] + ["guides/" + s for s in GUIDE_SLUGS] + COMPARE
        broken = []
        seen = set()
        for pg in PUBLIC:
            page.goto(BASE + pg, wait_until="load")
            hrefs = page.evaluate("Array.from(document.querySelectorAll('a[href], img[src], link[href], script[src]')).map(e => e.getAttribute('href') || e.getAttribute('src'))")
            for h in hrefs:
                if not h or h.startswith(("#", "data:", "mailto:", "javascript:")):
                    continue
                target = urljoin(BASE + pg, h).split("#", 1)[0]
                if not target.startswith(BASE):
                    continue  # canonical/OG URLs and other external links are not served locally
                if target in seen:
                    continue
                seen.add(target)
                try:
                    with urllib.request.urlopen(target, timeout=10) as resp:
                        if resp.status != 200:
                            broken.append(f"{pg} -> {h} ({resp.status})")
                except Exception as exc:  # noqa: BLE001
                    broken.append(f"{pg} -> {h} ({exc})")
        check("no broken internal links or assets across the site", not broken, "; ".join(broken[:6]))
        check("internal link check covered every public page", len(seen) >= 15, f"{len(seen)} targets checked")

        # sitemap.xml lists every public page and every URL has a file behind it
        import xml.etree.ElementTree as ET
        sm_path = os.path.join(SITE, "sitemap.xml")
        sm_ok, sm_detail = False, "missing sitemap.xml"
        if os.path.exists(sm_path):
            ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
            locs = [e.text for e in ET.parse(sm_path).getroot().findall("s:url/s:loc", ns)]
            prefix = "https://allergenledger.com/"
            rels = [l[len(prefix):] if l.startswith(prefix) else None for l in locs]
            missing_files = []
            for r in rels:
                if r is None:
                    missing_files.append(str(r))
                    continue
                f = os.path.join(SITE, "index.html") if r in ("", "guides/", "compare/") else os.path.join(SITE, r)
                if not os.path.exists(f):
                    missing_files.append(r)
            expected = {"", "app.html", "help.html", "methodology.html", "privacy.html", "terms.html", "guides/", "compare/"} | {"guides/" + s for s in GUIDE_SLUGS} | set(COMPARE)
            sm_ok = not missing_files and expected.issubset(set(rels))
            sm_detail = f"{len(locs)} urls, missing files: {missing_files}"
        check("sitemap.xml covers every page and every target exists", sm_ok, sm_detail)

        # ---------- 9. mobile ----------
        mob = ctx.new_page()
        mob.set_viewport_size({"width": 390, "height": 844})
        mob.goto(BASE + "index.html", wait_until="load")
        mob.screenshot(path=os.path.join(QA, "11-mobile-landing.png"))
        # quick check result on a phone: the long ES/FR save labels must wrap, not scroll sideways
        qc_overflow = []
        for lang in ("en", "es", "fr"):
            mob.goto(BASE + "index.html?lang=" + lang, wait_until="load")
            mob.click('[data-qc-example="cookie"]')
            mob.wait_for_selector('[data-qc-result]:not([hidden]) .qc-verdict', timeout=10000)
            qc_overflow.append((lang, mob.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")))
        check("mobile quick check result does not overflow horizontally (EN/ES/FR)", all(o <= 2 for _, o in qc_overflow),
              ", ".join("%s %dpx" % (l, o) for l, o in qc_overflow))
        mob.goto(BASE + "app.html?sample=1#/matrix", wait_until="load")
        mob.wait_for_selector("table.matrix")
        mob.screenshot(path=os.path.join(QA, "12-mobile-matrix.png"))
        overflow = mob.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check("mobile layout does not overflow horizontally", overflow <= 2, f"{overflow}px overflow")
        mob.goto(BASE + "guides/eu14-us9-allergens.html", wait_until="load")
        mob.screenshot(path=os.path.join(QA, "14-mobile-guide.png"))
        g_overflow = mob.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check("mobile guide page does not overflow horizontally", g_overflow <= 2, f"{g_overflow}px overflow")
        mob.close()

        real_errors = [e for e in console_errors if "favicon" not in e.lower()]
        check("no JavaScript errors on any page", not real_errors, "; ".join(real_errors[:4]))

        browser.close()
    httpd.shutdown()

    failed = [c for c in checks if not c["ok"]]
    summary = {"total": len(checks), "passed": len(checks) - len(failed), "failed": len(failed),
               "checks": checks}
    with open(os.path.join(QA, "verify-report.json"), "w") as fh:
        json.dump(summary, fh, indent=2)
    print(f"\n{summary['passed']}/{summary['total']} checks passed")
    for c in failed:
        print("  FAILED:", c["name"], "—", c["detail"])
    return 0 if not failed else 1


if __name__ == "__main__":
    try:
        sys.exit(run())
    except Exception:
        traceback.print_exc()
        sys.exit(2)
