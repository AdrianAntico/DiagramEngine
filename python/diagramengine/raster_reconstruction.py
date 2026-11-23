"""Optional local interpreter for flowcharts with closed basic outlines."""

import math
import os
from itertools import combinations
from io import BytesIO
from hashlib import sha256
from pathlib import Path
from typing import NamedTuple

from .raster_block_arrows import block_arrow_routes, chromatic_backdrop
from .raster_boundary_routes import boundary_routes
from .raster_chromatic_frames import aligned_card_frames, chromatic_frames, read_frame_titles
from .raster_diagonals import curved_oval_routes, diagonal_oval_routes
from .raster_hollow_dashes import hollow_dashed_routes
from .raster_neutral_frames import _Frame, neutral_frames
from .raster_ocr import read_windows_words as _read_words
from .raster_open_routes import open_head_routes, same_stroke
from .raster_paper_rails import measured_paper_rails
from .raster_dash_paths import dashed_path_routes
from .raster_polygon_routes import polygon_arrow_routes
from .raster_record_text import faint_record_frames, merge_record_lines, refine_record_labels
from .raster_rounded_outlines import rounded_outline_review
from .raster_routes import _components, caption_routes, knockout_routes, outline_distances, orthogonal_routes, outside_shapes
from .raster_small_heads import small_filled_head
from .raster_typography import ellipse_label_limit, measured_glyph_height


_FRAME_SCHEMA = "diagramengine_rectification_candidate_v1"


class _SketchOutline(NamedTuple):
    points: tuple
    overlap: tuple


class _FlatPolygon(NamedTuple):
    points: tuple
    fill: tuple
    coverage: float
    rim_coverage: float
    frame: _Frame | None = None


class _Contour(NamedTuple):
    shape: str
    radius: int | None = None
    half_cap: float | None = None
    sketch: _SketchOutline | None = None
    local_notch: bool = False
    polygon: _FlatPolygon | None = None

    @property
    def points(self):
        if self.polygon is not None:
            return self.polygon.points
        return self.sketch.points if self.sketch is not None else None


_RECTANGLE = _Contour("rectangle")


def _runs(row, np):
    changes = np.flatnonzero(np.diff(row, prepend=False, append=False))
    return zip(changes[::2], changes[1::2])


def _contains(outer, inner, inset=3):
    x, y, right, bottom = outer
    a, b, c, d = inner
    return x + inset <= a and y + inset <= b and c + inset <= right and d + inset <= bottom


def _rectangles(ink, np, record_rules=None):
    rows = {}
    for y, row in enumerate(ink):
        for start, stop in _runs(row, np):
            if stop - start >= 37:
                rows.setdefault((int(start), int(stop - 1)), []).append(y)
    boxes = []
    trials = 0
    for (left, right), ys in rows.items():
        if len(ys) == 1:
            continue
        # Merge the adjacent scanlines of a single top or bottom stroke.
        strips = [[ys[0], ys[0]]]
        for y in ys[1:]:
            if y == strips[-1][1] + 1:
                strips[-1][1] = y
            else:
                strips.append([y, y])
        for (top, inside_top), (inside_bottom, bottom) in combinations(strips, 2):
            if bottom - top < 30:
                continue
            trials += 1
            if trials > 20000:
                raise ValueError("Screenshot is too dense for the offline rectangle interpreter")
            if inside_bottom - inside_top < 26:
                continue
            height = inside_bottom - inside_top + 1
            sides = ink[inside_top:inside_bottom + 1]
            if (sides[:, left:left + 3].any(axis=1).sum() < 0.96 * height or
                    sides[:, right - 2:right + 1].any(axis=1).sum() < 0.96 * height):
                continue
            interior = ink[inside_top + 1:inside_bottom, left + 3:right - 2]
            if interior.mean() > 0.30:
                continue
            boxes.append((left, top, right, bottom))
            if len(boxes) > 250:
                raise ValueError("Screenshot has too many rectangle candidates for offline interpretation")
    # Some antialiased borders produce overlapping candidate rectangles. Prefer
    # the exterior stroke of a near-match, while retaining real nested boxes.
    distinct = []
    for box in sorted(boxes, key=lambda b: (b[1], b[0], -b[3], -b[2])):
        if not any(max(abs(a - b) for a, b in zip(box, other)) <= 3 for other in distinct):
            distinct.append(box)
    return _shared_frame_rules(distinct, ink, np, record_rules)


def _shared_frame_rules(boxes, ink, np, record_rules):
    aligned = {}
    for box in boxes:
        aligned.setdefault((box[0], box[2]), []).append(box)
    result = []
    for (left, right), candidates in aligned.items():
        rails = ink[:, left:left + 3].any(axis=1) & ink[:, right - 2:right + 1].any(axis=1)
        measured, frames = set(), []
        for begin, end in _runs(rails, np):
            within = [box for box in candidates if begin <= box[1] < box[3] < end]
            if not within:
                continue
            measured.update(within)
            frames.append((min(box[1] for box in within), max(box[3] for box in within)))
            strips = [(int(begin + start), int(begin + stop - 1))
                      for start, stop in _runs(ink[begin:end, left + 2:right - 1].all(axis=1), np)]
            if len(strips) >= 3:
                top, bottom = strips[0][0], strips[-1][1]
                if bottom - top <= 4000 and top <= frames[-1][0] and bottom >= frames[-1][1]:
                    frame = (left, top, right, bottom)
                    result.append(frame)
                    if record_rules is not None:
                        record_rules[frame] = strips[1:-1]
                    continue
            result.extend(within)
        # A tolerant rectangle can span a narrow blank gap between aligned
        # boxes. Separate independently closed frames across that gap.
        for box in candidates:
            if box not in measured and sum(box[1] <= bottom and top <= box[3] for top, bottom in frames) < 2:
                result.append(box)
    return sorted(result, key=lambda box: (box[1], box[0], -box[3], -box[2]))


def _faint_enclosures(boxes, luminance, np):
    # Group walls are often translucent. Qualify softer outlines only as
    # containers of at least two independently established dark outlines.
    if len(boxes) < 2:
        return boxes
    threshold = min(205, np.median(luminance[[0, 0, -1, -1], [0, -1, 0, -1]]) - 50)
    if threshold <= 155:
        return boxes
    try:
        candidates = _rectangles(luminance < threshold, np)
    except ValueError:
        return boxes
    known = set(boxes)
    enclosures = [candidate for candidate in candidates if candidate not in known and
                  not any(max(abs(a - b) for a, b in zip(candidate, box)) <= 3 for box in boxes) and
                  sum(_contains(candidate, box) for box in boxes) >= 2]
    if len(boxes) + len(enclosures) > 250:
        return boxes
    return sorted(boxes + enclosures, key=lambda box: (box[1], box[0], -box[3], -box[2]))


def _overlap(first, second):
    a, b, c, d = first
    x, y, right, bottom = second
    return max(a, x) <= min(c, right) and max(b, y) <= min(d, bottom)


def _radial_profile(region, shape, np, *, local_notches=False):
    # Test both envelopes. Matching area or one section alone also admits
    # capsules, rounded rectangles and shapes with a missing quadrant.
    height, width = region.shape
    cross = (2 * np.arange(height) + 1 - height) / height
    sample = np.abs(cross) <= 0.87
    radial = np.abs(cross[sample])
    half_span = width / 2 * (1 - radial if shape == "diamond" else np.sqrt(1 - radial ** 2))
    middle = (width - 1) / 2
    edges = np.column_stack((region.argmax(axis=1), width - 1 - region[:, ::-1].argmax(axis=1)))
    error = edges[sample] - np.column_stack((middle - half_span, middle + half_span))
    if (abs(error) <= 2.5).mean() < 0.96:
        return False
    if not local_notches:
        return abs(error).max() <= (5 if shape == "diamond" else 4)
    # In a closed ellipse, a contacting arrow tip can cut briefly into the
    # light field. Keep its measured envelope only for short inward notches
    # while retaining the full outward limit and both envelope fits.
    inward = error * np.array([1, -1])
    return inward.min() >= -4 and inward.max() <= 6 and all(
        stop - start <= 4 for side in inward.T for start, stop in _runs(side > 4, np))


def _outline_extents(region, ink, left, top, shape, np, *, limit=12):
    # Estimate the outer cardinal positions from nearby outline strips.
    # Ignore strokes longer than the outline could be at these sections,
    # such as a shaft meeting a cardinal point.
    center = (region.shape[0] - 1) / 2
    rows = np.flatnonzero(abs(np.arange(region.shape[0]) - center) <= max(2, 0.08 * region.shape[0]))
    distances = [[], []]
    candidates = [[], []]
    probes = np.arange(1, limit + 1)
    for y in rows:
        inside = np.flatnonzero(region[y]) + left
        if len(inside) == 0:
            continue
        for values, gaps, x, sign in zip(candidates, distances, (inside[0], inside[-1]), (-1, 1)):
            indices = x + sign * probes
            indices = indices[(indices >= 0) & (indices < ink.shape[1])]
            first_clear = np.flatnonzero(~ink[top + y, indices])
            if len(first_clear) and first_clear[0] > 0:
                values.append(x + sign * first_clear[0])
                gaps.append(first_clear[0])
    if min(map(len, candidates)) < 2:
        return None
    if shape == "ellipse":
        return min(candidates[0]), max(candidates[1])
    if shape == "diamond":
        return (left - int(np.rint(np.median(distances[0]))),
                left + region.shape[1] - 1 + int(np.rint(np.median(distances[1]))))
    return tuple(int(np.rint(np.median(values))) for values in candidates)


def _corner_radius(region, np):
    height, width = region.shape
    near = np.minimum(np.arange(height), np.arange(height)[::-1]) + 0.5
    opening = np.column_stack((region.argmax(axis=1), region[:, ::-1].argmax(axis=1)))
    if min(*opening[0], *opening[-1]) < 2:
        return None
    radii = np.arange(6, min(200, int(0.35 * min(width, height))) + 1)[:, None]
    if not radii.size:
        return None
    insets = radii - np.sqrt(radii ** 2 - np.maximum(radii - near, 0) ** 2)
    error = np.abs(insets[:, :, None] - opening)
    best = error.mean(axis=(1, 2)).argmin()
    if error[best].max() <= 4 and (error[best] <= 2.5).mean() >= 0.96:
        return int(radii[best, 0])
    return None


def _flat_profile(region, np):
    edges = np.column_stack((region.argmax(axis=1), region[:, ::-1].argmax(axis=1)))
    return (edges <= 1).mean() >= 0.97 and edges.max() <= 6


def _enclosed_outline(region, density, np):
    if 0.42 <= density <= 0.54:
        if _radial_profile(region, "diamond", np) and _radial_profile(region.T, "diamond", np):
            return _Contour("diamond")
    if 0.55 <= density <= 0.82:
        if _radial_profile(region, "ellipse", np) and _radial_profile(region.T, "ellipse", np):
            return _Contour("ellipse")
        if all(_radial_profile(axis, "ellipse", np, local_notches=True) for axis in (region, region.T)):
            return _Contour("ellipse", local_notch=True)
    if density >= 0.85:
        if _flat_profile(region, np) and _flat_profile(region.T, np):
            return _RECTANGLE
        horizontal, vertical = _corner_radius(region, np), _corner_radius(region.T, np)
        if horizontal is not None and vertical is not None and abs(horizontal - vertical) <= 3:
            return _Contour("roundrect", round((horizontal + vertical) / 2))
    return None


def _polygon_clearance(x, y, points, np):
    distance = float("inf")
    for (ax, ay), (bx, by) in zip(points, (*points[1:], points[0])):
        dx, dy = bx - ax, by - ay
        normal = (dx * (y - ay) - dy * (x - ax)) / math.hypot(dx, dy)
        distance = np.minimum(distance, normal)
    return distance


def _sketch_sides(region, ink, left, top, np):
    height, width = region.shape
    y = np.arange(height)
    low = region.argmax(axis=1)
    high = width - 1 - region[:, ::-1].argmax(axis=1)
    middle = (y >= .20 * height) & (y < .80 * height)
    sides = []
    for envelope, direction in ((low, -1), (high, 1)):
        samples = envelope[middle]
        slope, intercept = np.polyfit(y[middle], samples, 1)
        predicted = slope * y[middle] + intercept
        error = abs(samples - predicted)
        if abs(slope) > .28 or np.quantile(error, .9) > max(2.5, .04 * width):
            return None
        # Measure pen width from the visible rail outwards. An intersecting
        # shaft can hide a few samples but cannot set the fitted stroke.
        pixels = samples[:, None] + left + direction * np.arange(1, 10)
        bounded = (pixels >= 0) & (pixels < ink.shape[1])
        paint = ink[top + y[middle, None], pixels.clip(0, ink.shape[1] - 1)]
        clear = bounded & ~paint
        first = clear.argmax(axis=1)
        visible = clear.any(axis=1) & (first > 0)
        if visible.mean() < .75:
            return None
        sides.append((float(slope), float(intercept), float(np.median(first[visible]))))
    return sides


def _sketch_outline(region, ink, left, top, density, np):
    # Start with a genuine closed interior. Four stable, nearly perpendicular
    # sides must explain its horizontal and vertical envelopes independently.
    height, width = region.shape
    if density < .62 or max(width / height, height / width) > 5:
        return None
    vertical = _sketch_sides(region, ink, left, top, np)
    horizontal = _sketch_sides(region.T, ink.T, top, left, np)
    if vertical is None or horizontal is None:
        return None
    if any(abs(a + b) > .33 for a, _, _ in vertical for b, _, _ in horizontal):
        return None

    def corners(outer):
        points = []
        for vx, hy in ((0, 0), (1, 0), (1, 1), (0, 1)):
            a, b, tx = vertical[vx]
            c, d, ty = horizontal[hy]
            if outer:
                b += (2 * vx - 1) * tx
                d += (2 * hy - 1) * ty
            x = (a * d + b) / (1 - a * c)
            points.append((x, c * x + d))
        return tuple(points)

    inner = corners(False)
    # A long capsule can explain most of the sampled side envelopes while
    # supplying no corner evidence. Require every intersection to approach
    # the actual closed interior within a small rounded-corner tolerance.
    radius = max(5, .14 * min(width, height))
    for x, y in inner:
        l, r = max(0, math.floor(x - radius)), min(width, math.ceil(x + radius + 1))
        t, b = max(0, math.floor(y - radius)), min(height, math.ceil(y + radius + 1))
        rows, columns = np.nonzero(region[t:b, l:r])
        if not ((columns + l - x) ** 2 + (rows + t - y) ** 2 <= radius ** 2).any():
            return None
    ys, xs = np.ogrid[:height, :width]
    predicted = _polygon_clearance(xs, ys, inner, np) >= 0
    overlap = []
    for field, fit in ((region, predicted), (region.T, predicted.T)):
        position = np.arange(field.shape[1])[None, :]
        low = field.argmax(axis=1)[:, None]
        high = field.shape[1] - 1 - field[:, ::-1].argmax(axis=1)[:, None]
        observed = (position >= low) & (position <= high) & field.any(axis=1)[:, None]
        overlap.append(float(np.count_nonzero(observed & fit) / np.count_nonzero(observed | fit)))
    if min(overlap) < .88:
        return None
    outer = tuple((x + left, y + top) for x, y in corners(True))
    # The observed field defines the coordinate frame even when a nearly
    # straight fit misses a single hand-drawn corner by a few pixels.
    box = (math.floor(min(x for x, _ in outer)), math.floor(min(y for _, y in outer)),
           math.ceil(max(x for x, _ in outer)), math.ceil(max(y for _, y in outer)))
    if (box[0] < 0 or box[1] < 0 or box[2] >= ink.shape[1] or box[3] >= ink.shape[0] or
            box[2] - box[0] < 36 or box[3] - box[1] < 30):
        return None
    return box, _SketchOutline(outer, tuple(overlap))


def _outline_paint(ink, rgb, side, start, stop, np):
    if side < 2 or side + 3 > ink.shape[1] or start < 0 or stop > ink.shape[0]:
        return None
    strip = ink[start:stop, side - 2:side + 3]
    if len(strip) == 0 or strip.any(axis=1).mean() < .75:
        return None
    return np.median(rgb[start:stop, side - 2:side + 3][strip], axis=0)


def _outline_side_palette(box, ink, rgb, np):
    left, top, right, bottom = box

    def sides(mask, pixels, first, last, low, high):
        center = (first + last) // 2
        radius = max(3, min(18, (last - first) // 5))
        return [_outline_paint(mask, pixels, side, center - radius, center + radius + 1, np)
                for side in (low, high)]

    colors = (sides(ink, rgb, top, bottom, left, right) +
              sides(ink.T, rgb.swapaxes(0, 1), left, right, top, bottom))
    return None if any(color is None for color in colors) else np.array(colors)


def _continuing_paint(ink, rgb, side, start, stop, observed, np):
    color = _outline_paint(ink, rgb, side, start, stop, np)
    return color is not None and np.max(np.abs(color - observed)) <= 22


def _crossed_wire_cell(cell, ink, rgb, np):
    """Two continuous rails crossing an independently painted crossbar form a cell."""
    colors = _outline_side_palette(cell, ink, rgb, np)
    if colors is None:
        return False
    left, top, right, bottom = cell
    for box, mask, pixels, palette in (
            (cell, ink, rgb, colors),
            ((top, left, bottom, right), ink.T, rgb.swapaxes(0, 1), colors[[2, 3, 0, 1]])):
        x1, y1, x2, y2 = box
        rails = tuple(zip((x1, x2), palette[:2]))
        if not all(_continuing_paint(mask, pixels, side, low, high, color, np)
                   for side, color in rails for low, high in ((y1 - 12, y1 - 2), (y2 + 3, y2 + 13))):
            continue
        for y, color in zip((y1, y2), palette[2:]):
            if min(np.abs(palette[:2] - color).max(axis=1)) < 36:
                continue
            if all(_continuing_paint(mask.T, pixels.swapaxes(0, 1), y, low, high, color, np)
                   for low, high in ((x1 - 12, x1 - 2), (x2 + 3, x2 + 13))):
                return True
    return False


def _attached_wire_cell(cell, adjacent, ink, rgb, np):
    """Distinguish a colored wire cell from the real card sharing one wall."""
    # In either orientation a real border covers the entire side shared with
    # the cell. The two 'walls' perpendicular to that side must both continue
    # in their original pigment beyond the other end of the apparent box.
    for owner, candidate, mask, pixels in (
            (adjacent, cell, ink, rgb),
            ((adjacent[1], adjacent[0], adjacent[3], adjacent[2]),
             (cell[1], cell[0], cell[3], cell[2]), ink.T, rgb.swapaxes(0, 1))):
        a, b, c, d = owner
        left, top, right, bottom = candidate
        if a > left - 3 or c < right + 3:
            continue
        if 0 <= d - top <= 1:
            start, stop = bottom + 3, bottom + 13
        elif 0 <= bottom - b <= 1:
            start, stop = top - 12, top - 2
        else:
            continue
        palette = _outline_side_palette(candidate, mask, pixels, np)
        border = _outline_side_palette(owner, mask, pixels, np)
        if palette is None or border is None or np.ptp(border, axis=0).max() > 22:
            continue
        # A mixed-pigment enclosure can also be an authored node. Retain the
        # original ambiguity unless both outward continuations support wires.
        if np.ptp(palette, axis=0).max() < 36:
            continue
        if all(_continuing_paint(mask, pixels, side, start, stop, color, np)
               for side, color in zip((left, right), palette[:2])):
            return True
    return False


def _enclosed_outlines(ink, boxes, np, *, compact=False, rgb=None):
    candidates = {}
    compact_candidates = set()
    budget = 2 * ink.size
    # Even when arrows meet the outside border, the enclosed field stays
    # a separate connected component. Open outlines share the background.
    for component in _components(_runs(~row, np) for row in ink):
        top, bottom = component[0][0], component[-1][0]
        left = min(begin for _, begin, _ in component)
        right = max(end for _, _, end in component) - 1
        width, height = right - left + 1, bottom - top + 1
        if min(left, top) < 2 or right >= ink.shape[1] - 2 or bottom >= ink.shape[0] - 2:
            continue
        short = compact and (min(width, height) < 28 or width < 35)
        if min(width, height) < (18 if compact else 28) or max(width / height, height / width) > (3 if short else 12):
            continue
        if short and any(_contains(box, (left, top, right, bottom), inset=2) for box in boxes):
            continue
        if any(_overlap(box, (left, top, right, bottom)) and
               not _contains(box, (left, top, right, bottom), inset=6) for box in boxes):
            continue
        density = sum(end - begin for _, begin, end in component) / (width * height)
        if density < 0.42:
            continue
        budget -= width * height
        if budget < 0:
            break
        region = np.zeros((height, width), dtype=bool)
        for y, begin, end in component:
            region[y - top, begin - left:end - left] = True
        model = _enclosed_outline(region, density, np)
        if model is None and (sketch := _sketch_outline(region, ink, left, top, density, np)) is not None:
            outline, measured = sketch
            if not any(_overlap(box, outline) and not _contains(box, outline) for box in boxes):
                candidates[outline] = _Contour("polygon", sketch=measured)
                if len(candidates) + len(boxes) > 250:
                    raise ValueError("Screenshot has too many outline candidates for offline interpretation")
            continue
        if model is None:
            continue
        shape, radius = model.shape, model.radius
        if shape in ("ellipse", "diamond") and max(width / height, height / width) > 5:
            continue
        limit = 5 if short else 12
        xs = _outline_extents(region, ink, left, top, shape, np, limit=limit)
        ys = _outline_extents(region.T, ink.T, top, left, shape, np, limit=limit)
        if xs is None or ys is None:
            continue
        outline = tuple(map(int, (xs[0], ys[0], xs[1], ys[1])))
        if outline[2] - outline[0] < 36 or outline[3] - outline[1] < 30:
            # Compact digital symbols need a complete enclosed field and both
            # fitted outlines. Tiny diamonds remain ambiguous with markers.
            if not compact or shape not in ("rectangle", "ellipse") or model.local_notch:
                continue
            if density < (.90 if shape == "rectangle" else .67):
                continue
            if min(outline[2] - outline[0], outline[3] - outline[1]) < 19:
                continue
            short = True
        if any(_overlap(box, outline) and not _contains(box, outline) for box in boxes):
            continue
        if radius is not None:
            radius = min(200, radius + round(np.median([left - xs[0], top - ys[0],
                                                       xs[1] - right, ys[1] - bottom])))
            model = model._replace(radius=radius)
        candidates[outline] = model
        if short:
            compact_candidates.add(outline)
        if len(candidates) + len(boxes) > 250:
            raise ValueError("Screenshot has too many outline candidates for offline interpretation")
    if rgb is not None:
        # Connected routing can bound a spurious field beside a real shape.
        # Resolve this only with observed pigment and two extended shafts.
        rejected = {cell for cell, model in candidates.items()
                    if model.shape == "rectangle" and (
                        _crossed_wire_cell(cell, ink, rgb, np) or any(
                            neighbor != cell and other.shape in ("rectangle", "roundrect") and _overlap(cell, neighbor)
                            and _attached_wire_cell(cell, neighbor, ink, rgb, np)
                            for neighbor, other in candidates.items()))}
        for cell in rejected:
            del candidates[cell]
    # A compact mark entirely inside another measured shape may be a badge.
    return {outline: model for outline, model in candidates.items()
            if (outline not in compact_candidates or not any(
                _contains(other, outline) for other in (*boxes, *candidates)))
            and not any(outline != other and _overlap(outline, other)
                       and not _contains(outline, other) and not _contains(other, outline) for other in candidates)}


def _peripheral_badge(inner, outer):
    left, top, right, bottom = inner
    x, y, r, b = outer
    return (_contains(outer, inner) and right - left <= .36 * (r - x)
            and bottom - top <= .55 * (b - y) and left - x <= .16 * (r - x)
            and top - y <= .18 * (b - y))


def _capsule_half_cap(region, np):
    # Fit one symmetric cap against both horizontal envelopes, then verify
    # the independent vertical envelopes against the same ellipse and rails.
    height, width = region.shape
    y = (2 * np.arange(height) + 1 - height) / height
    ramp = 1 - np.sqrt(1 - y ** 2)
    measured = np.column_stack((region.argmax(axis=1), region[:, ::-1].argmax(axis=1)))
    sample = (np.abs(y) > .2) & (np.abs(y) < .93)
    half_cap = float(np.dot(measured[sample].mean(axis=1), ramp[sample]) /
                     np.dot(ramp[sample], ramp[sample]))
    if not .35 * height <= half_cap <= .9 * height:
        return None
    row_error = np.abs(measured - ramp[:, None] * half_cap)[np.abs(y) < .93]
    x = np.abs(2 * np.arange(width) + 1 - width) / width
    offset = np.maximum(0, (x * width / 2 - (width / 2 - half_cap)) / half_cap)
    expected = height / 2 * (1 - np.sqrt(np.maximum(0, 1 - offset ** 2)))
    measured = np.column_stack((region.argmax(axis=0), region[::-1].argmax(axis=0)))
    column_error = np.abs(measured - expected[:, None])[x < .95]
    if all((error <= 2.5).mean() >= .96 and error.max() <= 4
           for error in (row_error, column_error)):
        return half_cap / width
    return None


def _capsule_distance(x, y, half_cap, np):
    cap_offset = np.maximum(0, np.abs(x - .5) - (.5 - half_cap)) / half_cap
    return cap_offset ** 2 + (2 * y - 1) ** 2


def _capsule_vertices(half_cap):
    # Two straight rails and two sampled elliptical caps, in the existing
    # native polygon coordinate system. Coordinates lie in the outline box.
    vertices = []
    for center, start in ((1 - half_cap, -.5), (half_cap, .5)):
        for step in range(25):
            angle = math.pi * (start + step / 24)
            vertices.append([center + half_cap * math.cos(angle), .5 + .5 * math.sin(angle)])
    return vertices


def _solid_contours(rgb, luminance, existing, np):
    # Require measured geometry for flat fills without a dark outline.
    # A coarse palette only nominates visible color fields.
    sample = rgb[::3, ::3].astype(np.int16)
    corners = rgb[[0, 0, -1, -1], [0, -1, 0, -1]]
    background = np.median(corners, axis=0)
    if np.ptp(corners.astype(np.int16), axis=0).max() > 20:
        return {}
    distinct = (np.ptp(sample, axis=2) >= 16) & (np.max(abs(sample - background), axis=2) >= 24)
    colors = sample[distinct & (luminance[::3, ::3] >= 155)] // 8
    if not len(colors):
        return {}
    counts = np.bincount(colors[:, 0] * 1024 + colors[:, 1] * 32 + colors[:, 2])
    palette = sorted(np.flatnonzero(counts >= 80), key=lambda code: (-counts[code], code))[:3]
    result = {}
    budget = rgb.shape[0] * rgb.shape[1]
    for code in palette:
        levels = (code // 1024, code // 32 % 32, code % 32)
        mask = luminance >= 155
        for channel, level in zip(rgb.transpose(2, 0, 1), levels):
            mask &= (channel >= int(level) * 8 - 6) & (channel <= int(level) * 8 + 13)
        for component in _components(_runs(row, np) for row in mask):
            top, bottom = component[0][0], component[-1][0]
            left = min(begin for _, begin, _ in component)
            right = max(end for _, _, end in component) - 1
            width, height = right - left + 1, bottom - top + 1
            if width < 37 or height < 31 or max(width / height, height / width) > 5:
                continue
            if min(left, top) < 2 or right >= rgb.shape[1] - 2 or bottom >= rgb.shape[0] - 2:
                continue
            box = (left, top, right, bottom)
            if any(_overlap(box, other) and not _contains(other, box, inset=6) for other in existing):
                continue
            # Independent filled components can have intersecting bounding
            # boxes, for example adjacent diamonds at staggered heights.
            if any(max(abs(a - b) for a, b in zip(box, other)) <= 4 for other in result):
                continue
            area = sum(end - begin for _, begin, end in component)
            density = area / (width * height)
            possible_capsule = width >= 2.25 * height and density >= .76
            if not .39 <= density <= .81 and not possible_capsule:
                continue
            budget -= width * height
            if budget < 0:
                return result
            region = np.zeros((height, width), dtype=bool)
            for y, begin, end in component:
                region[y - top, begin - left:end - left] = True
            for shape, lower, upper in (("diamond", .39, .52), ("ellipse", .62, .81)):
                if lower <= density <= upper and _radial_profile(region, shape, np) and _radial_profile(region.T, shape, np):
                    result[box] = _Contour(shape)
                    break
            else:
                if possible_capsule and (half_cap := _capsule_half_cap(region, np)) is not None:
                    result[box] = _Contour("polygon", half_cap=half_cap)
            if len(existing) + len(result) > 250:
                raise ValueError("Screenshot has too many outline candidates for offline interpretation")
    return result


def _painted_hull(component):
    points = sorted({(x, y) for y, begin, end in component for x in (begin, end - 1)})

    def half(sequence):
        chain = []
        for x, y in sequence:
            while len(chain) >= 2:
                (ax, ay), (bx, by) = chain[-2:]
                if (bx - ax) * (y - ay) > (by - ay) * (x - ax):
                    break
                chain.pop()
            chain.append((x, y))
        return chain[:-1]

    hull = half(points) + half(reversed(points))
    # Pixel stair steps add near-collinear vertices. Remove only subpixel
    # deviations before comparing the fitted interior with the source paint.
    def deviation(index):
        (x, y), (ax, ay), (bx, by) = hull[index], hull[index - 1], hull[(index + 1) % len(hull)]
        dx, dy = bx - ax, by - ay
        return abs(dx * (y - ay) - dy * (x - ax)) / math.hypot(dx, dy)

    while len(hull) > 3:
        index = min(range(len(hull)), key=deviation)
        if deviation(index) > 1.1:
            break
        hull.pop(index)
    return tuple(hull)


def _flat_polygons(rgb, existing, np):
    # Coarse color bins nominate connected islands in a uniform light field.
    # The measured polygon and its fill still come from the full-resolution
    # paint. Connections require independently measured stroke evidence.
    corners = rgb[[0, 0, -1, -1], [0, -1, 0, -1]].astype(np.int16)
    if corners.min() < 220 or np.ptp(corners, axis=0).max() > 16:
        return {}
    sample = rgb[::2, ::2].astype(np.int16)
    background = np.median(corners, axis=0)
    distinct = (np.ptp(sample, axis=2) >= 18) & (np.max(abs(sample - background), axis=2) >= 24)
    colors = sample[distinct] // 16
    if not len(colors):
        return {}
    counts = np.bincount(colors[:, 0] * 256 + colors[:, 1] * 16 + colors[:, 2])
    palette = sorted(np.flatnonzero(counts >= 18), key=lambda code: (-counts[code], code))[:56]
    result = {}
    budget = rgb.shape[0] * rgb.shape[1]
    minimum_width, minimum_height = (36, 30) if existing else (12, 8)
    for code in palette:
        levels = (code // 256, code // 16 % 16, code % 16)
        field = np.ones(rgb.shape[:2], dtype=bool)
        for channel, level in zip(rgb.transpose(2, 0, 1), levels):
            field &= (channel >= int(level) * 16) & (channel <= int(level) * 16 + 15)
        for component in _components(_runs(row, np) for row in field):
            left, top = min(begin for _, begin, _ in component), component[0][0]
            right, bottom = max(end for _, _, end in component) - 1, component[-1][0]
            width, height = right - left, bottom - top
            if not (minimum_width <= width <= 1000 and minimum_height <= height <= 1000):
                continue
            if max(width / height, height / width) > 7 or min(left, top) < 2:
                continue
            if right >= rgb.shape[1] - 2 or bottom >= rgb.shape[0] - 2:
                continue
            box = (left, top, right, bottom)
            if any(_overlap(box, other) for other in existing):
                continue
            if any(box[:2] == other[:2] or max(abs(a - b) for a, b in zip(box, other)) <= 4 for other in result):
                continue
            budget -= (width + 1) * (height + 1)
            if budget < 0 or len(existing) + len(result) >= 250:
                return result
            area = sum(end - begin for _, begin, end in component)
            if area < .3 * (width + 1) * (height + 1):
                continue
            points = _painted_hull(component)
            if not 3 <= len(points) <= 10:
                continue
            ys, xs = np.ogrid[top:bottom + 1, left:right + 1]
            clearance = _polygon_clearance(xs, ys, points, np)
            region = np.zeros(clearance.shape, dtype=bool)
            for y, begin, end in component:
                region[y - top, begin - left:end - left] = True
            # Internal lettering can interrupt the paint. Independently
            # check the narrow inner rim to rule out hulls spanning bites,
            # branches, an open border, or missing corners.
            interior = clearance >= 1
            rim = interior & (clearance <= 3)
            if not rim.any():
                continue
            coverage = float((region & interior).sum() / interior.sum())
            rim_coverage = float((region & rim).sum() / rim.sum())
            if coverage < .78 or rim_coverage < .96:
                continue
            if (region & (clearance >= -1)).sum() < .97 * area:
                continue
            fill = tuple(np.median(rgb[top:bottom + 1, left:right + 1][region], axis=0).astype(int))
            result[box] = _Contour("polygon", polygon=_FlatPolygon(points, fill, coverage, rim_coverage))
    return result


def _polygon_fit(polygon):
    fit = {"method": "flat-convex-polygon", "fill_coverage": round(polygon.coverage, 4),
           "rim_coverage": round(polygon.rim_coverage, 4)}
    if polygon.frame is not None:
        fit.update(method="neutral-double-frame", interior_bounds=list(polygon.frame.interior),
                   separated_sides=polygon.frame.separated_sides)
    return fit


def _local_backing_contours(rgb, luminance, existing, np):
    """Recover light filled ellipses on a measured flat, neutral backing."""
    height, width = luminance.shape
    corners = luminance[[0, 0, -1, -1], [0, -1, 0, -1]]
    if corners.min() < 235 or np.ptp(corners) > 12:
        return {}
    neutral = np.ptp(rgb, axis=2) <= 10
    sample = luminance[::3, ::3]
    distinct = neutral[::3, ::3] & (sample >= 170) & (sample <= corners.min() - 28)
    counts = np.bincount((sample[distinct] // 8).astype(int), minlength=32)
    palette = sorted(np.flatnonzero(counts >= 120), key=lambda code: (-counts[code], code))[:2]

    def bounds(component):
        return (min(begin for _, begin, _ in component), component[0][0],
                max(end for _, _, end in component) - 1, component[-1][0])

    result = {}
    panel_area_budget = height * width
    for level in palette:
        gray = neutral & (luminance >= 8 * level - 4) & (luminance <= 8 * level + 11)
        for component in _components(_runs(row, np) for row in gray):
            x, y, right, bottom = bounds(component)
            if min(x, y) < 3 or right >= width - 3 or bottom >= height - 3:
                continue
            if right - x < 48 or bottom - y < 72:
                continue
            # Black paths can separate parts of the same colored panel into
            # different components. Extend only along continuous flat rails.
            while x > 3 and gray[y:bottom + 1, x - 1].mean() >= .9:
                x -= 1
            while right < width - 4 and gray[y:bottom + 1, right + 1].mean() >= .9:
                right += 1
            while y > 3 and gray[y - 1, x:right + 1].mean() >= .9:
                y -= 1
            while bottom < height - 4 and gray[bottom + 1, x:right + 1].mean() >= .9:
                bottom += 1
            box = (x, y, right, bottom)
            if box in result or any(_overlap(box, other) and not _contains(box, other)
                                    for other in (*existing, *result)):
                continue
            face = gray[y:bottom + 1, x:right + 1]
            edges = (face[0], face[-1], face[:, 0], face[:, -1])
            if face.mean() < .62 or any(edge.mean() < .9 for edge in edges):
                continue
            panel_area_budget -= face.size
            if panel_area_budget < 0:
                return result
            light = luminance[y:bottom + 1, x:right + 1]
            backing = float(np.median(light[face]))
            # At every rim require a discrete transition out to lighter
            # backing. Ignore the immediate anti-aliased fringe.
            exterior = (luminance[y - 2, x:right + 1], luminance[bottom + 2, x:right + 1],
                        luminance[y:bottom + 1, x - 2], luminance[y:bottom + 1, right + 2])
            if any((side >= backing + 24).mean() < .88 for side in exterior):
                continue
            bright = light >= backing + 24
            found = {}
            for island in _components(_runs(row, np) for row in bright):
                a, b, c, d = bounds(island)
                w, h = c - a + 1, d - b + 1
                outline = (x + a, y + b, x + c, y + d)
                if w < 37 or h < 31 or max(w / h, h / w) > 5 or not _contains(box, outline, inset=4):
                    continue
                if any(_overlap(outline, other) for other in (*existing, *found)):
                    continue
                density = sum(end - begin for _, begin, end in island) / (w * h)
                if not .62 <= density <= .81:
                    continue
                region = np.zeros((h, w), dtype=bool)
                for row, begin, end in island:
                    region[row - b, begin - a:end - a] = True
                if _radial_profile(region, "ellipse", np) and _radial_profile(region.T, "ellipse", np):
                    found[outline] = _Contour("ellipse")
            if len(found) >= 2:
                if len(existing) + len(result) + len(found) + 1 > 250:
                    return result
                result[box] = _Contour("rectangle")
                result.update(found)
    return result


def _hex(pixels, np, inverted=False):
    channels = np.median(pixels.reshape(-1, 3), axis=0)
    if inverted:
        channels = 255 - channels
    channels = channels.astype(int)
    return "#" + "".join(f"{x:02x}" for x in channels)


def _read_isolated_labels(image, candidates, ink, np):
    from PIL import Image, ImageOps

    # Re-read only intact central paint enclosed by an otherwise unread
    # outline. The contact sheet gives small glyphs room without moving the
    # image's geometry or letting a crop supply new branch captions.
    tiles = []
    columns, tile_width, tile_height = 5, 208, 200
    for index, (left, top, right, bottom), shape in candidates:
        width, height = right - left, bottom - top
        x0, x1 = (left + round(width * fraction) for fraction in (.22, .78))
        y0, y1 = (top + round(height * fraction) for fraction in (.22, .78))
        mask = ink[y0:y1, x0:x1]
        ys, xs = np.nonzero(mask)
        if not len(ys) or min(ys.min(), xs.min(), mask.shape[0] - 1 - ys.max(),
                              mask.shape[1] - 1 - xs.max()) < 2:
            continue
        if shape == "ellipse":
            field = ink[top:bottom + 1, left:right + 1]
            interior = field & (outline_distances(field.shape, shape, np) < .64)
            # An isolated first line does not qualify if other interior
            # markings were dropped altogether from the reading crop.
            if np.count_nonzero(interior) != np.count_nonzero(interior[y0 - top:y1 - top, x0 - left:x1 - left]):
                continue
        else:
            inset_x, inset_y = max(3, round(width * .13)), max(3, round(height * .13))
            interior = ink[top + inset_y:bottom - inset_y + 1, left + inset_x:right - inset_x + 1]
            if np.count_nonzero(interior) != len(ys):
                continue
        glyph_height = int(ys.max() - ys.min()) + 1
        crop = image.crop((x0, y0, x1, y1))
        scale = min(6, 76 / glyph_height, 170 / max(crop.size))
        if glyph_height < 5 or scale < 1.5:
            continue
        scaled = ImageOps.autocontrast(crop.convert("L"), cutoff=1).resize(
            tuple(round(value * scale) for value in crop.size), Image.Resampling.LANCZOS)
        column, row = len(tiles) % columns, len(tiles) // columns
        tiles.append((index, x0, y0, crop.size, column * tile_width + 15, row * tile_height + 15, scaled))
        if len(tiles) == 50:
            break
    if not tiles:
        return

    sheet = Image.new("RGB", (columns * tile_width, tile_height * (1 + (len(tiles) - 1) // columns)), "white")
    for _, _, _, _, x, y, scaled in tiles:
        sheet.paste(scaled, (x, y))
    for word in _read_words(sheet):
        wx, wy, ww, wh = (word[key] for key in ("x", "y", "w", "h"))
        column, row = int(wx) // tile_width, int(wy) // tile_height
        tile_index = row * columns + column
        if not (0 <= column < columns and 0 <= tile_index < len(tiles) and min(ww, wh) > 0):
            continue
        index, x0, y0, (width, height), x, y, scaled = tiles[tile_index]
        # Words assembled across two crops have no source-space reading.
        if not (x <= wx and wx + ww <= x + scaled.width and y <= wy and wy + wh <= y + scaled.height):
            continue
        sx, sy = width / scaled.width, height / scaled.height
        yield index, {**word, "x": x0 + (wx - x) * sx, "y": y0 + (wy - y) * sy,
                      "w": ww * sx, "h": wh * sy, "ocr_preparation": "isolated_region_scale"}


def _read_isolated_digits(image, candidates, ink, np):
    from PIL import Image, ImageDraw, ImageFont

    # Windows OCR often drops a single character on its own. Read the same
    # source pixels next to two separate words and demand agreement.
    try:
        font = ImageFont.truetype(str(Path(os.environ.get("SystemRoot", r"C:\Windows")) / "Fonts/times.ttf"), 42)
    except OSError:
        return
    tiles = []
    for index, (left, top, right, bottom) in candidates:
        field = ink[top:bottom + 1, left:right + 1]
        distances = outline_distances(field.shape, "ellipse", np)
        ys, xs = np.nonzero(field & (distances < .64))
        if not len(ys) or np.any(distances[ys, xs] >= .46):
            continue
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        width, height = x1 - x0, y1 - y0
        if height < 8 or not .38 <= width / height <= .90:
            continue
        glyph = field[y0:y1, x0:x1]
        if len(_components((_runs(row, np) for row in glyph), diagonal=True)) != 1:
            continue
        bounds = (left + x0, top + y0, left + x1, top + y1)
        crop = image.crop(bounds).resize((round(36 * width / height), 36), Image.Resampling.LANCZOS)
        tiles.append((index, bounds, crop))
        if len(tiles) == 24:
            break
    if not tiles:
        return

    words, tile_width, tile_height = ("LABEL", "COPY"), 245, 70
    sheet = Image.new("RGB", (len(words) * tile_width, len(tiles) * tile_height), "white")
    pen = ImageDraw.Draw(sheet)
    for row, (_, _, crop) in enumerate(tiles):
        for column, context in enumerate(words):
            x, y = column * tile_width + 16, row * tile_height + 14
            sheet.paste(crop, (x, y))
            pen.text((x + crop.width + 19, y + 34), context, fill="black", font=font, anchor="ls")
    cells = {}
    for word in _read_words(sheet):
        x, y, w, h = (word[key] for key in ("x", "y", "w", "h"))
        row, column = int(y) // tile_height, int(x) // tile_width
        if (0 <= row < len(tiles) and 0 <= column < len(words) and min(w, h) > 0
                and x + w <= (column + 1) * tile_width and y + h <= (row + 1) * tile_height):
            cells.setdefault((row, column), []).append(word)

    for row, (index, (left, top, right, bottom), crop) in enumerate(tiles):
        digits = []
        for column, context in enumerate(words):
            readings = sorted(cells.get((row, column), []), key=lambda word: word["x"])
            if len(readings) != 2:
                break
            digit, scaffold = readings
            x, y = column * tile_width + 16, row * tile_height + 14
            if (len(digit["text"]) != 1 or digit["text"] not in "23456789" or scaffold["text"].upper() != context
                    or digit["line"] != scaffold["line"] or scaffold["x"] < x + crop.width + 13
                    or not (x - 1 <= digit["x"] and digit["x"] + digit["w"] <= x + crop.width + 1
                            and y - 1 <= digit["y"] and digit["y"] + digit["h"] <= y + crop.height + 1)):
                break
            digits.append(digit["text"])
        if len(digits) == len(words) and len(set(digits)) == 1:
            yield index, {
                "text": digits[0], "x": left, "y": top, "w": right - left, "h": bottom - top,
                "ocr_preparation": "isolated_digit_context",
            }


def _boxes_to_nodes(boxes, rgb, ink, words, np, text_observations=None, *,
                    outlines=None, solid=None, inverted=False, image=None, native_scale=1, group_headers=()):
    outlines = outlines or {}
    solid = solid or set()
    ids = [f"node-{left}-{top}" for left, top, _, _ in boxes]
    parents = []
    for box in boxes:
        eligible = [i for i, candidate in enumerate(boxes)
                    if outlines.get(i, _RECTANGLE).shape in ("roundrect", "rectangle")
                    and _contains(candidate, box)]
        parents.append(min(eligible, key=lambda i: (boxes[i][2] - boxes[i][0]) *
                           (boxes[i][3] - boxes[i][1])) if eligible else None)
    containers = {parent for parent in parents if parent is not None}
    assigned, unassigned = [{} for _ in boxes], []

    def record_word(word, chosen):
        if chosen is not None:
            if word.get("deskewed"):
                shape = outlines.get(chosen, _RECTANGLE).shape
                height = measured_glyph_height(word, boxes[chosen], shape, ink, np)
                if height is not None:
                    word = {**word, "glyph_height": height}
            assigned[chosen].setdefault(word["line"], []).append(word)
        else:
            unassigned.append(word)
        if text_observations is not None:
            if len(text_observations) >= 5000:
                raise ValueError("Screenshot has too many text observations for evidence review")
            text_observations.append({
                "text": word["text"], "bounds": [word[k] for k in ("x", "y", "w", "h")],
                "line": word["line"], "region": ids[chosen] if chosen is not None else None,
                **({"ocr_preparation": word["ocr_preparation"]} if "ocr_preparation" in word else {}),
                **({"glyph_height": word["glyph_height"]} if "glyph_height" in word else {}),
            })

    for word in words:
        x, y = word["x"] + word["w"] / 2, word["y"] + word["h"] / 2
        eligible = []
        for i, (a, b, c, d) in enumerate(boxes):
            if not (a + 2 < x < c - 2 and b + 2 < y < d - 2):
                continue
            model = outlines.get(i, _RECTANGLE)
            shape, half_cap = model.shape, model.half_cap
            dx, dy = abs((2 * x - a - c) / (c - a)), abs((2 * y - b - d) / (d - b))
            if ((shape == "ellipse" and dx ** 2 + dy ** 2 > 0.93) or
                    (shape == "diamond" and dx + dy > 0.93) or
                    (half_cap is not None and
                     _capsule_distance((x - a) / (c - a), (y - b) / (d - b), half_cap, np) > .93) or
                    (model.points is not None and _polygon_clearance(x, y, model.points, np) < 1)):
                continue
            eligible.append(i)
        chosen = min(eligible, key=lambda i: (boxes[i][2] - boxes[i][0]) * (boxes[i][3] - boxes[i][1])) if eligible else None
        record_word(word, chosen)
    if image is not None:
        pending = ((i, box, outlines.get(i, _RECTANGLE).shape) for i, box in enumerate(boxes)
                   if not assigned[i] and i not in containers and
                   outlines.get(i, _RECTANGLE).shape in ("rectangle", "roundrect", "ellipse"))
        line_start = 1 + max((word["line"] for word in words), default=-1)
        for i, word in _read_isolated_labels(image, pending, ink, np):
            word["line"] += line_start
            record_word(word, i)
        ovals = [i for i in outlines if outlines[i].shape == "ellipse" and i not in containers]
        unread = [(i, boxes[i]) for i in ovals if not assigned[i]]
        oval_labels = [word["text"] for i in ovals for line in assigned[i].values() for word in line]
        if unread and oval_labels and all(label.isascii() and label.isdecimal() for label in oval_labels):
            line_start = max(line_start, 1 + max((line for region in assigned for line in region), default=-1))
            for offset, (i, word) in enumerate(_read_isolated_digits(image, unread, ink, np)):
                word["line"] = line_start + offset
                record_word(word, i)
    nodes = []
    for i, (left, top, right, bottom) in enumerate(boxes):
        model = outlines.get(i, _RECTANGLE)
        shape, radius, half_cap = model.shape, model.radius, model.half_cap
        if model.polygon is not None:
            light = border = np.asarray(model.polygon.fill).reshape(1, 3)
        elif model.sketch is not None:
            region = rgb[top:bottom + 1, left:right + 1]
            mask = ink[top:bottom + 1, left:right + 1]
            y, x = np.ogrid[top:bottom + 1, left:right + 1]
            clearance = _polygon_clearance(x, y, model.sketch.points, np)
            light = region[~mask & (clearance > 3)]
            border = region[mask & (abs(clearance) < 4)]
        elif shape in ("ellipse", "diamond"):
            region = rgb[top:bottom + 1, left:right + 1]
            mask = ink[top:bottom + 1, left:right + 1]
            distances = outline_distances(region.shape[:2], shape, np)
            light = region[~mask & (distances < 0.78)]
            border = region[mask & (distances >= 0.84) & (distances <= 1.08)]
        elif half_cap is not None:
            region = rgb[top:bottom + 1, left:right + 1]
            mask = ink[top:bottom + 1, left:right + 1]
            y, x = np.ogrid[:region.shape[0], :region.shape[1]]
            inside = _capsule_distance(x / (right - left), y / (bottom - top), half_cap, np)
            light = region[~mask & (inside < .78)]
            border = light
        else:
            region = rgb[top + 3:bottom - 2, left + 3:right - 2]
            light = region[~ink[top + 3:bottom - 2, left + 3:right - 2]]
            border = rgb[top, left:right + 1]
        lines = assigned[i].values()
        if i in containers and (left, top, right, bottom) in group_headers:
            first_child = min(boxes[index][1] for index, parent in enumerate(parents) if parent == i)
            header_stop = min(first_child, top + min(52, max(24, (bottom - top) / 4)))
            lines = [[word for word in line if word["y"] + word["h"] <= header_stop] for line in lines]
        label = "\n".join(
            " ".join(word["text"] for word in sorted(line, key=lambda word: word["x"]))
            for line in lines if line
        )
        box_text = [word for line in lines for word in line]
        node = {
            "id": ids[i], "label": label[:500], "x": left, "y": top,
            "width": right - left, "height": bottom - top,
            "shape": "group" if i in containers else shape,
            "fill": _hex(light, np, inverted),
            "border_color": _hex(light if i in solid else border, np, inverted),
            "uncertainty": "Review the text read by local OCR." if label else
                           "No text was read inside this outline. Verify whether it has a label.",
        }
        if radius is not None and i not in containers:
            node["radius"] = radius
        if half_cap is not None:
            node["vertices"] = _capsule_vertices(half_cap)
            node["uncertainty"] += " The measured capsule uses a sampled editable outline."
        if model.points is not None:
            node["vertices"] = [[round((x - left) / (right - left), 8),
                                 round((y - top) / (bottom - top), 8)] for x, y in model.points]
        if model.sketch is not None:
            node["uncertainty"] += " Four sides approximate this closed drawn outline. Review ports and arrows separately."
        if model.polygon is not None:
            node["uncertainty"] += " The filled polygon follows its measured color boundary. Review ports and arrows separately."
        if model.local_notch:
            node["uncertainty"] += " The ellipse is fitted around a short inward notch in the enclosed field."
        if i in solid:
            node["border_width"] = 0
        if model.polygon is not None and model.polygon.frame is not None:
            node["border_width"] = native_scale
            node["border_color"] = _hex(np.asarray([model.polygon.frame.border]), np)
            node["uncertainty"] += " The editable outline follows the outer rail. Review the interior double framing."
        if box_text:
            size = min(36, native_scale * np.median([word.get("glyph_height", word["h"]) for word in box_text]) / 0.77)
            minimum = 10
            if shape == "ellipse":
                limit = ellipse_label_limit(label, native_scale * node["width"], native_scale * node["height"])
                size = min(size, math.floor(limit * 10) / 10)
                minimum = 6
                if limit < minimum:
                    node["uncertainty"] += " This label may need a larger shape or shorter lines."
            elif i in outlines and i not in containers:
                # Keep the measured outline. Reserve the native label's padding
                # and the smaller label area inside a decision diamond.
                lines = label.split("\n")
                width = native_scale * node["width"] * (0.7 if shape in ("diamond", "polygon") else 1) - 24
                size = min(size, width / (0.62 * max(1, max(map(len, lines)))),
                           (native_scale * node["height"] - 24) / (1.4 * len(lines)))
            node["font_size"] = float(round(max(minimum, size), 1))
            text_ink = []
            for word in box_text:
                x, y = max(left + 3, int(word["x"])), max(top + 3, int(word["y"]))
                stop_x = min(right - 2, int(word["x"] + word["w"]) + 1)
                stop_y = min(bottom - 2, int(word["y"] + word["h"]) + 1)
                pixels = rgb[y:stop_y, x:stop_x]
                mask = ink[y:stop_y, x:stop_x]
                if model.polygon is not None:
                    different = np.max(abs(pixels.astype(np.int16) - model.polygon.fill), axis=2) >= 24
                    mask = mask & different
                ink_pixels = pixels[mask]
                if len(ink_pixels):
                    text_ink.append(ink_pixels)
            if text_ink:
                node["text_color"] = _hex(np.concatenate(text_ink), np, inverted)
        if parents[i] is not None:
            node["parent"] = ids[parents[i]]
        nodes.append(node)
    return nodes, containers, unassigned


def _head(mask, row, np):
    # In this view, the arrowhead points left toward column zero. Both wings
    # must broaden away from the tip and meet the solid shaft.
    width = min(mask.shape[1] // 2, 19)
    if width < 7:
        return False
    wings = []
    for dy in (3, 4, 5, 6):
        if row < dy or row + dy >= mask.shape[0]:
            continue
        upper = mask[row - dy, 1:width]
        lower = mask[row + dy, 1:width]
        overlap = np.flatnonzero(np.logical_and(upper, lower))
        if overlap.size:
            wings.append((dy, int(overlap[0]) + 1))
    # Parallel lines and vertical strokes at a crossing have no diagonal
    # progression away from the endpoint.
    return any(far_dy - near_dy >= 2 and far_x - near_x >= 2
               for (near_dy, near_x), (far_dy, far_x) in combinations(wings, 2))


def _tapered_head_end(mask, row, shaft_width, np, *, maximum_sample=None, radius=14):
    # A large triangle may fill the crossing probe near an endpoint. Only
    # exempt a centered taper that widens from the tip to one base and then
    # returns to the ordinary shaft within this bounded pixel neighborhood.
    length = min(3 * radius - 6, mask.shape[1] // 3 if maximum_sample is None else maximum_sample)
    if length < 23 or not radius <= row < mask.shape[0] - radius:
        return 0
    head = mask[row - radius:row + radius + 1, :length]
    upper = np.argmax(~head[:radius + 1][::-1], axis=0) - 1
    lower = np.argmax(~head[radius:], axis=0) - 1
    if (upper < 0).any() or (lower < 0).any():
        return 0
    widths = upper + lower + 1
    broad = list(_runs(widths > shaft_width + 2, np))
    if len(broad) != 1:
        return 0
    start, stop = broad[0]
    if not 0 < start < 20 < stop <= length - 3:
        return 0
    if ((np.abs(upper[:stop] - lower[:stop]) > 2).any()
            or (np.diff(upper[:stop]) < -1).any() or (np.diff(lower[:stop]) < -1).any()
            or (head[:, :stop].sum(axis=0) != widths[:stop]).any()):
        return 0
    return int(stop)


def _tip_blend(pixels, row, np):
    # The last pixel must contain the shaft's color over the same-column
    # backing. A genuinely empty or differently colored pixel stays empty.
    backing_samples = pixels[[row - 8, row - 5, row + 5, row + 8], -1]
    backing = np.median(backing_samples, axis=0)
    if np.abs(backing_samples - backing).max() > 12:
        return 0
    width = pixels.shape[1]
    foreground = np.median(pixels[row, width // 4:width // 2], axis=0)
    difference = backing - foreground
    norm = difference @ difference
    if norm < 1500:
        return 0
    observed = backing - pixels[row, -1]
    alpha = float((observed @ difference) / norm)
    if not 0.10 <= alpha <= 0.66 or np.abs(observed - alpha * difference).sum() > 6:
        return 0
    return alpha


def _shaft_rows(mask, pixels, np):
    midpoint = mask.shape[1] // 2
    central = mask[:, midpoint]
    strict = np.zeros(mask.shape[0], dtype=bool)
    strict[central] = mask[central].all(axis=1)
    for a, b in _runs(strict, np):
        if b - a <= 5:
            yield int((a + b - 1) // 2), int(b - a), None
    if mask.shape[1] < 47:
        return
    possible = central & (mask[:, 0] ^ mask[:, -1])
    if not possible.any():
        return
    interior = np.zeros(mask.shape[0], dtype=bool)
    interior[possible] = mask[possible, 1:-1].all(axis=1)
    for a, b in _runs(central, np):
        if b - a > 5 or strict[a:b].any():
            continue
        fits = []
        for row in range(max(14, a), min(b, mask.shape[0] - 14)):
            if not interior[row]:
                continue
            weak_start = not mask[row, 0]
            directed = mask[:, ::-1] if weak_start else mask
            fade = pixels[:, ::-1] if weak_start else pixels
            # Leave the existing bidirectional rule untouched and test the
            # head without adding any dark pixels to its observed geometry.
            if _head(directed, row, np):
                continue
            observed = directed[:, :-1][:, ::-1]
            if not _head(observed, row, np):
                continue
            taper = _tapered_head_end(observed, row, int(b - a), np, maximum_sample=observed.shape[1] // 2)
            if taper and (strength := _tip_blend(fade, row, np)):
                fits.append((strength, row, weak_start, taper))
        if fits and len({fit[2] for fit in fits}) == 1:
            _, row, weak_start, taper = max(fits)
            yield row, int(b - a), (weak_start, taper)


def _strokes(orientation, ink, free, rgb, first, last, np, include_headless, inverted, centered):
    left, top, right, bottom = first
    other_left, other_top, _, other_bottom = last
    start, stop = max(top, other_top) + 3, min(bottom, other_bottom) - 2
    if other_left - right < 17 or stop - start < 9:
        return
    mask = ink[start:stop, right + 1:other_left]
    pixels = rgb[start:stop, right + 1:other_left]
    for row, shaft_width, tip in _shaft_rows(mask, pixels, np):
        # A perpendicular line through the corridor needs explicit separation
        # evidence. A full-width binary shaft alone can conceal a crossing.
        position = start + row
        # Only cardinal attachments are supported on curved boundaries.
        if ((centered[0] and abs(2 * position - top - bottom) > 3) or
                (centered[1] and abs(2 * position - other_top - other_bottom) > 3)):
            continue
        across = (free[position - 7:position + 8, right + 21:other_left - 20]
                  if 7 <= row < mask.shape[0] - 7 else None)
        contact = None
        head_lengths = None
        compact = False
        if tip is not None:
            weak_start, taper = tip
            receiver = right if weak_start else other_left
            if not ink[position, receiver]:
                continue
            head_start, head_end = weak_start, not weak_start
            head_lengths = [taper + 1 if weak_start else None, taper + 1 if not weak_start else None]
            contact = {"end": "start" if weak_start else "end", "position": position, "pixels": 1}
        else:
            head_start, head_end = _head(mask, row, np), _head(mask[:, ::-1], row, np)
            if (not (head_start or head_end) and shaft_width <= 3 and mask.shape[1] >= 38 and
                    7 <= row < mask.shape[0] - 7 and ink[position, right] and ink[position, other_left]):
                middle = free[position - 6:position + 7, right + 12:other_left - 11]
                if not (middle[:4].any() or middle[-4:].any()):
                    lengths = (small_filled_head(mask, pixels, row, np),
                               small_filled_head(mask[:, ::-1], pixels[:, ::-1], row, np))
                    if any(lengths):
                        head_start, head_end = map(bool, lengths)
                        head_lengths = lengths
                        compact = True
        if not (head_start or head_end or include_headless):
            continue
        if across is not None and (crossings := np.flatnonzero(across.all(axis=0))).size:
            # The center column gives the actual shaft width when the
            # arrow tip narrows to one or two antialiased edge-contact pixels.
            shaft_width = next(int(last - first) for first, last in _runs(mask[:, mask.shape[1] // 2], np)
                               if first <= row < last)
            if shaft_width > 5:
                continue
            if contact:
                start_head, end_head = (length or 0 for length in head_lengths)
            else:
                start_head = _tapered_head_end(mask, row, shaft_width, np) if head_start else 0
                end_head = _tapered_head_end(mask[:, ::-1], row, shaft_width, np) if head_end else 0
                radius = min(28, row, mask.shape[0] - row - 1)
                # A visible filled triangle can be wider than the ordinary
                # crossing probe. Expand only for a continuously painted
                # contact and still require symmetric taper and return to shaft.
                if radius > 14:
                    if head_start and not start_head and ink[position, right]:
                        start_head = _tapered_head_end(mask, row, shaft_width, np, radius=radius)
                    if head_end and not end_head and ink[position, other_left]:
                        end_head = _tapered_head_end(mask[:, ::-1], row, shaft_width, np, radius=radius)
            columns = 20 + crossings
            if ((columns >= start_head) & (columns < mask.shape[1] - end_head)).any():
                continue
            head_lengths = [start_head or None, end_head or None]
        sides = ("right", "left") if orientation == "horizontal" else ("bottom", "top")
        anchors = (
            {"side": sides[0], "offset": 0.5 if centered[0] else (position - top) / (bottom - top)},
            {"side": sides[1], "offset": 0.5 if centered[1] else (position - other_top) / (other_bottom - other_top)},
        )
        color = _hex(rgb[position, right + 2:other_left - 1], np, inverted)
        yield anchors, (head_start, head_end), color, shaft_width, head_lengths, contact, compact


def _unique_receiver(contact, first, last, leaves, cardinal):
    # Reject a weak contact when two observed surfaces could receive the
    # same tip at the same coordinate. Preserve ordinary strong detections.
    weak_start = contact["end"] == "start"
    receiver = first if weak_start else last
    side = 2 if weak_start else 0
    row = contact["position"]
    return not any(index != receiver[4] and abs(box[side] - receiver[side]) <= 1
                   and box[1] + 3 <= row <= box[3] - 3
                   and (index not in cardinal or abs(2 * row - box[1] - box[3]) <= 3)
                   for *box, index in leaves)


def _dash_head(ink, pixels, row, color, np):
    # A broad endpoint is a head only if both diagonal wings use the
    # same paint as the repeated shaft. The contour can have its own color.
    width = min(38, ink.shape[1])
    paint = np.abs(pixels[:, :width].astype(np.int16) - color).max(axis=2) <= 32
    painted_ink = ink[:, :width] & paint
    return bool(painted_ink[row, 1:8].all()) and _head(painted_ink, row, np)


def _regular_dashes(runs, shaft_width, np):
    if len(runs) < 6:
        return False
    # The first dash can be clipped by the source contour. The last can
    # merge with the arrowhead. The interior provides four whole periods.
    widths = [b - a for a, b in runs[1:-1]]
    gaps = [b[0] - a[1] for a, b in zip(runs, runs[1:])]
    typical_width, typical_gap = np.median(widths), np.median(gaps)
    return (shaft_width + 2 <= typical_width <= 48 and 2 <= typical_gap <= 30
            and max(abs(width - typical_width) for width in widths) <= 2
            and max(abs(gap - typical_gap) for gap in gaps) <= 2)


def _dashed_strokes(orientation, ink, rgb, first, last, np, inverted, centered):
    _, top, right, bottom = first
    other_left, other_top, _, other_bottom = last
    start, stop = max(top, other_top) + 3, min(bottom, other_bottom) - 2
    if other_left - right < 44 or stop - start < 15:
        return
    mask = ink[start:stop, right + 1:other_left]
    pixels = rgb[start:stop, right + 1:other_left]
    contacts = np.flatnonzero(mask[:, 0] & mask[:, -1])
    occupied = np.count_nonzero(mask[contacts], axis=1) / mask.shape[1]
    possible = np.zeros(mask.shape[0], dtype=bool)
    possible[contacts[(.25 <= occupied) & (occupied <= .92)]] = True
    for a, b in _runs(possible, np):
        row = int((a + b - 1) // 2)
        position = start + row
        if b - a > 5 or not 7 <= row < mask.shape[0] - 7:
            continue
        if ((centered[0] and abs(2 * position - top - bottom) > 3) or
                (centered[1] and abs(2 * position - other_top - other_bottom) > 3)):
            continue
        if not (ink[position, right] and ink[position, other_left]):
            continue
        runs = [(int(x), int(y)) for x, y in _runs(mask[row], np)]
        if not _regular_dashes(runs, b - a, np):
            continue
        samples = np.concatenate([pixels[row, x + 1:y - 1] for x, y in runs[1:-1]])
        color = np.rint(np.median(samples, axis=0)).astype(np.int16)
        if np.abs(samples.astype(np.int16) - color).max() > 32:
            continue
        heads = (_dash_head(mask, pixels, row, color, np),
                 _dash_head(mask[:, ::-1], pixels[:, ::-1], row, color, np))
        if not any(heads):
            continue
        body_start = 19 if heads[0] else 0
        body_stop = mask.shape[1] - (19 if heads[1] else 0)
        # Reject perpendicular marks, parallel paint, and branches in the
        # corridor. Their relation to the repeating dashes is unknown.
        if (mask[row - 7:a - 1, body_start:body_stop].any() or
                mask[b + 1:row + 8, body_start:body_stop].any()):
            continue
        # A non-arrow end must still have a matching dash at the observed
        # contour. Exclude one antialiased pixel immediately against the box.
        first_sample = min(2, runs[0][1] - 1)
        last_sample = max(mask.shape[1] - 3, runs[-1][0])
        if any(not head and np.abs(pixels[row, index] - color).max() > 32
               for head, index in zip(heads, (first_sample, last_sample))):
            continue
        sides = ("right", "left") if orientation == "horizontal" else ("bottom", "top")
        anchors = (
            {"side": sides[0], "offset": 0.5 if centered[0] else (position - top) / (bottom - top)},
            {"side": sides[1], "offset": 0.5 if centered[1] else (position - other_top) / (other_bottom - other_top)},
        )
        evidence = {
            "position": position,
            "painted_runs": [[right + 1 + x, right + 1 + y] for x, y in runs],
        }
        yield anchors, heads, _hex(samples, np, inverted), int(b - a), evidence


def _hollow_dashed_strokes(orientation, ink, free, rgb, first, last, np, inverted, leaves):
    _, top, right, bottom, source = first
    other_left, other_top, _, other_bottom, target = last
    start, stop = max(top, other_top) + 3, min(bottom, other_bottom) - 2
    if other_left - right < 28 or stop - start < 15:
        return
    mask = free[start:stop, right + 1:other_left]
    pixels = rgb[start:stop, right + 1:other_left]
    contacts = (mask[:, 0] & mask[:, -1] &
                ink[start:stop, right] & ink[start:stop, other_left])
    for row, width, reverse, head_length, cavity, intervals, samples in hollow_dashed_routes(
            mask, pixels, contacts, np, lambda row: _runs(row, np)):
        position = start + row
        if any(index not in (source, target) and x0 < other_left and x1 > right and y0 <= position <= y1
               for x0, y0, x1, y1, index in leaves):
            continue
        a, b, length, span = cavity["cavity_bounds"]
        long = other_left - a - length if reverse else right + 1 + a
        cross = start + b
        sides = ("right", "left") if orientation == "horizontal" else ("bottom", "top")
        bounds = [long, cross, length, span] if orientation == "horizontal" else [cross, long, span, length]
        anchors = (
            {"side": sides[0], "offset": (position - top) / (bottom - top)},
            {"side": sides[1], "offset": (position - other_top) / (other_bottom - other_top)},
        )
        dash_evidence = {
            "position": position, "painted_runs": [[right + 1 + a, right + 1 + b] for a, b in intervals],
        }
        hollow_evidence = {
            "end": "end" if reverse else "start", "position": position, "head_length": head_length,
            "cavity_bounds": bounds, "cavity_pixels": cavity["cavity_pixels"],
        }
        yield anchors, (not reverse, reverse), _hex(samples, np, inverted), width, dash_evidence, hollow_evidence


def _inside_hollow_head(mask, row, np):
    segments = list(_runs(mask[row], np))
    if len(segments) != 2:
        return None
    (left, base), (tip, right) = segments
    gap = tip - base
    if left != 0 or right != mask.shape[1] or base < 12 or not 9 <= gap <= 60:
        return None
    # Follow the enclosed light field inside the painted arrowhead.
    # A notch, blank break or open pair of wings exposes the field to the crop.
    x0, x1 = max(0, base - 4), min(mask.shape[1], tip + 4)
    y0, y1 = max(0, row - 68), min(mask.shape[0], row + 69)
    field = mask[y0:y1, x0:x1]
    anchor = base - x0 + gap // 2
    candidates = _components(_runs(~line, np) for line in field)
    for component in candidates:
        if not any(y == row - y0 and a <= anchor < b for y, a, b in component):
            continue
        top, bottom = component[0][0], component[-1][0]
        start = min(a for _, a, _ in component)
        stop = max(b for _, _, b in component)
        height, width = bottom - top + 1, stop - start
        if (min(top, start) < 1 or bottom >= field.shape[0] - 1 or stop >= field.shape[1] or
                min(height, width) < 9 or height > 90 or abs(top + bottom - 2 * (row - y0)) > 3):
            return None
        if not 0.40 <= sum(b - a for _, a, b in component) / (height * width) <= 0.60:
            return None
        triangle = np.zeros((width, height), dtype=bool)
        for y, a, b in component:
            triangle[a - start:b - start, y - top] = True
        half_span = height / 2 * (1 - (np.arange(width) + 0.5) / width)
        middle = (height - 1) / 2
        contour = np.column_stack((triangle.argmax(axis=1), height - 1 - triangle[:, ::-1].argmax(axis=1)))
        error = np.abs(contour - np.column_stack((middle - half_span, middle + half_span)))
        if error[1:].max() <= 4 and (error[1:] <= 2.5).mean() >= 0.94:
            return int(x0 + start)
        return None
    return None


def _hollow_strokes(orientation, ink, free, rgb, first, last, np, inverted, centered):
    left, top, right, bottom = first
    other_left, other_top, _, other_bottom = last
    start, stop = max(top, other_top) + 3, min(bottom, other_bottom) - 2
    if other_left - right < 28 or stop - start < 17:
        return
    mask = ink[start:stop, right + 1:other_left]
    # Fit a straight shaft from the source wall toward the closed outline.
    # No implied attachment is added where either contact pixel is absent.
    for reverse in (False, True):
        directed = mask[:, ::-1] if reverse else mask
        for begin, end in _runs(directed[:, 0], np):
            if end - begin > 5:
                continue
            row = int((begin + end - 1) // 2)
            position = start + row
            if (not directed[row, -1] or not ink[position, right] or not ink[position, other_left] or
                    (centered[0] and abs(2 * position - top - bottom) > 3) or
                    (centered[1] and abs(2 * position - other_top - other_bottom) > 3)):
                continue
            head_start = _inside_hollow_head(directed, row, np)
            if head_start is None or not 7 <= row < mask.shape[0] - 7:
                continue
            corridor = free[position - 7:position + 8, right + 1:other_left]
            if reverse:
                corridor = corridor[:, ::-1]
            if corridor[:, 3:head_start - 4].all(axis=0).any():
                continue
            sides = ("right", "left") if orientation == "horizontal" else ("bottom", "top")
            anchors = (
                {"side": sides[0], "offset": 0.5 if centered[0] else (position - top) / (bottom - top)},
                {"side": sides[1], "offset": 0.5 if centered[1] else (position - other_top) / (other_bottom - other_top)},
            )
            shaft = rgb[position, right + 1:other_left]
            if reverse:
                shaft = shaft[::-1]
            color = _hex(shaft[2:head_start - 3], np, inverted)
            yield anchors, (reverse, not reverse), color, int(end - begin), {
                "end": "start" if reverse else "end", "position": position,
                "head_length": int(mask.shape[1] - head_start),
            }


def _annotate_branches(branches, unassigned):
    lines = {}
    for word in unassigned:
        lines.setdefault(word["line"], []).append(word)
    associations = {}
    for line in lines.values():
        if len(line) != 1 or line[0]["text"].lower() not in ("yes", "no"):
            continue
        word = line[0]
        matches = []
        for index, (axis, position, low, high, _, _) in enumerate(branches):
            x, y, w, h = (word[name] for name in ("x", "y", "w", "h"))
            lengthwise, crosswise, span, breadth = (y, x, h, w) if axis == "vertical" else (x, y, w, h)
            clearance = max(crosswise - position, position - crosswise - breadth)
            if (low - 3 <= lengthwise and lengthwise + span <= high + 3 and
                    2 <= clearance <= min(32, 1.4 * h)):
                matches.append(index)
        if len(matches) == 1:
            associations.setdefault(matches[0], []).append(word)
    by_source = {}
    for index, (_, _, _, _, edge, _) in enumerate(branches):
        by_source.setdefault(edge["source"], []).append(index)
    for indices in by_source.values():
        if len(indices) != 2 or any(len(associations.get(i, [])) != 1 for i in indices):
            continue
        labels = [associations[i][0] for i in indices]
        if {item["text"].lower() for item in labels} != {"yes", "no"}:
            continue
        for index, label in zip(indices, labels):
            *_, edge, stroke = branches[index]
            edge["label"] = label["text"]
            edge["caption_uncertainty"] = "Review the adjacent branch label read by local OCR."
            if stroke is not None:
                stroke["branch_label"] = {"text": label["text"],
                                          "bounds": [label[key] for key in ("x", "y", "w", "h")]}


def _straight_contact(box, anchor):
    left, top, right, bottom = box
    side, offset = anchor["side"], anchor["offset"]
    if side in ("left", "right"):
        return (left if side == "left" else right, top + offset * (bottom - top))
    return (left + offset * (right - left), top if side == "top" else bottom)


def _merge_straight_measurements(connections, measurements, stroke_observations):
    # Axis traces round to a pixel row while the fitted reader measures
    # fractional contacts. Half a pixel plus fit tolerance keeps these
    # sightings together without merging neighboring raster rows.
    retained = {}
    duplicates = set()
    unique = []
    for edge in connections:
        measurement = measurements.get(edge["id"])
        if measurement is not None and "label" not in edge:
            axis_aligned, points, stroke = measurement
            key = (edge["source"], edge["target"], edge["source_anchor"]["side"],
                   edge["target_anchor"]["side"], edge["color"], edge["width"])
            peers = retained.setdefault(key, [])
            matching = next((peer for peer in peers
                             if axis_aligned != peer[0] and all(math.dist(a, b) <= .55
                                                               for a, b in zip(points, peer[1]))), None)
            if matching is not None:
                if stroke is not None:
                    duplicates.add(stroke["id"])
                    alternate = dict(stroke)
                    alternate["superseded_proposal_connection"] = alternate.pop("proposal_connection")
                    matching[2].setdefault("alternate_measurements", []).append(alternate)
                continue
            peers.append(measurement)
        unique.append(edge)
    if duplicates:
        stroke_observations[:] = [stroke for stroke in stroke_observations if stroke["id"] not in duplicates]
    return unique


def _connections(boxes, nodes, containers, ink, rgb, words, unassigned, np, stroke_observations=None,
                 *, outlines=None, inverted=False, block_context=None, card_frames=None,
                 topology_ambiguities=None, supplemental_records=(), paper=False):
    radial = {i: model.shape for i, model in (outlines or {}).items() if model.shape in ("ellipse", "diamond")}
    cardinal = set(radial) | {i for i, model in (outlines or {}).items() if model.half_cap is not None}
    sketches = {i for i, model in (outlines or {}).items() if model.points is not None}
    flat_sketches = set()
    for i in sketches:
        points = (outlines or {})[i].points
        if len(points) != 4:
            continue
        left, top, right, bottom = boxes[i]
        if all(any(abs(x - u) <= 1.5 and abs(y - v) <= 1.5 for x, y in points)
               for u, v in ((left, top), (right, top), (right, bottom), (left, bottom))):
            flat_sketches.add(i)
    connections = []
    branches = []
    recorded = set()
    recorded_paths = {}
    compact_paths = []
    compact_loops = []
    straight_measurements = {}

    def record(axis, layers, anchors, heads, color, width, path=None, crossing=None, caption=None,
               head_lengths=None, contact=None, hollow=None, head_preparation=None, block=None, dashes=None,
               measured_head=None, wall_contact=None, additional_crossings=(), knockout=None):
        first, second = (nodes[i]["id"] for i in layers)
        key = frozenset((node_id, anchor["side"], anchor["offset"])
                        for node_id, anchor in zip((first, second), anchors))
        markerless = measured_head is not None and measured_head[1] == "markerless"
        compact = head_preparation in ("compact_terminal_taper", "compact_self_loop")
        skew_contact = head_preparation == "painted_skew_outline_contact"
        if (markerless or skew_contact or any(item is not None for item in (caption, hollow, block, dashes, knockout))) and key in recorded:
            return
        regions = frozenset(layers)
        if measured_head is not None and path is not None and any(
                (compact or skew_contact or not prior_measured) and same_stroke(path, prior, np)
                for prior, prior_measured in recorded_paths.get(regions, ())):
            return
        if axis == "curved" and measured_head is None and any(
                all(any(region == prior_region and side == prior_side and abs(offset - prior_offset) <= .035
                        for prior_region, prior_side, prior_offset in claimed)
                    for region, side, offset in key)
                for claimed in recorded):
            return
        if wall_contact is not None or (compact and path is None):
            allowance = {node: 3 / (boxes[index][3] - boxes[index][1] if axis == "horizontal"
                                     else boxes[index][2] - boxes[index][0])
                         for node, index in zip((first, second), layers)}
            if any(all(any(region == prior_region and side == prior_side
                           and abs(offset - prior_offset) <= allowance[region]
                           for prior_region, prior_side, prior_offset in claimed)
                       for region, side, offset in key) for claimed in recorded):
                return
        connection_id = f"connection-{len(connections) + 1}" if any(heads) or markerless else None
        stroke = None
        if stroke_observations is not None:
            if len(stroke_observations) >= 1000:
                raise ValueError("Screenshot has too many stroke observations for evidence review")
            stroke = {
                "id": f"stroke-{len(stroke_observations) + 1}", "axis": axis,
                "ends": [{"region": region, "anchor": anchor, "arrowhead": head}
                         for region, anchor, head in zip((first, second), anchors, heads)],
                "color": color, "width": width, "proposal_connection": connection_id,
            }
            if path is not None:
                stroke["path"] = [list(point) for point in path]
            if crossing is not None:
                stroke["color_crossing"] = list(crossing)
                if additional_crossings:
                    stroke["additional_color_crossings"] = [list(point) for point in additional_crossings]
            if knockout is not None:
                stroke["occluded_crossing"] = knockout
            if caption is not None:
                stroke["caption"] = caption
            if head_lengths is not None:
                stroke["arrowhead_lengths"] = head_lengths
            if head_preparation is not None:
                stroke["head_preparation"] = head_preparation
            if contact is not None:
                stroke["tip_contact"] = contact
            if hollow is not None:
                stroke["hollow_head"] = hollow
            if block is not None:
                stroke["filled_block_arrow"] = block
            if dashes is not None:
                stroke["dash_pattern"] = dashes
            if wall_contact is not None:
                stroke["contact_evidence"] = wall_contact
            if measured_head is not None:
                lengths, shape = measured_head
                if markerless:
                    stroke["terminal_geometry"] = "markerless_at_both_contacts"
                else:
                    stroke["arrowhead_geometry"] = {"shape": shape, "lengths": [length or None for length in lengths]}
            stroke_observations.append(stroke)
        if connection_id is None:
            return
        if heads[0] and not heads[1]:
            first, second = second, first
            anchors = anchors[::-1]
            if path is not None:
                path = path[::-1]
        edge = {
            "id": connection_id, "source": first, "target": second,
            "direction": "undirected" if markerless else ("bidirectional" if all(heads) else "directed"),
            "routing": "orthogonal" if axis != "curved" and path is not None and len(path) > 2 else "straight",
            "arrowhead": "triangle",
            "source_anchor": anchors[0], "target_anchor": anchors[1], "color": color, "width": width,
        }
        if path is not None and len(path) > 2:
            edge["waypoints"] = [list(point) for point in path[1:-1]]
        if crossing is not None:
            edge["uncertainty"] = "Review this color-separated crossing and both attachments."
        if contact is not None:
            edge["uncertainty"] = "Review the connector's one-pixel antialiased contact."
        if head_preparation in ("connected_convex_taper", "wing_supported_convex_taper", "dark_core_convex_taper"):
            edge["uncertainty"] = "Review the measured filled head and contacts on the two convex outlines."
        elif block is not None:
            edge["uncertainty"] = "Review the measured wide arrow and its native line-and-head representation."
        elif head_preparation is not None:
            edge["uncertainty"] = "Review the filled head and curved shaft fitted on separate axes."
        if hollow is not None:
            originating = layers[1] if heads[0] else layers[0]
            if nodes[originating]["shape"] == "diamond":
                low, high = ((boxes[layers[0]][3], boxes[layers[1]][1]) if axis == "vertical"
                             else (boxes[layers[0]][2], boxes[layers[1]][0]))
                branches.append((axis, hollow["position"], low, high, edge, stroke))
        if caption is not None:
            edge["label"] = caption["text"]
            edge["uncertainty"] = "Review the recognized caption and the connection behind its visible plate."
        if dashes is not None:
            edge["dash"] = "dashed"
            edge["uncertainty"] = "Review the repeated dashes, arrow direction and both attachments."
        if measured_head is not None:
            _, shape = measured_head
            edge["arrowhead"] = ("none" if markerless else
                                 ("triangle" if shape == "filled_triangle" else "arrow"))
            if markerless:
                edge["uncertainty"] = "Review the markerless shaft and its two visible contacts. No direction was inferred."
            elif shape in ("hollow_triangle", "notched_arrow"):
                name = "hollow triangle" if shape == "hollow_triangle" else "notched arrowhead"
                if dashes is not None:
                    edge["uncertainty"] = "Review the dashed shaft and hollow head. The draft uses an editable open arrowhead."
                else:
                    edge["uncertainty"] = f"Review the {name}, approximated by an editable open arrowhead."
            elif head_preparation == "compact_self_loop":
                edge["uncertainty"] = "Review the measured loop and both ports on the same shape."
            else:
                edge["uncertainty"] = "Review the measured arrowhead and both attachments."
        if knockout is not None:
            edge["uncertainty"] = "Review the interrupted shaft beneath the visible crossing and both attachments."
        if wall_contact is not None or compact:
            if wall_contact is not None:
                edge["uncertainty"] = "Review both panel attachments and the measured arrowhead across the visible gap."
            # The native SVG marker scales with shaft width. Keep the
            # observed head length in proportion to the measured core.
            lengths = [length for length in measured_head[0] if length]
            edge["arrow_size"] = round(max(3, min(30, float(np.median(lengths)) / width)), 3)
        if edge["direction"] == "directed" and not (dashes or wall_contact or block or compact):
            if axis in ("horizontal", "vertical") and path is None:
                attachment_layers = layers[::-1] if heads[0] else layers
                points = tuple(_straight_contact(boxes[i], anchor) for i, anchor in zip(attachment_layers, anchors))
                straight_measurements[connection_id] = (True, points, stroke)
            elif axis == "curved" and path is not None and len(path) == 2 and measured_head is not None:
                straight_measurements[connection_id] = (False, path, stroke)
        connections.append(edge)
        recorded.add(key)
        if path is not None:
            recorded_paths.setdefault(regions, []).append((path, measured_head is not None))
        if len(connections) > 500:
            raise ValueError("Screenshot has too many connector candidates for offline interpretation")

    def runs(row):
        return _runs(row, np)

    def color(pixels):
        return _hex(pixels, np, inverted)

    ovals = {i for i, shape in radial.items() if shape == "ellipse" and i not in containers}
    measured_contacts = [i for i in range(len(boxes))
                         if i not in containers and (i not in cardinal and i not in sketches
                                                     or i in ovals or i in flat_sketches)]

    def record_measured_routes(free):
        open_routes = open_head_routes(boxes, measured_contacts, ovals, free, ink, rgb, np, runs, color,
                                      deferred_loops=compact_loops)
        if supplemental_records:
            # Keep existing measured links ahead of links that need a supplemental frame.
            open_routes = sorted(open_routes, key=lambda item: any(
                boxes[i] in supplemental_records for i in item[0].layers))
        for route, heads, shape, preparation in open_routes:
            record("curved", route.layers, route.anchors, route.heads, route.color, route.width,
                   route.path, measured_head=(heads, shape), head_preparation=preparation)
        for route, heads, shape, dashes in dashed_path_routes(
                boxes, measured_contacts, ovals, containers, radial, ink, rgb, np, runs, color, inverted):
            record("curved", route.layers, route.anchors, route.heads, route.color, route.width,
                   route.path, dashes=dashes, measured_head=(heads, shape))

    def record_boundary_routes():
        frames = card_frames or {}
        cards = {i for i, box in enumerate(boxes) if box in frames}
        late = {i for i in cards if frames[boxes[i]]}
        routes = boundary_routes(boxes, outlines or {}, containers, rgb, np, runs, color, cards)
        # Additional partly occluded cards append their relationships after
        # the continuously observed walls. Keep earlier connection IDs stable.
        for route, heads, shape, evidence in sorted(routes, key=lambda item: bool(late.intersection(item[0].layers))):
            axis = "horizontal" if route.anchors[0]["side"] == "right" else "vertical"
            record(axis, route.layers, route.anchors, route.heads, route.color, route.width, route.path,
                   measured_head=(heads, shape), wall_contact=evidence)

    def record_paper_skew_routes():
        if not paper:
            return
        skew = {i: model.sketch.points for i, model in (outlines or {}).items()
                if model.sketch is not None and i not in containers and i not in flat_sketches
                and not any(j != i and _overlap(boxes[i], other) for j, other in enumerate(boxes))}
        contacts = sorted({*measured_contacts, *skew})
        if not skew or len(contacts) < 2:
            return
        free = outside_shapes(ink, boxes, containers, np, cardinal=radial)
        # Read established routes first. Only the supplemental reader sees
        # the original ink in the corners outside a measured skew contour.
        for i, contour in skew.items():
            left, top, right, bottom = boxes[i]
            area = np.s_[top:bottom+1, left:right+1]
            y, x = np.ogrid[top:bottom+1, left:right+1]
            free[area] = ink[area] & (_polygon_clearance(x, y, contour, np) < -.25)
        for route, heads, shape, _ in open_head_routes(boxes, contacts, ovals, free, ink, rgb, np, runs, color,
                                                       skew=skew):
            record("curved", route.layers, route.anchors, route.heads, route.color, route.width, route.path,
                   measured_head=(heads, shape), head_preparation="painted_skew_outline_contact")

    if len(containers | sketches) == len(boxes):
        polygons = {i: np.array(model.polygon.points) for i, model in (outlines or {}).items()
                    if model.polygon is not None and i not in containers}
        if len(polygons) == len(boxes):
            framed = {i for i, model in outlines.items() if model.polygon.frame is not None}
            routes = polygon_arrow_routes(polygons, rgb, np, lambda row: _runs(row, np),
                                          lambda pixels: _hex(pixels, np), framed=framed)
            for route, length, method in routes:
                head_lengths = [length if head else None for head in route.heads]
                record("curved", route.layers, route.anchors, route.heads, route.color, route.width,
                       route.path, head_lengths=head_lengths, head_preparation=method)
        if len(measured_contacts) >= 2:
            record_measured_routes(outside_shapes(ink, boxes, containers, np, cardinal=radial))
        record_boundary_routes()
        record_paper_skew_routes()
        return _merge_straight_measurements(connections, straight_measurements, stroke_observations)

    leaves = [(i, box) for i, box in enumerate(boxes) if i not in containers and i not in sketches]
    free = outside_shapes(ink, boxes, containers, np, cardinal=radial)
    for orientation in ("horizontal", "vertical"):
        vertical = orientation == "vertical"
        mask, pixels = (ink.T, rgb.transpose(1, 0, 2)) if vertical else (ink, rgb)
        corridor = free.T if vertical else free
        normalized = sorted((box[1], box[0], box[3], box[2], i) if vertical else (*box, i)
                            for i, box in leaves)
        for a, b in combinations(normalized, 2):
            centered = (a[4] in cardinal, b[4] in cardinal)
            for anchors, heads, stroke_color, width, head_lengths, contact, compact in _strokes(
                    orientation, mask, corridor, pixels, a[:4], b[:4], np,
                    stroke_observations is not None, inverted, centered):
                if compact:
                    position = a[1] + anchors[0]["offset"] * (a[3] - a[1])
                    if not all(_unique_receiver({"end": end, "position": position},
                                                a, b, normalized, cardinal) for end in ("start", "end")):
                        continue
                    compact_paths.append((orientation, (a[4], b[4]), anchors, heads, stroke_color, width,
                                          None, head_lengths))
                    continue
                if contact is None or _unique_receiver(contact, a, b, normalized, cardinal):
                    record(orientation, (a[4], b[4]), anchors, heads, stroke_color, width,
                           head_lengths=head_lengths, contact=contact)
            for anchors, heads, stroke_color, width, hollow in _hollow_strokes(
                    orientation, mask, corridor, pixels, a[:4], b[:4], np, inverted, centered):
                if _unique_receiver(hollow, a, b, normalized, cardinal):
                    record(orientation, (a[4], b[4]), anchors, heads, stroke_color, width, hollow=hollow)
            for anchors, heads, stroke_color, width, dashes in _dashed_strokes(
                    orientation, mask, pixels, a[:4], b[:4], np, inverted, centered):
                position = dashes["position"]
                if all(_unique_receiver({"end": end, "position": position}, a, b, normalized, cardinal)
                       for end in ("start", "end")):
                    record(orientation, (a[4], b[4]), anchors, heads, stroke_color, width, dashes=dashes)
            if not any(centered):
                for anchors, heads, stroke_color, width, dashes, hollow in _hollow_dashed_strokes(
                        orientation, mask, corridor, pixels, a, b, np, inverted, normalized):
                    if all(_unique_receiver({"end": end, "position": dashes["position"]},
                                            a, b, normalized, cardinal) for end in ("start", "end")):
                        lengths = tuple(hollow["head_length"] if marked else None for marked in heads)
                        record(orientation, (a[4], b[4]), anchors, heads, stroke_color, width,
                               dashes=dashes, hollow=hollow, measured_head=(lengths, "hollow_triangle"))
    def head(mask, row):
        return _head(mask, row, np)

    # The bent and captioned route readers use flat side contacts.
    excluded = containers | cardinal | sketches
    def keep_ambiguous(routes, *, kind="unmarked_same_color_crossing"):
        if topology_ambiguities is None or len(topology_ambiguities) >= 12:
            return
        x, y = routes[0].crossing
        topology_ambiguities.append({
            "id": f"crossing-{x}-{y}", "kind": kind,
            "bounds": [x - 9, y - 9, 19, 19],
            "alternatives": ["two_straight_through_strands", "undetermined_junction"],
            "straight_through": [
                {"ends": [{"region": nodes[index]["id"], "anchor": anchor, "arrowhead": marked}
                          for index, anchor, marked in zip(route.layers, route.anchors, route.heads)],
                 "path": [list(point) for point in route.path], "width": route.width, "color": route.color}
                for route in routes
            ],
        })

    measured_orthogonal = []
    for route in orthogonal_routes(boxes, excluded, free, rgb, ink, np, runs, head, color,
                                   unresolved=keep_ambiguous if topology_ambiguities is not None else None,
                                   centered=radial.keys() - containers):
        path = route.path
        axis = "orthogonal" if len(path) > 2 else "horizontal" if path[0][1] == path[1][1] else "vertical"
        if route.additional_crossings or route.terminal_shape is not None:
            measured_orthogonal.append((axis, route))
        elif route.compact_heads:
            compact_paths.append((axis, route.layers, route.anchors, route.heads, route.color, route.width,
                                  path, route.compact_heads))
        else:
            record(axis, route.layers, route.anchors, route.heads, route.color, route.width, path, route.crossing)
    for route, caption in caption_routes(words, boxes, excluded, free, rgb, np, runs, head, color):
        record("horizontal", route.layers, route.anchors, route.heads, route.color, route.width,
               route.path, caption=caption)
    for route, lengths in diagonal_oval_routes(boxes, sorted(ovals), free, ink, rgb, np, runs, color):
        record("diagonal", route.layers, route.anchors, route.heads, route.color, route.width,
               route.path, head_lengths=lengths)
    for route, lengths, separate in curved_oval_routes(boxes, sorted(ovals), free, ink, rgb, np, runs, color):
        record("curved", route.layers, route.anchors, route.heads, route.color, route.width,
               route.path, head_lengths=lengths,
               head_preparation="separate_taper_axis" if separate else None)
    record_measured_routes(free)
    if block_context is not None:
        backdrop, bright = block_context
        nonrectangular = {i for i, model in (outlines or {}).items() if model.shape != "rectangle"}
        for axis, layers, anchors, borders, evidence in block_arrow_routes(
                boxes, containers | nonrectangular, ink, bright, rgb, backdrop, np, runs):
            record(axis, layers, anchors, (False, True), color(borders), 2, block=evidence)
    _annotate_branches(branches, unassigned)
    record_boundary_routes()
    # Compact evidence supplements established routes without replacing their
    # measured geometry or changing their native proposal identities.
    for axis, indices, anchors, heads, stroke_color, width, path, lengths in compact_paths:
        record(axis, indices, anchors, heads, stroke_color, width, path,
               measured_head=(lengths, "filled_triangle"), head_preparation="compact_terminal_taper")
    for axis, route in measured_orthogonal:
        measured = ((route.compact_heads, route.terminal_shape or "filled_triangle")
                    if route.compact_heads else None)
        record(axis, route.layers, route.anchors, route.heads, route.color, route.width, route.path,
               route.crossing, additional_crossings=route.additional_crossings, measured_head=measured,
               head_preparation="compact_terminal_taper" if measured is not None else None)
    # Loops supplement existing links without renumbering their edges or ports.
    for route, lengths in compact_loops:
        record("curved", route.layers, route.anchors, route.heads, route.color, route.width, route.path,
               measured_head=(lengths, "filled_triangle"), head_preparation="compact_self_loop")
    flat_leaves = [(i, box) for i, box in enumerate(boxes) if i not in excluded]
    if len(flat_leaves) >= 4:
        for route, evidence in knockout_routes(free, rgb, ink, flat_leaves, np, runs, head, color):
            axis = "orthogonal" if len(route.path) > 2 else "horizontal" if route.path[0][1] == route.path[1][1] else "vertical"
            measured = ((route.compact_heads, route.terminal_shape or "filled_triangle")
                        if route.compact_heads else None)
            record(axis, route.layers, route.anchors, route.heads, route.color, route.width, route.path,
                   measured_head=measured, knockout=evidence)
    record_paper_skew_routes()
    return _merge_straight_measurements(connections, straight_measurements, stroke_observations)


def _rectify(image, spec, np, Image):
    if not isinstance(spec, dict) or set(spec) != {"corners", "width", "height"}:
        raise ValueError("Rectification requires corners, width and height")
    width, height = spec["width"], spec["height"]
    if (type(width) is not int or type(height) is not int or not 40 <= min(width, height) or
            max(width, height) > 4000 or width * height > 4000000):
        raise ValueError("Use rectified dimensions of at least 40 pixels per side and at most 4 million pixels")
    corners = spec["corners"]
    if (not isinstance(corners, list) or len(corners) != 4 or
            any(not isinstance(point, list) or len(point) != 2 or
                any(type(value) not in (int, float) for value in point) or
                not (0 <= point[0] <= image.width and 0 <= point[1] <= image.height)
                for point in corners)):
        raise ValueError("Use four finite source-pixel corners within the image")
    vectors = [(b[0] - a[0], b[1] - a[1]) for a, b in zip(corners, corners[1:] + corners[:1])]
    if any(a[0] * b[1] - a[1] * b[0] <= 1 for a, b in zip(vectors, vectors[1:] + vectors[:1])):
        raise ValueError("Use a convex quadrilateral ordered top left, top right, bottom right, bottom left")
    # Pillow maps each working pixel back into the original camera coordinates.
    working = [(0, 0), (width, 0), (width, height), (0, height)]
    system = []
    for (x, y), (u, v) in zip(working, corners):
        system.extend([[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]])
    try:
        coefficients = np.linalg.solve(system, np.asarray(corners).reshape(-1))
    except np.linalg.LinAlgError as error:
        raise ValueError("Rectification corners do not define a stable perspective") from error
    # The homography must remain finite throughout the working rectangle.
    g, h = coefficients[-2:]
    if min(1 + g * x + h * y for x, y in working) <= 0.01:
        raise ValueError("Rectification corners define an unstable perspective")
    return image.transform((width, height), Image.Transform.PERSPECTIVE,
                           coefficients.tolist(), resample=Image.Resampling.BICUBIC)


def _raster_dependencies():
    try:
        import numpy as np
        from PIL import Image
    except ImportError as error:
        raise RuntimeError("Offline raster interpretation needs Pillow and NumPy") from error
    return np, Image


def _decode_raster(source, Image, *, resize_photo=False):
    with Image.open(source, formats=("PNG", "JPEG", "WEBP")) as image:
        original_size = image.size
        width, height = original_size
        oversized = max(width, height) > 4000 or width * height > 4_000_000
        if oversized and not resize_photo:
            raise ValueError("Use a screenshot of at most 4 million pixels and 4,000 pixels per side")
        if oversized and (max(width, height) > 8000 or width * height > 16_000_000):
            raise ValueError("Resize this photo to at most 16 million pixels and 8,000 pixels per side")
        if getattr(image, "n_frames", 1) != 1:
            raise ValueError("Choose a single-frame screenshot")
        format_name = image.format
        if oversized:
            scale = 1200 / max(width, height)
            image = image.resize((max(1, int(width*scale)), max(1, int(height*scale))), Image.Resampling.LANCZOS)
        if image.mode == "RGB":
            flattened = image if oversized else image.copy()
        else:
            rgba = Image.new("RGBA", image.size, "white")
            rgba.alpha_composite(image.convert("RGBA"))
            flattened = rgba.convert("RGB")
        return flattened, format_name, original_size


def _prepare_reference(source, np, Image, rectification, normalize_lighting):
    if type(normalize_lighting) is not bool:
        raise ValueError("normalize_lighting must be a boolean")
    working, format_name, (width, height) = _decode_raster(
        source, Image, resize_photo=normalize_lighting and rectification is None,
    )
    reference = {"width": width, "height": height, "format": format_name}
    geometry = None
    if rectification is not None:
        working = _rectify(working, rectification, np, Image)
        geometry = ("perspective", [point.copy() for point in rectification["corners"]])
    elif working.size != (width, height):
        geometry = ("bounded_photo_resize", [[0, 0], [width, 0], [width, height], [0, height]])
    preparation = {}
    if geometry is not None:
        method, corners = geometry
        preparation["rectification"] = {
            "coordinate_space": "rectified_pixels", "method": method, "source_corners": corners,
            "width": working.width, "height": working.height,
            "working_rgb_sha256": sha256(working.tobytes()).hexdigest(),
        }
    contrast = None
    if normalize_lighting:
        working, contrast = _paper_illumination(working, np, Image)
        preparation["analysis"] = {
            "polarity": "dark_on_light", "transform": "local_paper_illumination",
            "coordinate_space": "rectified_pixels" if geometry is not None else "source_pixels",
            "working_rgb_sha256": sha256(working.tobytes()).hexdigest(),
        }
    return working, contrast, reference, preparation


def _image_digest(image_bytes):
    if not isinstance(image_bytes, bytes) or not 0 < len(image_bytes) <= 8 * 1024 * 1024:
        raise ValueError("Use a nonempty raster of at most 8 MiB")
    return sha256(image_bytes).hexdigest()


def _frame_candidate(image, np, Image):
    # A small, fixed working sample bounds every geometric comparison.
    from PIL import ImageDraw, ImageFilter

    sample = image.convert("L")
    sample.thumbnail((480, 480), Image.Resampling.LANCZOS)
    gray = np.asarray(sample)
    height, width = gray.shape
    if min(height, width) < 40:
        return None, "image_too_narrow_for_frame"
    margin = max(2, min(width, height) // 40)
    border = np.concatenate((gray[:margin].ravel(), gray[-margin:].ravel(),
                             gray[:, :margin].ravel(), gray[:, -margin:].ravel()))
    outside = float(np.percentile(border, 90))
    inside = float(np.percentile(gray, 85))
    if inside < 205 or inside - outside < 50:
        return None, "no_contrasting_light_field"
    light = gray >= max(195, (inside + outside) / 2)
    y, x = np.nonzero(light)
    if (not 0.18 <= len(x) / light.size <= 0.82 or x.min() < margin or
            y.min() < margin or x.max() >= width - margin or y.max() >= height - margin):
        return None, "light_field_not_enclosed"

    # Use diagonal support points, then require an upright convex four-sided
    # boundary with a light interior and dark exterior along all four sides.
    indices = (np.argmin(x + y), np.argmax(x - y), np.argmax(x + y), np.argmin(x - y))
    vertices = np.asarray([(x[i], y[i]) for i in indices], dtype=float)
    vectors = np.roll(vertices, -1, axis=0) - vertices
    lengths = np.linalg.norm(vectors, axis=1)
    next_vectors = np.roll(vectors, -1, axis=0)
    cross = vectors[:, 0] * next_vectors[:, 1] - vectors[:, 1] * next_vectors[:, 0]
    forward = np.array([vectors[0, 0], vectors[1, 1], -vectors[2, 0], -vectors[3, 1]])
    if (min(lengths) < 35 or (forward < 0.68 * lengths).any() or
            (cross <= 0.35 * lengths * np.roll(lengths, -1)).any()):
        return None, "light_field_not_a_supported_quadrilateral"

    area = abs(np.sum(vertices[:, 0] * vectors[:, 1] - vertices[:, 1] * vectors[:, 0])) / 2
    if not 0.78 <= len(x) / area <= 1.05:
        return None, "light_field_does_not_fill_frame"

    fractions = np.linspace(0.12, 0.88, 17)
    offset = max(3, 0.025 * min(lengths))
    for point, vector, length in zip(vertices, vectors, lengths):
        along = point + fractions[:, None] * vector
        normal = np.array([-vector[1], vector[0]]) * offset / length
        samples = np.rint(np.stack((along + normal, along - normal))).astype(int)
        if ((samples < 0).any() or (samples[:, :, 0] >= width).any() or (samples[:, :, 1] >= height).any()):
            return None, "inconsistent_frame_boundary"
        inward, outward = light[samples[:, :, 1], samples[:, :, 0]]
        if np.count_nonzero(inward & ~outward) < 15:
            return None, "inconsistent_frame_boundary"

    # Bridge thin ink in the sampling grid before checking whether a single
    # region owns the observed light pixels. Wide gaps remain separate.
    mask = Image.fromarray(light.astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    near_center = np.argmin((x - vertices[:, 0].mean()) ** 2 + (y - vertices[:, 1].mean()) ** 2)
    ImageDraw.floodfill(mask, (int(x[near_center]), int(y[near_center])), 2)
    if np.count_nonzero(light & (np.asarray(mask) == 2)) < 0.96 * len(x):
        return None, "multiple_light_regions"

    scale = np.array([image.width / width, image.height / height])
    corners = ((vertices + 0.5) * scale).round(3).tolist()
    physical_lengths = np.linalg.norm(vectors * scale, axis=1)
    working_width = (physical_lengths[0] + physical_lengths[2]) / 2
    working_height = (physical_lengths[1] + physical_lengths[3]) / 2
    factor = min(1, 4000 / max(working_width, working_height), (4000000 / (working_width * working_height)) ** 0.5)
    size = (int(working_width * factor), int(working_height * factor))
    if min(size) < 40:
        return None, "frame_too_narrow_to_rectify"
    return {"corners": corners, "width": size[0], "height": size[1]}, "single_light_quadrilateral"


def suggest_rectification(image_bytes):
    """Suggest one reviewable board frame, or abstain, without rectifying the source."""
    digest = _image_digest(image_bytes)
    np, Image = _raster_dependencies()
    image, format_name, _ = _decode_raster(BytesIO(image_bytes), Image)
    candidate, reason = _frame_candidate(image, np, Image)
    return {
        "schema": _FRAME_SCHEMA,
        "reference": {"sha256": digest, "width": image.width, "height": image.height, "format": format_name},
        "status": "proposed" if candidate is not None else "abstained",
        "reason": reason,
        "candidate": candidate,
    }


def confirmed_rectification(image_bytes, report):
    """Use a caller-reviewed proposal only for the exact image originally assessed."""
    if not isinstance(report, dict) or report.get("schema") != _FRAME_SCHEMA:
        raise ValueError("Choose a versioned board-frame proposal")
    if report.get("status") != "proposed" or not isinstance(report.get("candidate"), dict):
        raise ValueError("This report has no proposed frame to confirm. Supply reviewed corners instead.")
    reference = report.get("reference")
    if not isinstance(reference, dict) or reference.get("sha256") != _image_digest(image_bytes):
        raise ValueError("The frame proposal belongs to a different source image")
    return report["candidate"]


def _dark_field(luminance, np):
    # Admit only a single, consistently dark perimeter with enough bright ink
    # inside it. A dark corner by itself could belong to a photo or a crop.
    margin = max(2, min(16, min(luminance.shape) // 40))
    sides = (luminance[:margin], luminance[-margin:],
             luminance[:, :margin], luminance[:, -margin:])
    ranges = [np.percentile(side, (10, 90)) for side in sides]
    highs = [high for _, high in ranges]
    low = min(low for low, _ in ranges)
    if max(highs) > 65 or max(highs) - low > 30:
        # Titles and illuminated rails can cross a narrow perimeter strip.
        # Require a common dark field on every side and across the image
        # before treating the brighter strip pixels as foreground evidence.
        shoulders = [np.percentile(side, 75) for side in sides]
        if (max(shoulders) > 45 or max(shoulders) - low > 30 or
                np.count_nonzero(luminance <= 55) < .75 * luminance.size):
            return False
    return np.count_nonzero(luminance >= 110) >= 100


def _supplement_dark_outlines(image, rgb, original, known, np):
    # Inversion made bright strokes dark. Compare each tinted pixel with
    # its neighborhood so a dim rail can still close an observed interior.
    # Do not promote the supplemental mask into connector evidence.
    from PIL import ImageFilter

    if original.size > 4_000_000 or len(known) >= 250:
        return {}, original, {}
    local = np.asarray(image.filter(ImageFilter.BoxBlur(6)), dtype=np.int16)
    difference = np.max(local - rgb, axis=2)
    chroma = (np.ptp(rgb, axis=2) >= 28) & (rgb.min(axis=2) <= 210)
    permissive = original | (chroma & (difference >= 12))
    strict = original | (chroma & (difference >= 19))
    try:
        loose_outlines = _enclosed_outlines(permissive, (), np, compact=True)
        tight_outlines = _enclosed_outlines(strict, (), np, compact=True)
    except ValueError:
        return {}, original, {}

    recovered = {}
    for box, contour in tight_outlines.items():
        # Two distinct thresholds must independently delimit the same figure.
        # Existing detections remain authoritative at their measured bounds.
        if sum(max(abs(a-b) for a,b in zip(box, other)) <= 4 for other in loose_outlines) != 1:
            continue
        conflicts = any(
            max(abs(a-b) for a,b in zip(box, other)) <= 5 or
            (_overlap(box, other) and not _contains(box, other, inset=6)
             and not _contains(other, box, inset=6))
            for other in (*known, *recovered)
        )
        if conflicts:
            continue
        recovered[box] = contour
        if len(known) + len(recovered) == 250:
            break
    peer_rectangles = [box for box, contour in recovered.items()
                       if contour.shape in ("rectangle", "roundrect", "polygon")]
    aligned = aligned_card_frames(chroma & (difference >= 12), peer_rectangles,
                                  (*known, *recovered), np, lambda row: _runs(row, np), _contains, _overlap)
    if len(known) + len(recovered) + len(aligned) > 250:
        aligned = {}
    recovered.update(dict.fromkeys(aligned, _RECTANGLE))
    return recovered, strict if recovered else original, aligned


def _paper_illumination(image, np, Image):
    from PIL import ImageFilter, ImageOps

    # Work on a downsampled bright field so thin strokes and letters do not set
    # their own background. The result changes exposure, never pixel position.
    size = tuple(max(1, dimension // 8) for dimension in image.size)
    field = image.resize(size, Image.Resampling.BOX)
    field = field.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(2))
    background = field.resize(image.size, Image.Resampling.BILINEAR)
    contrast = np.asarray(ImageOps.grayscale(background), dtype=np.int16) - np.asarray(ImageOps.grayscale(image))
    corrected = np.asarray(background, dtype=np.int16) - np.asarray(image)
    # Correct each color channel against the local paper white point. A
    # warm photograph should not become filled with artificial yellow ink.
    np.multiply(corrected, -4, out=corrected)
    corrected += 255
    corrected = np.clip(corrected, 0, 255).astype(np.uint8)
    return Image.fromarray(corrected), contrast


def _observed_sides(points, nearby_ink, np):
    # A gap repair may nominate a contour. All four fitted sides must still
    # follow real ink independently to prevent an invented box from closing.
    for (ax, ay), (bx, by) in zip(points, (*points[1:], points[0])):
        samples = 1 + math.ceil(math.hypot(bx - ax, by - ay))
        x = np.rint(np.linspace(ax, bx, samples)).astype(int)
        y = np.rint(np.linspace(ay, by, samples)).astype(int)
        observed = nearby_ink[y, x]
        if observed.mean() < .90 or any(stop - start > 9 for start, stop in _runs(~observed, np)):
            return False
    return True


def _paper_outlines(ink, contrast, boxes, detected, np, Image):
    from PIL import ImageFilter

    # Small breaks in thin photographed ink can make a closed drawn outline
    # share its entire interior with the background. Use closing on two
    # paint levels to nominate quadrilaterals, then verify their fitted sides
    # on the unclosed field. Repaired ink is never provided to route tracing.
    def monochrome(mask):
        return Image.fromarray(mask).convert("L")

    nearby = np.asarray(monochrome(ink).filter(ImageFilter.MaxFilter(11))) > 0
    established = (*boxes, *detected)
    chosen = {}
    for level, window in ((26, 3), (30, 5)):
        closed = monochrome(contrast >= level).filter(ImageFilter.MaxFilter(window))
        closed = np.asarray(closed.filter(ImageFilter.MinFilter(window))) > 0
        for box, contour in _enclosed_outlines(closed, boxes, np).items():
            if contour.sketch is None or any(_overlap(box, other) for other in chosen):
                continue
            # Confirm a distinct closed field inside an established outline.
            # Crossing, coincident and barely inset boundaries remain ambiguous.
            if any(_overlap(box, other) and not _contains(other, box, inset=6) for other in established):
                continue
            if _observed_sides(contour.sketch.points, nearby, np):
                chosen[box] = contour
                if len(boxes) + len(detected) + len(chosen) > 250:
                    raise ValueError("Screenshot has too many outline candidates for offline interpretation")
    return chosen


def _read_raster(source, observations=None, rectification=None, normalize_lighting=False, *, read_text=True):
    np, Image = _raster_dependencies()
    flattened, contrast, reference, preparation = _prepare_reference(
        source, np, Image, rectification, normalize_lighting,
    )
    if observations is not None:
        observations["reference"].update(reference)
        observations.update(preparation)
    rgb = np.asarray(flattened)
    corners = rgb[[0, 0, -1, -1], [0, -1, 0, -1]]
    luminance = None
    backdrop, block_context = None, None
    if contrast is None:
        luminance = 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]
        backdrop = chromatic_backdrop(rgb, np)
    inverted = contrast is None and backdrop is None and np.median(corners) < 195
    if inverted:
        if not _dark_field(luminance, np):
            raise ValueError("Offline interpretation needs a light screenshot background or a consistent dark field")
        # The same evidence tests run in one polarity. The reflection changes
        # neither locations nor distances between colors. Reported RGB stays
        # in the original palette, and source/rectified hashes stay original.
        rgb = 255 - rgb
        luminance = 255 - luminance
        flattened = Image.fromarray(rgb)
        if observations is not None:
            observations["analysis"] = {"polarity": "light_on_dark", "transform": "rgb_inversion"}
    ink = luminance < 155 if contrast is None else contrast >= 26
    if backdrop is not None:
        ink = luminance < backdrop[1] - 35
        block_context = (backdrop[0], luminance >= max(190, backdrop[1] + 45))
        if observations is not None:
            observations["analysis"] = {"polarity": "dark_on_chromatic", "transform": "dominant_chromatic_backdrop",
                                        "backdrop_color": _hex(backdrop[0].reshape(1, 3), np)}
    record_rules = {}
    boxes = _rectangles(ink, np, record_rules)
    faint_records = {}
    if contrast is None and backdrop is None and not inverted and luminance.size <= 4_000_000:
        # Well-defined compartments can coexist with faint or antialiased records.
        # Supplement only disjoint frames and keep their own measured dividers.
        faint_records = {box: rules for box, rules in faint_record_frames(luminance, _runs, np).items()
                         if not any(_overlap(box, other) for other in boxes)}
        if len(boxes) + len(faint_records) <= 250:
            record_rules.update(faint_records)
            boxes.extend(faint_records)
        else:
            faint_records = {}
    repaired, local, polygons, measured_rails = {}, {}, {}, {}
    color_frames, dark_outlines, dark_containers, card_frames = [], {}, set(), {}
    node_ink = ink
    native_scale = 1
    if backdrop is not None:
        detected = _enclosed_outlines(ink, boxes, np)
        solid = {}
    elif contrast is None:
        confirmed_boxes = boxes
        boxes = _faint_enclosures(boxes, luminance, np)
        if not inverted:
            color_frames = chromatic_frames(rgb, luminance, confirmed_boxes, np, _rectangles, _contains)
            color_frames = [box for box in color_frames if not any(
                max(abs(a - b) for a, b in zip(box, old)) <= 3 for old in boxes)]
            if len(boxes) + len(color_frames) > 250:
                color_frames = []
            boxes.extend(color_frames)
        detected = _enclosed_outlines(ink, boxes, np, compact=True, rgb=rgb)
        solid = _solid_contours(rgb, luminance, (*boxes, *detected), np)
        detected.update(solid)
        if inverted:
            dark_outlines, node_ink, card_frames = _supplement_dark_outlines(
                flattened, rgb, ink, (*boxes, *detected), np)
            detected.update(dark_outlines)
            for box, contour in tuple(detected.items()):
                if contour.sketch is None or sum(_contains(box, child) for child in dark_outlines) < 2:
                    continue
                points = contour.sketch.points
                # Four fitted axes with independent enclosed children supply
                # evidence of a container even if the corners were softly lit.
                if all(abs(a[axis] - b[axis]) <= max(3, .02 * abs(a[1-axis] - b[1-axis]))
                       for axis, (a, b) in zip((1,0,1,0), zip(points, (*points[1:], points[0])))):
                    detected[box] = _RECTANGLE
                    dark_containers.add(box)
        else:
            local = _local_backing_contours(rgb, luminance, (*boxes, *detected), np)
            solid.update(local)
            detected.update(local)
            if rectification is None:
                polygons = _flat_polygons(rgb, (*boxes, *detected), np)
                if polygons and not (boxes or detected):
                    for frame in neutral_frames(rgb, np, lambda row: _runs(row, np)):
                        if len(polygons) >= 250:
                            break
                        if any(_overlap(frame.box, other) for other in polygons):
                            continue
                        left, top, right, bottom = frame.box
                        points = ((left, top), (right, top), (right, bottom), (left, bottom))
                        polygon = _FlatPolygon(points, frame.fill, frame.fill_coverage, frame.rim_coverage, frame)
                        polygons[frame.box] = _Contour("polygon", polygon=polygon)
                    native_scale = math.ceil(max(max(36 / (right - left), 30 / (bottom - top))
                                                 for left, top, right, bottom in polygons))
                    native_scale = max(native_scale, 1)
                solid.update(polygons)
                detected.update(polygons)
    else:
        detected = _enclosed_outlines(ink, boxes, np)
        repaired = _paper_outlines(ink, contrast, boxes, detected, np, Image)
        detected.update(repaired)
        measured_rails = measured_paper_rails(
            ink, np, Image, _runs, _painted_hull, (*boxes, *detected), _overlap, _contains,
        )
        for box, (points, _) in measured_rails.items():
            detected[box] = _Contour("polygon", sketch=_SketchOutline(points, ()))
        solid = {}
    badges = {}
    if contrast is None:
        # Outline and fill detectors can both find a peripheral badge. Keep
        # the source evidence without promoting it to an independent node.
        quadrilaterals = [box for box, model in detected.items() if model.sketch is not None]
        for inner, model in list(detected.items()):
            if model.shape != "ellipse":
                continue
            owners = [outer for outer in quadrilaterals if _peripheral_badge(inner, outer)]
            if len(owners) == 1:
                badges[inner] = {"parent": owners[0], "text": []}
                del detected[inner]
    boxes = sorted((*boxes, *detected), key=lambda box: (box[1], box[0], -box[3], -box[2]))
    outlines = {i: detected.get(box, _RECTANGLE) for i, box in enumerate(boxes)
                if backdrop is not None or box in detected}
    if not boxes:
        raise ValueError("No supported closed outlines were found. Choose another provider for this image")
    if observations is not None and contrast is not None:
        rounded = rounded_outline_review(ink, boxes, np, Image, lambda row: _runs(row, np), _overlap, _contains)
        if rounded:
            observations["outline_ambiguities"] = rounded
    native_scale = max(native_scale, math.ceil(max(max(36 / (right - left), 30 / (bottom - top))
                                                   for left, top, right, bottom in boxes)))
    if not read_text:
        words = []
    elif native_scale > 1 and flattened.width * flattened.height * native_scale ** 2 <= 4_000_000:
        # The original low-resolution lettering stays the authority. OCR
        # reads an enlarged copy and returns its boxes in source coordinates.
        enlarged = flattened.resize((flattened.width * native_scale, flattened.height * native_scale),
                                    Image.Resampling.LANCZOS)
        words = []
        for word in _read_words(enlarged):
            left = math.floor(word["x"] / native_scale)
            top = math.floor(word["y"] / native_scale)
            right = math.ceil((word["x"] + word["w"]) / native_scale)
            bottom = math.ceil((word["y"] + word["h"]) / native_scale)
            words.append({**word, "x": left, "y": top, "w": right - left, "h": bottom - top,
                          "ocr_preparation": "uniform_raster_enlargement"})
    else:
        words = _read_words(flattened)
    labels = []
    for word in words:
        x, y = word["x"] + word["w"] / 2, word["y"] + word["h"] / 2
        marks = [mark for (left, top, right, bottom), mark in badges.items()
                 if left <= x <= right and top <= y <= bottom]
        if len(marks) == 1:
            marks[0]["text"].append({"text": word["text"], "bounds": [word[k] for k in ("x", "y", "w", "h")]})
        else:
            labels.append(word)
    words = labels
    nodes, containers, unassigned = _boxes_to_nodes(boxes, rgb, node_ink, words, np,
                                                   observations["text"] if observations is not None else None,
                                                   outlines=outlines, solid={i for i, box in enumerate(boxes) if box in solid},
                                                   inverted=inverted,
                                                   image=flattened if read_text and contrast is None else None,
                                                   native_scale=native_scale, group_headers=dark_containers)
    record_text, group_titles = {}, {}
    if read_text:
        local_cards = {box for box in dark_outlines if 32 <= box[2] - box[0] <= 280 and 32 <= box[3] - box[1] <= 105}
        record_text = refine_record_labels(flattened, boxes, record_rules, nodes, words, np,
                                           native_scale=native_scale, local_cards=local_cards)
        group_titles = read_frame_titles(flattened, color_frames, boxes, nodes, np)
    for node, box in zip(nodes, boxes):
        if box in repaired:
            node["uncertainty"] += " Small gaps in the photographed outline required reviewable closure."
        if box in measured_rails:
            node["uncertainty"] += " This shape follows four measured ink rails. Check gaps at the corners."
        if box in record_rules:
            node["uncertainty"] += " The frame contains measured horizontal rules. Review its compartment text."
        if box in local:
            node["uncertainty"] += " The shape uses a measured local fill boundary."
        if box in card_frames:
            node["uncertainty"] += " Review the partly interrupted rails of this aligned card."
        elif box in dark_outlines:
            node["uncertainty"] += " Review this dim colored outline and its contents."
    if observations is not None:
        if polygons or native_scale > 1:
            analysis = observations.setdefault("analysis", {})
            analysis.setdefault("coordinate_space", "rectified_pixels" if rectification is not None else "source_pixels")
            analysis["native_units_per_pixel"] = native_scale
        symbol_evidence = {}
        for (left, top, right, bottom), mark in badges.items():
            symbol_evidence.setdefault(mark["parent"], []).append({
                "bounds": [left, top, right - left, bottom - top], "text_readings": mark["text"],
            })
        observations["regions"] = [{
            "id": node["id"], "bounds": [node[k] for k in ("x", "y", "width", "height")],
            "containing_region": node.get("parent"), "stroke_color": node["border_color"],
            "fill_color": node["fill"],
            **({"shape": node["shape"]} if node["shape"] in ("ellipse", "diamond", "roundrect", "polygon") else {}),
            **({"vertices": node["vertices"]} if "vertices" in node else {}),
            **({"outline_preparation": "bounded_gap_closure"} if boxes[i] in repaired else {}),
            **({"outline_preparation": "faint_record_rails"} if boxes[i] in faint_records else {}),
            **({"outline_preparation": "chromatic_frame_rails"} if boxes[i] in color_frames else {}),
            **({"outline_preparation": "local_chromatic_rim"} if boxes[i] in dark_outlines else {}),
            **({"outline_preparation": "peer_aligned_rails"} if boxes[i] in card_frames else {}),
            **({"top_rail_preparation": "two_observed_levels"} if card_frames.get(boxes[i]) else {}),
            **({"container_preparation": "axis_aligned_rails_and_enclosed_regions"}
               if boxes[i] in dark_containers else {}),
            **({"group_title": group_titles[node["id"]]} if node["id"] in group_titles else {}),
            **({"outline_preparation": "local_inward_notch"}
               if i in outlines and outlines[i].local_notch and boxes[i] not in repaired else {}),
            **({"outline_preparation": "local_flat_backing"} if boxes[i] in local else {}),
            **({"horizontal_rules": [list(rule) for rule in record_rules[boxes[i]]]} if boxes[i] in record_rules else {}),
            **({"interior_badges": symbol_evidence[boxes[i]]} if boxes[i] in symbol_evidence else {}),
            **({("record_crop_rows" if boxes[i] in record_rules else "compact_title_rows"):
                record_text[node["id"]]} if node["id"] in record_text else {}),
            **({"outline_fit": _polygon_fit(polygons[boxes[i]].polygon)} if boxes[i] in polygons else {}),
            **({"outline_fit": {"method": "closed-quadrilateral",
                                "envelope_overlap": [round(value, 4) for value in outlines[i].sketch.overlap]}}
               if i in outlines and outlines[i].sketch is not None and boxes[i] not in measured_rails else {}),
            **({"outline_fit": {"method": "original-ink-rails",
                                "side_support": [round(value, 4) for value in measured_rails[boxes[i]][1]]}}
               if boxes[i] in measured_rails else {}),
        } for i, node in enumerate(nodes)]
    connections = _connections(boxes, nodes, containers, ink, rgb, words, unassigned, np,
                               observations["strokes"] if observations is not None else None,
                               outlines=outlines, inverted=inverted, block_context=block_context,
                               card_frames=card_frames, supplemental_records=faint_records, paper=contrast is not None,
                               topology_ambiguities=(
                                   observations["topology_ambiguities"] if observations is not None else None
                               ))
    # Keep evidence in source pixels and apply the same conversion to every
    # native position and measured connector belonging to the draft.
    if native_scale > 1:
        for node in nodes:
            for key in ("x", "y", "width", "height"):
                node[key] *= native_scale
        for edge in connections:
            edge["width"] *= native_scale
            if "waypoints" in edge:
                edge["waypoints"] = [[x * native_scale, y * native_scale] for x, y in edge["waypoints"]]
    background = _hex(backdrop[0].reshape(1, 3), np) if backdrop is not None else _hex(corners, np)
    return {
        "title": "Reconstructed diagram", "background": "#ffffff" if contrast is not None else background,
        "nodes": nodes, "connections": connections,
    }


def interpret_image(path, *, rectification=None, normalize_lighting=False):
    """Read a bounded raster into a proposal with closed outlines, OCR and observed arrow routes."""
    return _read_raster(path, rectification=rectification, normalize_lighting=normalize_lighting)


def _observe_record_text(regions, text):
    """Partition existing OCR evidence by measured rule intervals."""
    records = {region["id"]: region for region in regions if "horizontal_rules" in region}
    if not records:
        return
    word_indices = {identity: [] for identity in records}
    for index, word in enumerate(text):
        if word["region"] in records:
            word_indices[word["region"]].append(index)
    for identity, region in records.items():
        x, y, width, height = region["bounds"]
        starts, stops = zip(*region["horizontal_rules"])
        bands = [
            {"bounds": [x + 1, top, width - 1, bottom - top], "word_indices": []}
            for top, bottom in zip((y + 1, *(stop + 1 for stop in stops)), (*starts, y + height))
        ]
        unresolved = []
        for index in word_indices[identity]:
            left, top, w, h = text[index]["bounds"]
            for band in bands:
                bx, by, bw, bh = band["bounds"]
                if w > 0 and h > 0 and bx <= left and left + w <= bx + bw and by <= top and top + h <= by + bh:
                    band["word_indices"].append(index)
                    break
            else:
                unresolved.append(index)
        crops = region.pop("record_crop_rows", [])
        for band_index, band in enumerate(bands):
            lines = {}
            for index in band["word_indices"]:
                lines.setdefault(text[index]["line"], []).append(index)
            ordered_lines = sorted(lines.values(), key=lambda line: min(text[index]["bounds"][1] for index in line))
            page_lines = [
                (min(text[i]["bounds"][1] for i in line),
                 max(text[i]["bounds"][1] + text[i]["bounds"][3] for i in line),
                 " ".join(text[i]["text"] for i in sorted(line, key=lambda i: text[i]["bounds"][0])))
                for line in ordered_lines
            ]
            band["text"] = "\n".join(value for _, _, value in page_lines)
            band_crops = [row for row in crops if row["band"] == band_index]
            if any("selected" in row for row in band_crops):
                band["draft_text"] = merge_record_lines(band_crops, page_lines)
        region["record_text"] = {"bands": bands, "unresolved_word_indices": unresolved}
        if crops:
            region["record_text"]["crop_rows"] = crops


def observe_image(image_bytes, *, rectification=None, normalize_lighting=False, read_text=True):
    """Return bounded observations and a proposal. Geometry-only rechecks skip OCR."""
    if type(read_text) is not bool:
        raise ValueError("read_text must be a boolean")
    observations = {
        "reference": {"sha256": _image_digest(image_bytes)},
        "regions": [], "text": [], "strokes": [], "topology_ambiguities": [],
    }
    proposal = _read_raster(BytesIO(image_bytes), observations, rectification, normalize_lighting, read_text=read_text)
    if read_text:
        _observe_record_text(observations["regions"], observations["text"])
    return observations, proposal
