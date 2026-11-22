"""Measure and fit reconstructed labels without changing their outlines."""

from math import hypot
from unicodedata import combining, east_asian_width


def measured_glyph_height(word, box, shape, ink, np):
    """Measure pigment after OCR has projected a word into the source image."""
    left, top, right, bottom = box
    x0 = max(left + 3, int(word["x"]))
    x1 = min(right - 2, int(word["x"] + word["w"]) + 1)
    y0 = max(top + 3, int(word["y"]))
    y1 = min(bottom - 2, int(word["y"] + word["h"]) + 1)
    if x0 >= x1 or y0 >= y1:
        return None
    pixels = ink[y0:y1, x0:x1]
    if shape in ("ellipse", "diamond"):
        ys, xs = np.ogrid[y0:y1, x0:x1]
        dx = (2 * xs - left - right) / (right - left)
        dy = (2 * ys - top - bottom) / (bottom - top)
        interior = dx ** 2 + dy ** 2 if shape == "ellipse" else abs(dx) + abs(dy)
        pixels = pixels & (interior < .84)
    rows, cols = np.nonzero(pixels)
    if len(rows) < 8 or np.ptp(cols) + 1 < max(3, .45 * word["w"]):
        return None
    height = int(np.ptp(rows)) + 1
    return height if max(4, .4 * word["h"]) <= height < word["h"] else None


def _advance(character):
    if combining(character):
        return 0
    if character.isspace() or character in "ilI.,:;!|'\x60":
        return .4
    if character in "MWmw@%&" or east_asian_width(character) in ("W", "F"):
        return 1.04
    return .73 if character.isupper() or character.isdigit() else .62


def ellipse_label_limit(label, width, height):
    """Bound plain text in both the native padded area and the curved outline."""
    lines = label.split("\n")
    advance = max(1, max(sum(map(_advance, line)) for line in lines)) * 1.04
    count = len(lines)
    # Browser and SVG reserve 12 px at each edge. Fit the measured glyph
    # rectangle in an inset ellipse as well so long lines miss its shoulders.
    padded = min((width - 24) / advance, (height - 24) / (1.4 * count))
    curved = 1 / hypot(advance / (width - 4), (1 + (count - 1) * 1.4) / (height - 4))
    return min(padded, curved)
