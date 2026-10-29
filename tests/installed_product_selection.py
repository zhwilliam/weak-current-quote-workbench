import sys
from playwright.sync_api import sync_playwright


url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173/"

with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    )
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.goto(url)
    page.wait_for_load_state("networkidle")

    before = page.locator("#quoteRows tr").count()
    before_qty = page.locator('#quoteRows input[data-k="qty"]').evaluate_all(
        "inputs => inputs.reduce((sum, input) => sum + Number(input.value || 0), 0)"
    )
    page.locator("#openLibrary").click()
    page.locator("#libraryDrawer:not(.hidden)").wait_for(state="visible", timeout=10000)
    page.locator("#libraryList [data-add]").first.wait_for(state="visible", timeout=10000)
    product_name = page.locator("#libraryList .library-item h4").first.inner_text()
    page.locator("#libraryList [data-add]").first.click()
    after_drawer_add = page.locator("#quoteRows tr").count()
    after_drawer_qty = page.locator('#quoteRows input[data-k="qty"]').evaluate_all(
        "inputs => inputs.reduce((sum, input) => sum + Number(input.value || 0), 0)"
    )
    assert after_drawer_qty == before_qty + 1, (before_qty, after_drawer_qty, product_name)
    assert "已加入" in page.locator("#libraryList [data-add]").first.inner_text()

    page.locator("#closeLibrary").click()
    page.get_by_role("button", name="产品资料库").click()
    page.locator("#libraryPageGrid [data-add]").first.wait_for(state="visible", timeout=10000)
    page.locator("#libraryPageGrid [data-add]").first.click()
    page.get_by_role("button", name="报价工作台").click()
    after_page_add = page.locator("#quoteRows tr").count()
    after_page_qty = page.locator('#quoteRows input[data-k="qty"]').evaluate_all(
        "inputs => inputs.reduce((sum, input) => sum + Number(input.value || 0), 0)"
    )
    assert after_page_qty == before_qty + 2, (before_qty, after_page_qty)

    page.locator("#openLibrary").click()
    page.locator("#librarySearch").fill("DS-2CD3T46WDV3-L")
    vendor_item = page.locator("#libraryList .library-item").filter(has_text="DS-2CD3T46WDV3-L").first
    vendor_item.wait_for(state="visible", timeout=10000)
    vendor_item.locator("[data-add]").click()
    after_vendor_add = page.locator("#quoteRows tr").count()
    after_vendor_qty = page.locator('#quoteRows input[data-k="qty"]').evaluate_all(
        "inputs => inputs.reduce((sum, input) => sum + Number(input.value || 0), 0)"
    )
    assert after_vendor_qty == before_qty + 3, (before_qty, after_vendor_qty)
    assert not errors, errors
    browser.close()

print(f"product selection passed: {product_name}; rows {before}->{after_drawer_add}->{after_page_add}->{after_vendor_add}; qty {before_qty}->{after_vendor_qty}")
