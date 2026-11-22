"""Reproduce two frozen, independently drawn raster witnesses.

The renderer under test never sees this drawing source or its edge list.
Use the committed PNGs for matched comparisons across Python/font versions.
"""
from hashlib import sha256
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def _node(identity, label, bounds, *, parent=None, shape="rectangle"):
    return {"id": identity, "label": label, "bounds": list(bounds), "shape": shape, "parent": parent}


def _draw(name, size, nodes, routes, details, palette, font_path, destination):
    background, paper, outline, ink, stroke, faint, decoration = palette
    image = Image.new("RGB", size, background)
    brush = ImageDraw.Draw(image)

    def font(size):
        return ImageFont.truetype(font_path, size)

    def group(node):
        x, y, _, _ = node["bounds"]
        brush.rounded_rectangle(node["bounds"], radius=13, fill=paper, outline=outline, width=2)
        brush.text((x + 12, y + 6), node["label"], fill=ink, font=font(15))

    for node in nodes:
        if node["shape"] == "group":
            group(node)
    for points in details:
        brush.line(points, fill=decoration, width=2)

    for source, target, points, head, tone, width in routes:
        color = faint if tone == "faint" else stroke
        points = [tuple(point) for point in points]
        brush.line(points, fill=color, width=width, joint="curve")
        tail_x, tail_y = points[-2]
        tip_x, tip_y = points[-1]
        dx, dy = tip_x - tail_x, tip_y - tail_y
        length = (dx * dx + dy * dy) ** .5
        vx, vy = dx / length, dy / length
        foot_x, foot_y = tip_x - 8 * vx, tip_y - 8 * vy
        left = (round(foot_x + 4 * vy), round(foot_y - 4 * vx))
        right = (round(foot_x - 4 * vy), round(foot_y + 4 * vx))
        if head == "open":
            brush.line([left, points[-1], right], fill=color, width=width)
        else:
            brush.polygon([left, points[-1], right], fill=color)

    for node in nodes:
        if node["shape"] != "group":
            x0, y0, x1, y1 = node["bounds"]
            paint = {"ellipse": brush.ellipse}.get(node["shape"], brush.rectangle)
            paint(node["bounds"], fill=background, outline=outline, width=2)
            brush.text(((x0 + x1) / 2, (y0 + y1) / 2), node["label"], fill=ink,
                       font=font(16), anchor="mm")

    path = destination / (name + ".png")
    image.save(path)
    return {
        "name": name, "image": path.name, "sha256": sha256(path.read_bytes()).hexdigest(),
        "scope": "Independently authored for this benchmark and frozen before candidate evaluation",
        "truth": {"nodes": nodes, "grouping_annotated": True,
                  "relationships": [[source, target, "directed"] for source, target, *_ in routes]},
    }


def telemetry(font_path, destination):
    nodes = [
        _node("field", "Field systems", (35, 25, 865, 313), shape="group"),
        _node("plant", "Plant network", (521, 62, 754, 284), parent="field", shape="group"),
        _node("desk", "Operations", (35, 369, 865, 592), shape="group"),
        _node("sensor", "Sensor", (74, 105, 204, 159), parent="field"),
        _node("spool", "Spool", (337, 104, 468, 159), parent="field"),
        _node("broker", "Broker", (552, 112, 719, 165), parent="plant"),
        _node("cache", "Cache", (557, 211, 718, 263), parent="plant"),
        _node("notice", "Notice", (71, 237, 209, 289), parent="field"),
        _node("control", "Control", (76, 454, 207, 507), parent="desk"),
        _node("audit", "Event log", (324, 454, 489, 507), parent="desk"),
        _node("review", "Review", (687, 454, 825, 507), parent="desk"),
    ]
    routes = [
        ("sensor", "spool", [(204, 132), (336, 132)], "filled", "strong", 2),
        ("spool", "broker", [(468, 134), (512, 134), (512, 147), (551, 147)], "open", "strong", 2),
        ("broker", "cache", [(635, 165), (635, 210)], "filled", "strong", 2),
        ("sensor", "notice", [(138, 159), (138, 236)], "open", "faint", 2),
        ("notice", "review", [(209, 261), (260, 261), (260, 432), (756, 432), (756, 453)], "filled", "strong", 2),
        ("cache", "control", [(629, 263), (629, 344), (149, 344), (149, 453)], "open", "strong", 2),
        ("spool", "audit", [(402, 159), (402, 453)], "filled", "faint", 2),
        ("audit", "review", [(489, 481), (686, 481)], "open", "strong", 2),
    ]
    return _draw("telemetry-survey", (900, 625), nodes, routes, [[(65, 542), (836, 542)], [(774, 105), (774, 281)]],
                 ("#0c1924", "#14283b", "#6499ab", "#eef6fa", "#81d5e1", "#527d8b", "#406875"),
                 font_path, destination)


def specimen(font_path, destination):
    nodes = [
        _node("sample", "Specimen", (33, 137, 163, 196), shape="ellipse"),
        _node("quantify", "Quantify", (226, 137, 373, 196)),
        _node("pooled", "Pool aliquots", (421, 52, 562, 109)),
        _node("alternate", "Dilute", (412, 261, 564, 319)),
        _node("analyze", "Analyze", (642, 137, 789, 196), shape="ellipse"),
        _node("report", "Report", (638, 272, 786, 328)),
    ]
    routes = [
        ("sample", "quantify", [(163, 167), (225, 167)], "filled", "strong", 2),
        ("quantify", "pooled", [(297, 137), (297, 80), (420, 80)], "open", "strong", 2),
        ("quantify", "alternate", [(302, 196), (302, 291), (411, 291)], "filled", "faint", 2),
        ("pooled", "analyze", [(562, 80), (720, 80), (720, 136)], "open", "strong", 2),
        ("alternate", "analyze", [(564, 288), (606, 288), (606, 168), (641, 168)], "open", "faint", 2),
        ("analyze", "report", [(718, 196), (718, 271)], "filled", "strong", 2),
    ]
    return _draw("specimen-survey", (825, 364), nodes, routes, [[(37, 232), (561, 232)]],
                 ("#fcfbf7", "#f0f2f3", "#334456", "#1b2634", "#476788", "#9eacb1", "#a6aeb1"),
                 font_path, destination)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("font", type=Path)
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True)
    cases = [telemetry(str(args.font), args.output), specimen(str(args.font), args.output)]
    (args.output / "authored-cases.json").write_text(json.dumps(cases, indent=2) + "\n", encoding="utf-8")
