import importlib.util
import json
import math
from pathlib import Path
from zipfile import ZipFile

import pytest
from diagramengine import Code, Diagram, Export, Node, NodeParams, Open, ThemeParams, Update


def builder():
    path = Path(__file__).resolve().parents[1] / "examples" / "overview-detail-publication.py"
    spec = importlib.util.spec_from_file_location("publication_example", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.overview_detail


def supplied():
    path = Path(__file__).parent / "fixtures" / "shared-channels.json"
    return Open(json.loads(path.read_text(encoding="utf8"))[0]["document"])


def test_publication_keeps_exact_original_and_reconstructs(tmp_path):
    source = supplied()
    book = builder()(source)
    assert len(book["pages"]) == 5
    assert book["pages"][-1] == source
    nodes = book["pages"][-1]["nodes"]
    assert any(node["id"] == 1 for node in nodes)
    assert any(node["id"] == "1" for node in nodes)
    assert math.copysign(1, next(node for node in nodes if node["id"] == 1)["metadata"]["zero"]) == -1
    environment = {}
    exec(Code(book), environment)
    assert environment["diagram"] == book
    path = tmp_path / "grouped.pptx"
    Export(book, path)
    assert Open(path.with_suffix(".diagram.json")) == book
    with ZipFile(path) as archive:
        slides = [name for name in archive.namelist() if name.startswith("ppt/slides/slide") and name.endswith(".xml")]
        assert len(slides) == 5


def test_visible_locked_layers_are_preserved_and_hidden_layers_refuse():
    source = supplied()
    source["metadata"]["diagramStudioLayers"] = [{"id": "base", "name": "Base", "visible": True, "locked": True}]
    assert builder()(source)["pages"][-1] == source
    source["metadata"]["diagramStudioLayers"][0]["visible"] = False
    with pytest.raises(ValueError, match="Show every declared Studio layer"):
        builder()(source)
    assert source["metadata"]["diagramStudioLayers"][0]["visible"] is False


def test_publication_requires_declared_group_structure():
    for source in [Diagram([Node("a", "One")]),
                   Diagram([Node(str(i), str(i), NodeParams=NodeParams(shape="group")) for i in range(9)])]:
        with pytest.raises(ValueError, match="two to eight declared"):
            builder()(source)


def test_overview_inherits_dark_and_custom_theme_colors():
    source = supplied()
    source = Update(source, ThemeParams=ThemeParams(mode="ink", accent="#35c8d0", font_family="Arial"))
    book = builder()(source)
    assert all(page["ThemeParams"] == source["ThemeParams"] for page in book["pages"])
    for node in book["pages"][0]["nodes"]:
        assert node["NodeStyleParams"]["fill"] is None
        assert node["NodeStyleParams"]["color"] is None
        assert node["NodeStyleParams"]["border_color"] is None


def test_derived_ids_fit_valid_maximum_source_ids_and_keep_numeric_identity():
    source = supplied()
    source["id"] = "x" * 96
    book = builder()(source)
    assert book["pages"][-1]["id"] == source["id"]
    assert all(len(page["id"]) <= 96 for page in book["pages"])
    assert builder()(source) == book
    ids = []
    for identity in [1, 1.0, "1"]:
        source["id"] = identity
        ids.append(builder()(source)["pages"][0]["id"])
    assert ids[0] == ids[1]
    assert ids[0] != ids[2]
