"""Review short, wall-attached arrowheads without inventing native links."""

from importlib.util import find_spec
from io import BytesIO
import json
from pathlib import Path
from unittest import TestCase, skipUnless

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from diagramengine.reconstruction_crossing_review import crossing_review_ledger
from diagramengine.reconstruction_scene import build_source_scene


def drawing(variant, transform=None):
    from PIL import Image, ImageDraw

    image = Image.new("RGB", (720, 363), "#f8faf9")
    pen = ImageDraw.Draw(image)
    ink = "#293845"
    pen.line(((105, 115), (105, 231), (530, 231), (530, 242)), fill=ink)
    pen.line(((620, 116), (620, 181), (241, 181), (241, 242)), fill=ink)
    pen.line(((237, 233), (241, 242), (245, 233)), fill=ink)
    if variant not in ("plain", "textured"):
        pen.line(((526, 233), (530, 242), (534, 233)), fill=ink)
    if variant == "junction":
        pen.ellipse((237, 227, 245, 235), fill=ink)
    if variant == "textured":
        for x, y in ((526, 234), (532, 234), (525, 236), (533, 236), (528, 239), (534, 240)):
            pen.point((x, y), fill=ink)
    if variant == "detached":
        pen.line((525, 241, 535, 241), fill="#f8faf9")
    for box in ((27, 30, 178, 115), (540, 35, 683, 116), (175, 242, 349, 323), (453, 242, 605, 323)):
        pen.rectangle(box, fill="#edf4f3", outline=ink)
    if transform is not None:
        image = image.transpose(transform)
    pixels = BytesIO()
    image.save(pixels, "PNG")
    return pixels.getvalue()


def choices(observations, proposal):
    scene = build_source_scene(observations, proposal)
    coordinate = scene["coordinate_frame"]
    frame = {key: coordinate[key] for key in ("width", "height", "native_units_per_pixel")}
    ledger = [{"id": witness["id"], "code": "source_crossing_unresolved", "source_evidence": witness}
              for witness in scene["ambiguities"]]
    native = reconstruct(proposal)
    return crossing_review_ledger(ledger, native, frame, coordinate), native


@skipUnless(find_spec("PIL") and find_spec("numpy"), "Offline raster needs Pillow and NumPy")
class RasterShortTerminalCrossings(TestCase):
    def test_inventory_heads_are_preserved_as_review_only(self):
        target = Path(__file__).parent / "fixtures/reconstruction-benchmark/specimen-inventory-scan.png"
        observations, proposal = observe_image(target.read_bytes(), read_text=False)
        ledger, native = choices(observations, proposal)
        self.assertEqual(len(native["edges"]), 4)
        witness, = observations["topology_ambiguities"]
        self.assertEqual(witness["kind"], "unresolved_short_terminal_crossing")
        self.assertEqual(witness["id"], "crossing-422-298")
        self.assertEqual(json.loads(json.dumps(observations)), observations)
        routes = [row["connection"] for row in ledger[0]["crossing_review"]["candidates"]]
        self.assertCountEqual(
            [(route["source"], route["target"], route["direction"], route["waypoints"]) for route in routes],
            [("node-29-102", "node-639-308", "directed", [[124, 298], [680, 298]]),
             ("node-639-102", "node-330-308", "directed", [[737, 252], [422, 252]])],
        )

    def test_independent_wall_terminals_and_negative_shapes(self):
        for variant in ("clean", "plain", "textured", "junction", "detached"):
            with self.subTest(variant=variant):
                observations, proposal = observe_image(drawing(variant), read_text=False)
                self.assertEqual(len(proposal["nodes"]), 4)
                self.assertEqual(proposal["connections"], [])
                witnesses = observations["topology_ambiguities"]
                self.assertEqual(len(witnesses), int(variant == "clean"))
                if witnesses:
                    self.assertEqual(witnesses[0]["kind"], "unresolved_short_terminal_crossing")
                    self.assertEqual(witnesses[0]["id"], "crossing-241-231")

    def test_same_wall_measurement_works_on_the_other_axis(self):
        from PIL import Image

        observations, proposal = observe_image(
            drawing("clean", Image.Transpose.ROTATE_90), read_text=False,
        )
        self.assertEqual(proposal["connections"], [])
        witness, = observations["topology_ambiguities"]
        self.assertEqual(witness["id"], "crossing-231-478")
        self.assertEqual(witness["kind"], "unresolved_short_terminal_crossing")
