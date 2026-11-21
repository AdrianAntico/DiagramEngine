"""Observe compact straight dashed shafts with independently closed hollow heads."""

from .raster_routes import _components


def _closed_head(soft, strong, center, runs, np):
    """Return the terminal glyph bounds from an enclosed triangular cavity."""
    depth = min(36, soft.shape[1] // 2)
    start, stop = max(0, center - 16), min(soft.shape[0], center + 17)
    pocket = soft[start:stop, :depth]
    row = center - start
    for cavity in _components((runs(~line) for line in pocket)):
        top, bottom = cavity[0][0], cavity[-1][0] + 1
        begin = min(a for _, a, _ in cavity)
        end = max(b for _, _, b in cavity)
        span, length = bottom - top, end - begin
        if (top == 0 or bottom == len(pocket) or not 1 <= begin <= 6 or end >= depth - 1
                or span < 2 or length < 3 or abs((top + bottom - 1) / 2 - row) > 1.8):
            continue
        pixels = sum(b - a for _, a, b in cavity)
        if not .34 <= pixels / (span * length) <= .88:
            continue
        profile = np.zeros((len(pocket), length), dtype=bool)
        for fixed, a, b in cavity:
            profile[fixed, a - begin:b - begin] = True
        widths = profile.sum(axis=0)
        if not widths.all() or (np.diff(widths) < -1).any() or widths[-1] <= widths[0]:
            continue
        outside = pocket[:, :end + 1]
        if not outside.any(axis=0).all():
            continue
        left = outside.argmax(axis=0)
        right = len(pocket) - 1 - outside[::-1].argmax(axis=0)
        # Two wings must diverge from a painted contact. The far side
        # closes across the cavity rather than ending at a second taper.
        if (abs((left[0] + right[0]) / 2 - row) > 1.5 or
                left[0] - left[-1] < 1 or right[-1] - right[0] < 1 or
                not outside[top:bottom, -1].all() or
                not strong[start + top:start + bottom, end:min(depth, end + 2)].any()):
            continue
        estimated = np.linspace((left[0], right[0]), (left[-1], right[-1]), end + 1)
        if np.abs(np.column_stack((left, right)) - estimated).max() > max(1.8, (right[-1] - left[-1]) * .23):
            continue
        # Some antialiased bases occupy a second full column. Do not count
        # its broad strokes as part of the first dash.
        cap_end = end + 1
        while cap_end < min(depth, end + 3) and pocket[top:bottom, cap_end].all():
            if pocket[:, cap_end].sum() < right[-1] - left[-1]:
                break
            cap_end += 1
        return cap_end, {
            "cavity_bounds": [begin, start + top, length, span],
            "cavity_pixels": pixels,
        }
    return None


def _dash_body(soft, strong, center, head_length, shaft_width, runs, np):
    row = soft[center, head_length:]
    intervals = []
    flecks = 0
    for begin, end in runs(row):
        begin, end = int(begin), int(end)
        if end - begin == 1 and 0 < begin and end < len(row) and not strong[center, head_length + begin]:
            flecks += 1
        else:
            intervals.append((begin, end))
    if flecks > 2 or len(intervals) < 4 or intervals[0][0] != 0 or intervals[-1][1] != len(row):
        return None
    widths = np.diff(np.array(intervals), axis=1).ravel()
    gaps = np.diff(np.array(intervals).ravel())[1::2]
    length, gap = float(np.median(widths[1:-1])), float(np.median(gaps))
    if (not max(3, shaft_width + 1) <= length <= 48 or not 2 <= gap <= 30 or
            np.abs(widths[1:-1] - length).max() > 2 or np.abs(gaps - gap).max() > 1.5 or
            min(widths[0], widths[-1]) < 2 or max(widths[0], widths[-1]) > length + 2):
        return None
    if any(strong[center, head_length + a:head_length + b].sum() < 2 for a, b in intervals):
        return None
    # Accept nearby lettering when it stays on one side. Reject crossings
    # and long uninterrupted branches from either edge of the shaft.
    clearance = (shaft_width + 1) // 2 + 1
    radius = clearance + 4
    if center < radius or center + radius >= len(strong):
        return None
    left = strong[center - radius:center - clearance + 1, head_length:]
    right = strong[center + clearance:center + radius + 1, head_length:]
    if (left.any(axis=0) & right.any(axis=0)).any():
        return None
    for side in (strong[center - radius:center + 1, head_length:],
                 strong[center:center + radius + 1, head_length:]):
        if side.all(axis=0).any():
            return None
    return [(head_length + a, head_length + b) for a, b in intervals]


def hollow_dashed_routes(mask, pixels, contacts, np, runs):
    """Yield distinct axis contacts, paint samples and a head/dash receipt."""
    if not 27 <= mask.shape[1] <= 600 or len(mask) < 15 or not contacts.any():
        return
    # A low-resolution light field keeps antialiased outlines as unaltered
    # pixels with an explicit fixed threshold. Strong tip and body evidence
    # must also pass the ordinary ink threshold.
    if np.percentile(pixels, 75) < 230:
        return
    soft = mask | (pixels.max(axis=2) <= 222)
    for first, last in runs(contacts):
        shaft_width = int(last - first)
        if shaft_width > 5:
            continue
        center = int((first + last - 1) // 2)
        fits = []
        if not .20 <= mask[center].mean() <= .92:
            continue
        for reverse in (False, True):
            strong = mask[:, ::-1] if reverse else mask
            backing = soft[:, ::-1] if reverse else soft
            head = _closed_head(backing, strong, center, runs, np)
            if head is not None:
                head_length, cavity = head
                intervals = _dash_body(backing, strong, center, head_length, shaft_width, runs, np)
                if intervals:
                    fits.append((reverse, head_length, cavity, intervals))
        if len(fits) != 1:
            continue
        reverse, head_length, cavity, intervals = fits[0]
        values = pixels[:, ::-1] if reverse else pixels
        strong = mask[:, ::-1] if reverse else mask
        samples = np.concatenate([values[center, a:b][strong[center, a:b]] for a, b in intervals])
        color = np.median(samples, axis=0)
        # Compare chromatic direction from a light field, allowing antialias
        # coverage to differ between the thin shaft and the enclosing head.
        head_ink = values[center, 0]
        head_chroma, shaft_chroma = 255 - head_ink.astype(float), 255 - color
        if head_chroma @ shaft_chroma < .96 * np.linalg.norm(head_chroma) * np.linalg.norm(shaft_chroma):
            continue
        if np.abs(samples - color).max() > 52:
            continue
        width = mask.shape[1]
        if reverse:
            intervals = [(width - b, width - a) for a, b in reversed(intervals)]
        yield center, shaft_width, reverse, head_length, cavity, intervals, samples
