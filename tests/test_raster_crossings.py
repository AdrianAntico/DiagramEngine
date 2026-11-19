"""Verify conservative recovery of two colored strands at one crossing."""

import importlib.util
from io import BytesIO
import unittest

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


BOXES = ((34, 170, 180, 230), (720, 365, 864, 425), (440, 30, 580, 91), (470, 620, 610, 681))
PATHS = (
    ((180, 200), (270, 200), (270, 395), (720, 395)),
    ((499, 91), (499, 280), (540, 280), (540, 620)),
)
COLORS = ("#1c527e", "#aa452b")


def fixture(paths=PATHS, colors=COLORS, junction=None, bidirectional=True, boxes=BOXES):
    from PIL import Image, ImageDraw

    image = Image.new("RGB", (900, 716), "#f7f9fd")
    draw = ImageDraw.Draw(image)
    for box in boxes:
        draw.rectangle(box, fill="#fffcee", outline="#173548", width=3)
    for i, (path, color) in enumerate(zip(paths, colors)):
        draw.line(path, fill=color, width=3, joint="curve")
        tips = [(path[-1], path[-2])]
        if i == 0 and bidirectional:
            tips.append((path[0], path[1]))
        for (x, y), (px, py) in tips:
            dx, dy = (x > px) - (x < px), (y > py) - (y < py)
            draw.polygon([(x, y), (x - 14 * dx - 7 * dy, y - 14 * dy + 7 * dx),
                          (x - 14 * dx + 7 * dy, y - 14 * dy - 7 * dx)], fill=color)
    if junction:
        x, y = junction
        draw.ellipse((x - 7, y - 7, x + 7, y + 7), fill="#112724")
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


@unittest.skipUnless(importlib.util.find_spec("PIL") and importlib.util.find_spec("numpy"),
                     "Raster interpretation needs Pillow and NumPy")
class RasterCrossings(unittest.TestCase):
    def test_recovers_two_attached_routes_including_one_bidirectional(self):
        observations, proposal = observe_image(fixture())
        self.assertEqual(len(proposal["nodes"]), 4)
        edges = {relation["color"]: relation for relation in proposal["connections"]}
        self.assertEqual(set(edges), set(COLORS))
        ids = [f"node-{x}-{y}" for x, y, _, _ in BOXES]
        for index, color in enumerate(COLORS):
            edge = edges[color]
            expected = ids[2 * index:2 * index + 2]
            actual = [edge["source"], edge["target"]]
            if index == 0:
                self.assertEqual(edge["direction"], "bidirectional")
                self.assertEqual(set(actual), set(expected))
            else:
                self.assertEqual(edge["direction"], "directed")
                self.assertEqual(actual, expected)
            bends = PATHS[index][1:-1] if actual == expected else PATHS[index][-2:0:-1]
            self.assertEqual(edge["waypoints"], [list(point) for point in bends])
            self.assertIn("Review", edge["uncertainty"])
        self.assertEqual([item["color_crossing"] for item in observations["strokes"]], [[540, 395]] * 2)
        native = reconstruct(proposal)
        self.assertEqual(len(native["edges"]), 2)
        self.assertEqual(len(native["nodes"]), 4)
        self.assertEqual({edge["EdgeParams"]["routing"] for edge in native["edges"]}, {"orthogonal"})

    def test_abstains_at_monochrome_and_marked_junctions(self):
        for content in (fixture(colors=(COLORS[0], COLORS[0])), fixture(junction=(540, 395))):
            with self.subTest(length=len(content)):
                observations, proposal = observe_image(content)
                self.assertFalse(proposal["connections"])
                self.assertFalse(any("color_crossing" in stroke for stroke in observations["strokes"]))

    def test_straight_crossing_requires_two_visible_independent_strands(self):
        boxes = ((34, 310, 180, 370), (720, 310, 864, 370), (430, 30, 570, 91), (430, 620, 570, 681))
        paths = (((180, 340), (720, 340)), ((500, 91), (500, 620)))
        observations, proposal = observe_image(fixture(paths=paths, boxes=boxes))
        self.assertEqual([item["color_crossing"] for item in observations["strokes"]], [[500, 340]] * 2)
        self.assertEqual(len(proposal["connections"]), 2)
        self.assertEqual({edge["routing"] for edge in proposal["connections"]}, {"straight"})
        for options in ({"colors": (COLORS[0], COLORS[0])}, {"junction": (500, 340)}):
            with self.subTest(options=options):
                observations, proposal = observe_image(fixture(paths=paths, boxes=boxes, **options))
                self.assertEqual(proposal["connections"], [])
                self.assertEqual(observations["strokes"], [])


if __name__ == "__main__":
    unittest.main()
