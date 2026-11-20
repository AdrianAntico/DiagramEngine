import math
import tempfile
import unittest
from pathlib import Path

from diagramengine import CompareRevisions, Diagram, Edge, EdgeParams, Node, NodeParams, Open, Port, ReconcileRevisions, Save, Update


class RevisionReview(unittest.TestCase):
    def setUp(self):
        self.base = Diagram(id="revision-review", nodes=[
            Node(1, "Numeric", NodeParams(x=0, y=0), metadata={"value": 0.0}),
            Node("1", "String", NodeParams(x=220, y=0)),
            Node("archive", "Archive", NodeParams(x=440, y=0)),
        ])

    def test_reports_by_typed_identity_and_paths(self):
        reviewed = Update(self.base, 1, metadata={"value": -0.0})
        reviewed = Update(reviewed, "1", label="Reviewed")
        reviewed = Update(reviewed, title="Release review", remove_nodes=["archive"],
                          nodes=[Node("new", "New")], edges=[Edge(1, 1, "1")])
        reviewed["nodes"].reverse()
        changes = CompareRevisions(self.base, reviewed)
        self.assertEqual([c["change"] for c in changes],
                         ["updated", "updated", "updated", "removed", "added", "reordered", "added"])
        self.assertEqual(changes[1]["id"], 1)
        self.assertEqual(changes[1]["path"], ["metadata", "value"])
        self.assertEqual(math.copysign(1.0, changes[1]["after"]), -1)
        self.assertEqual(changes[2]["id"], "1")
        self.assertEqual(changes[5]["after"], ["new", "1", 1])

    def test_reconcile_and_reopen_without_modifying_inputs(self):
        reviewed = Update(self.base, 1, NodeParams=NodeParams(x=109, y=3),
                          metadata={"value": -0.0, "next": math.nextafter(1.0, 2.0)})
        incoming = Update(self.base, "1", label="Incoming annotation")
        incoming = Update(incoming, edges=[Edge("link", 1, "1")])
        base_snapshot = Open(self.base)
        result = ReconcileRevisions(self.base, reviewed, incoming)
        self.assertEqual(result["status"], "ready")
        self.assertIsNone(result["conflict"])
        self.assertEqual(result["document"]["edges"], incoming["edges"])
        self.assertEqual(result["document"]["nodes"][1], incoming["nodes"][1])
        with tempfile.TemporaryDirectory() as folder:
            saved = Path(folder) / "ready.diagram.json"
            Save(result["document"], saved)
            reopened = Open(saved)
            self.assertEqual(CompareRevisions(reopened, result["document"]), [])
            self.assertEqual(reopened["nodes"][0]["metadata"]["next"].hex(), "0x1.0000000000001p+0")
            self.assertEqual(math.copysign(1.0, reopened["nodes"][0]["metadata"]["value"]), -1)
        self.assertEqual(self.base, base_snapshot)
        adopted = ReconcileRevisions(self.base, reviewed, result["document"])
        self.assertEqual(adopted["changes"], [])

    def test_reports_overlap_and_invalid_graph_without_partial_result(self):
        reviewed = Update(self.base, 1, label="Reviewed")
        changed = Update(self.base, 1, label="Incoming")
        removed = Update(self.base, remove_nodes=[1])
        for incoming, present, current in [(changed, True, "Incoming"), (removed, False, None)]:
            with self.subTest(present=present):
                result = ReconcileRevisions(self.base, reviewed, incoming)
                self.assertIsNone(result["document"])
                self.assertEqual(result["changes"], [])
                conflict = result["conflict"]
                self.assertEqual(conflict["reason"], "overlapping_edit")
                self.assertEqual(conflict["operation"]["id"], 1)
                self.assertEqual(conflict["operation"]["path"], ["label"])
                self.assertEqual(conflict["incoming_present"], present)
                self.assertEqual(conflict["incoming"], current)
        connected = Update(self.base, edges=[Edge("new-edge", 1, "1")])
        result = ReconcileRevisions(self.base, connected, removed)
        self.assertEqual(result["conflict"]["reason"], "invalid_combination")
        self.assertIn("Dangling edge endpoint", result["conflict"]["message"])
        self.assertIsNone(result["document"])

    def test_decisions_bind_current_conflict_values_and_keep_independent_edits(self):
        base = Update(self.base, metadata={"release": "old", "value": 1.0, "remove": None})
        visual = Update(base, 1, label="Reviewed label", NodeParams=NodeParams(x=30, y=11))
        visual = Update(visual, metadata={"release": "visual", "value": -0.0})
        incoming = Update(base, 1, label="Source label")
        incoming = Update(incoming, "1", label="Updated string identity")
        incoming = Update(incoming, metadata={"release": "source", "value": 0.0, "remove": None,
                                               "source_record": {"exact": math.nextafter(1.0, 2.0)}})
        release = ReconcileRevisions(base, visual, incoming)["conflict"]
        self.assertEqual(release["metadata_key"], "release")
        decisions = [{"conflict": release, "choice": "source"}]
        number = ReconcileRevisions(base, visual, incoming, decisions=decisions)["conflict"]
        self.assertEqual(number["metadata_key"], "value")
        decisions.append({"conflict": number, "choice": "visual"})
        label = ReconcileRevisions(base, visual, incoming, decisions=decisions)["conflict"]
        self.assertEqual((label["operation"]["id"], label["operation"]["path"]), (1, ["label"]))
        decisions.append({"conflict": label, "choice": "visual"})
        final = ReconcileRevisions(base, visual, incoming, decisions=decisions)
        self.assertEqual(final["status"], "ready")
        merged = final["document"]
        self.assertEqual(merged["metadata"]["release"], "source")
        self.assertEqual(math.copysign(1, merged["metadata"]["value"]), -1)
        self.assertNotIn("remove", merged["metadata"])
        self.assertEqual(merged["metadata"]["source_record"]["exact"].hex(), "0x1.0000000000001p+0")
        self.assertEqual(merged["nodes"][0]["label"], "Reviewed label")
        self.assertEqual(merged["nodes"][0]["NodeParams"]["x"], 30)
        self.assertEqual(merged["nodes"][1]["label"], "Updated string identity")
        self.assertEqual(incoming["nodes"][0]["label"], "Source label")
        self.assertEqual(math.copysign(1, incoming["metadata"]["value"]), 1)

        changed = Update(incoming, 1, label="Newer source edit")
        refused = ReconcileRevisions(base, visual, changed, decisions=decisions)
        self.assertIsNone(refused["document"])
        self.assertEqual(refused["conflict"]["incoming"], "Newer source edit")
        applied = ReconcileRevisions(base, visual, visual, decisions=decisions)
        self.assertEqual(applied["status"], "conflict")
        self.assertEqual(applied["conflict"]["reason"], "stale_decision")
        self.assertEqual(applied["conflict"]["unused_decisions"], [1, 2, 3])
        with self.assertRaisesRegex(ValueError, "Duplicate reconciliation decision"):
            ReconcileRevisions(base, visual, incoming, decisions=[decisions[0]] * 2)

    def test_coupled_endpoints_and_removed_objects_have_no_field_choices(self):
        base = Update(self.base, edges=[Edge("handoff", 1, "1")])
        reviewed = Update(base, "handoff", kind="edge", target_id="archive")
        incoming = Update(base, "handoff", kind="edge", target_id=1)
        conflict = ReconcileRevisions(base, reviewed, incoming)["conflict"]
        self.assertEqual(conflict["choices"], [])
        with self.assertRaisesRegex(ValueError, "current diagram conflicts"):
            ReconcileRevisions(base, reviewed, incoming, decisions=[{"conflict": conflict, "choice": "visual"}])
        visual = Update(self.base, "archive", label="Keep reviewed")
        source = Update(self.base, remove_nodes=["archive"])
        self.assertEqual(ReconcileRevisions(self.base, visual, source)["conflict"]["choices"], [])

    def test_competing_shapes_keep_coherent_geometry_and_independent_edits(self):
        base = Update(self.base, edges=[Edge("handoff", 1, "1")])
        polygon = Update(base, 1, label="Canvas label", metadata={"value": -0.0},
                         NodeParams=NodeParams(shape="polygon", x=13, y=0,
                                               vertices=[(0, 0), (1, 0), (0.5, 1)]))
        path = "M 0 .2 L 1 0 L .8 1 Z"
        source = Update(base, 1, NodeParams=NodeParams(shape="path", path=path, x=0, y=22))
        source = Update(source, "1", label="New source checksum")
        conflict = ReconcileRevisions(base, polygon, source)["conflict"]
        self.assertEqual((conflict["operation"]["id"], conflict["operation"]["field"]), (1, "shape"))
        for choice, shape in [("source", "path"), ("visual", "polygon")]:
            with self.subTest(choice=choice):
                result = ReconcileRevisions(base, polygon, source, decisions=[{"choice": choice, "conflict": conflict}])
                self.assertEqual(result["status"], "ready")
                merged = result["document"]
                node = merged["nodes"][0]
                geometry = node["NodeParams"]
                self.assertEqual((geometry["shape"], geometry["x"], geometry["y"]), (shape, 13, 22))
                self.assertEqual(geometry["path"], path if choice == "source" else "")
                self.assertEqual(geometry["vertices"], [] if choice == "source" else [[0, 0], [1, 0], [0.5, 1]])
                self.assertEqual(node["label"], "Canvas label")
                self.assertEqual(math.copysign(1.0, node["metadata"]["value"]), -1)
                self.assertEqual(merged["nodes"][1]["label"], "New source checksum")
                self.assertEqual(merged["edges"], base["edges"])
        changed = Update(source, 1, NodeParams=NodeParams(shape="path", path="M 0 0 L 1 1"))
        self.assertEqual(ReconcileRevisions(base, polygon, changed,
            decisions=[{"choice": "source", "conflict": conflict}])["status"], "conflict")
        self.assertEqual(source["nodes"][0]["NodeParams"]["path"], path)
        self.assertEqual(polygon["nodes"][0]["NodeParams"]["path"], "")

    def test_order_conflict_and_root_identity(self):
        reviewed = Open(self.base)
        reviewed["nodes"].reverse()
        incoming = Update(self.base, nodes=[Node("new", "New")])
        incoming["nodes"].insert(1, incoming["nodes"].pop())
        result = ReconcileRevisions(self.base, reviewed, incoming)
        self.assertEqual(result["conflict"]["operation"]["kind"], "order")
        self.assertEqual(result["conflict"]["incoming"], [1, "new", "1", "archive"])
        with self.assertRaisesRegex(ValueError, "Document identity"):
            ReconcileRevisions(self.base, reviewed, Diagram(id="another-source"))

    def test_merges_disjoint_node_and_connection_order_changes_by_typed_id(self):
        ids = [1, "1", "b", "c", "d", "e"]
        base = Diagram(id="release-layers", nodes=[Node(i, str(i)) for i in ids],
                       edges=[Edge(i, 1, "e") for i in ids])
        canvas = Open(base)
        incoming = Update(base, "c", label="New source label")
        canvas["nodes"][:2] = canvas["nodes"][:2][::-1]
        canvas["edges"][2:4] = canvas["edges"][2:4][::-1]
        incoming["nodes"][4:] = incoming["nodes"][4:][::-1]
        incoming["edges"][:2] = incoming["edges"][:2][::-1]
        result = ReconcileRevisions(base, canvas, incoming)
        self.assertEqual(result["status"], "ready")
        merged = result["document"]
        self.assertEqual([item["id"] for item in merged["nodes"]], ["1", 1, "b", "c", "e", "d"])
        self.assertEqual([item["id"] for item in merged["edges"]], ["1", 1, "c", "b", "d", "e"])
        self.assertEqual(next(n["label"] for n in merged["nodes"] if n["id"]=="c"), "New source label")
        self.assertEqual(ReconcileRevisions(base, canvas, merged)["changes"], [])

        overlap = Open(base)
        overlap["nodes"][:3] = overlap["nodes"][:3][::-1]
        refused = ReconcileRevisions(base, canvas, overlap)
        self.assertEqual(refused["status"], "conflict")
        self.assertEqual(refused["conflict"]["operation"]["kind"], "order")
        self.assertIsNone(refused["document"])

    def test_replays_closed_order_spans_through_independent_source_membership_changes(self):
        identities = [1, "1", "monitor", "report", "stable", "retired"]
        base = Diagram(id="source-order", nodes=[Node(i, str(i)) for i in identities],
                       edges=[Edge(i, 1, "stable") for i in [1, "1", "retired"]])
        reviewed = Open(base)
        reviewed["nodes"][:2] = reviewed["nodes"][:2][::-1]
        reviewed["nodes"][2:4] = reviewed["nodes"][2:4][::-1]
        reviewed["edges"][:2] = reviewed["edges"][:2][::-1]
        incoming = Update(base, remove_nodes=["retired"], remove_edges=["retired"],
                          nodes=[Node("header"), Node("source")],
                          edges=[Edge("released", 1, "stable")])
        by_id = {node["id"]: node for node in incoming["nodes"]}
        incoming_order = ["header", 1, "1", "source", "monitor", "report", "stable"]
        incoming["nodes"] = [by_id[i] for i in incoming_order]
        result = ReconcileRevisions(base, reviewed, incoming)
        self.assertEqual(result["status"], "ready")
        accepted = result["document"]
        self.assertEqual([node["id"] for node in accepted["nodes"]],
                         ["header", "1", 1, "source", "report", "monitor", "stable"])
        self.assertEqual([edge["id"] for edge in accepted["edges"]], ["1", 1, "released"])
        self.assertEqual({edge["id"]: edge for edge in accepted["edges"]},
                         {edge["id"]: edge for edge in incoming["edges"]})
        self.assertEqual(ReconcileRevisions(base, reviewed, accepted)["changes"], [])

    def test_refuses_missing_or_competing_source_members_inside_reviewed_span(self):
        base = Diagram(id="order-conflict", nodes=[Node(i) for i in [1, "1", "middle", "keep"]])
        reviewed = Open(base)
        reviewed["nodes"][:3] = reviewed["nodes"][:3][::-1]
        missing = Update(base, remove_nodes=["1"])
        contended = Update(base, nodes=[Node("source")])
        contended["nodes"][:2] = contended["nodes"][:2][::-1]
        for incoming in (missing, contended):
            with self.subTest(source=[node["id"] for node in incoming["nodes"]]):
                result = ReconcileRevisions(base, reviewed, incoming)
                self.assertEqual(result["status"], "conflict")
                self.assertEqual(result["conflict"]["operation"]["kind"], "order")
                self.assertEqual(result["conflict"]["incoming"], [node["id"] for node in incoming["nodes"]])
                self.assertIsNone(result["document"])

    def test_does_not_create_an_unreviewed_connector_relationship(self):
        ports = [Port("primary", direction="output"), Port("backup", direction="output")]
        base = Diagram(id="sources", nodes=[Node("device-a", ports=ports),
                       Node("device-b", ports=ports), Node("sink")],
                       edges=[Edge("link", "device-a", "sink", EdgeParams=EdgeParams(source_port="primary"))])
        reviewed = Update(base, "link", kind="edge", source_id="device-b")
        incoming = Update(base, "link", kind="edge", EdgeParams=EdgeParams(source_port="backup"))
        result = ReconcileRevisions(base, reviewed, incoming)
        self.assertIsNone(result["document"])
        self.assertEqual(result["conflict"]["operation"]["id"], "link")
        self.assertIn(["EdgeParams", "source_port"], result["conflict"]["operation"]["paths"])

        already_contains_review = Update(incoming, "link", kind="edge", source_id="device-b")
        adopted = ReconcileRevisions(base, reviewed, already_contains_review)
        self.assertEqual(adopted["status"], "ready")
        self.assertEqual(adopted["changes"], [])

        single_port = Update(base, "device-b", ports=[ports[0]])
        local = Update(single_port, "link", kind="edge", EdgeParams=EdgeParams(source_port="backup"))
        source = Update(single_port, "link", kind="edge", source_id="device-b")
        conflict = ReconcileRevisions(single_port, local, source)
        self.assertIsNone(conflict["document"])
        self.assertEqual(conflict["conflict"]["reason"], "overlapping_edit")
        self.assertIn(["EdgeParams", "source_port"], conflict["conflict"]["operation"]["paths"])

    def test_separates_local_position_from_reparenting(self):
        base = Diagram(id="group-layout", nodes=[
            Node("group-a", NodeParams=NodeParams(x=0, y=0, shape="group")),
            Node("group-b", NodeParams=NodeParams(x=600, y=0, shape="group")),
            Node("panel", NodeParams=NodeParams(x=50, y=70, parent="group-a")),
        ])
        reviewed = Update(base, "panel", NodeParams=NodeParams(x=90, y=70, parent="group-a"))
        incoming = Update(base, "panel", NodeParams=NodeParams(x=50, y=70, parent="group-b"))
        result = ReconcileRevisions(base, reviewed, incoming)
        self.assertIsNone(result["document"])
        self.assertEqual(result["conflict"]["operation"]["paths"][0], ["NodeParams", "parent"])

    def test_reserved_metadata_name_is_data(self):
        base = Update(self.base, 1, metadata={"constructor": 1})
        reviewed = Update(base, 1, metadata={"constructor": 2})
        change, = CompareRevisions(base, reviewed)
        self.assertEqual(change["path"], ["metadata"])
        result = ReconcileRevisions(base, reviewed, base)
        self.assertEqual(result["document"]["nodes"][0]["metadata"], {"constructor": 2})

    def test_replays_review_metadata_across_source_key_changes(self):
        base = Update(self.base, metadata={"source": {"commit": "first"}, "retired": None},
                      edges=[Edge("handoff", 1, "1", metadata={"revision": "first"})])
        base = Update(base, 1, metadata={"blob": "original", "legacy": "reviewed",
                                         "__proto__": {"owner": "original"}})
        reviewed = Update(base, metadata={"source": {"commit": "first"}, "review": None})
        reviewed = Update(reviewed, 1, metadata={"blob": "original", "offset": -0.0,
                                                 "__proto__": {"owner": "reviewed"}})
        reviewed = Update(reviewed, "handoff", kind="edge",
                          metadata={"revision": "first", "threshold": math.nextafter(1.0, 2.0)})
        incoming = Update(base, metadata={"source": {"commit": "second"}, "retired": None, "shared": True})
        incoming = Update(incoming, 1, metadata={"blob": "updated", "legacy": "reviewed",
                                                 "__proto__": {"owner": "original"}, "version": 2})
        incoming = Update(incoming, "handoff", kind="edge", metadata={"revision": "second"})
        result = ReconcileRevisions(base, reviewed, incoming)
        self.assertEqual(result["status"], "ready")
        actual = result["document"]
        self.assertEqual(actual["metadata"], {"source": {"commit": "second"}, "shared": True, "review": None})
        self.assertEqual(actual["nodes"][0]["metadata"],
                         {"blob": "updated", "offset": -0.0, "__proto__": {"owner": "reviewed"}, "version": 2})
        self.assertEqual(math.copysign(1.0, actual["nodes"][0]["metadata"]["offset"]), -1)
        self.assertEqual(actual["edges"][0]["metadata"]["threshold"].hex(), "0x1.0000000000001p+0")
        self.assertEqual(actual["edges"][0]["metadata"]["revision"], "second")
        self.assertEqual([(edge["source"], edge["target"]) for edge in actual["edges"]], [(1, "1")])
        self.assertEqual(ReconcileRevisions(base, reviewed, actual)["changes"], [])

    def test_metadata_key_contention_refuses_without_replacing_either_object(self):
        base = Update(self.base, metadata={"obsolete": None, "source": {"one": 1, "two": 2}})
        for title, local, remote, conflict_key in [
            ("delete versus edit", {"source": {"one": 1, "two": 2}},
             {"obsolete": 7, "source": {"one": 1, "two": 2}}, "obsolete"),
            ("explicit null versus new value", {**base["metadata"], "decision": None},
             {**base["metadata"], "decision": "accepted"}, "decision"),
            ("nested objects remain atomic", {**base["metadata"], "source": {"one": 10, "two": 2}, "review": True},
             {**base["metadata"], "source": {"one": 1, "two": 20}}, "source"),
        ]:
            with self.subTest(title=title):
                reviewed = Update(base, metadata=local)
                incoming = Update(base, metadata=remote)
                result = ReconcileRevisions(base, reviewed, incoming)
                self.assertEqual(result["status"], "conflict")
                self.assertIsNone(result["document"])
                self.assertEqual(result["changes"], [])
                conflict = result["conflict"]
                self.assertEqual(conflict["operation"]["path"], ["metadata"])
                self.assertEqual(conflict["operation"]["after"], local)
                self.assertEqual(conflict["incoming"], remote)
                self.assertIn(f'metadata key "{conflict_key}"', conflict["message"])


if __name__ == "__main__":
    unittest.main()
