"""Measure isolated U-shaped routes at two distinct oval ports."""

from .raster_routes import _Route, _components
from .raster_small_heads import terminal_shape


def _leg_profile(points, end, np):
    rows = [points[points[:, 1] == y, 0] for y in range(end, end - 16, -1)]
    if not all(len(row) for row in rows):
        return None
    bounds = np.array([(row.min(), row.max()) for row in rows])
    widths = bounds[:, 1] - bounds[:, 0] + 1
    centers = bounds.mean(axis=1)
    shaft = float(np.median(widths[-3:]))
    if shaft > 3 or np.ptp(widths[-3:]) > 2:
        return None
    head = terminal_shape(widths, centers, np.array(list(map(len, rows))), shaft, np)
    if head is None and widths.max() > 3:
        return None
    return head, shaft


def _crown(points, ends, np, runs):
    """Find the nearest outward row at which the two measured legs meet."""
    left, top = points.min(axis=0)
    right, bottom = points.max(axis=0)
    mask = np.zeros((bottom - top + 1, right - left + 1), dtype=bool)
    mask[points[:, 1] - top, points[:, 0] - left] = True
    tips = {(x - left, y - top) for x, y in ends}
    for cut in range(min(y for _, y in tips) - 7, -1, -1):
        for component in _components((runs(row) for row in mask[cut:]), diagonal=True):
            hit = {(x, y) for x, y in tips
                   if any(row + cut == y and a <= x < b for row, a, b in component)}
            if hit == tips:
                area = sum(b - a for _, a, b in component)
                # Refuse material joined beyond the crown. Caption strokes
                # and real branches can share its connected ink component.
                if cut > 2 or int(mask[cut:].sum()) != area:
                    return None
                if cut:
                    adjacent = np.pad(mask[cut], 1)
                    supported = adjacent[:-2] | adjacent[1:-1] | adjacent[2:]
                    if (mask[:cut] & ~supported).any():
                        return None
                return cut + top
    return None


def _path(legs, endpoints, profiles, crown, points, np):
    path = []
    for index, (leg, end, (head, _)) in enumerate(zip(legs, endpoints, profiles)):
        y_end = end[1]
        for y in range(crown + 6, y_end - (head[1] + 2 if head else 1) + 1):
            span = leg[leg[:, 1] == y, 0]
            if not len(span) or np.ptp(span) > 3:
                return None
        levels = range(y_end - 4, crown + 2, -4) if index == 0 else range(crown + 3, y_end - 3, 4)
        if index == 1:
            cap = points[(points[:, 1] >= crown) & (points[:, 1] <= crown + 1)]
            path.append((float(np.median(cap[:, 0])), float(crown)))
        for y in levels:
            span = leg[leg[:, 1] == y, 0]
            if not len(span):
                return None
            path.append((float(np.median(span)), float(y)))
    return path


def compact_oval_loop(points, boxes, leaves, ovals, ink, rgb, np, runs, color, contact):
    if not 45 <= len(points) <= 650:
        return None
    low, high = points.min(axis=0), points.max(axis=0)
    span = high - low
    if not ((13 <= span) & (span <= 46)).all():
        return None
    found = []
    for axis in (0, 1):
        across = 1 - axis
        for inward in (1, -1):
            field = points[:, [across, axis]] * (1, inward)

            def world(point):
                result = (point[0], point[1] * inward)
                return result[::-1] if axis == 0 else result

            left, top = field.min(axis=0)
            right, bottom = field.max(axis=0)
            for owner in sorted(ovals):
                box = boxes[owner]
                a, c = box[across], box[across + 2]
                b, d = sorted((box[axis] * inward, box[axis + 2] * inward))
                center = (a + c) / 2
                if not (a + 2 <= left < center < right <= c - 2
                        and b - 44 <= top <= b - 12 and b - 2 <= bottom <= b + (d - b) // 7
                        and .27 * (c - a) <= right - left <= .85 * (c - a)):
                    continue
                legs = (field[field[:, 0] < center], field[field[:, 0] > center])
                ends = tuple(int(leg[:, 1].max()) for leg in legs)
                tips = [leg[leg[:, 1] == end, 0] for leg, end in zip(legs, ends)]
                if any(len(row) > 3 for row in tips):
                    continue
                contacts = [contact(np.array(world((float(row.mean()), end))),
                                    np.array(world((0., -1. if first else 1.))),
                                    first, boxes, leaves, ovals, ink, np)
                            for first, row, end in zip((True, False), tips, ends)]
                if any(hit is None or hit[0] != owner for hit in contacts):
                    continue
                anchors = tuple(hit[2] for hit in contacts)
                if anchors[0]["side"] != anchors[1]["side"] or anchors[1]["offset"] - anchors[0]["offset"] < .24:
                    continue
                profiles = [_leg_profile(leg, end, np) for leg, end in zip(legs, ends)]
                if any(profile is None for profile in profiles):
                    continue
                heads = [item[0] for item in profiles if item[0] is not None]
                if len(heads) != 1 or heads[0][0] != "filled_triangle":
                    continue
                endpoints = [(int(row[len(row) // 2]), y) for row, y in zip(tips, ends)]
                crown = _crown(field, endpoints, np, runs)
                if crown is None or crown > b - 11:
                    continue
                route = _path(legs, endpoints, profiles, crown, field, np)
                if not route or _near_other_shape(points, boxes, leaves, owner, ovals):
                    continue
                path = [contacts[0][1].tolist(), *[list(world(point)) for point in route], contacts[1][1].tolist()]
                lengths = tuple(head[1] + 1 if head else None for head, _ in profiles)
                shaft = max(1, round(float(np.median([width for _, width in profiles]))))
                found.append((_Route((owner, owner), anchors, tuple(map(bool, lengths)),
                                     color(rgb[points[:, 1], points[:, 0]]), shaft, path), lengths))
    return found[0] if len(found) == 1 else None


def _near_other_shape(points, boxes, leaves, owner, ovals):
    x, y = points.T
    for index in leaves:
        if index == owner:
            continue
        left, top, right, bottom = boxes[index]
        if index in ovals:
            near = ((2 * x - left - right) / (right - left)) ** 2 + ((2 * y - top - bottom) / (bottom - top)) ** 2
            if (near <= 1.12).any():
                return True
        elif ((left - 2 <= x) & (x <= right + 2) & (top - 2 <= y) & (y <= bottom + 2)).any():
            return True
    return False
