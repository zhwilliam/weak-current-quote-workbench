import json
import sys
import time
import uuid
from pathlib import Path

from playwright.sync_api import sync_playwright


cdp_url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:9226"
projects_file = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(r"D:\弱电报价工作台数据\业务数据\projects.json")
marker = f"关闭保存回归-{uuid.uuid4().hex[:8]}"

with sync_playwright() as playwright:
    browser = playwright.chromium.connect_over_cdp(cdp_url)
    deadline = time.time() + 20
    page = None
    while time.time() < deadline:
        pages = [p for context in browser.contexts for p in context.pages if p.url.startswith("http://127.0.0.1:")]
        if pages:
            page = pages[0]
            break
        time.sleep(0.2)
    assert page is not None, "没有找到安装版渲染页面"
    page.wait_for_load_state("networkidle")
    page.locator("#projectName").fill(marker)

    # Electron bridge 使用同步 IPC；fill 返回时 projects.json 必须已经落盘，不能再等 700ms。
    payload = json.loads(projects_file.read_text(encoding="utf-8"))
    assert any(project.get("projectName") == marker for project in payload.get("projects", [])), payload
    browser.close()

print(json.dumps({"installed_sync_save": True, "project": marker}, ensure_ascii=False))
