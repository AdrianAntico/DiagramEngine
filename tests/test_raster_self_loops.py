"""Recover a visibly directed oval self-loop only with two proven contacts."""

from importlib.util import find_spec
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, skipUnless

from diagramengine import Code, Open, Save
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


def loop_image(variant="clean", transform=None):
    from PIL import Image, ImageDraw

    page = Image.new("RGB", (210, 170), "white")
    pen = ImageDraw.Draw(page)
    pen.arc((60, 49, 98, 83), 180, 360, fill="black")
    pen.line((60, 66, 60, 76 if variant == "detached" else 84), fill="black")
    pen.line((98, 66, 98, 85), fill="black")
    if variant != "markerless":
        pen.polygon(((98, 86), (93, 77), (103, 77)), fill="black")
    if variant == "junction":
        pen.ellipse((56, 65, 64, 73), fill="black")
    if variant == "crown_junction":
        pen.ellipse((75, 44, 83, 52), fill="black")
    if variant == "caption":
        pen.text((76, 34), "A", fill="black")
        pen.line((79, 43, 79, 49), fill="black")
    if variant == "neighbor":
        pen.ellipse((43, 16, 113, 49), outline="black")
        pen.line((79, 46, 79, 49), fill="black")
    pen.ellipse((45, 78, 113, 140), outline="black")
    if transform is not None:
        page = page.transpose(transform)
    stream = BytesIO()
    page.save(stream, "PNG")
    return stream.getvalue()


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterSelfLoops(TestCase):
    def test_four_sides_and_arrow_directions_survive_save_open(self):
        from PIL import Image

        for transform, side, arrow_on_first in (
                (None, "top", False), (Image.Transpose.FLIP_LEFT_RIGHT, "top", True),
                (Image.Transpose.ROTATE_90, "left", True), (Image.Transpose.ROTATE_180, "bottom", True),
                (Image.Transpose.ROTATE_270, "right", False)):
            with self.subTest(transform=transform):
                observations, proposal = observe_image(loop_image(transform=transform), read_text=False)
                node, = proposal["nodes"]
                edge, = proposal["connections"]
                stroke, = observations["strokes"]
                self.assertEqual((edge["source"], edge["target"]), (node["id"], node["id"]))
                self.assertEqual(edge["direction"], "directed")
                self.assertEqual(edge["source_anchor"]["side"], side)
                self.assertEqual(edge["target_anchor"]["side"], side)
                self.assertEqual(stroke["ends"][0]["arrowhead"], arrow_on_first)
                self.assertEqual(stroke["head_preparation"], "compact_self_loop")
                self.assertEqual(stroke["arrowhead_geometry"]["shape"], "filled_triangle")
                self.assertGreaterEqual(len(edge["waypoints"]), 5)
                self.assertGreater(abs(edge["source_anchor"]["offset"] - edge["target_anchor"]["offset"]), .24)
                native = reconstruct(proposal)
                params = native["edges"][0]["EdgeParams"]
                self.assertNotEqual(params["source_port"], params["target_port"])
                self.assertEqual(params["waypoints"], edge["waypoints"])
                with TemporaryDirectory() as folder:
                    file = Path(folder) / "loop.diagram.json"
                    Save(native, file)
                    self.assertEqual(Open(file), native)
                namespace = {}
                exec(Code(native, mode="complete"), namespace)
                self.assertEqual(namespace["diagram"], native)

    def test_declines_detached_unmarked_or_intersecting_ink(self):
        for variant in ("detached", "markerless", "junction", "crown_junction", "caption", "neighbor"):
            with self.subTest(variant=variant):
                observations, proposal = observe_image(loop_image(variant), read_text=False)
                self.assertFalse(any(edge["source"] == edge["target"] for edge in proposal["connections"]))
                self.assertFalse(any(stroke.get("head_preparation") == "compact_self_loop"
                                     for stroke in observations["strokes"]))

    def test_antialiased_cubic_loop_appends_after_an_existing_link(self):
        from PIL import Image, ImageDraw

        scale = 4
        image = Image.new("RGB", (418 * scale, 226 * scale), "#fffaf4")
        paint = ImageDraw.Draw(image)
        stroke = "#163b44"

        def pixels(points):
            return [(round(x * scale), round(y * scale)) for x, y in points]

        def cubic(controls):
            path = []
            for i in range(101):
                t = i / 100
                weights = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3)
                path.append(tuple(sum(weight * point[axis] for weight, point in zip(weights, controls))
                                  for axis in range(2)))
            return path

        left = cubic(((162.5, 99.1), (158, 77), (163, 69), (179.7, 69)))
        right = cubic(((179.7, 69), (197.2, 69), (202, 78), (197.4, 99.4)))
        paint.line(pixels([*left, *right[1:]]), fill=stroke, width=7, joint="curve")
        paint.polygon(pixels(((197.4, 99.4), (195.48, 88.77), (203.50, 90.49))), fill=stroke)
        paint.line(pixels(((215, 128), (278, 128))), fill=stroke, width=7)
        paint.polygon(pixels(((278, 128), (266, 121.5), (266, 134.5))), fill=stroke)
        paint.ellipse((143 * scale, 94 * scale, 215 * scale, 162 * scale), fill="#e8f1f2", outline=stroke, width=6)
        paint.rectangle((278 * scale, 107 * scale, 375 * scale, 149 * scale),
                        fill="#f3eadb", outline=stroke, width=6)
        raster = BytesIO()
        image.resize((418, 226), Image.Resampling.LANCZOS).save(raster, "PNG")
        observations, proposal = observe_image(raster.getvalue(), read_text=False)
        ordinary, loop = proposal["connections"]
        self.assertEqual((ordinary["id"], ordinary["source"], ordinary["target"]),
                         ("connection-1", "node-143-94", "node-278-107"))
        self.assertEqual((loop["id"], loop["source"], loop["target"]),
                         ("connection-2", "node-143-94", "node-143-94"))
        self.assertEqual(observations["strokes"][-1]["head_preparation"], "compact_self_loop")
