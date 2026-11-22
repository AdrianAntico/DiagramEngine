"""Author independent raster qualification cases without DiagramEngine."""

import argparse
from hashlib import sha256
import json
from math import hypot
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def node(identity, label, bounds, shape="rectangle", parent=None):
    return {"id": identity, "label": label, "bounds": list(bounds), "shape": shape, "parent": parent}


class Sheet:
    def __init__(self, size, paper, ink, fonts):
        self.size = size
        self.image = Image.new("RGB", tuple(2 * value for value in size), paper)
        self.draw = ImageDraw.Draw(self.image)
        self.paper = paper
        self.ink = ink
        self.fonts = fonts
        self.nodes = []
        self.links = []
        self.captions = []

    @staticmethod
    def magnify(values):
        return tuple(round(2 * value) for value in values)

    def line(self, points, color, width=1.5):
        self.draw.line([self.magnify(point) for point in points], fill=color, width=round(2 * width), joint="curve")

    def text(self, location, contents, *, size=15, face="regular", anchor="lt", color=None):
        self.draw.text(self.magnify(location), contents, fill=color or self.ink,
                       font=ImageFont.truetype(self.fonts[face], 2 * size), anchor=anchor)

    def box(self, item, fill, outline, *, radius=0, width=1.5):
        bounds = self.magnify(item["bounds"])
        amount = round(2 * width)
        shape = item["shape"]
        if shape == "ellipse":
            self.draw.ellipse(bounds, fill=fill, outline=outline, width=amount)
        elif shape == "diamond":
            x, y, right, bottom = bounds
            self.draw.polygon([((x+right)//2, y), (right, (y+bottom)//2),
                               ((x+right)//2, bottom), (x, (y+bottom)//2)],
                              fill=fill, outline=outline, width=amount)
        elif radius:
            self.draw.rounded_rectangle(bounds, 2 * radius, fill=fill, outline=outline, width=amount)
        else:
            self.draw.rectangle(bounds, fill=fill, outline=outline, width=amount)

    def block(self, item, fill, outline, *, radius=0, rows=()):
        self.nodes.append(item)
        self.box(item, fill, outline, radius=radius)
        left, top, right, bottom = item["bounds"]
        if item["shape"] == "group":
            self.text((left+10, top+9), item["label"], size=14, face="bold")
        elif rows:
            self.text((left+11, top+8), item["label"], size=14, face="bold")
            self.line([(left+2, top+31), (right-2, top+31)], outline, 1)
            for index, value in enumerate(rows):
                self.text((left+11, top+39+17*index), value, size=11, face="mono")
        elif item["label"]:
            self.text(((left+right)/2, (top+bottom)/2), item["label"], anchor="mm")

    def connector(self, source, target, points, color, *, width=1.8, head="solid", caption=None):
        self.links.append([source, target, "directed"])
        self.line(points, color, width)
        x0, y0 = points[-2]
        x, y = points[-1]
        length = hypot(x-x0, y-y0)
        dx, dy = (x-x0)/length, (y-y0)/length
        left = x-9*dx+4*dy, y-9*dy-4*dx
        right = x-9*dx-4*dy, y-9*dy+4*dx
        vertices = [left, (x, y), right]
        if head == "open":
            self.line(vertices, color, width)
        else:
            self.draw.polygon([self.magnify(vertex) for vertex in vertices], fill=color)
        if caption:
            location, words = caption
            self.captions.append([source, target, "directed", words])
            self.text(location, words, size=12, color=color)

    def write(self, name, directory, *, notes):
        output = directory / f"{name}.png"
        self.image.resize(self.size, Image.Resampling.LANCZOS).save(output)
        return {
            "name": name,
            "image": output.name,
            "sha256": sha256(output.read_bytes()).hexdigest(),
            "scope": "Independent structural holdout, raster pixels only",
            "annotation_notes": notes,
            "truth": {"nodes": self.nodes, "grouping_annotated": True, "relationships": self.links,
                      "connector_captions": self.captions},
        }


def resilience(fonts, output):
    sheet = Sheet((938, 614), "#edf2f5", "#1b3543", fonts)
    sheet.text((22, 12), "Harbor network resilience", size=24, face="bold")
    sheet.text((703, 19), "CONTROL SYSTEMS / A-12", size=13, face="mono", color="#445c68")
    signed, replicated = "#465f8b", "#52828c"
    for identity, label, bounds, parent, fill, outline in [
        ("site", "Operations campus", (20, 48, 916, 593), None, "#f7f8fa", "#7a8e99"),
        ("land", "Land-side network", (55, 98, 872, 352), "site", "#f0f5f8", "#a3b1bd"),
        ("boundary", "Security boundary", (399, 147, 837, 323), "land", "#e7f2f4", "#73a3a8"),
        ("archive", "Continuity systems", (55, 390, 872, 555), "site", "#f4f0f5", "#a998ac"),
    ]:
        sheet.block(node(identity, label, bounds, "group", parent), fill, outline)
    for source, target, points, color, head in [
        ("radar", "gateway", [(216, 192), (244, 192)], signed, "open"),
        ("gateway", "assurance", [(364, 192), (435, 192)], signed, "solid"),
        ("assurance", "bus", [(563, 192), (656, 192)], signed, "open"),
        ("bus", "console", [(728, 216), (728, 251)], replicated, "solid"),
        ("bus", "mirror", [(786, 192), (816, 192), (816, 462), (767, 462)], replicated, "open"),
        ("assurance", "ledger", [(493, 216), (493, 438)], signed, "solid"),
        ("gateway", "dispatcher", [(306, 216), (306, 319), (221, 319), (221, 438)], signed, "open"),
        ("dispatcher", "ledger", [(251, 462), (401, 462)], signed, "solid"),
        ("ledger", "mirror", [(550, 462), (640, 462)], replicated, "solid"),
        ("radar", "console", [(159, 216), (159, 287), (656, 287)], replicated, "solid"),
    ]:
        sheet.connector(source, target, points, color, head=head)
    for identity, label, bounds, parent in [
        ("radar", "Radar feed", (103, 169, 216, 216), "land"),
        ("gateway", "Gateway", (244, 169, 364, 216), "land"),
        ("assurance", "Verifier", (435, 169, 563, 216), "boundary"),
        ("bus", "Secure relay", (656, 169, 786, 216), "boundary"),
        ("console", "Control room", (656, 251, 786, 308), "boundary"),
        ("dispatcher", "Dispatch service", (103, 438, 251, 486), "archive"),
        ("ledger", "Audit ledger", (401, 438, 550, 486), "archive"),
        ("mirror", "Recovery replica", (640, 438, 767, 486), "archive"),
    ]:
        sheet.block(node(identity, label, bounds, parent=parent), "#fffefe", "#5f7990")
    sheet.line([(658, 525), (805, 525)], "#adbac4", 1)
    sheet.text((662, 530), "Local failover path", size=11, color="#566c78")
    return sheet.write("harbor-resilience", output, notes=[
        "The canvas heading and failover key are editorial labels outside the native node truth.",
        "All four enclosure headings are measured. Crossing strokes and an enclosure wall do not create attachments.",
    ])


def batch_review(fonts, output):
    sheet = Sheet((980, 565), "#fffdfa", "#3a2e36", fonts)
    sheet.text((28, 17), "Batch release control", size=25, face="bold")
    sheet.text((29, 51), "Review state and response paths", size=13, color="#715e6a")
    forward, reject, audit = "#593a69", "#97623a", "#4b7581"
    for source, target, points, color, head, caption in [
        ("ready", "check", [(147, 200), (205, 200)], forward, "solid", None),
        ("check", "decision", [(351, 200), (434, 200)], forward, "solid", None),
        ("decision", "approved", [(576, 200), (658, 200)], forward, "solid", ((592, 179), "pass")),
        ("approved", "released", [(797, 200), (858, 200)], forward, "solid", None),
        ("decision", "rework", [(505, 248), (505, 333), (445, 333)], reject, "open", ((512, 294), "rework")),
        ("rework", "check", [(283, 333), (258, 333), (258, 228)], reject, "solid", None),
        ("approved", "audit", [(731, 228), (731, 432), (670, 432)], audit, "open", None),
        ("audit", "approved", [(670, 462), (775, 462), (775, 228)], audit, "open", ((779, 389), "verified")),
        ("check", "on-hold", [(320, 228), (320, 281), (859, 281), (859, 327)], reject, "solid", ((335, 263), "test unavailable")),
        ("rework", "audit", [(369, 367), (369, 451), (526, 451)], audit, "solid", None),
        ("on-hold", "audit", [(798, 357), (609, 357), (609, 415)], audit, "open", ((642, 338), "record exception")),
    ]:
        sheet.connector(source, target, points, color, head=head, caption=caption)
    for identity, label, bounds, shape in [
        ("ready", "Ready", (29, 173, 147, 227), "ellipse"),
        ("check", "Run checks", (205, 172, 351, 228), "roundrect"),
        ("decision", "Quality gate", (434, 152, 576, 248), "diamond"),
        ("approved", "Approve lot", (658, 172, 797, 228), "roundrect"),
        ("released", "Released", (858, 173, 947, 227), "ellipse"),
        ("rework", "Correct variance", (283, 303, 445, 367), "roundrect"),
        ("on-hold", "Hold lot", (798, 327, 935, 390), "roundrect"),
        ("audit", "Log decision", (526, 415, 670, 485), "roundrect"),
    ]:
        sheet.block(node(identity, label, bounds, shape), "#fbf4f8", "#79536f",
                    radius=12 if shape == "roundrect" else 0)
    sheet.line([(28, 507), (950, 507)], "#d5caca", 1)
    sheet.text((28, 520), "Solid arrow: state transition     Open arrow: review feedback",
               size=12, color="#715e6a")
    return sheet.write("batch-release-states", output, notes=[
        "The two approval/log edges are distinct directed relationships, with separately authored routes.",
        "No painted crossing acts as a junction. Connector captions travel with the edges.",
    ])


def schema(fonts, output):
    sheet = Sheet((858, 585), "#e7eaeb", "#2f3436", fonts)
    sheet.text((26, 19), "Specimen inventory lineage", size=22, face="bold")
    sheet.text((27, 53), "TABLE MAP / LABORATORY OPERATIONS", size=12, face="mono")
    ink = "#565f65"
    for source, target, points in [
        ("facility", "freezer", [(225, 151), (330, 151)]),
        ("freezer", "vial", [(520, 151), (639, 151)]),
        ("patient", "aliquot", [(225, 358), (330, 358)]),
        ("vial", "aliquot", [(737, 210), (737, 252), (422, 252), (422, 308)]),
        ("aliquot", "result", [(520, 358), (639, 358)]),
        ("facility", "result", [(124, 210), (124, 298), (680, 298), (680, 308)]),
    ]:
        sheet.connector(source, target, points, ink, width=1.4, head="open")
    for identity, label, bounds, rows in [
        ("facility", "Facility", (29, 102, 225, 210), ("PK  facility_id", "    region_code", "    time_zone")),
        ("freezer", "Freezer", (330, 102, 520, 210), ("PK  freezer_id", "FK  facility_id", "    temperature_c")),
        ("vial", "Vial", (639, 102, 811, 210), ("PK  vial_barcode", "FK  freezer_id", "    stored_at")),
        ("patient", "Subject", (29, 308, 225, 417), ("PK  subject_key", "    cohort_id", "    consent_version")),
        ("aliquot", "Aliquot", (330, 308, 520, 417), ("PK  aliquot_id", "FK  vial_barcode", "FK  subject_key")),
        ("result", "Assay result", (639, 308, 811, 417), ("PK  result_id", "FK  aliquot_id", "FK  facility_id")),
    ]:
        sheet.block(node(identity, label, bounds), "#f0f2f2", ink, rows=rows)
    for point in [(33, 466), (35, 488), (31, 509)]:
        x, y = point
        sheet.line([(x, y), (x+5, y+4), (x+11, y-3)], "#6a777a", 1)
    for y, text in zip((460, 482, 503), ("Facility identities are immutable",
                                        "An aliquot belongs to one vial",
                                        "Assay measurements use a separate record")):
        sheet.text((52, y), text, size=14)
    # A digital scan surrogate retains the surveyed pixel frame while varying
    # local paper tone. No handwritten or photographed materials are implied.
    sheet.image = sheet.image.resize(sheet.size, Image.Resampling.LANCZOS)
    texture = Image.new("L", sheet.size)
    width, height = sheet.size
    texture.putdata([max(0, round(18-17*y/height-9*x/width+(23*x+31*y) % 7))
                     for y in range(height) for x in range(width)])
    shade = Image.new("RGB", sheet.size, "#374745")
    sheet.image.paste(shade, mask=texture)
    return sheet.write("specimen-inventory-scan", output, notes=[
        "A generated scan surrogate with a deterministic paper tone field, distinct from a measured scan.",
        "Table perimeter and heading are one object. Interior rows and header rules are content.",
    ])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("fonts", type=Path, help="Directory containing Segoe UI and Consolas")
    args = parser.parse_args()
    args.output.mkdir(exist_ok=False)
    fonts = {role: str(args.fonts / name) for role, name in
             {"regular": "segoeui.ttf", "bold": "segoeuib.ttf", "mono": "consola.ttf"}.items()}
    cases = [case(fonts, args.output) for case in (resilience, batch_review, schema)]
    (args.output / "structural-cases.json").write_text(json.dumps(cases, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
