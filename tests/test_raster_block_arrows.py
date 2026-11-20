"""Exercise a dominant chromatic canvas and visible wide arrow profile."""

import pytest

np = pytest.importorskip("numpy")
Image = pytest.importorskip("PIL.Image")
ImageDraw = pytest.importorskip("PIL.ImageDraw")

from diagramengine import ReconstructRaster
from diagramengine import raster_reconstruction as raster


def _block_scene(path, style, reverse):
    image = Image.new("RGB", (500, 235), (184, 120, 85))
    draw = ImageDraw.Draw(image)
    if style == "headless":
        draw.rectangle((176, 101, 324, 125), fill="white", outline="black", width=2)
    else:
        tip = 323 if style != "detached" else 315
        points = [(176,101),(246,101),(246,93),(tip,113),(246,133),(246,125),(176,125)]
        if reverse:
            points = [(499-x,y) for x,y in points]
        draw.polygon(points, fill="white", outline="black", width=2)
        if style == "branch":
            draw.rectangle((210, 70, 227, 106), fill="white", outline="black", width=2)
    draw.rectangle((37, 63, 178, 163), fill="white", outline="black", width=2)
    draw.rectangle((321, 63, 462, 163), fill="white", outline="black", width=2)
    image.save(path)


@pytest.mark.parametrize("reverse", [False, True])
def test_outlined_block_arrow_keeps_direction_and_contacts(tmp_path, monkeypatch, reverse):
    monkeypatch.setattr(raster, "_read_words", lambda image: [])
    path = tmp_path / "diagram.png"
    _block_scene(path, "arrow", reverse)
    result = ReconstructRaster(path)
    doc = result["document"]
    assert len(doc["nodes"]) == 2
    assert doc["ThemeParams"]["background"] == "#b87855"
    edge, = doc["edges"]
    first, last = doc["nodes"][::-1] if reverse else doc["nodes"]
    assert (edge["source"], edge["target"]) == (first["id"], last["id"])
    assert edge["EdgeParams"]["direction"] == "directed"
    assert edge["EdgeParams"]["source_port"] is not None and edge["EdgeParams"]["target_port"] is not None
    strokes = [s for s in result["observations"]["strokes"] if "filled_block_arrow" in s]
    stroke, = strokes
    assert stroke["filled_block_arrow"]["filled_shaft_width"] >= 18
    assert stroke["ends"][0]["anchor"]["side"] == ("left" if reverse else "right")
    assert stroke["ends"][1]["anchor"]["side"] == ("right" if reverse else "left")
    assert result["observations"]["analysis"]["transform"] == "dominant_chromatic_backdrop"


@pytest.mark.parametrize("style", ["headless", "detached", "branch"])
def test_chromatic_canvas_does_not_guess_ambiguous_block_paths(tmp_path, monkeypatch, style):
    monkeypatch.setattr(raster, "_read_words", lambda image: [])
    path = tmp_path / "diagram.png"
    _block_scene(path, style, False)
    result = ReconstructRaster(path)
    assert len(result["document"]["nodes"]) == 2
    assert result["document"]["edges"] == []
    assert all("filled_block_arrow" not in stroke for stroke in result["observations"]["strokes"])


def test_ocr_text_fit_keeps_long_labels_inside_color_canvas_rectangles(tmp_path, monkeypatch):
    text = "Long observed text in a narrow box"
    monkeypatch.setattr(raster, "_read_words", lambda image: [
        {"text": text, "x": 46, "y": 81, "w": 127, "h": 23, "line": 0}
    ])
    path = tmp_path / "diagram.png"
    _block_scene(path, "arrow", False)
    first = ReconstructRaster(path)["document"]["nodes"][0]
    assert first["label"] == text
    assert first["NodeParams"]["width"] == 141
    assert first["NodeStyleParams"]["font_size"] < 15

