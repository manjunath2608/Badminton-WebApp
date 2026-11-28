"""Round-trip the owner workspace switch in Mobile Safari on a booted Apple simulator."""
import os
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

options = webdriver.SafariOptions()
options.set_capability("platformName", "iOS")
options.set_capability("safari:useSimulator", True)
options.set_capability("safari:deviceUDID", os.environ["SIMULATOR_UDID"])
screenshots = Path("ios-screenshots")
screenshots.mkdir(exist_ok=True)

with webdriver.Safari(options=options) as browser:
    wait = WebDriverWait(browser, 60)
    browser.get("http://127.0.0.1:4179/#/weekly/manage")

    def inspect(path, selector):
        wait.until(lambda d: d.current_url.endswith("#" + path))
        wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, selector))
        nav = browser.find_element(By.CSS_SELECTOR, 'nav[aria-label="Club workspaces"]')
        links = nav.find_elements(By.TAG_NAME, "a")
        assert len(links) == 2
        for link in links:
            assert link.size["height"] >= 44
            assert link.size["width"] >= 44
            assert browser.execute_script("""
                const r = arguments[0].getBoundingClientRect();
                return r.left >= 0 && r.right <= innerWidth && r.top >= 0 &&
                  arguments[0].contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
            """, link), "Workspace link is clipped or covered"
        active = nav.find_element(By.CSS_SELECTOR, '[aria-current="page"]')
        assert active.get_attribute("href").endswith("#" + path)
        return nav

    weekly = inspect("/weekly/manage", ".wk-owner")
    browser.save_screenshot(str(screenshots / "weekly.png"))
    initial = weekly.rect
    for _ in range(2):
        weekly.find_element(By.CSS_SELECTOR, 'a[href$="/tournaments"]').click()
        tournaments = inspect("/tournaments", ".tournament-home h1")
        assert abs(tournaments.rect["x"] - initial["x"]) <= 2
        assert abs(tournaments.rect["y"] - initial["y"]) <= 2
        assert abs(tournaments.rect["width"] - initial["width"]) <= 2
        browser.save_screenshot(str(screenshots / "tournaments.png"))
        browser.execute_script("window.scrollTo(0, document.body.scrollHeight)")
        tournaments.find_element(By.CSS_SELECTOR, 'a[href$="/weekly/manage"]').click()
        weekly = inspect("/weekly/manage", ".wk-owner")
        assert browser.execute_script("return scrollY") <= 1
    browser.back()
    inspect("/tournaments", ".tournament-home h1")
    browser.forward()
    inspect("/weekly/manage", ".wk-owner")
    browser.get("http://127.0.0.1:4179/#/weekly")
    wait.until(lambda d: d.find_elements(By.CSS_SELECTOR, ".wk-masthead"))
    assert not browser.find_elements(By.CSS_SELECTOR, ".workspace-nav")
    print("Mobile Safari passed both workspace links, back/forward and read-only group access.")
