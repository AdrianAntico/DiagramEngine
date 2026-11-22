"""Remove an extra composite box while protecting the independent cards."""

from io import BytesIO
from importlib.util import find_spec
import os

import pytest

from diagramengine import Update
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from diagramengine.reconstruction_redundant_frames import (
    identify_redundant_frames, retirement_plan, retirement_render_evidence,
)
from diagramengine.reconstruction_structure_patch import apply_structure

np = pytest.importorskip("numpy")
pytest.importorskip("PIL")
from PIL import Image, ImageDraw


def _reference(*, common_rim=False, disconnected_rails=False, true_group=False):
    image = Image.new("RGB", (545, 239), "white")
    draw = ImageDraw.Draw(image)
    draw.rectangle((35, 35, 135, 95), fill="#d9e6fa", outline="#223447", width=3)
    draw.rectangle((141, 35, 241, 95), fill="#f5e5d4",
                   outline="#223447" if common_rim else "#5b2c39", width=3)
    if not disconnected_rails:
        for y in (35, 95):
            draw.line((136, y, 140, y), fill="#223447")
    if true_group:
        draw.rectangle((18, 12, 259, 121), outline="#a1aaba", width=3)
    draw.rectangle((305, 140, 395, 205), fill="#d8eadc", outline="#145542", width=3)
    draw.rectangle((441, 140, 528, 205), fill="#e4dffa", outline="#332451", width=3)
    draw.line((395, 171, 440, 171), fill="#253445", width=3)
    draw.polygon([(441, 171), (430, 165), (430, 177)], fill="#253445")
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    observed, proposal = observe_image(buffer.getvalue(), read_text=False)
    return np.asarray(image), observed, proposal


def test_retire_only_the_spurious_composite_and_keep_surviving_native_records():
    rgb, observations, proposal = _reference()
    before = reconstruct(proposal)
    assert len(before["nodes"]) == 5 and len(before["edges"]) == 1
    finding, = identify_redundant_frames(rgb, observations, proposal)
    assert finding["target"] == "node-35-35"
    assert finding["gutter"] == [136, 38, 5, 55]
    assert [part["id"] for part in finding["parts"]] == ["node-35-36", "node-141-36"]
    assert retirement_render_evidence(finding, observations) is None

    before = Update(before, target="node-35-36", label="Review")
    before = Update(before, target="node-141-36", label="Archive")
    after = apply_structure(before, retirement_plan(before, finding))
    assert after["nodes"] == [node for node in before["nodes"] if node["id"] != finding["target"]]
    assert after["edges"] == before["edges"]
    assert [node["label"] for node in after["nodes"]][:2] == ["Review", "Archive"]
    assert retirement_render_evidence(finding, {"regions": [
        item for item in observations["regions"] if item["id"] != finding["target"]
    ]}) == ["node-35-36", "node-141-36"]


@pytest.mark.parametrize("options", [{"common_rim": True}, {"disconnected_rails": True, "true_group": True}])
def test_shared_panel_or_actual_enclosing_group_does_not_qualify(options):
    rgb, observations, proposal = _reference(**options)
    assert identify_redundant_frames(rgb, observations, proposal) == []


def test_unsupported_retirement_after_text_or_contact_is_added():
    rgb, observations, proposal = _reference()
    finding, = identify_redundant_frames(rgb, observations, proposal)
    owner = finding["target"]
    assert identify_redundant_frames(rgb, {**observations, "text": [
        {"region": owner, "text": "Confirm ownership", "bounds": [80, 40, 65, 15]},
    ]}, proposal) == []
    assert identify_redundant_frames(rgb, {**observations, "strokes": [
        *observations["strokes"], {"ends": [{"region": owner}]},
    ]}, proposal) == []
    authored = Update(reconstruct(proposal), target=owner, label="Keep this box")
    assert retirement_plan(authored, finding) is None


@pytest.mark.skipif(not find_spec("playwright") or not os.getenv("DIAGRAMENGINE_PREVIEW_CHANNEL"),
                    reason="set DIAGRAMENGINE_PREVIEW_CHANNEL for the production renderer")
def test_optimizer_removes_a_spurious_frame_with_byte_exact_surroundings():
    from diagramengine.reconstruction_optimizer import optimize_reconstruction
    from diagramengine.reconstruction_render import reconstruction_renderer

    source, _, _ = _reference()
    with BytesIO() as stream:
        Image.fromarray(source).save(stream, format="PNG")
        png = stream.getvalue()
    with reconstruction_renderer(channel=os.environ["DIAGRAMENGINE_PREVIEW_CHANNEL"]) as render:
        result = optimize_reconstruction(png, render, max_trials=1)
    initial, final = result["initial"], result["diagram"]
    assert len(initial["nodes"]) == 5 and len(initial["edges"]) == 1
    assert final["nodes"] == [node for node in initial["nodes"] if node["id"] != "node-35-35"]
    assert final["edges"] == initial["edges"]
    trial, = result["trajectory"]
    assert trial["accepted"] and trial["action"]["kind"] == "remove_redundant_frame"
    assert trial["outside_unchanged"] is True
