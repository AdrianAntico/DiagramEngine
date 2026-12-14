"""Render actual readers. Requires Playwright Chromium and Node.js 18+."""
from pathlib import Path
import argparse
import subprocess
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def render(target, motion_only):
    target.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as work, sync_playwright() as pw:
        base = Path(work)
        def run(name, *args):
            subprocess.run([sys.executable, str(Path(__file__).with_name(name + ".py").resolve()),
                            *args], cwd=base, check=True)
        for key in ("pump-transfer","rack-drive","inspection-cell","damped-oscillator"):
            run(key+"-motion", work)
            (base / (key+".html")).rename(base / (key+"-reader.html"))
        if not motion_only:
            run("fieldwork", work)
            run("professional-gallery", work, "--reader-only")
            for scene in ("ls1", "fourbar", "single"):
                run("scene3d-" + scene, scene + ".scene3d.json", "--compile")
        browser = pw.chromium.launch()
        for path in sorted(base.glob("*.html")):
            page = browser.new_page(viewport={"width": 1440, "height": 830}, offline=True)
            errors = []
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.goto(path.as_uri())
            if path.stem.endswith("-reader"):
                page.locator(".react-flow__node").first.wait_for(state="visible")
                page.wait_for_function("!!document.querySelector('[data-de-mount]').diagramEngine?.Fit")
                page.evaluate("document.querySelector('[data-de-mount]').diagramEngine.Fit()")
                page.wait_for_timeout(1000)
                # Only capture the diagram canvas. Keep the reader controls in live views.
                canvas = page.locator(".react-flow").first
            else:
                page.locator("canvas").first.wait_for(state="visible")
                page.wait_for_timeout(1500)
                canvas = page
            if errors:
                raise RuntimeError((path.name, errors))
            canvas.screenshot(path=target / (path.stem.removesuffix("-reader") + ".png"))
            page.close()
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--motion-only", action="store_true")
    args = parser.parse_args()
    render(args.output.resolve(), args.motion_only)
