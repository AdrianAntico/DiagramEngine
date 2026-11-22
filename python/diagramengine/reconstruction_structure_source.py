"""Measure source-image structures that the first raster pass left unresolved."""

from itertools import combinations
from statistics import median

from .raster_reconstruction import _contains, _runs


_MAX_PIXELS = 2_000_000
_MAX_RAILS = 192
_MAX_PROPOSALS = 8
_MIN_CONTRAST = 12


def _contrast(rgb, axis, np):
    """Measure local cross-rail RGB differences without masking the full image."""
    channels = rgb if axis == 0 else rgb.swapaxes(0, 1)
    height, width, _ = channels.shape
    contrast = np.zeros((height, width), dtype=np.uint8)
    for side in (-3, 3):
        adjacent = channels[3 + side:height - 3 + side]
        distance = np.max(np.abs(channels[3:-3] - adjacent), axis=2)
        np.maximum(contrast[3:-3], distance, out=contrast[3:-3], casting="unsafe")
    return contrast


def _rails(contrast, np):
    length = max(48, contrast.shape[1] // 18)
    found = []
    for cross, row in enumerate(contrast):
        runs = list(_runs(row >= _MIN_CONTRAST, np))
        if not runs:
            continue
        start, stop = runs[0]
        for next_start, next_stop in (*runs[1:], (len(row) + 3, len(row) + 3)):
            if next_start - stop <= 2:
                stop = next_stop
                continue
            if stop - start >= length and np.count_nonzero(row[start:stop] >= _MIN_CONTRAST) >= .92 * (stop - start):
                found.append((cross, int(start), int(stop - 1), int(np.median(row[start:stop]))))
            start, stop = next_start, next_stop
    # Adjacent pixel responses usually observe a single physical rail.
    retained = []
    for rail in sorted(found, key=lambda item: (-item[3], -(item[2] - item[1]), item)):
        if any(abs(rail[0] - other[0]) <= 5 and
               max(abs(rail[i] - other[i]) for i in (1, 2)) <= 7 for other in retained):
            continue
        retained.append(rail)
        if len(retained) == _MAX_RAILS:
            break
    return sorted(retained)


def _bounds(region):
    x, y, width, height = region["bounds"]
    return (int(x), int(y), int(x + width), int(y + height))


def _area(box):
    return (box[2] - box[0]) * (box[3] - box[1])


def _intersection(first, second):
    width = max(0, min(first[2], second[2]) - max(first[0], second[0]))
    height = max(0, min(first[3], second[3]) - max(first[1], second[1]))
    return width * height


def _segment(contrast, position, start, stop, np, minimum=.76):
    """Retain original-rail support and reject scattered line fragments."""
    trim = max(4, min(9, (stop - start) // 16))
    sample = contrast[position, start + trim:stop - trim + 1]
    active = sample >= _MIN_CONTRAST
    coverage = float(active.mean())
    if coverage < minimum or not active[len(active) // 3:len(active) * 2 // 3].all():
        return None
    return coverage, float(np.median(sample[active]))


def _side(contrast, initial, start, stop, np, *, occlusion=False):
    candidates = range(max(3, initial - 8), min(contrast.shape[0] - 3, initial + 9))
    matches = []
    for position in candidates:
        witness = _segment(contrast, position, start, stop, np, minimum=.67 if occlusion else .76)
        if witness is not None:
            coverage, strength = witness
            matches.append((coverage * strength, -abs(position - initial), position, witness))
    if not matches:
        return None
    _, _, position, witness = max(matches)
    return position, witness


def _direct_children(box, known):
    enclosed = {identity: child for identity, child in known.items() if _contains(box, child, inset=6)}
    return [identity for identity, child in enclosed.items()
            if not any(_contains(peer, child, inset=3) for peer in enclosed.values())]


def _source_boxes(horizontal, vertical, known, should_stop, np):
    candidates = []
    for index, (upper, lower) in enumerate(combinations(_rails(horizontal, np), 2)):
        if index % 128 == 0 and should_stop():
            break
        top, upper_start, upper_stop, _ = upper
        bottom, lower_start, lower_stop, _ = lower
        if bottom - top < 60 or bottom - top > 4000:
            continue
        left, right = min(upper_start, lower_start), max(upper_stop, lower_stop)
        width = right - left
        if not 80 <= width <= 4000:
            continue
        differences = abs(upper_start - lower_start), abs(upper_stop - lower_stop)
        if min(differences) > 12 or max(differences) > min(180, .23 * width):
            continue
        box = (left, top, right, bottom)
        if sum(_contains(box, peer, inset=3) for peer in known.values()) < 2:
            continue
        # Every long wall must have an independent pixel trace. Allow a missing
        # corner stretch, but exclude a decorative line or grid without sides.
        west = _side(vertical, left, top, bottom, np, occlusion=differences[0] > 12)
        east = _side(vertical, right, top, bottom, np, occlusion=differences[1] > 12)
        if west is None or east is None:
            continue
        left, west_witness = west
        right, east_witness = east
        roof = _segment(horizontal, top, left, right, np)
        floor = _segment(horizontal, bottom, left, right, np)
        if roof is None or floor is None:
            continue
        box = (left, top, right, bottom)
        if any(
            # A second response to the existing outline is not a new object.
            (_intersection(box, peer) / (_area(box) + _area(peer) - _intersection(box, peer)) >= .83)
            or (
                _intersection(box, peer) > .06 * min(_area(box), _area(peer))
                and not _contains(box, peer, inset=3) and not _contains(peer, box, inset=3)
            )
            for peer in known.values()
        ):
            continue
        sides = (roof, east_witness, floor, west_witness)
        candidates.append((box, sides))

    chosen = []
    for box, sides in sorted(candidates, key=lambda item: (
            -sum(coverage * strength for coverage, strength in item[1]), -_area(item[0]), item[0])):
        if any(_intersection(box, peer) and not (_contains(box, peer, inset=12)
                                                or _contains(peer, box, inset=12))
               for peer, _ in chosen):
            continue
        chosen.append((box, sides))
        if len(chosen) == _MAX_PROPOSALS:
            break
    return sorted(chosen, key=lambda item: (-_area(item[0]), item[0]))


def _color(samples, np):
    return "#" + "".join(f"{int(round(channel)):02x}" for channel in np.median(samples, axis=0))


def _paint(rgb, box, np):
    left, top, right, bottom = box
    boundary = np.concatenate((rgb[top, left + 8:right - 7], rgb[bottom, left + 8:right - 7],
                               rgb[top + 8:bottom - 7, left], rgb[top + 8:bottom - 7, right]))
    interior = np.concatenate((rgb[top + 10, left + 10:right - 9], rgb[bottom - 10, left + 10:right - 9],
                               rgb[top + 10:bottom - 9, left + 10], rgb[top + 10:bottom - 9, right - 10]))
    return {"fill": _color(interior, np), "border_color": _color(boundary, np), "border_width": 1.5}


def _title(box, children, readings, rgb, np):
    left, top, right, bottom = box
    child_top = min(child[1] for child in children.values())
    title_limit = min(child_top - 3, top + 34, bottom)
    lines = {}
    for reading in readings:
        x, y, end, floor = _bounds(reading)
        if (reading.get("region") is None and left + 5 <= x < end <= right - 5
                and top + 4 <= y < floor <= title_limit and 7 <= floor - y <= 27):
            lines.setdefault(reading["line"], []).append(reading)
    if not lines:
        return "", {}, []
    ranked = sorted(lines.values(), key=lambda row: -median([word["bounds"][3] for word in row]))
    if len(ranked) > 1 and (median([word["bounds"][3] for word in ranked[0]]) <
                            1.35 * median([word["bounds"][3] for word in ranked[1]])):
        return "", {}, []
    words = sorted(ranked[0], key=lambda word: word["bounds"][0])
    if len(words) > 10:
        return "", {}, []
    height = median([word["bounds"][3] for word in words])
    text = " ".join(word["text"] for word in words)
    if not any(letter.isalpha() for letter in text) or len(text) > 90:
        return "", {}, []
    # Take the stronger text pixels from the OCR footprint and measure a
    # plausible pixel glyph size. The OCR reading remains visible evidence.
    x, y, end, floor = _bounds(words[0])
    pixels = rgb[y:floor, x:end].reshape(-1, 3)
    background = np.median(pixels, axis=0)
    changed = np.max(np.abs(pixels - background), axis=1)
    samples = pixels[changed >= max(20, np.percentile(changed, 70))]
    if len(samples) == 0:
        return "", {}, []
    return text, {"text_color": _color(samples, np), "font_size": max(8, round(height * 1.34, 1))}, words


def observe_structure(image_rgb, observations, proposal, should_stop):
    """Describe missing rectangular group hypotheses in immutable source coordinates."""
    import numpy as np

    height, width = image_rgb.shape[:2]
    known = {region["id"]: _bounds(region) for region in observations["regions"]}
    if (len(known) < 2 or len(known) > 150 or height * width > _MAX_PIXELS
            or min(height, width) < 88 or should_stop()):
        return []
    rgb = image_rgb.astype(np.int16)
    horizontal = _contrast(rgb, 0, np)
    vertical = _contrast(rgb, 1, np)
    found = _source_boxes(horizontal, vertical, known, should_stop, np)
    candidates = {}
    for (left, top, right, bottom), sides in found:
        identity = f"recovered-group-{left}-{top}-{right - left}-{bottom - top}"
        candidates[identity] = ((left, top, right, bottom), sides)
    groups = {item["id"]: known[item["id"]] for item in proposal["nodes"]
              if item["shape"] == "group" and item["id"] in known}
    groups.update({identity: box for identity, (box, _) in candidates.items()})
    regions = {**known, **groups}
    result = []
    for identity, (box, sides) in candidates.items():
        children = _direct_children(box, regions)
        if not children:
            continue
        parent = min((item for item in groups if _contains(groups[item], box, inset=3)),
                     key=lambda item: _area(groups[item]), default=None)
        left, top, right, bottom = box
        label, typography, text = _title(box, {child: regions[child] for child in children},
                                         observations["text"], rgb, np)
        rails = [
            {"side": side, "start": list(start), "end": list(end),
             "coverage": round(coverage, 4), "channel_contrast": strength}
            for side, start, end, (coverage, strength) in zip(("top", "right", "bottom", "left"),
                ((left, top), (right, top), (left, bottom), (left, top)),
                ((right, top), (right, bottom), (right, bottom), (left, bottom)), sides)
        ]
        result.append({"id": identity, "kind": "enclosure", "bounds": [left, top, right - left, bottom - top],
                       "parent": parent, "children": children, "label": label,
                       "style": {**_paint(rgb, box, np), **typography},
                       "evidence": {"method": "local_rail_enclosure", "rails": rails, "text": text}})
    return result
