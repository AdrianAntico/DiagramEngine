"""Exercise section navigation in a standalone publication produced by the installed package."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def verify(html, evidence):
    original = json.loads(html.with_suffix(".diagram.json").read_text(encoding="utf8"))
    overview = original["pages"][0]
    targets = overview["metadata"]["publicationDetails"]
    assert len(targets) >= 2
    assert targets[0]["page"] != targets[1]["page"]
    evidence.mkdir()
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        tab = browser.new_page(viewport={"width": 1080, "height": 760})
        tab.set_default_timeout(6000)
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.goto(html.resolve().as_uri())
        nav = tab.get_by_role("navigation", name="Diagram document")
        open_section = nav.get_by_role("button", name="Open selected section")
        back = nav.get_by_role("button", name="Back to overview")
        page_selector = nav.get_by_role("combobox")
        expect(open_section).to_be_disabled()
        for target, width in zip(targets, (1080, 390)):
            tab.set_viewport_size({"width": width, "height": 760})
            tab.get_by_role("button", name="Fit", exact=True).click()
            identity = json.dumps(target["node"])
            shape = tab.locator(".react-flow__node").filter(
                has=tab.locator(f"[data-de-node={json.dumps(identity)}]")
            )
            shape.press("Enter")
            expect(open_section).to_be_enabled()
            open_section.press("Enter")
            expect(back).to_be_visible()
            expect(page_selector).to_be_focused()
            at = tab.evaluate("document.querySelector('[data-de-page]').diagramEngine.Save().id")
            assert at == target["page"]
            tab.wait_for_function("""() => {
              const canvas = document.querySelector('.de-canvas').getBoundingClientRect();
              const nodes = document.querySelectorAll('.react-flow__node');
              return nodes.length && [...nodes].every(node => {
                const box = node.getBoundingClientRect();
                return box.left >= canvas.left && box.right <= canvas.right
                  && box.top >= canvas.top && box.bottom <= canvas.bottom;
              });
            }""")
            assert not tab.evaluate("document.documentElement.scrollWidth > innerWidth")
            tab.screenshot(path=evidence / f"detail-{width}.png")
            back.press("Enter")
            expect(open_section).to_be_disabled()
        page_selector.select_option(index=len(original["pages"])-1)
        expect(open_section).to_be_hidden()
        expect(back).to_be_hidden()
        with tab.expect_download() as saved:
            nav.get_by_role("button", name="Save document").press("Enter")
        saved.value.save_as(evidence / "reader-reopened.json")
        assert json.loads((evidence / "reader-reopened.json").read_text(encoding="utf8")) == original
        assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("html", type=Path)
    parser.add_argument("evidence", type=Path)
    args = parser.parse_args()
    verify(args.html, args.evidence)
    print("Keyboard section navigation on desktop and phone, exact document save and appendix")
