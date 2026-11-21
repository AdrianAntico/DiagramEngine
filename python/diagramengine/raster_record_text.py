"""Recover editable text in measured horizontal record compartments."""

from collections import defaultdict
from os import environ
from pathlib import Path

from .raster_ocr import read_windows_pages


_MAX_ROWS = 96
_WINDOWS_SCALES = (32, 40)


def faint_record_frames(luminance, runs, np):
    """Recover thin mid-gray frames whose corner pixels do not close the rules."""
    ink = luminance < 183
    spans = set()
    for row in ink:
        spans.update((int(left), int(stop - 1)) for left, stop in runs(row, np) if stop - left >= 37)
        if len(spans) > 250:
            return {}
    frames = {}
    for left, right in sorted(spans):
        rails = ink[:, left] & ink[:, right]
        for top, stop in runs(rails, np):
            if not 27 <= stop - top <= 600:
                continue
            first, last = max(0, int(top) - 2), min(len(ink), int(stop) + 2)
            horizontal = ink[first:last, left + 2:right - 1].all(axis=1)
            strips = [(first + int(a), first + int(b - 1)) for a, b in runs(horizontal, np)]
            if len(strips) < 3 or strips[0][0] > top + 1 or strips[-1][1] < stop - 2:
                continue
            if any(b - a > 2 for a, b in strips) or any(c - b < 5 for (_, b), (c, _) in zip(strips, strips[1:])):
                continue
            a, b = strips[0][0], strips[-1][1]
            if ink[a + 2:b - 1, left + 3:right - 2].mean() > .30:
                continue
            box = (left, a, right, b)
            if not any(max(abs(v - w) for v, w in zip(box, other)) <= 2 for other in frames):
                frames[box] = strips[1:-1]
            if len(frames) >= 96:
                return frames
    return frames


def _header_badge(line, ink, np):
    occupied = np.flatnonzero(np.diff(ink.any(axis=0), prepend=False, append=False))
    if len(occupied) < 4:
        return None
    start, stop, next_start = map(int, occupied[:3])
    rows = np.flatnonzero(ink[:, start:stop].any(axis=1))
    height = int(rows[-1] - rows[0]) + 1
    width = stop - start
    if not 12 <= height <= 40 or not (.85 * height <= width <= 1.15 * height) or next_start - stop < 4:
        return None
    marker = line[int(rows[0]):int(rows[-1]) + 1, start:stop]
    if marker.ndim != 3:
        return None
    colored = np.ptp(marker, axis=2) >= 23
    if colored.mean() < .25:
        return None
    mask = ink[int(rows[0]):int(rows[-1]) + 1, start:stop] | colored
    waist = mask[height // 3:2 * height // 3].any(axis=0).sum()
    tips = max(mask[0].sum(), mask[-1].sum())
    if waist < .82 * width or tips >= .68 * width:
        return None
    return start, stop, int(rows[0]), height


def _line_crops(image, box, rules, np):
    from PIL import Image

    left, top, right, bottom = box
    starts, stops = zip(*rules) if rules else ((), ())
    for band, (y, stop) in enumerate(zip((top + 2, *(s + 2 for s in stops)), (*starts, bottom - 1))):
        x = left + 4
        if stop <= y or right - 3 <= x:
            continue
        interior = image.crop((x, y, right - 3, stop))
        pixels = np.asarray(interior.convert("L"))
        ink = pixels < min(168, int(np.median(pixels)) - 52)
        changes = np.flatnonzero(np.diff(ink.any(axis=1), prepend=False, append=False))
        for lo, hi in zip(changes[::2], changes[1::2]):
            line = ink[lo:hi].copy()
            badge = _header_badge(np.asarray(interior)[lo:hi], line, np) if band == 0 else None
            if badge:
                left_badge, right_badge, badge_top, badge_height = badge
                yield band, [x + left_badge, y + int(lo) + badge_top, right_badge - left_badge, badge_height], None
                line[:, :right_badge] = False
            rows, columns = np.where(line)
            if not len(columns):
                continue
            a, b = int(columns.min()), int(columns.max()) + 1
            if b - a < 5:
                continue
            top_text, bottom_text = int(lo + rows.min()), int(lo + rows.max()) + 1
            bounds = [x + a, y + top_text, b - a, bottom_text - top_text]
            yield band, bounds, Image.fromarray(pixels[top_text:bottom_text, a:b])


def _enlarge(image, height, width, max_scale, padding):
    from PIL import Image, ImageOps

    scale = min(max_scale, height / image.height, width / image.width)
    size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
    resized = ImageOps.autocontrast(image).resize(size, Image.Resampling.LANCZOS)
    return ImageOps.expand(resized, border=padding, fill=255)


def _clean(value):
    value = " ".join(value.split())
    if value and len(value) <= 500 and value.isprintable():
        return value
    return ""


def _read_windows_rows(images):
    prepared = [_enlarge(image, size, 260, 5, 12).convert("RGB")
                for image in images for size in _WINDOWS_SCALES]
    pages = read_windows_pages(prepared)
    return [_clean(" ".join(word["text"] for word in sorted(page, key=lambda word: word["x"])))
            if len({word["line"] for word in page}) <= 1 else "" for page in pages]


def _read_tesseract_rows(images):
    path = environ.get("DIAGRAMENGINE_TESSDATA")
    if not path or not images:
        return None
    path = Path(path)
    if not path.is_absolute() or not path.is_dir():
        raise ValueError("DIAGRAMENGINE_TESSDATA must identify an existing absolute Tesseract data directory")
    try:
        import tesserocr
    except ImportError as error:
        raise ValueError("DIAGRAMENGINE_TESSDATA requires the reconstruction-ocr extra") from error
    lang = environ.get("DIAGRAMENGINE_TESSLANG", "eng")
    try:
        results = []
        with tesserocr.PyTessBaseAPI(path=str(path), lang=lang, psm=tesserocr.PSM.SINGLE_LINE) as engine:
            for image in images:
                engine.SetImage(_enlarge(image, 36, 280, 6, 10))
                value = _clean(engine.GetUTF8Text())
                results.append((value, engine.MeanTextConf()))
        return results
    except (OSError, RuntimeError) as error:
        raise ValueError("The configured offline Tesseract engine could not read record text") from error


def _page_lines(words, bounds):
    left, top, width, height = bounds
    lines = defaultdict(list)
    for word in words:
        if (left <= word["x"] < word["x"] + word["w"] <= left + width and
                top <= word["y"] < word["y"] + word["h"] <= top + height):
            lines[word["line"]].append(word)
    return [
        (min(word["y"] for word in line),
         max(word["y"] + word["h"] for word in line),
         _clean(" ".join(word["text"] for word in sorted(line, key=lambda word: word["x"]))))
        for line in lines.values()
    ]


def _review_row(row, windows, tesseract, page):
    alternatives = [{"engine": "windows-ocr", "height": size, "text": value}
                    for size, value in zip(_WINDOWS_SCALES, windows) if value]
    if tesseract and tesseract[0]:
        value, confidence = tesseract
        alternatives.append({"engine": "tesseract", "confidence": confidence, "text": value})
    row["alternatives"] = alternatives
    if tesseract and tesseract[0] and (tesseract[1] >= 85 or tesseract[0] in windows):
        row["selected"] = tesseract[0]
    elif tesseract and tesseract[0] and any(windows):
        row["reason"] = "local OCR engines disagree"
    elif len(windows) == 2 and windows[0] and windows[0] == windows[1]:
        row["selected"] = windows[0]
    elif len(page) == 1 and page[0] in windows:
        row["selected"] = page[0]
    row["status"] = "review" if "selected" in row else "unresolved"


def merge_record_lines(rows, page_lines):
    """Prefer complete crop readings over overlapping full-page readings."""
    interval = [(row["bounds"][1], row["bounds"][1] + row["bounds"][3])
                for row in rows if "selected" in row]
    result = [(row["bounds"][1], row["selected"]) for row in rows if "selected" in row]
    result.extend((top, text) for top, bottom, text in page_lines
                  if text and all(max(top, lo) >= min(bottom, hi) for lo, hi in interval))
    return "\n".join(text for _, text in sorted(result))

def refine_record_labels(image, boxes, rules, nodes, words, np, *, native_scale=1, local_cards=()):
    """Keep local crop readings separate from page OCR and connector evidence."""
    compact_titles = native_scale > 1 and bool(environ.get("DIAGRAMENGINE_TESSDATA"))
    if not rules and not compact_titles and not local_cards:
        return {}
    records = {}
    pending = []
    for box, node in zip(boxes, nodes):
        local_card = box in local_cards and node["shape"] in ("rectangle", "roundrect", "polygon")
        if node["shape"] != "rectangle" and not local_card:
            continue
        dividers = rules.get(box, ())
        if not dividers and not local_card:
            left, top, right, bottom = box
            if not compact_titles or not (19 <= right - left <= 45 and 19 <= bottom - top < 35):
                continue
        crops = list(_line_crops(image, box, dividers, np))
        if not dividers and (not 1 <= len(crops) <= (4 if local_card else 1)):
            continue
        rows = []
        for band, bounds, crop in crops:
            row = {"band": band, "bounds": bounds, "status": "unresolved"}
            rows.append(row)
            if crop is None:
                row["reason"] = "separate colored header symbol"
            elif not 3 <= crop.height <= 32:
                row["reason"] = "glyph height outside supported range"
            elif len(pending) < _MAX_ROWS:
                pending.append((row, crop, box))
            else:
                row["reason"] = "per-image record OCR budget exhausted"
        if rows:
            records[node["id"]] = rows
    images = [crop for _, crop, _ in pending]
    windows = _read_windows_rows(images)
    tesseract = _read_tesseract_rows(images)
    page_by_box = {box: _page_lines(words, [box[0] + 1, box[1] + 1, box[2] - box[0] - 1, box[3] - box[1] - 1])
                   for box in {box for _, _, box in pending}}
    for i, (row, _, box) in enumerate(pending):
        _, y, _, height = row["bounds"]
        page = [text for top, bottom, text in page_by_box[box] if max(top, y) < min(bottom, y + height)]
        _review_row(row, windows[2 * i:2 * i + 2], tesseract[i] if tesseract is not None else None, page)
    for box, node in zip(boxes, nodes):
        rows = records.get(node["id"], ())
        if not any("selected" in row for row in rows):
            continue
        node["label"] = merge_record_lines(rows, page_by_box[box])[:500]
        lines = node["label"].split("\n")
        # Faithful keeps the measured frame dimensions. Reserve the native
        # label box's 12 px inset on each side and its ordinary line spacing.
        measured_font = native_scale * np.median([row["bounds"][3] for row in rows if "selected" in row]) / .77
        font = min(36, measured_font,
                   (node["width"] * native_scale - 24) / (.68 * max(1, max(map(len, lines)))),
                   (node["height"] * native_scale - 24) / (1.4 * len(lines)))
        node["font_size"] = max(6, round(float(font), 1))
        if box in rules:
            node["uncertainty"] = "Review the text read from local OCR, including measured record rows."
        elif box in local_cards:
            node["uncertainty"] = "Review the text read from enlarged local OCR crops."
        else:
            node["uncertainty"] = "Review the compact title read from a local OCR crop."
    return records
