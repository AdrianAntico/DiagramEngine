import math
from pathlib import Path
import tempfile
import unittest

from diagramengine import Code, Diagram, Edge, EdgeParams, Node, NodeParams, Open, Save, Update


class WaypointsTests(unittest.TestCase):
    def fixture(self):
        nodes = [Node(1, "Input", NodeParams=NodeParams(x=20, y=150)),
                 Node("1", "Output", NodeParams=NodeParams(x=500, y=150))]
        return Diagram(nodes, [Edge("route", 1, "1", "Supplied link",
                                    EdgeParams=EdgeParams(waypoints=((-0.0, 1.0000000000000002), (310, 70))))])

    def test_native_and_code_round_trips(self):
        original = self.fixture()
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "route.json"
            Save(original, path)
            result = Open(path)
        for mode in ("concise", "complete"):
            namespace = {}
            exec(Code(result, mode=mode), namespace)
            self.assertEqual(namespace["diagram"], original)
            point = namespace["diagram"]["edges"][0]["EdgeParams"]["waypoints"][0]
            self.assertEqual(math.copysign(1.0, point[0]), -1.0)
            self.assertEqual(point[1].hex(), "0x1.0000000000001p+0")
        self.assertEqual(result["edges"][0]["source"], 1)
        self.assertEqual(result["edges"][0]["target"], "1")

    def test_update_and_legacy_open(self):
        original = self.fixture()
        result = Update(original, target="route", kind="edge", EdgeParams=EdgeParams())
        self.assertEqual(result["edges"][0]["EdgeParams"]["waypoints"], [])
        self.assertEqual(len(original["edges"][0]["EdgeParams"]["waypoints"]), 2)
        result["version"] = 5
        del result["edges"][0]["EdgeParams"]["waypoints"]
        self.assertEqual(Open(result)["edges"][0]["EdgeParams"]["waypoints"], [])
        self.assertEqual(result["version"], 5)

    def test_prepared_typed_edges(self):
        import polars as pl

        nodes = pl.DataFrame({"id": pl.Series("id", [1, "1"], dtype=pl.Object)})
        edges = pl.DataFrame({
            "id": ["pinned"], "source": [1], "target": ["1"],
            "routing": ["orthogonal"], "waypoints": [[[-0.0, 1.0000000000000002]]],
        })
        result = Diagram(nodes, edges)
        edge = result["edges"][0]
        self.assertEqual(edge["source"], 1)
        self.assertEqual(edge["target"], "1")
        self.assertEqual(edge["EdgeParams"]["routing"], "orthogonal")
        point = edge["EdgeParams"]["waypoints"][0]
        self.assertEqual(math.copysign(1.0, point[0]), -1.0)
        self.assertEqual(point[1].hex(), "0x1.0000000000001p+0")

    def test_native_empty_waypoints_cache_rejects_invalid_nonempty_record(self):
        nodes = [Node(1), Node("1")]
        native = Diagram(nodes, [Edge("first", 1, "1"), Edge("second", 1, "1")])
        native["edges"][1]["EdgeParams"]["waypoints"] = [[True, 0]]
        with self.assertRaisesRegex(ValueError, "points"):
            Open(native)

    def test_validation(self):
        for value in (None, [[True, 2]], [[1]], [[1, float("inf")]], [[1, 1000001]],
                      [[1, 2]] * 65, [[1, 2, 3]], {"x": 1, "y": 2}):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "points"):
                Edge("e", 1, "1", EdgeParams=EdgeParams(waypoints=value))


if __name__ == "__main__":
    unittest.main()
