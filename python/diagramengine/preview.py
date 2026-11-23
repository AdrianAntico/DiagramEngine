"""Render the installed SVG in an isolated headless browser for visual review."""

from contextlib import ExitStack, contextmanager
from hashlib import sha256
from html import escape
from importlib.resources import files
from io import BytesIO
from itertools import chain
import json
from pathlib import Path

from . import (
    Arrange, ArrangeForFrame, FitLabels, LayoutParams, Open, Render, ReviewRoutes,
    SeparateCaptions, SeparateChannels, _fail, _kernel, _key,
)
from .reconstruction import _luminance


_PREVIEW_URL = "https://diagramengine.invalid/preview"
_MAX_LAYOUT_CANDIDATES = 7


def _destination(output, width, height, minimum_label_size, channel, timeout):
    if (type(width) is not int or type(height) is not int or
            not 160 <= width <= 2400 or not 160 <= height <= 2400):
        _fail("Preview width and height must be whole pixels between 160 and 2400")
    if (type(minimum_label_size) not in (int, float) or
            not 4 <= minimum_label_size <= 40):
        _fail("Minimum label size must be between 4 and 40 pixels")
    if channel not in (None, "chrome", "msedge"):
        _fail("Preview channel must be chrome, msedge or None for installed Playwright Chromium")
    if type(timeout) not in (int, float) or not 0 < timeout <= 120:
        _fail("Preview timeout must be positive and at most 120 seconds")
    try:
        destination = Path(output)
    except TypeError:
        _fail("Preview output must be a directory path")
    if destination.exists() or destination.is_symlink() or not destination.parent.is_dir():
        _fail("Preview needs a new output directory under an existing parent")
    return destination


def _document(document):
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
    return value, native.encode("ascii")


@contextmanager
def _browser(channel, timeout_ms):
    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError:
        _fail("Install diagramengine[preview] and Playwright Chromium, or use an installed Chrome or Edge channel")

    try:
        with sync_playwright() as driver:
            browser = driver.chromium.launch(channel=channel, headless=True, timeout=timeout_ms)
            try:
                yield browser
            finally:
                browser.close()
    except Error as error:
        message = next((line.strip() for line in str(error).splitlines() if line.strip()), "")
        _fail("Headless preview failed: " + message[:500])


@contextmanager
def _page(browser, frame, timeout_ms, content, images=None):
    context = browser.new_context(viewport=frame, device_scale_factor=1, service_workers="block")
    context.set_default_timeout(timeout_ms)

    def serve(route):
        url = route.request.url
        if route.request.is_navigation_request() and url == _PREVIEW_URL:
            route.fulfill(content_type="text/html; charset=utf-8", body=content)
        elif images and url in images and route.request.resource_type == "image":
            route.fulfill(content_type="image/png", body=images[url])
        else:
            route.abort()

    try:
        context.route("**/*", serve)
        page = context.new_page()
        page.goto(_PREVIEW_URL, wait_until="load")
        yield page
    finally:
        context.close()


def _render(browser, value, native, frame, minimum_label_size, measure, timeout_ms, pdf=False, *, capture=True):
    content = (
        "<!doctype html><html lang=en><meta charset=utf-8>"
        """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; """
        """script-src 'unsafe-inline'; style-src 'unsafe-inline'; """
        """img-src data:; worker-src blob:; connect-src 'none'; base-uri 'none'">"""
        "<title>DiagramEngine preview</title><body>"
        + str(Render(value, mode="reader")) + "</body></html>"
    )
    with _page(browser, frame, timeout_ms, content) as page:
        page.wait_for_function("Boolean(document.querySelector('[data-de-mount]')?.diagramEngine)")
        rendered = page.evaluate(measure, {
            "minimum": minimum_label_size,
            "nodeLabels": [(node["id"], node["label"]) for node in value["nodes"] if node["label"]],
            "edgeLabels": [(edge["id"], edge["label"]) for edge in value["edges"] if edge["label"]],
            "edges": [{field: edge[field] for field in ("id", "source", "target")} for edge in value["edges"]],
            "parents": [(node["id"], node["NodeParams"]["parent"]) for node in value["nodes"]],
            "groups": [node["id"] for node in value["nodes"] if node["NodeParams"]["shape"] == "group"],
        })
        if not capture:
            rendered.pop("svg")
            return rendered
        png = page.screenshot(animations="disabled")
        paper = None
        if pdf:
            page.emulate_media(media="screen")
            paper = page.pdf(width=f"{frame['width']}px", height=f"{frame['height']}px", print_background=True)
    svg = rendered.pop("svg").encode("utf-8")
    report = {
        "format": "DiagramEnginePreview", "version": 1, "id": value["id"],
        "nativeSha256": sha256(native).hexdigest(),
        "browser": browser.version, "frame": frame,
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
    artifacts["review.json"] = _json_bytes(report)
    return report, artifacts


def _json_bytes(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode("utf-8")


def _mkdir(destination, rollback):
    try:
        destination.mkdir()
    except FileExistsError:
        _fail("Preview output already exists")
    rollback.callback(destination.rmdir)


def _write_artifacts(destination, artifacts, rollback):
    for name, data in artifacts.items():
        path = destination / name
        with path.open("xb") as output_file:
            rollback.callback(path.unlink)
            output_file.write(data)


def RenderPreview(document, output, *, width: int = 1440, height: int = 900,
                  minimum_label_size: float = 12, channel: str | None = None,
                  pdf: bool = False, timeout: float = 30):
    """Write an SVG, fitted Chromium PNG and typed review for one native page.

    Output must be a new directory. Request pdf to print the same SVG as a
    single page. The native diagram remains unchanged.
    """
    destination = _destination(output, width, height, minimum_label_size, channel, timeout)
    if type(pdf) is not bool:
        _fail("Preview pdf must be boolean")
    value, native = _document(document)
    frame = {"width": width, "height": height}
    measure = files(__package__).joinpath("assets/preview.js").read_text(encoding="utf-8")
    with _browser(channel, timeout * 1000) as browser:
        report, artifacts = _render(browser, value, native, frame, minimum_label_size, measure, timeout * 1000, pdf)
    with ExitStack() as rollback:
        _mkdir(destination, rollback)
        _write_artifacts(destination, artifacts, rollback)
        rollback.pop_all()
    return report


def _routes(value, measurements, node, timeout):
    routes = (_kernel({"operation": "reviewRoutes", "document": value, "measurements": measurements}, node, timeout)
              if measurements else ReviewRoutes(value, node=node, timeout=timeout))
    crossings = routes["intersections"]
    overlaps = routes["overlaps"]
    return {
        "coverage": routes["coverage"],
        "crossingPairs": len(crossings["pairs"]),
        "crossingSearchComplete": crossings["complete"],
        "unrelatedSharedPairs": len(overlaps["pairs"]),
        "sharedSearchComplete": overlaps["complete"],
        "obstacleContacts": sum(route["collisions"] or 0 for route in routes["routes"]),
        "estimatedCaptionConflicts": len(routes["captions"]["problems"]),
        **({"measuredCaptionConflicts": len(routes["measuredCaptions"]["problems"])}
           if "measuredCaptions" in routes else {}),
        "captionSearchComplete": routes.get("measuredCaptions", routes["captions"])["complete"],
    }


def _rendered_route_summary(review):
    return {**review, "crossingPairs": review["crossingPairCount"], "sharedPairs": review["sharedPairCount"]}


def _topology_hash(value):
    # Port placement and style can vary while the declared drawing stays whole.
    nodes = sorted(((n["id"], n["NodeParams"]["parent"]) for n in value["nodes"]),
                   key=lambda record: _key(record[0]))
    edges = sorted(((e["id"], e["source"], e["target"], e["EdgeParams"]["direction"]) for e in value["edges"]),
                   key=lambda record: _key(record[0]))
    return sha256(_json_bytes([nodes, edges])).hexdigest()


def _raster_reference(path):
    try:
        from PIL import Image
    except ImportError:
        _fail("Install diagramengine[reconstruction] to compare an original raster")
    from .raster_reconstruction import _decode_raster, _image_digest

    try:
        with Path(path).open("rb") as source:
            raw = source.read(8 * 1024 * 1024 + 1)
        digest = _image_digest(raw)
        image, original_format, _ = _decode_raster(BytesIO(raw), Image)
    except (OSError, TypeError, ValueError, Image.DecompressionBombError) as error:
        _fail(f"Invalid comparison raster: {error}")
    output = BytesIO()
    image.save(output, format="PNG")
    png = output.getvalue()
    return png, {
        "sourceSha256": digest, "originalFormat": original_format, "width": image.width, "height": image.height,
        "artifact": {"path": "reference.png", "sha256": sha256(png).hexdigest()}, "matchingCandidates": [],
    }


def _contact_sheet(browser, names, pngs, frame, timeout_ms):
    tile_width = 620
    tile_height = round(tile_width * frame["height"] / frame["width"])
    # A very tall publication still fits the same tile as its other candidates.
    if tile_height > 520:
        tile_width = max(1, round(520 * frame["width"] / frame["height"]))
        tile_height = 520
    cards = [
        f'<figure><figcaption>{escape(name)}</figcaption>'
        f'<img src="/{index}.png" alt="{escape(name)}"></figure>'
        for index, name in enumerate(names, 1)
    ]
    content = (
        "<!doctype html><html lang=en><meta charset=utf-8>"
        """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; """
        """img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'">"""
        "<title>Native diagram candidates</title><style>"
        "*{box-sizing:border-box}body{margin:0;padding:16px;background:#e8edf0;font:15px system-ui;color:#173041}"
        "main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}"
        "figure{margin:0;border:1px solid #bac9d0;border-radius:8px;overflow:hidden;background:#fff}"
        "figcaption{height:40px;padding:10px 12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
        f"img{{display:block;width:{tile_width}px;height:{tile_height}px;object-fit:contain;margin:auto}}"
        "</style><main>" + "".join(cards) + "</main></html>"
    )
    size = {"width": max(620, 2 * (tile_width + 2) + 44), "height": 160}
    images = {_PREVIEW_URL.rsplit("/", 1)[0] + f"/{index}.png": png
              for index, png in enumerate(pngs, 1)}
    with _page(browser, size, timeout_ms, content, images) as page:
        page.evaluate("Promise.all([...document.images].map(image => image.decode()))")
        return page.screenshot(animations="disabled", full_page=True)


def ComparePreviews(candidates: dict[str, dict], output, *, width: int = 1440, height: int = 900,
                    minimum_label_size: float = 12, channel: str | None = None, timeout: float = 30,
                    reference: str | Path | None = None):
    """Render two to four named native candidates and write comparable evidence.

    Each candidate uses the same frame, with an independent aspect-preserving
    fit. The receipt includes typed text and native route observations. The
    contact sheet arranges the actual PNGs without selecting a winner. Supply
    a local raster reference to compare it alongside one to three candidates.
    """
    destination = _destination(output, width, height, minimum_label_size, channel, timeout)
    return _compare_previews(candidates, destination, width, height, minimum_label_size, channel, timeout, reference)


def _compare_previews(candidates, destination, width, height, minimum_label_size, channel, timeout,
                      reference=None, attempts=None, *, polish=False, reflow=False, node="node", interrupted=None):
    minimum, maximum = ((1, 4) if attempts is not None else (2, 4)) if reference is None else (1, 3)
    if not isinstance(candidates, dict) or not minimum <= len(candidates) <= maximum:
        _fail("Compare two to four named native candidates" if reference is None else
              "Compare one to three named native candidates with a raster reference")
    if any(type(name) is not str or not 1 <= len(name) <= 64 or not name.isprintable()
           or name != name.strip() for name in candidates):
        _fail("Candidate names need 1 to 64 printable characters without surrounding whitespace")
    if width * height * len(candidates) > 12_000_000:
        _fail("Comparison exceeds 12 million candidate pixels. Use a smaller frame or fewer candidates.")
    prepared = []
    native_size = 0
    for name, document in candidates.items():
        value, native = _document(document)
        native_size += len(native)
        if native_size > 32 * 1024 * 1024:
            _fail("Comparison native data exceeds 32 MiB")
        prepared.append((name, value, native))
    frame = {"width": width, "height": height}
    measure = files(__package__).joinpath("assets/preview.js").read_text(encoding="utf-8")
    entries, pngs, names = [], [], []
    reviewed = {}
    candidates_to_render = chain(prepared, _polish_rounds(
        reviewed, attempts, reflow, node, timeout, width, height) if polish else ())
    reference_details = None
    if reference is not None:
        original, reference_details = _raster_reference(reference)
        pngs.append(original)
        names.insert(0, "Original raster")
    with ExitStack() as rollback:
        _mkdir(destination, rollback)
        with _browser(channel, timeout * 1000) as browser:
            for index, (name, value, native) in enumerate(candidates_to_render, 1):
                if interrupted is not None and interrupted():
                    raise InterruptedError("Layout comparison was canceled")
                names.append(name)
                folder = f"candidate-{index}"
                report, artifacts = _render(browser, value, native, frame, minimum_label_size,
                                            measure, timeout * 1000)
                if attempts is not None:
                    report["artifacts"]["native"] = {"path": "native.diagram.json", "sha256": report["nativeSha256"]}
                    artifacts["native.diagram.json"] = native
                    artifacts["review.json"] = _json_bytes(report)
                _mkdir(destination / folder, rollback)
                _write_artifacts(destination / folder, artifacts, rollback)
                pngs.append(artifacts["preview.png"])
                reconstruction = value["metadata"].get("reconstruction")
                if reference_details and isinstance(reconstruction, dict):
                    provenance = reconstruction.get("reference")
                    if isinstance(provenance, dict) and provenance.get("sha256") == reference_details["sourceSha256"]:
                        reference_details["matchingCandidates"].append(name)
                inline_findings = report["findings"][:24]
                entry = {
                    "name": name, "id": report["id"], "nativeSha256": report["nativeSha256"],
                    "topologySha256": _topology_hash(value),
                    "nodes": len(value["nodes"]),
                    "text": report["text"], "scale": report["scale"],
                    "findings": inline_findings,
                    "findingsOmitted": report["findingsOmitted"] + len(report["findings"]) - len(inline_findings),
                    "occupiedFrameRatio": report["occupiedFrameRatio"],
                    "routes": _routes(value, report["captionPlates"], node, timeout),
                    "renderedRoutes": _rendered_route_summary(report["renderedRoutes"]),
                    "connectorInk": report["connectorInk"],
                    "groupFrames": report["groupFrames"],
                    "composition": report["composition"],
                    "artifacts": {
                        key: {**artifact, "path": f"{folder}/{artifact['path']}"}
                        for key, artifact in report["artifacts"].items()
                    },
                }
                entries.append(entry)
                if polish:
                    reviewed[name] = value, report, entry, len(native)
            if interrupted is not None and interrupted():
                raise InterruptedError("Layout comparison was canceled")
            sheet = _contact_sheet(browser, names, pngs, frame, timeout * 1000)
            report = {
                "format": "DiagramEnginePreviewComparison", "version": 1, "browser": browser.version,
                "frame": frame, "minimumLabelPx": minimum_label_size, "candidates": entries,
                "sameTopology": len({entry["topologySha256"] for entry in entries}) == 1,
                "artifacts": {"png": {"path": "comparison.png", "sha256": sha256(sheet).hexdigest()}},
            }
        if attempts is not None:
            report["layoutSearch"] = {"attempts": attempts, **_compare_layout_quality(entries)}
        output_files = {"comparison.png": sheet}
        if reference_details:
            report["reference"] = reference_details
            output_files["reference.png"] = original
        output_files["comparison.json"] = _json_bytes(report)
        _write_artifacts(destination, output_files, rollback)
        rollback.pop_all()
    return report


def _layout_changes_allowed(original, proposed, reflow, node, timeout, *, enlarge=False):
    changes = _kernel({"operation": "compareRevisions", "before": original, "after": proposed,
                       "protectLayers": True}, node, timeout)
    for change in changes:
        kind, path = change["kind"], change.get("path")
        before, after = change["before"], change["after"]
        if kind == "document" and path in (
                ["LayoutParams", "algorithm"], ["LayoutParams", "direction"], ["LayoutParams", "fit_groups"]):
            continue
        if kind == "nodes":
            if enlarge and path == ["NodeStyleParams", "font_size"] and after >= before:
                continue
            geometry = ("x", "y", "width", "height") if reflow else ("x", "y")
            if path in (["NodeParams", field] for field in geometry):
                continue
            if path == ["ports"] and _json_bytes(after[:len(before)]) == _json_bytes(before):
                continue
        if kind == "edges":
            if enlarge and path == ["EdgeStyleParams", "font_size"] and after >= before:
                continue
            if path in (["EdgeParams", "source_port"], ["EdgeParams", "target_port"]) and before is None:
                continue
            if path == ["EdgeParams", "waypoints"] and (reflow or not before):
                continue
            if reflow and path in (["EdgeParams", "label_offset_x"], ["EdgeParams", "label_offset_y"]):
                continue
        return False
    return True


def _layout_quality(entry):
    rendered, native, text = entry["renderedRoutes"], entry["routes"], entry["text"]
    if (not entry["groupFrames"]["complete"] or rendered["assessed"] != rendered["total"] or
            not rendered["crossingSearchComplete"] or not rendered["sharedSearchComplete"] or
            not rendered["crowdedChannelSearchComplete"] or
            native["coverage"]["unassessed"] or not native["captionSearchComplete"] or
            not text["occlusionSearchComplete"] or not text["captionRouteSearchComplete"] or
            text["unassessedClips"] or text["unassessedCaptionGaps"]):
        return None
    return {
        "crossingPairs": rendered["crossingPairs"],
        "crossingPointCount": rendered["crossingPointCount"],
        "sharedRoutePairs": rendered["sharedPairs"],
        "crowdedChannelPairs": rendered["crowdedChannelPairCount"],
        "obstacleContacts": native["obstacleContacts"],
        "overlappingGroupPairs": entry["groupFrames"]["overlapPairs"],
        "nativeCaptionConflicts": native.get("measuredCaptionConflicts", native["estimatedCaptionConflicts"]),
        "clippedLabels": text["clipped"],
        "smallLabels": text["small"],
        "coveredLabels": text["covered"],
        "distantCaptions": text["distantCaptions"],
        "captionRouteConflicts": text["captionRouteConflicts"],
        "splitWords": text["splitWords"],
        "lowContrastLabels": text["lowContrast"],
        "unassessedContrast": text["contrastUnassessed"],
        "assessedWordSplits": -text["wordSplitAssessed"],
        "smallestLabelPx": -(text["smallestPx"] or 0),
        "occupiedFrameRatio": -entry["occupiedFrameRatio"],
    }


def _dominates(a, b):
    return a is not None and b is not None and a != b and all(value <= b[name] for name, value in a.items())


def _compare_layout_quality(entries):
    current = entries[0]
    base = _layout_quality(current)
    improved, tradeoffs = [], []
    for entry in entries[1:]:
        if base is None or entry["text"]["labels"] != current["text"]["labels"]:
            continue
        metrics = _layout_quality(entry)
        if metrics is None:
            continue
        name = entry["name"]
        if _dominates(metrics, base):
            if entry.get("refinement", {}).get("verified", True):
                improved.append((name, metrics))
            continue
        gains, losses = [], []
        for metric, value in metrics.items():
            original = base[metric]
            if original == value:
                continue
            sign = -1 if metric in ("assessedWordSplits", "smallestLabelPx", "occupiedFrameRatio") else 1
            (gains if value < original else losses).append(
                {"metric": metric, "before": sign * original, "after": sign * value})
        if gains and losses:
            tradeoffs.append({"name": name, "improved": gains, "regressed": losses})
    choices = [name for name, metrics in improved if not any(
        other != name and _dominates(candidate, metrics) for other, candidate in improved)]
    return {"supportedImprovements": choices, "suggested": choices[0] if len(choices) == 1 else None,
            "baselineCoverageComplete": base is not None, "tradeoffs": tradeoffs}


def _contrast_tone(color, ranges, minimum):
    channels = [int(color[i:i + 2], 16) for i in (1, 3, 5)]
    choices = []
    for neutral in (0, 255):
        def mix(step):
            return [round(c + (neutral - c) * step / 255) for c in channels]

        limit = (min((low + .05) / minimum - .05 for low, _ in ranges) if neutral == 0
                 else max((high + .05) * minimum - .05 for _, high in ranges))
        if not 0 <= limit <= 1:
            continue
        lower, upper = 0, 255
        while lower < upper:
            step = (lower + upper) // 2
            tone = "#" + "".join(f"{c:02x}" for c in mix(step))
            light = _luminance(tone)
            if (light <= limit if neutral == 0 else light >= limit):
                upper = step
            else:
                lower = step + 1
        adjusted = mix(upper)
        tone = "#" + "".join(f"{c:02x}" for c in adjusted)
        shift = sum((a - b) ** 2 for a, b in zip(adjusted, channels))
        choices.append((shift, tone))
    return min(choices)[1] if choices else None


def _contrast_revision(value, report):
    by_object = {}
    for finding in report["findings"]:
        if "low-contrast-text" in finding["issues"] and finding["role"] != "port-label":
            by_object.setdefault((finding["kind"], _key(finding["id"])), []).append(finding)
    draft = Open(value)
    targets = []
    for kind, record, field in (("node", "NodeStyleParams", "color"),
                                 ("edge", "EdgeStyleParams", "label_color")):
        for item in draft[kind + "s"]:
            labels = by_object.get((kind, _key(item["id"])))
            if not labels:
                continue
            colors = {label["foregroundColor"] for label in labels}
            if len(colors) != 1:
                continue
            tone = _contrast_tone(colors.pop(), [label["backgroundLuminance"] for label in labels],
                                  report["text"]["minimumContrast"])
            if tone is None:
                continue
            item[record][field] = tone
            targets.append({"kind": kind, "id": item["id"]})
    return draft, targets


def _caption_revision(value, report, reflow, node, timeout):
    attention = set()
    for finding in report["findings"]:
        issues = set(finding["issues"])
        occluder = finding.get("occluder", {})
        if "covered-text" in issues and occluder.get("kind") == "edge":
            attention.add(_key(occluder["id"]))
        if (finding["kind"] == "edge" and
                (issues & {"distant-caption", "interfering-connector"} or
                 "covered-text" in issues and occluder.get("kind") == "node")):
            attention.add(_key(finding["id"]))
    identities = [edge["id"] for edge in value["edges"]
                  if _key(edge["id"]) in attention and edge["EdgeParams"]["routing"] == "orthogonal"
                  and (reflow or not any(edge["EdgeParams"][field] for field in
                                         ("label_offset_x", "label_offset_y")))]
    if not identities:
        return value, []
    measurements = report["captionPlates"]
    measured = {_key(plate["id"]) for plate in measurements}
    if all(_key(identity) in measured for identity in identities):
        separated = _kernel({"operation": "separateCaptions", "document": value, "ids": identities,
                             "attach_to_route": True, "measurements": measurements,
                             "view_box": report["viewBox"]}, node, timeout)
    else:
        separated = SeparateCaptions(value, identities, attach_to_route=True, node=node, timeout=timeout)
    return separated["document"], [{"kind": "edge", "id": identity} for identity in identities]


def _fit_label_revision(value, report, node, timeout):
    clipped = {_key(finding["id"]): finding for finding in report["findings"]
               if finding["kind"] == "node" and finding["role"] != "port-label" and
               "clipped-text" in finding["issues"]}
    ids = [item["id"] for item in value["nodes"]
           if _key(item["id"]) in clipped and item["NodeParams"]["shape"] != "group"]
    if not ids:
        return value, []
    next_value = FitLabels(value, ids, node=node, timeout=timeout)
    original = [item["NodeParams"] for item in value["nodes"]]
    updated = [item["NodeParams"] for item in next_value["nodes"]]
    by_id = {_key(item["id"]): item["NodeParams"] for item in next_value["nodes"]}
    for identity in ids:
        key = _key(identity)
        box = by_id[key]
        measured = clipped[key].get("fittedNodeHeight")
        if measured is None or box["shape"] not in {"rectangle", "roundrect", "note"}:
            continue
        if box["parent"] is not None and box["y"] + measured > by_id[_key(box["parent"])]["height"]:
            _fail("Measured label height would extend outside its parent frame")
        box["height"] = max(box["height"], measured)

    def overlap_area(a, b):
        width = min(a["x"] + a["width"], b["x"] + b["width"]) - max(a["x"], b["x"])
        height = min(a["y"] + a["height"], b["y"] + b["height"]) - max(a["y"], b["y"])
        return max(width, 0) * max(height, 0)

    for index, box in enumerate(updated):
        if box == original[index]:
            continue
        if any(_key(box["parent"]) == _key(peer["parent"]) and other != index
               and overlap_area(box, peer) > overlap_area(original[index], original[other])
               for other, peer in enumerate(updated)):
            _fail("Fitting clipped labels would increase overlap between peer shapes")
    return next_value, [{"kind": "node", "id": identity} for identity in ids]


def _finding_set(report):
    return {(entry["kind"], _key(entry["id"]), entry["role"], issue)
            for entry in report["findings"] for issue in entry["issues"]}


def _verified_refinement(before, before_summary, after, after_summary):
    return (not (before["findingsOmitted"] or after["findingsOmitted"]) and
            after["text"]["labels"] == before["text"]["labels"] and
            _finding_set(after) <= _finding_set(before) and
            _dominates(_layout_quality(after_summary), _layout_quality(before_summary)))


def _channel_targets(value, report, summary):
    routes = report["renderedRoutes"]
    if (len(value["edges"]) > 48 or not routes["crowdedChannelSearchComplete"] or
            not routes["crowdedChannelPairCount"] or _layout_quality(summary) is None):
        return []
    return [edge["id"] for edge in value["edges"]
            if not edge["EdgeParams"]["waypoints"] and
            (edge["EdgeParams"]["source_port"] is None or edge["EdgeParams"]["target_port"] is None)]


def _review_channel_variant(reviewed, attempt, draft, width, height, node, timeout):
    current, before, baseline, _ = reviewed["Current"]
    if len(reviewed) >= _MAX_LAYOUT_CANDIDATES or width * height * (len(reviewed) + 1) > 12_000_000:
        attempt.update(status="refused", reason="Comparison pixel budget")
        return False
    try:
        candidate, native = _document(draft)
        if not _layout_changes_allowed(current, candidate, True, node, timeout):
            attempt.update(status="refused", reason="Proposal changes protected native fields")
            return False
    except ValueError as error:
        attempt.update(status="refused", reason=str(error)[:500])
        return False
    if sum(item[3] for item in reviewed.values()) + len(native) > 32 * 1024 * 1024:
        attempt.update(status="refused", reason="Comparison native data budget")
        return False
    digest = sha256(native).hexdigest()
    if any(item[2]["nativeSha256"] == digest for item in reviewed.values()):
        attempt.update(status="duplicate")
        return False
    name = attempt["name"]
    attempt.update(status="rendered")
    yield name, candidate, native
    _, after, summary, _ = reviewed[name]
    verified = _verified_refinement(before, baseline, after, summary)
    attempt["verified"] = verified
    summary["refinement"] = {
        "operation": attempt["operation"], "source": attempt["source"],
        "comparedWith": "Current", "verified": verified,
    }
    return verified


def _channel_reflow(reviewed, attempts, width, height, node, timeout):
    name = "Channel-separated reflow"
    # A reflow with a better caption arrangement can still have crowded wires.
    # Give that geometry a chance to separate attachments and then lay out the
    # affected captions again. Compare the final rendering to the original.
    for source in ("Reflow", "Alternate direction", "Current"):
        if source not in reviewed:
            continue
        value, before, before_summary, _ = reviewed[source]
        ids = _channel_targets(value, before, before_summary)
        if not ids:
            continue
        attempt = {"name": name, "operation": "channel-reflow", "source": source}
        attempts.append(attempt)
        if (len(reviewed) >= _MAX_LAYOUT_CANDIDATES or width * height * (len(reviewed) + 1) > 12_000_000):
            attempt.update(status="refused", reason="Comparison pixel budget")
            return
        try:
            separated = SeparateChannels(value, ids, node=node, timeout=timeout)
            if separated["status"] == "unchanged":
                attempt.update(status="no-improvement")
                continue
            proposal = ArrangeForFrame(separated["document"], width, height, reflow=True,
                                       node=node, timeout=timeout)
        except ValueError as error:
            attempt.update(status="refused", reason=str(error)[:500])
            continue
        return (yield from _review_channel_variant(reviewed, attempt, proposal, width, height, node, timeout))


def _channel_caption_polish(reviewed, attempts, width, height, node, timeout):
    original, before, baseline, _ = reviewed["Current"]
    ids = _channel_targets(original, before, baseline)
    if not ids or before["findingsOmitted"]:
        return
    name = "Separated attachments"
    attempt = {"name": name, "operation": "channels", "source": "Current"}
    attempts.append(attempt)
    if len(reviewed) >= _MAX_LAYOUT_CANDIDATES or width * height * (len(reviewed) + 1) > 12_000_000:
        attempt.update(status="refused", reason="Comparison pixel budget")
        return
    try:
        separated = SeparateChannels(original, ids, node=node, timeout=timeout)
    except ValueError as error:
        attempt.update(status="refused", reason=str(error)[:500])
        return
    if separated["status"] == "unchanged":
        attempt.update(status="no-improvement")
        return
    yield from _review_channel_variant(reviewed, attempt, separated["document"], width, height, node, timeout)
    if name not in reviewed:
        return
    attached, report, _, _ = reviewed[name]
    if report["findingsOmitted"]:
        return
    repair = {"name": "Separated attachments and captions", "operation": "channels-and-captions", "source": name}
    attempts.append(repair)
    try:
        draft, targets = _caption_revision(attached, report, True, node, timeout)
    except ValueError as error:
        repair.update(status="refused", reason=str(error)[:500])
        return
    if not targets:
        repair.update(status="no-target")
        return
    repair["targets"] = targets
    yield from _review_channel_variant(reviewed, repair, draft, width, height, node, timeout)


def _polish_rounds(reviewed, attempts, reflow, node, timeout, width, height):
    seed = _compare_layout_quality([record[2] for record in reviewed.values()])["suggested"] or "Current"
    repaired_text = False
    frame_pixels = width * height
    plans = [("Text contrast", "contrast"), ("Caption placement", "captions")]
    if reflow:
        plans.insert(0, ("Fit clipped labels", "fit-labels"))
    permitted = {
        "fit-labels": {"nodes": [["NodeParams", "width"], ["NodeParams", "height"]]},
        "contrast": {"nodes": [["NodeStyleParams", "color"]], "edges": [["EdgeStyleParams", "label_color"]]},
        "captions": {"edges": [["EdgeParams", "label_offset_x"], ["EdgeParams", "label_offset_y"]]},
    }
    for name, operation in plans:
        if operation == "captions" and reflow and not repaired_text:
            # Leave the comparison slots for label fitting and contrast first.
            # The routing alternatives start from earlier layout geometry.
            improved = yield from _channel_reflow(reviewed, attempts, width, height, node, timeout)
            if not improved:
                yield from _channel_caption_polish(reviewed, attempts, width, height, node, timeout)
            eligible = [record[2] for record in reviewed.values()
                        if record[2].get("refinement", {}).get("verified", True)]
            seed = _compare_layout_quality(eligible)["suggested"] or seed
        value, before, before_summary, _ = reviewed[seed]
        attempt = {"name": name, "operation": operation, "source": seed}
        attempts.append(attempt)
        if not value["EditorParams"]["editable"]:
            attempt.update(status="refused", reason="Editor is read-only")
            continue
        if before["findingsOmitted"]:
            attempt.update(status="refused", reason="Source review omitted label findings")
            continue
        if len(reviewed) >= _MAX_LAYOUT_CANDIDATES or frame_pixels * (len(reviewed) + 1) > 12_000_000:
            attempt.update(status="refused", reason="Comparison pixel budget")
            continue
        try:
            if operation == "fit-labels":
                draft, targets = _fit_label_revision(value, before, node, timeout)
            elif operation == "contrast":
                draft, targets = _contrast_revision(value, before)
            else:
                draft, targets = _caption_revision(value, before, reflow, node, timeout)
            if not targets:
                attempt.update(status="no-target")
                continue
            candidate, native = _document(draft)
            if sum(item[3] for item in reviewed.values()) + len(native) > 32 * 1024 * 1024:
                attempt.update(status="refused", reason="Comparison native data budget")
                continue
            changes = _kernel({"operation": "compareRevisions", "before": value,
                               "after": candidate, "protectLayers": True}, node, timeout)
        except ValueError as error:
            attempt.update(status="refused", reason=str(error)[:500])
            continue
        digest = sha256(native).hexdigest()
        if not changes or any(item[2]["nativeSha256"] == digest for item in reviewed.values()):
            attempt.update(status="duplicate")
            continue
        if any(change.get("path") not in permitted[operation].get(change["kind"], []) for change in changes):
            attempt.update(status="refused", reason="Proposal changes protected native fields")
            continue
        attempt.update(status="rendered", targets=targets)
        yield name, candidate, native
        _, after, after_summary, _ = reviewed[name]
        verified = _verified_refinement(before, before_summary, after, after_summary)
        after_summary["refinement"] = {"operation": operation, "source": seed, "verified": bool(verified)}
        attempt["verified"] = bool(verified)
        if verified:
            seed = name
            repaired_text = operation in {"fit-labels", "contrast"}


def ExploreLayouts(document, output, *, width: int = 1440, height: int = 900,
                   minimum_label_size: float = 12, reflow: bool = False, polish: bool = False, channel: str | None = None,
                   node: str = "node", timeout: float = 30):
    """Generate, render and save detached layout options for a native page.

    Turn on reflow to permit resizing, route edits and an alternate direction.
    Use polish to propose and re-render scoped contrast and caption repairs.
    With reflow, polish can fit shapes around clipped text and test a second
    arrangement after separating crowded orthogonal attachments.
    A suggestion requires complete measured route coverage and no deterioration
    among the checked render and native metrics. The input stays unchanged.
    """
    destination = _destination(output, width, height, minimum_label_size, channel, timeout)
    if type(reflow) is not bool or type(polish) is not bool:
        _fail("Layout exploration reflow and polish must be boolean")
    source, raw = _document(document)
    if not 2 <= len(source["nodes"]) <= 75 or len(source["edges"]) > 150:
        _fail("Explore layouts for 2 to 75 shapes and up to 150 connections. Compare larger views separately.")
    if width * height * (4 if reflow else 2) > 12_000_000:
        _fail("Layout exploration exceeds 12 million candidate pixels. Use a smaller frame.")
    candidates = {"Current": source}
    hashes = {sha256(raw).hexdigest()}
    attempts = []
    plans = [("Protected layout", source, False)]
    if reflow:
        alternate = {"LR": "TB", "RL": "BT", "TB": "LR", "BT": "RL"}[source["LayoutParams"]["direction"]]
        plans += [("Reflow", source, True), ("Alternate direction", {
            **source, "LayoutParams": {**source["LayoutParams"], "direction": alternate}
        }, True)]
    for name, seed, allow in plans:
        solver = "frame"
        try:
            try:
                proposal = ArrangeForFrame(seed, width, height, reflow=allow, node=node, timeout=timeout)
            except ValueError:
                # The compound solver can still place diagrams whose ordinary
                # curves or mixed routes the frame solver cannot rearrange.
                if not allow or any(edge["EdgeParams"]["waypoints"] or edge["EdgeParams"]["label_offset_x"] or
                                    edge["EdgeParams"]["label_offset_y"] for edge in seed["edges"]):
                    raise
                solver = "elk-layered"
                proposal = Arrange(seed, LayoutParams=LayoutParams(**{**seed["LayoutParams"], "algorithm": solver}),
                                   node=node, timeout=timeout)
            value, native = _document(proposal)
            allowed = _layout_changes_allowed(source, value, allow, node, timeout)
        except ValueError as error:
            attempts.append({"name": name, "status": "refused", "reason": str(error)[:500]})
            continue
        if not allowed:
            attempts.append({"name": name, "status": "refused", "reason": "Proposal changes protected native fields"})
            continue
        digest = sha256(native).hexdigest()
        if digest in hashes:
            attempts.append({"name": name, "status": "duplicate"})
            continue
        hashes.add(digest)
        candidates[name] = value
        attempts.append({"name": name, "status": "rendered", "solver": solver})
    return _compare_previews(candidates, destination, width, height, minimum_label_size, channel,
                             timeout, attempts=attempts, polish=polish, reflow=reflow, node=node)
