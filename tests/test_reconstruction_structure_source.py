from io import BytesIO

import pytest

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction_structure_source import observe_structure


Image = pytest.importorskip("PIL.Image")
ImageDraw = pytest.importorskip("PIL.ImageDraw")
np = pytest.importorskip("numpy")


def _architecture(*, sides=True):
    image = Image.new("RGB", (700, 410), "#fafafa")
    drawing = ImageDraw.Draw(image)
    drawing.rectangle((24, 20, 666, 386), fill="#f6f6f8", outline="#dce0e7" if sides else None, width=2)
    drawing.rectangle((52, 70, 354, 334), fill="#f4f4f7", outline="#e0e0e8" if sides else None, width=2)
    drawing.rectangle((73, 112, 332, 289), fill="#f2f2f5", outline="#dee0e8" if sides else None, width=2)
    if not sides:
        for left, top, right, bottom in ((24, 20, 666, 386), (52, 70, 354, 334), (73, 112, 332, 289)):
            drawing.line((left, top, right, top), fill="#e0e0e8", width=2)
            drawing.line((left, bottom, right, bottom), fill="#e0e0e8", width=2)
    for box in ((95, 151, 210, 194), (97, 222, 239, 268), (409, 132, 557, 181), (422, 249, 580, 292)):
        drawing.rectangle(box, fill="#ffffff", outline="#151c25", width=2)
    drawing.line((557, 205, 619, 205), fill="#e0e0e8", width=2)
    return image


def _read(image):
    with BytesIO() as stream:
        image.save(stream, format="PNG")
        observed, proposal = observe_image(stream.getvalue(), read_text=False)
    return observed, proposal


def test_recovers_three_faint_levels_from_independent_source_rails():
    source = _architecture()
    observed, proposal = _read(source)
    assert len(observed["regions"]) == 4
    assert all(node["shape"] == "rectangle" for node in proposal["nodes"])

    recovered = observe_structure(np.asarray(source), observed, proposal, lambda: False)
    assert len(recovered) == 3
    outer, middle, inner = recovered
    assert outer["parent"] is None
    assert middle["parent"] == outer["id"]
    assert inner["parent"] == middle["id"]
    assert middle["children"] == [inner["id"]]
    assert len(inner["children"]) == 2
    assert middle["id"] in outer["children"]
    assert len(outer["children"]) == 3
    assert all(len(item["evidence"]["rails"]) == 4 for item in recovered)
    assert all(item["style"]["fill"] != item["style"]["border_color"] for item in recovered)
    assert all(item["label"] == "" for item in recovered)


def test_refuses_parallel_decoration_without_vertical_rails():
    source = _architecture(sides=False)
    observed, proposal = _read(source)
    assert observe_structure(np.asarray(source), observed, proposal, lambda: False) == []


def test_does_not_duplicate_measured_native_groups():
    source = _architecture()
    drawing = ImageDraw.Draw(source)
    drawing.rectangle((24, 20, 666, 386), outline="#334155", width=2)
    observed, proposal = _read(source)
    initial_groups = [node for node in proposal["nodes"] if node["shape"] == "group"]
    assert len(initial_groups) == 1
    outer = initial_groups[0]["id"]
    recovered = observe_structure(np.asarray(source), observed, proposal, lambda: False)
    assert len(recovered) == 2
    assert recovered[0]["parent"] == outer
    assert recovered[1]["parent"] == recovered[0]["id"]
    assert observe_structure(np.asarray(source), observed, proposal, lambda: True) == []
