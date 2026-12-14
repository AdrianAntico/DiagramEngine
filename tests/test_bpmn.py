"""Installed BPMN exchange contracts over the public API."""

from pathlib import Path
from runpy import run_path
from xml.etree import ElementTree as ET

import pytest
from diagramengine import (
    ArrangeForFrame, BpmnDecision, Diagram, Edge, EdgeParams, Export, Import, Node,
    NodeContentParams, NodeParams, Open, Port, Save, Template, TraceBpmn, Update, ValidateBpmn,
)


NS = {
    'bpmn': 'http://www.omg.org/spec/BPMN/20100524/MODEL',
    'bpmndi': 'http://www.omg.org/spec/BPMN/20100524/DI',
    'dc': 'http://www.omg.org/spec/DD/20100524/DC',
    'di': 'http://www.omg.org/spec/DD/20100524/DI',
}


def test_imported_workflow_reflow_respects_generated_captions_and_attachments(tmp_path):
    example = Path(__file__).resolve().parents[1] / "examples" / "transport-exception.py"
    exchange = tmp_path / "transport.bpmn"
    Export(run_path(str(example))["transport_exception"](), exchange)
    original = Import(exchange)
    snapshot = Open(original)
    with pytest.raises(ValueError, match="requires orthogonal connections"):
        ArrangeForFrame(original)

    gateways = {n["id"]: n for n in original["nodes"]}
    for identity, sides in (("carrier", {"left", "top", "bottom"}),
                            ("route-ready", {"right", "top", "bottom"})):
        assert {(p["side"], p["offset"]) for p in gateways[identity]["ports"]} == {
            (side, 0.5) for side in sides
        }

    proposal = ArrangeForFrame(original, 794, 1123, reflow=True)
    assert original == snapshot
    assert any(a["NodeParams"] != b["NodeParams"] for a, b in zip(proposal["nodes"], original["nodes"]))
    assert [(n["id"], n["label"], n["ports"], n["metadata"]) for n in proposal["nodes"]] == [
        (n["id"], n["label"], n["ports"], n["metadata"]) for n in original["nodes"]
    ]
    assert all(e["EdgeParams"]["routing"] == "orthogonal" for e in proposal["edges"])
    fields = ("source_port", "target_port", "direction")
    assert [(e["id"], e["source"], e["target"], e["metadata"], [e["EdgeParams"][k] for k in fields])
            for e in proposal["edges"]] == [
        (e["id"], e["source"], e["target"], e["metadata"], [e["EdgeParams"][k] for k in fields])
        for e in original["edges"]
    ]
    assert ValidateBpmn(proposal) == ValidateBpmn(original)
    decisions = [BpmnDecision("scope", ["verify-records", "verify-route"]), BpmnDecision("carrier", ["take-rail"])]
    assert TraceBpmn(proposal, decisions=decisions) == TraceBpmn(original, decisions=decisions)


def test_purchase_process_round_trip(tmp_path):
    doc = Update(Template('purchase-approval'), 'start', label='Begin\nLiteral &#10;')
    gate = next(node for node in doc['nodes'] if node['id'] == 'decision')
    doc = Update(doc, 'decision', metadata={'bpmn': {'defaultFlow': 'flow-4', 'gatewayDirection': 'Diverging'}})
    doc = Update(doc, 'flow-6', kind='edge',
                 metadata={'bpmn': {'condition': 'budget < ceiling && amount > 0'}})
    assert gate['metadata'] == {}
    assert ValidateBpmn(doc) == {'valid': True, 'pools': 0, 'lanes': 3, 'flowNodes': 8,
                                  'sequenceFlows': 7, 'scope': 'structural'}
    path = tmp_path / 'approval.bpmn'
    Export(doc, path)
    original_xml = ET.parse(path)
    assert original_xml.find('.//bpmn:exclusiveGateway', NS).get('default') == 'flow-4'
    assert original_xml.find('.//bpmn:conditionExpression', NS).text == 'budget < ceiling && amount > 0'
    reopened = Import(path)
    assert ValidateBpmn(reopened) == ValidateBpmn(doc)
    assert next(n['label'] for n in reopened['nodes'] if n['id'] == 'start') == 'Begin\nLiteral &#10;'
    assert [(e['id'], e['source'], e['target']) for e in reopened['edges']] == [
        (e['id'], e['source'], e['target']) for e in doc['edges']]
    assert any(edge['EdgeParams']['waypoints'] for edge in reopened['edges'])
    native = tmp_path / 'approval.json'
    Save(reopened, native)
    assert Open(native) == reopened
    result = tmp_path / 'reexport.bpmn'
    Export(Open(native), result)
    for tag in ('BPMNShape', 'BPMNEdge'):
        before = original_xml.findall('.//bpmndi:' + tag, NS)
        after = ET.parse(result).findall('.//bpmndi:' + tag, NS)
        assert [(e.attrib, [c.attrib for c in e]) for e in before] == [
            (e.attrib, [c.attrib for c in e]) for e in after]


def test_bpmn_refusals(tmp_path):
    path = tmp_path / 'process.bpmn'
    Export(Template('purchase-approval'), path)
    original = path.read_text(encoding='utf-8')
    for text, expected in [
        ('<!DOCTYPE x>'+original, 'document types'),
        (original.replace('isExecutable="false"', 'isExecutable="true"'), 'Executable'),
        (original.replace('bpmn:exclusiveGateway','bpmn:eventBasedGateway'), 'eventBasedGateway'),
        (original.replace('targetRef="review"', 'targetRef="missing"'), 'broken reference'),
        (original.replace('id="return"', 'id="review"'), 'Duplicate identity'),
        (original.replace('http://www.omg.org/spec/BPMN/20100524/MODEL','https://invalid.example/ns'),
         'Unsupported namespace'),
    ]:
        with pytest.raises(ValueError, match=expected):
            path.write_text(text, encoding='utf-8')
            Import(path)
    bad = Update(Template('purchase-approval'), 'decision', metadata={'bpmn': {'defaultFlow': 'flow-2'}})
    with pytest.raises(ValueError, match='Invalid default flow'):
        ValidateBpmn(bad)


@pytest.mark.parametrize("routing", ["straight", "orthogonal"])
def test_exported_task_self_loop_keeps_exterior_waypoints(tmp_path, routing):
    def event(identity, x):
        return Node(identity, NodeParams=NodeParams(shape="ellipse", x=x, y=325, width=40, height=40),
                    NodeContentParams=NodeContentParams(kind=f"bpmn-{identity}"))

    task = Node("verify", "Verify signed record",
                NodeParams=NodeParams(x=400, y=300, width=180, height=90),
                NodeContentParams=NodeContentParams(kind="bpmn-task"),
                ports=[Port("retry", side="top"), Port("again", side="left")])
    retry = Edge("repeat", "verify", "verify", "Repeat verification",
                 EdgeParams=EdgeParams(source_port="retry", target_port="again", routing=routing))
    straight = EdgeParams(routing="straight")
    diagram = Diagram([event("start", 120), task, event("end", 800)],
                      [retry, Edge("begin", "start", "verify", EdgeParams=straight),
                       Edge("finish", "verify", "end", EdgeParams=straight)],
                      id="verification")
    path = tmp_path / "repeat.bpmn"
    Export(diagram, path)
    tree = ET.parse(path)
    flow = tree.find(".//bpmn:sequenceFlow[@id='repeat']", NS)
    assert (flow.get("id"), flow.get("sourceRef"), flow.get("targetRef")) == ("repeat", "verify", "verify")
    points = [tuple(float(point.get(axis)) for axis in ("x", "y"))
              for point in tree.findall(".//bpmndi:BPMNEdge[@bpmnElement='repeat']/di:waypoint", NS)]
    assert len(points) >= 5
    assert (points[0], points[-1]) == ((490, 300), (400, 345))
    assert points[1][0] == 490 and points[1][1] < 300
    assert points[-2][0] < 400 and points[-2][1] == 345
    assert all(x < 400 or y < 300 for x, y in points[1:-1])
    assert Import(path)["edges"][0]["EdgeParams"]["waypoints"] == [list(point) for point in points[1:-1]]
    assert diagram["edges"][0]["EdgeParams"]["waypoints"] == []


def test_imported_gateway_without_label_bounds_exports_editable_external_text(tmp_path):
    from runpy import run_path
    from zipfile import ZipFile

    fixture = Path(__file__).resolve().parents[1] / "examples" / "transport-exception.py"
    source = tmp_path / "transport.bpmn"
    Export(run_path(str(fixture))["transport_exception"](), source)
    xml = source.read_text(encoding="utf-8").replace(
        'bpmnElement="route-ready"', 'bpmnElement="route-ready" isMarkerVisible="false"', 1,
    )
    source.write_text(xml, encoding="utf-8")
    diagram = Import(source)
    deck = tmp_path / "transport.pptx"
    Export(diagram, deck)
    with ZipFile(deck) as archive:
        root = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
    ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
          "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
    shapes = {shape.find("p:nvSpPr/p:cNvPr", ns).get("name"): shape
              for shape in root.findall(".//p:sp", ns)}
    text = lambda name: [node.text for node in shapes[name].findall(".//a:t", ns) if node.text]
    assert text("DE node s:carrier") == ["\u00d7"]
    assert text("DE node s:route-ready") == []
    assert text("DE BPMN label s:carrier") == ["Recovery route"]
    assert text("DE BPMN label s:route-ready") == ["Route confirmed"]
    position = lambda name: shapes[name].find("p:spPr/a:xfrm/a:off", ns).attrib
    assert int(position("DE BPMN label s:carrier")["x"]) > int(position("DE node s:carrier")["x"])
    assert int(position("DE BPMN label s:route-ready")["x"]) < int(position("DE node s:route-ready")["x"])


@pytest.mark.parametrize("height", [26,0])
def test_powerpoint_declared_event_label_is_a_separate_editable_shape(tmp_path,height):
    from zipfile import ZipFile
    from diagramengine import NodeParams

    original = Template("parallel-review")
    split = next(node for node in original["nodes"] if node["id"] == "split")
    geometry = split["NodeParams"]
    doc = Update(original, "split", label="Parallel reviews",
                 NodeParams=NodeParams(**{**geometry, "x":geometry["x"]+24}),
                 metadata={"bpmn":{"label":{"origin":{"x":400,"y":250},
                     "bounds":{"x":366,"y":215,"width":136,"height":height}}}})
    output = tmp_path/"process.pptx"
    Export(doc, output)
    with ZipFile(output) as deck:
        sheet = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
    shapes = {node.find("./{*}nvSpPr/{*}cNvPr").get("name"):node for node in sheet.findall(".//{*}sp")}
    diamond = shapes["DE node s:split"]
    label = shapes["DE BPMN label s:split"]
    assert [node.text for node in diamond.findall(".//{*}t")] == ["+"]
    assert [node.text for node in label.findall(".//{*}t")] == ["Parallel reviews"]
    sh = diamond.find("./{*}spPr/{*}xfrm/{*}off")
    tx = label.find("./{*}spPr/{*}xfrm/{*}off")
    assert (int(tx.get("x"))-int(sh.get("x")),int(tx.get("y"))-int(sh.get("y"))) == (-34*9525,-35*9525)
    ext = label.find("./{*}spPr/{*}xfrm/{*}ext")
    height = height or split["NodeStyleParams"]["font_size"]*1.4
    assert (int(ext.get("cx")),int(ext.get("cy"))) == (136*9525,round(height*9525))
    assert len(sheet.findall(".//{*}cxnSp")) == len(doc["edges"])

def test_parallel_split_and_join_keep_distinct_gateway_roles(tmp_path):
    from zipfile import ZipFile

    doc = Template('parallel-review')
    assert ValidateBpmn(doc)['sequenceFlows'] == 8
    gateways = [n for n in doc['nodes'] if n['NodeContentParams']['kind'] == 'bpmn-parallel-gateway']
    assert [n['id'] for n in gateways] == ['split', 'join']
    assert {e['target'] for e in doc['edges'] if e['source'] == 'split'} == {'budget', 'assess'}
    assert {e['source'] for e in doc['edges'] if e['target'] == 'join'} == {'budget', 'assess'}
    path = tmp_path / 'parallel.bpmn'
    Export(doc, path)
    assert [e.get('id') for e in ET.parse(path).findall('.//bpmn:parallelGateway', NS)] == ['split', 'join']
    # A target editor may emit a standard empty label before assigning bounds.
    text = path.read_text(encoding='utf-8').replace(
        '</bpmndi:BPMNShape>', '<bpmndi:BPMNLabel/></bpmndi:BPMNShape>', 1)
    path.write_text(text, encoding='utf-8')
    reopened = Import(path)
    assert ValidateBpmn(reopened) == ValidateBpmn(doc)
    assert [(e['id'], e['source'], e['target']) for e in reopened['edges']] == [
        (e['id'], e['source'], e['target']) for e in doc['edges']]
    bad = Update(doc, 'split', metadata={'bpmn': {'gatewayDirection': 'Converging'}})
    with pytest.raises(ValueError, match='parallelGateway relationships'):
        ValidateBpmn(bad)
    bad = Update(doc, 'flow-3', kind='edge', metadata={'bpmn': {'condition': 'some criterion'}})
    with pytest.raises(ValueError, match='Invalid condition'):
        ValidateBpmn(bad)
    pptx = tmp_path / 'parallel.pptx'
    Export(doc, pptx)
    with ZipFile(pptx) as archive:
        slide = ET.fromstring(archive.read('ppt/slides/slide1.xml'))
        assert sum(e.text == '+' for e in slide.findall('.//{*}t')) == 2
        assert len(slide.findall('.//{*}cxnSp')) == 8


def test_inclusive_gateway_round_trip_and_validation(tmp_path):
    from diagramengine import Node, NodeContentParams

    kind = NodeContentParams(kind="bpmn-inclusive-gateway")
    assert Node("gateway", NodeContentParams=kind)["NodeParams"]["shape"] == "diamond"
    doc = Template("parallel-review")
    for name, direction in [("split", "Diverging"), ("join", "Converging")]:
        doc = Update(doc, name, NodeContentParams=kind,
                     metadata={"bpmn": {"gatewayDirection": direction}})
    outgoing = [edge for edge in doc["edges"] if edge["source"] == "split"]
    check, fallback = [edge["id"] for edge in outgoing]
    doc = Update(doc, "split", metadata={"bpmn": {
        "gatewayDirection": "Diverging", "defaultFlow": fallback}})
    doc = Update(doc, check, kind="edge", metadata={"bpmn": {"condition": "amount > 100"}})
    assert ValidateBpmn(doc)["sequenceFlows"] == 8
    path = tmp_path / "inclusive.bpmn"
    Export(doc, path)
    xml = ET.parse(path)
    gates = xml.findall(".//bpmn:inclusiveGateway", NS)
    assert [(g.attrib["id"], g.attrib["gatewayDirection"]) for g in gates] == [
        ("split", "Diverging"), ("join", "Converging")]
    assert gates[0].attrib["default"] == fallback
    reopened = Import(path)
    assert next(n for n in reopened["nodes"] if n["id"] == "split")["NodeContentParams"]["kind"] == kind.kind
    assert next(e for e in reopened["edges"] if e["id"] == check)["metadata"]["bpmn"]["condition"] == "amount > 100"
    invalid = Update(doc, fallback, kind="edge", metadata={"bpmn": {"condition": "true"}})
    with pytest.raises(ValueError, match="Invalid default flow"):
        ValidateBpmn(invalid)
