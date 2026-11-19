"""Recover isolated orthogonal traces from the existing raster ink mask."""

from collections import defaultdict
from itertools import combinations
from typing import NamedTuple


class _Segment(NamedTuple):
    axis: int
    fixed: int
    low: int
    high: int
    width: int


def _components(rows):
    """Four-connected components of interval runs, without a per-pixel graph."""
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
            while left < len(previous) and runs[previous[left]][2] <= begin:
                left += 1
            for prior in range(left, len(previous)):
                neighbor = previous[prior]
                if runs[neighbor][1] >= end:
                    break
                roots[root(neighbor)] = root(index)
        previous = current
    grouped = defaultdict(list)
    for i, run in enumerate(runs):
        grouped[root(i)].append(run)
    return grouped.values()


def _outside_shapes(ink, boxes, containers, np):
    free = ink.copy()
    for i, (left, top, right, bottom) in enumerate(boxes):
        if i not in containers:
            free[top:bottom + 1, left:right + 1] = False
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


def _endpoint(point, adjacent, leaves):
    x, y = point
    nx, ny = adjacent
    hits = []
    for index, (left, top, right, bottom) in leaves:
        if y == ny and top + 5 <= y <= bottom - 5:
            if x < nx and 1 <= x - right <= 4:
                hits.append((index, {"side": "right", "offset": (y - top) / (bottom - top)}))
            if x > nx and 1 <= left - x <= 4:
                hits.append((index, {"side": "left", "offset": (y - top) / (bottom - top)}))
        elif x == nx and left + 5 <= x <= right - 5:
            if y < ny and 1 <= y - bottom <= 4:
                hits.append((index, {"side": "bottom", "offset": (x - left) / (right - left)}))
            if y > ny and 1 <= top - y <= 4:
                hits.append((index, {"side": "top", "offset": (x - left) / (right - left)}))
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


def _clear_tube(mask, first, second, radius):
    x, y = first
    nx, ny = second
    mask[max(0, min(y, ny) - radius):max(y, ny) + radius + 1,
         max(0, min(x, nx) - radius):max(x, nx) + radius + 1] = False


def orthogonal_routes(boxes, containers, ink, rgb, np, runs, head, color):
    """Yield simple bent routes; junctions, loops, and uncertain joins abstain."""
    free = _outside_shapes(ink, boxes, containers, np)
    leaves = [(i, b) for i, b in enumerate(boxes) if i not in containers]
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
        segments = _segments(mask, runs)
        local = _trace(segments)
        if local is None:
            continue
        path = [(x + left, y + top) for x, y in local]
        first, last = _endpoint(path[0], path[1], leaves), _endpoint(path[-1], path[-2], leaves)
        if first is None or last is None or first[0] == last[0]:
            continue
        heads = tuple(_follow_head(mask, origin, adjacent, np, head)
                      for origin, adjacent in ((local[0], local[1]), (local[-1], local[-2])))
        residual = mask.copy()
        for origin, adjacent in zip(local, local[1:]):
            _clear_tube(residual, origin, adjacent, 3)
        for marker, origin, adjacent in zip(heads, (local[0], local[-1]), (local[1], local[-2])):
            if marker:
                ox, oy = origin
                nx, ny = adjacent
                cap = (ox + max(-18, min(18, nx - ox)), oy + max(-18, min(18, ny - oy)))
                _clear_tube(residual, origin, cap, 9)
        if residual.any():
            continue
        width = int(np.median([segment.width for segment in segments]))
        pixels = rgb[top:bottom, left:right][mask]
        yield (first[0], last[0]), (first[1], last[1]), heads, color(pixels), width, path
