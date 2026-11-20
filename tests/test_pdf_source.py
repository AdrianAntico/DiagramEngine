import json
import subprocess
import sys
from unittest.mock import patch

import pytest

from diagramengine import Discover, ImportPDFNavigation, Open, Save

pypdf = pytest.importorskip("pypdf")
from pypdf.generic import ArrayObject, DictionaryObject, FloatObject, NameObject, NullObject, NumberObject, TextStringObject


def _destination(page):
    return ArrayObject([page.indirect_reference, NameObject("/XYZ"), FloatObject("18.25"),
                        NumberObject(112), NullObject()])


def _annotation(page, *, destination=None, action=None):
    record = DictionaryObject({
        NameObject("/Type"): NameObject("/Annot"), NameObject("/Subtype"): NameObject("/Link"),
        NameObject("/Rect"): ArrayObject([FloatObject("12.125"), NumberObject(40), NumberObject(60), NumberObject(51)]),
    })
    if destination is not None:
        record[NameObject("/Dest")] = destination
    if action is not None:
        record[NameObject("/A")] = action
    page.setdefault(NameObject("/Annots"), ArrayObject()).append(record)


@pytest.fixture
def prepared(tmp_path):
    writer = pypdf.PdfWriter()
    p1, p2, p3 = [writer.add_blank_page(400, 600) for _ in range(3)]
    root = writer.add_outline_item("Protocol", 0)
    writer.add_outline_item("Handshake", 1, parent=root)
    writer.add_outline_item("Encoding", 2, parent=root)
    writer.add_named_destination_array(TextStringObject("message"), _destination(p2))
    _annotation(p1, destination=TextStringObject("message"))
    _annotation(p1, action=DictionaryObject({
        NameObject("/S"): NameObject("/GoTo"), NameObject("/D"): _destination(p2),
        NameObject("/Next"): DictionaryObject({NameObject("/S"): NameObject("/Launch")}),
    }))
    _annotation(p1, action=DictionaryObject({
        NameObject("/S"): NameObject("/URI"), NameObject("/URI"): TextStringObject("https://example.test/private"),
    }))
    _annotation(p1, destination=_destination(p3))
    _annotation(p1, destination=TextStringObject("missing"))
    _annotation(p1, destination=_destination(p2), action=DictionaryObject({NameObject("/S"): NameObject("/GoTo")}))
    _annotation(p2, destination=_destination(p2))
    path = tmp_path / "protocol.pdf"
    writer.write(path)
    return path


def test_scoped_outline_keeps_original_paths_and_ancestors(prepared, tmp_path):
    raw = prepared.read_bytes()
    original = ImportPDFNavigation(prepared)
    diagram = ImportPDFNavigation(prepared, pages=(2,))
    assert diagram["metadata"]["source"]["physical_pages"] == 3
    assert diagram["metadata"]["source"]["declared_bookmarks"] == 3
    assert diagram["metadata"]["source"]["included_bookmarks"] == 2
    assert diagram["metadata"]["source"]["pages"] == [2]
    assert len(diagram["edges"]) == 1
    assert diagram["edges"][0]["metadata"] == {"kind": "pdf-bookmark-hierarchy", "child_path": [1, 1]}
    actual = [(node["id"], node["metadata"]["pdf_bookmark"]) for node in diagram["nodes"]]
    assert actual[0][0] == original["nodes"][0]["id"] == "pdf-bookmark:1"
    assert actual[1][0] == original["nodes"][1]["id"] == "pdf-bookmark:1.1"
    assert actual[0][1]["scope_ancestor"] is True
    assert actual[1][1]["title"] == "Handshake"
    assert actual[1][1]["destination"] == {"page": 2, "fit": "Fit", "arguments": []}
    destination = tmp_path / "outline.json"
    Save(diagram, destination)
    assert Open(destination) == diagram
    assert prepared.read_bytes() == raw
    assert "ImportPDFNavigation" in Discover("ImportPDFNavigation")


def test_links_retain_ordinal_rectangles_targets_and_refusals(prepared):
    with patch.object(pypdf.PageObject, "extract_text", side_effect=AssertionError("page text inspected")):
        diagram = ImportPDFNavigation(prepared, mode="links", pages=[2, 1])
    assert diagram["metadata"]["source"]["pages"] == [1, 2]
    assert diagram["metadata"]["source"]["declared_link_annotations"] == 7
    assert diagram["metadata"]["source"]["shown_link_annotations"] == 3
    first, self_edge = diagram["edges"]
    assert (first["source"], first["target"]) == ("pdf-page:1", "pdf-page:2")
    assert self_edge["source"] == self_edge["target"] == "pdf-page:2"
    a, b = first["metadata"]["annotations"]
    assert [a["annotation"], b["annotation"]] == [1, 2]
    assert a["rectangle"] == [12.125, 40, 60, 51]
    assert a["destination"] == {"name": "message", "page": 2, "fit": "XYZ", "arguments": [18.25, 112, None]}
    assert b["action"] == "go_to"
    assert b["ignored_chain"] is True
    omitted = diagram["nodes"][0]["metadata"]["unshown_links"]
    assert [(record["annotation"], record["reason"]) for record in omitted] == [
        (3, "unsupported_action"), (4, "outside_scope"), (5, "unresolved_destination"), (6, "ambiguous_action"),
    ]
    assert omitted[1]["destination"]["page"] == 3
    assert "example.test" not in str(diagram)
    assert "/Launch" not in str(diagram)


@pytest.mark.parametrize("options, message", [
    ({"mode": "links", "pages": [True]}, "one-based physical"),
    ({"mode": "links", "pages": [1, 1]}, "distinct"),
    ({"pages": [4]}, "out of range"),
    ({"mode": "content"}, "outline or links"),
])
def test_invalid_scope_refuses(prepared, options, message):
    with pytest.raises(ValueError, match=message):
        ImportPDFNavigation(prepared, **options)


def test_unprepared_documents_refuse(tmp_path):
    path = tmp_path / "encrypted.pdf"
    writer = pypdf.PdfWriter()
    writer.add_blank_page(400, 600)
    writer.encrypt("secret")
    writer.write(path)
    with pytest.raises(ValueError, match="unencrypted"):
        ImportPDFNavigation(path)
    with pytest.raises(ValueError, match="local regular file"):
        ImportPDFNavigation(tmp_path / "missing.pdf")


def test_cli_produces_same_native_document_and_refuses_workspace_escape(prepared, tmp_path):
    output = "cli.json"
    command = [sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path), "import-pdf-navigation"]
    result = subprocess.run(
        [*command, prepared.name, output, "--page", "2"], check=True, capture_output=True, text=True,
    )
    assert json.loads(result.stdout)["source"]["pages"] == [2]
    assert Open(tmp_path / output) == ImportPDFNavigation(prepared, pages=[2])
    refused = subprocess.run(
        [*command, "../protocol.pdf", "refused.json"], capture_output=True, text=True,
    )
    assert refused.returncode != 0 and not (tmp_path / "refused.json").exists()


def test_large_link_view_requires_explicit_page_subset(tmp_path):
    path = tmp_path / "report.pdf"
    writer = pypdf.PdfWriter()
    for _ in range(65):
        writer.add_blank_page(400, 600)
    writer.write(path)
    with pytest.raises(ValueError, match="explicit page scope"):
        ImportPDFNavigation(path, mode="links")
    narrow = ImportPDFNavigation(path, mode="links", pages=[1, 65])
    assert [node["id"] for node in narrow["nodes"]] == ["pdf-page:1", "pdf-page:65"]
