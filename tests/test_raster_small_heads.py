"""Verify compact terminal geometry with two independent outline contacts."""

from importlib.util import find_spec
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, skipUnless

from diagramengine import Code, Open, Save
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


def make_fixture(mark="triangle", *, bent=False, rotate=False, reverse=False, wall_tip=None):
    from PIL import Image, ImageDraw, ImageOps

    image = Image.new("RGB", (495, 345 if bent else 272), "#f6f1e8")
    pen = ImageDraw.Draw(image)
    outline, paint = "#272c42", "#415a77"
    upper = (54, 31, 151, 93) if bent else (54, 111, 151, 213)
    lower = (337, 200, 438, 289) if bent else (337, 117, 438, 208)
    for box in (upper, lower):
        pen.rectangle(box, outline=outline, width=2)
    tip, base, row = 337, 329, 240 if bent else 160
    start = (151, 60) if bent else (151, row)
    route = [start, (221, 60), (221, row)] if bent else [start]
    pen.line([*route, (tip, row)], fill=paint, width=2)
    top, bottom = (base, row - 4), (base, row + 4)
    if mark == "diamond":
        pen.polygon(((tip, row), top, (base - 8, row), bottom), fill=paint)
    elif mark == "open":
        pen.line((top, (tip, row), bottom), fill=paint)
    elif mark != "plain":
        pen.polygon((top, (tip, row), bottom), fill=paint)
    if mark == "junction":
        pen.line(((257, row), (257, row - 19)), width=2, fill=paint)
    elif mark == "floating":
        pen.line(((332, row - 6), (340, row - 6)), fill=paint)
        pen.line(((336, row - 7), (336, row + 7)), fill="#f6f1e8", width=1)
    elif mark == "weak flank":
        # The loose color profile sees these wings. They do not survive a
        # second, stronger test against the supported color of the shaft.
        pen.polygon((top, (tip, row), bottom), fill="#818998")
        pen.line(((base, row), (tip, row)), fill=paint, width=2)
    if wall_tip == "blended":
        pen.line((tip - 1, row, tip - 1, row + 1), fill="#3f2a46")
    elif wall_tip == "detached":
        pen.line((tip - 1, row - 5, tip - 1, row + 5), fill="#f6f1e8")
    if reverse:
        image = ImageOps.mirror(image)
    if rotate:
        image = image.transpose(Image.Transpose.ROTATE_90)
    stream = BytesIO()
    image.save(stream, "PNG")
    return observe_image(stream.getvalue(), read_text=False)


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterSmallHeads(TestCase):
    def test_two_observed_walls_confirm_reversed_and_rotated_short_heads(self):
        for reverse, rotate in ((False, False), (True, False), (True, True)):
            with self.subTest(reverse=reverse, rotate=rotate):
                evidence, proposal = make_fixture(rotate=rotate, reverse=reverse)
                edge, = proposal["connections"]
                stroke, = [s for s in evidence["strokes"] if s["proposal_connection"] == edge["id"]]
                self.assertEqual(stroke["head_preparation"], "compact_terminal_taper")
                self.assertEqual(edge["direction"], "directed")
                self.assertEqual(edge["target_anchor"]["side"], "top" if rotate else "right" if reverse else "left")
                self.assertEqual(edge["width"], 2)
                self.assertGreaterEqual(edge["arrow_size"], 3)
                diagram = reconstruct(proposal)
                with TemporaryDirectory() as directory:
                    path = Path(directory) / "compact.diagram.json"
                    Save(diagram, path)
                    self.assertEqual(Open(path), diagram)
                namespace = {}
                exec(Code(diagram), namespace)
                self.assertEqual(namespace["diagram"], diagram)

    def test_requires_persistently_painted_balanced_taper_with_no_join(self):
        for mark in ("plain", "diamond", "open", "junction", "floating", "weak flank"):
            with self.subTest(mark=mark):
                evidence, proposal = make_fixture(mark)
                self.assertFalse(any(s.get("head_preparation") == "compact_terminal_taper"
                                     for s in evidence["strokes"]))
                if mark != "open":
                    self.assertEqual(proposal["connections"], [])

    def test_measures_the_local_tangent_after_two_bends(self):
        evidence, proposal = make_fixture(bent=True)
        edge, = proposal["connections"]
        stroke, = [s for s in evidence["strokes"] if s["proposal_connection"] == edge["id"]]
        self.assertEqual(stroke["head_preparation"], "compact_terminal_taper")
        self.assertEqual(edge["routing"], "orthogonal")
        self.assertEqual(edge["target_anchor"]["side"], "left")
        self.assertEqual(edge["waypoints"], [[221, 60], [221, 240]])
        for mark in ("weak flank", "junction", "floating"):
            with self.subTest(mark=mark):
                _, proposal = make_fixture(mark, bent=True)
                self.assertEqual(proposal["connections"], [])

    def test_compact_bent_head_survives_a_single_blended_tip_pixel(self):
        for rotate in (False, True):
            with self.subTest(rotate=rotate):
                evidence, proposal = make_fixture(bent=True, rotate=rotate, wall_tip="blended")
                edge, = proposal["connections"]
                stroke, = [row for row in evidence["strokes"] if row["proposal_connection"] == edge["id"]]
                self.assertEqual(stroke["arrowhead_geometry"]["shape"], "filled_triangle")
                self.assertEqual(edge["direction"], "directed")
                self.assertEqual(edge["target_anchor"]["side"], "bottom" if rotate else "left")
        _, detached = make_fixture(bent=True, wall_tip="detached")
        self.assertFalse(detached["connections"])
