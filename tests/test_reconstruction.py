"""Structured proposal qualification against the installed DiagramEngine package."""
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from diagramengine import Code, Export, Open, Save, Update
from diagramengine.reconstruction import proposal_schema, reconstruct


def reference_proposal():
    return {
        "title": "Image-inferred event flow",
        "background": "#f8fafc",
        "nodes": [
            {"id": "perimeter", "label": "Perimeter", "x": 50.25, "y": 36,
             "width": 310, "height": 330, "shape": "group"},
            {"id": 1, "label": "Entr\u00e9e \u2192 capture", "x": 73.125, "y": 175,
             "width": 140, "height": 66, "shape": "rectangle", "parent": "perimeter",
             "fill": "#123336", "text_color": "#123836", "border_width": 1.25},
            {"id": "1", "label": "Store observation", "x": 146, "y": 272,
             "width": 158, "height": 58, "shape": "database", "parent": "perimeter",
             "uncertainty": "First character partly hidden"},
            {"id": "read", "label": "Dashboard", "x": 401, "y": 140,
             "width": 158, "height": 58, "shape": "roundrect"},
        ],
        "connections": [
            {"id": "write", "source": 1, "target": "1", "label": "confirmed", "direction": "directed",
             "arrowhead": "arrow", "routing": "orthogonal", "waypoints": [[143.125, 251], [179.18, 251]],
             "source_anchor": {"side": "bottom", "offset": 0.5},
             "target_anchor": {"side": "top", "offset": 0.21}},
            {"id": "feedback", "source": "1", "target": "read", "direction": "undirected",
             "uncertainty": "End of line partly hidden but seems to touch Dashboard"},
        ],
    }


def technical_proposal():
    path = Path(__file__).parent / "fixtures" / "structured-technical-proposal.json"
    return json.loads(path.read_text(encoding="utf-8"))


class ReconstructionTests(unittest.TestCase):
    def test_redesign_keeps_confirmed_vertical_flow_and_attached_feedback(self):
        proposal = {
            "title": "Review and return",
            "nodes": [{"id": name, "label": name, "x": 80, "y": 120 * index,
                       "width": 105, "height": 56}
                      for index, name in enumerate(("Start", "Record", "Review", "Accepted", "Done"))],
            "connections": [{"id": f"forward-{index}", "source": source, "target": target,
                             "direction": "directed"}
                            for index, (source, target) in enumerate((
                                ("Start", "Record"), ("Record", "Review"), ("Review", "Accepted"),
                                ("Accepted", "Done")))],
        }
        proposal["connections"].append({
            "id": "return", "source": "Review", "target": "Record", "direction": "directed",
            "label": "Revise", "source_anchor": {"side": "left", "offset": 0.4},
            "target_anchor": {"side": "left", "offset": 0.75},
        })
        redesign = reconstruct(proposal, "redesign")
        faithful = reconstruct(proposal, "faithful")
        self.assertEqual(redesign["LayoutParams"]["direction"], "TB")
        positions = [node["NodeParams"]["y"] for node in redesign["nodes"]]
        self.assertEqual(positions, sorted(set(positions)))
        self.assertEqual([(edge["id"], edge["source"], edge["target"], edge["label"]) for edge in redesign["edges"]],
                         [(edge["id"], edge["source"], edge["target"], edge["label"]) for edge in faithful["edges"]])
        for end, offset in (("source", 0.4), ("target", 0.75)):
            edge = redesign["edges"][-1]
            port_id = edge["EdgeParams"][end + "_port"]
            node = next(item for item in redesign["nodes"] if item["id"] == edge[end])
            port = next(item for item in node["ports"] if item["id"] == port_id)
            self.assertEqual((port["side"], port["offset"]), ("left", offset))

    def test_caption_review_preserves_confirmed_layout(self):
        supplied = reference_proposal()
        expected = reconstruct(supplied, "redesign")
        supplied["connections"][0]["caption_uncertainty"] = "Please verify the visible caption."
        result = reconstruct(supplied, "redesign")
        self.assertEqual(result["nodes"], expected["nodes"])
        self.assertEqual(result["edges"][0]["EdgeParams"], expected["edges"][0]["EdgeParams"])
        self.assertEqual(result["edges"][0]["metadata"], {
            "reconstructionUncertainty": "Please verify the visible caption.",
            "reconstructionReviewScope": "caption",
        })
        del supplied["connections"][0]["label"]
        with self.assertRaisesRegex(ValueError, "requires a supplied caption"):
            reconstruct(supplied)

    def test_faithful_preserves_authored_values_and_roundtrips(self):
        original = reference_proposal()
        proposal = deepcopy(original)
        diagram = reconstruct(proposal)
        self.assertEqual(proposal, original)
        self.assertEqual(diagram, reconstruct(proposal))
        self.assertEqual(diagram["ThemeParams"]["background"], "#f8fafc")
        container, source, store, _ = diagram["nodes"]
        self.assertEqual(container["NodeParams"]["shape"], "group")
        self.assertEqual(source["NodeParams"]["parent"], "perimeter")
        self.assertEqual(source["NodeParams"]["x"], 22.875)
        self.assertEqual(source["NodeParams"]["y"], 139)
        self.assertEqual(source["NodeStyleParams"]["border_width"], 1.25)
        self.assertEqual(store["metadata"]["reconstructionUncertainty"], original["nodes"][2]["uncertainty"])
        self.assertEqual(source["label"], original["nodes"][1]["label"])
        self.assertEqual(source["ImageParams"]["src"], "")
        write, feedback = diagram["edges"]
        self.assertEqual([write["source"], write["target"]], [1, "1"])
        self.assertEqual(write["EdgeParams"]["arrowhead"], "arrow")
        self.assertEqual(write["EdgeParams"]["waypoints"], original["connections"][0]["waypoints"])
        self.assertEqual(write["EdgeParams"]["source_port"], source["ports"][0]["id"])
        self.assertEqual(source["ports"][0]["side"], "bottom")
        self.assertEqual(source["ports"][0]["offset"], 0.5)
        self.assertEqual(write["EdgeParams"]["target_port"], store["ports"][0]["id"])
        self.assertEqual(store["ports"][0]["offset"], 0.21)
        self.assertEqual(feedback["EdgeParams"]["arrowhead"], "none")
        self.assertEqual(feedback["metadata"]["reconstructionUncertainty"], original["connections"][1]["uncertainty"])
        update = Update(diagram, target=1, label="Retitle capture")
        self.assertEqual(update["nodes"][1]["label"], "Retitle capture")
        self.assertEqual(update["nodes"][2], diagram["nodes"][2])
        self.assertEqual(update["edges"], diagram["edges"])
        with TemporaryDirectory() as temp:
            path = Path(temp) / "diagram.json"
            Save(update, path)
            self.assertEqual(Open(path), update)
            Export(update, Path(temp) / "diagram.html", "html")
        scope = {}
        exec(Code(update), scope)
        self.assertEqual(scope["diagram"], update)

    def test_redesign_preserves_topology_and_detaches_geometry(self):
        proposal = reference_proposal()
        faithful = reconstruct(proposal)
        redesign = reconstruct(proposal, "redesign")
        self.assertNotEqual(redesign["id"], faithful["id"])
        identity_and_labels = lambda diagram: [(node["id"], node["label"], node["NodeParams"]["parent"])
                                               for node in diagram["nodes"]]
        self.assertEqual(identity_and_labels(redesign), identity_and_labels(faithful))
        topology = lambda diagram: [(edge["id"], edge["source"], edge["target"], edge["label"],
                                     edge["EdgeParams"]["direction"], edge["EdgeParams"]["arrowhead"],
                                     edge["metadata"]) for edge in diagram["edges"]]
        self.assertEqual(topology(redesign), topology(faithful))
        self.assertNotEqual(redesign["nodes"][1]["NodeParams"], faithful["nodes"][1]["NodeParams"])
        self.assertEqual(redesign["nodes"][1]["NodeStyleParams"]["color"], "#ffffff")
        self.assertEqual(redesign["edges"][0]["EdgeParams"]["routing"], "orthogonal")
        self.assertEqual(redesign["edges"][0]["EdgeParams"]["waypoints"], [])
        self.assertEqual(faithful["nodes"][1]["ports"][0]["side"], "bottom")
        self.assertEqual(faithful["nodes"][2]["ports"][0]["side"], "top")
        for role, node_index, side in [("source", 1, "right"), ("target", 2, "left")]:
            port_id = redesign["edges"][0]["EdgeParams"][role + "_port"]
            port = next(port for port in redesign["nodes"][node_index]["ports"] if port["id"] == port_id)
            self.assertEqual(port["side"], side)
            self.assertEqual(port["offset"], faithful["nodes"][node_index]["ports"][0]["offset"])
        self.assertEqual(redesign["metadata"]["reconstruction"]["proposal_sha256"],
                         faithful["metadata"]["reconstruction"]["proposal_sha256"])
        proposal["connections"].pop()
        self.assertEqual(reconstruct(proposal, "redesign")["nodes"], redesign["nodes"])

    def test_refuses_unsupported_inferred_values(self):
        original = reference_proposal()
        for collection, index, replacement, explanation in [
            ("nodes", 0, {"shape": "image"}, "unsupported text"),
            ("nodes", 1, {"id": True}, "safe integer"),
            ("nodes", 1, {"id": 2**53}, "safe integer"),
            ("nodes", 1, {"id": 1.2}, "safe integer"),
            ("nodes", 0, {"style": "<svg/onload=1>"}, "unknown fields"),
            ("nodes", 0, {"fill": "url(javascript:1)"}, "unsupported text"),
            ("nodes", 0, {"x": float("nan")}, "finite number"),
            ("nodes", 0, {"width": True}, "expected number"),
            ("nodes", 0, {"label": "\x00"}, "portable Unicode"),
            ("nodes", 0, {"uncertainty": "   "}, "cannot be blank"),
            ("nodes", 0, {"uncertainty": chr(0x1F4AC) * 301}, "Studio review limit"),
            ("nodes", 0, {"parent": "perimeter"}, "Container cycle"),
            ("connections", 0, {"waypoints": [[100, 200, 300]]}, "array length"),
            ("connections", 0, {"target": "missing"}, "both endpoints"),
            ("connections", 0, {"id": "feedback"}, "Duplicate edge"),
            ("connections", 1, {"arrowhead": "arrow"}, "undirected"),
            ("connections", 0, {"source_anchor": {"side": "bottom", "offset": -1}}, "finite number"),
        ]:
            with self.subTest(replacement=replacement):
                proposal = deepcopy(original)
                proposal[collection][index].update(replacement)
                with self.assertRaisesRegex(ValueError, explanation):
                    reconstruct(proposal)
        with self.assertRaisesRegex(ValueError, "faithful or redesign"):
            reconstruct(original, "anything")

    def test_technical_content_named_ports_and_explicit_polygon(self):
        proposal = technical_proposal()
        for mode in ("faithful", "redesign"):
            with self.subTest(mode=mode):
                result = reconstruct(proposal, mode)
                group, verifier, registry, review = result["nodes"]
                self.assertEqual([verifier["id"], registry["id"]], [1, "1"])
                self.assertEqual(verifier["NodeContentParams"]["details"], proposal["nodes"][1]["content"]["details"])
                self.assertEqual(registry["NodeContentParams"]["kind"], "erd-entity")
                self.assertEqual(review["NodeParams"]["vertices"], proposal["nodes"][3]["vertices"])
                named = {port["id"]: port for port in verifier["ports"]}
                self.assertEqual(named["signed"]["value_type"], "attestation-v1")
                self.assertEqual(named["signed"]["side"], "right")
                self.assertEqual(named["signed"]["max_connections"], 1)
                self.assertEqual(named["reference-port-1"]["max_connections"], 0)
                self.assertEqual(named["reference-port-1"]["offset"], 0.125)
                commit, follow = result["edges"]
                self.assertEqual([commit["EdgeParams"]["source_port"], commit["EdgeParams"]["target_port"]],
                                 ["signed", "evidence"])
                self.assertNotEqual(follow["EdgeParams"]["source_port"], "reference-port-1")
                scope = {}
                exec(Code(result), scope)
                self.assertEqual(scope["diagram"], result)

    def test_technical_visual_proposal_refuses_mismatched_constraints(self):
        for problem, match in [
            ("two attachments", "named port or a positional anchor"),
            ("unknown port", "declared port on this endpoint"),
            ("collision at declared port", "identify it by name"),
            ("invalid name", "unsupported text"),
            ("oversized name", "unsupported text"),
            ("capacity", "Port capacity exceeded"),
            ("type", "Declared port value types must match"),
            ("wrong direction", "incompatible endpoint port"),
            ("polygon", "normalized vertices"),
            ("group body", "regular diagram node"),
        ]:
            with self.subTest(problem=problem):
                proposal = technical_proposal()
                source_port = proposal["nodes"][1]["ports"][0]
                edge = proposal["connections"][0]
                if problem == "two attachments":
                    edge["source_anchor"] = {"side": "right", "offset": 0.6}
                elif problem == "unknown port":
                    edge["source_port"] = "absent"
                elif problem == "collision at declared port":
                    del edge["source_port"]
                    edge["source_anchor"] = {"side": "right", "offset": 0.375}
                elif problem in ("invalid name", "oversized name"):
                    source_port["id"] = "release.out" if problem == "invalid name" else "x" * 65
                    edge["source_port"] = source_port["id"]
                elif problem == "capacity":
                    source_port["max_connections"] = 0
                elif problem == "type":
                    source_port["value_type"] = "different-v1"
                elif problem == "wrong direction":
                    source_port["direction"] = "input"
                elif problem == "polygon":
                    del proposal["nodes"][3]["vertices"]
                elif problem == "group body":
                    proposal["nodes"][0]["content"] = {"kind": "service", "details": "Invalid compartment"}
                with self.assertRaisesRegex(ValueError, match):
                    reconstruct(proposal)

    def test_redesign_fits_compact_technical_content_before_layout(self):
        proposal = technical_proposal()
        proposal["nodes"][1].update(width=100, height=30, label="Verify")
        faithful = reconstruct(proposal)
        redesign = reconstruct(proposal, "redesign")
        observed, reflowed = faithful["nodes"][1], redesign["nodes"][1]
        self.assertEqual(observed["NodeParams"]["height"], 30)
        self.assertGreater(reflowed["NodeParams"]["height"], 90)
        self.assertEqual(reflowed["NodeContentParams"], observed["NodeContentParams"])
        self.assertEqual(redesign["edges"][0]["EdgeParams"]["source_port"], "signed")

    def test_redesign_keeps_inferred_anchors_distinct_from_declared_ports(self):
        proposal = technical_proposal()
        proposal["connections"][1]["source_anchor"]["offset"] = 0.375
        redesign = reconstruct(proposal, "redesign")
        ports = {port["id"]: port for port in redesign["nodes"][1]["ports"]}
        inferred = ports[redesign["edges"][1]["EdgeParams"]["source_port"]]
        self.assertEqual((inferred["side"], inferred["offset"]), ("bottom", 0.375))
        self.assertEqual(ports["signed"]["max_connections"], 1)

    def test_redesign_can_name_an_inferred_port_after_repeated_collisions(self):
        proposal = technical_proposal()
        base = "reflow-right-reference-port-2"
        proposal["nodes"][1]["ports"].extend(
            {"id": identity, "side": "top", "offset": 0.1}
            for identity in [base, *(f"{base}-{index}" for index in range(2, 9))]
        )
        redesign = reconstruct(proposal, "redesign")
        self.assertEqual(redesign["edges"][1]["EdgeParams"]["source_port"], f"{base}-9")

    def test_provider_schema_is_detached(self):
        schema = proposal_schema()
        schema["properties"]["nodes"]["items"]["required"].clear()
        self.assertIn("id", proposal_schema()["properties"]["nodes"]["items"]["required"])


if __name__ == "__main__":
    unittest.main()
