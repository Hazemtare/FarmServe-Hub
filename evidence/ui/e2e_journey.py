"""End-to-end browser run of J1-J3 (needs: pip install playwright && playwright install chromium; server on :3100)."""
from playwright.sync_api import sync_playwright
B = "http://127.0.0.1:3100"
with sync_playwright() as p:
    br = p.chromium.launch(); out = "evidence/ui/"
    # ---- farmer: J1 browse + J2 submit (invalid then valid)
    pg = br.new_page(viewport={"width": 1280, "height": 900}); errors = []
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.goto(B); pg.fill("#username", "farmer1"); pg.fill("#password", "farmer123"); pg.click("#login-form button")
    pg.wait_for_selector("#list .item"); n0 = pg.locator("#list .item").count(); print("J1 farmer1 sees", n0, "requests")
    pg.select_option("#f-status", "open"); pg.click("#filter-form button"); pg.wait_for_timeout(300)
    print("J1 filter status=open ->", pg.locator("#list .item").count(), "requests"); pg.screenshot(path=out + "01-j1-browse-desktop.png")
    pg.select_option("#f-status", ""); pg.click("#filter-form button")
    pg.fill("#n-field", "x"); pg.click("#new-form button"); pg.locator("#e-description", has_text="Description must").wait_for()
    print("J2 invalid submit shows errors:", pg.inner_text("#e-field"), "|", pg.inner_text("#e-description")); print("focus moved to:", pg.evaluate("document.activeElement.id")); pg.screenshot(path=out + "02-j2-validation-errors.png")
    pg.fill("#n-field", "East Orchard"); pg.select_option("#n-category", "sensor"); pg.select_option("#n-priority", "high")
    pg.fill("#n-description", "Humidity sensor H2 stopped reporting."); pg.fill("#n-contact", "farmer1@example.com"); pg.click("#new-form button")
    pg.locator("#notice", has_text="submitted").wait_for(); print("J2 notice:", pg.inner_text("#notice"))
    print("list now", pg.locator("#list .item").count()); pg.screenshot(path=out + "03-j2-submitted.png")
    # keyboard: tab reaches list item and Enter selects it
    pg.locator("#list .item").first.focus(); pg.keyboard.press("Enter"); print("keyboard select -> detail heading:", pg.inner_text("#detail-body dd >> nth=0"))
    pg.click("#logout")
    # ---- technician: J3 progress
    pg.fill("#username", "tech1"); pg.fill("#password", "tech123"); pg.click("#login-form button"); pg.wait_for_selector("#list .item")
    pg.fill("#f-q", "East Orchard"); pg.click("#filter-form button"); pg.wait_for_timeout(300); pg.locator("#list .item").first.click()
    for step in ["Assigned", "In progress"]:
        pg.click(f"#update-form button:has-text('Mark as {step}')"); pg.locator("#notice", has_text=step).wait_for(); print("J3:", pg.inner_text("#notice"))
    pg.click("#update-form button"); pg.locator("#e-resolution", has_text="required").wait_for(); print("J3 resolve w/o note ->", pg.inner_text("#e-resolution"))
    pg.fill("#u-res", "Replaced battery and re-paired sensor."); pg.click("#update-form button"); pg.locator("#notice", has_text="Resolved").wait_for()
    print("J3:", pg.inner_text("#notice")); pg.screenshot(path=out + "04-j3-resolved-desktop.png")
    # ---- narrow viewport + horizontal overflow check
    m = br.new_page(viewport={"width": 375, "height": 800}); m.goto(B); m.fill("#username", "farmer2"); m.fill("#password", "farmer456"); m.click("#login-form button"); m.wait_for_selector("#list .item")
    print("narrow: horizontal overflow =", m.evaluate("document.documentElement.scrollWidth > window.innerWidth")); m.screenshot(path=out + "05-narrow-375px.png", full_page=True)
    print("console errors:", errors); br.close()
