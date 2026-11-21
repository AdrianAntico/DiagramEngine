"""Fit editable routes to bounded longitudinal strokes and measured arrowheads."""

import math

from .raster_diagonals import _contact_painted, _oval_intersection, _surface_anchor
from .raster_routes import _Route, _components


def _profile(points, origin, direction, np):
    offsets = points - origin
    normal = np.array((-direction[1], direction[0]))
    longitudinal, transverse = offsets @ direction, offsets @ normal
    start = float(longitudinal.min())
    bands = np.rint(longitudinal - start).astype(int)
    length = int(bands.max()) + 1
    counts = np.bincount(bands)
    if not counts.all():
        return None
    lower, upper = np.full(length, np.inf), np.full(length, -np.inf)
    np.minimum.at(lower, bands, transverse)
    np.maximum.at(upper, bands, transverse)
    return normal, start, bands, lower, upper, counts


def _project(points, np):
    origin = points.mean(axis=0)
    offsets = points - origin
    variance, axes = np.linalg.eigh(offsets.T @ offsets)
    if variance[-1] < 4 * variance[0]:
        return None
    direction = axes[:, -1]
    if direction[0] < 0:
        direction = -direction
    profile = _profile(points, origin, direction, np)
    return (origin, direction, *profile) if profile is not None else None


def _head_shape(widths, centers, counts, shaft, np):
    """Classify a pair of diverging, roughly symmetric terminal wings."""
    limit = min(32, len(widths))
    peak = int(np.argmax(widths[:limit]))
    span = widths[peak]
    if peak < 3 or peak >= limit - 1 or span < shaft + 3.5:
        return None
    if widths[0] > max(shaft + 1.0, .65 * span):
        return None
    fitted = np.linspace(widths[0], span, peak + 1)
    if np.quantile(np.abs(widths[:peak + 1] - fitted), .9) > max(1.8, .18 * span):
        return None
    line = np.linspace(centers[0], centers[peak], peak + 1)
    if np.max(np.abs(centers[:peak + 1] - line)) > max(1.75, .15 * span):
        return None
    fall = widths[peak + 1:min(len(widths), peak + 2 + max(2, peak // 4))]
    if len(fall) == 0 or fall.min() > .55 * span:
        return None  # A second taper, as in an aggregation diamond, is not an arrow.
    sample = slice(max(2, peak // 2), peak + 1)
    density = counts / widths
    if np.quantile(density[sample], .2) >= .64:
        return "filled_triangle", peak
    if np.median(density[sample]) <= .67:
        broad_base = (widths[max(2, peak - 1):peak + 2] >= .75 * span)
        base_paint = density[max(2, peak - 1):peak + 2][broad_base]
        symbol = "hollow_triangle" if base_paint.max() >= .78 else "open_v"
        return symbol, peak
    late = slice(max(3, round(peak * .75)), peak + 1)
    early = slice(max(2, peak // 4), max(3, peak // 2))
    if np.median(density[early]) >= .82 and np.median(density[late]) <= .54:
        return "notched_arrow", peak
    return None


def _terminal(points, bands, widths, line, shaft, np):
    limit = min(42, len(widths) // 2)
    broad = np.flatnonzero(widths[:limit] > shaft + 2.25)
    if not len(broad):
        return 0, line[0], None, None
    # Find the head extent along the global stroke, then measure the head in
    # the tangent frame of the shaft. A curve can meet a wall at an angle
    # quite different from its overall principal direction.
    if broad[0] > 8 or broad[-1] >= limit - 2:
        return None
    stop = int(broad[-1]) + 1
    if stop + 5 >= len(widths):
        return None
    origin = line[stop]
    inward = line[min(stop + 10, len(widths) - 1)] - origin
    length = math.hypot(*inward)
    if length <= 3:
        return None
    inward /= length
    section = _profile(points[bands <= stop + 4], origin, inward, np)
    if section is None:
        return None
    normal, start, local_bands, lower, upper, counts = section
    centers = (upper + lower) / 2
    glyph = _head_shape(upper - lower + 1, centers, counts, shaft, np)
    if glyph is None:
        return None
    symbol, peak = glyph
    if symbol == "hollow_triangle":
        transverse = (points[bands <= stop + 4] - origin) @ normal
        cavity = np.arange(max(2, round(peak * .45)), max(3, round(peak * .8)))
        bisector = np.interp(local_bands, [0, peak], centers[[0, peak]])
        filled = np.unique(local_bands[np.abs(transverse - bisector) < 1.05])
        if np.isin(cavity, filled).sum() > len(cavity) // 3:
            return None
    return stop, origin + start * inward + centers[0] * normal, symbol, peak + 1


def _flat_contact(point, tangent, box, outbound):
    left, top, right, bottom = box
    candidates = []
    for axis, minimum, maximum, transverse_low, transverse_high, sides in (
            (0, left, right, top, bottom, ("left", "right")),
            (1, top, bottom, left, right, ("top", "bottom"))):
        if abs(tangent[axis]) < .18:
            continue
        high = bool(tangent[axis] > 0) == outbound
        side = sides[high]
        wall = maximum if high else minimum
        distance = (wall - point[axis]) / tangent[axis]
        contact = point + tangent * distance
        across = contact[1 - axis]
        # At a corner the painted side, and thus the editable port, is
        # ambiguous. These candidates only bind to clearly observed sides.
        if abs(distance) <= 4.1 and transverse_low + 2 <= across <= transverse_high - 2:
            candidates.append((distance, contact, {
                "side": side, "offset": float((across - transverse_low) / (transverse_high - transverse_low)),
            }))
    return candidates[0] if len(candidates) == 1 else None


def _contact(point, tangent, outbound, boxes, leaves, ovals, ink, np):
    hits = []
    for i in leaves:
        left, top, right, bottom = box = boxes[i]
        if not (left - 5 <= point[0] <= right + 5 and top - 5 <= point[1] <= bottom + 5):
            continue
        if i in ovals:
            interval = _oval_intersection(point, tangent, box, np)
            if interval is None or not interval[2]:
                continue
            distance = interval[1] if outbound else interval[0]
            root = point + distance * tangent
            anchor = _surface_anchor(root, box)
        else:
            contact = _flat_contact(point, tangent, box, outbound)
            if contact is None:
                continue
            distance, root, anchor = contact
        if abs(distance) <= 4.1 and _contact_painted(ink, point, tangent, distance, 0, np):
            hits.append((i, root, anchor))
    return hits[0] if len(hits) == 1 else None


def _simplify(points, np):
    retained, queue = {0, len(points) - 1}, [(0, len(points) - 1)]
    while queue:
        first, last = queue.pop()
        if last <= first + 1:
            continue
        p, q = points[first], points[last]
        axis = q - p
        magnitude = float(np.linalg.norm(axis))
        if magnitude < 1:
            return None
        across = (points[first + 1:last] - p) @ np.array((-axis[1], axis[0]))
        index = int(np.argmax(np.abs(across)))
        if abs(across[index]) > magnitude * 1.35:
            pivot = first + 1 + index
            retained.add(pivot)
            if len(retained) > 30:
                return None
            queue.extend(((first, pivot), (pivot, last)))
    return [[float(x), float(y)] for x, y in points[sorted(retained)]]


def same_stroke(first, second, np):
    """Compare the measured loci so nearby, genuinely separate edges remain distinct."""
    def close(path, reference):
        segments = reference[1:] - reference[:-1]
        lengths = np.linalg.norm(segments, axis=1)
        samples = path[:-1, None] + (path[1:] - path[:-1])[:, None] * np.array([0., .25, .5, .75])[:, None]
        offsets = samples.reshape(-1, 1, 2) - reference[None, :-1]
        fractions = np.sum(offsets * segments, axis=2) / np.maximum(lengths ** 2, 1e-10)
        distance = np.linalg.norm(offsets - np.clip(fractions, 0, 1)[:, :, None] * segments, axis=2)
        return np.max(np.min(distance, axis=1)) <= 2.2

    a, b = np.array(first), np.array(second)
    return close(a, b) and close(b, a)


def _fit(points, boxes, leaves, ovals, ink, np):
    projected = _project(points, np)
    if projected is None:
        return None
    origin, direction, normal, start, bands, low, high, _ = projected
    widths, centers = high - low + 1, (high + low) / 2
    length = len(widths)
    if length < 19:
        return None
    shaft = float(np.median(widths[length // 3:2 * length // 3]))
    if shaft > 5.5:
        return None
    positions = start + np.arange(length)
    centerline = origin + positions[:, None] * direction + centers[:, None] * normal
    left = _terminal(points, bands, widths, centerline, shaft, np)
    right = _terminal(points, length - bands - 1, widths[::-1], centerline[::-1], shaft, np)
    if left is None or right is None:
        return None
    first, start_point, start_head, start_length = left
    last, end_point, end_head, end_length = right
    if not (first or last) or (first and last and start_head != end_head):
        return None
    body = widths[first:length - last]
    if len(body) < 13 or np.max(body) > shaft + 2.2:
        return None
    # Derive the visible centerline of the shaft directly from measured ink.
    # An unmodeled branch or crossing creates wide bands and was refused above.
    lookahead = min(10, len(body) // 3)
    tangents = (centerline[first + lookahead] - start_point,
                end_point - centerline[-1 - last - lookahead])
    lengths = tuple(math.hypot(*tangent) for tangent in tangents)
    if min(lengths) < 3:
        return None
    starts = _contact(start_point, tangents[0] / lengths[0], True, boxes, leaves, ovals, ink, np)
    stops = _contact(end_point, tangents[1] / lengths[1], False, boxes, leaves, ovals, ink, np)
    if starts is None or stops is None or starts[0] == stops[0] or {starts[0], stops[0]} <= ovals:
        return None
    body_points = centerline[first:length - last]
    measured = np.vstack((starts[1], body_points, stops[1]))
    path = _simplify(measured, np)
    if path is None:
        return None
    if len(path) == 2 and (start_head or end_head) == "filled_triangle":
        # Existing straight readers own solid, narrow connectors. Only
        # genuinely curved solid strokes add information here.
        return None
    return (
        (starts[0], stops[0]), (starts[2], stops[2]), (start_length, end_length),
        shaft, path, start_head or end_head,
    )


def open_head_routes(boxes, leaves, ovals, free, ink, rgb, np, runs, color):
    """Yield continuously painted, headed strokes with unique contacts."""
    if len(leaves) < 2:
        return
    for component in _components((runs(line) for line in free), diagonal=True):
        area = sum(stop - start for _, start, stop in component)
        if not 19 <= area <= 8000:
            continue
        points = np.array([(x, y) for y, start, stop in component for x in range(start, stop)])
        if np.ptp(points, axis=0).max() < 17:
            continue
        result = _fit(points, boxes, leaves, ovals, ink, np)
        if result is not None:
            layers, anchors, heads, shaft, path, shape = result
            yield _Route(layers, anchors, tuple(bool(length) for length in heads),
                         color(rgb[points[:, 1], points[:, 0]]), max(1, round(shaft)), path), heads, shape
