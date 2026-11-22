"""Regional visual measurements and durable issue identifiers for raster refinement."""

from hashlib import sha256
import json
from math import ceil, floor


def _edge_map(rgb, np):
    result = np.zeros(rgb.shape[:2], dtype=bool)
    for axis in (0, 1):
        left, right = (rgb[:-1], rgb[1:]) if axis == 0 else (rgb[:, :-1], rgb[:, 1:])
        strong = np.abs(np.subtract(left, right, dtype=np.int16)).max(axis=2) >= 24
        if axis == 0:
            result[:-1] |= strong
            result[1:] |= strong
        else:
            result[:, :-1] |= strong
            result[:, 1:] |= strong
    return result


def _within_one_pixel(mask, np):
    padded = np.pad(mask, 1)
    height, width = mask.shape
    result = np.zeros_like(mask)
    for y in range(3):
        for x in range(3):
            result |= padded[y:y + height, x:x + width]
    return result


def compare_region(reference, rendered, bounds, np):
    """Measure one padded source-coordinate crop with pixel and contour losses."""
    if bounds is None:
        return None
    x, y, width, height = bounds
    left, top = max(0, floor(x) - 8), max(0, floor(y) - 8)
    right = min(reference.shape[1], ceil(x + width) + 8)
    bottom = min(reference.shape[0], ceil(y + height) + 8)
    if right - left < 3 or bottom - top < 3 or (right - left) * (bottom - top) > 260_000:
        return None
    a, b = (pixels[top:bottom, left:right] for pixels in (reference, rendered))
    expected, actual = (_edge_map(pixels, np) for pixels in (a, b))
    expected_count, actual_count = int(expected.sum()), int(actual.sum())
    unmatched_source = int((expected & ~_within_one_pixel(actual, np)).sum())
    unmatched_render = int((actual & ~_within_one_pixel(expected, np)).sum())
    edge_loss = ((unmatched_source + unmatched_render) / (expected_count + actual_count)
                 if expected_count + actual_count else None)
    return {
        "bounds": [left, top, right - left, bottom - top],
        "pixel_error": float(np.abs(np.subtract(a, b, dtype=np.int16)).mean() / 255),
        "edge_disagreement": edge_loss,
        "source_edge_pixels": expected_count, "rendered_edge_pixels": actual_count,
    }


def action_region(action):
    evidence = action["evidence"]
    if "bounds" in evidence:
        return evidence["bounds"]
    stroke = evidence.get("stroke") or evidence.get("origin") or {}
    path = stroke.get("path")
    if path and len(path) >= 2:
        x, y = zip(*path)
        return min(x), min(y), max(x) - min(x), max(y) - min(y)
    if action["kind"] == "restore_connection":
        witnesses = evidence.get("confirmations", {})
        first = witnesses.get("nearest", {}).get("working_crop")
        second = witnesses.get("lanczos", {}).get("working_crop")
        if first is not None and first == second:
            return [first[key] for key in ("x", "y", "width", "height")]
    return None


def stable_digest(value):
    return sha256(json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False,
                             separators=(",", ":")).encode("utf-8")).hexdigest()


def issue_id(code, target, source, rendered, structural_key=None):
    if target is not None:
        witness = target
    elif structural_key is not None:
        witness = structural_key
    elif source:
        stroke = source.get("stroke")
        witness = {"source": stroke["id"]} if stroke else source
    else:
        # Render-generated IDs can change if their order changes. Use the footprint
        # for extra regions and retain topology for extra connection measurements.
        witness = {key: value for key, value in (rendered or {}).items() if key != "region"}
    return code + ":" + stable_digest(witness)[:20]


class IssueHistory:
    """Observe accepted states, keeping unresolved and resolved discrepancies."""

    def __init__(self):
        self.entries = {}

    def observe(self, ledger, iteration):
        for entry in self.entries.values():
            entry["open"] = False
        for issue in ledger:
            entry = self.entries.setdefault(issue["id"], {
                "first_seen": iteration, "attempts": [], "changes": {},
            })
            for field in ("code", "severity", "target", "confidence"):
                entry[field] = issue[field]
            entry.update(open=True, last_seen=iteration)
            if entry.get("source_evidence") is None:
                entry["source_evidence"] = issue["source_evidence"]
            entry["latest_rendered_evidence"] = issue["rendered_evidence"]

    def attempted(self, issue_ids, iteration, action, reason, accepted):
        for identity in issue_ids:
            self.entries[identity]["attempts"].append({
                "iteration": iteration, "action": action, "reason": reason, "accepted": accepted,
            })

    def changes(self, opened, closed, iteration):
        for label, identities in (("opened", opened), ("resolved", closed)):
            for identity in identities:
                self.entries[identity]["changes"][str(iteration)] = label

    def report(self):
        return [{"id": identity, **entry} for identity, entry in self.entries.items()]
