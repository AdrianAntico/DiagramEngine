"""Find photographed polygon outlines from four independently observed ink rails."""

import math

from .raster_routes import _components


def _cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def _double_area(points):
    return abs(sum(_cross(a, b) for a, b in zip(points, (*points[1:], points[0]))))


def _four_corners(hull, np):
    # Convex-envelope vertices are proposals only. Curved outlines lose too
    # much enclosed area when simplified to four sides and remain separate.
    points = np.array(hull, dtype=float)
    while len(points) > 4:
        previous = np.roll(points, 1, axis=0)
        chords = np.roll(points, -1, axis=0) - previous
        offsets = points - previous
        deviations = abs(_cross(chords.T, offsets.T)) / np.linalg.norm(chords, axis=1)
        points = np.delete(points, int(deviations.argmin()), axis=0)
    if len(points) == 4 and _double_area(points) >= .94 * _double_area(hull):
        return points
    return None


def _fit_rails(points, ink, radius, np):
    rails = []
    for start, end in zip(points, np.roll(points, -1, axis=0)):
        vector = end - start
        length = np.linalg.norm(vector)
        if length < 24:
            return None
        along = vector / length
        normal = np.array([along[1], -along[0]])
        steps = np.linspace(.07 * length, .93 * length, max(12, round(.86 * length)))
        span = radius + 1 + math.ceil(.025 * length)
        offsets = np.arange(-span, radius * 2 + span + 1)
        sample = np.rint(start + steps[:, None, None] * along + offsets[None, :, None] * normal).astype(int)
        xs, ys = sample.transpose(2, 0, 1)
        if xs.min() < 0 or ys.min() < 0 or xs.max() >= ink.shape[1] or ys.max() >= ink.shape[0]:
            return None
        active = ink[ys, xs]
        # A square dilation displaces an oblique rail by its projected radius.
        expected = radius * (abs(along[0]) + abs(along[1])) + .5
        measured = offsets[np.argmin(np.where(active, abs(offsets - expected), np.inf), axis=1)]
        painted = active.any(axis=1)
        if painted.mean() < .82:
            return None
        used = painted
        for _ in range(2):
            if used.sum() < 5:
                return None
            slope, intercept = np.polyfit(steps[used], measured[used], 1)
            residual = abs(slope * steps + intercept - measured)
            used = painted & (residual <= max(2.5, .022 * length))
        if used.mean() < .79 or abs(slope) > .22:
            return None
        rails.append((start + intercept * normal, along + slope * normal))
    return rails


def _supported_outline(rails, ink, runs, np):
    vertices = []
    for index, (base, along) in enumerate(rails):
        previous, direction = rails[index - 1]
        turn = _cross(direction, along)
        if turn < .40:
            return None
        vertices.append(base + along * _cross(base - previous, direction) / turn)
    vertices = np.array(vertices)
    height, width = ink.shape
    if (vertices.min() < 3 or vertices[:, 0].max() >= width - 3 or
            vertices[:, 1].max() >= height - 3):
        return None
    support = []
    for start, end in zip(vertices, np.roll(vertices, -1, axis=0)):
        vector = end - start
        length = np.linalg.norm(vector)
        along = vector / length
        normal = np.array([along[1], -along[0]])
        steps = np.linspace(0, length, round(length) + 1)
        tolerance = min(4, max(2, round(.018 * length)))
        offsets = np.arange(-tolerance, tolerance + 1)
        sample = np.rint(start + steps[:, None, None] * along + offsets[None, :, None] * normal).astype(int)
        x, y = sample.transpose(2, 0, 1)
        painted = ink[y.clip(0, height - 1), x.clip(0, width - 1)].any(axis=1)
        max_gap = max((b - a for a, b in runs(~painted, np)), default=0)
        if painted.mean() < .82 or max_gap > max(6, .14 * length):
            return None
        support.append(float(painted.mean()))
    return vertices, tuple(support)


def measured_paper_rails(ink, np, Image, runs, hull_for, established, overlaps, contains):
    """Separate thin breaks for discovery, then fit and score only original ink."""
    from PIL import ImageFilter

    image = Image.fromarray(ink).convert("L")
    output = {}
    budget = min(2_000_000, 2 * ink.size)
    for radius in (2, 4):
        separated = np.asarray(image.filter(ImageFilter.MaxFilter(radius * 2 + 1))) > 0
        for field in _components((runs(row, np) for row in ~separated), diagonal=False):
            top, bottom = field[0][0], field[-1][0]
            if min(top, ink.shape[0] - bottom - 1) < 4 or not 24 <= bottom - top <= 460:
                continue
            left = min(start for _, start, _ in field)
            right = max(stop for _, _, stop in field) - 1
            w, h = right - left, bottom - top
            if min(left, ink.shape[1] - right - 1) < 4 or not 30 <= w <= 600 or max(w / h, h / w) > 6:
                continue
            occupied = (*established, *output)
            field_box = left, top, right, bottom
            if any(overlaps(field_box, b) and not contains(b, field_box, 6) for b in occupied):
                continue
            if sum(b - a for _, a, b in field) < .35 * w * h:
                continue
            budget -= w * h
            if budget < 0 or len(occupied) >= 250:
                return output
            corners = _four_corners(hull_for(field), np)
            if corners is None:
                continue
            rails = _fit_rails(corners, ink, radius, np)
            measured = _supported_outline(rails, ink, runs, np) if rails is not None else None
            if measured is None:
                continue
            vertices, support = measured
            x, y = vertices.min(axis=0)
            end_x, end_y = vertices.max(axis=0)
            box = math.floor(x), math.floor(y), math.ceil(end_x), math.ceil(end_y)
            if (box[2] - box[0] < 36 or box[3] - box[1] < 30 or
                    any(overlaps(box, b) and not contains(b, box, 6) for b in occupied)):
                continue
            output[box] = tuple(tuple(map(float, point)) for point in vertices), support
    return output
