"""Measure native diagram labels against the technical card clips in Chrome print preview."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader


def measure(browser, directory, name):
    book = json.loads((directory / (name + ".book.json")).read_text(encoding="utf-8"))
    html = directory / (name + ".html")
    reader = browser.new_page(viewport={"width": 1200, "height": 1100})
    errors = []
    reader.on("pageerror", lambda error: errors.append(str(error)))
    reader.goto(html.resolve().as_uri())
    nav = reader.get_by_role("navigation", name="Diagram document")
    with reader.expect_popup() as opened:
        nav.get_by_role("button", name="Print document").click()
    preview = opened.value
    preview.get_by_label("Orientation").select_option("Landscape")
    expect(preview.locator("main.landscape")).to_have_count(len(book["pages"]))
    preview.evaluate("document.fonts.ready")
    results = []
    for i, native in enumerate(book["pages"][:-1], 1):
        if not any(n["NodeContentParams"]["kind"] != "plain" for n in native["nodes"]):
            continue
        page = preview.locator(f"main#de-print-page-{i}")
        counts = page.locator("svg").first.evaluate("""svg => {
          const frame = svg.getBoundingClientRect(), view = svg.viewBox.baseVal;
          const scale = Math.min(frame.width / view.width, frame.height / view.height);
          return Array.from(svg.querySelectorAll("g[data-node-id] > g[clip-path]")).map(body => {
            const identity = JSON.parse(body.parentElement.getAttribute("data-node-id"));
            const clip = svg.querySelector(body.getAttribute("clip-path").slice(4, -1)).querySelector("rect").getBBox();
            const rows = Array.from(body.querySelectorAll("tspan"), span => {
              const box = span.getBBox(), text = span.parentElement;
              const anchor = body.closest("a");
              const underline = getComputedStyle(text).textDecorationLine === "underline"
                || Boolean(anchor && getComputedStyle(anchor).textDecorationLine === "underline");
              return {text: span.textContent, bottom: box.y + box.height, font: Number(text.getAttribute("font-size")),
                      role: text.getAttribute("data-content-role") || (text === body.firstElementChild ? "header" : "body"),
                      underline};
            });
            return {id: identity, height: clip.height, rows, scale};
          });
        }""")
        assert counts
        results.append({
            "page": native["title"], "cards": counts, "index": i,
            "clipped_rows": sum(row["bottom"] > card["height"] + 0.5 for card in counts for row in card["rows"]),
            "underlined_body_rows": sum(row["underline"] and row["role"] != "header"
                                        for card in counts for row in card["rows"]),
            "smallest_fitted_text": min(row["font"] * card["scale"] for card in counts for row in card["rows"]),
        })
    matched_title = "Gateway processing" if name == "collector" else "Trace data"
    focus = next(page for page in results if page["page"] == matched_title)
    preview.locator(f"main#de-print-page-{focus['index']}").screenshot(
        path=directory / (name + "-print.png"), animations="disabled")
    if name == "collector":
        relation = next(page for page in results if page["page"].startswith("Relationships - Overview"))
        preview.locator(f"main#de-print-page-{relation['index']}").screenshot(
            path=directory / "collector-links-print.png", animations="disabled")
    targets = preview.locator("svg a[href]").evaluate_all("""links => links.map(link => {
      const hash = link.getAttribute("href");
      return {hash, exists: Boolean(link.ownerDocument.getElementById(hash.slice(1)))};
    })""")
    if name == "collector":
        assert targets and all(target["exists"] for target in targets)
    pdf_path = directory / (name + "-print.pdf")
    preview.pdf(path=pdf_path, prefer_css_page_size=True, print_background=True)
    assert not errors
    preview.close()
    reader.close()
    pdf = PdfReader(pdf_path)
    assert len(pdf.pages) == len(book["pages"])
    destinations = []
    for page in pdf.pages:
        for reference in page.get("/Annots", []):
            link = reference.get_object()
            if link.get("/Subtype") == "/Link":
                assert "/A" not in link
                destination = pdf.named_destinations[link["/Dest"]]
                index = pdf.get_destination_page_number(destination)
                assert 0 <= index < len(pdf.pages)
                destinations.append(index)
    assert destinations
    return {"pages": results, "total_pages": len(book["pages"]), "pdf_destination_count": len(destinations)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("--require-clear", action="store_true")
    args = parser.parse_args()
    with sync_playwright() as playwright, playwright.chromium.launch(channel="chrome", headless=True) as browser:
        cases = {name: measure(browser, args.directory, name) for name in ("collector", "trace-model")}
    (args.directory / "chrome-typed-compartments.json").write_text(json.dumps(cases, indent=2), encoding="utf-8")
    for name, result in cases.items():
        pages = result["pages"]
        clipped = sum(p["clipped_rows"] for p in pages)
        print(name, "total pages", result["total_pages"], "technical pages", len(pages), "clipped rows", clipped,
              "linked destinations", result["pdf_destination_count"],
              "underlined body rows", sum(p["underlined_body_rows"] for p in pages),
              "smallest CSS px", round(min(p["smallest_fitted_text"] for p in pages), 2))
        if args.require_clear:
            assert clipped == 0
            assert not any(p["underlined_body_rows"] for p in pages)


if __name__ == "__main__":
    main()
