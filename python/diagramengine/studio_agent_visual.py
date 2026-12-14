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
from .motion import _motion_html
from .preview import _browser, _document, _page
from .reconstruction_render import _capture_page, _installed_channel
from .vision import _bounded, _decode


_MAX_REQUEST_BYTES = 24 * 1024 * 1024
_MAX_IMAGE_BYTES = 512 * 1024
_REQUEST_FIELDS = {"document", "page", "node_ids", "edge_ids", "crop",
                   "width", "height", "channel", "timeout", "motion_time"}
_MEASURE_WIDTH, _MEASURE_HEIGHT = 900, 600

_DIAGNOSTICS = """(report, graphic) => {
    const frame = graphic.viewBox.baseVal;
    const intoDiagram = graphic.getScreenCTM().inverse();
    const round = value => Number(value.toFixed(3));
    const region = (left, top, right, bottom, padding) => {
        const x = Math.max(frame.x, left - padding), y = Math.max(frame.y, top - padding);
        const width = Math.min(frame.x + frame.width, right + padding) - x;
        const height = Math.min(frame.y + frame.height, bottom + padding) - y;
        const crop = [x, y, width, height].map(round);
        return crop.every(Number.isFinite) && crop[2] > 0 && crop[3] > 0 ? crop : null;
    };
    const issuePriority = {
        "covered-text": 8, "clipped-text": 7, "interfering-connector": 6,
        "low-contrast-text": 5, "group-overlap": 5, "route-crossing": 4, "distant-caption": 3,
        "split-word": 2, "small-text": 1,
    };
    const findings = report.findings.map(finding => {
        const {left, top, right, bottom} = finding.bounds;
        const points = [[left, top], [right, top], [left, bottom], [right, bottom]]
            .map(([x, y]) => new DOMPoint(x, y).matrixTransform(intoDiagram));
        const xs = points.map(point => point.x), ys = points.map(point => point.y);
        return {
            kind: finding.kind, id: finding.id, role: finding.role, text: finding.text.slice(0, 80),
            issues: finding.issues, label_px: finding.sizePx,
            crop: region(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 32),
            ...(finding.contrastRatio == null ? {} : {contrast_ratio: finding.contrastRatio}),
            ...(finding.occluder ? {covering: finding.occluder} : {}),
            ...(finding.interferingConnectors ? {
                interfering: finding.interferingConnectors.slice(0, 3),
                interfering_omitted: (finding.interferingConnectorsOmitted ?? 0)
                    + Math.max(0, finding.interferingConnectors.length - 3),
            } : {}),
        };
    });
    for (const crossing of report.renderedRoutes.crossingPairs) {
        const point = crossing.points[0];
        if (!point) continue;
        findings.push({kind: "route", ids: crossing.ids, issues: ["route-crossing"],
            crop: region(point.x, point.y, point.x, point.y, 60)});
    }
    for (const overlap of report.groupFrames.overlaps) {
        findings.push({kind: "group", ids: overlap.ids, issues: ["group-overlap"],
            overlap_px: [overlap.widthPx, overlap.heightPx], crop: null});
    }
    const importance = finding => Math.max(0, ...finding.issues.map(issue => issuePriority[issue] ?? 0));
    findings.sort((first, second) => importance(second) - importance(first));
    return {
        findings: findings.slice(0, 20),
        omitted: report.findingsOmitted + report.renderedRoutes.crossingPairsOmitted
            + Math.max(0, report.groupFrames.overlapPairs - report.groupFrames.overlaps.length)
            + Math.max(0, findings.length - 20),
        occupied_frame_ratio: report.occupiedFrameRatio,
        group_overlaps: report.groupFrames.overlapPairs,
        group_review_complete: report.groupFrames.complete,
        caption_plates: report.captionPlates,
    };
}"""

_CAPTURE = """request => {
    setTimeout(async () => {
        try {
            const host = document.querySelector(request.motionTime === null ? "#native-engine" : "[data-de-mount]");
            if (request.motionTime === null) DiagramEngineRuntime.mount(host, request.native, {mode: "reader"});
            let graphic, quality = null, diagnostics = null;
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
                    distant_captions: text.distantCaptions, caption_gaps_unassessed: text.unassessedCaptionGaps,
                    low_contrast_labels: text.lowContrast, contrast_assessed: text.contrastAssessed,
                    split_words: text.splitWords, word_splits_assessed: text.wordSplitAssessed,
                    unassessed_clips: text.unassessedClips, occlusion_search_complete: text.occlusionSearchComplete,
                    caption_route_search_complete: text.captionRouteSearchComplete,
                    crossing_pairs: routes.crossingPairCount, crossing_search_complete: routes.crossingSearchComplete,
                    routes_assessed: routes.assessed, routes_unsupported: routes.unsupported, routes: routes.total,
                    group_overlaps: result.groupFrames.overlapPairs,
                    group_review_complete: result.groupFrames.complete,
                };
                diagnostics = (__PREVIEW_DIAGNOSTICS__)(result, graphic);
            } else {
                const api = host.diagramEngine;
                if (request.motionTime !== null) api.SeekMotion(request.motionTime);
                const svg = request.motionTime === null ? api.Export("svg") :
                    api.MotionFrameSVG(request.width, request.height);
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
            window.studioVisualResult = {view_box: viewBox, document_view_box: documentViewBox, quality, diagnostics};
        } catch (error) {
            window.studioVisualResult = {error: String(error.message ?? error).slice(0, 350)};
        } finally {
            document.documentElement.setAttribute("data-de-capture-complete", "");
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
            # The offline document disallows eval. Wait for a DOM signal
            # without relaxing its policy or losing cancellation checks.
            page.locator("html[data-de-capture-complete]").wait_for(
                state="attached", timeout=min(remaining(), 300))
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
                   width=900, height=600, channel=None, timeout=15, interrupted=None, motion_time=None):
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
    if motion_time is not None:
        timeline = value["metadata"].get("diagramEngineMotion")
        duration = timeline.get("duration") if isinstance(timeline, dict) else None
        if type(motion_time) not in (int, float) or type(duration) not in (int, float) or not 0 <= motion_time <= duration:
            raise ValueError("Use a finite time inside the declared native Motion timeline")
    selected = _selection(value, node_ids, edge_ids) if node_ids or edge_ids else []
    frame = {"width": width, "height": height}
    review = _review(value) if motion_time is None else None
    measurement = files(__package__).joinpath("assets/preview.js").read_text(encoding="utf-8") if review else "null"
    request = {"native": native.decode("ascii"), "crop": crop, "nodeIds": selected,
               "edgeIds": edge_ids, "review": review, "motionTime": motion_time, "width": width, "height": height}
    with _browser(channel or _installed_channel(), remaining()) as browser:
        html = _capture_page() if motion_time is None else _motion_html(value)
        with _page(browser, frame, remaining(), html) as tab:
            remaining()
            if motion_time is not None:
                tab.get_by_role("button", name="Motion", exact=True).click(timeout=remaining())
                tab.wait_for_function("Boolean(document.querySelector('[data-de-mount]').diagramEngine.SeekMotion)",
                                      timeout=remaining())
            script = _CAPTURE.replace("__PREVIEW_MEASUREMENT__", measurement)
            tab.evaluate(script.replace("__PREVIEW_DIAGNOSTICS__", _DIAGNOSTICS), request)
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
        "browser": browser_version, "motion_time": motion_time, **result,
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
