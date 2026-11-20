"""Inspect saved native renders and export the reviewed revision."""

from contextlib import ExitStack
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from struct import unpack

from . import Export, Save, _fail
from .preview import _MAX_LAYOUT_CANDIDATES, _document, _json_bytes, _mkdir, _write_artifacts
from .publication import sha256_stream


_ARTIFACT_LIMIT = 64 * 1024 * 1024
_FORMATS = {"html": "reader.html", "pptx": "diagram.pptx", "r": "diagram.R", "python": "diagram.py"}


def _folder(path):
    try:
        directory = Path(path).resolve(strict=True)
    except (OSError, TypeError):
        _fail("Choose an existing preview directory")
    if not directory.is_dir():
        _fail("Choose an existing preview directory")
    return directory


def _read(folder, relative, limit):
    path = folder / relative
    try:
        if path.resolve(strict=True) != path or not path.is_file():
            _fail("Review evidence must be ordinary files inside its directory")
        with path.open("rb") as stream:
            data = stream.read(limit + 1)
    except OSError:
        _fail(f"Cannot read review file {relative}")
    if len(data) > limit:
        _fail(f"Review file exceeds its byte limit: {relative}")
    return data


def _receipt(folder, relative, expected):
    data = _read(folder, relative, 2 * 1024 * 1024)
    try:
        value = json.loads(data)
    except (ValueError, RecursionError):
        _fail(f"Malformed {relative}")
    if not isinstance(value, dict) or value.get("format") != expected or type(value.get("version")) is not int or value["version"] != 1:
        _fail(f"Unsupported review receipt {relative}")
    return value, data


def _artifact(folder, descriptor, relative, limit=_ARTIFACT_LIMIT):
    if not isinstance(descriptor, dict) or descriptor.get("path") != relative:
        _fail(f"Unexpected review artifact path for {relative}")
    data = _read(folder, relative, limit)
    if sha256(data).hexdigest() != descriptor.get("sha256"):
        _fail(f"Review artifact changed: {relative}")
    return data


def _comparison(folder):
    report, _ = _receipt(folder, "comparison.json", "DiagramEnginePreviewComparison")
    return report


def _artifacts(report):
    artifacts = report.get("artifacts")
    if not isinstance(artifacts, dict):
        _fail("Review receipt is missing its artifacts")
    return artifacts


def _selection(folder, candidate):
    comparison_entry = None
    prefix = ""
    if candidate is not None:
        if type(candidate) is not str or not candidate:
            _fail("Choose a named comparison candidate")
        comparison = _comparison(folder)
        entries = comparison.get("candidates")
        limit = _MAX_LAYOUT_CANDIDATES if isinstance(comparison.get("layoutSearch"), dict) else 4
        if not isinstance(entries, list) or not 1 <= len(entries) <= limit or any(not isinstance(item, dict) for item in entries):
            _fail("Malformed comparison candidates")
        matches = [(index, entry) for index, entry in enumerate(entries, 1) if entry.get("name") == candidate]
        if len(matches) != 1:
            _fail("Choose one unique named comparison candidate")
        index, comparison_entry = matches[0]
        prefix = f"candidate-{index}/"
    report, raw = _receipt(folder, prefix + "review.json", "DiagramEnginePreview")
    if comparison_entry:
        if report.get("id") != comparison_entry.get("id") or report.get("frame") != comparison.get("frame") or (
            report.get("nativeSha256") != comparison_entry.get("nativeSha256")
        ):
            _fail("Candidate review no longer matches its comparison")
        candidate_artifacts = _artifacts(report)
        comparison_artifacts = _artifacts(comparison_entry)
        for key in ("png", "svg", "pdf", "native"):
            artifact = candidate_artifacts.get(key)
            comparison_artifact = comparison_artifacts.get(key)
            if key in ("pdf", "native") and artifact is None and comparison_artifact is None:
                continue
            if not isinstance(artifact, dict) or (
                {**artifact, "path": prefix + str(artifact.get("path"))} != comparison_artifact
            ):
                _fail("Candidate artifacts no longer match their comparison")
    native = _artifacts(report).get("native")
    if native is not None:
        if not isinstance(native, dict) or native.get("sha256") != report.get("nativeSha256"):
            _fail("Candidate native artifact no longer matches its review")
        _selected_artifact(folder, report, prefix, "native", "native.diagram.json")
    return report, raw, prefix


def _selected_artifact(folder, report, prefix, key, filename):
    descriptor = _artifacts(report).get(key)
    if not isinstance(descriptor, dict) or descriptor.get("path") != filename:
        _fail(f"Missing or unexpected preview artifact {filename}")
    return _artifact(folder, {**descriptor, "path": prefix + filename}, prefix + filename)


def _png_size(data):
    if len(data) < 24 or data[:16] != b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR":
        _fail("Review image is not a PNG")
    width, height = unpack(">II", data[16:24])
    if not width or not height or width * height > 6_000_000:
        _fail("Review image exceeds 6 million pixels")
    return width, height


def _checked_frame(png, frame):
    width, height = _png_size(png)
    if not isinstance(frame, dict) or (width, height) != (frame.get("width"), frame.get("height")):
        _fail("Review image dimensions no longer match its receipt")
    return width, height


def _crop(png, region, width, height):
    if not isinstance(region, (tuple, list)) or len(region) != 4 or any(type(value) is not int for value in region):
        _fail("Region must contain four integers: x, y, width, height")
    x, y, w, h = region
    if x < 0 or y < 0 or w < 1 or h < 1 or x + w > width or y + h > height or w * h > 500_000:
        _fail("Region must fit inside the image and contain at most 500,000 pixels")
    try:
        from PIL import Image
    except ImportError:
        _fail("Install diagramengine[preview] for exact image regions")
    output = BytesIO()
    try:
        with Image.open(BytesIO(png), formats=("PNG",)) as full:
            full.crop((x, y, x + w, y + h)).save(output, format="PNG")
    except OSError:
        _fail("Cannot decode review PNG")
    return output.getvalue(), {"x": x, "y": y, "width": w, "height": h}


def InspectPreview(review, *, candidate: str | None = None, reference: bool = False,
                   region: tuple[int, int, int, int] | None = None):
    """Read a saved full-resolution render or exact pixel region without rendering again.

    A comparison uses its named candidate or its original raster. Any region
    is (x, y, width, height) in the original saved image's pixels. Return
    structured evidence and the PNG bytes.
    """
    folder = _folder(review)
    if type(reference) is not bool or reference and candidate is not None:
        _fail("Choose either the original raster or a named candidate")
    if reference:
        report = _comparison(folder).get("reference")
        if not isinstance(report, dict):
            _fail("This comparison has no original raster")
        png = _artifact(folder, report.get("artifact"), "reference.png")
        frame = report
    else:
        report, _, prefix = _selection(folder, candidate)
        png = _selected_artifact(folder, report, prefix, "png", "preview.png")
        frame = report.get("frame")
    width, height = _checked_frame(png, frame)
    source_hash = sha256(png).hexdigest()
    if region is None:
        bounds = {"x": 0, "y": 0, "width": width, "height": height}
    else:
        png, bounds = _crop(png, region, width, height)
    return {
        "candidate": candidate, "originalRaster": reference, "review": report,
        "image": {"sourceWidth": width, "sourceHeight": height, "region": bounds,
                  "sourcePngSha256": source_hash, "sha256": sha256(png).hexdigest()},
        "png": png,
    }


def ExportReviewedDiagram(document, review, output, *, expected_png_sha256: str,
                          candidate: str | None = None, formats: tuple[str, ...] = ("html", "pptx", "r", "python")):
    """Export the exact reviewed native value and artwork into a new local directory.

    Supply the full PNG digest from the review, including when inspecting a
    crop. Existing PDF evidence travels with its PNG and SVG. Editable reader,
    Office and code files use the ordinary exporters for the verified value.
    """
    folder = _folder(review)
    report, raw, prefix = _selection(folder, candidate)
    value, wire = _document(document)
    native_hash = sha256(wire).hexdigest()
    if native_hash != report.get("nativeSha256"):
        _fail("Native document changed from the reviewed revision")
    if (not isinstance(formats, (list, tuple)) or
            any(type(item) is not str or item not in _FORMATS for item in formats) or len(set(formats)) != len(formats)):
        _fail("Choose distinct reviewed export formats: html, pptx, r, python")
    png = _selected_artifact(folder, report, prefix, "png", "preview.png")
    _checked_frame(png, report.get("frame"))
    digest = sha256(png).hexdigest()
    if not isinstance(expected_png_sha256, str) or not re.fullmatch("[a-f0-9]{64}", expected_png_sha256) or digest != expected_png_sha256:
        _fail("Reviewed PNG no longer matches the expected image digest")
    saved = {"preview.png": png, "review.json": raw,
             "diagram.svg": _selected_artifact(folder, report, prefix, "svg", "diagram.svg")}
    if "pdf" in _artifacts(report):
        saved["diagram.pdf"] = _selected_artifact(folder, report, prefix, "pdf", "diagram.pdf")
    try:
        destination = Path(output)
    except TypeError:
        _fail("Choose a new output directory")
    if not destination.parent.is_dir():
        _fail("Reviewed export needs an existing parent directory")
    with ExitStack() as rollback:
        _mkdir(destination, rollback)
        _write_artifacts(destination, saved, rollback)
        native_file = "diagram.diagram.json"
        rollback.callback((destination / native_file).unlink, missing_ok=True)
        names = [*saved, native_file]
        if "pptx" not in formats:
            Save(value, destination / native_file)
        for format_name in formats:
            name = _FORMATS[format_name]
            output_file = destination / name
            names.append(name)
            rollback.callback(output_file.unlink, missing_ok=True)
            if format_name == "pptx":
                companion = "diagram.slides.json"
                rollback.callback((destination / companion).unlink, missing_ok=True)
                names.append(companion)
            Export(value, output_file, format=format_name, mode="reader" if format_name == "html" else "author")
        artifacts = []
        for name in names:
            with (destination / name).open("rb") as stream:
                artifacts.append({"path": name, "sha256": sha256_stream(stream), "bytes": stream.tell()})
        delivery = {"format": "DiagramEngineReviewedExport", "version": 1, "candidate": candidate,
                    "id": value["id"], "nativeSha256": native_hash, "previewSha256": digest,
                    "artifacts": artifacts}
        _write_artifacts(destination, {"delivery.json": _json_bytes(delivery)}, rollback)
        rollback.pop_all()
    return delivery
