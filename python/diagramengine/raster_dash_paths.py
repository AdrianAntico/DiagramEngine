"""Connect repeated oblique dash fragments to independently observed terminals."""

from collections import defaultdict
from dataclasses import dataclass
import math

from .raster_open_routes import _contact, _head_shape, _simplify
from .raster_routes import _Route, _components, outside_shapes


@dataclass(frozen=True)
class _Dash:
    ends: tuple
    direction: object
    length: float
    width: float
    paint: object


def _fragments(mask, ink, rgb, runs, np):
    dashes, terminals = [], []
    for component in _components((runs(row) for row in mask), diagonal=True):
        area = sum(right - left for _, left, right in component)
        if not 4 <= area <= 280:
            continue
        points = np.array([(x, y) for y, left, right in component for x in range(left, right)])
        y, x = points[:, 1], points[:, 0]
        strong = ink[y, x]
        if strong.sum() < 2:
            continue
        origin = points.mean(axis=0)
        offsets = points - origin
        variance, axes = np.linalg.eigh(offsets.T @ offsets)
        axis = axes[:, -1]
        height = np.ptp(offsets @ axes[:, 0]) + 1
        projection = offsets @ axis
        length = float(np.ptp(projection) + 1)
        if 3.6 <= length <= 30 and height <= 3.9 and variance[-1] >= 7 * variance[0]:
            low, high = (origin + axis * limit for limit in (projection.min(), projection.max()))
            paint = np.quantile(rgb[y, x][strong], .20, axis=0)
            dashes.append(_Dash((low, high), axis, length, height, paint))
        elif strong.sum() >= 7 and 11 <= area and 5 <= np.ptp(points, axis=0).max() <= 38:
            terminals.append(points)
    return dashes, terminals


def _cell(point):
    return tuple(math.floor(value / 12) for value in point)


def _neighbors(index, point):
    x, y = _cell(point)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            yield from index.get((x + dx, y + dy), ())


def _outward(dash, end):
    return dash.direction if end else -dash.direction


def _links(dashes, index, np):
    """Only mutually preferred endpoints can participate in a route."""
    best = {}
    for i, dash in enumerate(dashes):
        for end, point in enumerate(dash.ends):
            candidates = []
            outward = _outward(dash, end)
            for j, opposite in _neighbors(index, point):
                if i == j:
                    continue
                neighbor = dashes[j]
                delta = neighbor.ends[opposite] - point
                gap = float(np.linalg.norm(delta))
                if not 1.3 <= gap <= min(11, max(5.9, 1.12 * max(dash.length, neighbor.length))):
                    continue
                align = min(float(delta @ outward), -float(delta @ _outward(neighbor, opposite))) / gap
                if (align < .85 or abs(dash.length - neighbor.length) > max(2.5, .43 * dash.length)
                        or np.max(np.abs(dash.paint - neighbor.paint)) > 52):
                    continue
                candidates.append((gap + gap * (1 - align) * 3, (j, opposite), gap))
            candidates.sort()
            if candidates and (len(candidates) == 1 or candidates[1][0] - candidates[0][0] > 1.2):
                _, other, gap = candidates[0]
                best[i, end] = other, gap
    return {key: value for key, value in best.items()
            if value[0] in best and best[value[0]][0] == key}


def _chain(first, entering, links, np):
    indices, gaps, seen = [], [], set()
    i, end = first, entering
    while i not in seen and len(indices) < 160:
        seen.add(i)
        indices.append((i, end))
        link = links.get((i, 1 - end))
        if link is None:
            break
        (i, end), gap = link
        gaps.append(gap)
    if len(indices) < 4 or len(gaps) != len(indices) - 1:
        return None
    if max(gaps) - min(gaps) > max(2.8, .65 * np.median(gaps)):
        return None
    return indices, gaps


def _clear_join(before, after, ink, np):
    axis = after - before
    length = float(np.linalg.norm(axis))
    steps = np.arange(1.35, length - 1.30, .65)
    samples = np.rint(before + steps[:, None] * (axis / length)).astype(int)
    x, y = samples.T
    if ((x < 0) | (x >= ink.shape[1]) | (y < 0) | (y >= ink.shape[0])).any():
        return False
    return not ink[y, x].any()


def _terminal(points, last, end, boxes, leaves, ovals, ink, rgb, np):
    outbound = _outward(last, end)
    point = last.ends[end]
    offsets = points - point
    along = offsets @ outbound
    across = offsets @ np.array((-outbound[1], outbound[0]))
    closest = float(along.min())
    if (not -.6 <= closest <= min(11, max(5.5, last.length)) or
            np.min(np.linalg.norm(offsets, axis=1)) > min(12, max(6, last.length + 1)) or
            abs(float(np.median(across))) > max(2.2, .25 * np.ptp(across))):
        return None
    y, x = points[:, 1], points[:, 0]
    terminal_paint = np.quantile(rgb[y, x][ink[y, x]], .20, axis=0)
    shaft_color, terminal_color = 255 - last.paint, 255 - terminal_paint
    if shaft_color @ terminal_color < .96 * np.linalg.norm(shaft_color) * np.linalg.norm(terminal_color):
        return None
    # Read the glyph from the tip back towards the repeated shaft. Small
    # antialiased heads need not share pixels with the final dash.
    bands = np.rint(along.max() - along).astype(int)
    counts = np.bincount(bands)
    if len(counts) < 4 or not counts.all():
        return None
    lower, upper = np.full(len(counts), np.inf), np.full(len(counts), -np.inf)
    np.minimum.at(lower, bands, across)
    np.maximum.at(upper, bands, across)
    centers = (lower + upper) / 2
    widths = upper - lower + 1
    # Pad with the shaft widths for the same wing/base classification used
    # by the continuous route reader.
    glyph = _head_shape(np.r_[widths, np.full(4, last.width)], np.r_[centers, np.zeros(4)],
                        np.r_[counts, np.ones(4)], last.width, np)
    if glyph is None:
        return None
    symbol, peak = glyph
    tail = slice(peak + 1, None)
    bisector = centers[0] + np.arange(len(widths)) * (centers[peak] - centers[0]) / peak
    central_tail = np.abs(centers[tail] - bisector[tail]) < max(1.6, .22 * widths[peak])
    taper = (counts[tail] >= 2) & (widths[tail] < .42 * widths[peak]) & central_tail
    if taper.sum() >= 2:
        return None  # A detached closed shape tapered at both ends is ambiguous.
    # Compact filled tips can share a strong core with notched glyphs. A
    # pair of wide bands with sparse interiors preserves the notch evidence.
    broad = widths >= max(7.0, .88 * widths[peak])
    if symbol == "filled_triangle" and (broad & (counts / widths < .63)).sum() >= 2:
        symbol = "notched_arrow"
    tip = point + along.max() * outbound + centers[0] * np.array((-outbound[1], outbound[0]))
    receiver = _contact(tip, outbound, False, boxes, leaves, ovals, ink, np)
    return (*receiver, symbol, peak) if receiver is not None else None


def dashed_path_routes(boxes, leaves, ovals, containers, cardinal, ink, rgb, np, runs, color, inverted):
    """Fit a bent dashed shaft and a separate, painted terminal at a real shape."""
    # A secondary light threshold is for antialias continuity only. Every
    # fragment must also include strong pixels from the primary ink mask.
    if inverted or len(leaves) < 2:
        return
    soft = ink | ((rgb.min(axis=2) >= 120) & (rgb.max(axis=2) <= 211))
    free = outside_shapes(soft, boxes, containers, np, cardinal=cardinal)
    # Weak pixels parallel to a wall belong to its antialiased fringe.
    # Exclude this fringe from fragment components while leaving strong ink
    # intact and checking the true wall contacts against the full image.
    for i in leaves:
        if i in ovals:
            continue
        left, top, right, bottom = boxes[i]
        for mask, strong, x0, y0, x1, y1 in (
                (free, ink, left, top, right, bottom),
                (free.T, ink.T, top, left, bottom, right)):
            for wall in (y0 - 1, y1 + 1):
                if 0 <= wall < len(mask):
                    mask[wall, x0:x1 + 1] &= strong[wall, x0:x1 + 1]
    dashes, terminals = _fragments(free, ink, rgb, runs, np)
    if not 4 <= len(dashes) <= 5000 or not terminals:
        return
    ends, heads = defaultdict(list), defaultdict(list)
    for i, dash in enumerate(dashes):
        for end, point in enumerate(dash.ends):
            ends[_cell(point)].append((i, end))
    for points in terminals:
        x, y = points.min(axis=0)
        right, bottom = points.max(axis=0)
        for column in range(x // 12, right // 12 + 1):
            for row in range(y // 12, bottom // 12 + 1):
                heads[column, row].append(points)
    links = _links(dashes, ends, np)
    for i, dash in enumerate(dashes):
        for end, point in enumerate(dash.ends):
            if (i, end) in links or (i, 1 - end) not in links:
                continue
            start = _contact(point, -_outward(dash, end), True, boxes, leaves, ovals, soft, np, allow_corner=True)
            if start is None:
                continue
            chain = _chain(i, end, links, np)
            if chain is None:
                continue
            indices, gaps = chain
            last_index, entering = indices[-1]
            last = dashes[last_index]
            terminal_candidates, seen = [], set()
            for points in _neighbors(heads, last.ends[1 - entering]):
                if id(points) in seen:
                    continue
                seen.add(id(points))
                terminal = _terminal(points, last, 1 - entering, boxes, leaves, ovals, ink, rgb, np)
                if terminal is not None:
                    terminal_candidates.append(terminal)
            if len(terminal_candidates) != 1:
                continue
            stop = terminal_candidates[0]
            if start[0] == stop[0]:
                continue
            dash_steps = [point for part, entering in indices
                          for point in (dashes[part].ends[entering], dashes[part].ends[1 - entering])]
            if any(not _clear_join(before, after, ink, np)
                   for before, after in zip(dash_steps[1::2], dash_steps[2::2])):
                continue
            path = _simplify(np.vstack((start[1], dash_steps, stop[1])), np)
            if path is None or len(path) <= 2:
                continue
            body = [dashes[part] for part, _ in indices]
            evidence = {"fragment_count": len(body), "length": float(np.median([x.length for x in body])),
                        "gap": float(np.median(gaps)),
                        "fragments": np.array(dash_steps).reshape(-1, 2, 2).tolist()}
            route = _Route((start[0], stop[0]), (start[2], stop[2]), (False, True),
                           color(np.array([x.paint for x in body])), max(1, round(np.median([x.width for x in body]))),
                           path)
            yield route, (None, stop[4] + 1), stop[3], evidence
