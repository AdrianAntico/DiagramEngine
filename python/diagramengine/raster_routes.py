"""Recover orthogonal traces from the existing raster ink mask."""

from collections import defaultdict
from itertools import combinations
from typing import NamedTuple

from .raster_small_heads import small_filled_head, small_painted_head


class _Segment(NamedTuple):
    axis: int
    fixed: int
    low: int
    high: int
    width: int


class _Route(NamedTuple):
    layers: tuple
    anchors: tuple
    heads: tuple
    color: str
    width: int
    path: list
    crossing: tuple | None = None
    compact_heads: tuple | None = None
    additional_crossings: tuple = ()
    terminal_shape: str | None = None


class _InkPath(NamedTuple):
    origin: tuple
    mask: object
    segments: tuple
    path: list
    contacts: tuple


def _components(rows, *, diagonal=False):
    """Connected components of interval runs, without a per-pixel graph."""
    touch = int(diagonal)
    runs, roots, previous = [], [], []

    def root(index):
        while roots[index] != index:
            roots[index] = roots[roots[index]]
            index = roots[index]
        return index

    for y, row in enumerate(rows):
        current = []
        left = 0
        for begin, end in row:
            begin, end = int(begin), int(end)
            index = len(runs)
            if index == 60000:
                return []
            runs.append((y, begin, end))
            roots.append(index)
            current.append(index)
            while left < len(previous) and runs[previous[left]][2] + touch <= begin:
                left += 1
            for prior in range(left, len(previous)):
                neighbor = previous[prior]
                if runs[neighbor][1] - touch >= end:
                    break
                roots[root(neighbor)] = root(index)
        previous = current
    grouped = defaultdict(list)
    for i, run in enumerate(runs):
        grouped[root(i)].append(run)
    return grouped.values()


def outline_distances(dimensions, shape, np):
    height, width = dimensions
    y, x = np.ogrid[:height, :width]
    dx, dy = (2 * x - width + 1) / (width - 1), (2 * y - height + 1) / (height - 1)
    return np.abs(dx) + np.abs(dy) if shape == "diamond" else dx ** 2 + dy ** 2


def outside_shapes(ink, boxes, containers, np, *, cardinal=None):
    cardinal = cardinal or {}
    free = ink.copy()
    for i, (left, top, right, bottom) in enumerate(boxes):
        if i not in containers:
            inside = free[top:bottom + 1, left:right + 1]
            if i in cardinal:
                inside &= outline_distances(inside.shape, cardinal[i], np) > 1.06
            else:
                inside[:] = False
            continue
        for view, original, bounds in (
                (free, ink, (left, top, right, bottom)),
                (free.T, ink.T, (top, left, bottom, right))):
            first, start, last, stop = bounds
            for low, high in ((first, first + 3), (last - 2, last + 1)):
                # Remove the enclosing wall while retaining perpendicular ink
                # that demonstrably continues on both sides of that wall.
                crossing = np.zeros(stop - start + 1, dtype=bool)
                if low >= 5 and high + 5 <= view.shape[1]:
                    crossing = (original[start:stop + 1, low - 5:low].all(axis=1) &
                                original[start:stop + 1, high:high + 5].all(axis=1))
                view[start:stop + 1, low:high] &= crossing[:, None]
    return free


def _segments(mask, runs):
    segments = []
    for axis, view in enumerate((mask, mask.T)):
        # The geometric search concerns visible runs longer than the arrow
        # wings that can be observed by the endpoint head detector.
        for group in _components((pair for pair in runs(row) if pair[1] - pair[0] >= 22) for row in view):
            fixed = (group[0][0] + group[-1][0]) // 2
            width = group[-1][0] - group[0][0] + 1
            if width > 5:
                return []
            center = [entry for entry in group if entry[0] == fixed]
            if len(center) != 1:
                return []
            _, low, high = center[0]
            segments.append(_Segment(axis, fixed, low, high - 1, width))
    return segments


def _segment_end(segment, joint):
    near, far = sorted((segment.low, segment.high), key=lambda x: abs(joint - x))
    if abs(joint - near) > 4:
        return None
    return (far, segment.fixed) if segment.axis == 0 else (segment.fixed, far)


def _trace(segments):
    """Return an unambiguous two-ended path through observed segment ends."""
    if len(segments) == 1:
        axis, fixed, low, high, _ = segments[0]
        return [(fixed, end) if axis else (end, fixed) for end in (low, high)]
    if not 2 <= len(segments) <= 16:
        return None
    links = [[] for _ in segments]
    for a, b in combinations(range(len(segments)), 2):
        h, v = segments[a], segments[b]
        if h.axis == v.axis:
            continue
        if h.axis:
            h, v = v, h
        x, y = v.fixed, h.fixed
        if not (h.low - 4 <= x <= h.high + 4 and v.low - 4 <= y <= v.high + 4):
            continue
        if _segment_end(h, x) is None or _segment_end(v, y) is None:
            return None
        links[a].append((b, (x, y)))
        links[b].append((a, (x, y)))
    ends = [i for i, adjacent in enumerate(links) if len(adjacent) == 1]
    if len(ends) != 2 or any(not 1 <= len(adjacent) <= 2 for adjacent in links):
        return None
    for segment, adjacent in zip(segments, links):
        if len(adjacent) == 2:
            a, b = [point[segment.axis] for _, point in adjacent]
            if abs(a - b) < segment.high - segment.low - 8:
                return None
    start, end = ends
    first = _segment_end(segments[start], links[start][0][1][segments[start].axis])
    last = _segment_end(segments[end], links[end][0][1][segments[end].axis])
    path = [first]
    seen = {start}
    current = start
    while current != end:
        next_step = [(i, point) for i, point in links[current] if i not in seen]
        if len(next_step) != 1:
            return None
        current, join = next_step[0]
        seen.add(current)
        path.append(join)
    if len(seen) == len(segments):
        return [*path, last]
    return None


def _endpoint(point, adjacent, leaves, centered=()):
    x, y = point
    nx, ny = adjacent
    hits = []
    for index, (left, top, right, bottom) in leaves:
        if y == ny and top + 5 <= y <= bottom - 5:
            if index in centered and abs(2 * y - top - bottom) > 2:
                continue
            offset = .5 if index in centered else (y - top) / (bottom - top)
            if x < nx and 1 <= x - right <= 4:
                hits.append((index, {"side": "right", "offset": offset}))
            if x > nx and 1 <= left - x <= 4:
                hits.append((index, {"side": "left", "offset": offset}))
        elif x == nx and left + 5 <= x <= right - 5:
            if index in centered and abs(2 * x - left - right) > 2:
                continue
            offset = .5 if index in centered else (x - left) / (right - left)
            if y < ny and 1 <= y - bottom <= 4:
                hits.append((index, {"side": "bottom", "offset": offset}))
            if y > ny and 1 <= top - y <= 4:
                hits.append((index, {"side": "top", "offset": offset}))
    return hits[0] if len(hits) == 1 else None


def _follow_head(mask, endpoint, adjacent, np, head):
    x, y = endpoint
    nx, ny = adjacent
    size = abs(nx - x) + abs(ny - y) + 1
    across = np.arange(-7, 8)[:, None]
    along = np.arange(min(size, 40))[None, :]
    if ny == y:
        ys, xs = y + across, x + (1 if nx > x else -1) * along
    else:
        ys, xs = y + (1 if ny > y else -1) * along, x + across
    area = mask[ys.clip(0, mask.shape[0] - 1), xs.clip(0, mask.shape[1] - 1)]
    area &= (0 <= ys) & (ys < mask.shape[0]) & (0 <= xs) & (xs < mask.shape[1])
    return head(area, 7)


def _compact_terminal(mask, colors, point, adjacent, box, np, *, painted=False):
    x, y = point
    nx, ny = adjacent
    vertical = x == nx
    cross, start, inside = (x, y, ny) if vertical else (y, x, nx)
    direction = 1 if inside > start else -1
    wall = box[int(vertical) + (2 if direction > 0 else 0)]
    view = mask.T if vertical else mask
    pixels = colors.transpose(1, 0, 2) if vertical else colors
    if not 7 <= cross < view.shape[0] - 7:
        return False, None
    bridge = direction * (start - wall)
    if not 1 <= bridge <= 4 or not view[cross, min(wall, start):max(wall, start) + 1].all():
        return False, None
    columns = start + direction * np.arange(19)
    if columns.min() < 0 or columns.max() >= view.shape[1]:
        return False, None
    rows = slice(cross - 7, cross + 8)
    if painted:
        return True, small_painted_head(view[rows, columns], pixels[rows, columns], np, wall_tip=bridge == 1)
    length = small_filled_head(view[rows, columns], pixels[rows, columns], 7, np)
    return True, ("filled_triangle", length) if length else None


def _clear_tube(mask, first, second, radius):
    x, y = first
    nx, ny = second
    mask[max(0, min(y, ny) - radius):max(y, ny) + radius + 1,
         max(0, min(x, nx) - radius):max(x, nx) + radius + 1] = False


def _route(segments, mask, pixels, origin, leaves, np, head, color, source=None, *, painted=False, centered=()):
    local = _trace(segments)
    if local is None:
        return None
    left, top = origin
    path = [(x + left, y + top) for x, y in local]
    first = _endpoint(path[0], path[1], leaves, centered)
    last = _endpoint(path[-1], path[-2], leaves, centered)
    if first is None or last is None or first[0] == last[0]:
        return None
    tips = ((local[0], local[1]), (local[-1], local[-2]))
    heads = tuple(_follow_head(mask, end, adjacent, np, head) for end, adjacent in tips)
    compact = shape = None
    if source is not None and not any(heads) and all(segment.width <= 3 for segment in segments):
        boxes = dict(leaves)
        ends = (
            _compact_terminal(*source, path[0], path[1], boxes[first[0]], np, painted=painted),
            _compact_terminal(*source, path[-1], path[-2], boxes[last[0]], np, painted=painted),
        )
        shapes = {marker[0] for _, marker in ends if marker}
        if all(wall for wall, _ in ends) and len(shapes) == 1:
            compact = tuple(marker[1] if marker else None for _, marker in ends)
            heads = tuple(map(bool, compact))
            if painted:
                shape = next(iter(shapes))
    residual = mask.copy()
    for a, b in zip(local, local[1:]):
        _clear_tube(residual, a, b, 3)
    for marker, (end, adjacent) in zip(heads, tips):
        if marker:
            x, y = end
            nx, ny = adjacent
            cap = (x + max(-18, min(18, nx - x)), y + max(-18, min(18, ny - y)))
            _clear_tube(residual, end, cap, 9)
    if residual.any():
        return None
    width = int(np.median([segment.width for segment in segments]))
    return _Route((first[0], last[0]), (first[1], last[1]), heads, color(pixels[mask]), width, path,
                  compact_heads=compact, terminal_shape=shape)


def _join_occluded(segments, other):
    """Close only a narrow gap inside a perpendicular strand of the other color."""
    rows = defaultdict(list)
    for segment in segments:
        rows[segment.axis, segment.fixed, segment.width].append(segment)
    result = []
    for row in rows.values():
        row.sort(key=lambda segment: segment.low)
        current = row[0]
        for following in row[1:]:
            gap = following.low - current.high - 1
            across = [peer for peer in other if peer.axis != current.axis
                      and current.high < peer.fixed < following.low
                      and peer.low <= current.fixed - 20 <= current.fixed + 20 <= peer.high]
            if (len(across) == 1 and 1 <= gap <= across[0].width + 2
                    and abs(2 * across[0].fixed - following.low - current.high) <= 2):
                current = current._replace(high=following.high)
            else:
                result.append(current)
                current = following
        result.append(current)
    return result


def _crossing_points(first, second):
    crossings = []
    for p in zip(first, first[1:]):
        for q in zip(second, second[1:]):
            p_vertical, q_vertical = p[0][0] == p[1][0], q[0][0] == q[1][0]
            if p_vertical == q_vertical:
                axis = int(p_vertical)
                if (p[0][1 - axis] == q[0][1 - axis]
                        and max(min(a[axis] for a in p), min(b[axis] for b in q))
                        <= min(max(a[axis] for a in p), max(b[axis] for b in q))):
                    return None
                continue
            h, v = (q, p) if p_vertical else (p, q)
            x, y = v[0][0], h[0][1]
            left, right = sorted((h[0][0], h[1][0]))
            top, bottom = sorted((v[0][1], v[1][1]))
            if left <= x <= right and top <= y <= bottom:
                if min(x - left, right - x, y - top, bottom - y) < 20 or len(crossings) == 4:
                    return None
                if any(max(abs(x - px), abs(y - py)) < 16 for px, py in crossings):
                    return None
                crossings.append((x, y))
    return sorted(crossings)


def _ink_distance(colors, foreground, backdrop, np, limit):
    slope = backdrop - foreground
    displacement = colors[:, None] - foreground
    length = np.maximum(1, (slope * slope).sum(axis=1))
    blend = np.clip((displacement * slope).sum(axis=2) / length, 0, limit)
    return np.abs(displacement - blend[:, :, None] * slope).sum(axis=2)


def _blend_at_crossing(colors, palette, backdrop, np):
    if not len(colors):
        return True
    origin = palette[0].astype(np.float32)
    colors = colors - origin
    basis = np.column_stack((palette[1] - origin, backdrop - origin))
    weights, _, _, _ = np.linalg.lstsq(basis, colors.T, rcond=None)
    return bool((weights >= -.03).all() and (weights.sum(axis=0) <= 1.03).all()
                and (np.abs(colors.T - basis @ weights).sum(axis=0) <= 12).all())


def _separate_crossing(mask, pixels, origin, leaves, np, runs, head, color):
    # Separate two consistent ink colors. Unassigned ink can be a junction
    # mark, a third wire, or an annotation, so it rules out automatic recovery.
    color_values = pixels[mask]
    unique, counts = np.unique(color_values, axis=0, return_counts=True)
    if len(unique) < 2:
        return ()
    best = np.argsort(-counts, kind="stable")[:2]
    palette = unique[best].astype(np.int16)
    if (counts[best[1]] < max(45, len(color_values) * .06)
            or np.abs(palette[0] - palette[1]).sum() <= 110):
        return ()
    color_values = color_values.astype(np.float32)
    samples = pixels[::16, ::16].reshape(-1, 3)
    light = samples[samples.mean(axis=1) > 190]
    backdrop = np.median(light, axis=0) if len(light) else np.array([255., 255., 255.])
    distances = _ink_distance(color_values, palette, backdrop, np, .65)
    known = distances.min(axis=1) <= 27
    separations = distances.argmin(axis=1)
    masks = []
    for index in range(2):
        part = np.zeros_like(mask)
        part[mask] = known & (separations == index)
        masks.append(part)
    raw = [_segments(part, runs) for part in masks]
    routes = [_route(_join_occluded(segments, raw[1 - i]), masks[i], pixels,
                     origin, leaves, np, head, color) for i, segments in enumerate(raw)]
    if any(route is None or not any(route.heads) for route in routes):
        return ()
    if len({layer for route in routes for layer in route.layers}) != 4:
        return ()
    crossings = _crossing_points(routes[0].path, routes[1].path)
    if not crossings:
        return ()
    if not known.all():
        # The two rendered colors can blend exactly where one covers another.
        # Small port decorations can also be present at the four attachments.
        # Other unexplained ink, including a junction mark, stays ambiguous.
        y, x = np.nonzero(mask)
        x, y = x[~known] + origin[0], y[~known] + origin[1]
        unexplained = np.ones(len(x), dtype=bool)
        for route in routes:
            for end in (route.path[0], route.path[-1]):
                unexplained &= (x - end[0]) ** 2 + (y - end[1]) ** 2 > 25
        in_crossing = np.zeros(len(x), dtype=bool)
        for cx, cy in crossings:
            in_crossing |= (np.abs(x - cx) <= 3) & (np.abs(y - cy) <= 3)
        if ((unexplained & ~in_crossing).any()
                or not _blend_at_crossing(color_values[~known][unexplained], palette, backdrop, np)):
            return ()
    return tuple(route._replace(crossing=crossings[0], additional_crossings=tuple(crossings[1:]))
                 for route in routes)


def _crossing_paths(segments, limit=1, *, verified_terminal_crossing=None):
    """Separate bends from interior crossings on a bounded stroke component."""
    if not 2 <= len(segments) <= 12:
        return None
    bonds = [set() for _ in segments]
    crossings = []
    for a, b in combinations(range(len(segments)), 2):
        h, v = sorted((a, b), key=lambda index: segments[index].axis)
        horizontal, vertical = segments[h], segments[v]
        if horizontal.axis == vertical.axis:
            continue
        x, y = vertical.fixed, horizontal.fixed
        if not (horizontal.low - 4 <= x <= horizontal.high + 4
                and vertical.low - 4 <= y <= vertical.high + 4):
            continue
        if _segment_end(horizontal, x) and _segment_end(vertical, y):
            bonds[a].add(b)
            bonds[b].add(a)
        elif (min(x - horizontal.low, horizontal.high - x, y - vertical.low, vertical.high - y) >= 20
              or (x, y) == verified_terminal_crossing):
            crossings.append((h, v, horizontal, vertical))
        else:
            return None
    if not 1 <= len(crossings) <= limit:
        return None

    def connected(start):
        pending, seen = [start], set()
        while pending:
            index = pending.pop()
            if index not in seen:
                seen.add(index)
                pending.extend(bonds[index] - seen)
        return seen

    membership = {}
    strands = []
    for index in range(len(segments)):
        if index in membership:
            continue
        component = sorted(connected(index))
        membership.update((entry, len(strands)) for entry in component)
        strands.append([segments[entry] for entry in component])
    if not 2 <= len(strands) <= limit + 1:
        return None
    contacts = [(membership[a], membership[b], h, v) for a, b, h, v in crossings]
    if any(a == b for a, b, _, _ in contacts) or len({part for a, b, _, _ in contacts for part in (a, b)}) != len(strands):
        return None
    return strands, contacts


def _narrow_crossing(mask, horizontal, vertical, np, *, antialias=False):
    x, y = vertical.fixed, horizontal.fixed
    if not (13 <= x < mask.shape[1] - 13 and 13 <= y < mask.shape[0] - 13):
        return False
    y_band = y - (horizontal.width - 1) // 2
    x_band = x - (vertical.width - 1) // 2
    rows, columns = np.ogrid[y - 9:y + 10, x - 9:x + 10]
    tubes = ((rows >= y_band) & (rows < y_band + horizontal.width) |
             (columns >= x_band) & (columns < x_band + vertical.width))
    if antialias:
        # Pixel mixing can put faint samples beside a one-pixel crossing.
        # Only the immediately adjacent pixels are eligible for paint checks.
        tubes |= (np.abs(rows - y) <= 1) & (np.abs(columns - x) <= 1)
    return bool(not (mask[y - 9:y + 10, x - 9:x + 10] & ~tubes).any())


def _distinct_crossing_paint(mask, pixels, h, v, np):
    if not _narrow_crossing(mask, h, v, np, antialias=True):
        return False
    x, y = v.fixed, h.fixed
    arms = (pixels[y, x - 12:x - 5], pixels[y, x + 6:x + 13],
            pixels[y - 12:y - 5, x], pixels[y + 6:y + 13, x])
    if not all(present.all() for present in (mask[y, x - 12:x - 5], mask[y, x + 6:x + 13],
                                             mask[y - 12:y - 5, x], mask[y + 6:y + 13, x])):
        return False
    colors = np.asarray(arms, dtype=np.float32)
    medians = np.median(colors, axis=1)
    if np.abs(colors - medians[:, None]).max() > 12:
        return False
    if max(np.abs(medians[0] - medians[1]).sum(), np.abs(medians[2] - medians[3]).sum()) > 22:
        return False
    palette = np.array(((medians[0] + medians[1]) * .5, (medians[2] + medians[3]) * .5))
    backdrop = np.median(pixels[np.ix_([y - 10, y + 10], [x - 10, x + 10])], axis=(0, 1))
    if min(np.linalg.norm(palette - backdrop, axis=1)) < 55:
        return False
    # Test difference in paint direction as well as intensity. Light and dark
    # parts of the same anti-aliased pen do not separate two connectors.
    distance = _ink_distance(palette, palette, backdrop, np, 1)
    if min(distance[0, 1], distance[1, 0]) <= 27:
        return False
    junction = pixels[y - 1:y + 2, x - 1:x + 2][mask[y - 1:y + 2, x - 1:x + 2]].astype(np.float32)
    unexplained = _ink_distance(junction, palette, backdrop, np, 1).min(axis=1) > 12
    return _blend_at_crossing(junction[unexplained], palette, backdrop, np)


def _strand_mask(mask, path, np):
    outside = np.ones_like(mask)
    for a, b in zip(path, path[1:]):
        _clear_tube(outside, a, b, 3)
    for pos, nxt in ((path[0], path[1]), (path[-1], path[-2])):
        cap = tuple(coord + max(-18, min(18, other - coord)) for coord, other in zip(pos, nxt))
        _clear_tube(outside, pos, cap, 9)
    return ~outside


def _separate_strands(mask, pixels, origin, leaves, segments, np, head, color, source):
    interpretation = _crossing_paths(segments, limit=3)
    if interpretation is None:
        return ()
    strands, contacts = interpretation
    if not all(_distinct_crossing_paint(mask, pixels, h, v, np) for _, _, h, v in contacts):
        return ()
    points = defaultdict(list)
    for a, b, h, v in contacts:
        point = (v.fixed + origin[0], h.fixed + origin[1])
        points[a].append(point)
        points[b].append(point)
    routes, explained = [], np.zeros_like(mask)
    for index, strand in enumerate(strands):
        path = _trace(strand)
        if path is None:
            return ()
        coverage = _strand_mask(mask, path, np)
        explained |= coverage
        route = _route(strand, mask & coverage, pixels, origin, leaves, np, head, color, source, painted=True)
        if route is None or not any(route.heads):
            return ()
        crossing, *additional = sorted(points[index])
        routes.append(route._replace(crossing=crossing, additional_crossings=tuple(additional)))
    if (mask & ~explained).any() or len({layer for route in routes for layer in route.layers}) != 2 * len(routes):
        return ()
    return tuple(routes)


def _unmarked_crossing(mask, pixels, origin, leaves, segments, np, head, color):
    interpretation = _crossing_paths(segments)
    if interpretation is None:
        return ()
    strands, contacts = interpretation
    _, _, horizontal, vertical = contacts[0]
    # A junction dot or another wire must account for ink outside the narrow
    # overlapping shafts. Neither the known paint nor absence of a dot alone
    # establishes which of four terminals this author intended to join.
    if not _narrow_crossing(mask, horizontal, vertical, np):
        return ()
    routes, explained = [], np.zeros_like(mask)
    for strand in strands:
        path = _trace(strand)
        if path is None:
            return ()
        coverage = _strand_mask(mask, path, np)
        explained |= coverage
        route = _route(strand, mask & coverage, pixels, origin, leaves, np, head, color)
        if route is None or not any(route.heads):
            return ()
        routes.append(route)
    if ((mask & ~explained).any() or len({layer for route in routes for layer in route.layers}) != 4
            or routes[0].color != routes[1].color):
        return ()
    crossings = _crossing_points(routes[0].path, routes[1].path)
    if not crossings or len(crossings) != 1:
        return ()
    return tuple(route._replace(crossing=crossings[0]) for route in routes)


def _review_crossings(mask, pixels, origin, leaves, segments, np, head, color, source, centered):
    """Keep measurable alternative routes from dense components for review."""
    interpretation = _crossing_paths(segments, limit=6)
    if interpretation is None:
        return
    strands, contacts = interpretation
    if not all(_narrow_crossing(mask, horizontal, vertical, np, antialias=True)
               for _, _, horizontal, vertical in contacts):
        return
    routes = {}
    for index, strand in enumerate(strands):
        path = _trace(strand)
        if path is None:
            continue
        coverage = _strand_mask(mask, path, np)
        for horizontal_id, vertical_id, horizontal, vertical in contacts:
            if index not in (horizontal_id, vertical_id):
                continue
            x, y = vertical.fixed, horizontal.fixed
            cross = np.abs(np.arange(-9, 10)) <= 3
            coverage[y - 9:y + 10, x - 9:x + 10] &= cross[:, None] if index == horizontal_id else cross
        route = _route(strand, mask & coverage, pixels, origin, leaves, np, head, color, source,
                       painted=True, centered=centered)
        if route is not None and any(route.heads):
            routes[index] = route
    for a, b, horizontal, vertical in contacts:
        if a not in routes or b not in routes or _distinct_crossing_paint(mask, pixels, horizontal, vertical, np):
            continue
        point = (vertical.fixed + origin[0], horizontal.fixed + origin[1])
        yield tuple(routes[index]._replace(crossing=point) for index in (a, b))


def _wall_tip(point, adjacent, origin, leaves, ink):
    endpoints = [tuple(value + offset for value, offset in zip(item, origin)) for item in (point, adjacent)]
    contact = _endpoint(*endpoints, leaves)
    if contact is None:
        return None
    x, y = endpoints[0]
    nx, ny = endpoints[1]
    vertical = x == nx
    across, start, inside = (x, y, ny) if vertical else (y, x, nx)
    side = 1 if inside > start else -1
    wall = dict(leaves)[contact[0]][int(vertical) + (2 if side > 0 else 0)]
    view = ink.T if vertical else ink
    if not view[across, min(wall, start):max(wall, start) + 1].all():
        return None
    return contact


def _short_open_tip(ink, point, adjacent, origin, np):
    """Two visibly open wings from a receiving tip through its last nine pixels."""
    x, y = (value + offset for value, offset in zip(point, origin))
    nx, ny = (value + offset for value, offset in zip(adjacent, origin))
    vertical = x == nx
    across, start, inside = (x, y, ny) if vertical else (y, x, nx)
    side = 1 if inside > start else -1
    view = ink.T if vertical else ink
    columns = start + side * np.arange(9)
    if not (6 <= across < view.shape[0] - 6 and 0 <= columns.min() <= columns.max() < view.shape[1]):
        return False
    profile = view[across - 6:across + 7, columns]
    if not profile[6].all() or profile[[0, -1]].any():
        return False
    low, high = profile.argmax(axis=0), 12 - profile[::-1].argmax(axis=0)
    widths = high - low + 1
    if (widths[0] > 3 or widths[-1] < 7 or (np.diff(widths) < -1).any() or
            (np.diff(widths) > 3).any() or np.abs(low + high - 12).max() > 3):
        return False
    # A filled triangle, border run, and simple junction do not have the
    # two independently widening gaps between their shaft and outer wings.
    return all(sum(not profile[a:b, idx].all() for idx, (a, b) in enumerate(bands, start=5)) >= 2
               for bands in (zip(low[5:], [6] * 4), zip([6] * 4, high[5:] + 1)))


def _short_terminal_segments(mask, segments, origin, leaves, ink, np, runs):
    shorts = set()
    for segment in segments:
        axis = 1 - segment.axis
        view = mask.T if axis else mask
        for turn in (segment.low, segment.high):
            for low, high in runs(view[turn]):
                if not 9 <= high - low < 22 or not low <= segment.fixed < high:
                    continue
                ends = (int(low), int(high - 1))
                bend, tip = sorted(ends, key=lambda value: abs(value - segment.fixed))
                if bend != segment.fixed:
                    continue
                points = ((turn, tip), (turn, bend)) if axis else ((tip, turn), (bend, turn))
                if _wall_tip(*points, origin, leaves, ink) and _short_open_tip(ink, *points, origin, np):
                    shorts.add(_Segment(axis, turn, *ends, 1))
    return shorts


def _terminal_crossing(mask, segments, origin, leaves, ink, np):
    """Find an interior crossing whose near side ends at an independently measured head."""
    possible = []
    for h, v in combinations(segments, 2):
        horizontal, vertical = sorted((h, v), key=lambda segment: segment.axis)
        if horizontal.axis == vertical.axis or max(horizontal.width, vertical.width) > 2:
            continue
        x, y = vertical.fixed, horizontal.fixed
        for along, across in ((horizontal, vertical), (vertical, horizontal)):
            position = across.fixed
            if min(position - along.low, along.high - position) < 20:
                continue
            position = along.fixed
            if not across.low < position < across.high:
                continue
            near, far = sorted((across.low, across.high), key=lambda value: abs(position - value))
            if not 9 <= abs(near - position) <= 12 or abs(far - position) < 20:
                continue
            tip = (across.fixed, near) if across.axis else (near, across.fixed)
            if not (_wall_tip(tip, (x, y), origin, leaves, ink) and _short_open_tip(ink, tip, (x, y), origin, np)):
                continue
            view = mask.T if across.axis else mask
            direction = 1 if far > position else -1
            before = view[across.fixed - 8:across.fixed + 9, position + direction * np.arange(1, 8)]
            # The opposite side of the crossing has no head. A broad
            # junction or competing stroke there invalidates the witness.
            if before.shape == (17, 7) and not (before[:6].any() or before[11:].any()):
                possible.append((x, y))
    return possible[0] if len(possible) == 1 else None


def _review_short_terminal_crossing(mask, pixels, origin, leaves, segments, np, runs, color, ink):
    if not 3 <= len(segments) <= 9:
        return ()
    shorts = _short_terminal_segments(mask, segments, origin, leaves, ink, np, runs)
    if len(shorts) != 1:
        return ()
    point = _terminal_crossing(mask, segments, origin, leaves, ink, np)
    if point is None:
        return ()
    interpretation = _crossing_paths([*segments, *shorts], verified_terminal_crossing=point)
    if interpretation is None:
        return ()
    strands, _ = interpretation
    outside = np.ones_like(mask)
    routes = []
    for strand in strands:
        path = _trace(strand)
        if path is None:
            return ()
        tips = ((path[0], path[1]), (path[-1], path[-2]))
        contacts = [_wall_tip(*tip, origin, leaves, ink) for tip in tips]
        if any(contact is None for contact in contacts) or contacts[0][0] == contacts[1][0]:
            return ()
        heads = tuple(_short_open_tip(ink, *tip, origin, np) for tip in tips)
        if sum(heads) != 1:
            return ()
        for a, b in zip(path, path[1:]):
            _clear_tube(outside, a, b, 2)
        (x, y), (nx, ny) = tips[heads.index(True)]
        if x == nx:
            outside.T[x - 5:x + 6, y + (1 if ny > y else -1) * np.arange(9)] = False
        else:
            outside[y - 5:y + 6, x + (1 if nx > x else -1) * np.arange(9)] = False
        layers, anchors = zip(*contacts)
        left, top = origin
        long = [segment for segment in strand if segment not in shorts]
        width = int(np.median([segment.width for segment in long]))
        sample = max(long, key=lambda segment: segment.high - segment.low)
        panel = pixels.swapaxes(0, 1) if sample.axis else pixels
        paint = color(panel[sample.fixed, sample.low + 4:sample.high - 3])
        routes.append(_Route(layers, anchors, heads, paint, width,
                             [(x + left, y + top) for x, y in path], (point[0] + left, point[1] + top)))
    if (mask & outside).any() or len({layer for route in routes for layer in route.layers}) != 4:
        return ()
    return tuple(routes)


def _visible_ink_paths(free, leaves, ink, np, runs):
    budget = 3 * free.size
    for component in _components(runs(line) for line in free):
        left = min(start for _, start, _ in component)
        right = max(end for _, _, end in component)
        top, bottom = component[0][0], component[-1][0] + 1
        if max(right - left, bottom - top) < 23:
            continue
        if sum(end - start for _, start, end in component) > 14 * (right - left + bottom - top):
            continue
        budget -= (right - left) * (bottom - top)
        if budget < 0:
            return
        mask = np.zeros((bottom - top, right - left), dtype=bool)
        for row, start, end in component:
            mask[row - top, start - left:end - left] = True
        segments = _segments(mask, runs)
        if not segments or any(segment.width > 3 for segment in segments):
            continue
        path = _trace(segments)
        if path is None:
            continue
        origin = left, top
        contacts = (_wall_tip(path[0], path[1], origin, leaves, ink),
                    _wall_tip(path[-1], path[-2], origin, leaves, ink))
        if any(contacts):
            yield _InkPath(origin, mask, tuple(segments), path, contacts)


def _absolute_segment(segment, origin):
    along, across = origin[segment.axis], origin[1 - segment.axis]
    return _Segment(segment.axis, segment.fixed + across, segment.low + along,
                    segment.high + along, segment.width)


def _explicit_knockout(free, rgb, first, last, carrier, np):
    """Require visible space on both sides of a continuous overpassing shaft."""
    x, y = (first.fixed, carrier.fixed) if first.axis else (carrier.fixed, first.fixed)
    mask, pixels = (free.T, rgb.swapaxes(0, 1)) if first.axis else (free, rgb)
    cx, cy = (y, x) if first.axis else (x, y)
    if not (12 <= cx < mask.shape[1] - 12 and 8 <= cy < mask.shape[0] - 8):
        return None
    gap = first.high + 1, last.low
    over_low = carrier.fixed - (carrier.width - 1) // 2
    clearance = over_low - gap[0], gap[1] - over_low - carrier.width
    if not (2 <= min(clearance) <= max(clearance) <= 6 and abs(clearance[0] - clearance[1]) <= 1):
        return None
    patch = mask[cy - 7:cy + 8, cx - 12:cx + 13]
    horizontal = np.arange(cx - 12, cx + 13)
    vertical = np.arange(cy - 7, cy + 8)
    over = (horizontal >= over_low) & (horizontal < over_low + carrier.width)
    under_low = first.fixed - (first.width - 1) // 2
    under = (vertical >= under_low) & (vertical < under_low + first.width)
    open_axis = (horizontal < gap[0]) | (horizontal >= gap[1])
    support = over[None, :] | (under[:, None] & open_axis[None, :])
    if (patch & ~support).any() or not patch[:, 12].all() or not patch[7, open_axis].all():
        return None
    # Match the two interrupted stubs themselves. A close endpoint in a
    # different pigment is insufficient evidence to bridge two marks.
    a = pixels[cy, first.high - 5:first.high + 1].astype(np.float32)
    b = pixels[cy, last.low:last.low + 6].astype(np.float32)
    if np.abs(np.median(a, axis=0) - np.median(b, axis=0)).sum() > 20:
        return None
    return (x, y)


def knockout_routes(free, rgb, ink, leaves, np, runs, head, color):
    """Recover only the interrupted stroke in a supported line-over-line crossing."""
    stubs = defaultdict(list)
    carriers = []
    for count, item in enumerate(_visible_ink_paths(free, leaves, ink, np, runs)):
        if count >= 160:
            return
        if all(item.contacts):
            carriers.append(item)
            continue
        terminal = item.path[0] if item.contacts[-1] else item.path[-1]
        matches = [s for s in item.segments if terminal[1 - s.axis] == s.fixed
                   and terminal[s.axis] in (s.low, s.high)]
        if len(matches) == 1:
            shaft = _absolute_segment(matches[0], item.origin)
            stubs[shaft.axis, shaft.fixed, shaft.width].append((shaft, item))
    supported = []
    counts = defaultdict(int)
    for pieces in stubs.values():
        for (first, a), (last, b) in combinations(sorted(pieces, key=lambda item: item[0].low), 2):
            if not 5 <= last.low - first.high - 1 <= 15:
                continue
            if (a.path[0 if a.contacts[-1] else -1][first.axis] + a.origin[first.axis] != first.high or
                    b.path[0 if b.contacts[-1] else -1][last.axis] + b.origin[last.axis] != last.low):
                continue
            possible = []
            for overlay in carriers:
                for local in overlay.segments:
                    peer = _absolute_segment(local, overlay.origin)
                    if (peer.axis == first.axis or not first.high < peer.fixed < last.low
                            or not peer.low + 20 <= first.fixed <= peer.high - 20):
                        continue
                    point = _explicit_knockout(free, rgb, first, last, peer, np)
                    if point is not None:
                        possible.append((overlay, point))
            if len(possible) != 1:
                continue
            overlay, point = possible[0]
            owners = {hit[0] for item in (a, b, overlay) for hit in item.contacts if hit is not None}
            if len(owners) != 4:
                continue
            x, y = overlay.origin
            height, width = overlay.mask.shape
            above = _route(overlay.segments, overlay.mask, rgb[y:y + height, x:x + width],
                           overlay.origin, leaves, np, head, color, (ink, rgb), painted=True)
            if above is None or not any(above.heads):
                continue
            fitted = _join_knockout(a, b, first, last, rgb, ink, leaves, np, head, color)
            if fitted is not None and any(fitted.heads) and _crossing_points(fitted.path, above.path) == [point]:
                supported.append((id(a), id(b), fitted, {
                    "point": list(point), "gap_axis": "x" if first.axis == 0 else "y",
                    "visible_end_positions": [first.high, last.low],
                }))
                counts[id(a)] += 1
                counts[id(b)] += 1
    for a, b, fitted, witness in supported:
        if counts[a] == counts[b] == 1:
            yield fitted, witness


def _join_knockout(a, b, first, last, rgb, ink, leaves, np, head, color):
    left, top = map(min, zip(a.origin, b.origin))
    right = max(item.origin[0] + item.mask.shape[1] for item in (a, b))
    bottom = max(item.origin[1] + item.mask.shape[0] for item in (a, b))
    if (right - left) * (bottom - top) > 1_000_000:
        return None
    mask = np.zeros((bottom - top, right - left), dtype=bool)
    segments = [first._replace(high=last.high)]
    for item, terminal in ((a, first), (b, last)):
        x, y = item.origin[0] - left, item.origin[1] - top
        height, width = item.mask.shape
        mask[y:y + height, x:x + width] |= item.mask
        segments.extend(s for local in item.segments if (s := _absolute_segment(local, item.origin)) != terminal)
    local_segments = [_absolute_segment(segment, (-left, -top)) for segment in segments]
    return _route(local_segments, mask, rgb[top:bottom, left:right], (left, top), leaves,
                  np, head, color, (ink, rgb), painted=True)


def orthogonal_routes(boxes, containers, free, rgb, ink, np, runs, head, color, *, unresolved=None, centered=()):
    """Yield bent routes and separable crossings without creating junctions."""
    leaves = [(i, b) for i, b in enumerate(boxes) if i not in containers]
    review_leaves = [(i, b) for i, b in enumerate(boxes) if i not in containers or i in centered]
    if len(leaves) < 2:
        return
    budget = 8 * free.size
    for component in _components(runs(row) for row in free):
        left = min(start for _, start, _ in component)
        right = max(stop for _, _, stop in component)
        top, bottom = component[0][0], component[-1][0] + 1
        if right - left < 22 or bottom - top < 22:
            continue
        # Tiny disconnected marks and dense outlines cannot supply a simple route.
        perimeter = 2 * (right - left + bottom - top)
        if sum(stop - start for _, start, stop in component) > 14 * perimeter:
            continue
        budget -= (bottom - top) * (right - left)
        if budget < 0:
            return
        mask = np.zeros((bottom - top, right - left), dtype=bool)
        for y, start, stop in component:
            mask[y - top, start - left:stop - left] = True
        pixels = rgb[top:bottom, left:right]
        origin = left, top
        segments = _segments(mask, runs)
        route = (_route(segments, mask, pixels, origin, leaves, np, head, color, (ink, rgb))
                 if len(segments) > 1 else None)
        if len(segments) > 1 and (route is None or not any(route.heads)):
            route = (_route(segments, mask, pixels, origin, leaves, np, head, color, (ink, rgb), painted=True)
                     or route)
        if route is not None:
            yield route
        else:
            colored = _separate_crossing(mask, pixels, origin, leaves, np, runs, head, color)
            if not colored:
                colored = _separate_strands(mask, pixels, origin, leaves, segments, np, head, color, (ink, rgb))
            if colored:
                yield from colored
            elif unresolved is not None:
                ambiguous = _unmarked_crossing(mask, pixels, origin, leaves, segments, np, head, color)
                if ambiguous:
                    unresolved(ambiguous)
                else:
                    review = tuple(_review_crossings(mask, pixels, origin, review_leaves, segments,
                                                     np, head, color, (ink, rgb), centered))
                    for candidate in review:
                        unresolved(candidate, kind="unresolved_orthogonal_crossing")
                    if not review:
                        short = _review_short_terminal_crossing(mask, pixels, origin, leaves, segments, np, runs, color, ink)
                        if short:
                            unresolved(short, kind="unresolved_short_terminal_crossing")


def _caption_words(words, boxes):
    lines = defaultdict(list)
    for word in words:
        x, y = word["x"] + word["w"] / 2, word["y"] + word["h"] / 2
        if not any(left <= x <= right and top <= y <= bottom for left, top, right, bottom in boxes):
            lines[word["line"]].append(word)
    for line in lines.values():
        group = []
        for word in sorted(line, key=lambda item: item["x"]):
            if group and word["x"] - (group[-1]["x"] + group[-1]["w"]) > 20:
                yield group
                group = []
            group.append(word)
        if group:
            yield group


def _caption_plate(rgb, opening, ending, box, np):
    left, top, right, bottom = box
    if opening < 11 or ending + 11 >= rgb.shape[1] or top < 12 or bottom + 12 >= rgb.shape[0]:
        return None
    clean = np.concatenate((rgb[top - 10:bottom + 10, opening - 11:opening - 6],
                            rgb[top - 10:bottom + 10, ending + 6:ending + 11]), axis=1)
    backdrop = np.median(clean.reshape(-1, 3), axis=0)
    if backdrop.min() < 185:
        return None
    if (np.abs(clean - backdrop).sum(axis=2) < 9).mean() < .75:
        return None
    # A continuous top, bottom and both sides must be visible in the
    # non-shaft pixels. Text floating in a white gap cannot provide a plate.
    plateau = rgb[top - 12:bottom + 12, left:right]
    across = (np.abs(plateau - backdrop).sum(axis=2) >= 12).mean(axis=1) >= .9
    upper = np.flatnonzero(across[:12])
    lower = np.flatnonzero(across[-12:])
    if not len(upper) or not len(lower) or upper[0] == 0 or lower[-1] == 11:
        return None
    edge_top = top - 12 + int(upper[0])
    edge_bottom = bottom + int(lower[-1]) + 1
    if edge_bottom - edge_top <= 8:
        return None
    rows = slice(edge_top + 4, edge_bottom - 4)
    for x in (opening, ending):
        sides = rgb[rows, x - 3:x + 4]
        if (np.abs(sides - backdrop).sum(axis=2).max(axis=1) >= 12).mean() < .9:
            return None
    return opening, edge_top, ending, edge_bottom


def _caption_route(word_group, leaves, free, rgb, np, runs, head, color):
    words = " ".join(item["text"] for item in word_group)
    left = min(item["x"] for item in word_group)
    top = min(item["y"] for item in word_group)
    right = max(item["x"] + item["w"] for item in word_group)
    bottom = max(item["y"] + item["h"] for item in word_group)
    if not (0 <= left < right <= free.shape[1] and 12 <= top < bottom < free.shape[0] - 12 and
            8 <= right - left <= 240 and 5 <= bottom - top <= 30 and 0 < len(words.strip()) <= 1000):
        return None
    options = []
    for y in range(top - 1, bottom + 2):
        pairs = list(runs(free[y]))
        before = [(int(p), int(q)) for p, q in pairs if 2 <= left - q <= 20 and q - p >= 32]
        after = [(int(p), int(q)) for p, q in pairs if 2 <= p - right <= 20 and q - p >= 32]
        if len(before) != 1 or len(after) != 1:
            continue
        (start, opening), (ending, stop) = before[0], after[0]
        if abs(start + stop - (opening + ending)) > 28:
            continue
        points = ((start, y), (stop - 1, y))
        labels = [_endpoint(p, q, leaves) for p, q in (points, points[::-1])]
        if None in labels or labels[0][0] == labels[1][0]:
            continue
        strip_top = y - 6
        spans = [list(runs(free[strip_top:y + 7, x])) for x in (opening - 12, ending + 12)]
        y_local = y - strip_top
        matching = [[(int(a), int(b)) for a, b in col if a <= y_local < b] for col in spans]
        if len(matching[0]) != 1 or matching[0] != matching[1]:
            continue
        a, b = matching[0][0]
        if not (1 <= b - a <= 5 and y_local == (a + b - 1) // 2):
            continue
        ink1, ink2 = rgb[y, opening - 22:opening - 4], rgb[y, ending + 4:ending + 22]
        if np.abs(np.median(ink1, axis=0) - np.median(ink2, axis=0)).sum() > 15:
            continue
        if any(free[y - 7:y + 8, u:v].all(axis=0).any() for u, v in
               ((start + 20, opening), (ending, stop - 20))):
            continue
        plate = _caption_plate(rgb, opening, ending, (left, top, right, bottom), np)
        if plate is None:
            continue
        heads = tuple(_follow_head(free, p, q, np, head) for p, q in (points, points[::-1]))
        if any(heads):
            first, last = labels
            route = _Route((first[0], last[0]), (first[1], last[1]), heads, color(np.vstack((ink1, ink2))),
                           b - a, list(points))
            options.append((route, {"text": words, "plate": list(plate), "occluded_x": [opening, ending]}))
    return options[0] if len(options) == 1 else None


def caption_routes(words, boxes, containers, free, rgb, np, runs, head, color):
    """Recover a straight route behind one observed, OCR-labeled caption plate."""
    leaves = [(i, box) for i, box in enumerate(boxes) if i not in containers]
    if len(leaves) < 2 or len(words) > 5000:
        return
    for count, word_group in enumerate(_caption_words(words, boxes)):
        if count == 128:
            return
        result = _caption_route(word_group, leaves, free, rgb, np, runs, head, color)
        if result is not None:
            yield result
