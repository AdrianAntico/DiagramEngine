"""Keep photo contour suggestions separate from accepted diagram objects."""

from io import BytesIO
from math import cos, sin

import pytest

from diagramengine import ReconstructRaster
from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction_optimizer import optimize_reconstruction


def reference(kind="oval", *, rotate=False):
    np = pytest.importorskip("numpy")
    Image = pytest.importorskip("PIL.Image")
    draw = pytest.importorskip("PIL.ImageDraw")
    image = Image.new("RGB", (425, 300), "#fffdf8")
    pen = draw.Draw(image)
    ink = "#252224"
    if kind == "capsule":
        points = [(165,74), (207,74)]
        points.extend((207+31*cos(a), 105+31*sin(a)) for a in np.linspace(-np.pi/2, np.pi/2, 75))
        points.append((113,136))
        points.extend((113+31*cos(a), 105+31*sin(a)) for a in np.linspace(np.pi/2, 3*np.pi/2, 75))
        points.append((159,74))
    else:
        gap = 15 if kind == "wide" else 2
        angle = np.deg2rad(np.arange(270+gap, 630-gap+.2, .5))
        u, v = 62*np.cos(angle), 38*np.sin(angle)
        x, y = 162+u*cos(.16)-v*sin(.16), 105+u*sin(.16)+v*cos(.16)
        points = list(zip(x, y))
    pen.line(points, fill=ink, width=2)
    if kind == "closed":
        pen.line((points[-1], points[0]), fill=ink, width=2)
    if kind != "no shaft":
        pen.line(((163, 136 if kind == "attached" else 145), (163, 213)), fill=ink, width=2)
        pen.line(((156, 201), (163, 213), (171, 201)), fill=ink, width=2)
    if kind == "two shafts":
        pen.line(((163, 27), (163, 62)), fill=ink, width=2)
    pen.rectangle((280, 196, 397, 260), outline=ink, width=2)
    if rotate:
        image = image.transpose(Image.Transpose.ROTATE_90)
    result = BytesIO()
    image.save(result,format="PNG")
    return result.getvalue()


@pytest.mark.parametrize(("shape", "rotate"), [("oval", False), ("oval", True), ("capsule", False)])
def test_capture_sealed_contour_witness_without_changing_the_graph(shape,rotate,tmp_path,monkeypatch):
    pixels = reference(shape, rotate=rotate)
    path = tmp_path / "rounded.png"
    path.write_bytes(pixels)
    monkeypatch.setattr("diagramengine.raster_reconstruction._read_words", lambda _: [])
    result = ReconstructRaster(path, normalize_lighting=True)
    observations = result["observations"]
    hint, = observations["outline_ambiguities"]
    scene = result["source_scene"]
    assert scene["ambiguities"] == [hint]
    assert scene["ambiguities"][0] is not hint
    assert hint["kind"] == "unresolved_rounded_outline"
    assert hint["rounded_fit"] == shape
    assert hint["overlap"] > .90
    assert len(hint["outline"]) == 32
    assert hint["seam"]
    assert hint["neighboring_stroke"]["axis"] == ("horizontal" if rotate else "vertical")
    assert len(scene["objects"]) == len(result["document"]["nodes"]) == 1
    assert result["document"]["edges"] == []
    assert not any(region.get("id") == hint["id"] for region in observations["regions"])
    assert "outline_ambiguities" not in observe_image(pixels, read_text=False)[0]

    if shape == "oval" and not rotate:
        def unavailable(_diagram,_frame):
            raise ValueError("Renderer unavailable in this unit test")

        optimized = optimize_reconstruction(pixels, unavailable, normalize_lighting=True)
        repeated = optimize_reconstruction(pixels, unavailable, normalize_lighting=True)
        finding, = [item for item in optimized["ledger"] if item["code"] == "region_unmatched"]
        assert finding["severity"] == "review" and finding["target"] is None
        assert finding["source_evidence"] == hint
        assert optimized["ledger"] == repeated["ledger"]
        assert optimized["diagram"] == result["document"]
        assert optimized["score"] is None and optimized["trajectory"] == []


@pytest.mark.parametrize("kind",["wide","closed","attached","no shaft","two shafts"])
def test_round_shape_evidence_refuses_incomplete_or_competing_strokes(kind):
    observations, _ = observe_image(reference(kind), normalize_lighting=True, read_text=False)
    assert "outline_ambiguities" not in observations
