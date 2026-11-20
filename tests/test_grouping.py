from copy import deepcopy
import json

import diagramengine as de
import pytest


def specimen():
    group = de.Node("frame", "Processor", de.NodeParams(shape="group", x=100, y=65, width=590, height=300))
    inlet = de.Node(1, "Inlet", de.NodeParams(parent="frame", x=60, y=90),
                    ports=[de.Port("payload","right",value_type="packet")],
                    metadata={"value":1.0000000000000002,"signed":-0.0})
    relay = de.Node("1", "Relay", de.NodeParams(parent="frame", x=345, y=90),
                    ports=[de.Port("payload","left",value_type="packet"),
                           de.Port("out","right",value_type="packet")])
    sink = de.Node("sink", "Ledger", de.NodeParams(x=840,y=155),
                  ports=[de.Port("in","left",value_type="packet")])
    return de.Diagram([group,inlet,relay,sink], [
        de.Edge(1,1,"1","Exact payload",de.EdgeParams(
            routing="orthogonal", source_port="payload",target_port="payload",
            waypoints=((363,200), (363,240), (415,240), (415,200)))),
        de.Edge("1","1","sink","Declared handoff",de.EdgeParams(
            routing="orthogonal",source_port="out",target_port="in")),
    ], id="typed-grouping")


def test_group_and_ungroup_preserve_native_positions_and_relationships(tmp_path):
    native = specimen()
    canonical = json.dumps(native, sort_keys=True)
    grouped = de.Group(native, [1,"1"], "section", "Source and relay")
    group = de.Inspect(grouped, "section")
    assert group["NodeParams"]["parent"] == "frame"
    assert {node["id"] for node in grouped["nodes"] if node["NodeParams"]["parent"]=="section"} == {1,"1"}
    assert grouped["edges"] == native["edges"]
    assert de.ReviewRoutes(grouped)["routes"] == de.ReviewRoutes(native)["routes"]
    saved = tmp_path / "grouped.diagram.json"
    de.Save(grouped,saved)
    assert de.Open(saved) == grouped
    assert de.CompareRevisions(de.Ungroup(de.Open(saved), ["section"]), native) == []
    assert json.dumps(native, sort_keys=True) == canonical
    variables = {}
    exec(compile(de.Code(grouped), "grouped-rebuild.py", "exec"), variables)
    assert de.CompareRevisions(variables["diagram"], grouped) == []
    assert {"Group", "Ungroup"} <= de.Discover().keys()


def test_ungroup_refuses_attached_group_and_respects_protected_layers():
    original = de.Group(specimen(), [1,"1"], "section")
    connected = de.Update(original, edges=[de.Edge("group-link","section","sink")])
    with pytest.raises(ValueError, match="connections to the selected groups"):
        de.Ungroup(connected, ["section"])
    assert len(connected["edges"]) == 3
    locked = deepcopy(original)
    locked["metadata"]["diagramStudioLayers"] = [
        {"id":"base","name":"Base","visible":True,"locked":False},
        {"id":"protected","name":"Reviewed","visible":True,"locked":True},
    ]
    next(node for node in locked["nodes"] if node["id"]==1)["metadata"]["diagramStudioLayer"] = "protected"
    with pytest.raises(ValueError, match="unlock the affected layers"):
        de.Ungroup(locked, ["section"])
    with pytest.raises(ValueError, match="read-only"):
        de.Group(de.Update(specimen(), EditorParams=de.EditorParams(editable=False)), [1,"1"], "new")

