"""Render the installed SVG in an isolated headless browser for visual review."""

from hashlib import sha256
from importlib.resources import files
import json
from pathlib import Path

from . import Open, Render, _fail


_PREVIEW_URL = "https://diagramengine.invalid/preview"


def RenderPreview(document, output, *, width: int = 1440, height: int = 900,
                  minimum_label_size: float = 12, channel: str | None = None,
                  pdf: bool = False, timeout: float = 30):
    """Write an SVG, a fitted Chromium screenshot and a typed visual review.

    The path must name a new directory. Preview accepts one native page,
    including embedded raster artwork. It leaves the supplied page unchanged.
    Request pdf to publish the same SVG in a single vector PDF page.
    """
    if (type(width) is not int or type(height) is not int or
            not 160 <= width <= 2400 or not 160 <= height <= 2400):
        _fail("Preview width and height must be whole pixels between 160 and 2400")
    if (type(minimum_label_size) not in (int, float) or
            not 4 <= minimum_label_size <= 40):
        _fail("Minimum label size must be between 4 and 40 pixels")
    if channel not in (None, "chrome", "msedge"):
        _fail("Preview channel must be chrome, msedge or None for installed Playwright Chromium")
    if type(pdf) is not bool:
        _fail("Preview pdf must be boolean")
    if type(timeout) not in (int, float) or not 0 < timeout <= 120:
        _fail("Preview timeout must be positive and at most 120 seconds")
    try:
        destination = Path(output)
    except TypeError:
        _fail("Preview output must be a directory path")
    if destination.exists() or destination.is_symlink() or not destination.parent.is_dir():
        _fail("Preview needs a new output directory under an existing parent")

    value = Open(document)
    if value["format"] != "DiagramEngine":
        _fail("Preview one native diagram page at a time")
    if len(value["nodes"]) > 2500 or len(value["edges"]) > 5000:
        _fail("Preview supports up to 2500 nodes and 5000 connections. Preview an individual section.")
    if any(node["ImageParams"]["src"] and not node["ImageParams"]["src"].startswith("data:")
           for node in value["nodes"]):
        _fail("Preview requires embedded images. Supply validated inline raster artwork.")
    native = json.dumps(value, sort_keys=True, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
    if len(native) > 24 * 1024 * 1024:
        _fail("Preview native data exceeds 24 MiB. Preview an individual section.")

    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError:
        _fail("Install diagramengine[preview] and Playwright Chromium, or use an installed Chrome or Edge channel")

    policy = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
              "img-src data:; worker-src blob:; connect-src 'none'; base-uri 'none'")
    content = ("<!doctype html><html lang=en><meta charset=utf-8>"
               f'<meta http-equiv="Content-Security-Policy" content="{policy}">'
               "<title>DiagramEngine preview</title><body>"
               + str(Render(value, mode="reader")) + "</body></html>")
    measure = files(__package__).joinpath("assets/preview.js").read_text(encoding="utf-8")
    try:
        with sync_playwright() as driver:
            browser = driver.chromium.launch(channel=channel, headless=True, timeout=timeout * 1000)
            try:
                context = browser.new_context(viewport={"width": width, "height": height},
                                              device_scale_factor=1, service_workers="block")
                context.set_default_timeout(timeout * 1000)
                context.route("**/*", lambda route: route.fulfill(status=200, content_type="text/html; charset=utf-8",
                                                                 body=content)
                              if route.request.is_navigation_request() and route.request.url == _PREVIEW_URL
                              else route.abort())
                page = context.new_page()
                page.goto(_PREVIEW_URL, wait_until="load")
                page.wait_for_function("Boolean(document.querySelector('[data-de-mount]')?.diagramEngine)")
                rendered = page.evaluate(measure, minimum_label_size)
                png = page.screenshot(animations="disabled")
                paper = None
                if pdf:
                    page.emulate_media(media="screen")
                    paper = page.pdf(width=f"{width}px", height=f"{height}px", print_background=True)
                renderer = browser.version
            finally:
                browser.close()
    except Error as error:
        message = next((line.strip() for line in str(error).splitlines() if line.strip()), "")
        _fail("Headless preview failed: " + message[:500])

    svg = rendered.pop("svg").encode("utf-8")
    report = {
        "format": "DiagramEnginePreview", "version": 1, "id": value["id"],
        "nativeSha256": sha256(native.encode("ascii")).hexdigest(),
        "browser": renderer, "frame": {"width": width, "height": height},
        "minimumLabelPx": minimum_label_size, **rendered,
        "artifacts": {
            "svg": {"path": "diagram.svg", "sha256": sha256(svg).hexdigest()},
            "png": {"path": "preview.png", "sha256": sha256(png).hexdigest()},
            "report": {"path": "review.json"},
        },
    }
    artifacts = {
        "diagram.svg": svg,
        "preview.png": png,
    }
    if paper is not None:
        artifacts["diagram.pdf"] = paper
        report["artifacts"]["pdf"] = {"path": "diagram.pdf", "sha256": sha256(paper).hexdigest()}
    artifacts["review.json"] = (json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode("utf-8")
    try:
        destination.mkdir()
    except FileExistsError:
        _fail("Preview output already exists")
    written = []
    try:
        for name, data in artifacts.items():
            path = destination / name
            with path.open("xb") as output_file:
                written.append(path)
                output_file.write(data)
    except OSError:
        for path in written:
            path.unlink()
        destination.rmdir()
        raise
    return report
