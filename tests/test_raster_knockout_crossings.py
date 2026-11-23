"""Recover interrupted crossings only when pixels establish an overpass."""

from importlib.util import find_spec
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine import Code, Open, Save
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


def drawing(variant="clear", *, bend=False, rotate=False):
    from PIL import Image, ImageDraw

    image = Image.new("RGB", (840, 605), "#f8faf9")
    pen = ImageDraw.Draw(image)
    paint = "#273f51"
    from_box = (25, 143, 155, 209) if bend else (25, 280, 155, 349)
    y = 176 if bend else 310
    lead = ((155, y), (285, y), (285, 310)) if bend else ((155, y),)
    pen.line((*lead, (483, 310)), fill=paint, width=3)
    end_y = 314 if variant == "staggered" else 310
    return_paint = "#64253c" if variant == "different_paint" else paint
    pen.line(((493 if variant == "unbalanced" else 497, end_y), (671, end_y)), fill=return_paint, width=3)
    if variant != "no_direction":
        pen.polygon(((671, end_y), (656, end_y - 7), (656, end_y + 7)), fill=return_paint)
    if variant == "broken_overpass":
        pen.line(((490, 95), (490, 306)), fill=paint, width=3)
        pen.line(((490, 314), (490, 518)), fill=paint, width=3)
    else:
        pen.line(((490, 95), (490, 518)), fill=paint, width=3)
    pen.polygon(((490, 518), (483, 503), (497, 503)), fill=paint)
    if variant == "junction":
        pen.line(((482, 310), (498, 310)), fill=paint, width=3)
        pen.ellipse((486, 306, 494, 314), fill=paint)
    if variant == "distractor":
        pen.line(((486, 305), (488, 308)), fill=paint)
    for box in (from_box, (670, 277, 805, 343), (420, 25, 560, 95), (416, 518, 561, 580)):
        pen.rectangle(box, fill="#f1f5f7", outline=paint, width=3)
    if rotate:
        image = image.transpose(Image.Transpose.ROTATE_90)
    out = BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


@skipUnless(find_spec("numpy") and find_spec("PIL"), "Offline raster requires NumPy and Pillow")
class RasterKnockoutCrossings(TestCase):
    def test_recovers_straight_and_bent_knockouts_without_reordering_existing_links(self):
        for bend, rotate in ((False, False), (False, True), (True, False)):
            with self.subTest(bend=bend, rotate=rotate):
                pixels = drawing(bend=bend, rotate=rotate)
                with patch("diagramengine.raster_reconstruction.knockout_routes", return_value=iter(())):
                    _, baseline = observe_image(pixels, read_text=False)
                observations, proposal = observe_image(pixels, read_text=False)
                self.assertEqual(proposal["nodes"], baseline["nodes"])
                self.assertEqual(len(proposal["connections"]), 2)
                self.assertEqual(proposal["connections"][:-1], baseline["connections"])
                route = proposal["connections"][-1]
                stroke, = [row for row in observations["strokes"] if row.get("occluded_crossing")]
                crossing = stroke["occluded_crossing"]
                self.assertEqual(crossing["point"], [310, 349] if rotate else [490, 310])
                self.assertEqual(crossing["gap_axis"], "y" if rotate else "x")
                self.assertEqual(stroke["proposal_connection"], route["id"])
                self.assertEqual(route["direction"], "directed")
                self.assertEqual(route["routing"], "orthogonal" if bend else "straight")
                if bend:
                    self.assertEqual(route["waypoints"], [[285, 176], [285, 310]])
                if not rotate:
                    self.assertEqual((route["source"], route["target"]),
                                     ("node-25-143" if bend else "node-25-280", "node-670-277"))
                native = reconstruct(proposal)
                with TemporaryDirectory() as folder:
                    file = Path(folder) / "knockout.diagram.json"
                    Save(native, file)
                    self.assertEqual(Open(file), native)
                scope = {}
                exec(Code(native, mode="complete"), scope)
                self.assertEqual(scope["diagram"], native)

    def test_rejects_discontinuous_ambiguous_or_unmarked_crossings(self):
        for variant in ("staggered", "unbalanced", "no_direction", "different_paint",
                        "broken_overpass", "junction", "distractor"):
            with self.subTest(variant=variant):
                pixels = drawing(variant)
                with patch("diagramengine.raster_reconstruction.knockout_routes", return_value=iter(())):
                    _, baseline = observe_image(pixels, read_text=False)
                observations, proposal = observe_image(pixels, read_text=False)
                self.assertEqual(proposal, baseline)
                self.assertFalse(any(row.get("occluded_crossing") for row in observations["strokes"]))
