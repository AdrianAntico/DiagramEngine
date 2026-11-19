"""Render identical first-level and nested projections of the SPDX 2.3 schema."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
from statistics import median

from diagramengine import (
    Arrange, ComposePublication, Diagram, Edge, EdgeParams, Export, Node,
    NodeContentParams, NodeParams, NodeStyleParams, Open, Port, PublicationParams, Save,
)
from playwright.sync_api import expect, sync_playwright

from verify_multiscale_publication import edge_location_audit, pdf_metrics


SCHEMA_DIGEST = "239208b7ac287b3cf5d9a9af23f9d69863971102a5e1587a27a398b43490b89b"


def declared_records(declaration, nested, path=()):
    yield path, declaration
    for name, value in declaration["properties"].items():
        child = value.get("items", value)
        if child.get("properties") and (not path or nested):
            yield from declared_records(child, nested, (*path, name))


def type_label(value):
    if value.get("type") == "array":
        return "array of " + value.get("items", {}).get("type", "values")
    return value.get("type", "value")


def project(schema, nested):
    records = list(declared_records(schema, nested))
    keys = {path: "spdx." + ".".join(path) for path, _ in records}
    keys[()] = 1
    keys[("creationInfo",)] = "1"
    nodes = [Node("schema", "Document model", NodeParams(shape="group", width=1120, height=900))]
    edges = []
    for path, declaration in records:
        fields = declaration["properties"]
        lines = [f"{name} · {type_label(value)}" for name, value in fields.items()]
        nodes.append(Node(
            keys[path], path[-1] if path else "SPDX document",
            NodeParams(parent="schema", width=290, height=min(780, max(120, 60 + len(lines) * 20))),
            NodeStyleParams(font_size=16), ports=[Port("definition", side="right"), Port("record", side="left")],
            NodeContentParams=NodeContentParams(kind="erd-entity", details="\n".join(lines)),
            metadata={"fields": list(fields), "required": declaration.get("required", []),
                      "path": list(path), "signed_zero": -0.0, "binary64": 1.0000000000000002},
        ))
        if path:
            edges.append(Edge(
                "property." + ".".join(path), keys[path[:-1]], keys[path],
                EdgeParams=EdgeParams(source_port="definition", target_port="record", routing="orthogonal"),
                metadata={"property_path": list(path), "zero": -0.0},
            ))
    return Arrange(Diagram(
        nodes, edges, title="SPDX 2.3 document schema", id="spdx-schema-2-3",
        metadata={"source_url": "https://github.com/spdx/spdx-spec/blob/v2.3/schemas/spdx-schema.json",
                  "source_sha256": SCHEMA_DIGEST},
    ))


PRINT_ROWS = """svg => {
  const sheet = svg.getBoundingClientRect(), view = svg.viewBox.baseVal;
  const scale = Math.min(sheet.width / view.width, sheet.height / view.height);
  return [...svg.querySelectorAll("g[data-node-id] > g[clip-path]")].map(card => {
    const clip = svg.querySelector(card.getAttribute("clip-path").slice(4, -1)).querySelector("rect").getBBox();
    const rows = Array.from(card.querySelectorAll("tspan"), node => {
      const box = node.getBBox();
      return {text: node.textContent, font: Number(node.parentElement.getAttribute("font-size"))*scale,
              clipped: box.x < -0.5 || box.y < -0.5 || box.x + box.width > clip.width + 0.5 ||
                       box.y + box.height > clip.height + 0.5};
    });
    return {id: JSON.parse(card.parentElement.dataset.nodeId), rows};
  });
}"""


def measure(browser, folder, tag, book):
    reader = browser.new_page(viewport={"width": 1200, "height": 1000})
    errors = []
    reader.on("pageerror", lambda error: errors.append(str(error)))
    reader.goto((folder / f"{tag}.html").resolve().as_uri())
    with reader.expect_popup() as opened:
        reader.get_by_role("button", name="Print document", exact=True).click()
    preview = opened.value
    preview.get_by_label("Orientation").select_option("Landscape")
    expect(preview.locator("main.landscape")).to_have_count(len(book["pages"]))
    preview.evaluate("document.fonts.ready")
    technical = []
    for index, native in enumerate(book["pages"][:-1], 1):
        if any(node["NodeContentParams"]["kind"] != "plain" for node in native["nodes"]):
            page = preview.locator(f"main#de-print-page-{index}")
            cards = page.locator("svg").first.evaluate(PRINT_ROWS)
            assert cards
            technical.append({"page": index, "title": native["title"], "cards": cards})
    rows = [row for page in technical for card in page["cards"] for row in card["rows"]]
    focus = next(page["page"] for page in technical if any(card["id"] == "spdx.packages" for card in page["cards"]))
    preview.locator(f"main#de-print-page-{focus}").screenshot(
        path=folder / f"{tag}-package-print.png", animations="disabled",
    )
    summary = {"pages": len(book["pages"]), "technical_pages": len(technical),
               "minimum_css_px": min(row["font"] for row in rows), "median_css_px": median(row["font"] for row in rows),
               "clipped_rows": sum(row["clipped"] for row in rows)}
    if tag == "top":
        path = folder / "top.pdf"
        preview.pdf(path=path, prefer_css_page_size=True, print_background=True)
        summary["pdf"] = pdf_metrics(path, book)
    preview.close()
    reader.close()
    assert not errors
    return {"summary": summary, "pages": technical}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("schema", type=Path, help="Exact SPDX 2.3 release schema")
    parser.add_argument("destination", type=Path)
    parser.add_argument("--source-directory", type=Path, help="Reuse frozen diagrams from a first run")
    args = parser.parse_args()
    raw = args.schema.read_bytes()
    if sha256(raw).hexdigest() != SCHEMA_DIGEST:
        parser.error("Use the SPDX 2.3 tag schema with SHA-256 " + SCHEMA_DIGEST)
    schema = json.loads(raw)
    out = args.destination.resolve()
    out.mkdir(parents=True)
    frame = PublicationParams(width=1320, height=980, minimum_label=22)
    results = {}
    with sync_playwright() as playwright, playwright.chromium.launch(channel="chrome", headless=True) as browser:
        for tag in ("top", "nested"):
            filename = tag + ".diagram.json"
            source = Open(args.source_directory / filename) if args.source_directory else project(schema, tag == "nested")
            book = ComposePublication(source, frame)
            edge_location_audit(source, book)
            Save(source, out / filename)
            Save(book, out / f"{tag}.book.json")
            Export(book, out / f"{tag}.html", mode="reader")
            results[tag] = measure(browser, out, tag, book)
            print(tag, results[tag]["summary"], flush=True)
    (out / "chrome.json").write_text(json.dumps(results, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
