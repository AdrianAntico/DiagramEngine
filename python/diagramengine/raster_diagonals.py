"""Read connected straight and curved ink between measured ellipses."""

import math

from .raster_routes import _components, _Route


def _envelopes(points, np, *, oblique):
    origin = points.mean(axis=0)
    centered = points - origin
    variance, axes = np.linalg.eigh(centered.T @ centered)
    direction = axes[:, -1]
    if (oblique and min(abs(direction)) < .16) or variance[-1] < 12 * variance[0]:
        return None
    if direction[0] < 0:
        direction = -direction
    normal = np.array((-direction[1], direction[0]))
    along, across = centered @ direction, centered @ normal
    start, stop = float(along.min()), float(along.max())
    if stop - start < 39:
        return None

    bands = np.rint(along - start).astype(int)
    counts = np.bincount(bands)
    if not counts.all():
        return None
    lower, upper = np.full(len(counts), np.inf), np.full(len(counts), -np.inf)
    np.minimum.at(lower, bands, across)
    np.maximum.at(upper, bands, across)
    widths = upper - lower + 1
    centers = (upper + lower) / 2
    return origin, direction, normal, start, stop, widths, centers, counts


def _arrow_sections(widths, np, runs):
    mid = widths[len(widths) * 3 // 10:len(widths) * 7 // 10]
    shaft = float(np.median(mid))
    if shaft > 7:
        return None
    broad = list(runs(widths > shaft + 3))
    if len(broad) != 1:
        return None
    first, end = map(int, broad[0])
    tail = len(widths) - end
    has_start = first < tail
    head_length = end if has_start else len(widths) - first
    if min(first, tail) > 12 or not 8 <= head_length <= min(64, .42 * len(widths)):
        return None

    body = slice(head_length + 2, None) if has_start else slice(None, first - 2)
    head = slice(0, end) if has_start else slice(None, first - 1, -1)
    if np.quantile(widths[body], .9) > shaft + 1.75:
        return None
    return shaft, has_start, head_length, body, head


def _filled_taper(profile, off_center, counts, length, tolerance, np, *, bent_tail=False):
    base = int(profile.argmax())
    peak = float(profile[base])
    if base < 6 or length - base > (6 if bent_tail else 5) or peak - profile[0] < 5:
        return False
    line = np.linspace(profile[0], peak, base + 1)
    density = counts / profile
    # A bent shaft may join a painted head diagonally behind its widest
    # section. The taper itself must still be filled from its tip to the base.
    if bent_tail:
        density, off_center = density[:base + 1], off_center[:base + 1]
    return (np.quantile(abs(profile[:base + 1] - line), .9) <= max(2, .13 * peak)
            and abs(off_center).max() <= max(tolerance, .15 * peak)
            and np.quantile(density, .10) >= .65)


def _shaft_and_head(points, np, runs):
    envelopes = _envelopes(points, np, oblique=True)
    if envelopes is None:
        return None
    origin, direction, normal, start, stop, widths, centers, counts = envelopes
    sections = _arrow_sections(widths, np, runs)
    if sections is None:
        return None
    shaft, has_start, head_length, body, head = sections
    axis = float(np.median(centers[body]))
    if abs(centers[body] - axis).max() > 2:
        return None
    if not _filled_taper(widths[head], centers[head] - axis, counts[head], head_length, 2.5, np):
        return None
    return origin + axis * normal, direction, start, stop, shaft, has_start, head_length


def _oval_intersection(origin, direction, box, np):
    left, top, right, bottom = box
    radii = np.array(((right - left) / 2, (bottom - top) / 2))
    position = (origin - (np.array((left, top)) + radii)) / radii
    velocity = direction / radii
    speed = velocity @ velocity
    middle = -(position @ velocity) / speed
    closest = position + middle * velocity
    remaining = 1 - closest @ closest
    if remaining <= 0:
        return None
    reach = math.sqrt(remaining / speed)
    # Even a near-tangent intersection can obstruct a path. It cannot
    # establish a port because adjacent pixels imply different contacts.
    return middle - reach, middle + reach, remaining >= .12


def _surface_anchor(point, box):
    x, y = point
    left, top, right, bottom = box
    offset_x, offset_y = (x - left) / (right - left), (y - top) / (bottom - top)
    if abs(offset_x - .5) >= abs(offset_y - .5):
        return {"side": "left" if offset_x < .5 else "right", "offset": float(offset_y)}
    return {"side": "top" if offset_y < .5 else "bottom", "offset": float(offset_x)}


def _contact_painted(ink, origin, direction, tip, extremum, np):
    steps = max(2, math.ceil(abs(extremum - tip)) + 1)
    samples = origin + np.linspace(tip, extremum, steps)[:, None] * direction
    normal = np.array((-direction[1], direction[0]))
    probe = np.rint(samples[:, None, :] + normal * np.arange(-1, 2)[None, :, None]).astype(int)
    x, y = probe[:, :, 0], probe[:, :, 1]
    visible = ((x >= 0) & (y >= 0) & (x < ink.shape[1]) & (y < ink.shape[0]))
    pixels = ink[y.clip(0, ink.shape[0] - 1), x.clip(0, ink.shape[1] - 1)]
    return (visible & pixels).any(axis=1).all()


def _attachments(boxes, ovals, profile, ink, np):
    origin, direction, start, stop, *_ = profile
    starts, stops = [], []
    for index in ovals:
        bounds = _oval_intersection(origin, direction, boxes[index], np)
        if bounds is None:
            continue
        low, high, definite = bounds
        if low < stop - 6 and high > start + 6:
            return None
        if definite and abs(start - high) <= 6:
            starts.append((index, high))
        if definite and abs(stop - low) <= 6:
            stops.append((index, low))
    if len(starts) != 1 or len(stops) != 1 or starts[0][0] == stops[0][0]:
        return None
    layers, anchors, path = [], [], []
    for (index, tip), extreme in zip((starts[0], stops[0]), (start, stop)):
        if not _contact_painted(ink, origin, direction, tip, extreme, np):
            return None
        point = origin + tip * direction
        layers.append(index)
        anchors.append(_surface_anchor(point, boxes[index]))
        path.append([float(p) for p in point])
    return tuple(layers), tuple(anchors), path


def diagonal_oval_routes(boxes, ovals, free, ink, rgb, np, runs, color):
    if len(ovals) < 2:
        return
    for component in _components(runs(line) for line in free):
        if component[-1][0] - component[0][0] < 10:
            continue
        area = sum(stop - start for _, start, stop in component)
        if not 45 <= area <= 16000:
            continue
        points = np.array([(x, y) for y, start, stop in component for x in range(start, stop)])
        if np.ptp(points[:, 0]) < 10:
            continue
        profile = _shaft_and_head(points, np, runs)
        if profile is None or (hits := _attachments(boxes, ovals, profile, ink, np)) is None:
            continue
        layers, anchors, path = hits
        _, _, _, _, shaft, has_start, head_length = profile
        route = _Route(layers, anchors, (has_start, not has_start),
                       color(rgb[points[:, 1], points[:, 0]]), max(1, round(shaft)), path)
        yield route, [head_length, None] if has_start else [None, head_length]


def _curve_profile(points, np, runs):
    envelopes = _envelopes(points, np, oblique=False)
    if envelopes is None:
        return None
    origin, direction, normal, start, stop, widths, centers, counts = envelopes
    sections = _arrow_sections(widths, np, runs)
    if sections is None:
        return None
    shaft, has_start, head_length, body, head = sections
    positions = start + np.arange(len(centers))
    # A single shallow bend must explain the visible shaft. Reject compound
    # bends and the apparent centerline of merged or branching strokes.
    curve = np.polynomial.Polynomial.fit(positions[body], centers[body], 2)
    fitted = curve(positions)
    bow = abs(fitted - np.linspace(fitted[0], fitted[-1], len(fitted))).max()
    if not 2.5 <= bow <= min(35, .20 * (stop - start)):
        return None
    if abs(fitted[body] - centers[body]).max() > 1.6 or abs(curve.deriv()([start, stop])).max() > .95:
        return None
    if not _filled_taper(widths[head], centers[head] - fitted[head], counts[head], head_length, 3, np, bent_tail=True):
        return None
    # Check actual marked pixels near the model, including where the shaft
    # joins the base of the head. A sparse envelope is not enough.
    centered = points - origin
    along = centered @ direction
    ink_near_curve = abs(centered @ normal - curve(along)) <= max(1.5, shaft / 2)
    covered = np.bincount(np.rint(along[ink_near_curve] - start).astype(int), minlength=len(widths))
    if not covered.all():
        return None
    return origin, direction, normal, start, stop, shaft, has_start, head_length, curve, float(bow)


def _curved_contact(point, tangent, outbound, boxes, ovals, ink, np):
    candidates = []
    for index in ovals:
        bounds = _oval_intersection(point, tangent, boxes[index], np)
        if bounds is None or not bounds[2]:
            continue
        # At the start the ray exits its ellipse. At the end it enters.
        site = bounds[1] if outbound else bounds[0]
        if abs(site) <= 6 and _contact_painted(ink, point, tangent, site, 0, np):
            candidates.append((index, point + site * tangent))
    return candidates[0] if len(candidates) == 1 else None


def _curve_route(boxes, ovals, profile, ink, np):
    origin, direction, normal, start, stop, _, _, _, curve, bow = profile
    tips = np.array([start, stop])
    points = origin + tips[:, None] * direction + curve(tips)[:, None] * normal
    tangents = direction + curve.deriv()(tips)[:, None] * normal
    tangents /= np.linalg.norm(tangents, axis=1)[:, None]
    first = _curved_contact(points[0], tangents[0], True, boxes, ovals, ink, np)
    last = _curved_contact(points[1], tangents[1], False, boxes, ovals, ink, np)
    if first is None or last is None or first[0] == last[0]:
        return None
    layers = (first[0], last[0])
    check = np.linspace(start, stop, math.ceil(stop - start) + 1)
    x, y = (origin + check[:, None] * direction + curve(check)[:, None] * normal).T
    for i in ovals:
        if i in layers:
            continue
        left, top, right, bottom = boxes[i]
        if ((2 * (x - left) / (right - left) - 1) ** 2 + (2 * (y - top) / (bottom - top) - 1) ** 2 <= 1).any():
            return None
    # A quadratic's deviation from a chord falls with the squared segment
    # count. Retain that centerline with ordinary editable waypoints.
    segments = max(4, math.ceil(math.sqrt(bow / .25)))
    middle = np.linspace(start, stop, segments + 1)[1:-1]
    path = [first[1], *(origin + middle[:, None] * direction + curve(middle)[:, None] * normal), last[1]]
    anchors = tuple(_surface_anchor(point, boxes[i]) for i, point in (first, last))
    return layers, anchors, [[float(x), float(y)] for x, y in path]


def curved_oval_routes(boxes, ovals, free, ink, rgb, np, runs, color):
    if len(ovals) < 2:
        return
    # Touching pixel corners count as connected. No gaps are filled.
    for component in _components((runs(line) for line in free), diagonal=True):
        area = sum(stop - start for _, start, stop in component)
        if not 45 <= area <= 16000:
            continue
        points = np.array([(x, y) for y, start, stop in component for x in range(start, stop)])
        if np.ptp(points, axis=0).max() < 39:
            continue
        profile = _curve_profile(points, np, runs)
        if profile is None or (hits := _curve_route(boxes, ovals, profile, ink, np)) is None:
            continue
        layers, anchors, path = hits
        _, _, _, _, _, shaft, has_start, head_length, _, _ = profile
        route = _Route(layers, anchors, (has_start, not has_start),
                       color(rgb[points[:, 1], points[:, 0]]), max(1, round(shaft)), path)
        yield route, [head_length, None] if has_start else [None, head_length]
