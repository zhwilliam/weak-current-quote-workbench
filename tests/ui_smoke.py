from pathlib import Path
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
PREVIEW = ROOT / "ui-redesign-preview.png"
URL = "http://127.0.0.1:4173/"


with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        executable_path=r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    )
    page = browser.new_page(viewport={"width": 1680, "height": 1000}, device_scale_factor=1)
    errors = []
    page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)
    page.goto(URL)
    page.wait_for_load_state("networkidle")

    assert page.locator(".sidebar").is_visible()
    assert page.locator(".hero-panel").is_visible()
    assert page.locator(".hero-visual").is_visible()
    assert page.locator(".metrics article").count() == 4
    assert page.locator(".summary-column").is_visible()
    assert page.locator("#heroKnowledge").is_visible()
    assert page.locator("#heroTemplate").is_visible()
    assert page.locator("#chooseKnowledgePath").count() == 1
    page.screenshot(path=str(PREVIEW), full_page=False)

    requirement = "小区视频监控系统报价清单（100点位，含20个高空摄像头）"
    page.locator("#requirementInput").fill(requirement)
    page.locator("#smartSplit").click()
    page.locator("#aiDialog[open]").wait_for(state="visible", timeout=10000)
    assert page.locator("#aiRows tr").count() == 20
    assert "历史案例套用" in page.locator("#aiSources").inner_text()
    assert not errors, f"Browser console errors: {errors}"
    browser.close()

print(f"UI smoke test passed; preview={PREVIEW}")
