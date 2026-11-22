"""Measure small filled arrowheads in a known terminal tangent frame."""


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
