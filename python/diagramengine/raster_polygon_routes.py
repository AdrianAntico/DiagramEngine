"""Read compact arrowheads and continuous ink between measured convex fills."""

import math

from .raster_routes import _components, _Route


def _contour_contacts(contours, shape, np):
    from PIL import Image, ImageDraw

    # Work in each contour's small bounding box. The common mask still lets
    # an isolated stroke touching a third outline or two nearby rims abstain.
    cover = np.zeros(shape, dtype=bool)
    contact = np.zeros(shape, dtype=np.int16)
    for index, points in contours.items():
        left, top = np.maximum(points.min(axis=0) - 2, 0)
        right, bottom = np.minimum(points.max(axis=0) + 3, shape[::-1])
        image = Image.new("1", (int(right - left), int(bottom - top)))
        ImageDraw.Draw(image).polygon([tuple(p) for p in points - (left, top)], fill=1)
        filled = np.asarray(image, dtype=bool)
        cover[top:bottom, left:right] |= filled
        padded = np.pad(filled, 2)
        height, width = filled.shape
        ring = np.logical_or.reduce([
            padded[2+dy:2+dy+height, 2+dx:2+dx+width]
            for dy in range(-2, 3)
            for dx in range(-2, 3)
            if dx*dx + dy*dy <= 4
        ])
        field = contact[top:bottom, left:right]
        field[ring] = np.where(field[ring] == 0, index + 1, -1)
    return cover, contact


def _compact_taper(width, count, shaft, np):
    window = min(12, len(width) // 3)
    base = int(width[:window].argmax())
    peak = width[base]
    if not 2 <= base <= window - 2 or peak < max(4, shaft + 2, 1.6 * shaft):
        return None
    if width[0] > shaft + 1.2 or peak - width[0] < 2:
        return None
    if np.count_nonzero(width[1:base+2] >= shaft + 1.4) < 2:
        return None
    # A filled taper widens away from the tip. An open V, a spur, or a
    # broad section that does not return to the same thin shaft cannot pass.
    if (np.diff(width[:base+1]) < -1).any() or np.min(count[:base+1] / width[:base+1]) < .72:
        return None
    return base if width[base+1:window].min() <= shaft + 1 else None


def _wing_supported_taper(width, count, centers, shaft, np):
    # Tiny oblique heads can have only one full-width slice. Confirm that
    # both wings extend beyond the incoming shaft, projected back from the
    # unbranched paint immediately behind the head.
    terminal = min(10, len(width) // 3)
    if terminal < 6:
        return None
    behind = slice(terminal - 1, terminal + 7)
    sample = np.arange(len(width))[behind]
    slope, intercept = np.polyfit(sample, centers[behind], 1)
    axis = intercept + slope * np.arange(terminal)
    normal = math.hypot(1, slope)
    left = (axis - centers[:terminal] + width[:terminal] / 2) / normal
    right = (centers[:terminal] + width[:terminal] / 2 - axis) / normal
    wing = shaft / (2 * normal) + .75
    if abs(slope) > 1.3 or min(left[0], right[0]) < -1 or width[0] > shaft + 1.2:
        return None
    for base in range(1, min(terminal - 2, 6)):
        if min(left[base], right[base]) <= wing or width[base] < max(width[0] + 2, shaft + 2):
            continue
        if np.min(count[:base+1] / width[:base+1]) < .80 or (np.diff(width[:base+1]) < -1).any():
            continue
        if (width[base:terminal] <= shaft + 1).sum() < 2:
            continue
        if width[base+2:terminal].max() > max(shaft + 1, width[base] - 1):
            continue
        if (width[:base+2] >= shaft + 1).sum() >= 2:
            return base
    return None


def _painted_trace(points, affiliations, identities, np, *, look_for_wings=False):
    contacts = [points[affiliations == i+1] for i in identities]
    first, last = (samples.mean(axis=0) for samples in contacts)
    axis = int(abs(last - first).argmax())
    if first[axis] > last[axis]:
        identities, contacts = identities[::-1], contacts[::-1]
    start, stop = int(points[:, axis].min()), int(points[:, axis].max())
    if stop - start < 18:
        return None
    if any(abs(samples[:, axis] - limit).max() > min(8, .24 * (stop - start + 1))
           for samples, limit in zip(contacts, (start, stop))):
        return None
    u, v = points[:, axis] - start, points[:, 1-axis]
    count = np.bincount(u)
    if not count.all():
        return None
    low, high = np.full(len(count), np.inf), np.full(len(count), -np.inf)
    np.minimum.at(low, u, v)
    np.maximum.at(high, u, v)
    width = high - low + 1
    centers = (low + high) / 2
    if abs(np.diff(centers)).max() > 2.5 or (width - count).max() > 1:
        return None
    shaft = float(np.median(width[len(width)//3:2*len(width)//3]))
    if shaft > 2.8:
        return None
    heads = (_compact_taper(width, count, shaft, np),
             _compact_taper(width[::-1], count[::-1], shaft, np))
    wings = look_for_wings and heads == (None, None)
    if wings:
        heads = (_wing_supported_taper(width, count, centers, shaft, np),
                 _wing_supported_taper(width[::-1], count[::-1], centers[::-1], shaft, np))
    if (heads[0] is None) == (heads[1] is None):
        return None
    length = heads[0] if heads[0] is not None else heads[1]
    body = width[length+3:] if heads[0] is not None else width[:-(length+3)]
    if body.max() > shaft + 2 or np.quantile(body, .95) > shaft + 1:
        return None
    trace = np.empty((len(count), 2))
    trace[:, axis] = np.arange(start, stop+1)
    trace[:, 1-axis] = centers
    return identities, trace, (heads[0] is not None, heads[1] is not None), shaft, length + 1, wings


def _outline_port(point, vertices, rgb, background, np):
    starts = vertices.astype(float)
    spans = np.roll(starts, -1, axis=0) - starts
    delta = point - starts
    fraction = (delta * spans).sum(axis=1) / (spans * spans).sum(axis=1)
    foot = starts + np.clip(fraction, 0, 1)[:, None] * spans
    errors = ((point - foot)**2).sum(axis=1)
    side_index = int(errors.argmin())
    if errors[side_index] > 3.25**2:
        return None
    end = foot[side_index]
    # Masking the known fill can leave a thin fringe between the last neutral
    # shaft pixel and fitted contour. Require changed source paint throughout.
    bridge = np.rint(np.linspace(point, end, max(2, math.ceil(math.sqrt(errors[side_index])) + 1))).astype(int)
    paint = rgb[bridge[:, 1], bridge[:, 0]]
    if (abs(paint - background).max(axis=1) < 12).any():
        return None
    dx, dy = spans[side_index]
    cross = 1 if abs(dx) >= abs(dy) else 0
    orientation = np.sign((starts[:, 0] * spans[:, 1] - starts[:, 1] * spans[:, 0]).sum())
    outward = orientation * np.array((dy, -dx))
    position = ("left", "top")[cross] if outward[cross] < 0 else ("right", "bottom")[cross]
    size = starts.max(axis=0) - starts.min(axis=0)
    along = 1-cross
    offset = float((end[along] - starts[:, along].min()) / size[along])
    return {"side": position, "offset": offset}, end


def _simplified(trace, np):
    # Each retained segment stays within a source pixel of the connected
    # band centers. Editable waypoints can represent a curved marked stroke.
    keep = {0, len(trace)-1}
    remaining = [(0, len(trace)-1)]
    while remaining:
        first, last = remaining.pop()
        if last-first < 2:
            continue
        span = trace[last] - trace[first]
        inner = trace[first+1:last] - trace[first]
        distance = abs(inner[:, 0]*span[1] - inner[:, 1]*span[0]) / np.linalg.norm(span)
        furthest = int(distance.argmax())
        if distance[furthest] > .8:
            middle = first + furthest + 1
            keep.add(middle)
            if len(keep) > 64:
                return None
            remaining.extend(((first, middle), (middle, last)))
    return trace[sorted(keep)]


def _band_routes(free, contact, contours, rgb, backdrop, np, runs, color, *, look_for_wings):
    for part in _components((runs(row) for row in free), diagonal=True):
        area = sum(end - start for _, start, end in part)
        if not 18 <= area <= 4000:
            continue
        points = np.array([(x, y) for y, start, end in part for x in range(start, end)])
        affiliation = contact[points[:, 1], points[:, 0]]
        identities = sorted(set(affiliation) - {0})
        if len(identities) != 2 or identities[0] < 0:
            continue
        fit = _painted_trace(points, affiliation, [i-1 for i in identities], np,
                             look_for_wings=look_for_wings)
        if fit is None:
            continue
        layers, trace, heads, width, taper_length, wings = fit
        ports = [_outline_port(point, contours[i], rgb, backdrop, np)
                 for i, point in zip(layers, trace[[0, -1]])]
        if any(port is None for port in ports):
            continue
        path = _simplified(trace, np)
        if path is None:
            continue
        anchors = tuple(port[0] for port in ports)
        # Keep the fitted endpoints in evidence. Native uses the equivalent
        # measured side and offset on each contour.
        path[0], path[-1] = (port[1] for port in ports)
        paint = rgb[points[:, 1], points[:, 0]]
        dark = paint[paint.max(axis=1) <= np.quantile(paint.max(axis=1), .2)]
        route = _Route(tuple(layers), anchors, heads, color(dark), max(1, round(width)), path.tolist())
        yield route, taper_length, wings


def polygon_arrow_routes(contours, rgb, np, runs, color, *, framed=()):
    """Yield source-space traces with two unique filled outline contacts."""
    if len(contours) < 2:
        return
    shape = rgb.shape[:2]
    backdrop = np.median(rgb[[0, 0, -1, -1], [0, -1, 0, -1]], axis=0)
    if backdrop.min() < 220 or np.ptp(backdrop) > 12:
        return
    covered, contact = _contour_contacts(contours, shape, np)
    neutral = (np.ptp(rgb, axis=2) <= 15) & ~covered
    levels = rgb.max(axis=2)
    observed = set()
    framed = set(framed)
    primary = neutral & (levels < backdrop.min() - 19)
    secondary, wing_routes = [], []
    # Commit the original wide-contrast read first so added evidence does
    # not change identities of already recovered links in the same image.
    for route, length, wings in _band_routes(primary, contact, contours, rgb, backdrop, np, runs,
                                             color, look_for_wings=True):
        if wings:
            wing_routes.append((route, length))
            continue
        identity = frozenset(route.layers)
        observed.add(identity)
        if framed & identity:
            secondary.append((route, length, "connected_convex_taper"))
        else:
            yield route, length, "connected_convex_taper"
    yield from secondary

    for route, length in wing_routes:
        identity = frozenset(route.layers)
        if identity not in observed:
            observed.add(identity)
            yield route, length, "wing_supported_convex_taper"

    # Also search the measured dark core. At high contrast an antialiased
    # fringe can connect nearby strokes that have separate core paths.
    free = neutral & (levels < backdrop.min() - 45)
    for route, length, wings in _band_routes(free, contact, contours, rgb, backdrop, np, runs,
                                            color, look_for_wings=True):
        identity = frozenset(route.layers)
        if identity not in observed:
            observed.add(identity)
            method = "wing_supported_convex_taper" if wings else "dark_core_convex_taper"
            yield route, length, method
