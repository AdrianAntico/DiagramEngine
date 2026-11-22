"""Measure narrow directed strokes across a gap between observed panel walls."""

from itertools import combinations

from .raster_open_routes import _head_shape
from .raster_routes import _Route


def _wall(box, contour, axis, high, cross):
    wall = box[axis + 2 * high]
    if contour is None:
        return wall
    low, top = box[1 - axis], box[3 - axis]
    radius = contour.radius or 0
    if not low + radius + 2 <= cross <= top - radius - 2:
        return None
    if contour.shape in ("ellipse", "diamond") or contour.half_cap is not None:
        return None
    if contour.points is None:
        return wall
    crossings = []
    for first, second in zip(contour.points, (*contour.points[1:], contour.points[0])):
        u, v = first[1 - axis], second[1 - axis]
        if min(u, v) <= cross < max(u, v):
            fraction = (cross - u) / (v - u)
            distance = second[axis] - first[axis]
            crossings.append((first[axis] + fraction * distance, abs(distance / (v - u))))
    if len(crossings) != 2:
        return None
    observed, slope = sorted(crossings)[high]
    return observed if abs(observed - wall) <= 4 and slope <= .04 else None


def _shaft_band(strength, first, last, low, high, np, runs):
    # The connector's narrow ridge must appear across most of the middle gap.
    # Comparing nearby rows at the same column suppresses a gradient or glow.
    gap = last - first
    middle = slice(first + gap // 4, last - gap // 4)
    core = strength[low:high, middle]
    shoulders = (strength[low - 5:high - 5, middle] + strength[low + 5:high + 5, middle]) * .5
    prominence = np.quantile(core - shoulders, .25, axis=1)
    for begin, end in runs(prominence >= 23):
        if end - begin <= 6:
            yield int(low + begin + np.argmax(prominence[begin:end]))


def _terminal(mask, center, width, np):
    present = mask.any(axis=0)
    if not present.all():
        return None
    first = mask.argmax(axis=0)
    last = mask.shape[0] - 1 - mask[::-1].argmax(axis=0)
    widths, centers = last - first + 1, (last + first) / 2
    if abs(centers[0] - center) > 1.8:
        return None
    if widths.max() <= width + 2:
        return "plain", 0
    head = _head_shape(widths, centers, mask.sum(axis=0), width, np)
    if head is None:
        return None
    name, length = head
    if np.ptp(centers[:length + 1]) > 2.25 or widths[:length + 1].max() >= mask.shape[0] - 1:
        return None
    return name, length + 1


def _measure(strip, row, wall_start, wall_end, np, runs):
    profile = strip[:, 1:-1]
    quarter = profile.shape[1] // 4
    shaft_sample = profile[row - 1:row + 2, quarter:-quarter]
    level = float(np.median(shaft_sample.max(axis=0)))
    nearby = np.concatenate((profile[:4, quarter:-quarter], profile[-4:, quarter:-quarter]))
    background = float(np.median(nearby))
    if level - background < 37:
        return None
    checks = []
    for fraction in (.41, .52):
        mask = strip >= background + fraction * (level - background)
        core = mask[row - 1:row + 2].any(axis=0)
        middle = len(core) // 2
        hit = next(((a, b) for a, b in runs(core) if a <= middle < b), None)
        if hit is None:
            return None
        start, stop = map(int, hit)
        if start - wall_start > 6 or wall_end - (stop - 1) > 6 or stop - start < 18:
            return None
        shaft = mask[:, start:stop]
        interior = shaft[:, shaft.shape[1] // 3:shaft.shape[1] * 2 // 3]
        narrow = interior[row - 3:row + 4]
        width = float(np.median(narrow.sum(axis=0)))
        if not 1 <= width <= 5 or (interior.sum() - narrow.sum()) > interior.shape[1] * .35:
            return None
        probe = min(21, shaft.shape[1] // 2)
        ends = (_terminal(shaft[:, :probe], row, width, np),
                _terminal(shaft[:, -probe:][:, ::-1], row, width, np))
        if None in ends or all(end[0] == "plain" for end in ends):
            return None
        checks.append((width, (start, stop - 1), ends))
    first, second = checks
    if tuple(name for name, _ in first[2]) != tuple(name for name, _ in second[2]):
        return None
    if any(abs(a - b) > 2 for a, b in zip(first[1], second[1])):
        return None
    return second[0], first[1], first[2]


def _clear_gap(boxes, layers, axis, cross, first, last):
    for i, box in enumerate(boxes):
        if i in layers or not box[1 - axis] - 2 <= cross <= box[3 - axis] + 2:
            continue
        low, high = box[axis], box[axis + 2]
        if all(box[0] <= boxes[end][0] and box[1] <= boxes[end][1] and
               box[2] >= boxes[end][2] and box[3] >= boxes[end][3] for end in layers):
            continue  # An enclosing panel wall lies outside this corridor.
        if high >= first - 3 and low <= last + 3:
            return False
    return True


def _continues_inside(view, wall, cross, toward, np):
    # A group rail crossing is not an attachment if the same narrow ridge
    # visibly continues on its other side.
    columns = round(wall) + toward * np.arange(6, 14)
    if columns.min() < 0 or columns.max() >= view.shape[1]:
        return True
    middle = view[cross - 1:cross + 2, columns].max(axis=0)
    shoulders = (view[cross - 4, columns] + view[cross + 4, columns]) * .5
    return bool(np.quantile(middle - shoulders, .25) >= 23)


def _compact_arrow(strip, np):
    # A head nearly fills a short gap. Recover its two shoulders by removing
    # the local intensity on each column, including the two panel rails.
    baseline = np.median(np.concatenate((strip[:4], strip[-4:])), axis=0)
    signal = strip - baseline
    amplitude = float(np.median(signal[6:11].max(axis=0)))
    if amplitude < 43:
        return None
    checks = []
    for fraction in (.42, .54):
        mask = signal >= fraction * amplitude
        occupancy = mask[6:11].any(axis=0)
        observed = np.flatnonzero(occupancy)
        if (len(observed) < 6 or observed[0] >= 2 or signal.shape[1] - observed[-1] > 2 or
                not (np.diff(observed) == 1).all()):
            return None
        silhouette = mask[:, observed[0]:observed[-1] + 1]
        upper = silhouette.argmax(axis=0)
        lower = silhouette.shape[0] - 1 - silhouette[::-1].argmax(axis=0)
        widths = lower - upper + 1
        centers = (upper + lower) / 2
        if (np.ptp(centers) > 2.5 or abs(np.median(centers) - 8) > 1.75 or
                np.quantile(silhouette.sum(axis=0) / widths, .2) < .7):
            return None
        directions = []
        for sign, profile in ((1, widths), (-1, widths[::-1])):
            peak = int(np.argmax(profile))
            if not 2 <= peak <= len(profile) - 3:
                continue
            before, after = profile[:peak], profile[peak:]
            stem = before[:max(2, peak - 1)]
            body = float(np.median(stem))
            entry = np.diff(profile[:peak + 1]).max()
            if (not 1 <= body <= 4 or stem.max() > body + 2 or
                    profile[peak] < body + 3 or after[-1] > body + 2 or
                    (np.diff(after) > 1).any() or
                    entry <= -np.diff(after).min() or
                    profile[peak] - int(stem[-1]) < 3 or
                    np.count_nonzero(np.diff(after) < 0) < 2):
                continue
            directions.append((sign, len(after), round(body)))
        if len(directions) != 1:
            return None
        sign, length, body = directions[0]
        checks.append((sign, length, body, [int(index) for index in (observed[0], observed[-1])],
                       [int(width) for width in widths]))
    return checks[0] if checks[0][0] == checks[1][0] else None


def boundary_routes(boxes, outlines, containers, rgb, np, runs, color, cards=frozenset()):
    """Return routes with two observed contacts and a reproducible terminal taper."""
    if len(boxes) < 2 or not (outlines or containers):
        return
    # Keep the expensive checks bounded independently of the number of pairs.
    remaining = 2_000_000
    strength = 255 - (rgb[..., 0] * .2126 + rgb[..., 1] * .7152 + rgb[..., 2] * .0722)
    for axis, view in enumerate((strength, strength.T)):
        for one, two in combinations(sorted(range(len(boxes)), key=lambda i: boxes[i][axis]), 2):
            pair = (one, two)
            a, b = boxes[one], boxes[two]
            first, last = a[axis + 2], b[axis]
            if 5 <= last - first <= 15 and cards.intersection(pair):
                transverse_span = min(a[3 - axis], b[3 - axis]) - max(a[1 - axis], b[1 - axis])
                remaining -= (last - first) * max(0, transverse_span)
                if remaining < 0:
                    return
                yield from _card_routes(pair, axis, view, boxes, outlines, rgb, np, runs, color)
                continue
            if not any(i in containers or i in outlines and outlines[i].points is not None for i in pair):
                continue
            if not 20 <= last - first <= 224:
                continue
            low = max(a[1 - axis], b[1 - axis], 15) + 8
            high = min(a[3 - axis], b[3 - axis], view.shape[0] - 15) - 7
            if high <= low:
                continue
            remaining -= (last - first) * (high - low)
            if remaining < 0:
                return
            for cross in _shaft_band(view, first, last, low, high, np, runs):
                contacts = tuple(_wall(boxes[i], outlines.get(i), axis, side == 0, cross)
                                 for side, i in enumerate(pair))
                if None in contacts or not _clear_gap(boxes, pair, axis, cross, *contacts):
                    continue
                if any(i in containers and _continues_inside(view, contacts[end], cross, 2 * end - 1, np)
                       for end, i in enumerate(pair)):
                    continue
                # Sample inside the gap so the measured panel's illuminated
                # rim cannot become part of the axial shaft or head profile.
                begin = int(np.floor(contacts[0])) + 3
                stop = int(np.ceil(contacts[1])) - 2
                if stop - begin < 18:
                    continue
                strip = view[cross - 13:cross + 14, begin:stop]
                measured = _measure(strip, 13, contacts[0] - begin, contacts[1] - begin, np, runs)
                if measured is None:
                    continue
                width, terminal, ends = measured
                heads = tuple(end[0] != "plain" for end in ends)
                if all(heads) and ends[0][0] != ends[1][0]:
                    continue
                interior = slice(strip.shape[1] // 4, strip.shape[1] * 3 // 4)
                core = strip[12:15, interior].argmax(axis=0)
                x = np.arange(begin + interior.start, begin + interior.stop)
                y = cross - 1 + core
                paint = rgb[y, x] if axis == 0 else rgb[x, y]
                hues = paint - paint.mean(axis=1, keepdims=True)
                typical = np.median(hues, axis=0)
                if np.linalg.norm(typical) > 20 and np.quantile(hues @ typical, .1) <= 0:
                    continue  # A different-colored crossing must not supply shaft continuity.
                path = [(float(value), cross) if axis == 0 else (cross, float(value)) for value in contacts]
                sides = ("right", "left") if axis == 0 else ("bottom", "top")
                anchors = tuple({"side": side, "offset": (cross - boxes[i][1 - axis]) /
                                 (boxes[i][3 - axis] - boxes[i][1 - axis])} for i, side in zip(pair, sides))
                evidence = {
                    "method": "local_contrast_and_terminal_taper",
                    "terminal_points": [[value + begin, cross] if axis == 0 else [cross, value + begin]
                                        for value in terminal],
                    "wall_points": [list(point) for point in path],
                    "gap_pixels": [round(abs(point + begin - wall), 3)
                                   for point, wall in zip(terminal, contacts)],
                }
                route = _Route(pair, anchors, heads, color(paint),
                               max(1, round(width)), path)
                lengths = tuple(length if name != "plain" else None for name, length in ends)
                shape = next(name for name, _ in ends if name != "plain")
                yield route, lengths, shape, evidence


def _card_routes(pair, axis, view, boxes, outlines, rgb, np, runs, color):
    a, b = (boxes[i] for i in pair)
    transverse = 1 - axis
    if max(abs(a[transverse] - b[transverse]), abs(a[transverse + 2] - b[transverse + 2])) > 8:
        return
    low = max(a[transverse], b[transverse], 9) + 8
    high = min(a[transverse + 2], b[transverse + 2], view.shape[0] - 9) - 7
    if high <= low:
        return
    for cross in _shaft_band(view, a[axis + 2], b[axis], low, high, np, runs):
        contacts = tuple(_wall(boxes[i], outlines.get(i), axis, side == 0, cross)
                         for side, i in enumerate(pair))
        if None in contacts or not _clear_gap(boxes, pair, axis, cross, *contacts):
            continue
        begin, stop = round(contacts[0]), round(contacts[1]) + 1
        strip = view[cross - 8:cross + 9, begin:stop]
        measured = _compact_arrow(strip, np)
        if measured is None:
            continue
        sign, length, width, observed, profile = measured
        path = [(float(value), cross) if axis == 0 else (cross, float(value)) for value in contacts]
        sides = ("right", "left") if axis == 0 else ("bottom", "top")
        anchors = tuple({"side": side, "offset": (cross - boxes[i][transverse]) /
                         (boxes[i][transverse + 2] - boxes[i][transverse])} for i, side in zip(pair, sides))
        paint = rgb[cross, begin:stop] if axis == 0 else rgb[begin:stop, cross]
        evidence = {
            "method": "compact_filled_arrow_profile",
            "terminal_points": [[value + begin, cross] if axis == 0 else [cross, value + begin]
                                for value in observed],
            "wall_points": [list(point) for point in path],
            "gap_pixels": [round(abs(value + begin - wall), 3) for value, wall in zip(observed, contacts)],
            "column_widths": profile,
        }
        heads = (sign < 0, sign > 0)
        yield (_Route(pair, anchors, heads, color(paint), width, path),
               (length if heads[0] else None, length if heads[1] else None), "filled_triangle", evidence)
