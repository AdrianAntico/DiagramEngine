"""Check that multiple sightings of a painted shaft produce one native edge."""

from importlib.util import find_spec
from io import BytesIO
from unittest import TestCase, skipUnless
from unittest.mock import patch

from diagramengine.raster_reconstruction import observe_image


def draw_sighting_fixture(positions):
    from PIL import Image, ImageDraw

    background, border, shaft = "#f6f2ea", "#4b4b59", "#3e5d7a"
    image = Image.new("RGB", (470, 260), background)
    draw = ImageDraw.Draw(image)
    for x in positions:
        draw.line(((x, 70), (x, 157)), fill=shaft, width=2)
        draw.line(((x - 6, 144), (x, 157), (x + 6, 144)), fill=shaft, width=2)
    # This separately painted shaft is detected later by the compact head
    # reader. Its edge identity must survive when earlier duplicates merge.
    draw.line(((355, 70), (355, 157)), fill=shaft, width=2)
    draw.polygon(((351, 149), (355, 157), (359, 149)), fill=shaft)
    for box in ((44, 35, 149, 70), (38, 158, 153, 208), (319, 35, 404, 70), (317, 158, 414, 208)):
        draw.rectangle(box, fill=background, outline=border, width=2)
    stream = BytesIO()
    image.save(stream, "PNG")
    return stream.getvalue()


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterStrokeDedup(TestCase):
    def test_axis_and_fitted_contact_produce_one_edge_with_two_measurements(self):
        image = draw_sighting_fixture((90,))
        with patch("diagramengine.raster_reconstruction._merge_straight_measurements",
                   side_effect=lambda edges, *_: edges):
            _, before = observe_image(image, read_text=False)
        self.assertEqual([edge["id"] for edge in before["connections"]],
                         ["connection-1", "connection-2", "connection-3"])

        evidence, draft = observe_image(image, read_text=False)
        self.assertEqual(draft["connections"], [before["connections"][0], before["connections"][2]])
        stroke, = [item for item in evidence["strokes"] if item["proposal_connection"] == "connection-1"]
        alternate, = stroke["alternate_measurements"]
        self.assertEqual(stroke["axis"], "vertical")
        self.assertEqual(alternate["axis"], "curved")
        self.assertEqual(alternate["superseded_proposal_connection"], "connection-2")
        self.assertNotIn("proposal_connection", alternate)
        self.assertEqual(len(alternate["path"]), 2)
        self.assertEqual(alternate["arrowhead_geometry"]["shape"], "open_v")
        self.assertFalse(any(s["id"] == alternate["id"] for s in evidence["strokes"]))

    def test_same_paint_and_end_regions_preserve_distinct_parallel_shafts(self):
        image = draw_sighting_fixture((90, 108))
        evidence, draft = observe_image(image, read_text=False)
        parallel = [edge for edge in draft["connections"] if edge["source"] == "node-44-35"]
        self.assertEqual(len(parallel), 2)
        self.assertEqual(len({(edge["source"], edge["target"], edge["color"], edge["width"])
                              for edge in parallel}), 1)
        self.assertEqual(len({edge["source_anchor"]["offset"] for edge in parallel}), 2)
        kept = {edge["id"] for edge in parallel}
        self.assertEqual(len([s for s in evidence["strokes"] if s["proposal_connection"] in kept]), 2)
