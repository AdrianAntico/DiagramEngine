"""Raster-only confirmation of panel contacts, including illuminated rims."""

from io import BytesIO

import pytest

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct

Image = pytest.importorskip("PIL.Image")
ImageDraw = pytest.importorskip("PIL.ImageDraw")
ImageFilter = pytest.importorskip("PIL.ImageFilter")
pytest.importorskip("numpy")


def _panels(dark, transposed):
    background, panel, rim, stroke = (
        ("#081221", "#101c30", "#598bc7", "#73dfed") if dark
        else ("#fafcfe", "#e4f2f8", "#386b82", "#18536e")
    )
    image = Image.new("RGB", (660, 390), background)
    draw = ImageDraw.Draw(image)
    for box in ((36, 55, 180, 308), (250, 40, 614, 325),
                (280, 73, 585, 136), (280, 208, 585, 289)):
        draw.rectangle(box, fill=panel, outline=rim, width=2)
    # A small visible gap at the tip and source wall is ordinary on
    # publications. Keep both measured in the observation.
    draw.line(((182, 112), (245, 112)), fill=stroke, width=2)
    draw.polygon(((245, 112), (232, 104), (232, 120)), fill=stroke)
    # Open marker in the opposite direction.
    draw.line(((248, 245), (185, 245)), fill=stroke, width=2)
    draw.line(((198, 237), (185, 245), (198, 253)), fill=stroke, width=2)
    # Decoration and an arrow glyph detached from both panel walls.
    draw.line(((182, 171), (248, 171)), fill=stroke, width=2)
    draw.line(((201, 275), (228, 275)), fill=stroke, width=2)
    draw.polygon(((233, 275), (222, 267), (222, 283)), fill=stroke)
    image = image.filter(ImageFilter.GaussianBlur(.45))
    if transposed:
        image = image.transpose(Image.Transpose.TRANSPOSE)
    payload = BytesIO()
    image.save(payload, format="PNG")
    return payload.getvalue()


@pytest.mark.parametrize("dark", [True, False])
@pytest.mark.parametrize("transposed", [True, False])
def test_panel_routes_need_a_shaft_marked_direction_and_two_wall_contacts(dark, transposed):
    observations, proposal = observe_image(_panels(dark, transposed), read_text=False)
    group = next(node for node in proposal["nodes"] if node["shape"] == "group")
    axis = "y" if transposed else "x"
    side = next(node for node in proposal["nodes"] if node[axis] < group[axis])
    edges = proposal["connections"]
    assert [(edge["source"], edge["target"], edge["arrowhead"])
            for edge in edges] == [(side["id"], group["id"], "triangle"), (group["id"], side["id"], "arrow")]
    evidence = {stroke["proposal_connection"]: stroke["contact_evidence"]
                for stroke in observations["strokes"] if "contact_evidence" in stroke}
    assert set(evidence) == {edge["id"] for edge in edges}
    cross_axis = 0 if transposed else 1
    assert all(abs(value["terminal_points"][0][cross_axis] - expected) <= 1
               for value, expected in zip(evidence.values(), [112, 245]))
    assert all(0 < gap <= 6 for item in evidence.values() for gap in item["gap_pixels"])
    draft = reconstruct(proposal, "faithful")
    assert [(edge["source"], edge["target"]) for edge in draft["edges"]] == [
        (side["id"], group["id"]), (group["id"], side["id"]),
    ]
    assert all(edge["EdgeParams"]["source_port"] and edge["EdgeParams"]["target_port"]
               for edge in draft["edges"])


def _card_row(occluded):
    image = Image.new("RGB", (496, 258), "#050f1f")
    draw = ImageDraw.Draw(image)
    top, bottom, wide, center = 88, 163, 75, 125
    lefts = [36, 119, 202, 285, 368]
    for i, left in enumerate(lefts):
        draw.rectangle((left, top, left + wide, bottom), fill="#081629", outline="#235584", width=2)
        if i:
            draw.rectangle((left, top + 16, left + 2, top + 21), fill="#050f1f")
        if i == 4:
            # This siding is different from the aligned row. A shared
            # baseline cannot manufacture an unobserved wall.
            draw.rectangle((left + wide - 2, top + 5, left + wide, bottom - 4), fill="#050f1f")
        if i == 1 and occluded:
            middle = left + wide // 2
            draw.rectangle((middle, top, left + wide - 2, top + 1), fill="#050f1f")
            draw.line(((middle, top + 4), (left + wide, top + 4)), fill="#235584")
    paint = "#71e9fa"
    for i, left in enumerate(lefts[:-1]):
        a, b = left + wide, lefts[i + 1]
        draw.line(((a, center), (b, center)), fill=paint, width=2)
        if i < 2:
            base, tip = (a + 3, b) if i == 0 else (b - 3, a)
            draw.polygon(((base, center - 4), (tip, center), (base, center + 4)), fill=paint)
        elif i == 2:
            x = (a + b) // 2
            draw.polygon(((a, center), (x, center - 4), (b, center), (x, center + 4)), fill=paint)
    payload = BytesIO()
    image.filter(ImageFilter.GaussianBlur(.4)).save(payload, format="PNG")
    return payload.getvalue(), lefts


@pytest.mark.parametrize("occluded", [False, True])
def test_interrupted_card_rails_and_compact_heads_have_separate_evidence(occluded):
    image, lefts = _card_row(occluded)
    observations, proposal = observe_image(image, read_text=False)
    nodes = sorted(proposal["nodes"], key=lambda item: item["x"])
    assert len(nodes) == 4
    assert all(abs(node["x"] - left) <= 2 for node, left in zip(nodes, lefts))
    regions = {region["id"]: region for region in observations["regions"]}
    assert all(regions[node["id"]]["outline_preparation"] == "peer_aligned_rails" for node in nodes[1:])
    assert (regions[nodes[1]["id"]].get("top_rail_preparation") == "two_observed_levels") == occluded
    assert [(edge["source"], edge["target"]) for edge in proposal["connections"]] == [
        (nodes[0]["id"], nodes[1]["id"]), (nodes[2]["id"], nodes[1]["id"]),
    ]
    assert {stroke["contact_evidence"]["method"] for stroke in observations["strokes"]} == {
        "compact_filled_arrow_profile",
    }
    native = reconstruct(proposal, "faithful")
    for edge in native["edges"]:
        marker_length = edge["EdgeParams"]["arrow_size"] * edge["EdgeStyleParams"]["width"]
        assert marker_length <= 8
