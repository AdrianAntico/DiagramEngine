"""Fit editable routes to bounded longitudinal strokes and measured arrowheads."""

import math

from .raster_diagonals import _contact_painted, _oval_intersection, _surface_anchor
from .raster_loop_routes import compact_oval_loop
from .raster_obscured_head import recover_obscured_head
from .raster_routes import _Route, _components
from .raster_small_heads import terminal_shape as _head_shape


def _profile(points, origin, direction, np, *, allow_rounding_gaps=False):
    offsets = points - origin
    normal = np.array((-direction[1], direction[0]))
    longitudinal, transverse = offsets @ direction, offsets @ normal
    start = float(longitudinal.min())
    bands = np.rint(longitudinal - start).astype(int)
    length = int(bands.max()) + 1
    counts = np.bincount(bands)
    missing = np.flatnonzero(counts == 0)
    if len(missing) and (not allow_rounding_gaps or len(missing) > .32 * length
                         or (np.diff(missing) == 1).any()):
        return None
    lower, upper = np.full(length, np.inf), np.full(length, -np.inf)
    np.minimum.at(lower, bands, transverse)
    np.maximum.at(upper, bands, transverse)
    if len(missing):
        observed = np.flatnonzero(counts)
        lower[missing] = np.interp(missing, observed, lower[observed])
        upper[missing] = np.interp(missing, observed, upper[observed])
    return normal, start, bands, lower, upper, counts


def _project(points, np, *, allow_rounding_gaps=False):
    origin = points.mean(axis=0)
    offsets = points - origin
    variance, axes = np.linalg.eigh(offsets.T @ offsets)
    if variance[-1] < 4 * variance[0]:
        return None
    direction = axes[:, -1]
    if direction[0] < 0:
        direction = -direction
    profile = _profile(points, origin, direction, np, allow_rounding_gaps=allow_rounding_gaps)
    return (origin, direction, *profile) if profile is not None else None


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


def _flat_contact(point, tangent, box, outbound, np, *, allow_corner=False):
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
    if candidates or not allow_corner:
        return candidates[0] if len(candidates) == 1 else None
    for high_x, x in enumerate((left, right)):
        for high_y, y in enumerate((top, bottom)):
            corner = np.array((x, y))
            offset = corner - point
            distance = float(offset @ tangent)
            if abs(distance) > 3 or np.linalg.norm(offset - distance * tangent) > 1.25:
                continue
            if (bool(tangent[0] > 0) == bool(high_x)) != outbound:
                continue
            if (bool(tangent[1] > 0) == bool(high_y)) != outbound:
                continue
            if abs(tangent[0]) > abs(tangent[1]):
                side, offset = ("right" if high_x else "left"), high_y
            else:
                side, offset = ("bottom" if high_y else "top"), high_x
            candidates.append((distance, corner, {"side": side, "offset": float(offset)}))
    return candidates[0] if len(candidates) == 1 else None


def _skew_contact(point, tangent, box, vertices, outbound, ink, np):
    starts = np.asarray(vertices)
    spans = np.roll(starts, -1, axis=0) - starts
    relative = starts - point
    lengths = np.linalg.norm(spans, axis=1)
    # Sketch vertices are in clockwise page order. Meet the interior of
    # one locally painted side, away from corners and grazing crossings.
    normal = np.column_stack((spans[:, 1], -spans[:, 0])) / lengths[:, None]
    incidence = normal @ tangent
    matches = []
    for index in np.flatnonzero(incidence * (1 if outbound else -1) >= .35):
        distance = float((relative[index] @ normal[index]) / incidence[index])
        if abs(distance) > 4.1:
            continue
        contact = point + distance*tangent
        side_unit = spans[index]/lengths[index]
        along = float((contact-starts[index]) @ side_unit)
        if not 6 <= along <= lengths[index]-6:
            continue
        if not all(_contact_painted(ink, contact, side_unit, first, last, np)
                   for first, last in ((-6, -3), (3, 6))):
            continue
        inside = tangent * (-1 if outbound else 1)
        if _contact_painted(ink, contact, inside, 5, 10, np):
            continue
        axis = int(np.argmax(abs(normal[index])))
        side = (("left", "right"), ("top", "bottom"))[axis][int(normal[index, axis] > 0)]
        low, high = box[1-axis], box[3-axis]
        if low < contact[1-axis] < high:
            matches.append((distance, contact, {"side": side, "offset": float((contact[1-axis]-low)/(high-low))}))
    return matches[0] if len(matches) == 1 else None


def _contact(point, tangent, outbound, boxes, leaves, ovals, ink, np, *, allow_corner=False,
             markerless=False, skew=None):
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
            contact = (_skew_contact(point, tangent, box, skew[i], outbound, ink, np) if skew and i in skew
                       else _flat_contact(point, tangent, box, outbound, np, allow_corner=allow_corner))
            if contact is None:
                continue
            distance, root, anchor = contact
        if abs(distance) > 4.1:
            continue
        painted = _contact_painted(ink, point, tangent, distance, 0, np)
        if not painted and markerless and abs(distance) <= 1.7:
            # Adjacent diagonal pixels can both be painted even if the
            # continuous subpixel probe rounds their midpoint to a neighbor.
            (sx, sy), (tx, ty) = np.rint([point, root]).astype(int)
            if (max(abs(sx - tx), abs(sy - ty)) <= 1 and
                    0 <= min(sx, tx) <= max(sx, tx) < ink.shape[1] and
                    0 <= min(sy, ty) <= max(sy, ty) < ink.shape[0]):
                painted = ink[sy, sx] and ink[ty, tx]
        if painted:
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


def _fit(points, boxes, leaves, ovals, ink, np, *, skew=None):
    # A thin, diagonally connected pixel sequence can skip buckets after
    # rotation and rounding. Use that fallback only for a markerless link.
    projected = _project(points, np, allow_rounding_gaps=True)
    if projected is None:
        return None
    origin, direction, normal, start, bands, low, high, counts = projected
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
    markerless = not (first or last)
    if markerless and skew:
        return None
    if not markerless and (not counts.all() or (first and last and start_head != end_head)):
        return None
    body = widths[first:length - last]
    if len(body) < 13 or np.max(body) > shaft + 2.2:
        return None
    # Require narrow, continuous ink for an unmarked link, then confirm an
    # oval attachment and a straight fitted path before emitting it.
    if markerless and (len(body) < 27 or np.max(body) > 3.1 or min(abs(direction)) < .22):
        return None
    # Derive the visible centerline of the shaft directly from measured ink.
    # An unmodeled branch or crossing creates wide bands and was refused above.
    lookahead = min(10, len(body) // 3)
    tangents = (centerline[first + lookahead] - start_point,
                end_point - centerline[-1 - last - lookahead])
    lengths = tuple(math.hypot(*tangent) for tangent in tangents)
    if min(lengths) < 3:
        return None
    starts = _contact(start_point, tangents[0] / lengths[0], True, boxes, leaves, ovals, ink, np,
                      markerless=markerless, skew=skew)
    stops = _contact(end_point, tangents[1] / lengths[1], False, boxes, leaves, ovals, ink, np,
                     markerless=markerless, skew=skew)
    if starts is None or stops is None or starts[0] == stops[0] or {starts[0], stops[0]} <= ovals:
        return None
    if markerless and not ({starts[0], stops[0]} & ovals):
        return None
    body_points = centerline[first:length - last]
    measured = np.vstack((starts[1], body_points, stops[1]))
    path = _simplify(measured, np)
    if path is None or (markerless and len(path) != 2):
        return None
    if len(path) == 2 and (start_head or end_head) == "filled_triangle":
        # Existing straight readers own solid, narrow connectors. Only
        # genuinely curved solid strokes add information here.
        return None
    return (
        (starts[0], stops[0]), (starts[2], stops[2]), (start_length, end_length),
        shaft, path, "markerless" if markerless else (start_head or end_head),
    )


def open_head_routes(boxes, leaves, ovals, free, ink, rgb, np, runs, color, *, deferred_loops=None, skew=None):
    """Yield measured strokes with unique contacts and supported terminal geometry."""
    if len(leaves) < 2 and not (ovals and deferred_loops is not None):
        return
    for component in _components((runs(line) for line in free), diagonal=True):
        area = sum(stop - start for _, start, stop in component)
        if not 19 <= area <= 8000:
            continue
        points = np.array([(x, y) for y, start, stop in component for x in range(start, stop)])
        if np.ptp(points, axis=0).max() < 17:
            continue
        result = _fit(points, boxes, leaves, ovals, ink, np, skew=skew) if len(leaves) > 1 else None
        if result is not None:
            layers, anchors, heads, shaft, path, shape = result
            if skew and not any(index in skew for index in layers):
                continue
            yield _Route(layers, anchors, tuple(bool(length) for length in heads),
                         color(rgb[points[:, 1], points[:, 0]]), max(1, round(shaft)), path), heads, shape, None
        elif not skew:
            recovered = (recover_obscured_head(points, boxes, leaves, ovals, ink, np, runs)
                         if len(leaves) > 1 else None)
            if recovered is not None:
                layers, anchors, heads, path, stroke = recovered
                route = _Route(layers, anchors, tuple(bool(length) for length in heads),
                               color(rgb[stroke[:, 1], stroke[:, 0]]), 1, path)
                yield route, heads, "hollow_triangle", "sealed_cavity_and_narrow_shaft"
            elif ovals and deferred_loops is not None:
                loop = compact_oval_loop(points, boxes, leaves, ovals, ink, rgb, np, runs, color, _contact)
                if loop is not None:
                    deferred_loops.append(loop)
