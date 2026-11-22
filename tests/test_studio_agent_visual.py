import base64
from hashlib import sha256
from importlib.util import find_spec
from io import BytesIO
import json
import os
import sys

import pytest

from diagramengine import (
    Diagram, DiagramDocument, Edge, EdgeParams, MotionKeyframe, MotionTimeline, MotionTrack,
    Node, NodeParams, NodeStyleParams, Port, ThemeParams, Update, WithMotion,
)
from diagramengine.studio_agent_visual import _bounded_screenshot, _selection, capture_visual, compare_visual, main


requires_browser = pytest.mark.skipif(
    not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the headless browser verification",
)
_BACKGROUND = (244, 247, 251)
_ORANGE = (255, 85, 34)
_GREEN = (50, 190, 74)


def _node(identifier, x, y, color, **options):
    return Node(
        identifier, str(identifier),
        NodeParams=NodeParams(x=x, y=y, width=80, height=55, **options),
        NodeStyleParams=NodeStyleParams(fill=color, border_color=color, shadow=False),
    )


def _diagram(identifier="diagram"):
    return Diagram(
        id=identifier,
        nodes=[_node(1, -15, 20, "#ff5522"), _node("1", 250, 20, "#32be4a")],
        edges=[Edge("step", 1, "1", label="Path", EdgeParams=EdgeParams(routing="orthogonal", label_offset_y=-135))],
        ThemeParams=ThemeParams(background="#f4f7fb"),
    )


@pytest.mark.parametrize("options, message", [
    ({"width": 901}, "dimensions"),
    ({"height": True}, "dimensions"),
    ({"crop": [0, 0, -1, 1]}, "source crop"),
    ({"crop": [float("inf"), 0, 1, 1]}, "source crop"),
    ({"crop": [0, 0, 1, 1], "node_ids": [1]}, "either a source crop"),
    ({"edge_ids": ["absent"]}, "selection identity"),
    ({"node_ids": [1, 1.]}, "distinct typed identities"),
    ({"page": 1}, "page identity"),
    ({"timeout": 31}, "time"),
    ({"motion_time": 1}, "declared native Motion"),
])
def test_visual_rejects_invalid_requests_before_launch(options, message):
    with pytest.raises(ValueError, match=message):
        capture_visual(_diagram(), **options)


def test_visual_cancellation_refuses_before_reading_input_or_creating_output(tmp_path, monkeypatch, capsys):
    cancel = tmp_path / "cancel"
    cancel.touch()
    output = tmp_path / "output.json"
    monkeypatch.setattr(sys, "argv", ["studio_agent_visual", str(tmp_path / "missing"),
                                     str(output), "--cancel-file", str(cancel)])
    with pytest.raises(SystemExit) as error:
        main()
    assert error.value.code == 1
    assert "canceled" in capsys.readouterr().err
    assert not output.exists()


def test_visual_stops_before_deadline_or_cancelled_render():
    with pytest.raises(InterruptedError, match="canceled"):
        capture_visual(_diagram(), interrupted=lambda: True)


@requires_browser
def test_studio_visual_captures_exact_native_motion_time():
    native = WithMotion(_diagram(), MotionTimeline(4, tracks=[
        MotionTrack("node", 1, "x", [MotionKeyframe(0, -15), MotionKeyframe(4, 145)]),
    ]))
    options = {"width": 450, "height": 300, "channel": os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]}
    initial = capture_visual(native, motion_time=0, **options)
    middle = capture_visual(native, motion_time=2, **options)
    final = capture_visual(native, motion_time=4, **options)
    assert [frame.receipt["motion_time"] for frame in (initial, middle, final)] == [0, 2, 4]
    assert len({frame.receipt["image_sha256"] for frame in (initial, middle, final)}) == 3
    assert len({frame.receipt["native_sha256"] for frame in (initial, middle, final)}) == 1
    assert all(frame.receipt["quality"] is None for frame in (initial, middle, final))
    assert native["nodes"][0]["NodeParams"]["x"] == -15


def test_selected_group_includes_nested_descendants_and_typed_group_identity():
    diagram = Diagram(nodes=[
        _node(1, 0, 0, "#ff5522", shape="group"),
        _node("nested", 5, 5, "#ffffff", shape="group", parent=1),
        _node("inside", 8, 8, "#eeeeee", parent="nested"),
        _node("1", 200, 0, "#32be4a"),
    ])
    assert _selection(diagram, [1], []) == [1, "nested", "inside"]
    assert _selection(diagram, ["1"], []) == ["1"]


def test_large_png_requests_one_bounded_smaller_viewport():
    class Page:
        frames = []

        def screenshot(self, *, animations, timeout):
            assert animations == "disabled" and timeout == 100
            return b"small" if self.frames else b"0" * (512 * 1024 + 1)

        def set_viewport_size(self, frame):
            self.frames.append(frame)

    page = Page()
    png, actual = _bounded_screenshot(page, {"width": 900, "height": 600}, lambda: 100)
    assert png == b"small"
    assert page.frames == [actual]
    assert 0 < actual["width"] < 900 and 0 < actual["height"] < 600


@requires_browser
def test_visual_cli_captures_the_requested_typed_page_and_source_crop(tmp_path, monkeypatch):
    from PIL import Image

    original = _diagram(1)
    sibling = Diagram(
        id="1", nodes=[_node("other", -15, 20, "#ffff00")],
        ThemeParams=ThemeParams(background="#eeeedd"),
    )
    request = tmp_path / "input.json"
    output = tmp_path / "output.json"
    request.write_text(json.dumps({
        "document": DiagramDocument([sibling, original]), "page": 1,
        "crop": [-15, 0, 80, 300], "width": 310, "height": 105,
        "channel": os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"],
    }), encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["studio_agent_visual", str(request), str(output)])
    main()
    result = json.loads(output.read_text(encoding="utf-8"))
    png = base64.b64decode(result["image"], validate=True)
    receipt = result["receipt"]
    assert receipt["view_box"] == [-15, 0, 80, 300] and receipt["scope"] == "crop"
    assert receipt["document_view_box"][1] < -100
    assert receipt["page"] == 1 and type(receipt["page"]) is int
    assert (receipt["page_index"], receipt["page_count"], receipt["nodes"], receipt["edges"]) == (1, 2, 2, 1)
    assert receipt["image_sha256"] == sha256(png).hexdigest()
    assert receipt["image_bytes"] == len(png) < 512 * 1024
    assert receipt["quality"]["scope"] == "full-page-fit"
    assert receipt["quality"]["labels"] == 3 and receipt["quality"]["routes_assessed"] == 1
    assert receipt["quality"]["routes_unsupported"] == 0
    with Image.open(BytesIO(png)) as image:
        assert image.size == (310, 105)
        pixels = image.convert("RGB")
        colors = {color for _, color in pixels.getcolors(image.width * image.height)}
        assert _ORANGE in colors
        assert _GREEN not in colors
        assert pixels.getpixel((1, 1)) == _BACKGROUND


@requires_browser
def test_visual_captures_selection_routes_and_compares_fixed_before_after():
    from PIL import Image

    document = _diagram()
    source = json.dumps(document, sort_keys=True)
    options = {"width": 320, "height": 200, "channel": os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]}
    whole = capture_visual(document, **options)
    assert whole.receipt["scope"] == "page"
    assert whole.receipt["view_box"] == whole.receipt["document_view_box"]
    selected = capture_visual(document, node_ids=["1"], **options)
    assert selected.receipt["scope"] == "selection" and selected.receipt["node_ids"] == ["1"]
    assert selected.receipt["selected_node_count"] == 1
    assert selected.receipt["view_box"][0] > 100
    with Image.open(BytesIO(selected.image)) as image:
        colors = {color for _, color in image.convert("RGB").getcolors(320 * 200)}
        assert _GREEN in colors and _ORANGE not in colors

    route = capture_visual(document, edge_ids=["step"], **options)
    assert route.receipt["view_box"][1] < -100
    assert route.receipt["view_box"][0] < 100
    assert route.receipt["edge_ids"] == ["step"]

    moved = Update(document, target="1", NodeParams=NodeParams(x=250, y=110, width=80, height=55))
    changed = capture_visual(moved, crop=selected.receipt["view_box"], **options)
    assert changed.receipt["native_sha256"] != selected.receipt["native_sha256"]
    assert compare_visual(selected, changed)["changed_fraction"] > .1
    assert compare_visual(selected, selected)["changed_pixels"] == 0
    with pytest.raises(ValueError, match="same typed page, source frame"):
        compare_visual(route, changed)
    assert json.dumps(document, sort_keys=True) == source


@requires_browser
def test_visual_localizes_typed_caption_interference_in_svg_coordinates():
    def anchored(identifier, x, y, side):
        return Node(identifier, str(identifier), NodeParams=NodeParams(x=x, y=y, width=120, height=80),
                    ports=[Port("terminal", side=side)])

    source = Diagram(
        [anchored(1, 0, 200, "right"), anchored("1", 600, 200, "left"),
         anchored("up", 300, 0, "bottom"), anchored("down", 300, 480, "top")],
        [Edge(1, 1, "1", "Prepared sample payload",
              EdgeParams=EdgeParams(routing="orthogonal", source_port="terminal", target_port="terminal"),
              metadata={"signed": -0.0}),
         Edge("1", "up", "down",
              EdgeParams=EdgeParams(routing="orthogonal", source_port="terminal", target_port="terminal"))],
    )
    options = {"width": 800, "height": 520, "channel": os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]}
    original = capture_visual(source, **options)
    report = original.receipt["diagnostics"]
    assert report["omitted"] == 0
    assert original.receipt["quality"]["caption_route_conflicts"] == 1
    caption, = [item for item in report["findings"] if "interfering-connector" in item["issues"]]
    crossing, = [item for item in report["findings"] if "route-crossing" in item["issues"]]
    assert caption["kind"] == "edge" and type(caption["id"]) is int and caption["id"] == 1
    assert caption["interfering"][0]["id"] == "1"
    assert any(type(identity) is int for identity in crossing["ids"]) and "1" in crossing["ids"]
    assert [item["id"] for item in report["caption_plates"]] == [1]
    x, y, width, height = caption["crop"]
    assert x < 360 < x + width and y < 240 < y + height
    assert original.receipt["document_view_box"][2] > width
    focused = capture_visual(source, crop=caption["crop"], **options)
    assert focused.receipt["view_box"] == caption["crop"]
    assert focused.receipt["quality"] == original.receipt["quality"]
