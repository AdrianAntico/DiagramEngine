"""A localized crop can separate an unsupported long enclosing hypothesis."""

from io import BytesIO

import pytest

from diagramengine import Update
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct
from diagramengine.reconstruction_segmentation import identify_splits, split_plan, split_render_evidence
from diagramengine.reconstruction_structure_patch import apply_structure

np = pytest.importorskip("numpy")
pytest.importorskip("PIL")
from PIL import Image, ImageDraw


def _stacked_cards(*, same_rim=False, interior_gutter="white"):
    source = Image.new("RGB", (350, 232), "white")
    draw = ImageDraw.Draw(source)
    draw.rectangle((30, 35, 230, 165), fill=interior_gutter)
    draw.rectangle((30, 35, 230, 95), fill="#d9e6fa", outline="#223447", width=3)
    draw.rectangle((30, 101, 230, 165), fill="#f5e5d4",
                   outline="#223447" if same_rim else "#5b2c39", width=3)
    # Thin bleed from the shared vertical separator connects the outside
    # corners in this raster without joining the filled card interiors.
    draw.line((30, 95, 30, 101), fill="#223447")
    draw.line((230, 95, 230, 101), fill="#223447")
    draw.rectangle((285, 145, 333, 186), fill="#d8eadc", outline="#135142", width=2)
    buffer = BytesIO()
    source.save(buffer, format="PNG")
    return np.asarray(source), buffer.getvalue()


def test_actual_initial_fusion_splits_into_two_measured_native_cards():
    rgb, png = _stacked_cards()
    observations, proposal = observe_image(png, read_text=False)
    before = reconstruct(proposal)
    assert [node["id"] for node in before["nodes"]] == ["node-30-35", "node-285-145"]
    assert before["nodes"][0]["NodeParams"]["height"] == 130
    finding, = identify_splits(rgb, observations, proposal)
    assert finding["gutter"] == [33, 96, 195, 5]
    assert [part["bounds"] for part in finding["parts"]] == [[30, 35, 200, 60], [30, 101, 200, 64]]
    assert split_render_evidence(finding, observations) is None
    assert split_render_evidence(finding, {"regions": finding["parts"]}) == ["node-30-35", "node-30-101"]
    assert split_render_evidence(finding, {"regions": [*finding["parts"], observations["regions"][0]]}) is None

    after = apply_structure(before, split_plan(before, finding))
    assert after["nodes"][1] == before["nodes"][1]
    assert after["edges"] == before["edges"] == []
    upper, _, lower = after["nodes"]
    assert [upper["id"], lower["id"]] == ["node-30-35", "node-30-101"]
    assert [upper["NodeStyleParams"]["fill"], lower["NodeStyleParams"]["fill"]] == ["#d9e6fa", "#f5e5d4"]
    assert upper["metadata"]["reconstructionSplit"]["source_region"] == lower["metadata"]["reconstructionSplit"]["source_region"]
    assert before["nodes"][0]["NodeParams"]["height"] == 130


@pytest.mark.parametrize("options", [{"same_rim": True}, {"interior_gutter": "#dce8e9"}])
def test_shared_record_or_nonbackground_gutter_is_inconclusive(options):
    rgb, png = _stacked_cards(**options)
    observations, proposal = observe_image(png, read_text=False)
    assert identify_splits(rgb, observations, proposal) == []


def test_supported_text_or_endpoint_hypotheses_block_a_split():
    rgb, png = _stacked_cards()
    observations, proposal = observe_image(png, read_text=False)
    finding, = identify_splits(rgb, observations, proposal)
    owner = finding["target"]
    assert identify_splits(rgb, {**observations, "text": [
        {"bounds": [45, 42, 16, 8], "region": owner, "text": "Claim"},
    ]}, proposal) == []
    assert identify_splits(rgb, {**observations, "strokes": [{"ends": [{"region": owner}]}]}, proposal) == []
    assert identify_splits(rgb, observations, proposal, lambda: True) == []
    before = reconstruct(proposal)
    user_edit = Update(before, target=owner, label="My label")
    assert split_plan(user_edit, finding) is None
