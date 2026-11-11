import math
from pathlib import Path
import tempfile
import unittest

from diagramengine import CopySection, Diagram, Edge, EdgeParams, Node, NodeParams, Open, PasteSection, Save, ThemeParams


class NamedComponentTests(unittest.TestCase):
    def test_detached_named_component(self):
        source = Diagram(
            [Node("group", "Validation", NodeParams=NodeParams(shape="group", x=20, y=30)),
             Node(1, "Input", NodeParams=NodeParams(parent="group", x=10, y=30)),
             Node("1", "Output", NodeParams=NodeParams(parent="group", x=220, y=30)),
             Node("external", "Outside", NodeParams=NodeParams(x=550, y=70))],
            [Edge("internal", 1, "1", EdgeParams=EdgeParams(waypoints=[(220, -0.0)]),
                  metadata={"ulp": 1.0000000000000002}),
             Edge("external-link", "1", "external")],
            title="Source document",
        )
        component = CopySection(source, ["group"], title="  Source validation  ")
        self.assertEqual(component["title"], "Source validation")
        self.assertEqual(source["title"], "Source document")
        self.assertEqual([e["id"] for e in component["edges"]], ["internal"])
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "validation.diagram.json"
            Save(component, path)
            component = Open(path)
        self.assertEqual(math.copysign(1.0, component["edges"][0]["EdgeParams"]["waypoints"][0][1]), -1)
        destination = Diagram([Node("existing", "Existing")], title="Destination",
                              ThemeParams=ThemeParams(mode="ink"))
        inserted = PasteSection(destination, component, 300, 200)
        self.assertEqual(inserted["nodes"][0], destination["nodes"][0])
        self.assertEqual(inserted["ThemeParams"], destination["ThemeParams"])
        self.assertEqual(inserted["title"], "Destination")
        self.assertEqual(len(inserted["nodes"]), 4)
        internal = inserted["edges"][0]
        self.assertEqual(internal["source"], inserted["nodes"][2]["id"])
        self.assertEqual(internal["target"], inserted["nodes"][3]["id"])
        self.assertNotEqual(internal["source"], internal["target"])
        self.assertEqual(internal["metadata"]["ulp"].hex(), "0x1.0000000000001p+0")
        self.assertEqual(internal["EdgeParams"]["waypoints"], [[500, 170]])
        with self.assertRaisesRegex(ValueError, "Component title"):
            CopySection(source, ["group"], title=" ")


if __name__ == "__main__":
    unittest.main()
