from importlib.util import find_spec
from io import BytesIO
import os

import pytest

from diagramengine import Diagram, Edge, EdgeStyleParams, Node, NodeParams, NodeStyleParams, ThemeParams, Update
from diagramengine.reconstruction_render import reconstruction_renderer


def _document():
    return Diagram(
        nodes=[
            Node(1, NodeParams=NodeParams(x=32, y=28, width=64, height=48),
                 NodeStyleParams=NodeStyleParams(fill="#ff5522", border_color="#ff5522", shadow=False)),
            Node("1", NodeParams=NodeParams(x=144, y=28, width=64, height=48),
                 NodeStyleParams=NodeStyleParams(fill="#32be4a", border_color="#32be4a", shadow=False)),
        ],
        edges=[Edge("connect", 1, "1", EdgeStyleParams=EdgeStyleParams(color="#1463c2"))],
        ThemeParams=ThemeParams(background="#f4f7fb"),
    )


@pytest.mark.parametrize("frame", [
    {"width": True, "height": 320},
    {"width": 4001, "height": 320},
    {"width": 3000, "height": 2000},
    {"width": 320, "height": 240, "native_units_per_pixel": float("nan")},
])
def test_reconstruction_renderer_refuses_invalid_frame_before_launch(frame):
    with reconstruction_renderer() as render:
        with pytest.raises(ValueError, match="source frame|native_units_per_pixel"):
            render(_document(), frame)


def test_reconstruction_renderer_checks_cancellation_before_launch():
    with reconstruction_renderer(interrupted=lambda: True) as render:
        with pytest.raises(InterruptedError, match="canceled"):
            render(_document(), {"width": 240, "height": 192})


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_reconstruction_renders_native_colors_geometry_and_edges_at_source_scale():
    from PIL import Image

    original = _document()
    moved = Update(original, target=1, NodeParams=NodeParams(x=32, y=92, width=64, height=48))
    frame = {"width": 240, "height": 192}
    with reconstruction_renderer(channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]) as render:
        first = Image.open(BytesIO(render(original, frame))).convert("RGB")
        second = Image.open(BytesIO(render(moved, frame))).convert("RGB")
        scaled = Image.open(BytesIO(render(original, {**frame, "native_units_per_pixel": 2}))).convert("RGB")

    assert first.size == second.size == scaled.size == (240, 192)
    background = (244, 247, 251)
    assert first.getpixel((1, 1)) == background
    assert first.getpixel((239, 191)) == background
    assert first.getpixel((45, 40)) == (255, 85, 34)
    assert first.getpixel((180, 40)) == (50, 190, 74)
    assert (20, 99, 194) in {color for _, color in first.crop((97, 46, 144, 58)).getcolors(1024)}
    assert second.getpixel((45, 40)) == background
    assert second.getpixel((45, 104)) == (255, 85, 34)
    assert second.crop((160, 36, 200, 68)).tobytes() == first.crop((160, 36, 200, 68)).tobytes()
    assert scaled.getpixel((25, 23)) == (255, 85, 34)
    assert scaled.getpixel((45, 40)) == background
    assert original["nodes"][0]["NodeParams"]["y"] == 28
    assert moved["edges"] == original["edges"]



@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the browser verification")
def test_native_capture_masks_the_react_flow_mount():
    from PIL import Image

    document = Diagram(
        nodes=[Node("requests", "Collect requests",
                    NodeParams=NodeParams(x=46, y=60, width=204, height=94, shape="rectangle"),
                    NodeStyleParams=NodeStyleParams(fill="#edf6ff", shadow=False))],
        ThemeParams=ThemeParams(background="#ffffff"),
    )
    frame = {"width": 935, "height": 475}
    with reconstruction_renderer(channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]) as render:
        png = Image.open(BytesIO(render(document, frame))).convert("RGB")
    assert png.getpixel((60, 70)) == (237, 246, 255)
    # Reader toolbar offset previously leaked a second React Flow box here.
    assert png.getpixel((60, 202)) == (255, 255, 255)
