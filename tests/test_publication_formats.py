from copy import deepcopy
import json
import math
from pathlib import PurePosixPath
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import Diagram, DiagramDocument, Edge, Export, Node, NodeParams, Open, Save
from pptx import Presentation


P = "http://schemas.openxmlformats.org/presentationml/2006/main"
A = "http://schemas.openxmlformats.org/drawingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS = {"p": P, "a": A, "r": R}


def publication_book():
    actual = [Node(1, "Numeric inlet", NodeParams(x=30, y=50), metadata={"exact": -0.0}),
              Node("1", "Text outlet", NodeParams(x=330, y=50))]
    connection = Edge("handoff", 1, "1", "Shared handoff")
    source = Diagram(actual, [connection], id="source", title="Original system")
    index = {"version": 1, "source": source["id"],
             "nodes": [{"id": 1, "page": 1}, {"id": "1", "page": "1"}],
             "edges": [{"id": "handoff", "page": "relationships"}]}

    def page(identity, title, kind, nodes, parent, links=(), edges=(), extra=None):
        return Diagram(nodes, edges, id=identity, title=title,
                       metadata={"publication": {"kind": kind, "parent": parent, "links": list(links)},
                                 **(extra or {})})

    overview = page("overview", "Overview", "overview", actual, None,
                    [{"node": 1, "page": 1, "target": 1}, {"node": "1", "page": "1", "target": "1"}],
                    [Edge("summary", 1, "1")], {"publicationIndex": index})
    first = page(1, "Inlet subsystem", "subsystem", actual[:1], "overview")
    detail = page("1", "Outlet detail", "detail", actual[1:], 1)
    relations = page("relationships", "Cross-system relationship", "relationships", actual,
                     "overview", [{"node": 1, "page": 1}, {"node": "1", "page": "1"}], [connection])
    return DiagramDocument([overview, first, detail, relations, source], title="Fixture navigation")


def slide_jumps(archive, index):
    rels_file = f"ppt/slides/_rels/slide{index}.xml.rels"
    rels = {
        rel.attrib["Id"]: PurePosixPath(rel.attrib["Target"]).name
        for rel in ET.fromstring(archive.read(rels_file))
        if rel.attrib["Type"] == R + "/slide" and rel.attrib.get("TargetMode") != "External"
    }
    slide = ET.fromstring(archive.read(f"ppt/slides/slide{index}.xml"))
    jumps = {}
    for record in slide.findall(".//p:cNvPr", NS):
        click = record.find("a:hlinkClick", NS)
        if click is not None:
            assert click.attrib["action"] == "ppaction://hlinksldjump"
            jumps[record.attrib["name"]] = rels[click.attrib[f"{{{R}}}id"]]
    return slide, jumps


def test_powerpoint_navigation_keeps_exact_book_and_native_connectors(tmp_path):
    book = publication_book()
    path = tmp_path / "navigation.pptx"
    Export(book, path)
    assert Open(path.with_suffix(".diagram.json")) == book

    def check_deck(file):
        with ZipFile(file) as archive:
            payload = json.loads(ET.fromstring(archive.read("customXml/item1.xml")).text)
            assert payload["document"] == book
            assert math.copysign(1, payload["document"]["pages"][-1]["nodes"][0]["metadata"]["exact"]) < 0
            for slide_index in range(1, 6):
                slide, jumps = slide_jumps(archive, slide_index)
                assert slide.find(".//p:pic", NS) is None
                assert bool(slide.findall(".//p:sp", NS))
                if slide_index not in (1, 4, 5):
                    continue
                for shape in slide.findall(".//p:cxnSp", NS):
                    connectors = shape.find("p:nvCxnSpPr/p:cNvCxnSpPr", NS)
                    assert connectors.find("a:stCxn", NS) is not None
                    assert connectors.find("a:endCxn", NS) is not None
                assert slide.findall(".//p:cxnSp", NS)
            assert slide_jumps(archive, 1)[1] == {
                "DiagramEngine:overview:node:n:1": "slide2.xml",
                "DiagramEngine:overview:node:s:1": "slide3.xml",
                "DiagramEngine:publication:Original graph": "slide5.xml",
            }
            assert slide_jumps(archive, 3)[1]["DiagramEngine:publication:Parent view"] == "slide2.xml"
            assert slide_jumps(archive, 4)[1]["DiagramEngine:relationships:node:n:1"] == "slide2.xml"
            assert slide_jumps(archive, 5)[1] == {"DiagramEngine:publication:Overview": "slide1.xml"}

    check_deck(path)
    reopened = tmp_path / "library-reopened.pptx"
    Presentation(path).save(reopened)
    check_deck(reopened)


def test_powerpoint_refuses_ambiguous_navigation_and_keeps_diagrams(tmp_path):
    expected = publication_book()
    book = deepcopy(expected)
    meta = book["pages"][0]["metadata"]["publication"]["links"]
    meta.append({"node": 1, "page": "source"})
    path = tmp_path / "unlinked.pptx"
    Export(book, path)
    with ZipFile(path) as archive:
        assert all(slide_jumps(archive, index)[1] == {} for index in range(1, 6))
    assert Open(path.with_suffix(".diagram.json")) == book


def verify_pdf_navigation(book, output):
    """Exercise Print document in installed Chrome, including raw PDF destinations."""
    from playwright.sync_api import sync_playwright
    from pypdf import PdfReader

    output.mkdir()
    html = output / "navigation.html"
    pdf = output / "navigation.pdf"
    Export(book, html, mode="reader")
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        reader = browser.new_page(viewport={"width": 1000, "height": 750})
        reader.set_default_timeout(8000)
        reader.goto(html.resolve().as_uri())
        with reader.expect_popup() as opening:
            reader.get_by_role("navigation", name="Diagram document").get_by_role(
                "button", name="Print document").press("Enter")
        preview = opening.value
        assert preview.locator("#de-print-page-1 svg a").count() == 2
        assert preview.locator("#de-print-page-1 svg a").evaluate_all(
            "(links) => links.map(link => [link.getAttribute('href'), "
            "link.querySelector('g').getAttribute('data-node-id')])") == [
                ["#de-print-page-2", "1"], ["#de-print-page-3", '"1"']]
        preview.pdf(path=pdf, prefer_css_page_size=True, print_background=True)

    rendered = PdfReader(pdf)
    assert len(rendered.pages) == len(book["pages"])
    destination_sets = [{1, 2, 4}, {0, 4}, {1, 4}, {0, 1, 2, 4}, {0}]
    for page, native, expected in zip(rendered.pages, book["pages"], destination_sets):
        assert native["title"] in page.extract_text()
        assert any(operator in {b"l", b"c", b"re"} for _, operator in page.get_contents().operations)
        destinations = set()
        for reference in page["/Annots"]:
            annotation = reference.get_object()
            assert annotation["/Subtype"] == "/Link"
            assert "/A" not in annotation
            destination = rendered.named_destinations[annotation["/Dest"]]
            destinations.add(rendered.get_destination_page_number(destination))
        assert destinations == expected
    assert "Shared handoff" in rendered.pages[3].extract_text()
    receipt = {"pages": len(rendered.pages), "destination_pages": [
        sorted(index + 1 for index in pages) for pages in destination_sets]}
    (output / "pdf-navigation.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    import argparse
    from pathlib import Path

    parser = argparse.ArgumentParser(description="Write the native publication navigation fixture")
    parser.add_argument("path")
    parser.add_argument("--pdf", type=Path, help="Render into a new evidence directory using Chrome and pypdf")
    args = parser.parse_args()
    book = publication_book()
    Save(book, args.path)
    if args.pdf:
        verify_pdf_navigation(book, args.pdf)
