"""Authenticate paper contacts on observed polygon sides without changing shape geometry."""

from io import BytesIO
import math

import pytest

from diagramengine import Code, Open, Save
from diagramengine import raster_reconstruction
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction import reconstruct


def witness(kind="open"):
    Image = pytest.importorskip("PIL.Image")
    Draw = pytest.importorskip("PIL.ImageDraw")
    pytest.importorskip("numpy")
    image = Image.new("RGB", (550, 310), "#fffcf5")
    pen = Draw.Draw(image)
    pen.polygon(((22, 49), (120, 58), (128, 117), (14, 108)), outline="black", width=2)
    pen.polygon(((385, 159), (493, 166), (505, 232), (397, 225)), outline="black", width=2)
    points = [(x, round(198 - 115*((392-x)/269)**2)) for x in range(123, 393)]
    if kind == "tip gap":
        points = points[:-7]
    tip, base = points[-1], points[-19]
    angle = math.atan2(tip[1]-base[1], tip[0]-base[0])
    wings = [(round(base[0]-width*math.sin(angle)), round(base[1]+width*math.cos(angle)))
             for width in (-11, 11)]
    pen.line(points, fill="black", width=2)
    if kind != "headless":
        pen.line((wings[0], tip, wings[1]), fill="black", width=2)
    if kind == "through target":
        pen.line((tip, (415, 198)), fill="black", width=2)
    if kind == "through source":
        pen.line((points[0], (107, 70)), fill="black", width=2)
    if kind == "crossing":
        pen.line(((272, 108), (273, 228)), fill="black", width=2)
    output = BytesIO()
    image.save(output, "PNG")
    return output.getvalue()


def test_painted_skew_contacts_use_existing_head_and_keep_exact_polygon_geometry(monkeypatch, tmp_path):
    pixels = witness()
    evidence, proposal = observe_image(pixels, normalize_lighting=True, read_text=False)
    reader = raster_reconstruction.open_head_routes
    with monkeypatch.context() as prior:
        prior.setattr(raster_reconstruction, "open_head_routes",
                      lambda *args, **options: iter(()) if options.get("skew") else reader(*args, **options))
        _, old = observe_image(pixels, normalize_lighting=True, read_text=False)
    assert proposal["nodes"] == old["nodes"]
    assert old["connections"] == []
    first, last = proposal["nodes"]
    assert first["shape"] == last["shape"] == "polygon"
    edge, = proposal["connections"]
    stroke, = evidence["strokes"]
    assert stroke["head_preparation"] == "painted_skew_outline_contact"
    assert stroke["arrowhead_geometry"]["shape"] == "open_v"
    assert (edge["source"], edge["target"]) == (first["id"], last["id"])
    assert edge["source_anchor"]["side"] == "right"
    assert edge["target_anchor"]["side"] == "left"
    assert edge["direction"] == "directed" and edge["arrowhead"] == "arrow"
    for node, endpoint, anchor in zip((first, last), (stroke["path"][0], stroke["path"][-1]),
                                      (edge["source_anchor"], edge["target_anchor"])):
        y = anchor["offset"]
        points = node["vertices"]
        intersections = [a[0] + (y-a[1])*(b[0]-a[0])/(b[1]-a[1])
                         for a,b in zip(points, points[1:]+points[:1]) if min(a[1],b[1])<y<max(a[1],b[1])]
        x = max(intersections) if anchor["side"]=="right" else min(intersections)
        assert endpoint == pytest.approx((node["x"]+x*node["width"], node["y"]+y*node["height"]), abs=.001)

    diagram = reconstruct(proposal)
    target = tmp_path / "skew-contact.diagram.json"
    Save(diagram, target)
    assert Open(target) == diagram
    scope = {}
    exec(Code(diagram, mode="complete"), scope)
    assert scope["diagram"] == diagram
    ordinary, _ = observe_image(pixels, read_text=False)
    assert all(item.get("head_preparation") != "painted_skew_outline_contact" for item in ordinary["strokes"])


@pytest.mark.parametrize("kind", ["tip gap", "headless", "through target", "through source", "crossing"])
def test_paper_contour_contacts_do_not_invent_uncertain_routes(kind):
    _, proposal = observe_image(witness(kind), normalize_lighting=True, read_text=False)
    assert len(proposal["nodes"]) == 2
    assert proposal["connections"] == []
