"""Keep observed hollow dashed relationships editable and uncertain marks unresolved."""

from importlib.util import find_spec
from io import BytesIO
import json
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine import Code
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterHollowDashedRoutes(TestCase):
    @staticmethod
    def raster(case="closed", turn=None):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (480, 260), "white")
        pen = ImageDraw.Draw(image)
        for bounds in ((20, 72, 146, 176), (332, 72, 459, 176)):
            pen.rectangle(bounds, outline="#192a32", width=2)

        paint = "#436472"
        cap = 304 if case != "diamond" else 290
        for begin in range(146, cap, 24):
            if case == "missing dash" and begin == 218:
                continue
            if case == "intervening" and begin == 242:
                continue
            pen.line((begin, 124, min(begin + 14, cap), 124), fill=paint, width=3)
        head_paint = "#892244" if case == "different paint" else paint
        tip = 329 if case == "detached" else 332
        wings = ((304, 113), (tip, 124), (304, 135))
        if case == "diamond":
            wings += ((cap, 124),)
        pen.line(wings if case == "open" else (*wings, wings[0]), fill=head_paint, width=2)
        if case == "crossing":
            pen.line((251, 104, 251, 151), fill=paint, width=3)
        if case == "branch":
            pen.line((251, 124, 251, 151), fill=paint, width=3)
        if case == "intervening":
            pen.rectangle((239, 98, 258, 150), outline=paint, width=2)
        if case == "nearby text":
            pen.text((209, 126), "realization", fill="#263440")
        if turn:
            image = image.transpose(getattr(Image.Transpose, turn))
        output = BytesIO()
        image.save(output, format="PNG")
        return output.getvalue()

    @classmethod
    def read(cls, case="closed", turn=None):
        with patch("diagramengine.raster_reconstruction._read_words", return_value=[]):
            return observe_image(cls.raster(case, turn))

    def test_recovers_exact_direction_style_and_editable_ports(self):
        for turn, axis, sides in (
                (None, "horizontal", ("right", "left")),
                ("FLIP_LEFT_RIGHT", "horizontal", ("left", "right")),
                ("ROTATE_270", "vertical", ("bottom", "top")),
                ("ROTATE_90", "vertical", ("top", "bottom"))):
            with self.subTest(turn=turn):
                evidence, proposal = self.read(turn=turn)
                edge, = proposal["connections"]
                claim, = [item for item in evidence["strokes"] if item["proposal_connection"] == edge["id"]]
                self.assertEqual(claim["axis"], axis)
                self.assertEqual(json.loads(json.dumps(claim)), claim)
                self.assertEqual(claim["arrowhead_geometry"]["shape"], "hollow_triangle")
                self.assertGreater(claim["hollow_head"]["cavity_pixels"], 3)
                self.assertEqual(edge["arrowhead"], "arrow")
                self.assertEqual(edge["dash"], "dashed")
                self.assertEqual((edge["source_anchor"]["side"], edge["target_anchor"]["side"]), sides)
                self.assertEqual(edge["color"], "#436472")
                native = reconstruct(proposal)
                recorded, = native["edges"]
                self.assertEqual((recorded["source"], recorded["target"]), (edge["source"], edge["target"]))
                self.assertEqual(recorded["EdgeStyleParams"]["dash"], "dashed")
                context = {}
                exec(Code(native, mode="complete"), context)
                self.assertEqual(context["diagram"]["edges"], native["edges"])

    def test_recovers_the_same_link_with_adjacent_text(self):
        _, plain = self.read()
        _, captioned = self.read("nearby text")
        self.assertEqual(captioned["connections"], plain["connections"])

    def test_rejects_open_or_nontriangular_heads_and_ambiguous_shafts(self):
        for case in ("open", "diamond", "detached", "different paint", "missing dash", "crossing",
                     "branch", "intervening"):
            with self.subTest(case=case):
                evidence, proposal = self.read(case)
                self.assertFalse([entry for entry in evidence["strokes"]
                                  if "hollow_head" in entry and "dash_pattern" in entry])
                self.assertEqual(proposal["connections"], [])
