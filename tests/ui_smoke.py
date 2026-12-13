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
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.goto(URL)
    page.locator("#egPlan").wait_for()

    assert page.locator(".sidebar").is_visible()
    assert page.locator(".hero-panel").is_visible()
    assert page.locator(".hero-visual").is_visible()
    assert page.locator(".metrics article").count() == 4
    assert page.locator(".summary-column").is_visible()
    assert page.locator("#heroKnowledge").is_visible()
    assert page.locator("#heroTemplate").is_visible()
    assert page.locator("#chooseKnowledgePath").count() == 1
    page.screenshot(path=str(PREVIEW), full_page=False)
    page.locator("#egMarket").click()
    assert page.locator("#region").input_value()=="广东省珠海市"
    assert page.locator("#onlyLocal").is_checked()
    page.locator("#engineClose").click()
    page.locator("#egZh").click()
    page.locator("#zhSearch").fill("RVV 3*1.5")
    page.locator("#zhRows tr input").first.fill("100")
    assert "606.00" in page.locator("#zhRows tr output").first.inner_text()
    page.locator('[data-zh-tab="sea"]').click()
    page.locator("#zhWeight").fill("1")
    page.locator("#zhVolume").fill("1")
    page.locator("#zhIsland").select_option(value="桂山岛")
    assert "257.40" in page.locator("#zhSeaTotal").inner_text()
    page.locator("#engineClose").click()
    page.locator("#egLabor").click()
    for k,v in dict(crew=2,days=3,daily=300,travel=200,margin=20,points=10).items():
        page.locator(f'#laborForm [name="{k}"]').fill(str(v))
    assert "2500" in page.locator("#laborResult").inner_text().replace(",","")
    page.locator('#laborForm [value="save"]').click()
    assert page.locator('#quoteRows input').count()==0
    page.locator("#egLabor").click()
    page.locator("#addLabor").click()
    assert page.locator('#quoteRows input[data-k="price"]').first.input_value()=="2500"

    page.locator("#egPlan").click()
    page.locator('#egForm input[name="points"]').fill("32")
    page.locator("#egForm button").click()
    assert page.locator("#egResult tbody tr").count() == 12
    assert not page.locator("#egResult .egpick").last.is_checked()
    assert "41.472 TB" in page.locator("#egResult").inner_text()
    page.locator("#engineClose").click()
    page.locator("#egPlan").click()
    page.locator(".eg-options summary").click()
    page.locator('[name="links"]').fill("3")
    page.locator('[name="fiberLength"]').fill("100")
    page.locator('[name="peak"]').fill("12")
    page.locator('[name="longest"]').fill("105")
    page.locator("#egForm button").click()
    assert "330 米" in page.locator("#egResult").inner_text()
    assert "超过 90 米" in page.locator("#egResult").inner_text()
    assert page.locator("#egResult .egpick:not(:checked)").count() >= 4
    page.locator("#engineClose").click()
    page.locator("#requirementInput").fill("室外监控，需立杆和光纤")
    page.locator("#egAudit").click()
    assert "预埋" in page.locator("#engineBody").inner_text()
    page.locator("#engineClose").click()
    page.locator("#egHistory").click()
    page.locator("#egUpload").wait_for()
    page.locator("#engineClose").click()
    assert page.evaluate("typeof ExcelJS.Workbook") == "function"

    # 固定 AI 响应，测试界面时不调用付费服务。
    page.route("**/api/health", lambda route: route.fulfill(json={"local": True, "keyConfigured": True}))
    page.route("**/api/sales",lambda route:route.fulfill(json={"version":1,"deals":[
        {"region":region,"date":"2025-10-15","mode":"inclusive","rate":3,"title":"测试",
         "items":[{"name":"摄像机","unit":"台","spec":"TEST-123","qty":1,"price":price}]}
        for region,price in [("珠海市香洲区",250),("中山市",999)]]}))
    page.route("**/api/ai/quote", lambda route: route.fulfill(json={
        "strategy": "ai-structured",
        "items": [{"name": "摄像机", "qty": 100, "unit":"台","spec":"TEST-123","price":0}, {"name": "待核实辅材", "qty": 0}],
    }))
    requirement = "小区视频监控系统报价清单（100点位，含20个高空摄像头）"
    page.locator("#requirementInput").fill(requirement)
    page.locator("#smartSplit").click()
    page.locator("#aiDialog[open]").wait_for(state="visible", timeout=10000)
    assert page.locator("#aiRows tr").count() == 2
    assert page.locator("#aiRows .ai-pick:checked").count() == 1
    assert "AI分阶段拆解" in page.locator("#aiSources").inner_text()
    assert not errors, f"Browser console errors: {errors}"
    assert "250.00" in page.locator(".ai-local").inner_text()
    assert not page.locator("[data-local-price]").is_checked()
    page.locator("[data-local-price]").check()
    page.locator("#applyAiItems").click()
    assert page.locator('#quoteRows input[data-k="price"]').last.input_value()=="250"
    page.locator("#egMarket").click()
    page.locator("#region").fill("杭州市")
    page.locator("#scope").select_option(label="运维服务")
    page.locator("#months").fill("12")
    page.locator("#onlyLocal").check()
    page.locator("#marketForm summary").click()
    page.locator("#marketForm .egpick").first.check()
    page.locator('[name="qty0"]').fill("3")
    page.locator('[name="price0"]').fill("100")
    assert "3600" in page.locator("#serviceTotal").inner_text().replace(",","")
    page.locator("#saveMarket").click()
    assert page.locator('#quoteRows input[data-k="qty"]').last.input_value()=="36"
    assert "杭州市" in page.locator("#egMarket").inner_text()
    page.locator("#egHistory").click()
    page.locator("#egUpload").wait_for()
    assert "仅参考同地区" in page.locator("#engineBody").inner_text()
    page.locator("#engineClose").click()
    assert not errors, errors
    browser.close()

print(f"UI smoke test passed; preview={PREVIEW}")
