"""Recover locally corroborated free-standing titles as editable native text."""

from collections import defaultdict
from os import environ
from pathlib import Path
from statistics import median

from .raster_ocr import read_windows_pages
from .raster_record_text import _clean, _enlarge
from .reconstruction_structure_source import _bounds, _color, _intersection


def _headline_lines(observations, enclosures, width, height):
    owned = [_bounds(item) for item in (*observations["regions"], *enclosures)]
    lines = defaultdict(list)
    for word in observations["text"]:
        lines[word["line"]].append(word)
    candidates = []
    for line in lines.values():
        if not 2 <= len(line) <= 10 or any(word.get("region") is not None for word in line):
            continue
        words = sorted(line, key=lambda word: word["bounds"][0])
        lx, ty, rx, by = zip(*(_bounds(word) for word in words))
        box = (min(lx), min(ty), max(rx), max(by))
        left, top, right, bottom = box
        glyph = median([word["bounds"][3] for word in words])
        if not (13 <= glyph <= 44 and bottom - top <= 1.35 * glyph
                and right - left >= max(110, width * .11) and bottom <= max(48, min(120, height * .14))):
            continue
        if (max((start - stop for stop, start in zip(rx, lx[1:])), default=0) > glyph * 2.2
                or any(_intersection(box, region) > 0 for region in owned)):
            continue
        label = " ".join(word["text"] for word in words)
        count = sum(character.isalpha() for character in label)
        if count >= 8 and count >= .72 * len(label) and len(label) <= 100:
            candidates.append((glyph, right - left, box, label, words))
    return sorted(candidates, key=lambda item: (-item[0], -item[1], item[2]))[:2]


def _heading_crops(image_rgb, box, np):
    from PIL import Image

    left, top, right, bottom = box
    crop = image_rgb[top:bottom, left:right]
    if min(crop.shape[:2]) < 13:
        return None
    border = np.concatenate((image_rgb[max(0, top - 2):top, left:right].reshape(-1, 3),
                             image_rgb[bottom:bottom + 2, left:right].reshape(-1, 3)))
    if not len(border):
        return None
    background = np.median(border, axis=0)
    contrast = np.max(np.abs(crop.astype(np.int16) - background), axis=2)
    ink = contrast >= max(22, float(np.percentile(contrast, 70)))
    if not .12 <= ink.mean() <= .78:
        return None
    shade = np.uint8(255 - contrast * (255 / max(1, contrast.max())))
    return Image.fromarray(shade), _color(crop[ink], np)


def _read_heading_rows(crops):
    # Long, shallow titles become unreadable when fitted to the narrower
    # table-row OCR width. Preserve their glyph height in both readings.
    pictures = [_enlarge(crop, size, 1200, 4, 12).convert("RGB")
                for crop in crops for size in (26, 38)]
    return [_clean(" ".join(word["text"] for word in sorted(page, key=lambda word: word["x"])))
            if len({word["line"] for word in page}) <= 1 else ""
            for page in read_windows_pages(pictures)]


def _heading_type(label, width, height):
    from PIL import ImageFont

    fallback = {"font_size": round(height * 1.34, 1), "font_weight": 700}
    if not (windows := environ.get("WINDIR")):
        return fallback
    faces = (("Arial", "arialbd.ttf"), ("Arial Black", "ariblk.ttf"),
             ("Verdana", "verdanab.ttf"), ("Segoe UI", "segoeuib.ttf"))
    sizes = {round(height * ratio) for ratio in (1.25, 1.34, 1.45, 1.56)}
    fits = []
    for family, filename in faces:
        path = Path(windows, "Fonts", filename)
        for size in sorted(sizes):
            try:
                font = ImageFont.truetype(str(path), size)
            except OSError:
                break
            x, y, right, bottom = font.getbbox(label)
            if (right - x) > width + 5:
                continue
            error = abs((right - x) / width - 1) + .8 * abs((bottom - y) / height - 1)
            fits.append((error, size, family))
    if not fits:
        return fallback
    _, size, family = min(fits)
    return {"font_size": size, "font_family": family, "font_weight": 700}


def observe_headings(image_rgb, observations, enclosures, should_stop):
    """Return a corroborated page headline independently of container proposals."""
    import numpy as np

    height, width = image_rgb.shape[:2]
    if (not observations["regions"] or height * width > 2_000_000
            or observations.get("analysis", {}).get("transform") == "local_paper_illumination"
            or should_stop()):
        return []
    candidates = []
    for glyph, _, box, label, words in _headline_lines(observations, enclosures, width, height):
        crop = _heading_crops(image_rgb, box, np)
        if crop is not None:
            candidates.append((glyph, box, label, words, *crop))
    if not candidates or should_stop():
        return []
    readings = _read_heading_rows([crop for _, _, _, _, crop, _ in candidates])
    for (glyph, box, label, words, _, color), first, second in zip(candidates, readings[::2], readings[1::2]):
        if label != first or label != second:
            continue
        left, top, right, bottom = box
        x, y = max(0, left - 9), max(0, round((top + bottom - max(30, 1.7 * glyph)) / 2))
        bounds = [x, y, min(width, right + 9) - x, max(30, round(1.7 * glyph))]
        if y + bounds[3] > height:
            continue
        return [{"id": f"recovered-heading-{left}-{top}", "kind": "heading", "bounds": bounds, "parent": None,
                 "children": [], "label": label,
                 "style": {"fill_opacity": 0, "border_width": 0, "text_color": color,
                           **_heading_type(label, right - left, bottom - top)},
                 "evidence": {"method": "page_and_two_local_ocr_readings",
                              "glyph_bounds": [left, top, right - left, bottom - top],
                              "text": words, "local_reads": [first, second]}}]
    return []


def match_heading(heading, text):
    """Check whether a production render repeats this headline near its source location."""
    x, y, width, height = heading["evidence"]["glyph_bounds"]
    margin = max(6, round(height * .55))
    lines = defaultdict(list)
    for reading in text:
        left, top, right, bottom = _bounds(reading)
        if x - margin <= left < right <= x + width + margin and y - margin <= top < bottom <= y + height + margin:
            lines[reading["line"]].append(reading)
    for words in lines.values():
        words.sort(key=lambda word: word["bounds"][0])
        if " ".join(word["text"] for word in words) != heading["label"]:
            continue
        lx, ty, rx, by = zip(*(_bounds(reading) for reading in words))
        width_ratio = (max(rx) - min(lx)) / width
        height_ratio = (max(by) - min(ty)) / height
        if .65 <= width_ratio <= 1.12 and .65 <= height_ratio <= 1.45:
            return {"bounds": [min(lx), min(ty), max(rx) - min(lx), max(by) - min(ty)], "text": words}
    return None
