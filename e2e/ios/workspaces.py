"""Round-trip the owner workspace switch in Mobile Safari on a booted Apple simulator."""
import os
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.actions.action_builder import ActionBuilder
from selenium.webdriver.common.actions.pointer_input import PointerInput
from selenium.common.exceptions import TimeoutException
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
        try:
            wait.until(lambda d: d.execute_script("return location.hash") == "#" + path)
        except TimeoutException:
            browser.save_screenshot(str(screenshots / "failed-switch.png"))
            print("Driver URL:", browser.current_url)
            print("Page:", browser.execute_script("return [location.href, document.querySelector('h1')?.innerText, window.lastWorkspaceInput]"))
            raise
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

    def tap(link):
        browser.execute_script("""
            window.lastWorkspaceInput = [];
            for (const type of ['touchstart','touchend','click']) {
              window.addEventListener(type, e => window.lastWorkspaceInput.push([type,
                e.target.closest('a')?.href ?? e.target.tagName]), {once: true, capture: true});
            }
        """)
        touch = ActionBuilder(browser, mouse=PointerInput("touch", "finger"))
        touch.pointer_action.move_to(link)
        touch.pointer_action.pointer_down()
        touch.pointer_action.pause(0.08)
        touch.pointer_action.pointer_up()
        touch.perform()

    weekly = inspect("/weekly/manage", ".wk-owner")
    print("Safari session:", browser.capabilities, flush=True)
    browser.save_screenshot(str(screenshots / "weekly.png"))
    initial = weekly.rect
    for _ in range(2):
        tap(weekly.find_element(By.CSS_SELECTOR, 'a[href$="/tournaments"]'))
        tournaments = inspect("/tournaments", ".tournament-home h1")
        assert abs(tournaments.rect["x"] - initial["x"]) <= 2
        assert abs(tournaments.rect["y"] - initial["y"]) <= 2
        assert abs(tournaments.rect["width"] - initial["width"]) <= 2
        browser.save_screenshot(str(screenshots / "tournaments.png"))
        browser.execute_script("window.scrollTo(0, document.body.scrollHeight)")
        tap(tournaments.find_element(By.CSS_SELECTOR, 'a[href$="/weekly/manage"]'))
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
