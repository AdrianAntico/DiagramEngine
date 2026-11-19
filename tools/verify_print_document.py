"""Exercise the real reader print preview on wide and tall native diagrams."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re

from diagramengine import Arrange, DiagramDocument, Export, LayoutParams, Open, Template
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader


def inspect_pdf(path, diagrams):
    saved = PdfReader(path)
    assert len(saved.pages) == len(diagrams)
    figures = []
    for page, diagram in zip(saved.pages, diagrams):
        clean = re.sub(r"\s+", " ", page.extract_text()).strip()
        assert diagram["title"] in clean, clean
        content = page.get_contents().operations
        assert any(op in {b"l", b"c", b"re"} for _, op in content), "Missing vector path operators"
        figures.append({
            "title": diagram["title"],
            "width_pt": round(float(page.mediabox.width), 2),
            "height_pt": round(float(page.mediabox.height), 2),
            "extracted_text": clean,
        })
    assert "Publish report" in figures[-1]["extracted_text"]
    return figures


def verify(source, evidence, expect_mixed, host_html=None):
    evidence.mkdir()
    wide = Open(source)["pages"][0]
    narrow = Arrange(Template("pipeline", id="prepared-pipeline"),
                     LayoutParams=LayoutParams(algorithm="elk-layered", direction="TB"))
    book = DiagramDocument([wide, narrow], title="Publication orientation witness")
    html = host_html or evidence / "book.html"
    if host_html is None:
        Export(book, html, mode="reader")
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        reader = browser.new_page(viewport={"width": 1000, "height": 760})
        reader.set_default_timeout(8000)
        reader.goto(html.resolve().as_uri())
        nav = reader.get_by_role("navigation", name="Diagram document")
        with reader.expect_popup() as opening:
            nav.get_by_role("button", name="Print document").press("Enter")
        preview = opening.value
        pictures = preview.locator("main > svg")
        expect(pictures).to_have_count(2)
        view_boxes = [[float(n) for n in picture.get_attribute("viewBox").split()]
                      for picture in pictures.all()]
        assert view_boxes[0][2] > view_boxes[0][3] and view_boxes[1][2] < view_boxes[1][3]
        orientation = preview.get_by_label("Orientation")
        pdf = evidence / "document.pdf"
        preview.pdf(path=pdf, prefer_css_page_size=True, print_background=True)
        figures = inspect_pdf(pdf, book["pages"])
        assert figures[0]["width_pt"] > figures[0]["height_pt"]
        assert (figures[1]["width_pt"] < figures[1]["height_pt"]) == expect_mixed
        receipt = {"default": figures, "view_boxes": view_boxes}
        if expect_mixed:
            expect(orientation).to_have_value("Match each page")
            preview.get_by_label("Paper size").select_option("Letter")
            orientation.select_option("Landscape")
            uniform = evidence / "letter-landscape.pdf"
            preview.pdf(path=uniform, prefer_css_page_size=True, print_background=True)
            receipt["letter_landscape"] = inspect_pdf(uniform, book["pages"])
            assert all(abs(page["width_pt"] - 792) < 2 and abs(page["height_pt"] - 612) < 2
                       for page in receipt["letter_landscape"])
            nav.get_by_role("combobox").select_option(index=1)
            with reader.expect_popup() as single_opened:
                reader.get_by_role("button", name="Print / PDF", exact=True).press("Enter")
            single = single_opened.value
            expect(single.get_by_label("Orientation")).to_have_value("Portrait")
            single_path = evidence / "single-page.pdf"
            single.pdf(path=single_path, prefer_css_page_size=True, print_background=True)
            single_page, = inspect_pdf(single_path, [narrow])
            assert single_page["width_pt"] < single_page["height_pt"]
            receipt["single_page"] = single_page
        with reader.expect_download() as saved:
            nav.get_by_role("button", name="Save document").press("Enter")
        saved.value.save_as(evidence / "native.diagram.json")
        assert Open(evidence / "native.diagram.json") == book
    (evidence / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    return receipt


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Qualified native overview/detail book")
    parser.add_argument("evidence", type=Path)
    parser.add_argument("--baseline", action="store_true")
    parser.add_argument("--host-html", type=Path, help="Reader exported by another installed host from the same native book")
    inputs = parser.parse_args()
    print(json.dumps(verify(inputs.source, inputs.evidence, not inputs.baseline, inputs.host_html), indent=2))
