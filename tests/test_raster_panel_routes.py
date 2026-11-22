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
    assert all(abs(value["terminal_points"][0][not transposed] - expected) <= 1
               for value, expected in zip(evidence.values(), [112, 245]))
    assert all(0 < gap <= 6 for item in evidence.values() for gap in item["gap_pixels"])
    draft = reconstruct(proposal, "faithful")
    assert [(edge["source"], edge["target"]) for edge in draft["edges"]] == [
        (side["id"], group["id"]), (group["id"], side["id"]),
    ]
    assert all(edge["EdgeParams"]["source_port"] and edge["EdgeParams"]["target_port"]
               for edge in draft["edges"])
