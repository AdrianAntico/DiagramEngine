"""Qualify installed multi-scale diagrams and all four publication outputs."""
from __future__ import annotations

import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
from statistics import median
from time import perf_counter
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import ComposePublication, Export, Open, Save
from playwright.sync_api import expect, sync_playwright
import psutil
from pypdf import PdfReader


PPT = "http://schemas.openxmlformats.org/presentationml/2006/main"
DRAW = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS = {"p": PPT, "a": DRAW}
WIDTH, HEIGHT = 1440, 900
PATH_NUMBER = re.compile(r"[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?", re.I)


def exact(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False)


def edge_location_audit(original, book):
    assert exact(book["pages"][-1]) == exact(original)
    pages = {page["id"]: page for page in book["pages"][:-1]}
    idx = book["pages"][0]["metadata"]["publicationIndex"]
    source_edges = {edge["id"]: edge for edge in original["edges"]}
    provenance = {}
    for page in pages.values():
        for edge in page["edges"]:
            if edge["id"] not in source_edges:
                assert set(edge["metadata"]["source_connections"]) <= set(source_edges)
                continue
            assert edge["id"] not in provenance
            provenance[edge["id"]] = page["id"]
            retained = source_edges[edge["id"]]
            assert all(edge[field] == retained[field] for field in ("source", "target", "label", "metadata"))
            assert all(edge["EdgeParams"][field] == retained["EdgeParams"][field]
                       for field in ("direction", "source_port", "target_port"))
    assert provenance == {entry["id"]: entry["page"] for entry in idx["edges"]}
    assert set(provenance) == set(source_edges)
    assert {entry["id"] for entry in idx["nodes"]} == {node["id"] for node in original["nodes"]}
    assert all(entry["id"] in {node["id"] for node in pages[entry["page"]]["nodes"]} for entry in idx["nodes"])


def pptx_metrics(path, book):
    attachments = links = shapes = pictures = 0
    with ZipFile(path) as archive:
        payload = json.loads(ET.fromstring(archive.read("customXml/item1.xml")).text)
        assert exact(payload["document"]) == exact(book)
        slides = [name for name in archive.namelist() if re.fullmatch(r"ppt/slides/slide\d+.xml", name)]
        assert len(slides) == len(book["pages"])
        for number, page in enumerate(book["pages"], 1):
            xml = ET.fromstring(archive.read(f"ppt/slides/slide{number}.xml"))
            pictures += len(xml.findall(".//p:pic", NS))
            shapes += len(xml.findall(".//p:sp", NS))
            joins = xml.findall(".//p:cxnSp/p:nvCxnSpPr/p:cNvCxnSpPr", NS)
            assert len(joins) == len(page["edges"]), (number, len(joins), len(page["edges"]))
            assert all(join.find("a:stCxn", NS) is not None and join.find("a:endCxn", NS) is not None for join in joins)
            attachments += len(joins)
            links += len(xml.findall(".//a:hlinkClick", NS))
        assert pictures == 0 and links > 0
    return {"slides": len(slides), "native_shapes": shapes, "attached_connectors": attachments,
            "in_deck_links": links, "pictures": pictures}


def crossings(paths):
    horizontal, vertical = [], []
    for i, path in enumerate(paths):
        if re.search(r"[QCcSsVvHhAa]", path):
            continue
        values = [float(item) for item in PATH_NUMBER.findall(path)]
        points = list(zip(values[::2], values[1::2]))
        for (x1,y1),(x2,y2) in zip(points, points[1:]):
            if y1==y2 and x1!=x2:
                horizontal.append((i,y1,min(x1,x2),max(x1,x2)))
            if x1==x2 and y1!=y2:
                vertical.append((i,x1,min(y1,y2),max(y1,y2)))
    return len({(round(x,2), round(y,2)) for i,y,left,right in horizontal for j,x,top,bottom in vertical
                if i!=j and left<x<right and top<y<bottom})


def pdf_metrics(path, book):
    document = PdfReader(path)
    assert len(document.pages) == len(book["pages"])
    orientations, destinations = set(), 0
    for pdf, native in zip(document.pages, book["pages"]):
        # PDF extractors may insert spaces inside a long wrapped title.
        title = re.sub(r"\s+", "", native["title"])
        assert title in re.sub(r"\s+", "", pdf.extract_text())
        assert any(op in {b"l", b"c", b"re"} for _, op in pdf.get_contents().operations)
        orientations.add("landscape" if pdf.mediabox.width > pdf.mediabox.height else "portrait")
        for ann in pdf.get("/Annots", []):
            link = ann.get_object()
            if link.get("/Subtype") == "/Link":
                assert link.get("/Dest") and "/A" not in link
                destinations += 1
    assert destinations >= len(book["pages"])
    return {"pages": len(document.pages), "navigable_internal_links": destinations,
            "orientations": sorted(orientations)}


def current(page):
    return page.evaluate("document.querySelector('[data-de-page]').diagramEngine.Inspect()")


def browser_exports(context, html, book, target):
    page = context.new_page()
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    started = perf_counter()
    page.goto(html.resolve().as_uri())
    panel = page.get_by_role("region", name="Publication index")
    nav = page.get_by_role("navigation", name="Diagram document")
    expect(panel).to_be_visible()
    assert current(page)["document"]["id"] == book["pages"][0]["id"]
    first_ready = perf_counter() - started
    process = psutil.Process()
    rss = sum(proc.memory_info().rss for proc in process.children(recursive=True) if proc.is_running())
    cdp = context.new_cdp_session(page)
    cdp.send("Performance.enable")
    heap = next(m["value"] for m in cdp.send("Performance.getMetrics")["metrics"] if m["name"]=="JSHeapUsedSize")
    cdp.detach()
    first = book["pages"][0]["metadata"]["publication"]["links"][0]
    identity = json.dumps(first["node"])
    node = page.locator(".react-flow__node").filter(has=page.locator(f"[data-de-node={json.dumps(identity)}]"))
    node.press("Enter")
    nav.get_by_role("button", name="Open selected section").press("Enter")
    assert current(page)["document"]["id"] == first["page"]
    nav.get_by_role("button", name="Back to parent").press("Enter")
    assert current(page)["document"]["id"] == book["pages"][0]["id"]

    with page.expect_download() as svg:
        nav.get_by_role("button", name="Download page SVG").press("Enter")
    svg.value.save_as(target/"overview.svg")
    assert '<svg' in (target/"overview.svg").read_text("utf-8")
    page.screenshot(path=target/"reader.png",timeout=16000)

    started = perf_counter()
    with page.expect_popup() as opened:
        nav.get_by_role("button", name="Print document").press("Enter")
    preview = opened.value
    figures = preview.locator("main > svg")
    expect(figures).to_have_count(len(book["pages"]),timeout=45000)
    vectors = target/"svg"
    vectors.mkdir()
    metrics = []
    for i, picture in enumerate(figures.all()):
        value = picture.evaluate("""(image) => {
            const box=image.viewBox.baseVal;
            return {svg:new XMLSerializer().serializeToString(image),width:box.width,height:box.height,
                fonts:[...image.querySelectorAll('[data-node-id] > text[font-size]')].filter(el=>el.textContent.trim())
                    .map(el=>Number(el.getAttribute('font-size'))),
                routes:[...image.querySelectorAll('path[data-edge-id]')].map(el=>el.getAttribute('d'))};
        }""")
        scale = min(WIDTH/value["width"], HEIGHT/value["height"])
        fonts = [font*scale for font in value["fonts"]]
        raw = re.sub(r'href="#de-print-page-(\d+)"', lambda m: f'href="page-{int(m[1]):04}.svg"',value["svg"])
        path = vectors/f"page-{i+1:04}.svg"
        path.write_text(raw,encoding="utf-8")
        record = {"page": i+1, "id": book["pages"][i]["id"], "title": book["pages"][i]["title"],
                  "nodes": len(book["pages"][i]["nodes"]), "edges": len(book["pages"][i]["edges"]),
                  "minimum_px": round(min(fonts),2) if fonts else None,
                  "median_px": round(median(fonts),2) if fonts else None,
                  "utilization": round(scale**2*value["width"]*value["height"]/(WIDTH*HEIGHT),4),
                  "crossings": crossings(value["routes"]), "svg": path.name}
        metrics.append(record)
    pdf = target/"publication.pdf"
    preview.pdf(path=pdf,prefer_css_page_size=True,print_background=True)
    rendered = perf_counter()-started
    preview.close()
    with page.expect_download() as saved:
        nav.get_by_role("button", name="Save document").press("Enter")
    save = target/"reader-reopened.diagram.json"
    saved.value.save_as(save)
    restored = Open(save)
    assert exact(restored) == exact(book)
    assert not errors, errors
    page.close()
    (vectors/"manifest.json").write_text(json.dumps(metrics,indent=2)+"\n",encoding="utf8")
    return {"first_reader_seconds":round(first_ready,3),"preview_and_pdf_seconds":round(rendered,3),
            "browser_children_rss_bytes":rss,"chrome_js_heap_bytes":heap,"figures":metrics,**pdf_metrics(pdf,book)}


def verify(inputs,destination,cases,systems):
    destination.mkdir()
    results = {}
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        for case in cases:
            for system in systems:
                target = destination/case/system
                target.mkdir(parents=True)
                original = Open(inputs/case/f"{system}.diagram.json")
                started=perf_counter()
                book=ComposePublication(original)
                layout=perf_counter()-started
                edge_location_audit(original,book)
                Save(original,target/"source.diagram.json")
                pptx=target/"publication.pptx"
                Export(book,pptx)
                html=target/"publication.html"
                Export(book,html,mode="reader")
                slides=pptx_metrics(pptx,book)
                context=browser.new_context(viewport={"width":WIDTH,"height":HEIGHT})
                try:
                    figures=browser_exports(context,html,book,target)
                finally:
                    context.close()
                results[f"{case}/{system}"] = {"compose_seconds":round(layout,3),
                    "source_nodes":len(original["nodes"]),"source_edges":len(original["edges"]),
                    "source_sha256":sha256((target/"source.diagram.json").read_bytes()).hexdigest(),
                    **slides, **figures}
                (destination/"results.json").write_text(json.dumps(results,indent=2)+"\n",encoding="utf8")
                print(case,system,slides["slides"],"pages,",round(layout,2),"s composition",flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs",type=Path)
    parser.add_argument("destination",type=Path)
    parser.add_argument("--cases",nargs="+",default=["enterprise","computation","operations"])
    parser.add_argument("--systems",nargs="+",default=["executive","technical"])
    args=parser.parse_args()
    verify(args.inputs,args.destination,args.cases,args.systems)
