"""Measure faint painted frame rails without changing the connector ink mask."""

from .raster_record_text import _MAX_ROWS, _read_tesseract_rows


def _peer_wall(mask, edge, top, bottom, np):
    """Find a supported rail alongside the measured horizontal span."""
    first = max(0, edge - 4)
    last = min(mask.shape[1], edge + 5)
    columns = mask[top + 6:bottom - 5, first:last]
    support = columns.mean(axis=0)
    best = max(range(len(support)), key=lambda i: (support[i], -abs(first + i - edge)))
    return first + best if support[best] >= .76 else None


def _visible_roof(roof, expected, np):
    candidates = [i for i in range(len(roof) - 2) if roof[i:i + 3].any(axis=0).mean() >= .85]
    if candidates:
        best = max(candidates, key=lambda i: (roof[i:i + 3].mean(), -abs(i - expected)))
        return best + int(np.argmax(roof[best:best + 3].mean(axis=1))), False
    # A shallow occlusion can divide the top paint into two disjoint rails
    # within a small band. Require substantial evidence from both fragments.
    steps = []
    for i in range(len(roof) - 4):
        first, last = roof[i], roof[i + 4]
        if min(first.mean(), last.mean()) < .30 or (first & last).mean() > .15:
            continue
        coverage = roof[i:i + 5].any(axis=0).mean()
        if coverage >= .94:
            steps.append((coverage, -abs(i - expected), i))
    return (max(steps)[2], True) if steps else None


def aligned_card_frames(mask, peers, known, np, runs, contains, overlap):
    """Recover faint rectangular tiles with independent evidence on four rails."""
    if len(known) > 150:
        return {}
    by_bottom = {}
    for left, top, right, bottom in peers:
        width, height = right - left, bottom - top
        if 43 <= width <= 240 and 30 <= height <= 130:
            by_bottom.setdefault(bottom, []).append((left, width, height))
    frames = {}
    for baseline, candidates in by_bottom.items():
        # Measure a row from its segmented bottom rails. A single long line
        # spanning the row cannot manufacture individually bounded cards.
        for y in range(max(15, baseline - 2), min(mask.shape[0] - 2, baseline + 3)):
            rims = list(runs(mask[y]))
            if len(rims) < 4:
                continue
            batch = {}
            for start, end in rims:
                start, end = int(start), int(end)
                width = end - start
                peer = min(candidates, key=lambda item: abs(width - item[1]))
                left_peer, peer_width, height = peer
                if not (.73 * peer_width <= width <= 1.22 * peer_width and
                        abs(start - left_peer) <= 9 * peer_width):
                    continue
                expected = y - height
                low, high = max(2, expected - 8), min(y - 24, expected + 9)
                if high <= low or mask[y - 1:y + 2, start:end].sum() < 1.50 * width:
                    continue
                roof = mask[low:high, start + 3:end - 3]
                top_evidence = _visible_roof(roof, expected - low, np)
                if top_evidence is None:
                    continue
                top_offset, two_level_roof = top_evidence
                top = low + top_offset
                left = _peer_wall(mask, start, top, y, np)
                right = _peer_wall(mask, end - 1, top, y, np)
                if left is None or right is None or right - left < 36:
                    continue
                # Reject an open tile whose horizontal rails are unrelated to
                # either side. The corner itself may be rounded or softly lit.
                if mask[top + 2:y - 1, left + 6:right - 5].mean() > .25:
                    continue
                box = (left, top, right, y)
                if any(overlap(box, existing) and not contains(existing, box, inset=5)
                       for existing in (*known, *frames, *batch)):
                    continue
                batch[box] = two_level_roof
            if len(batch) >= 2:
                frames.update(batch)
    return frames


def chromatic_frames(rgb, luminance, known, np, rectangles, contains):
    """Recover closed, uniformly colored frames around confirmed nodes."""
    if len(known) < 2 or luminance.size > 4_000_000:
        return []
    stroke = (luminance >= 145) & (np.ptp(rgb, axis=2) >= 30)
    if not stroke.any():
        return []
    try:
        candidates = rectangles(stroke, np)
    except ValueError:
        return []
    result = []
    for candidate in candidates:
        if sum(contains(candidate, box) for box in known) < 2:
            continue
        if any(max(abs(a - b) for a, b in zip(candidate, box)) <= 3 for box in (*known, *result)):
            continue
        left, top, right, bottom = candidate
        strips = ((rgb[top, left + 3:right - 2], stroke[top, left + 3:right - 2]),
                  (rgb[bottom, left + 3:right - 2], stroke[bottom, left + 3:right - 2]),
                  (rgb[top + 3:bottom - 2, left], stroke[top + 3:bottom - 2, left]),
                  (rgb[top + 3:bottom - 2, right], stroke[top + 3:bottom - 2, right]))
        if any(mask.mean() < .85 for _, mask in strips):
            continue
        colors = np.array([np.median(values[mask], axis=0) for values, mask in strips])
        hues = colors - colors.mean(axis=1)[:, None]
        lengths = np.linalg.norm(hues, axis=1)
        if np.min(lengths) < 16:
            continue
        hue = hues / lengths[:, None]
        if np.min(hue @ hue.T) >= .94:
            result.append(candidate)
    return result if len(known) + len(result) <= 250 else []

def read_frame_titles(image, frames, boxes, nodes, np):
    """Keep page OCR as evidence until a measured title crop has a strong reading."""
    if not frames:
        return {}
    from PIL import Image

    frame_set = set(frames)
    candidates = []
    for node, box in zip(nodes, boxes):
        if box not in frame_set or node["shape"] != "group":
            continue
        left, top, right, bottom = box
        data = np.asarray(image.crop((left + 4, top + 3, right - 3, min(bottom, top + 27))).convert("L"))
        ys, xs = np.where(data < 150)
        title = {"status": "unresolved", "page_text": node["label"]}
        node["label"] = ""
        node["uncertainty"] = "Review the title of this group defined by measured chromatic rails."
        crop = None
        if len(ys) and 4 <= (height := int(np.ptp(ys)) + 1) <= 20 and np.ptp(xs) >= 4:
            x, y = int(xs.min()), int(ys.min())
            width = int(np.ptp(xs)) + 1
            title["bounds"] = [left + 4 + x, top + 3 + y, width, height]
            crop = Image.fromarray(data[max(0, y - 2):y + height + 2, max(0, x - 2):x + width + 2])
        candidates.append((node, title, crop))
    measurable = [candidate for candidate in candidates if candidate[2] is not None][:_MAX_ROWS]
    readings = _read_tesseract_rows([crop for _, _, crop in measurable])
    if readings is not None:
        for (node, title, _), (value, confidence) in zip(measurable, readings):
            if value:
                title["crop_text"] = value
                title["confidence"] = confidence
                if confidence >= 85:
                    title["status"] = "review"
                    node["label"] = value
    return {node["id"]: title for node, title, _ in candidates}
