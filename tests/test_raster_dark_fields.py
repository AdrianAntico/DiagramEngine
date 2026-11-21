"""Dark-field raster evidence preserves source colors and supported geometry."""

from io import BytesIO
import importlib.util
import unittest
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


def png(image):
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


def dark_release():
    from PIL import Image, ImageDraw

    image = Image.new("RGB", (770, 400), "#10151f")
    draw = ImageDraw.Draw(image)
    draw.rectangle((270, 92, 515, 352), fill="#121e2c", outline="#415d77", width=2)
    for bounds in ((40, 128, 180, 188), (320, 128, 470, 188),
                   (320, 254, 470, 314), (580, 254, 730, 314)):
        draw.rectangle(bounds, fill="#1c2f42", outline="#8aaec7", width=3)
    for line, ends in (
        ((180, 158, 320, 158), [(320, 158), (306, 147), (306, 169)]),
        ((395, 188, 395, 254), [(395, 254), (384, 240), (406, 240)]),
    ):
        draw.line(line, fill="#61ead7", width=3)
        draw.polygon(ends, fill="#61ead7")
    draw.line((470, 284, 580, 284), fill="#ffc878", width=3)
    return image


@unittest.skipUnless(importlib.util.find_spec("PIL") and importlib.util.find_spec("numpy"),
                     "Offline raster interpretation needs Pillow and NumPy")
class DarkRasterFields(unittest.TestCase):
    def test_preserves_source_palette_groups_and_directed_attachments(self):
        image = dark_release()
        words = [
            {"text": text, "line": line, "x": x, "y": y, "w": 35, "h": 15}
            for line, (text, x, y) in enumerate([
                ("Ingress", 72, 149), ("Transform", 350, 149),
                ("Sessions", 355, 275), ("Reviewer", 625, 275),
            ])
        ]
        with patch("diagramengine.raster_reconstruction._read_words", return_value=words) as ocr:
            evidence, proposal = observe_image(png(image))
        self.assertEqual(ocr.call_args.args[0].getpixel((0, 0)), (239, 234, 224))
        self.assertEqual(evidence["analysis"], {"polarity": "light_on_dark", "transform": "rgb_inversion"})
        self.assertEqual(proposal["background"], "#10151f")
        nodes = {node["label"]: node for node in proposal["nodes"]}
        self.assertEqual(set(nodes), {"", "Ingress", "Transform", "Sessions", "Reviewer"})
        group = nodes[""]
        self.assertEqual((group["shape"], group["border_color"]), ("group", "#415d77"))
        self.assertEqual(nodes["Transform"]["parent"], group["id"])
        self.assertEqual(nodes["Sessions"]["parent"], group["id"])
        self.assertEqual(nodes["Ingress"]["fill"], "#1c2f42")
        self.assertEqual(nodes["Ingress"]["border_color"], "#8aaec7")
        labels = {node["id"]: node["label"] for node in proposal["nodes"]}
        self.assertEqual({
            (labels[edge["source"]], labels[edge["target"]], edge["source_anchor"]["side"],
             edge["target_anchor"]["side"], edge["color"]) for edge in proposal["connections"]
        }, {("Ingress", "Transform", "right", "left", "#61ead7"),
            ("Transform", "Sessions", "bottom", "top", "#61ead7")})
        self.assertTrue(any(stroke["color"] == "#ffc878" and stroke["proposal_connection"] is None
                            for stroke in evidence["strokes"]))
        native = reconstruct(proposal)
        for edge in native["edges"]:
            self.assertIsNotNone(edge["EdgeParams"]["source_port"])
            self.assertIsNotNone(edge["EdgeParams"]["target_port"])

    def test_wide_arrow_taper_does_not_admit_a_nearby_perpendicular_stroke(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (580, 270), "#10151f")
        draw = ImageDraw.Draw(image)
        for box in ((40, 90, 180, 170), (400, 90, 540, 170)):
            draw.rectangle(box, fill="#1c2f42", outline="#8aaec7", width=3)
        draw.line((180, 130, 400, 130), fill="#61ead7", width=5)
        draw.polygon(((400, 130), (368, 119), (368, 141)), fill="#61ead7")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            evidence, proposal = observe_image(png(image))
            self.assertEqual(len(proposal["connections"]), 1)
            edge = proposal["connections"][0]
            self.assertEqual(edge["width"], 5)
            self.assertEqual((edge["source_anchor"]["side"], edge["target_anchor"]["side"]), ("right", "left"))
            self.assertEqual(evidence["strokes"][0]["arrowhead_lengths"], [None, 32])
            draw.line((377, 100, 377, 160), fill="#61ead7", width=3)
            _, ambiguous = observe_image(png(image))
            self.assertEqual(ambiguous["connections"], [])

    def test_dominant_dark_field_can_have_bright_perimeter_detail(self):
        from PIL import ImageDraw

        image = dark_release()
        draw = ImageDraw.Draw(image)
        draw.rectangle((35, 0, 170, 9), fill="#ceeaf6")
        draw.rectangle((0, 35, 9, 98), fill="#61ead7")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            evidence, proposal = observe_image(png(image))
        self.assertEqual(evidence["analysis"]["polarity"], "light_on_dark")
        self.assertEqual(len(proposal["nodes"]), 5)
        self.assertEqual(len(proposal["connections"]), 2)
        self.assertEqual(proposal["background"], "#10151f")

    def test_confirms_dim_chromatic_closed_rails_without_joining_a_gap(self):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (510, 340), "#10151f")
        draw = ImageDraw.Draw(image)
        draw.rectangle((252, 80, 435, 150), fill="#1c2f42", outline="#8aaec7", width=3)
        draw.rectangle((35, 80, 187, 150), outline="#25496b", width=3)
        draw.rectangle((35, 220, 187, 290), outline="#25496b", width=3)
        draw.rectangle((95, 216, 115, 228), fill="#10151f")
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            evidence, proposal = observe_image(png(image))
        self.assertEqual(len(proposal["nodes"]), 2)
        self.assertEqual(proposal["connections"], [])
        faint, = (region for region in evidence["regions"]
                  if region.get("outline_preparation") == "local_chromatic_rim")
        x, y, width, height = faint["bounds"]
        self.assertTrue(32 <= x <= 38 and 77 <= y <= 83)
        self.assertTrue(147 <= width <= 155 and 65 <= height <= 75)

    def test_recovered_container_label_uses_header_and_keeps_interior_evidence(self):
        from PIL import Image, ImageDraw
        import numpy as np

        from diagramengine.raster_reconstruction import _boxes_to_nodes

        field = Image.new("RGB", (260, 260), "white")
        boxes = [(20, 25, 230, 220), (40, 90, 120, 160), (135, 90, 210, 160)]
        pen = ImageDraw.Draw(field)
        for box in boxes:
            pen.rectangle(box, outline="black")
        words = [
            {"text": "Processing", "x": 40, "y": 40, "w": 50, "h": 11, "line": 0},
            {"text": "Interior note", "x": 45, "y": 186, "w": 60, "h": 11, "line": 1},
        ]
        rgb = np.asarray(field)
        evidence = []
        nodes, _, _ = _boxes_to_nodes(boxes, rgb, rgb[:,:,0] == 0, words, np, evidence, group_headers={boxes[0]})
        self.assertEqual(nodes[0]["shape"], "group")
        self.assertEqual(nodes[0]["label"], "Processing")
        self.assertEqual(evidence[1]["text"], "Interior note")
        self.assertEqual(evidence[1]["region"], nodes[0]["id"])

    def test_mixed_perimeter_is_not_inverted_as_a_uniform_dark_field(self):
        from PIL import ImageDraw

        image = dark_release()
        ImageDraw.Draw(image).rectangle((0, 65, 12, 330), fill="#d1dce8")
        with self.assertRaisesRegex(ValueError, "consistent dark field"):
            observe_image(png(image))


if __name__ == "__main__":
    unittest.main()
