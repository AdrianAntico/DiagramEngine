"""Review-only measurements of nearly closed rounded outlines on paper."""

from math import ceil, cos, hypot, pi, sin

from .raster_routes import _components


def _fields(mask, runs, *, diagonal=False):
    for component in _components((runs(row) for row in mask), diagonal=diagonal):
        yield (min(a for _, a, _ in component), component[0][0],
               max(b for _, _, b in component), component[-1][0]+1), component


def _mask(shape, component, np, *, x=0, y=0):
    mask = np.zeros(shape, dtype=bool)
    for row, left, right in component:
        mask[row-y, left-x:right-x] = True
    return mask


def _interiors(mask, runs, np):
    for (left, top, right, bottom), component in _fields(~mask, runs):
        if (left > 0 and top > 0 and right < mask.shape[1] and bottom < mask.shape[0]
                and min(right-left, bottom-top) >= 20):
            yield _mask(mask.shape, component, np)


def _rounded_fit(field, np):
    y, x = np.nonzero(field)
    points = np.column_stack((x, y))
    center = points.mean(axis=0)
    values, axes = np.linalg.eigh(np.cov((points-center).T))
    if values[0] <= 0 or not field[int(round(center[1])), int(round(center[0]))]:
        return None
    radii = 2*np.sqrt(values)
    lateral, along = np.moveaxis(
        (np.stack(np.meshgrid(np.arange(field.shape[1]), np.arange(field.shape[0])), axis=-1)-center) @ axes,
        -1, 0,
    )
    oval = (lateral/radii[0])**2 + (along/radii[1])**2 <= 1
    oval_fit = (field & oval).sum()/(field | oval).sum()
    if oval_fit >= .90 and radii[1] <= 3*radii[0]:
        return center, {"rounded_fit": "oval", "overlap": float(oval_fit)}
    low, high = np.percentile(lateral[field], [.1, 99.9])
    first, last = np.percentile(along[field], [.1, 99.9])
    radius, offset = (high-low)/2, (low+high)/2
    start, end = first+radius, last-radius
    if end-start < radius:
        return None
    capsule = (lateral-offset)**2 + np.maximum(np.maximum(start-along, along-end), 0)**2 <= radius**2
    capsule_fit = (field & capsule).sum()/(field | capsule).sum()
    if capsule_fit < .90 or capsule_fit-oval_fit <= .04:
        return None
    rail = ((start+3 < along) & (along < end-3) & (abs(abs(lateral-offset)-radius) < 3))
    parts = (rail & (lateral < offset), rail & (lateral > offset), along <= start, along >= end)
    evidence = [float((field & capsule & part).sum()/max(1, ((field | capsule) & part).sum())) for part in parts]
    if min(evidence) < .84:
        return None
    return center, {"rounded_fit": "capsule", "overlap": float(capsule_fit),
                    "opposing_sides": evidence[:2], "opposing_caps": evidence[2:]}


def _reversible_seam(raw, closed, field, window, grow, runs, np):
    # A repair must open this exact field when its little bridge is removed.
    added = np.argwhere(closed & ~raw & grow(field, 1))
    if not 1 <= len(added) <= 20:
        return None
    radius = window//2+1
    bridge = []
    for y, x in added:
        area = np.s_[y-radius:y+radius+1, x-radius:x+radius+1]
        reverted = closed.copy()
        reverted[area] = raw[area]
        if next(_interiors(reverted, runs, np), None) is None:
            bridge.append((int(x), int(y)))
    if bridge and max(max(coord)-min(coord) for coord in zip(*bridge)) <= 2*radius:
        return bridge
    return None


def _near_shaft(box, parts, runs, np):
    witnesses = []
    for bounds, strokes in parts:
        if bounds == box:
            continue
        for transpose in (False, True):
            left, top, right, bottom = (box[1], box[0], box[3], box[2]) if transpose else box
            a, b, c, d = (bounds[1], bounds[0], bounds[3], bounds[2]) if transpose else bounds
            width, length = c-a, d-b
            gap = b-bottom if b >= bottom else top-d
            if not (1 <= gap <= min(10, max(4, (bottom-top)/5))
                    and length >= max(24, .32*(bottom-top))
                    and width <= min(30, .4*(right-left)) and length >= 2.4*width):
                continue
            if c < left or a > right:
                continue
            pixels = np.array([(x, y) if transpose else (y, x)
                               for y, start, end in strokes for x in range(start, end)])
            y, x = pixels.T
            axis = np.arange(b, d)
            span = np.array([np.ptp(x[y == row])+1 if (y == row).any() else 0 for row in axis])
            ends = list(runs((span > 0) & (span <= 6)))
            if not ends:
                continue
            first, last = max(ends, key=lambda pair: pair[1]-pair[0])
            axis = axis[first:last]
            if len(axis) < max(18, .52*length):
                continue
            centers = np.array([np.median(x[y == row]) for row in axis])
            slope, intercept = np.polyfit(axis, centers, 1)
            err = abs(centers-(axis*slope+intercept))
            near = b if b >= bottom else d-1
            meeting = np.median(x[abs(y-near) <= 4])
            if abs(slope) <= .46 and np.quantile(err, .9) <= 2 and abs(meeting-(left+right)/2) <= .29*(right-left):
                witnesses.append({"axis": "horizontal" if transpose else "vertical", "gap_px": int(gap),
                                  "bounds": [int(a) for a in (bounds[0], bounds[1],
                                                               bounds[2]-bounds[0], bounds[3]-bounds[1])]})
                if len(witnesses) > 1:
                    return None
    return witnesses[0] if witnesses else None


def _sample_outline(field, center, origin, np):
    points = []
    samples = np.arange(0, hypot(*field.shape), .4)
    for angle in np.linspace(0, 2*pi, 32, endpoint=False):
        dx, dy = cos(angle), sin(angle)
        x = np.rint(center[0]+dx*samples).astype(int).clip(0, field.shape[1]-1)
        y = np.rint(center[1]+dy*samples).astype(int).clip(0, field.shape[0]-1)
        end = np.flatnonzero(~field[y, x])
        if not len(end):
            return None
        distance = samples[end[0]]+1
        points.append([float(origin[0]+center[0]+dx*distance),
                       float(origin[1]+center[1]+dy*distance)])
    return points


def rounded_outline_review(ink, established, np, Image, runs, overlaps, contains):
    """Withhold ambiguous outline candidates from the native graph."""
    from PIL import ImageFilter

    def grow(mask, radius):
        return np.asarray(Image.fromarray(mask).convert("L").filter(ImageFilter.MaxFilter(2*radius+1))) > 0

    parts = list(_fields(ink, runs, diagonal=True))
    shafts = []
    for (x, y, right, bottom), strokes in parts:
        short, long = sorted((right-x, bottom-y))
        if short <= 30 and 24 <= long and long >= 2.4*short:
            shafts.append(((x, y, right, bottom), strokes))
    budget, count, output = ink.size, 0, []
    for box, strokes in parts:
        x, y, right, bottom = box
        width, height = right-x, bottom-y
        if (min(width, height) < 30 or max(width, height) > 360
                or max(width/height, height/width) > 4.5 or min(x, y) < 3
                or right >= ink.shape[1]-3 or bottom >= ink.shape[0]-3
                or sum(end-start for _, start, end in strokes) > .26*width*height
                or any(overlaps(box, other) and not contains(other, box, inset=6) for other in established)):
            continue
        budget -= width*height
        count += 1
        if budget < 0 or count > 160 or len(output) >= 12:
            break
        origin = int(x)-10, int(y)-10
        raw = _mask((height+20, width+20), strokes, np, x=origin[0], y=origin[1])
        if next(_interiors(raw, runs, np), None) is not None:
            continue
        neighbor = _near_shaft(box, shafts, runs, np)
        if neighbor is None:
            continue
        mono = Image.fromarray(raw).convert("L")
        for window in (3, 5, 7, 9):
            if window > ceil(.14*min(width, height))+1:
                break
            sealed = np.asarray(mono.filter(ImageFilter.MaxFilter(window)).filter(ImageFilter.MinFilter(window))) > 0
            fields = list(_interiors(sealed, runs, np))
            if len(fields) != 1 or (raw & ~grow(fields[0], 4)).any():
                continue
            field = fields[0]
            fit = _rounded_fit(field, np)
            if fit is None:
                continue
            bridge = _reversible_seam(raw, sealed, field, window, grow, runs, np)
            if bridge is None:
                continue
            center, evidence = fit
            outline = _sample_outline(field, center, origin, np)
            if outline is not None:
                output.append({"id": f"rounded-outline-{x}-{y}", "kind": "unresolved_rounded_outline",
                               "bounds": [int(x), int(y), int(width), int(height)], "outline": outline,
                               "seam": [[a+origin[0], b+origin[1]] for a, b in bridge], "closing_window": window,
                               "neighboring_stroke": neighbor, **evidence})
                break
    return output
