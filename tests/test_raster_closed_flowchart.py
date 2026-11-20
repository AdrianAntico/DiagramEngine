"""Outline and connection evidence for conventional raster flowchart symbols."""

import json
from importlib.util import find_spec
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine import ReconstructRaster
from diagramengine.image_review import review_image
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from diagramengine.vision import main as vision_main


INK = "#21374a"


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterClosedFlowchart(TestCase):
    def fixture(self, style="closed", mirror=False):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (560, 262), "#f8fafc")
        pen = ImageDraw.Draw(image)
        pen.rounded_rectangle((24, 72, 167, 170), radius=18, outline=INK, width=3, fill="#e1eff6")
        pen.polygon(((311, 121), (413, 52), (514, 121), (413, 190)),
                    outline=INK, width=3, fill="#fff2be")
        pen.line((167, 121, 268, 121), fill=INK, width=3)
        if style == "closed":
            pen.polygon(((268, 100), (311, 121), (268, 142)), outline=INK, width=3)
        elif style == "open":
            pen.line(((268, 100), (311, 121), (274, 139)), fill=INK, width=3)
            pen.line((268, 100, 268, 142), fill=INK, width=3)
        elif style == "separated":
            pen.polygon(((268, 100), (303, 121), (268, 142)), outline=INK, width=3)
        elif style == "notched":
            pen.polygon(((268, 100), (311, 114), (311, 128), (268, 142)), outline=INK, width=3)
        elif style == "crossing":
            pen.polygon(((268, 100), (311, 121), (268, 142)), outline=INK, width=3)
            pen.line((220, 42, 220, 210), fill=INK, width=3)
        if mirror:
            image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        stream = BytesIO()
        image.save(stream, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(stream.getvalue())

    def test_closed_shapes_and_hollow_head_in_both_directions(self):
        for mirror in (False, True):
            with self.subTest(mirror=mirror):
                observations, proposal = self.fixture(mirror=mirror)
                nodes = {node["shape"]: node for node in proposal["nodes"]}
                self.assertEqual(set(nodes), {"roundrect", "diamond"})
                self.assertLessEqual(abs(nodes["roundrect"]["radius"] - 18), 3)
                self.assertEqual(nodes["roundrect"]["fill"], "#e1eff6")
                self.assertEqual(nodes["diamond"]["fill"], "#fff2be")
                edge, = proposal["connections"]
                self.assertEqual(edge["direction"], "directed")
                self.assertEqual((edge["source"], edge["target"]),
                                 (nodes["roundrect"]["id"], nodes["diamond"]["id"]))
                self.assertEqual(edge["target_anchor"], {"side": "right" if mirror else "left", "offset": 0.5})
                stroke, = (mark for mark in observations["strokes"] if mark.get("hollow_head"))
                self.assertEqual(stroke["proposal_connection"], edge["id"])
                self.assertEqual(stroke["hollow_head"]["end"], "start" if mirror else "end")
                native = reconstruct(proposal)
                shape = next(node for node in native["nodes"] if node["id"] == nodes["roundrect"]["id"])
                self.assertEqual(shape["NodeStyleParams"]["radius"], nodes["roundrect"]["radius"])

    def test_small_filled_polygons_keep_original_pixel_evidence(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (320, 210), "white")
        pen = ImageDraw.Draw(image)
        polygons = {"#009c91": ((20, 69), (42, 55), (86, 59), (99, 67), (54, 77)),
                    "#63238e": ((211, 55), (260, 51), (266, 67), (251, 72), (206, 69))}
        for fill, vertices in polygons.items():
            pen.polygon(vertices, fill=fill)
        pen.text((44, 61), "A", fill="black")
        pen.line((96, 67, 185, 67), fill="black", width=2)
        pen.polygon(((196, 64), (207, 67), (196, 70)), fill="black")
        # A concavity with colored rails must not produce a filled convex node.
        pen.polygon(((42, 120), (116, 120), (116, 131), (74, 131), (74, 156), (42, 156)),
                    fill="#1d5bc8")
        stream = BytesIO()
        image.save(stream, format="PNG")
        with TemporaryDirectory() as folder, patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            path = Path(folder) / "chromatic.png"
            path.write_bytes(stream.getvalue())
            result = ReconstructRaster(path)
            preview_path = Path(folder) / "preview.json"
            args = ["vision", "preview", str(path), str(preview_path), "--provider", "raster"]
            with patch("sys.argv", args):
                vision_main()
            preview = json.loads(preview_path.read_bytes())

        evidence, native = result["observations"], result["document"]
        self.assertEqual(evidence["analysis"], {"coordinate_space": "source_pixels", "native_units_per_pixel": 2})
        self.assertEqual(native["metadata"]["reconstruction"]["analysis"], evidence["analysis"])
        self.assertEqual(preview["faithful"]["diagram"], native)
        self.assertEqual(preview["observations"], evidence)
        self.assertEqual(evidence["strokes"], [])
        self.assertEqual(native["edges"], [])
        self.assertEqual(len(native["nodes"]), 2)
        for node, region in zip(native["nodes"], evidence["regions"]):
            self.assertEqual(node["id"], region["id"])
            self.assertEqual(region["outline_fit"]["method"], "flat-convex-polygon")
            self.assertGreaterEqual(region["outline_fit"]["rim_coverage"], .96)
            self.assertEqual(region["shape"], "polygon")
            left, top, width, height = region["bounds"]
            actual = [(left + x * width, top + y * height) for x, y in region["vertices"]]
            for x, y in polygons[region["fill_color"]]:
                self.assertLessEqual(min(max(abs(x - px), abs(y - py)) for px, py in actual), 3)
            self.assertEqual(node["NodeParams"]["vertices"], region["vertices"])
            self.assertEqual(node["NodeStyleParams"]["fill"], region["fill_color"])
            self.assertEqual([node["NodeParams"][property] for property in ("x", "y", "width", "height")],
                             [2 * size for size in region["bounds"]])
        self.assertEqual({region["fill_color"] for region in evidence["regions"]}, set(polygons))

    def test_contoured_arrows_preserve_ink_direction_and_scaled_waypoints(self):
        from PIL import Image, ImageDraw

        def sample(kind, mirror):
            scale = 4
            image = Image.new("RGB", (420 * scale, 232 * scale), "white")
            pen = ImageDraw.Draw(image)

            def pixels(points):
                return [(round(x * scale), round(y * scale)) for x, y in points]

            pen.polygon(pixels(((25, 91), (38, 78), (96, 79), (106, 88), (106, 99), (78, 104), (26, 101))),
                        fill="#009c91")
            pen.polygon(pixels(((310, 95), (340, 89), (385, 91), (396, 108), (377, 117), (321, 116), (310, 111))),
                        fill="#63238e")
            shaft = [(x, 93 + 8*t + 55*t*(1-t)) for x in range(105, 306) for t in ((x-105)/205,)]
            if kind == "gap":
                pen.line(pixels(shaft[:88]), "black", width=scale)
                pen.line(pixels(shaft[96:]), "black", width=scale)
            else:
                pen.line(pixels(shaft), "black", width=scale)
            if kind == "headless":
                pen.line(pixels((shaft[-1], (311, 101))), "black", width=scale)
            else:
                tip = (308, 101) if kind == "detached" else (313, 101)
                head = pixels(((305, 98.4), tip, (305, 105.6)))
                if kind == "hollow":
                    pen.line(head + [head[0]], fill="black", width=scale)
                else:
                    pen.polygon(head, fill="black")
            if kind in ("crossing", "faint crossing"):
                ink = "#dadada" if kind == "faint crossing" else "black"
                pen.line(pixels(((195, 55), (195, 175))), ink, width=scale)
            if kind == "branch":
                pen.polygon(pixels(((140, 188), (168, 169), (219, 166), (234, 183), (188, 194))),
                            fill="#dc6e2f")
                pen.line(pixels(((200, 110), (202, 169))), "black", width=scale)
            image = image.resize((420, 232), Image.Resampling.LANCZOS)
            if mirror:
                image = image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            stream = BytesIO()
            image.save(stream, format="PNG")
            with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
                return observe_image(stream.getvalue())

        for mirror in (False, True):
            with self.subTest(mirror=mirror):
                observations, proposal = sample("directed", mirror)
                edge, = proposal["connections"]
                regions = {node["fill_color"]: node["id"] for node in observations["regions"]}
                self.assertEqual((edge["source"], edge["target"]), (regions["#009c91"], regions["#63238e"]))
                mark, = observations["strokes"]
                self.assertEqual(mark["head_preparation"], "connected_convex_taper")
                self.assertEqual(mark["proposal_connection"], edge["id"])
                scale = observations["analysis"]["native_units_per_pixel"]
                measured = mark["path"][1:-1]
                if mark["ends"][0]["arrowhead"]:
                    measured = measured[::-1]
                self.assertGreater(len(measured), 2)
                self.assertEqual(edge["waypoints"], [[x*scale, y*scale] for x, y in measured])
                self.assertEqual(reconstruct(proposal)["edges"][0]["EdgeParams"]["waypoints"], edge["waypoints"])

        observations, proposal = sample("faint crossing", False)
        edge, = proposal["connections"]
        mark, = observations["strokes"]
        self.assertEqual(mark["head_preparation"], "dark_core_convex_taper")
        self.assertEqual(mark["proposal_connection"], edge["id"])

        for kind in ("headless", "hollow", "gap", "detached", "crossing", "branch"):
            with self.subTest(kind=kind):
                observations, proposal = sample(kind, False)
                self.assertGreaterEqual(len(observations["regions"]), 2)
                self.assertEqual(proposal["connections"], [])

    def test_neutral_double_frame_keeps_rail_evidence_and_measured_attachment(self):
        from PIL import Image, ImageDraw

        for closed in (True, False):
            with self.subTest(closed=closed):
                image = Image.new("RGB", (420, 205), "white")
                pen = ImageDraw.Draw(image)
                pen.polygon(((25, 92), (42, 78), (96, 79), (106, 87),
                             (106, 100), (78, 105), (26, 101)), fill="#009c91")
                pen.rectangle((279, 83, 307, 104), outline="#898989")
                pen.rectangle((281, 85, 305, 102), fill="#d3d3d3", outline="#818181")
                if not closed:
                    pen.line((279, 83, 296, 83), fill="white")
                pen.rectangle((190, 142, 227, 156), fill="#d3d3d3")
                pen.line((105, 93, 274, 93), fill="#252525", width=2)
                pen.polygon(((273, 90), (280, 93), (273, 97)), fill="#252525")
                stream = BytesIO()
                image.save(stream, format="PNG")
                with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
                    observations, proposal = observe_image(stream.getvalue())
                if not closed:
                    self.assertEqual(len(observations["regions"]), 1)
                    self.assertFalse(proposal["connections"])
                    continue
                color, frame = sorted(observations["regions"], key=lambda r: r["bounds"][0])
                self.assertEqual(frame["bounds"], [279, 83, 28, 21])
                self.assertEqual(frame["outline_fit"]["method"], "neutral-double-frame")
                self.assertEqual(frame["outline_fit"]["interior_bounds"], [282, 86, 22, 15])
                self.assertEqual(frame["outline_fit"]["separated_sides"], 4)
                edge, = proposal["connections"]
                self.assertEqual((edge["source"], edge["target"]), (color["id"], frame["id"]))
                native = reconstruct(proposal)
                target = next(node for node in native["nodes"] if node["id"] == frame["id"])
                self.assertTrue(target["ports"])
                self.assertGreater(target["NodeStyleParams"]["border_width"], 0)
                self.assertEqual(target["NodeStyleParams"]["fill"], "#d3d3d3")

    def test_open_separated_crossed_and_flat_ended_heads_are_unresolved(self):
        for style in ("open", "separated", "crossing", "notched"):
            with self.subTest(style=style):
                observations, proposal = self.fixture(style)
                self.assertEqual({node["shape"] for node in proposal["nodes"]}, {"roundrect", "diamond"})
                self.assertFalse(proposal["connections"])
                self.assertFalse(any(mark.get("hollow_head") for mark in observations["strokes"]))

    def test_shared_rails_collapse_divider_spans_without_joining_detached_boxes(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (460, 240), "white")
        pen = ImageDraw.Draw(image)
        pen.rectangle((35, 24, 175, 160), outline=INK, width=2)
        for y in (49, 85, 121):
            pen.line((35, y, 175, y), fill=INK, width=2)
        # A box's upper rule may continue outside the two shared rails.
        pen.line((25, 24, 35, 24), fill=INK)
        # There is a two-pixel break between otherwise aligned rectangles.
        for top, bottom in ((25, 91), (94, 159)):
            pen.rectangle((241, top, 398, bottom), outline=INK, width=2)
        words = [{"text": "Record", "x": 50, "y": 31, "w": 44, "h": 10, "line": 0},
                 {"text": "Field", "x": 65, "y": 61, "w": 41, "h": 10, "line": 1}]
        stream = BytesIO()
        image.save(stream, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=words):
            observations, proposal = observe_image(stream.getvalue())
        record, first, second = observations["regions"]
        self.assertEqual(record["bounds"], [35, 24, 140, 136])
        self.assertEqual(record["horizontal_rules"], [[49, 50], [85, 86], [121, 122]])
        self.assertEqual((first["bounds"], second["bounds"]), ([241, 25, 157, 66], [241, 94, 157, 65]))
        self.assertTrue(all("horizontal_rules" not in node for node in (first, second)))
        self.assertEqual([word["region"] for word in observations["text"]], [record["id"]] * 2)
        self.assertEqual([band["text"] for band in record["record_text"]["bands"]], ["Record", "Field", "", ""])
        self.assertEqual(proposal["nodes"][0]["label"], "Record\nField")
        self.assertEqual(proposal["connections"], [])
        self.assertEqual([node["id"] for node in reconstruct(proposal)["nodes"]],
                         [region["id"] for region in observations["regions"]])

    def test_record_bands_keep_uncertain_words_separate_and_review_native_fields(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (230, 184), "white")
        pen = ImageDraw.Draw(image)
        pen.rectangle((35, 24, 175, 150), outline=INK)
        for y in (52, 110):
            pen.line((35, y, 175, y), fill=INK, width=2)
        words = [
            {"text": "class", "x": 88, "y": 30, "w": 24, "h": 10, "line": 9},
            {"text": "Second", "x": 60, "y": 83, "w": 37, "h": 10, "line": 2},
            {"text": "Input", "x": 52, "y": 29, "w": 25, "h": 10, "line": 9},
            {"text": "First", "x": 57, "y": 59, "w": 26, "h": 10, "line": 3},
            {"text": "straddles", "x": 52, "y": 102, "w": 47, "h": 12, "line": 4},
            {"text": "abuts", "x": 31, "y": 120, "w": 43, "h": 12, "line": 5},
        ]
        stream = BytesIO()
        image.save(stream, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=words):
            observations, proposal = observe_image(stream.getvalue())
            region, = observations["regions"]
            native, = proposal["nodes"]
            self.assertNotIn("content", native)
            self.assertEqual(proposal["connections"], [])
            self.assertEqual(region["record_text"], {
                "bands": [
                    {"bounds": [36, 25, 139, 27], "word_indices": [0, 2], "text": "Input class"},
                    {"bounds": [36, 54, 139, 56], "word_indices": [1, 3], "text": "First\nSecond"},
                    {"bounds": [36, 112, 139, 38], "word_indices": [], "text": ""},
                ],
                "unresolved_word_indices": [4, 5],
            })
            reviewed = {**proposal, "nodes": [{**native, "label": "Input class", "content": {
                "kind": "uml-class", "details": "First\nRevised", "footer": "Verified manually"}
            }]}
            report = review_image(stream.getvalue(), reviewed)
            findings = {(item["path"], item["code"]) for item in report["findings"]}
            self.assertEqual(report["candidate_native_validation"]["status"], "valid")
            self.assertEqual(report["grounded_proposal"], proposal)
            self.assertEqual(findings, {
                ("/nodes/0", "region_match"),
                ("/nodes/0/content", "record_ocr_crosses_observed_boundary"),
                ("/nodes/0/content/details", "compartment_text_differs_from_local_ocr"),
                ("/nodes/0/content/footer", "compartment_text_not_verified_by_local_ocr"),
            })
        self.assertEqual(reconstruct(reviewed)["nodes"][0]["NodeContentParams"]["footer"], "Verified manually")

    def test_flat_local_backing_requires_two_verifiable_light_ovals(self):
        from PIL import Image, ImageDraw

        for count, expected in ((1, 1), (2, 4)):
            with self.subTest(count=count):
                image = Image.new("RGB", (460, 330), "white")
                pen = ImageDraw.Draw(image)
                pen.rectangle((25, 25, 178, 304), fill="#d3d3d3")
                for top in (65, 195)[:count]:
                    pen.ellipse((61, top, 142, top + 49), fill="white")
                pen.rectangle((247, 101, 393, 208), outline=INK, width=2)
                stream = BytesIO()
                image.save(stream, format="PNG")
                with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
                    observed, proposal = observe_image(stream.getvalue())
                self.assertEqual(len(observed["regions"]), expected)
                self.assertFalse(proposal["connections"])
                if count == 2:
                    group, *ovals = [region for region in observed["regions"]
                                     if region.get("outline_preparation") == "local_flat_backing"]
                    self.assertEqual(group["bounds"], [25, 25, 153, 279])
                    self.assertEqual(group["fill_color"], "#d3d3d3")
                    self.assertEqual([oval["bounds"] for oval in ovals], [[61, 65, 81, 49], [61, 195, 81, 49]])
                    self.assertTrue(all(oval["containing_region"] == group["id"] and
                                        oval["shape"] == "ellipse" and oval["fill_color"] == "#ffffff" for oval in ovals))
                    native = reconstruct(proposal)
                    children = [row for row in native["nodes"] if row["NodeParams"]["parent"] == group["id"]]
                    self.assertEqual({n["id"] for n in children}, {o["id"] for o in ovals})

    def test_drawn_quadrilaterals_require_closed_boundaries_and_keep_attachments_unresolved(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (430, 275), "#f8fafc")
        pen = ImageDraw.Draw(image)
        pen.polygon(((43, 53), (163, 42), (170, 111), (48, 121)),
                    fill="#e1eff6", outline=INK, width=3)
        pen.polygon(((252, 48), (367, 56), (361, 132), (248, 123)),
                    fill="#e1eff6", outline=INK, width=3)
        pen.line((166, 84, 250, 84), fill=INK, width=3)
        pen.polygon(((235, 76), (250, 84), (235, 91)), fill=INK)
        # The gap connects the interior of this near-rectangle to the field.
        pen.line(((38, 184), (142, 175), (151, 240), (45, 245), (39, 196)), fill=INK, width=3)
        # A genuinely closed concave outline cannot pass the four-side fit.
        pen.polygon(((245, 177), (365, 175), (365, 202), (295, 203), (295, 246), (245, 246)),
                    outline=INK, width=3)
        stream = BytesIO()
        image.save(stream, format="PNG")
        words = [{"text": "Reviewed", "x": 78, "y": 68, "w": 54, "h": 14, "line": 0},
                 {"text": "Outside", "x": 45, "y": 45, "w": 10, "h": 4, "line": 1}]
        with patch("diagramengine.raster_reconstruction._read_words", return_value=words):
            observations, proposal = observe_image(stream.getvalue())
        self.assertEqual(len(proposal["nodes"]), 2)
        first, second = proposal["nodes"]
        self.assertEqual(first["label"], "Reviewed")
        self.assertEqual(second["shape"], "polygon")
        self.assertEqual(first["fill"], "#e1eff6")
        self.assertEqual(first["border_color"], INK)
        self.assertFalse(proposal["connections"])
        self.assertFalse(observations["strokes"])
        self.assertIsNone(observations["text"][1]["region"])
        vertices = first["vertices"]
        self.assertEqual(len(vertices), 4)
        self.assertLess(vertices[1][1], vertices[0][1])
        self.assertLess(vertices[2][1], vertices[3][1])
        for region in observations["regions"]:
            self.assertEqual(region["outline_fit"]["method"], "closed-quadrilateral")
            self.assertGreater(min(region["outline_fit"]["envelope_overlap"]), .89)
        native = reconstruct(proposal)
        self.assertEqual(native["nodes"][0]["NodeParams"]["vertices"], vertices)
        self.assertFalse(native["nodes"][0]["ports"])

    def test_filled_profiles_keep_staggered_decisions_separate(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGBA", (600, 350))
        pen = ImageDraw.Draw(image)
        fill = "#cfe7e5"
        pen.polygon(((140, 29), (246, 102), (140, 175), (34, 102)), fill=fill)
        pen.polygon(((293, 156), (377, 225), (293, 294), (209, 225)), fill=fill)
        pen.ellipse((425, 60, 563, 147), fill=fill)
        pen.polygon(((470, 211), (557, 265), (471, 311), (454, 290), (395, 265)), fill=fill)
        stream = BytesIO()
        image.save(stream, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            observations, proposal = observe_image(stream.getvalue())
        self.assertEqual([node["shape"] for node in proposal["nodes"]], ["diamond", "ellipse", "diamond"])
        self.assertEqual(len({node["id"] for node in proposal["nodes"]}), 3)
        self.assertEqual([node["fill"] for node in proposal["nodes"]], [fill] * 3)
        self.assertEqual([node["border_width"] for node in proposal["nodes"]], [0] * 3)
        self.assertFalse(proposal["connections"])
        self.assertEqual(len(observations["regions"]), 3)
        native = reconstruct(proposal)
        self.assertEqual([node["NodeStyleParams"]["border_width"] for node in native["nodes"]], [0] * 3)

    def test_capsule_support_requires_both_envelopes_and_excludes_corner_text(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGBA", (620, 190))
        pen = ImageDraw.Draw(image)
        fill = "#cfe7e5"
        for left in (26, 344):
            right = left + 244
            pen.ellipse((left, 29, left + 80, 101), fill=fill)
            pen.ellipse((right - 80, 29, right, 101), fill=fill)
            pen.rectangle((left + 40, 29, right - 40, 101), fill=fill)
        # Its external box and most horizontal sections agree with a
        # capsule, but a break in one straight rail changes the outline.
        pen.rectangle((440, 22, 466, 38), fill=(0, 0, 0, 0))
        words = [{"text": "Start", "x": 113, "y": 54, "w": 53, "h": 19, "line": 0},
                 {"text": "Corner", "x": 32, "y": 32, "w": 8, "h": 8, "line": 1}]
        stream = BytesIO()
        image.save(stream, format="PNG")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=words):
            observations, proposal = observe_image(stream.getvalue())
        candidate, = proposal["nodes"]
        self.assertEqual((candidate["shape"], candidate["label"]), ("polygon", "Start"))
        self.assertEqual((candidate["x"], candidate["y"], candidate["width"], candidate["height"]),
                         (26, 29, 244, 72))
        self.assertEqual((candidate["fill"], candidate["border_width"]), (fill, 0))
        self.assertEqual(len(candidate["vertices"]), 50)
        self.assertAlmostEqual(candidate["vertices"][25][0] * 244, 40, delta=2)
        self.assertIsNone(observations["text"][1]["region"])
        self.assertEqual(observations["regions"][0]["vertices"], candidate["vertices"])
        self.assertFalse(proposal["connections"])
        self.assertEqual(reconstruct(proposal)["nodes"][0]["NodeParams"]["vertices"], candidate["vertices"])
