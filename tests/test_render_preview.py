"""Rendered measurements use the shipped Chromium SVG renderer."""

from hashlib import sha256
from base64 import b64decode
import asyncio
from importlib.util import find_spec
from io import BytesIO
import json
import math
import os
import struct
import sys
from xml.etree import ElementTree
from zipfile import ZipFile

import pytest

import diagramengine as de


def prepared():
    return de.Diagram(
        [de.Node(1, "Identity and reconciliation\nRules and transforms\nCurrent owners\nPrepared publication",
                 de.NodeParams(x=30, y=40, width=132, height=36),
                 metadata={"zero": -0.0, "ulp": math.nextafter(1.0, 2.0)}),
         de.Node("1", "Compact", de.NodeParams(x=320, y=65, width=100, height=54),
                 NodeStyleParams=de.NodeStyleParams(font_size=7))],
        [de.Edge("link", 1, "1", "supply", EdgeStyleParams=de.EdgeStyleParams(font_size=9))],
        id="visual-preview",
    )


def test_preview_refuses_before_starting_a_browser(tmp_path):
    document = prepared()
    with pytest.raises(ValueError, match="whole pixels"):
        de.RenderPreview(document, tmp_path / "unwritten", width=159)
    with pytest.raises(ValueError, match="new output directory"):
        de.RenderPreview(document, tmp_path)
    external = de.Update(document, "1", ImageParams=de.ImageParams(src="https://invalid.example/asset.png"))
    with pytest.raises(ValueError, match="embedded images"):
        de.RenderPreview(external, tmp_path / "unwritten")
    with pytest.raises(ValueError, match="one native diagram page"):
        de.RenderPreview(de.DiagramDocument([document]), tmp_path / "unwritten")
    assert list(tmp_path.iterdir()) == []


def test_comparison_refuses_invalid_candidates_before_writing(tmp_path):
    document = prepared()
    destination = tmp_path / "unwritten"
    with pytest.raises(ValueError, match="two to four"):
        de.ComparePreviews({"solo": document}, destination)
    with pytest.raises(ValueError, match="printable"):
        de.ComparePreviews({"before": document, "after\n": document}, destination)
    with pytest.raises(ValueError, match="candidate pixels"):
        de.ComparePreviews({str(index): document for index in range(3)}, destination,
                           width=2400, height=2400)
    external = de.Update(document, "1", ImageParams=de.ImageParams(src="https://invalid.example/asset.png"))
    with pytest.raises(ValueError, match="embedded images"):
        de.ComparePreviews({"before": document, "after": external}, destination)
    assert not destination.exists()


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_report_guides_typed_native_refinement(tmp_path):
    original = prepared()
    before = de.RenderPreview(original, tmp_path / "before", width=520, height=300,
                              channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    assert before["text"]["clipped"] == 1
    assert {(item["kind"], item["id"], tuple(item["issues"])) for item in before["findings"]} == {
        ("node", 1, ("clipped-text",)), ("node", "1", ("small-text",)), ("edge", "link", ("small-text",)),
    }
    assert before["findings"][1]["text"] == "Identity and reconciliation Rules and transforms Current owners Prepared publication"
    png = (tmp_path / "before/preview.png").read_bytes()
    assert struct.unpack(">II", png[16:24]) == (520, 300)
    assert sha256(png).hexdigest() == before["artifacts"]["png"]["sha256"]
    svg = (tmp_path / "before/diagram.svg").read_bytes()
    assert sha256(svg).hexdigest() == before["artifacts"]["svg"]["sha256"]
    metadata = ElementTree.fromstring(svg).find("{http://www.w3.org/2000/svg}metadata")
    assert metadata is not None
    retained = de.Open(json.loads(metadata.text))
    assert retained == original
    assert math.copysign(1, retained["nodes"][0]["metadata"]["zero"]) == -1

    edited = de.FitLabels(original,[1])
    assert edited["nodes"][1] == original["nodes"][1]
    assert edited["nodes"][0]["NodeParams"]["y"] == original["nodes"][0]["NodeParams"]["y"]
    assert edited["nodes"][0]["NodeParams"]["height"] > original["nodes"][0]["NodeParams"]["height"]
    edited = de.Update(edited, "1", NodeStyleParams=de.NodeStyleParams(font_size=14))
    edited = de.Update(edited, "link", kind="edge", EdgeStyleParams=de.EdgeStyleParams(font_size=14))
    after = de.RenderPreview(edited, tmp_path / "after", width=520, height=300,
                             channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"], pdf=True)
    assert after["text"]["clipped"] == after["text"]["small"] == 0
    assert not after["findings"]
    paper = (tmp_path / "after/diagram.pdf").read_bytes()
    assert paper.startswith(b"%PDF-")
    assert sha256(paper).hexdigest() == after["artifacts"]["pdf"]["sha256"]
    assert after["nativeSha256"] != before["nativeSha256"]
    assert de.Inspect(original, 1)["NodeParams"]["height"] == 36
    assert (edited["edges"][0]["source"], edited["edges"][0]["target"]) == (1, "1")
    assert before == json.loads((tmp_path / "before/review.json").read_bytes())


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_slanted_rectangular_polygon_keeps_authored_label_lines(tmp_path):
    slanted = [[.028, .155], [.905, .003], [.999, .861], [.002, .987]]
    tapered = [[.4, 0], [.6, 0], [1, 1], [0, 1]]
    style = de.NodeStyleParams(font_size=10.7, font_family="Arial", shadow=False)
    document = de.Diagram([
        de.Node(1, "MISSING\nCONTENT", de.NodeParams(
            x=0, y=0, width=91, height=47, shape="polygon", vertices=slanted,
        ), style),
        de.Node("1", "MISSING\nCONTENT", de.NodeParams(
            x=140, y=0, width=91, height=47, shape="polygon", vertices=tapered,
        ), style),
    ])
    report = de.RenderPreview(document, tmp_path / "polygons", width=640, height=360,
                              channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    namespace = {"svg": "http://www.w3.org/2000/svg"}
    diagram = ElementTree.parse(tmp_path / "polygons/diagram.svg").getroot()
    labels = {json.loads(group.attrib["data-node-id"]): [
        line.text for line in group.findall("svg:text/svg:tspan", namespace)
    ] for group in diagram.findall("svg:g", namespace) if "data-node-id" in group.attrib}
    assert labels[1] == ["MISSING", "CONTENT"]
    assert len(labels["1"]) > 2
    assert not any(issue["id"] == 1 and "clipped-text" in issue["issues"]
                   for issue in report["findings"])
    assert de.Open(json.loads(diagram.find("svg:metadata", namespace).text)) == document


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_solid_text_contrast_findings_clear_after_native_style_edits(tmp_path):
    solid = de.NodeStyleParams(fill="#ffffff", color="#ffffff", shadow=False)
    gradient = de.NodeStyleParams(fill_stops=[[0, "#ffffff", 1], [1, "#eeeeee", .75]],
                                  color="#ffffff", shadow=False)
    original = de.Diagram(
        [de.Node(1, "Solid backing", de.NodeParams(x=20, y=50, width=184, height=74), solid,
                 ports=[de.Port("out", side="right", direction="output")]),
         de.Node("1", "Gradient backing", de.NodeParams(x=425, y=50, width=184, height=74), gradient)],
        [de.Edge("wire", 1, "1", "Caption plate", EdgeParams=de.EdgeParams(source_port="out"),
                 EdgeStyleParams=de.EdgeStyleParams(color="#ffffff"))],
        ThemeParams=de.ThemeParams(node_background="#ffffff"),
    )
    browser = {"width": 720, "height": 300, "minimum_label_size": 4,
               "channel": os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]}
    before = de.RenderPreview(original, tmp_path / "before", **browser)
    assert before["text"]["minimumContrast"] == 4.5
    assert before["text"]["contrastAssessed"] == 2
    assert before["text"]["contrastUnassessed"] == 1
    assert before["text"]["lowContrast"] == 2
    assert {(item["kind"], item["id"], item["contrastRatio"], tuple(item["issues"]))
            for item in before["findings"]} == {
        ("node", 1, 1, ("low-contrast-text",)),
        ("edge", "wire", 1, ("low-contrast-text",)),
    }
    styled = de.Update(original, 1, NodeStyleParams=de.NodeStyleParams(
        fill="#ffffff", color="#17374a", shadow=False,
    ))
    styled = de.Update(styled, "wire", kind="edge", EdgeStyleParams=de.EdgeStyleParams(color="#385872"))
    after = de.RenderPreview(styled, tmp_path / "after", **browser)
    assert after["text"]["contrastAssessed"] == 2
    assert after["text"]["contrastUnassessed"] == 1
    assert after["text"]["lowContrast"] == 0
    assert not after["findings"]
    assert styled["nodes"][1] == original["nodes"][1]
    assert styled["nodes"][0]["NodeParams"] == original["nodes"][0]["NodeParams"]
    assert (styled["edges"][0]["source"], styled["edges"][0]["target"]) == (1, "1")
    assert original["nodes"][0]["NodeStyleParams"]["color"] == "#ffffff"



@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_native_gradient_label_contrast_uses_the_painted_region(tmp_path):
    light = [[0, "#000000", 1], [.34, "#ededed", 1], [1, "#ffffff", 1]]
    radial = [[0, "#f3f4f5", 1], [.5, "#eeeeee", 1], [1, "#111111", 1]]
    mixed = [[0, "#ff0000", 1], [1, "#00ff00", 1]]
    nodes = [
        de.Node(1, "Native label", NodeParams=de.NodeParams(x=0, y=0, width=270, height=85),
                NodeStyleParams=de.NodeStyleParams(fill_stops=light, fill_angle=0,
                                                    color="#ffffff", shadow=False)),
        de.Node("1", "Radial label", NodeParams=de.NodeParams(x=300, y=0, width=270, height=85),
                NodeStyleParams=de.NodeStyleParams(fill_stops=radial, fill_kind="radial",
                                                    color="#ffffff", shadow=False)),
        de.Node("mixed", "Cross tone", NodeParams=de.NodeParams(x=0, y=115, width=270, height=85),
                NodeStyleParams=de.NodeStyleParams(fill_stops=mixed, fill_angle=0,
                                                    color="#747474", shadow=False)),
        de.Node("transparent", "Alpha excluded", NodeParams=de.NodeParams(x=300, y=115, width=270, height=85),
                NodeStyleParams=de.NodeStyleParams(fill_stops=[[0, "#f3f4f5", .5], [1, "#eeeeee", 1]],
                                                    color="#ffffff", shadow=False)),
    ]
    original = de.Diagram(nodes, id="native-gradients")
    report = de.RenderPreview(original, tmp_path / "gradient", width=950, height=425,
                              minimum_label_size=4, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    assert report["text"]["contrastAssessed"] == 3
    assert report["text"]["contrastUnassessed"] == 1
    assert report["text"]["lowContrast"] == 3
    findings = {entry["id"]: entry for entry in report["findings"]}
    assert set(findings) == {1, "1", "mixed"}
    assert all("low-contrast-text" in finding["issues"] for finding in findings.values())
    assert findings[1]["backgroundLuminance"][0] > .83
    assert findings["1"]["backgroundLuminance"][0] > .84
    assert findings["mixed"]["contrastRatio"] < 1.5

@pytest.mark.skipif(not find_spec("playwright") or not find_spec("mcp") or
                    not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"), reason="preview and MCP verification dependencies")
def test_mcp_returns_the_rendered_image_with_its_receipt(tmp_path):
    from mcp import Client, StdioServerParameters
    from mcp.client.stdio import stdio_client

    async def verify():
        settings = StdioServerParameters(command=sys.executable,
            args=["-m", "diagramengine", "--workspace", str(tmp_path), "mcp"], env=dict(os.environ))
        async with Client(stdio_client(settings, errlog=sys.stderr)) as client:
            tool = next(tool for tool in (await client.list_tools()).tools if tool.name == "diagram_render_preview")
            assert tool.input_schema["properties"]["include_png"]["type"] == "boolean"
            assert tool.output_schema["type"] == "object"
            result = await client.call_tool("diagram_render_preview", {
                "document": prepared(), "output": "preview", "width": 520, "height": 300,
                "channel": os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"], "include_png": True,
            })
            assert not result.is_error, result.content
            image, = (block for block in result.content if block.type == "image")
            assert image.mime_type == "image/png"
            pixels = b64decode(image.data, validate=True)
            assert pixels == (tmp_path / "preview/preview.png").read_bytes()
            assert sha256(pixels).hexdigest() == result.structured_content["artifacts"]["png"]["sha256"]
            assert result.structured_content == json.loads((tmp_path / "preview/review.json").read_bytes())

    asyncio.run(verify())


@pytest.mark.skipif(not find_spec("playwright") or not find_spec("mcp") or
                    not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"), reason="preview and MCP verification dependencies")
def test_mcp_compares_real_renders_and_keeps_each_native_candidate(tmp_path):
    from mcp import Client, StdioServerParameters
    from mcp.client.stdio import stdio_client

    initial = prepared()
    revised = de.FitLabels(initial, [1])
    revised = de.Update(revised, "1", NodeStyleParams=de.NodeStyleParams(font_size=14))
    revised = de.Update(revised, "link", kind="edge", EdgeStyleParams=de.EdgeStyleParams(font_size=14))

    async def verify():
        settings = StdioServerParameters(command=sys.executable,
            args=["-m", "diagramengine", "--workspace", str(tmp_path), "mcp"], env=dict(os.environ))
        async with Client(stdio_client(settings, errlog=sys.stderr)) as client:
            tool = next(tool for tool in (await client.list_tools()).tools if tool.name == "diagram_compare_previews")
            assert tool.input_schema["properties"]["candidates"]["minProperties"] == 1
            result = await client.call_tool("diagram_compare_previews", {
                "candidates": {"Current": initial, "Fitted labels": revised}, "output": "compare",
                "width": 520, "height": 300, "include_png": True,
                "channel": os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"],
            })
            assert not result.is_error, result.content
            reviewed = await client.call_tool("diagram_inspect_preview", {
                "review": "compare", "candidate": "Fitted labels",
            })
            assert not reviewed.is_error, reviewed.content
            crop = await client.call_tool("diagram_inspect_preview", {
                "review": "compare", "candidate": "Fitted labels", "region": [15, 24, 240, 145],
            })
            assert not crop.is_error, crop.content
            source_sha256 = crop.structured_content["image"]["sourcePngSha256"]
            bad_crop = await client.call_tool("diagram_inspect_preview", {
                "review": "compare", "candidate": "Fitted labels", "region": [15, 24, 520, 300],
            })
            assert bad_crop.is_error and "Region must fit" in str(bad_crop.content)
            request = {"document": revised, "review": "compare", "candidate": "Fitted labels",
                       "expected_png_sha256": source_sha256, "output": "delivery"}
            stale = await client.call_tool("diagram_export_reviewed", {**request, "document": initial})
            assert stale.is_error and "Native document changed" in str(stale.content)
            wrong_pixels = await client.call_tool("diagram_export_reviewed", {
                **request, "expected_png_sha256": "0" * 64,
            })
            assert wrong_pixels.is_error and "expected image digest" in str(wrong_pixels.content)
            assert not (tmp_path / "delivery").exists()
            exported = await client.call_tool("diagram_export_reviewed", request)
            assert not exported.is_error, exported.content
        root = tmp_path / "compare"
        receipt = result.structured_content
        assert receipt == json.loads((root / "comparison.json").read_bytes())
        picture, = (block for block in result.content if block.type == "image")
        image = b64decode(picture.data, validate=True)
        assert image == (root / "comparison.png").read_bytes()
        assert sha256(image).hexdigest() == receipt["artifacts"]["png"]["sha256"]
        assert receipt["frame"] == {"width": 520, "height": 300}
        assert receipt["sameTopology"]
        before, after = receipt["candidates"]
        assert [before["name"], after["name"]] == ["Current", "Fitted labels"]
        assert before["text"]["clipped"] == 1 and after["text"]["clipped"] == after["text"]["small"] == 0
        assert any(item["id"] == 1 and "clipped-text" in item["issues"] for item in before["findings"])
        assert after["findings"] == [] and before["findingsOmitted"] == after["findingsOmitted"] == 0
        assert before["routes"]["coverage"]["total"] == after["routes"]["coverage"]["total"] == 1
        assert before["nativeSha256"] != after["nativeSha256"]
        assert before["topologySha256"] == after["topologySha256"]
        for entry, document in zip((before, after), (initial, revised), strict=True):
            artifacts = entry["artifacts"]
            pixels = (root / artifacts["png"]["path"]).read_bytes()
            assert struct.unpack(">II", pixels[16:24]) == (520, 300)
            assert sha256(pixels).hexdigest() == artifacts["png"]["sha256"]
            metadata = ElementTree.parse(root / artifacts["svg"]["path"]).getroot().find(
                "{http://www.w3.org/2000/svg}metadata")
            snapshot = de.Open(json.loads(metadata.text))
            assert snapshot == document
            assert math.copysign(1, snapshot["nodes"][0]["metadata"]["zero"]) == -1
        full_image, = (block for block in reviewed.content if block.type == "image")
        exact = b64decode(full_image.data, validate=True)
        cropped_image, = (block for block in crop.content if block.type == "image")
        region = b64decode(cropped_image.data, validate=True)
        assert exact == (root / "candidate-2/preview.png").read_bytes()
        assert source_sha256 == reviewed.structured_content["image"]["sha256"] == sha256(exact).hexdigest()
        assert crop.structured_content["image"]["sha256"] == sha256(region).hexdigest()
        assert crop.structured_content["image"]["region"] == {"x": 15, "y": 24, "width": 240, "height": 145}
        from PIL import Image
        with Image.open(BytesIO(exact)) as full, Image.open(BytesIO(region)) as small:
            assert small.size == (240, 145)
            assert small.tobytes() == full.crop((15, 24, 255, 169)).tobytes()
        delivery = tmp_path / "delivery"
        manifest = json.loads((delivery / "delivery.json").read_bytes())
        assert manifest == exported.structured_content
        assert manifest["nativeSha256"] == after["nativeSha256"]
        assert manifest["previewSha256"] == source_sha256
        for item in manifest["artifacts"]:
            data = (delivery / item["path"]).read_bytes()
            assert (len(data), sha256(data).hexdigest()) == (item["bytes"], item["sha256"])
        for name in ("diagram.svg", "preview.png", "review.json"):
            assert (delivery / name).read_bytes() == (root / "candidate-2" / name).read_bytes()
        assert de.Open(delivery / "diagram.diagram.json") == revised
        with ZipFile(delivery / "diagram.pptx") as slide:
            xml = ElementTree.fromstring(slide.read("ppt/slides/slide1.xml"))
            assert len(xml.findall(".//{*}cxnSp")) == 1
            assert len(xml.findall(".//{*}stCxn")) == len(xml.findall(".//{*}endCxn")) == 1

    asyncio.run(verify())


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_preview_identifies_a_typed_label_covered_by_a_later_opaque_card(tmp_path):
    opaque = de.NodeStyleParams(fill="#d1ebf0", shadow=False)
    original = de.Diagram(
        [de.Node(1, "Covered contract", de.NodeParams(x=125, y=110, width=200, height=70)),
         de.Node("1", "Front card", de.NodeParams(x=80, y=70, width=295, height=150, z_index=10), opaque)],
        id="label-coverage",
    )
    moved = de.Update(original, "1", NodeParams=de.NodeParams(x=390, y=70, width=295, height=150, z_index=10))
    translucent = de.Update(original, "1", NodeStyleParams=de.NodeStyleParams(
        fill="#d1ebf0", shadow=False, opacity=.4))
    comparison = de.ComparePreviews(
        {"Covered": original, "Moved": moved, "Translucent": translucent}, tmp_path / "coverage",
        width=760, height=440, minimum_label_size=6, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    cover, move, fade = comparison["candidates"]
    assert [en["text"]["covered"] for en in (cover, move, fade)] == [1, 0, 0]
    assert all(en["text"]["occlusionSearchComplete"] for en in (cover, move, fade))
    manifest = json.loads((tmp_path / "coverage" / cover["artifacts"]["report"]["path"]).read_bytes())
    finding, = manifest["findings"]
    assert finding["id"] == 1 and finding["occluder"] == {"kind": "node", "id": "1"}
    assert finding["issues"] == ["covered-text"]
    assert de.Inspect(original, "1")["NodeParams"]["x"] == 80


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_preview_identifies_caption_occlusion_under_opaque_native_gradients(tmp_path):
    colors = [[0, "#d1ebf0", 1], [1, "#a5ccdd", 1]]
    original = de.Diagram(
        [de.Node("start", "Start", de.NodeParams(x=0, y=150, width=120, height=60)),
         de.Node("finish", "Finish", de.NodeParams(x=740, y=150, width=120, height=60)),
         de.Node("1", "Review", de.NodeParams(x=460, y=120, width=175, height=120, z_index=10),
                 de.NodeStyleParams(fill_stops=colors, shadow=False))],
        [de.Edge(1, "start", "finish", "Declared delivery window", de.EdgeParams(routing="straight"))],
        id="gradient-caption-coverage",
    )
    radial = de.Update(original, "1", NodeStyleParams=de.NodeStyleParams(
        fill_stops=colors, fill_kind="radial", shadow=False))
    translucent = de.Update(original, "1", NodeStyleParams=de.NodeStyleParams(
        fill_stops=[[0, "#d1ebf0", .75], [1, "#a5ccdd", 1]], shadow=False))
    output = tmp_path / "gradient-coverage"
    result = de.ComparePreviews(
        {"Linear": original, "Radial": radial, "Translucent gradient": translucent}, output,
        width=900, height=400, minimum_label_size=6, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    assert [candidate["text"]["covered"] for candidate in result["candidates"]] == [1, 1, 0]
    for candidate in result["candidates"][:2]:
        report = json.loads((output / candidate["artifacts"]["report"]["path"]).read_bytes())
        covered, = [finding for finding in report["findings"] if "covered-text" in finding["issues"]]
        assert covered["kind"] == "edge" and covered["id"] == 1
        assert covered["occluder"] == {"kind": "node", "id": "1"}


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_caption_backing_over_node_labels_targets_the_right_native_record(tmp_path):
    from diagramengine.preview import _caption_revision

    source = de.Diagram(
        [de.Node("request", "Request", de.NodeParams(x=0, y=160, width=120, height=60)),
         de.Node("deploy", "Deploy", de.NodeParams(x=700, y=160, width=120, height=60)),
         de.Node(1, "SLO", de.NodeParams(x=310, y=67, width=200, height=56))],
        [de.Edge("1", "request", "deploy", "Deployment window",
                 de.EdgeParams(routing="orthogonal", z_index=5, label_offset_y=-95),
                 metadata={"signed": -0.0, "ulp": 1.0000000000000002})],
    )
    settings = dict(width=900, height=400, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    original = de.RenderPreview(source, tmp_path / "original", **settings)
    cover, = [finding for finding in original["findings"] if "covered-text" in finding["issues"]]
    assert cover["kind"] == "node" and cover["id"] == 1
    assert cover["occluder"] == {"kind": "edge", "id": "1"}
    kept, protected = _caption_revision(source, original, False, "node", 30)
    assert kept == source and not protected
    updated, targets = _caption_revision(source, original, True, "node", 30)
    assert targets == [{"kind": "edge", "id": "1"}]
    after = de.RenderPreview(updated, tmp_path / "corrected", **settings)
    assert original["text"]["covered"] == 1 and after["text"]["covered"] == 0
    assert original["renderedRoutes"] == after["renderedRoutes"]
    assert original["viewBox"] == after["viewBox"]
    changes = de.CompareRevisions(source, updated)
    assert changes and all(change["id"] == "1" and change["path"] in (
        ["EdgeParams", "label_offset_x"], ["EdgeParams", "label_offset_y"]) for change in changes)
    assert math.copysign(1, updated["edges"][0]["metadata"]["signed"]) == -1
    assert updated["edges"][0]["metadata"]["ulp"] == 1.0000000000000002


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_multiline_publication_panels_reserve_actual_paragraph_space(tmp_path):
    original = de.Diagram([
        de.Node(1, "Sensors", de.NodeParams(x=0, y=0, width=200, height=100)),
        de.Node("1", "Equipment", de.NodeParams(x=450, y=0, width=200, height=100)),
    ], [de.Edge(1, 1, "1", EdgeParams=de.EdgeParams(routing="orthogonal"))], title="Field acquisition")
    copy = "Field review\nPrepared engineering inputs"
    book = de.ComposePublication(original, de.PublicationParams(editorial=de.PublicationEditorialParams(
        "banner", copy, context_style=de.NodeStyleParams(font_size=24, font_family="Arial"))))
    overview = book["pages"][0]
    context, = [n for n in overview["nodes"] if n["metadata"].get("publicationRole") == "editorial-context"]
    assert context["label"] == copy
    assert context["NodeParams"]["height"] >= 2 * 24 * 1.4 + 24
    assert original == book["pages"][-1]
    review = de.RenderPreview(overview, tmp_path / "editorial", width=1200, height=750,
                              channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    assert review["text"]["clipped"] == 0


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_preview_identifies_split_word_without_flagging_authored_lines(tmp_path):
    style = de.NodeStyleParams(font_size=24, font_weight=700)
    source = de.Diagram(
        [de.Node(1, "Introduction\nPage 11", de.NodeParams(x=100, y=100, width=150, height=125), style),
         de.Node("1", "Introduction\nPage 11", de.NodeParams(x=100, y=240, width=254, height=125), style)],
        id="word-split",
    )
    revised = de.Update(source, 1, NodeParams=de.NodeParams(x=100, y=100, width=254, height=125))
    result = de.ComparePreviews({"First": source, "Wider": revised}, tmp_path / "comparison",
                                width=650, height=530, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    before, after = result["candidates"]
    assert before["text"]["clipped"] == after["text"]["clipped"] == 0
    assert before["text"]["wordSplitAssessed"] == after["text"]["wordSplitAssessed"] == 2
    assert [before["text"]["splitWords"], after["text"]["splitWords"]] == [1, 0]
    finding, = (entry for entry in before["findings"] if "split-word" in entry["issues"])
    assert finding["id"] == 1 and finding["splitWords"] == ["Introduction"]


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_preview_prefers_path_boundaries_within_label_space(tmp_path):
    cases = {
        "domain/path/client_model": ["domain/path/", "client_model"],
        "host/engine-with-extremely-long-name": ["host/engine-with-", "extremely-long-name"],
        "camera_capture_controller": ["camera_capture_", "controller"],
        "domain/path/client_model final": ["domain/path/client_mo", "del final"],
        "abcdefghij/klmnopqrst/0123456789/": ["abcdefghij/klmnopqrst", "/0123456789/"],
    }
    style = de.NodeStyleParams(font_family="monospace", font_size=20)
    document = de.Diagram([
        de.Node(index, label, de.NodeParams(x=20, y=20 + index * 84, width=255, height=66), style)
        for index, label in enumerate(cases)
    ])
    out = tmp_path / "label-paths"
    de.RenderPreview(document, out, width=600, height=600, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    svg = ElementTree.parse(out / "diagram.svg")
    rendered = {json.loads(group.attrib["data-node-id"]):
                    [part.text for part in group.findall("./{*}text/{*}tspan")]
                for group in svg.findall(".//{*}g[@data-node-id]")}
    assert rendered == dict(enumerate(cases.values()))


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_review_can_include_original_raster_with_exact_source_binding(tmp_path):
    image = pytest.importorskip("PIL.Image")
    original = tmp_path / "original.png"
    image.new("RGB", (80, 60), "#21869b").save(original)
    digest = sha256(original.read_bytes()).hexdigest()
    document = de.Update(prepared(), metadata={"reconstruction": {"reference": {"sha256": digest}}})
    result = de.ComparePreviews({"Recovered": document}, tmp_path / "review", reference=original,
                                width=520, height=300, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    evidence = result["reference"]
    assert evidence["sourceSha256"] == digest
    assert (evidence["width"], evidence["height"], evidence["originalFormat"]) == (80, 60, "PNG")
    assert evidence["matchingCandidates"] == ["Recovered"]
    artifact = tmp_path / "review" / evidence["artifact"]["path"]
    assert sha256(artifact.read_bytes()).hexdigest() == evidence["artifact"]["sha256"]
    with image.open(artifact) as preserved:
        assert preserved.getpixel((35, 20)) == (33, 134, 155)
    inspected = de.InspectPreview(tmp_path / "review", reference=True, region=(35, 20, 10, 15))
    assert inspected["originalRaster"] and inspected["review"] == evidence
    assert inspected["image"]["sourcePngSha256"] == evidence["artifact"]["sha256"]
    with image.open(BytesIO(inspected["png"])) as region:
        assert region.size == (10, 15)
        assert region.getpixel((0, 0)) == (33, 134, 155)
    with image.open(tmp_path / "review" / "comparison.png") as panel:
        assert panel.getpixel((280, 150)) == (33, 134, 155)
    assert sha256(original.read_bytes()).hexdigest() == digest


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_technical_compartments_have_individual_solid_fill_contrast_findings(tmp_path):
    original = de.Diagram([
        de.Node(1, "Tracks", NodeParams=de.NodeParams(shape="rectangle", x=10, y=15, width=250, height=150),
                NodeStyleParams=de.NodeStyleParams(fill="#ffffff", color="#ffffff", shadow=False),
                NodeContentParams=de.NodeContentParams(kind="erd-entity", details="TrackId\nAlbumId")),
    ], id="table-contrast")
    repaired = de.Update(original, 1, NodeStyleParams=de.NodeStyleParams(
        fill="#ffffff", color="#17374a", shadow=False))
    results = de.ComparePreviews({"Before": original, "Reviewed": repaired}, tmp_path / "compare",
                                 width=720, height=440, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    first, second = results["candidates"]
    assert first["text"]["contrastAssessed"] == second["text"]["contrastAssessed"] == 2
    assert first["text"]["lowContrast"] == 2 and second["text"]["lowContrast"] == 0
    assert {(finding["id"], finding["role"], finding["contrastRatio"]) for finding in first["findings"]} == {
        (1, "header", 1), (1, "details", 1),
    }
    assert second["findings"] == []


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_rendered_caption_distance_identifies_its_own_connector(tmp_path):
    nodes = [
        de.Node(1, "Source", de.NodeParams(x=30, y=30, width=130, height=70)),
        de.Node("1", "Destination", de.NodeParams(x=390, y=30, width=130, height=70)),
    ]
    original = de.Diagram(nodes, [de.Edge(1, 1, "1", "Version constraint",
        EdgeParams=de.EdgeParams(routing="straight", label_offset_y=190))], id="caption-distance")
    repaired = de.Update(original, 1, kind="edge", EdgeParams=de.EdgeParams(routing="straight"))
    comparison = de.ComparePreviews({"Distant": original, "Reviewed": repaired}, tmp_path / "routes",
                                    width=800, height=460, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    before, after = comparison["candidates"]
    distant, = (item for item in before["findings"] if "distant-caption" in item["issues"])
    assert distant["kind"] == "edge" and distant["role"] == "caption" and distant["id"] == 1
    assert distant["captionGapLowerBoundPx"] > 24
    assert before["text"]["distantCaptions"] == 1 and after["text"]["distantCaptions"] == 0
    assert before["text"]["unassessedCaptionGaps"] == after["text"]["unassessedCaptionGaps"] == 0
    assert comparison["sameTopology"]


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_rendered_crossings_use_stroked_paths_and_typed_edge_names(tmp_path):
    def node(id, x, y, side):
        return de.Node(id, str(id), NodeParams=de.NodeParams(x=x, y=y, width=90, height=48),
                       ports=[de.Port("anchor", side=side)])
    nodes = [node(1, 0, 160, "right"), node("1", 450, 160, "left"),
             node(2, 220, 0, "bottom"), node("2", 220, 320, "top")]
    endpoints = de.EdgeParams(routing="orthogonal", source_port="anchor", target_port="anchor")
    original = de.Diagram(nodes, [de.Edge(1, 1, "1", EdgeParams=endpoints),
                                  de.Edge("1", 2, "2", EdgeParams=endpoints)], id="measured-route-ink")
    hidden = de.Update(original, "1", kind="edge", EdgeStyleParams=de.EdgeStyleParams(opacity=0))
    output = tmp_path / "route-comparison"
    report = de.ComparePreviews({"Both strokes": original, "One stroke": hidden}, output,
                                width=640, height=440, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    both, one = report["candidates"]
    assert both["routes"]["crossingPairs"] == one["routes"]["crossingPairs"] == 1
    assert both["renderedRoutes"]["crossingPairs"] == 1
    assert one["renderedRoutes"]["crossingPairs"] == 0
    assert one["renderedRoutes"]["total"] == 2 and one["renderedRoutes"]["assessed"] == 1
    actual = json.loads((output / both["artifacts"]["report"]["path"]).read_bytes())
    crossing, = actual["renderedRoutes"]["crossingPairs"]
    assert crossing["ids"] == [1, "1"] and len(crossing["points"]) == 1


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_connector_ink_reports_typed_low_contrast_without_rewriting_native_style(tmp_path):
    source = de.Diagram(
        [de.Node(1, NodeParams=de.NodeParams(x=20, y=30)),
         de.Node("1", NodeParams=de.NodeParams(x=380, y=30)),
         de.Node("next", NodeParams=de.NodeParams(x=380, y=200))],
        [de.Edge(1, 1, "1", EdgeParams=de.EdgeParams(routing="straight"),
                 EdgeStyleParams=de.EdgeStyleParams(color="#ffff00")),
         de.Edge("1", 1, "next", EdgeParams=de.EdgeParams(routing="straight"),
                 EdgeStyleParams=de.EdgeStyleParams(color="#183442")),
         de.Edge("hidden", "1", "next", EdgeParams=de.EdgeParams(routing="straight"),
                 EdgeStyleParams=de.EdgeStyleParams(color="#ffffff", opacity=0))],
        ThemeParams=de.ThemeParams(background="#ffffff"),
    )
    adjusted = de.Update(source, 1, kind="edge", EdgeStyleParams=de.EdgeStyleParams(color="#777700"))
    report = de.ComparePreviews({"Authored": source, "Approved ink": adjusted}, tmp_path / "ink",
                                width=650, height=430, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    before, after = [entry["connectorInk"] for entry in report["candidates"]]
    assert before["visible"] == before["assessed"] == after["visible"] == after["assessed"] == 2
    assert before["findings"] == [{"id": 1, "contrastRatio": 1.074}]
    assert type(before["findings"][0]["id"]) is int and not after["findings"]
    assert report["sameTopology"] and source["edges"][0]["EdgeStyleParams"]["color"] == "#ffff00"


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_layout_exploration_saves_exact_detached_renders_and_abstains_on_unsupported_ink(tmp_path):
    original = de.Diagram([
        de.Node(1, "Ingest", NodeParams=de.NodeParams(x=40, y=0), metadata={"signed": -0.0}),
        de.Node("1", "Validate", NodeParams=de.NodeParams(x=1600, y=40)),
        de.Node(3, "Publish", NodeParams=de.NodeParams(x=2100, y=0)),
    ], [de.Edge(1, 1, "1", EdgeParams=de.EdgeParams(routing="orthogonal")),
        de.Edge("1", "1", 3, EdgeParams=de.EdgeParams(routing="orthogonal"))], id="layout-options")
    channel = os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]
    output = tmp_path / "options"
    report = de.ExploreLayouts(original, output, reflow=True, width=850, height=440, channel=channel)
    assert report["sameTopology"] and report["candidates"][0]["name"] == "Current"
    assert len(report["candidates"]) >= 2
    assert [a["name"] for a in report["layoutSearch"]["attempts"]] == [
        "Protected layout", "Reflow", "Alternate direction"]
    for index, entry in enumerate(report["candidates"], 1):
        artifact = entry["artifacts"]["native"]
        path = output / artifact["path"]
        assert path == output / f"candidate-{index}" / "native.diagram.json"
        assert sha256(path.read_bytes()).hexdigest() == artifact["sha256"] == entry["nativeSha256"]
        value = de.Open(path)
        assert [n["id"] for n in value["nodes"]] == [1, "1", 3]
        assert math.copysign(1, value["nodes"][0]["metadata"]["signed"]) == -1
        assert [(e["id"], e["source"], e["target"]) for e in value["edges"]] == [
            (1, 1, "1"), ("1", "1", 3)]
        preview = de.InspectPreview(output, candidate=entry["name"])
        assert sha256(preview["png"]).hexdigest() == entry["artifacts"]["png"]["sha256"]
    assert original["nodes"][1]["NodeParams"]["x"] == 1600
    original_artifact = output / report["candidates"][0]["artifacts"]["native"]["path"]
    original_artifact.write_bytes(b"{}")
    with pytest.raises(ValueError, match="Review artifact changed"):
        de.InspectPreview(output, candidate="Current")

    curve = de.Diagram(original["nodes"][:2], [de.Edge(1, 1, "1",
        EdgeParams=de.EdgeParams(routing="curve"))], id="curve-review")
    incomplete = de.ExploreLayouts(curve, tmp_path / "curves", width=600, height=350, channel=channel)
    assert len(incomplete["candidates"]) == 1
    assert incomplete["layoutSearch"]["attempts"][0]["status"] == "refused"
    assert not incomplete["layoutSearch"]["baselineCoverageComplete"]
    assert incomplete["layoutSearch"]["suggested"] is None

    alternatives = de.ExploreLayouts(curve, tmp_path / "curve-reflow", reflow=True,
                                     width=600, height=350, channel=channel)
    assert len(alternatives["candidates"]) >= 2 and alternatives["sameTopology"]
    assert any(a.get("solver") == "elk-layered" for a in alternatives["layoutSearch"]["attempts"])
    assert not alternatives["layoutSearch"]["baselineCoverageComplete"]
    assert alternatives["layoutSearch"]["suggested"] is None


def test_layout_recommendation_requires_no_measured_tradeoff():
    from copy import deepcopy
    from diagramengine.preview import _compare_layout_quality

    base = {"name": "Current", "occupiedFrameRatio": .6,
            "groupFrames": {"complete": True, "overlapPairs": 0},
            "renderedRoutes": {"total": 5, "assessed": 5, "crossingPairs": 2, "crossingPointCount": 2,
                               "sharedPairs": 1, "crowdedChannelPairCount": 1,
                               "crossingSearchComplete": True, "sharedSearchComplete": True,
                               "crowdedChannelSearchComplete": True},
            "routes": {"coverage": {"unassessed": 0}, "obstacleContacts": 0,
                       "estimatedCaptionConflicts": 0, "captionSearchComplete": True},
            "text": {"labels": 6, "clipped": 1, "small": 0, "covered": 0, "distantCaptions": 0,
                     "splitWords": 0, "lowContrast": 0, "contrastUnassessed": 2, "wordSplitAssessed": 6,
                     "smallestPx": 14, "occlusionSearchComplete": True, "unassessedClips": 0,
                     "unassessedCaptionGaps": 0, "captionRouteConflicts": 0,
                     "captionRouteSearchComplete": True}}
    improved = deepcopy(base)
    improved["name"] = "Less overlap"
    improved["renderedRoutes"]["sharedPairs"] = 0
    tradeoff = deepcopy(improved)
    tradeoff["name"] = "Less readable"
    tradeoff["text"]["smallestPx"] = 13.5
    crowding = deepcopy(improved)
    crowding["name"] = "Crowded fan"
    crowding["renderedRoutes"]["crowdedChannelPairCount"] = 2
    missing = deepcopy(improved)
    missing["name"] = "Missing coverage"
    missing["renderedRoutes"]["assessed"] = 4
    assert _compare_layout_quality([base, tradeoff, missing, crowding, improved]) == {
        "supportedImprovements": ["Less overlap"], "suggested": "Less overlap",
        "baselineCoverageComplete": True,
        "tradeoffs": [
            {"name": "Less readable", "improved": [{"metric": "sharedRoutePairs", "before": 1, "after": 0}],
             "regressed": [{"metric": "smallestLabelPx", "before": 14, "after": 13.5}]},
            {"name": "Crowded fan", "improved": [{"metric": "sharedRoutePairs", "before": 1, "after": 0}],
             "regressed": [{"metric": "crowdedChannelPairs", "before": 1, "after": 2}]},
        ],
    }


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_channel_reflow_is_rendered_and_withheld_when_it_loses_frame_occupancy(tmp_path):
    positions = [(330, 0), (700, 120), (330, 220), (660, 330), (330, 470), (800, 500)]
    nodes = [de.Node(1, "Input registry", de.NodeParams(x=0, y=200, width=160, height=60))]
    nodes += [de.Node(str(i), f"Declared dependency {i}", de.NodeParams(x=x, y=y, width=191, height=60))
              for i, (x, y) in enumerate(positions, 1)]
    edges = [de.Edge(str(i), 1, str(i), f"v1.{i}.0", de.EdgeParams(routing="orthogonal"))
             for i in range(1, 7)]
    document = de.Diagram(nodes, edges, id="crowded-version-captions")
    out = tmp_path / "channels"
    result = de.ExploreLayouts(document, out, width=850, height=570, minimum_label_size=10,
                               reflow=True, polish=True, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    rendered = {entry["name"]: entry for entry in result["candidates"]}
    current, reflow = rendered["Current"], rendered["Channel-separated reflow"]
    assert reflow["renderedRoutes"]["crowdedChannelPairCount"] < current["renderedRoutes"]["crowdedChannelPairCount"]
    assert reflow["text"]["captionRouteConflicts"] == 0
    assert reflow["occupiedFrameRatio"] < current["occupiedFrameRatio"]
    assert reflow["refinement"] == {
        "operation": "channel-reflow", "source": "Reflow", "comparedWith": "Current", "verified": False,
    }
    assert result["sameTopology"] and reflow["name"] not in result["layoutSearch"]["supportedImprovements"]
    tradeoff = next(item for item in result["layoutSearch"]["tradeoffs"] if item["name"] == reflow["name"])
    assert {"metric": "occupiedFrameRatio", "before": current["occupiedFrameRatio"],
            "after": reflow["occupiedFrameRatio"]} in tradeoff["regressed"]
    installed = de.Open(out / reflow["artifacts"]["native"]["path"])
    assert [(e["id"], e["source"], e["target"], e["label"]) for e in installed["edges"]] == [
        (e["id"], e["source"], e["target"], e["label"]) for e in document["edges"]
    ]
    assert de.CompareRevisions(de.Open(out / current["artifacts"]["native"]["path"]), document) == []


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_rendered_route_totals_are_complete_when_crossing_details_are_sampled(tmp_path):
    nodes, edges = [], []
    for i in range(20):
        for axis, points in [
            ("h", [(0, 220 + 38*i, "right"), (1220, 220 + 38*i, "left")]),
            ("v", [(220 + 38*i, 0, "bottom"), (220 + 38*i, 1220, "top")]),
        ]:
            ids = [f"{axis}-{i}-{end}" for end in ("from", "to")]
            nodes += [de.Node(id, NodeParams=de.NodeParams(x=x, y=y, width=36, height=32),
                              ports=[de.Port("pin", side=side)]) for id,(x,y,side) in zip(ids,points)]
            edges.append(de.Edge(f"{axis}-{i}", *ids, EdgeParams=de.EdgeParams(
                routing="straight", source_port="pin", target_port="pin")))
    document = de.Diagram(nodes, edges, id="dense-painted-crossings")
    result = de.RenderPreview(document, tmp_path/"measured", width=700, height=650,
                              channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    report = result["renderedRoutes"]
    assert report["crossingSearchComplete"] and report["assessed"] == 40
    assert report["crossingPairCount"] == report["crossingPointCount"] == 400
    assert len(report["crossingPairs"]) == 128 and report["crossingPairsOmitted"] == 272


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_caption_route_search_preserves_coverage_when_its_witness_sample_fills(tmp_path):
    def pin(identity, x, y, side):
        return de.Node(identity, NodeParams=de.NodeParams(x=x, y=y, width=36, height=32),
                       ports=[de.Port("terminal", side=side)])

    def wire(identity, source, target, label=""):
        return de.Edge(identity, source, target, label, de.EdgeParams(
            routing="straight", source_port="terminal", target_port="terminal"))

    nodes = [pin("left", 0, 200, "right"), pin("right", 410, 200, "left")]
    edges = [wire("caption", "left", "right", "Declared revision")]
    for i in range(15):
        top, bottom = f"start-{i}", f"end-{i}"
        nodes += [pin(top, 190 + 2*i, 0, "bottom"), pin(bottom, 190 + 2*i, 400, "top")]
        edges.append(wire(i, top, bottom))
    report = de.RenderPreview(de.Diagram(nodes, edges), tmp_path / "crowded-caption", width=700, height=650,
                              channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    assert report["text"]["captionRouteSearchComplete"]
    assert report["text"]["captionRouteConflicts"] == 1
    finding = next(row for row in report["findings"] if row["id"] == "caption")
    assert len(finding["interferingConnectors"]) == 12
    assert finding["interferingConnectorsOmitted"] == 3


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_layout_exploration_keeps_locked_layer_shape_and_ancestor(tmp_path):
    metadata = {"diagramStudioLayers": [
        {"id": "base", "name": "Base", "visible": True, "locked": False},
        {"id": "hold", "name": "Reviewed", "visible": True, "locked": True},
    ]}
    original = de.Diagram([
        de.Node("outer", "Reviewed section", NodeParams=de.NodeParams(shape="group", x=1200, y=30,
                                                                         width=260, height=170)),
        de.Node(1, "Fixed item", NodeParams=de.NodeParams(parent="outer", x=30, y=60),
                metadata={"diagramStudioLayer": "hold"}),
        de.Node("1", "Unrelated", NodeParams=de.NodeParams(x=0, y=0)),
    ], id="layer-respect", metadata=metadata)
    output = tmp_path / "protected"
    result = de.ExploreLayouts(original, output, width=600, height=350, reflow=True,
                               channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    assert [entry["name"] for entry in result["candidates"]] == ["Current"]
    assert result["layoutSearch"]["suggested"] is None
    assert any("unlock the affected layers" in attempt.get("reason", "")
               for attempt in result["layoutSearch"]["attempts"])
    native = output / result["candidates"][0]["artifacts"]["native"]["path"]
    assert de.CompareRevisions(de.Open(native), original) == []


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_caption_ink_is_independent_of_connector_and_survives_native_exports(tmp_path):
    from playwright.sync_api import expect, sync_playwright
    from xml.etree import ElementTree as ET

    source = de.Diagram(
        [de.Node(1, "Read", de.NodeParams(x=30, y=50)),
         de.Node("1", "Write", de.NodeParams(x=410, y=50))],
        [de.Edge(1, 1, "1", "Prepared rows", de.EdgeParams(routing="straight"),
                 de.EdgeStyleParams(color="#e8cc30"))], id="caption-ink",
    )
    old_wire = json.loads(json.dumps(source))
    old_wire["edges"][0]["EdgeStyleParams"].pop("label_color")
    assert de.Open(old_wire) == source
    style = de.EdgeStyleParams(color="#e8cc30", label_color="#1c334a")
    revised = de.Update(source, 1, kind="edge", EdgeStyleParams=style)
    assert de.Inspect(source, 1, kind="edge")["EdgeStyleParams"]["label_color"] is None

    html = tmp_path / "author.html"
    de.Export(source, html)
    with sync_playwright() as driver, driver.chromium.launch(
        channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"], headless=True
    ) as browser:
        page = browser.new_page()
        page.goto(html.as_uri())
        caption = page.get_by_role("button", name="Connection caption: Prepared rows", exact=True)
        path = page.locator(".react-flow__edge-path")
        expect(caption).to_have_css("color", "rgb(232, 204, 48)")
        expect(path).to_have_css("stroke", "rgb(232, 204, 48)")
        result = page.evaluate("""style => {
            const api = document.querySelector('[data-de-mount]').diagramEngine;
            const prior = api.Inspect();
            api.Update({target:1, kind:'edge', EdgeStyleParams:style}, prior.revision);
            return {before:prior.engineId, after:api.Inspect()};
        }""", revised["edges"][0]["EdgeStyleParams"])
        assert result["before"] == result["after"]["engineId"]
        assert de.Open(result["after"]["document"]) == revised
        expect(caption).to_have_css("color", "rgb(28, 51, 74)")
        expect(path).to_have_css("stroke", "rgb(232, 204, 48)")
        page.get_by_role("button", name="Undo", exact=True).click()
        expect(caption).to_have_css("color", "rgb(232, 204, 48)")

    report = de.RenderPreview(revised, tmp_path / "review", width=720, height=350,
                              channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    svg = ET.parse(tmp_path / "review" / "diagram.svg").getroot()
    assert svg.find('.//{*}g[@data-edge-label-id="1"]/{*}text').attrib["fill"] == "#1c334a"
    assert svg.find('.//{*}path[@data-edge-id="1"]').attrib["stroke"] == "#e8cc30"
    assert report["text"]["lowContrast"] == 0
    deck = tmp_path / "label.pptx"
    de.Export(revised, deck)
    with ZipFile(deck) as archive:
        slide = ET.fromstring(archive.read("ppt/slides/slide1.xml"))
        assert slide.find(".//{*}cxnSp/{*}spPr/{*}ln/{*}solidFill/{*}srgbClr").attrib["val"] == "E8CC30"
        caption = next(shape for shape in slide.findall(".//{*}sp") if shape.find(".//{*}t") is not None
                       and shape.find(".//{*}t").text == "Prepared rows")
        assert caption.find(".//{*}rPr/{*}solidFill/{*}srgbClr").attrib["val"] == "1C334A"
        assert de.Open(json.loads(ET.fromstring(archive.read("customXml/item1.xml")).text)["document"]) == revised
        assert slide.find(".//{*}cxnSp//{*}stCxn") is not None
        assert slide.find(".//{*}cxnSp//{*}endCxn") is not None


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_layout_polish_repaints_measured_labels_without_changing_relationship_colors(tmp_path):
    styles = de.NodeStyleParams(fill_stops=[[0, "#eae9d7", 1], [1, "#f6f7ed", 1]],
                               color="#faf8e6", shadow=False)
    source = de.Diagram(
        [de.Node(1, "Early stage", de.NodeParams(x=0, y=0, width=195, height=100), styles),
         de.Node("1", "Final stage", de.NodeParams(x=400, y=25, width=195, height=100), styles)],
        [de.Edge("build", 1, "1", "Declared input", de.EdgeParams(routing="orthogonal"),
                 de.EdgeStyleParams(color="#d4b943"), metadata={"sourceNumber": -0.0})],
        ThemeParams=de.ThemeParams(node_background="#ffffff"),
    )
    root = tmp_path / "polish"
    comparison = de.ExploreLayouts(source, root, polish=True, width=800, height=500,
                                   minimum_label_size=4, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    names = {entry["name"]: entry for entry in comparison["candidates"]}
    clean = names["Text contrast"]
    assert clean["refinement"]["verified"]
    seed = names[clean["refinement"]["source"]]
    assert seed["text"]["lowContrast"] == 3 and clean["text"]["lowContrast"] == 0
    assert seed["renderedRoutes"] == clean["renderedRoutes"]
    assert comparison["sameTopology"]
    candidate = de.Open(root / clean["artifacts"]["native"]["path"])
    predecessor = de.Open(root / seed["artifacts"]["native"]["path"])
    diffs = de.CompareRevisions(predecessor, candidate)
    assert {(change["kind"], type(change["id"]), change["id"], tuple(change["path"])) for change in diffs} == {
        ("nodes", int, 1, ("NodeStyleParams", "color")),
        ("nodes", str, "1", ("NodeStyleParams", "color")),
        ("edges", str, "build", ("EdgeStyleParams", "label_color")),
    }
    assert de.Open(root / names["Current"]["artifacts"]["native"]["path"]) == source
    png = de.InspectPreview(root, candidate="Text contrast")
    delivery = de.ExportReviewedDiagram(candidate, root, tmp_path / "delivery", candidate="Text contrast",
                                       expected_png_sha256=png["image"]["sourcePngSha256"], formats=("pptx",))
    assert delivery["nativeSha256"] == clean["nativeSha256"]


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_polish_fits_measured_card_and_keeps_native_accent_ink(tmp_path):
    paper = de.NodeStyleParams(font_size=18, font_weight=600, color="#5a381a", shadow=False,
                               fill_stops=[[0, "#eee5d0", 1], [1, "#f5efe0", 1]])
    dark = de.NodeStyleParams(font_size=15, fill="#1a3543", color="#64a6be", shadow=False)
    source = de.Diagram(
        [de.Node(1, "Deduplicate concurrent requests\nStore verified package metadata\nRetain the literal install scope",
                 de.NodeParams(x=30, y=45, width=285, height=46), paper, metadata={"signed": -0.0}),
         de.Node("1", "Resolve recorded version", de.NodeParams(x=410, y=80, width=194, height=104), dark),
         de.Node(3, "Place local package", de.NodeParams(x=410, y=228, width=194, height=104), dark)],
        [de.Edge("1", 1, "1", "exact release", de.EdgeParams(routing="orthogonal"),
                 de.EdgeStyleParams(color="#c49369")),
         de.Edge(1, 1, 3, "recorded local scope", de.EdgeParams(routing="orthogonal"),
                 de.EdgeStyleParams(color="#96729a"))],
        ThemeParams=de.ThemeParams(font_family="Georgia", background="#f8f5e9", node_background="#f8f5e9"),
        id="bounded-publication-fit",
    )
    output = tmp_path / "iterative"
    result = de.ExploreLayouts(source, output, width=1150, height=680, minimum_label_size=10,
                               reflow=True, polish=True, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    entries = {entry["name"]: entry for entry in result["candidates"]}
    current = entries["Current"]
    fitted = entries["Fit clipped labels"]
    toned = entries["Text contrast"]
    assert (current["text"]["clipped"], fitted["text"]["clipped"], toned["text"]["clipped"]) == (1, 0, 0)
    assert (current["text"]["covered"], fitted["text"]["covered"]) == (1, 0)
    assert fitted["refinement"]["verified"] and toned["refinement"]["verified"]
    assert current["text"]["lowContrast"] == 2 and toned["text"]["lowContrast"] == 0
    hidden = next(f for f in current["findings"] if "covered-text" in f["issues"])
    assert hidden["id"] == 1 and hidden["occluder"] == {"kind": "node", "id": "1"}
    native = de.Open(output / toned["artifacts"]["native"]["path"])
    assert math.copysign(1, native["nodes"][0]["metadata"]["signed"]) == -1
    assert result["sameTopology"] and result["layoutSearch"]["suggested"] == "Text contrast"
    changes = de.CompareRevisions(source, native)
    assert [(entry["kind"], entry["id"], entry["path"]) for entry in changes] == [
        ("nodes", 1, ["NodeParams", "height"]),
        ("edges", "1", ["EdgeStyleParams", "label_color"]),
        ("edges", 1, ["EdgeStyleParams", "label_color"]),
    ]
    assert all(edge["EdgeStyleParams"]["label_color"] not in (None, "#000000", "#ffffff") for edge in native["edges"])
    last = result["candidates"][-1]
    assert de.InspectPreview(output, candidate=last["name"])["review"]["nativeSha256"] == last["nativeSha256"]


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_preview_tracks_a_typed_connector_crossing_a_caption(tmp_path):
    nodes = [
        de.Node("a", "Start", de.NodeParams(x=20, y=150, width=100, height=75)),
        de.Node("b", "Done", de.NodeParams(x=520, y=150, width=100, height=75)),
        de.Node("c", "Other input", de.NodeParams(x=270, y=15, width=100, height=70)),
        de.Node("d", "Other output", de.NodeParams(x=270, y=305, width=100, height=70)),
    ]
    source = de.Diagram(
        nodes, [
            de.Edge(1, "a", "b", "Declared processing", de.EdgeParams(routing="orthogonal")),
            de.Edge("1", "c", "d", EdgeParams=de.EdgeParams(routing="straight", z_index=1),
                    EdgeStyleParams=de.EdgeStyleParams(color="#127b99")),
        ], id="crossed-caption",
    )
    # The vertical relationship has named endpoints to ensure it crosses the
    # other edge's text plate rather than approaching from a sideways default.
    source = de.Update(source, "c", ports=[de.Port("end", side="bottom")])
    source = de.Update(source, "d", ports=[de.Port("start", side="top")])
    source = de.Update(source, "1", kind="edge",
                       EdgeParams=de.EdgeParams(routing="straight", z_index=1,
                                                source_port="end", target_port="start"))
    moved = de.Update(source, 1, kind="edge",
                      EdgeParams=de.EdgeParams(routing="orthogonal", label_offset_x=-100))
    options = {"width":800,"height":480,"minimum_label_size":4,
               "channel":os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]}
    trial = de.ComparePreviews({"Original":source, "Moved":moved}, tmp_path / "comparison", **options)
    before, after = trial["candidates"]
    assert before["text"]["captionRouteSearchComplete"] and after["text"]["captionRouteSearchComplete"]
    assert before["text"]["captionRouteConflicts"] == 1
    assert after["text"]["captionRouteConflicts"] == 0
    incident, = [item for item in before["findings"] if "interfering-connector" in item["issues"]]
    assert type(incident["id"]) is int and incident["id"] == 1
    assert incident["interferingConnectors"] == [{"id":"1", "paintedAbove":True}]


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_measured_caption_repair_keeps_frame_and_typed_routes(tmp_path):
    from diagramengine.preview import _caption_revision

    def anchored(identity, x, y, side):
        return de.Node(identity, str(identity), de.NodeParams(x=x, y=y, width=120, height=80),
                       ports=[de.Port("terminal", side=side)])

    source = de.Diagram(
        [anchored(1, 0, 200, "right"), anchored("1", 600, 200, "left"),
         anchored("up", 300, 0, "bottom"), anchored("down", 300, 480, "top")],
        [de.Edge(1, 1, "1", "Prepared sample payload", de.EdgeParams(
            routing="orthogonal", source_port="terminal", target_port="terminal"),
            metadata={"signed": -0.0}),
         de.Edge("1", "up", "down", EdgeParams=de.EdgeParams(
            routing="orthogonal", source_port="terminal", target_port="terminal"))],
    )
    settings = dict(width=900, height=650, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    before = de.RenderPreview(source, tmp_path / "before", **settings)
    assert before["text"]["captionRouteConflicts"] == 1
    assert len(before["captionPlates"]) == 1 and type(before["captionPlates"][0]["id"]) is int
    proposal, targets = _caption_revision(source, before, False, "node", 30)
    assert targets == [{"kind": "edge", "id": 1}]
    after = de.RenderPreview(proposal, tmp_path / "after", **settings)
    assert after["viewBox"] == before["viewBox"] and after["scale"] == before["scale"]
    assert after["text"]["captionRouteConflicts"] == after["text"]["distantCaptions"] == 0
    assert after["renderedRoutes"] == before["renderedRoutes"]
    changes = de.CompareRevisions(source, proposal)
    assert changes and all(item["id"] == 1 and item["path"] in (
        ["EdgeParams", "label_offset_x"], ["EdgeParams", "label_offset_y"]) for item in changes)
    assert math.copysign(1, proposal["edges"][0]["metadata"]["signed"]) == -1


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_preview_finds_overlapping_peer_group_frames_without_flagging_containment(tmp_path):
    frame_style = de.NodeStyleParams(border_width=10, shadow=False)
    original = de.Diagram([
        de.Node(1, "Sources", de.NodeParams(x=0,y=0,width=300,height=200,shape="group"), frame_style),
        de.Node("nested", "Account detail", de.NodeParams(x=20,y=55,width=155,height=90,shape="group",parent=1)),
        # Only the visible frame envelopes overlap in this case.
        de.Node("1", "Report", de.NodeParams(x=296,y=40,width=210,height=160,shape="group"), frame_style),
    ], id="group-bounds")
    clear = de.Update(original, "1", NodeParams=de.NodeParams(x=350,y=40,width=210,height=160,shape="group"))
    compared = de.ComparePreviews({"Overlay":original, "Separate":clear}, tmp_path / "frames",
                                   width=830,height=420,channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    before,after = (item["groupFrames"] for item in compared["candidates"])
    assert before["complete"] and after["complete"]
    assert before["assessed"] == after["assessed"] == 3
    assert before["overlapPairs"] == 1 and after["overlapPairs"] == 0
    assert before["overlaps"][0]["ids"] == [1, "1"]
    assert before["overlaps"][0]["widthPx"] > 1
    assert not after["overlaps"]


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_composition_review_preserves_typed_peers_and_measures_spacing_and_hierarchy(tmp_path):
    page = de.Diagram([
        de.Node("group", "Acquisition", de.NodeParams(width=550, height=260, shape="group"),
                de.NodeStyleParams(font_size=24, font_weight=700)),
        de.Node(1, "Observe", de.NodeParams(x=40, y=75, width=145, height=60, parent="group")),
        de.Node("1", "Validate", de.NodeParams(x=245, y=87, width=145, height=60, parent="group")),
    ])
    corrected = de.Update(page, "1", NodeParams=de.NodeParams(x=215, y=75, width=145, height=60, parent="group"))
    output = tmp_path / "composition"
    comparison = de.ComparePreviews({"Original":page, "Aligned":corrected}, output,
                                    width=800, height=440, channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"])
    a, b = (entry["composition"] for entry in comparison["candidates"])
    assert a["coverage"] == b["coverage"] == {"total": 3, "assessed": 3, "complete": True}
    assert a["siblingSpacing"]["complete"] and b["siblingSpacing"]["complete"]
    first, second = (data["siblingSpacing"]["rows"] for data in (a, b))
    assert first["tightest"]["ids"] == second["tightest"]["ids"] == [1, "1"]
    assert first["tightest"]["parent"] == second["tightest"]["parent"] == "group"
    assert first["alignedLeadingEdges"] == 0 and second["alignedLeadingEdges"] == 1
    assert first["medianGapPx"] > second["medianGapPx"] > 0
    assert a["groupInsets"][0]["insetsPx"]["right"] < b["groupInsets"][0]["insetsPx"]["right"]
    assert b["typography"]["group-label"]["bold"] == 1
    assert b["typography"]["group-label"]["minimumPx"] > b["typography"]["label"]["maximumPx"]
    assert all(margin >= 0 for margin in b["canvasMarginsPx"].values())
    assert de.InspectPreview(output, candidate="Aligned")["review"]["composition"] == b
