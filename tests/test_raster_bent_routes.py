"""Exercise observed turn geometry, enclosures, and ambiguous crossings."""

import importlib.util
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from diagramengine import Code, Open, Save
from diagramengine.raster_reconstruction import interpret_image, observe_image
from diagramengine.reconstruction import reconstruct


BOXES = {
    "Ingress": (34, 105, 184, 158),
    "Validate": (336, 196, 482, 256),
    "Fallback": (615, 105, 793, 161),
    "Archive": (665, 365, 825, 430),
    "Index": (336, 404, 482, 458),
    "Route": (48, 535, 196, 594),
    "Retry": (612, 535, 816, 594),
    "Handoff": (350, 580, 494, 643),
}
ELBOWS = (
    ((184, 130), (246, 130), (246, 224), (336, 224)),
    ((615, 137), (543, 137), (543, 214), (482, 214)),
    ((482, 236), (570, 236), (570, 396), (665, 396)),
    ((196, 565), (230, 565), (230, 620), (350, 620)),
    ((401, 404), (401, 331), (690, 331), (690, 365)),
)


def write_fixture(path, labels=False):
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new("RGB", (914, 700), "#f7f9fd")
    draw = ImageDraw.Draw(image)
    ink = "#17456e"
    font_path = Path(os.environ.get("SystemRoot", "C:/Windows")) / "Fonts/arial.ttf"
    font = ImageFont.truetype(font_path, 24) if labels else None
    draw.rectangle((283, 35, 864, 488), fill="#ecf3fa", outline="#205988", width=2)
    if font:
        draw.text((310, 62), "Routing operations", font=font, fill=ink)
    for name, box in BOXES.items():
        draw.rectangle(box, fill="#fffcee", outline=ink, width=3)
        if font:
            x, y, right, bottom = box
            draw.text(((x + right) // 2, (y + bottom) // 2), name, fill=ink, font=font, anchor="mm")
    for index, route in enumerate(ELBOWS):
        draw.line(route, fill=ink, width=3, joint="curve")
        if index != 3:
            (x, y), (px, py) = route[-1], route[-2]
            dx, dy = (x > px) - (x < px), (y > py) - (y < py)
            draw.polygon([(x, y), (x - 14 * dx - 7 * dy, y - 14 * dy + 7 * dx),
                          (x - 14 * dx + 7 * dy, y - 14 * dy - 7 * dx)], fill=ink)
    image.save(path)


def by_position(name):
    x, y, _, _ = BOXES[name]
    return f"node-{x}-{y}"


@unittest.skipUnless(importlib.util.find_spec("PIL") and importlib.util.find_spec("numpy"),
                     "Raster interpretation needs Pillow and NumPy")
class RasterBentRoutes(unittest.TestCase):
    def test_observed_elbows_survive_native_open_and_code(self):
        with TemporaryDirectory() as root:
            image = Path(root) / "routing.png"
            write_fixture(image)
            observations, proposal = observe_image(image.read_bytes())
            self.assertEqual(interpret_image(image), proposal)
            self.assertEqual(len(proposal["nodes"]), len(BOXES) + 1)
            regions = {record["id"]: record for record in observations["regions"]}
            self.assertEqual(regions[by_position("Validate")]["containing_region"], "node-283-35")
            pairs = {(row["source"], row["target"]): row for row in proposal["connections"]}
            self.assertEqual(set(pairs), {
                (by_position("Ingress"), by_position("Validate")),
                (by_position("Fallback"), by_position("Validate")),
            })
            for pair, bends, sides in (
                (("Ingress", "Validate"), ELBOWS[0][1:-1], ("right", "left")),
                (("Fallback", "Validate"), ELBOWS[1][1:-1], ("left", "right")),
            ):
                with self.subTest(pair=pair):
                    record = pairs[tuple(map(by_position, pair))]
                    self.assertEqual(record["routing"], "orthogonal")
                    self.assertEqual(record["waypoints"], [list(point) for point in bends])
                    self.assertEqual((record["source_anchor"]["side"], record["target_anchor"]["side"]), sides)
                    self.assertEqual(record["direction"], "directed")
            headless = [row for row in observations["strokes"] if row["proposal_connection"] is None]
            self.assertEqual(len(headless), 1)
            self.assertEqual(headless[0]["axis"], "orthogonal")
            self.assertEqual([end["region"] for end in headless[0]["ends"]],
                             [by_position("Route"), by_position("Handoff")])
            self.assertEqual(headless[0]["path"][1:-1], [list(point) for point in ELBOWS[3][1:-1]])
            faithful = reconstruct(proposal)
            redesigned = reconstruct(proposal, "redesign")
            self.assertEqual([(edge["id"], edge["source"], edge["target"]) for edge in faithful["edges"]],
                             [(edge["id"], edge["source"], edge["target"]) for edge in redesigned["edges"]])
            self.assertTrue(all(edge["EdgeParams"]["waypoints"] for edge in faithful["edges"]))
            self.assertTrue(all(not edge["EdgeParams"]["waypoints"] for edge in redesigned["edges"]))
            native = Path(root) / "routing.diagram.json"
            Save(faithful, native)
            self.assertEqual(Open(native), faithful)
            world = {}
            exec(Code(faithful), world)
            self.assertEqual(world["diagram"], faithful)


if __name__ == "__main__":
    unittest.main()
