"""Measure faint painted frame rails without changing the connector ink mask."""

from .raster_record_text import _MAX_ROWS, _read_tesseract_rows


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
