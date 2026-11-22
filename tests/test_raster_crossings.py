"""Verify conservative recovery of two colored strands at one crossing."""

import importlib.util
from io import BytesIO
import unittest

from diagramengine.raster_reconstruction import observe_image
from diagramengine.raster_routes import _Segment, _crossing_paths, _trace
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
        draw.ellipse((x - 7, y - 7, x + 7, y + 7), fill=colors[0])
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
        for mark in (None, (540, 395)):
            with self.subTest(mark=mark):
                content = fixture(colors=(COLORS[0], COLORS[0]), junction=mark)
                observations, proposal = observe_image(content)
                self.assertFalse(proposal["connections"])
                self.assertFalse(any("color_crossing" in stroke for stroke in observations["strokes"]))
                ambiguities = observations["topology_ambiguities"]
                if mark:
                    self.assertFalse(ambiguities)
                else:
                    self.assertEqual(len(ambiguities), 1)
                    self.assertEqual(ambiguities[0]["bounds"], [531, 386, 19, 19])
                    self.assertEqual(ambiguities[0]["alternatives"],
                                     ["two_straight_through_strands", "undetermined_junction"])
                    self.assertEqual(len(ambiguities[0]["straight_through"]), 2)

    def test_tracks_two_strands_across_three_crossings(self):
        boxes = (BOXES[0], (720, 520, 864, 580), (430, 30, 570, 91), (430, 620, 570, 681))
        paths = (((180, 200), (640, 200), (640, 395), (340, 395), (340, 550), (720, 550)),
                 ((500, 91), (500, 620)))
        observations, proposal = observe_image(fixture(paths=paths, boxes=boxes, bidirectional=False))
        self.assertEqual([(edge["source"], edge["target"], edge["direction"]) for edge in proposal["connections"]],
                         [("node-34-170", "node-720-520", "directed"), ("node-430-30", "node-430-620", "directed")])
        for stroke in observations["strokes"]:
            self.assertEqual(stroke["color_crossing"], [500, 200])
            self.assertEqual(stroke["additional_color_crossings"], [[500, 395], [500, 550]])
        native = reconstruct(proposal)
        self.assertEqual([edge["EdgeParams"]["waypoints"] for edge in native["edges"]],
                         [[list(point) for point in paths[0][1:-1]], []])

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

    def test_routes_can_share_a_color_without_sharing_a_strand(self):
        boxes = ((34, 310, 180, 370), (720, 310, 864, 370),
                 (220, 30, 340, 91), (220, 620, 340, 681),
                 (530, 30, 650, 91), (530, 620, 650, 681))
        paths = (((180, 340), (720, 340)), ((280, 91), (280, 620)), ((590, 91), (590, 620)))
        colors = ("#3a707b", "#2a4679", "#2a4679")
        observations, proposal = observe_image(fixture(paths=paths, boxes=boxes, colors=colors, bidirectional=False))
        expected = {(f"node-{a[0]}-{a[1]}", f"node-{b[0]}-{b[1]}", "directed")
                    for a, b in zip(boxes[::2], boxes[1::2])}
        self.assertEqual({(edge["source"], edge["target"], edge["direction"])
                          for edge in proposal["connections"]}, expected)
        self.assertEqual(len(proposal["connections"]), len(expected))
        crossing = next(stroke for stroke in observations["strokes"] if stroke.get("additional_color_crossings"))
        self.assertEqual(crossing["color_crossing"], [280, 340])
        self.assertEqual(crossing["additional_color_crossings"], [[590, 340]])
        for options in ({"junction": (280, 340)}, {"colors": (colors[0],) * 3}):
            with self.subTest(options=options):
                disputed = {"colors": colors, **options}
                _, unresolved = observe_image(fixture(paths=paths, boxes=boxes, bidirectional=False, **disputed))
                self.assertEqual(unresolved["connections"], [])

    def test_multiple_same_color_crossings_retain_review_routes_without_adding_links(self):
        boxes = ((34, 310, 180, 370), (720, 310, 864, 370),
                 (220, 30, 340, 91), (220, 620, 340, 681),
                 (530, 30, 650, 91), (530, 620, 650, 681))
        paths = (((180, 340), (720, 340)), ((280, 91), (280, 620)), ((590, 91), (590, 620)))
        options = {"paths": paths, "boxes": boxes, "colors": (COLORS[0],) * 3, "bidirectional": False}
        observations, proposal = observe_image(fixture(**options), read_text=False)
        self.assertFalse(proposal["connections"])
        self.assertEqual([item["id"] for item in observations["topology_ambiguities"]],
                         ["crossing-280-340", "crossing-590-340"])
        for crossing in observations["topology_ambiguities"]:
            self.assertEqual(crossing["kind"], "unresolved_orthogonal_crossing")
            for route in crossing["straight_through"]:
                self.assertEqual([end["arrowhead"] for end in route["ends"]], [False, True])
        evidence, blocked = observe_image(fixture(**options, junction=(280, 340)), read_text=False)
        self.assertFalse(blocked["connections"])
        self.assertFalse(evidence["topology_ambiguities"])

    def test_closed_wire_cycle_has_no_reviewable_through_route(self):
        segment = _Segment(0, 200, 180, 720, 3)
        loop = [_Segment(0, 100, 400, 560, 3), _Segment(0, 330, 400, 560, 3),
                _Segment(1, 400, 100, 330, 3), _Segment(1, 560, 100, 330, 3)]
        strands, crossings = _crossing_paths([segment, *loop], limit=6)
        self.assertEqual(len(crossings), 2)
        self.assertEqual(strands, [[segment], loop])
        self.assertEqual(_trace(strands[0]), [(180, 200), (720, 200)])
        self.assertIsNone(_trace(strands[1]))


if __name__ == "__main__":
    unittest.main()
