"""Observe outlined block arrows with flat shafts on a measured color canvas."""

from .raster_routes import _components, outside_shapes


def chromatic_backdrop(rgb, np):
    """Find a dominant middle-tone color observed at all four inset margins."""
    height, width = rgb.shape[:2]
    if min(width, height) < 80:
        return None
    samples = rgb[::6, ::6].astype(np.int16)
    color = np.median(samples.reshape(-1, 3), axis=0)
    luminance = float(color @ np.array([.2126, .7152, .0722]))
    if not 75 <= luminance < 153 or np.ptp(color) < 32:
        return None
    if np.mean(np.max(abs(samples - color), axis=2) <= 8) < .65:
        return None
    inset = max(3, min(16, min(width, height) // 35))
    sides = (rgb[inset:2*inset, inset:-inset:4], rgb[-2*inset:-inset, inset:-inset:4],
             rgb[inset:-inset:4, inset:2*inset], rgb[inset:-inset:4, -2*inset:-inset])
    if any(np.mean(np.max(abs(side.astype(np.int16) - color), axis=2) <= 8) < .92 for side in sides):
        return None
    return color, luminance


def _profile(view, bounds, reverse, np):
    """Prove a constant shaft, outward shoulders and a single linear taper."""
    start, low, end, high = bounds
    patch = view[low:high + 1, start:end + 1].T
    if reverse:
        patch = patch[::-1]
    length, transverse = patch.shape
    spans = np.sum(patch, axis=1)
    lower = np.argmax(patch, axis=1)
    upper = transverse - np.argmax(patch[:, ::-1], axis=1) - 1
    if np.any(spans != upper - lower + 1):
        return None
    quarter = max(5, length // 4)
    shaft = float(np.median(spans[:quarter]))
    center = float(np.median((lower[:quarter] + upper[:quarter]) / 2))
    peak = int(np.argmax(spans))
    head = int(spans[peak])
    if (shaft < 8 or head < shaft + 5 or head < 1.22 * shaft or
            not length * .28 <= peak <= length * .78 or length - peak < 10 or
            spans[-1] > max(3, head * .20)):
        return None
    if abs(spans[:peak-1] - shaft).max() > 3 or abs((lower + upper) / 2 - center).max() > 2.5:
        return None
    if (lower[peak] > np.median(lower[:quarter]) - 2 or
            upper[peak] < np.median(upper[:quarter]) + 2):
        return None
    expected = np.linspace(head, spans[-1], length - peak)
    if np.quantile(abs(spans[peak:] - expected), .90) > 2:
        return None
    axis = np.arange(start, end + 1)
    if reverse:
        axis = axis[::-1]
    return axis, lower + low, upper + low, int(round(center + low)), shaft, length - peak


def _contact(dark, paint, axis, cross, sign, leaves, maximum, vertical, np, *, broad=False):
    choices = []
    for index, box in leaves:
        a, lo, b, hi = (box[1], box[0], box[3], box[2]) if vertical else box
        boundary = a if sign > 0 else b
        distance = (boundary - axis) * sign
        if 1 <= distance <= maximum and lo + 5 <= cross <= hi - 5:
            band = slice(cross - 2, cross + 3)
            rim = np.count_nonzero(dark[band, boundary])
            if broad and 0 <= boundary + sign < dark.shape[1]:
                # The measured box envelope can include a one-pixel alias
                # fringe outside the actual dark border at this attachment.
                rim = max(rim, np.count_nonzero(dark[band, boundary + sign]))
            if rim < (3 if broad else 1):
                continue
            footprint = paint[band, np.arange(axis + sign, boundary + sign, sign)]
            if broad:
                # A light antialiased margin can continue the solid shaft
                # right up to a dark terminal border.
                attached = np.all(np.sum(footprint, axis=0) >= 3)
            else:
                reachable = np.ones(5, dtype=bool)
                for section in footprint.T:
                    neighborhood = reachable.copy()
                    neighborhood[1:] |= reachable[:-1]
                    neighborhood[:-1] |= reachable[1:]
                    reachable = neighborhood & section
                attached = np.any(reachable)
            if attached:
                side = ("top" if sign > 0 else "bottom") if vertical else ("left" if sign > 0 else "right")
                choices.append((index, {"side": side, "offset": round((cross - lo) / (hi - lo), 6)}, boundary))
    return choices[0] if len(choices) == 1 else None


def block_arrow_routes(boxes, excluded, dark, bright, rgb, backdrop, np, runs):
    """Yield directly observed wide arrow geometry, never an inferred branch."""
    leaves = [(index, box) for index, box in enumerate(boxes) if index not in excluded]
    if len(leaves) < 2:
        return
    field = outside_shapes(bright, boxes, set(), np)
    painted = np.max(abs(rgb.astype(np.int16) - backdrop), axis=2) >= 24
    for component in _components(runs(row) for row in field):
        left = min(begin for _, begin, _ in component)
        right = max(end for _, _, end in component) - 1
        top, bottom = component[0][0], component[-1][0]
        dx, dy = right-left, bottom-top
        short, long = min(dx, dy), max(dx, dy)
        if not 12 <= short <= 120 or long < max(30, 1.4 * short):
            continue
        if min(left, top) < 4 or right >= field.shape[1] - 4 or bottom >= field.shape[0] - 4:
            continue
        vertical = dy > dx
        bounds = (top, left, bottom, right) if vertical else (left, top, right, bottom)
        view, outline = (field.T, dark.T) if vertical else (field, dark)
        measured = [_profile(view, bounds, reverse, np) for reverse in (False, True)]
        choices = [item for item in measured if item is not None]
        if len(choices) != 1:
            continue
        axis, lower, upper, cross, shaft, taper = choices[0]
        sign = int(np.sign(axis[-1] - axis[0]))
        # Independently observe dark rims on both sides, including the head.
        offsets = np.arange(1, 4)[:, None]
        samples = np.arange(2, len(axis) - 2)
        low_rim = outline[lower[samples] - offsets, axis[samples]]
        high_rim = outline[upper[samples] + offsets, axis[samples]]
        if min(np.any(low_rim, axis=0).mean(), np.any(high_rim, axis=0).mean()) < .90:
            continue
        tail = _contact(outline, painted.T if vertical else painted, axis[0], cross, -sign, leaves, 4,
                        vertical, np, broad=True)
        tip = _contact(outline, outline, axis[-1], cross, sign, leaves, 16, vertical, np)
        if tail is None or tip is None or tail[0] == tip[0]:
            continue
        colors = rgb[top:bottom+1, left:right+1][field[top:bottom+1, left:right+1]]
        fill = np.median(colors, axis=0)
        if np.max(np.quantile(abs(colors - fill), .90, axis=0)) > 8:
            continue
        pixels = rgb.transpose(1, 0, 2) if vertical else rgb
        rim_colors = np.concatenate((pixels[lower[samples] - offsets, axis[samples]][low_rim],
                                     pixels[upper[samples] + offsets, axis[samples]][high_rim]))
        metrics = {"bounds": [left, top, dx + 1, dy + 1],
                   "filled_shaft_width": round(shaft, 3), "taper_length": taper,
                   "tail_contact_pixels": int(abs(tail[2] - axis[0])),
                   "tip_outline_pixels": int(abs(tip[2] - axis[-1]))}
        yield ("vertical" if vertical else "horizontal", (tail[0], tip[0]), (tail[1], tip[1]),
               rim_colors, metrics)

