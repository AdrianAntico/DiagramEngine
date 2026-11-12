import math

import pytest

from diagramengine import Code, Diagram, DiagramDocument, Discover, Export, Inspect, Node, Open, Save, ThemeParams


def test_document_keeps_page_order_identity_and_values(tmp_path):
    first = Diagram([Node(1, "Observed", metadata={"zero": -0.0, "large": 1e100})], id=1)
    second = Diagram([Node(1, "Review")], id="1", ThemeParams=ThemeParams(mode="ink"))
    document = DiagramDocument([first, second], title="Decision record")
    assert "DiagramDocument" in Discover("DiagramDocument")
    path = tmp_path / "book.json"
    Save(document, path)
    reopened = Open(path)
    assert reopened == document
    assert Inspect(reopened)["pages"] == [1, "1"]
    assert math.copysign(1, reopened["pages"][0]["nodes"][0]["metadata"]["zero"]) == -1
    output = {}
    exec(Code(reopened), output)
    assert output["diagram"] == document
    Export(document, tmp_path / "book.html")
    assert "DiagramEngineRuntime.mountDocument(" in (tmp_path / "book.html").read_text(encoding="utf8")
    with pytest.raises(ValueError, match="distinct"):
        DiagramDocument([first, first])
    with pytest.raises(ValueError, match="distinct"):
        DiagramDocument([first, Diagram([], id=1.0)])
    with pytest.raises(ValueError, match="at least one"):
        DiagramDocument([])
    with pytest.raises(ValueError, match="individual document page"):
        Export(document, tmp_path / "book.drawio")



def test_document_pptx_has_ordered_editable_slides_and_exact_archive(tmp_path):
    import json
    from xml.etree import ElementTree as XML
    from zipfile import ZipFile

    pytest.importorskip("pptx")
    from diagramengine import Edge

    pages = [
        Diagram([Node("a", "Input", metadata={"zero": -0.0}), Node("b", "Output")],
                [Edge("e", "a", "b")], id=page, title=f"Page {page}")
        for page in (1, 2)
    ]
    document = DiagramDocument(pages)
    path = tmp_path / "book.pptx"
    manifest = Export(document, path)
    assert len(manifest["slides"]) == 2
    drawing = "http://schemas.openxmlformats.org/drawingml/2006/main"
    presentation = "http://schemas.openxmlformats.org/presentationml/2006/main"
    with ZipFile(path) as deck:
        root = XML.fromstring(deck.read("ppt/presentation.xml"))
        assert root.find(f"{{{presentation}}}custDataLst") is not None
        for i in (1, 2):
            slide = XML.fromstring(deck.read(f"ppt/slides/slide{i}.xml"))
            assert slide.find(f"{{{presentation}}}cSld").attrib["name"] == f"Page {i}"
            assert slide.find(f".//{{{drawing}}}stCxn") is not None
            assert slide.find(f".//{{{drawing}}}endCxn") is not None
        archive = json.loads(XML.fromstring(deck.read("customXml/item1.xml")).text)
        assert archive["document"] == document
        assert math.copysign(1, archive["document"]["pages"][0]["nodes"][0]["metadata"]["zero"]) == -1
