import math

import pytest

from diagramengine import Code, Diagram, DiagramDocument, Discover, Export, Node, Open, Save, ThemeParams


def test_document_keeps_page_order_identity_and_values(tmp_path):
    first = Diagram([Node(1, "Observed", metadata={"zero": -0.0, "large": 1e100})], id=1)
    second = Diagram([Node(1, "Review")], id="1", ThemeParams=ThemeParams(mode="ink"))
    document = DiagramDocument([first, second], title="Decision record")
    assert "DiagramDocument" in Discover("DiagramDocument")
    path = tmp_path / "book.json"
    Save(document, path)
    reopened = Open(path)
    assert reopened == document
    assert math.copysign(1, reopened["pages"][0]["nodes"][0]["metadata"]["zero"]) == -1
    output = {}
    exec(Code(reopened), output)
    assert output["diagram"] == document
    Export(document, tmp_path / "book.html")
    assert "DiagramEngineRuntime.mountDocument(" in (tmp_path / "book.html").read_text(encoding="utf8")
    with pytest.raises(ValueError, match="distinct"):
        DiagramDocument([first, first])
    with pytest.raises(ValueError, match="at least one"):
        DiagramDocument([])
    with pytest.raises(ValueError, match="pages separately"):
        Export(document, tmp_path / "book.pptx")
