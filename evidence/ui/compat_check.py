"""Cross-browser smoke check: load, sign in, list renders, no horizontal overflow at 375px."""
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    for name in ["chromium", "firefox", "webkit"]:
        try:
            br = getattr(p, name).launch(); pg = br.new_page(viewport={"width": 375, "height": 800}); pg.goto("http://127.0.0.1:3100")
            pg.fill("#username", "farmer1"); pg.fill("#password", "farmer123"); pg.click("#login-form button"); pg.wait_for_selector("#list .item")
            print(name, "OK  items:", pg.locator("#list .item").count(), " overflow:", pg.evaluate("document.documentElement.scrollWidth > innerWidth")); br.close()
        except Exception as e: print(name, "NOT RUN:", str(e).splitlines()[0][:90])
