"""Routing strokes that form a closed cell do not hide an adjacent card."""

from importlib.util import find_spec
from io import BytesIO
from unittest import TestCase, skipUnless

from diagramengine.raster_reconstruction import _enclosed_outlines, observe_image
from diagramengine.reconstruction import reconstruct


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterWireCells(TestCase):
    @staticmethod
    def fixture(*, shared_paint=False, stopped_rails=False):
        from PIL import Image, ImageDraw

        image = Image.new("RGB", (308, 275), "white")
        pen = ImageDraw.Draw(image)
        border = "#4b2948"
        pen.rounded_rectangle((39, 33, 207, 100), radius=15, width=2, outline=border, fill="#f5ebf3")
        for x in (118, 176):
            pen.line((x, 100, x, 162 if stopped_rails else 209),
                     fill=border if shared_paint else "#264c52", width=2)
        pen.line((65, 162, 239, 162), fill=border if shared_paint else "#7b471d", width=2)
        return image

    def test_extended_contrast_rails_preserve_card_in_both_axes(self):
        from PIL import Image

        for transform, bounds in ((None, (39, 33, 168, 67)),
                                  (Image.Transpose.ROTATE_90, (33, 100, 67, 168)),
                                  (Image.Transpose.FLIP_TOP_BOTTOM, (39, 174, 168, 67))):
            with self.subTest(transform=transform):
                image = self.fixture()
                if transform is not None:
                    image = image.transpose(transform)
                raw = BytesIO()
                image.save(raw, "PNG")
                observations, proposal = observe_image(raw.getvalue(), read_text=False)
                node, = proposal["nodes"]
                self.assertEqual(tuple(node[key] for key in ("x", "y", "width", "height")), bounds)
                self.assertEqual(node["shape"], "roundrect")
                self.assertEqual(node["fill"], "#f5ebf3")
                self.assertEqual(observations["regions"][0]["id"], node["id"])
                self.assertFalse(reconstruct(proposal)["edges"])

    def test_shared_paint_and_stopped_rails_remain_ambiguous(self):
        import numpy as np

        for options in ({"shared_paint": True}, {"stopped_rails": True}):
            with self.subTest(options=options):
                pixels = np.asarray(self.fixture(**options))
                ink = pixels @ np.array([.2126, .7152, .0722]) < 155
                self.assertEqual(_enclosed_outlines(ink, [], np, compact=True, rgb=pixels),
                                 _enclosed_outlines(ink, [], np, compact=True))

    def test_wire_cell_with_two_crossbars_does_not_occlude_other_routes(self):
        import numpy as np
        from PIL import Image, ImageDraw

        pixels = Image.new("RGB", (330, 246), "white")
        pen = ImageDraw.Draw(pixels)
        for x in (109, 203):
            pen.line((x, 17, x, 223), fill="#1e536b", width=2)
        for y in (59, 171):
            pen.line((62, y, 246, y), fill="#7b471d", width=2)
        for transform in (None, Image.Transpose.ROTATE_90):
            with self.subTest(transform=transform):
                rgb = np.asarray(pixels.transpose(transform) if transform is not None else pixels)
                ink = rgb @ np.array([.2126, .7152, .0722]) < 155
                self.assertEqual(len(_enclosed_outlines(ink, [], np, compact=True)), 1)
                self.assertFalse(_enclosed_outlines(ink, [], np, compact=True, rgb=rgb))
