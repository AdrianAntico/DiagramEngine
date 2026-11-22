"""Bounded production visual feedback for the local Studio agent."""

import argparse
import base64
from dataclasses import dataclass
from hashlib import sha256
from importlib.resources import files
from io import BytesIO
import json
from pathlib import Path
from time import monotonic

from . import Open, _id, _key
from .preview import _browser, _document, _page
from .reconstruction_render import _capture_page, _installed_channel
from .vision import _bounded, _decode


_MAX_REQUEST_BYTES = 24 * 1024 * 1024
_MAX_IMAGE_BYTES = 512 * 1024
_REQUEST_FIELDS = {"document", "page", "node_ids", "edge_ids", "crop",
                   "width", "height", "channel", "timeout"}
_MEASURE_WIDTH, _MEASURE_HEIGHT = 900, 600

_CAPTURE = """request => {
    setTimeout(async () => {
        try {
            const host = document.querySelector("#native-engine");
            DiagramEngineRuntime.mount(host, request.native, {mode: "reader"});
            let graphic, quality = null;
            if (request.review) {
                host.setAttribute("data-de-mount", "");
                const result = await (__PREVIEW_MEASUREMENT__)(request.review);
                graphic = document.body.querySelector(":scope > svg");
                const {text, renderedRoutes: routes} = result;
                quality = {
                    scope: "full-page-fit",
                    labels: text.labels, clipped_labels: text.clipped, covered_labels: text.covered,
                    small_labels: text.small, smallest_label_pixels: text.smallestPx,
                    caption_route_conflicts: text.captionRouteConflicts,
                    unassessed_clips: text.unassessedClips, occlusion_search_complete: text.occlusionSearchComplete,
                    caption_route_search_complete: text.captionRouteSearchComplete,
                    crossing_pairs: routes.crossingPairCount, crossing_search_complete: routes.crossingSearchComplete,
                    routes_assessed: routes.assessed, routes_unsupported: routes.unsupported, routes: routes.total,
                };
            } else {
                const svg = host.diagramEngine.Export("svg");
                const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
                graphic = document.importNode(parsed.documentElement, true);
                if (graphic.localName !== "svg") throw Error("Native export did not produce SVG.");
                host.diagramEngine.Destroy();
                document.body.replaceChildren(graphic);
                await Promise.all([...new Set([...graphic.querySelectorAll("image")].map(image => image.href.baseVal))]
                    .map(async href => {
                        const image = new Image();
                        image.src = href;
                        await image.decode();
                    }));
                await document.fonts.ready;
            }
            graphic.querySelector("metadata")?.remove();

            const native = graphic.viewBox.baseVal;
            const documentViewBox = [native.x, native.y, native.width, native.height];
            let viewBox = request.crop ?? documentViewBox;
            if (request.nodeIds.length || request.edgeIds.length) {
                const selected = [];
                const inverse = graphic.getCTM().inverse();
                for (const [attribute, ids] of [["data-node-id", request.nodeIds],
                        ["data-edge-id", request.edgeIds], ["data-edge-label-id", request.edgeIds]]) {
                    const wanted = new Set(ids.map(id => JSON.stringify(id)));
                    for (const element of graphic.querySelectorAll("[" + attribute + "]")) {
                        if (!wanted.has(element.getAttribute(attribute))) continue;
                        const {x, y, width, height} = element.getBBox();
                        const local = inverse.multiply(element.getCTM());
                        for (const point of [[x, y], [x + width, y], [x, y + height], [x + width, y + height]]) {
                            selected.push(new DOMPoint(...point).matrixTransform(local));
                        }
                    }
                }
                if (!selected.length) throw Error("Native export did not render the requested selection.");
                const xs = selected.map(point => point.x), ys = selected.map(point => point.y);
                const [x, y, w, h] = documentViewBox;
                const left = Math.max(x, Math.min(...xs) - 40), right = Math.min(x + w, Math.max(...xs) + 40);
                const top = Math.max(y, Math.min(...ys) - 40), bottom = Math.min(y + h, Math.max(...ys) + 40);
                viewBox = [left, top, right - left, bottom - top];
            }
            if (!viewBox.every(Number.isFinite) || viewBox[2] <= 0 || viewBox[3] <= 0) {
                throw Error("Native visual frame has invalid bounds.");
            }
            if (viewBox !== documentViewBox) {
                // A viewport fitted with letterboxing alone may paint content beyond the source crop.
                const markup = tag => document.createElementNS(graphic.namespaceURI, tag);
                const [x, y, width, height] = viewBox;
                const defs = markup("defs"), clip = markup("clipPath"), rect = markup("rect"), group = markup("g");
                clip.id = "studio-visual-" + crypto.randomUUID();
                for (const [name, value] of Object.entries({x, y, width, height})) rect.setAttribute(name, value);
                clip.append(rect);
                defs.append(clip);
                for (const child of [...graphic.children]) {
                    if (!["title", "desc", "defs"].includes(child.localName)) group.append(child);
                }
                group.setAttribute("clip-path", "url(#" + clip.id + ")");
                graphic.append(defs, group);
            }
            graphic.setAttribute("viewBox", viewBox.join(" "));
            if (graphic.viewBox.baseVal.width <= 0 || graphic.viewBox.baseVal.height <= 0) {
                throw Error("Native visual frame is smaller than the browser can represent.");
            }
            graphic.setAttribute("preserveAspectRatio", "xMidYMid meet");
            Object.assign(graphic.style, {display: "block", width: "100vw", height: "100vh"});
            document.body.style.margin = "0";
            document.body.style.overflow = "hidden";
            window.studioVisualResult = {view_box: viewBox, document_view_box: documentViewBox, quality};
        } catch (error) {
            window.studioVisualResult = {error: String(error.message ?? error).slice(0, 350)};
        }
    }, 0);
}"""


@dataclass(frozen=True)
class VisualCapture:
    image: bytes
    receipt: dict


def _selected_ids(ids, name):
    if not isinstance(ids, (list, tuple)) or len(ids) > 64:
        raise ValueError(f"{name} must contain up to 64 native identities")
    for identifier in ids:
        _id(identifier)
    if len({_key(identifier) for identifier in ids}) != len(ids):
        raise ValueError(f"{name} must contain distinct typed identities")
    return list(ids)


def _page_value(document, page):
    if page is not None:
        _id(page)
    if type(document) is not dict:
        raise ValueError("Supply a native DiagramEngine diagram or document object")
    if document.get("format") == "DiagramEngineDocument":
        pages = Open(document)["pages"]
    else:
        pages = [document]
    if page is None:
        return pages[0], 0, len(pages)
    for index, value in enumerate(pages):
        if "id" in value and _key(value["id"]) == _key(page):
            return value, index, len(pages)
    raise ValueError("Requested typed page identity does not exist")


def _selection(value, node_ids, edge_ids):
    nodes = {_key(node["id"]): node for node in value["nodes"]}
    edges = {_key(edge["id"]) for edge in value["edges"]}
    if any(_key(key) not in nodes for key in node_ids) or any(_key(key) not in edges for key in edge_ids):
        raise ValueError("Requested typed selection identity does not exist on this page")
    selected = {_key(key) for key in node_ids}
    children = {}
    for key, node in nodes.items():
        parent = node["NodeParams"]["parent"]
        if parent is not None:
            children.setdefault(_key(parent), []).append(key)
    pending = list(selected)
    while pending:
        for child in children.get(pending.pop(), ()):
            if child not in selected:
                selected.add(child)
                pending.append(child)
    return [nodes[key]["id"] for key in nodes if key in selected]


def _review(value):
    # The native preview's measured quality review is more expensive than SVG
    # export. Larger pages still receive their render and structural receipt.
    if len(value["nodes"]) > 180 or len(value["edges"]) > 360:
        return None
    return {
        "minimum": 12,
        "nodeLabels": [(n["id"], n["label"]) for n in value["nodes"] if n["label"]],
        "edgeLabels": [(e["id"], e["label"]) for e in value["edges"] if e["label"]],
        "edges": [{field: e[field] for field in ("id", "source", "target")} for e in value["edges"]],
        "parents": [(n["id"], n["NodeParams"]["parent"]) for n in value["nodes"]],
        "groups": [n["id"] for n in value["nodes"] if n["NodeParams"]["shape"] == "group"],
    }


def _wait_for_capture(page, remaining):
    from playwright.sync_api import TimeoutError as BrowserTimeout

    while True:
        try:
            page.wait_for_function("window.studioVisualResult", timeout=min(remaining(), 300))
            break
        except BrowserTimeout:
            continue
    remaining()
    result = page.evaluate("window.studioVisualResult")
    if "error" in result:
        raise RuntimeError("Native visual capture failed: " + result["error"])
    return result


def _bounded_screenshot(page, frame, remaining):
    for attempt in range(3):
        image = page.screenshot(animations="disabled", timeout=remaining())
        remaining()
        if len(image) <= _MAX_IMAGE_BYTES:
            return image, frame
        if attempt == 2:
            break
        scale = min(.8, .85 * (_MAX_IMAGE_BYTES / len(image)) ** .5)
        frame = {key: max(1, int(value * scale)) for key, value in frame.items()}
        page.set_viewport_size(frame)
    raise ValueError("Native visual capture exceeded 512 KiB after downsampling")


def capture_visual(document, *, page=None, node_ids=(), edge_ids=(), crop=None,
                   width=900, height=600, channel=None, timeout=15, interrupted=None):
    """Capture the installed native SVG, without touching the open Studio document.

    Page and selection use typed native IDs. A group includes its descendants.
    A selection includes nearby context within its fitted frame. A crop fixes
    the frame to source coordinates (x, y, width, height), independently of the
    document's natural fit. Width/height are maximum output pixels. The receipt
    records the actual frame and actual output pixels if downsampling was needed.
    """
    if (type(width) is not int or type(height) is not int or
            not 64 <= width <= _MEASURE_WIDTH or not 64 <= height <= _MEASURE_HEIGHT):
        raise ValueError("Use integer visual dimensions of 64–900 by 64–600 pixels")
    if channel not in (None, "chrome", "msedge"):
        raise ValueError("Use chrome, msedge or an automatically discovered local browser")
    if type(timeout) not in (int, float) or not 0 < timeout <= 30:
        raise ValueError("Visual capture timeout must be positive and at most 30 seconds")
    if interrupted is not None and not callable(interrupted):
        raise ValueError("interrupted must be a callable")
    deadline = monotonic() + timeout

    def remaining():
        if interrupted is not None and interrupted():
            raise InterruptedError("Studio visual capture was canceled")
        budget = deadline - monotonic()
        if budget <= 0:
            raise TimeoutError("Studio visual capture reached its time budget")
        return max(1, int(budget * 1000))

    remaining()
    node_ids, edge_ids = _selected_ids(node_ids, "node_ids"), _selected_ids(edge_ids, "edge_ids")
    if crop is not None:
        if (not isinstance(crop, (list, tuple)) or len(crop) != 4 or
                any(type(v) not in (int, float) or not -1e9 <= v <= 1e9 for v in crop) or
                not 0 < crop[2] or not 0 < crop[3]):
            raise ValueError("Use a finite source crop [x, y, width, height] with positive extents")
        if node_ids or edge_ids:
            raise ValueError("Choose either a source crop or typed selection")
    candidate, page_index, page_count = _page_value(document, page)
    value, native = _document(candidate)
    selected = _selection(value, node_ids, edge_ids) if node_ids or edge_ids else []
    frame = {"width": width, "height": height}
    review = _review(value)
    measurement = files(__package__).joinpath("assets/preview.js").read_text(encoding="utf-8") if review else "null"
    request = {"native": native.decode("ascii"), "crop": crop, "nodeIds": selected,
               "edgeIds": edge_ids, "review": review}
    with _browser(channel or _installed_channel(), remaining()) as browser:
        with _page(browser, frame, remaining(), _capture_page()) as tab:
            remaining()
            tab.evaluate(_CAPTURE.replace("__PREVIEW_MEASUREMENT__", measurement), request)
            result = _wait_for_capture(tab, remaining)
            image, pixels = _bounded_screenshot(tab, frame, remaining)
        browser_version = browser.version
    remaining()
    return VisualCapture(image, {
        "format": "DiagramEngineStudioVisual", "version": 1,
        "scope": "crop" if crop is not None else "selection" if node_ids or edge_ids else "page",
        "page": value["id"], "page_index": page_index, "page_count": page_count,
        "nodes": len(value["nodes"]), "edges": len(value["edges"]),
        "node_ids": node_ids, "edge_ids": edge_ids, "selected_node_count": len(selected),
        "native_sha256": sha256(native).hexdigest(), "image_sha256": sha256(image).hexdigest(),
        "image_bytes": len(image), "requested_pixels": frame, "pixels": pixels,
        "browser": browser_version, **result,
    })


def compare_visual(before, after):
    """Measure pixel differences only between matching rendered source frames."""
    first, second = before.receipt, after.receipt
    if (first["view_box"] != second["view_box"] or first["pixels"] != second["pixels"] or
            _key(first["page"]) != _key(second["page"]) or first["browser"] != second["browser"]):
        raise ValueError("Visual comparison needs the same typed page, source frame, output pixels and browser")
    from PIL import Image, ImageChops

    with Image.open(BytesIO(before.image)) as source, Image.open(BytesIO(after.image)) as target:
        difference = ImageChops.difference(source.convert("RGB"), target.convert("RGB"))
    red, green, blue = difference.split()
    count = difference.width * difference.height
    changed = count - ImageChops.lighter(ImageChops.lighter(red, green), blue).histogram()[0]
    absolute = sum((index % 256) * frequency for index, frequency in enumerate(difference.histogram()))
    return {"changed_pixels": changed, "compared_pixels": count,
            "changed_fraction": changed / count, "mean_channel_difference": absolute / (count * 3)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--cancel-file")
    args = parser.parse_args()
    interrupted = Path(args.cancel_file).exists if args.cancel_file else None
    try:
        if interrupted is not None and interrupted():
            raise InterruptedError("Studio visual capture was canceled")
        output = Path(args.output)
        if output.exists() or output.is_symlink() or not output.parent.is_dir():
            raise ValueError("Visual capture needs a new output file in an existing directory")
        request = _decode(_bounded(args.input, _MAX_REQUEST_BYTES))
        if type(request) is not dict or "document" not in request or set(request) - _REQUEST_FIELDS:
            raise ValueError("Expected a native document and known visual capture options")
        capture = capture_visual(**request, interrupted=interrupted)
        result = {"image": base64.b64encode(capture.image).decode("ascii"), "receipt": capture.receipt}
        data = json.dumps(result, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
        if interrupted is not None and interrupted():
            raise InterruptedError("Studio visual capture was canceled")
        with output.open("x", encoding="utf-8") as stream:
            stream.write(data)
    except (KeyError, ValueError, OSError, TypeError, RuntimeError, RecursionError) as error:
        parser.exit(1, f"Studio visual capture failed: {error}\n")


if __name__ == "__main__":
    main()
