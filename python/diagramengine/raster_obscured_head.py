"""Recover a straight connector from its two painted contacts and sealed tip."""

from .raster_routes import _components


def _contacts(points, boxes, leaves, ovals, np):
    contacts = []
    minimum, maximum = points.min(axis=0), points.max(axis=0)
    for i in leaves:
        if i in ovals:
            continue
        left, top, right, bottom = boxes[i]
        if right + 1 < minimum[0] or left - 1 > maximum[0] or bottom + 1 < minimum[1] or top - 1 > maximum[1]:
            continue
        sides = ((0, left, -1, top, bottom, "left"), (0, right, 1, top, bottom, "right"),
                 (1, top, -1, left, right, "top"), (1, bottom, 1, left, right, "bottom"))
        for axis, wall, sign, lo, hi, name in sides:
            across = points[points[:, axis] == wall + sign, 1 - axis]
            across = across[(across >= lo + 3) & (across <= hi - 3)]
            if not len(across) or np.ptp(across) > 2:
                continue
            center = float(np.mean(across))
            point = np.array((wall, center) if axis == 0 else (center, wall))
            normal = np.array((sign, 0) if axis == 0 else (0, sign))
            contacts.append((i, point, normal, {"side": name, "offset": (center - lo) / (hi - lo)}))
    return contacts


def _closed_holes(ink, origin, direction, run, np):
    end = origin + 18 * direction
    lo = np.maximum(np.floor(np.minimum(origin, end) - 9).astype(int), 0)
    hi = np.minimum(np.ceil(np.maximum(origin, end) + 10).astype(int), ink.shape[::-1])
    x, y = lo
    stop_x, stop_y = hi
    crop = ink[y:stop_y, x:stop_x]
    for component in _components((run(~row) for row in crop)):
        area = sum(right - left for _, left, right in component)
        if not 5 <= area <= 95:
            continue
        if any(row == 0 or row == len(crop) - 1 or left == 0 or right == crop.shape[1]
               for row, left, right in component):
            continue
        yield np.array([(x + col, y + row) for row, left, right in component for col in range(left, right)])


def _cavity_length(ink, origin, direction, run, np):
    normal = np.array((-direction[1], direction[0]))
    caps = []
    for hole in _closed_holes(ink, origin, direction, run, np):
        offset = hole - origin
        along, across = offset @ direction, offset @ normal
        nearest, longest = float(along.min()), float(along.max())
        spread = longest - nearest
        if not 2.0 <= nearest <= 6.0 or not 2.4 <= spread <= 11 or longest > 16:
            continue
        if np.ptp(across) < 1.6 or abs(np.median(across)) > 1.1:
            continue
        bands = np.rint(along - nearest).astype(int)
        counts = np.bincount(bands)
        if len(counts) < 3 or counts[0] > 2 or not counts.all():
            continue
        if max(counts[len(counts) // 2:]) < max(2, counts[0] * 1.5):
            continue
        if np.count_nonzero((across < -.4)) < 2 or np.count_nonzero(across > .15) < 2:
            continue
        # The solid base is separate from the distant box border and crosses
        # both sides of the shaft. Match the same axial slice across its width.
        width = min(7, max(2, int(np.ceil(np.ptp(across) / 2))))
        across_base = np.arange(-width, width + 1)
        for base in np.arange(longest + 1, longest + 3.1, .5):
            plane = origin + direction * base + across_base[:, None] * normal
            sample = np.rint(plane[:, None] + np.array([-.55, 0, .55])[None, :, None] * direction).astype(int)
            if (sample < 0).any() or np.any(sample >= ink.shape[::-1]):
                continue
            painted = ink[sample[:, :, 1], sample[:, :, 0]].any(axis=1)
            if painted.mean() >= .8 and painted[0] and painted[-1]:
                caps.append(max(5, round(float(base))))
                break
    return caps[0] if len(caps) == 1 else None


def _shaft(points, origin, direction, distance, head_length, np):
    normal = np.array((-direction[1], direction[0]))
    offset = points - origin
    along, across = offset @ direction, offset @ normal
    # Letters may share a few paint pixels with the base. Require narrow,
    # uninterrupted shaft paint immediately past that bounded neighborhood.
    bridge = along[np.abs(across) <= 1.5]
    for start in range(head_length + 2, head_length + 6):
        active = (along >= start - .5) & (along <= distance - .5)
        if not np.any(active) or distance - start < 12:
            continue
        if np.quantile(np.abs(across[active]), .92) > 1.15 or np.max(np.abs(across[active])) > 2.25:
            continue
        required = np.arange(head_length + 1, int(distance - 1))
        if np.count_nonzero(np.min(abs(required[:, None] - bridge), axis=1) > .8) <= 1:
            return points[active]
    return None


def recover_obscured_head(points, boxes, leaves, ovals, ink, np, run):
    """Prove an obscured head independently of any OCR text."""
    if not 28 <= len(points) <= 1700 or np.ptp(points, axis=0).max() > 220:
        return None
    contacts = _contacts(points, boxes, leaves, ovals, np)
    if len(contacts) != 2 or contacts[0][0] == contacts[1][0]:
        return None
    hits = []
    for start, end in (contacts, contacts[::-1]):
        first, a, outward_a, anchor_a = start
        second, b, outward_b, anchor_b = end
        axis = b - a
        distance = float(np.linalg.norm(axis))
        if not 23 <= distance <= 200:
            continue
        direction = axis / distance
        if direction @ outward_a < .55 or direction @ outward_b > -.55:
            continue
        length = _cavity_length(ink, a, direction, run, np)
        if not length:
            continue
        pixels = _shaft(points, a, direction, distance, length, np)
        if pixels is not None:
            hits.append(((first, second), (anchor_a, anchor_b), (length, None), [a.tolist(), b.tolist()], pixels))
    return hits[0] if len(hits) == 1 else None
