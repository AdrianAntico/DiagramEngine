"""Capture native DiagramEngine SVG in a fixed source-coordinate image frame."""

from contextlib import ExitStack, contextmanager
import math
import os
from pathlib import Path
from time import monotonic

from . import Assets
from .preview import _browser, _document, _page


_CAPTURE_FRAME = """({native, worldWidth, worldHeight, width, height}) => {
    const host = document.querySelector("#native-engine");
    if (host.diagramEngine) host.diagramEngine.Open(native);
    else DiagramEngineRuntime.mount(host, native, {mode:"reader"});

    const exported = host.diagramEngine.Export("svg");
    const parsed = new DOMParser().parseFromString(exported, "image/svg+xml");
    const graphic = parsed.documentElement;
    if (graphic.localName !== "svg") throw Error("Native SVG could not be parsed.");
    graphic.querySelector("metadata")?.remove();
    graphic.setAttribute("viewBox", `0 0 ${worldWidth} ${worldHeight}`);
    graphic.setAttribute("width", width);
    graphic.setAttribute("height", height);
    document.querySelector("#capture").replaceChildren(document.importNode(graphic, true));
}"""


def _installed_channel():
    """Use a browser already installed on Windows before looking for Playwright Chromium."""
    if os.name == "nt":
        locations = [Path(value) for name in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")
                     if (value := os.environ.get(name))]
        for channel, suffix in (
            ("chrome", "Google/Chrome/Application/chrome.exe"),
            ("msedge", "Microsoft/Edge/Application/msedge.exe"),
        ):
            if any((location / suffix).is_file() for location in locations):
                return channel
    return None


def _frame(frame):
    if not isinstance(frame, dict) or set(frame) - {"width", "height", "native_units_per_pixel"}:
        raise ValueError("Provide width, height and optional native_units_per_pixel for the source frame")
    width, height = frame.get("width"), frame.get("height")
    if (type(width) is not int or type(height) is not int or
            not 1 <= width <= 4000 or not 1 <= height <= 4000 or width * height > 4_000_000):
        raise ValueError("Use a source frame of at most 4,000 pixels per side and four million pixels")
    scale = frame.get("native_units_per_pixel", 1)
    if type(scale) not in (int, float) or not 1 <= scale <= 10:
        raise ValueError("Use a finite native_units_per_pixel between 1 and 10")
    return {"width": width, "height": height}, scale


def _capture_page():
    return (
        """<!doctype html><html lang=en><meta charset=utf-8>
        <meta http-equiv="Content-Security-Policy" content="default-src 'none';
         script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;
         connect-src 'none'; base-uri 'none'">
        <title>DiagramEngine reconstruction rendering</title>
        <style>
        body { margin:0; overflow:hidden; }
        /* React Flow sets its own visibility on measured nodes. */
        #native-engine { position:fixed; inset:0; opacity:0; pointer-events:none; }
        #capture svg { display:block; }
        </style>"""
        + str(Assets()) + '<div id="native-engine" aria-hidden="true"></div><div id="capture"></div>'
    )


@contextmanager
def reconstruction_renderer(*, channel=None, timeout=15, interrupted=None):
    """Yield a callable mapping native diagrams and a source frame to exact-size PNG bytes.

    The browser, page and production runtime are initialized on demand once for
    the entire job. The diagram's native coordinates, background, typography,
    shape paths and marker rendering come from the ordinary SVG export.
    """
    if channel not in (None, "chrome", "msedge"):
        raise ValueError("Use chrome, msedge or an automatically discovered local browser")
    if type(timeout) not in (int, float) or not math.isfinite(timeout) or not 0 < timeout <= 120:
        raise ValueError("Reconstruction rendering timeout must be positive and at most 120 seconds")
    if interrupted is not None and not callable(interrupted):
        raise ValueError("interrupted must be a callable")
    deadline = monotonic() + timeout
    page = None

    def remaining():
        if interrupted is not None and interrupted():
            raise InterruptedError("Reconstruction rendering was canceled")
        seconds = deadline - monotonic()
        if seconds <= 0:
            raise TimeoutError("Reconstruction rendering reached its time budget")
        return max(1, int(seconds * 1000))

    with ExitStack() as stack:
        def render_candidate(document, frame):
            nonlocal page
            remaining()
            viewport, scale = _frame(frame)
            _, native = _document(document)
            from playwright.sync_api import Error as BrowserError

            if page is None:
                browser = stack.enter_context(_browser(channel or _installed_channel(), remaining()))
                page = stack.enter_context(_page(browser, viewport, remaining(), _capture_page()))
            try:
                if page.viewport_size != viewport:
                    page.set_viewport_size(viewport)
                remaining()
                page.evaluate(_CAPTURE_FRAME, {"native": native.decode("ascii"), **viewport,
                                               "worldWidth": viewport["width"] * scale,
                                               "worldHeight": viewport["height"] * scale})
                image = page.screenshot(animations="disabled", timeout=remaining())
            except BrowserError as error:
                raise RuntimeError("Native reconstruction capture failed: " + str(error)[:350]) from error
            remaining()
            return image

        yield render_candidate
