"""Measure small filled arrowheads in a known terminal tangent frame."""


def terminal_shape(widths, centers, counts, shaft, np):
    """Classify a pair of diverging, roughly symmetric terminal wings."""
    limit = min(32, len(widths))
    peak = int(np.argmax(widths[:limit]))
    span = widths[peak]
    if peak < 3 or peak >= limit - 1 or span < shaft + 3.5:
        return None
    if widths[0] > max(shaft + 1.0, .65 * span):
        return None
    fitted = np.linspace(widths[0], span, peak + 1)
    if np.quantile(np.abs(widths[:peak + 1] - fitted), .9) > max(1.8, .18 * span):
        return None
    line = np.linspace(centers[0], centers[peak], peak + 1)
    if np.max(np.abs(centers[:peak + 1] - line)) > max(1.75, .15 * span):
        return None
    fall = widths[peak + 1:min(len(widths), peak + 2 + max(2, peak // 4))]
    if len(fall) == 0 or fall.min() > .55 * span:
        return None
    sample = slice(max(2, peak // 2), peak + 1)
    density = counts / widths
    if np.quantile(density[sample], .2) >= .64:
        return "filled_triangle", peak
    if np.median(density[sample]) <= .67:
        broad_base = widths[max(2, peak - 1):peak + 2] >= .75 * span
        base_paint = density[max(2, peak - 1):peak + 2][broad_base]
        return ("hollow_triangle" if base_paint.max() >= .78 else "open_v"), peak
    late = slice(max(3, round(peak * .75)), peak + 1)
    early = slice(max(2, peak // 4), max(3, peak // 2))
    if np.median(density[early]) >= .82 and np.median(density[late]) <= .54:
        return "notched_arrow", peak
    return None


def small_painted_head(mask, pixels, np):
    """Measure a tip on a known narrow shaft at two anti-alias thresholds."""
    if mask.shape != (15, 19) or mask.sum(axis=0).max() < 3:
        return None
    colors = pixels.astype(np.float32)
    shoulders = np.concatenate((colors[:2, 2:], colors[-2:, 2:]), axis=0)
    background = np.median(shoulders, axis=(0, 1))
    if np.abs(shoulders - background).max() > 28:
        return None
    paint = colors[5:10, 13:][mask[5:10, 13:]]
    if len(paint) < 6:
        return None
    foreground = np.median(paint, axis=0)
    vector = foreground - background
    strength = vector @ vector
    if strength < 52 ** 2:
        return None
    delta = colors - background
    opacity = delta @ vector / strength
    ink = np.abs(delta - opacity[..., None] * vector).max(axis=2) <= 18
    checks = []
    for threshold in (.66, .77):
        profile = mask & ink & (opacity >= threshold)
        counts = profile.sum(axis=0)
        if not counts.all():
            return None
        top = profile.argmax(axis=0)
        bottom = profile.shape[0] - 1 - profile[::-1].argmax(axis=0)
        widths, centers = bottom - top + 1, (top + bottom) * .5
        shaft = float(np.median(widths[13:]))
        if (not 1 <= shaft <= 3 or np.abs(centers - 7).max() > 1.5 or
                (widths[13:] > shaft + 1).any()):
            return None
        head = terminal_shape(widths, centers, counts, shaft, np)
        if head is None or head[0] not in ("filled_triangle", "open_v") or not 3 <= head[1] <= 10:
            return None
        checks.append(head)
    (first, a), (last, b) = checks
    return (last, b + 1) if first == last and abs(a - b) <= 1 else None


def small_filled_head(mask, pixels, row, np):
    """Return the head length when both ink thresholds confirm the taper."""
    if mask.shape[1] < 19 or not 7 <= row < mask.shape[0] - 7:
        return 0
    # The terminal points toward column zero. The sample excludes the wall
    # itself, and measures stroke paint and nearby background from its stem.
    rows = slice(row - 7, row + 8)
    crop = mask[rows, :19]
    if crop.sum(axis=0).max() < 5:
        return 0
    colors = pixels[rows, :19].astype(np.float32)
    shoulders = np.concatenate((colors[:2], colors[-2:]), axis=0)
    background = np.median(shoulders, axis=(0, 1))
    if np.abs(shoulders - background).max() > 28:
        return 0
    stem = crop[5:10, 13:19]
    paint = colors[5:10, 13:19][stem]
    if len(paint) < 6:
        return 0
    foreground = np.median(paint, axis=0)
    contrast = foreground - background
    strength = contrast @ contrast
    if strength < 52 ** 2:
        return 0
    delta = colors - background
    opacity = delta @ contrast / strength
    same_paint = np.abs(delta - opacity[..., None] * contrast).max(axis=2) <= 18
    if (crop & ~same_paint).any():
        return 0
    checks = []
    for threshold in (.52, .78):
        length = _taper(crop & same_paint & (opacity >= threshold), np)
        if not length:
            return 0
        checks.append(length)
    return checks[1] if abs(checks[0] - checks[1]) <= 1 else 0


def _taper(mask, np):
    widths = mask.sum(axis=0)
    if not widths.all():
        return 0
    upper = mask.argmax(axis=0)
    lower = mask.shape[0] - 1 - mask[::-1].argmax(axis=0)
    if (lower - upper + 1 != widths).any():
        return 0  # An open V or cavity is not a filled head.
    centers = (upper + lower) / 2
    shaft = float(np.median(widths[13:]))
    center = float(np.median(centers[13:]))
    span = widths.max()
    peaks = np.flatnonzero(widths == span)
    base = int(peaks[-1])
    if (not 1 <= shaft <= 3 or abs(center - 7) > 1 or not 4 <= base <= 10 or
            not shaft + 4 <= span <= 11 or widths[0] > shaft + 1 or
            (np.abs(centers - center) > 1.25).any()):
        return 0
    if ((widths[base + 1:] > shaft + 1).any() or (widths[base + 1:] < shaft - 1).any() or
            span - widths[base + 1] <= np.diff(widths[:base + 1]).max()):
        return 0  # A shoulder must return abruptly to the measured stem.
    progression = np.diff(widths[:base + 1])
    if ((progression < -1).any() or np.count_nonzero(progression > 0) < 2 or
            np.abs(widths[:base + 1] - np.linspace(widths[0], span, base + 1)).max() > 2.25):
        return 0
    return base + 1
