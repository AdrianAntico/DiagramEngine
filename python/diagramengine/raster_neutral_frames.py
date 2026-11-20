"""Observe closed paired neutral rails around a flat interior."""

from typing import NamedTuple

from .raster_routes import _components


class _Frame(NamedTuple):
    box: tuple
    interior: tuple
    fill: tuple
    border: tuple
    fill_coverage: float
    rim_coverage: float
    separated_sides: int


def _rails(side, shade, np):
    # Independent paint and a measured lighter separating lane establish
    # a double rail. Return the earliest plausible outer rail even if the
    # pair is too close to separate on this side at raster resolution.
    outer = None
    for near in range(2):
        inner = side[near]
        if (inner <= shade - 15).mean() < .82:
            continue
        for far in range(near + 2, min(near + 5, len(side))):
            beyond = side[far]
            coverage = float((beyond <= shade - 15).mean())
            if coverage < .82:
                continue
            evidence = far + 1, coverage, beyond
            if outer is None:
                outer = evidence
            light = max(np.median(inner), np.median(beyond)) + 12
            if any((gap >= light).mean() >= .70 for gap in side[near+1:far]):
                return evidence, True
    return outer, False


def neutral_frames(rgb, np, runs):
    neutral = np.ptp(rgb, axis=2) <= 8
    level = rgb.max(axis=2).astype(np.int16)
    luminance = np.where(neutral, level, 255)
    corners = rgb[[0, 0, -1, -1], [0, -1, 0, -1]]
    if corners.min() < 220 or np.ptp(corners, axis=0).max() > 16:
        return
    sample = luminance[::2, ::2]
    usable = neutral[::2, ::2] & (sample >= 159) & (sample <= np.median(corners) - 24)
    counts = np.bincount(sample[usable], minlength=256)
    palette = sorted(np.flatnonzero(counts >= 30), key=lambda tone: (-counts[tone], tone))[:4]
    for shade in palette:
        # Restrict the candidate's interior to a stable neutral paint tone.
        field = neutral & (abs(luminance - shade) <= 2)
        for component in _components(runs(row) for row in field):
            left, top = min(start for _, start, _ in component), component[0][0]
            right, bottom = max(end for _, _, end in component) - 1, component[-1][0]
            width, height = right-left, bottom-top
            if not 12 <= width <= 240 or not 8 <= height <= 240:
                continue
            if max(width/height, height/width) > 7 or min(left, top) < 7:
                continue
            if right >= rgb.shape[1]-7 or bottom >= rgb.shape[0]-7:
                continue
            coverage = sum(end-start for _, start, end in component) / ((width+1) * (height+1))
            if coverage < .8:
                continue
            rows, cols = slice(top+2, bottom-1), slice(left+2, right-1)
            offsets = range(1, 7)
            sides = ([luminance[rows, left-d] for d in offsets], [luminance[rows, right+d] for d in offsets],
                     [luminance[top-d, cols] for d in offsets], [luminance[bottom+d, cols] for d in offsets])
            rails, separated = zip(*(_rails(side, shade, np) for side in sides))
            sides_proven = sum(separated)
            if sides_proven < 3 or any(rail is None for rail in rails):
                continue
            l, r, t, b = (rail[0] for rail in rails)
            x0, y0, x1, y1 = left-l, top-t, right+r, bottom+b
            if not all((luminance[y-1:y+2, x-1:x+2] <= shade-15).any()
                       for x in (x0,x1) for y in (y0,y1)):
                continue
            border = int(np.median(np.concatenate([rail[2] for rail in rails])))
            yield _Frame((x0, y0, x1, y1), (left, top, width, height), (int(shade),)*3, (border,)*3,
                         coverage, min(rail[1] for rail in rails), int(sides_proven))
