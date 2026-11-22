"""Review derived native publications of the frozen Studio portfolio."""

import argparse
from collections import Counter
from hashlib import sha256
from importlib.resources import files
import json
from pathlib import Path
from time import perf_counter
from xml.etree import ElementTree
from zipfile import ZipFile

import diagramengine as de
from diagramengine.preview import _browser, _document, _render


def main():
    case_ids = ("pipeline-50", "hierarchy-100", "architecture-200")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("results", type=Path)
    parser.add_argument("--case", choices=case_ids)
    parser.add_argument("--seconds", type=int, default=60)
    parser.add_argument("--max-pages", type=int, default=160)
    parser.add_argument("--minimum-label", type=int, default=12)
    parser.add_argument("--channel", choices=("chrome", "msedge"), default="chrome")
    args = parser.parse_args()
    if not 1 <= args.seconds <= 120:
        parser.error("Use a finite budget between 1 and 120 seconds.")
    if not 2 <= args.max_pages <= 160:
        parser.error("Use a page budget between 2 and 160.")
    if not 4 <= args.minimum_label <= 40:
        parser.error("Use a candidate label size between 4 and 40 px.")
    args.results.mkdir()
    started = perf_counter()
    minimum = args.minimum_label
    report = {}
    selected_cases = (args.case,) if args.case else case_ids
    review_js = files("diagramengine").joinpath("assets/preview.js").read_text(encoding="utf-8")

    def budget(cap):
        seconds = min(cap, args.seconds - (perf_counter() - started))
        if seconds <= 0:
            raise TimeoutError("Bounded qualification budget exhausted.")
        return seconds

    def key(value):
        return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False)

    for case in selected_cases:
        output = args.results / case
        output.mkdir()
        source_path = args.inputs / case / "diagram.json"
        source = de.Open(source_path)
        width, height = (1200, 750) if case == "architecture-200" else (960, 600)
        frame = {"width": width, "height": height}
        result = report[case] = {"frame": frame, "source_nodes": len(source["nodes"]), "page_budget": args.max_pages,
                                 "source_edges": len(source["edges"]), "target_px": minimum,
                                 "input_sha256": sha256(source_path.read_bytes()).hexdigest()}
        start = perf_counter()
        try:
            book = de.ComposePublication(source, de.PublicationParams(**frame, minimum_label=minimum, max_pages=args.max_pages),
                                         timeout=budget(18))
            result["compose_seconds"] = round(perf_counter() - start, 3)
            assert key(book["pages"][-1]) == key(source), "Original appendix changed."
            index = book["pages"][0]["metadata"]["publicationIndex"]
            pages = {p["id"]: p for p in book["pages"]}
            for name in ("nodes", "edges"):
                assert Counter(key(item["id"]) for item in index[name]) == Counter(key(item["id"]) for item in source[name])
            assert all(link["page"] in pages for page in book["pages"][:-1]
                       for link in page["metadata"]["publication"]["links"])
            original_edges = {key(item["id"]): item for item in source["edges"]}
            edge_homes = {key(item["id"]): item["page"] for item in index["edges"]}
            exact_fields = ("source", "target", "label", "metadata")
            seen = Counter()
            for page in book["pages"][:-1]:
                for edge in page["edges"]:
                    k = key(edge["id"])
                    if k not in original_edges:
                        continue
                    original = original_edges[k]
                    assert edge_homes[k] == page["id"]
                    for field in exact_fields:
                        assert key(edge.get(field)) == key(original.get(field)), (edge["id"], field)
                    for field in ("source_port", "target_port"):
                        assert edge["EdgeParams"][field] == original["EdgeParams"][field], (edge["id"], field)
                    seen[k] += 1
            assert seen == Counter(original_edges.keys()), "An original relationship lacked one editable home."
            native = output / "publication.diagram.json"
            de.Save(book, native)
            assert key(de.Open(native)) == key(book)
            pages_by_kind = {}
            for page in book["pages"][:-1]:
                role = page["metadata"]["publication"]["kind"]
                pages_by_kind.setdefault(role, []).append(page)
            result["page_roles"] = {kind: len(items) for kind, items in pages_by_kind.items()} | {"original": 1}
            result["semantics_verified"] = True
            manifests = [(kind, max(items, key=lambda page: len(page["nodes"]) + len(page["edges"])))
                         for kind, items in pages_by_kind.items()]
            result["review_pages"] = []
            result["_render_queue"] = manifests
            if case == "pipeline-50":
                slide = output / "publication.pptx"
                de.Export(book, slide, timeout=budget(10))
                ns = {"p": "http://schemas.openxmlformats.org/presentationml/2006/main",
                      "a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
                with ZipFile(slide) as zipfile:
                    slides = sorted(name for name in zipfile.namelist()
                                    if name.startswith("ppt/slides/slide") and name.endswith(".xml"))
                    shapes = attached = connectors = pictures = 0
                    for name in slides:
                        root = ElementTree.fromstring(zipfile.read(name))
                        connectors += len(root.findall(".//p:cxnSp", ns))
                        shapes += len(root.findall(".//p:sp", ns))
                        pictures += len(root.findall(".//p:pic", ns))
                        attached += sum(c.find("a:stCxn", ns) is not None and c.find("a:endCxn", ns) is not None
                                        for c in root.findall(".//p:cNvCxnSpPr", ns))
                    assert len(slides) == len(book["pages"]) and shapes and connectors and attached
                    result["powerpoint"] = {"slides": len(slides), "shapes": shapes, "connectors": connectors,
                                            "both_endpoints_attached": attached, "pictures": pictures}
        except (AssertionError, TimeoutError, ValueError, OSError) as exc:
            result["error"] = str(exc)[:400] or type(exc).__name__
        print(case, {k: v for k, v in result.items() if not k.startswith("_")}, flush=True)

    with _browser(args.channel, int(1000 * budget(10))) as browser:
        for case, result in report.items():
            result["chrome"] = browser.version
            for i, (kind, page) in enumerate(result.pop("_render_queue", ())):
                try:
                    value, native = _document(page)
                    measurements, artifacts = _render(browser, value, native, result["frame"], minimum,
                                                       review_js, int(1000 * budget(7)))
                    output = args.results / case / f"{i + 1}-{kind}"
                    output.mkdir()
                    for name, content in artifacts.items():
                        (output / name).write_bytes(content)
                    selected = {key: value for key, value in measurements.items() if key in (
                        "text", "groupFrames", "occupiedFrameRatio", "findingsOmitted")}
                    selected["crossingPairs"] = measurements["renderedRoutes"]["crossingPairCount"]
                    finding_types = Counter(record["kind"] for record in measurements["findings"])
                    result["review_pages"].append({"role": kind, "id": page["id"], "nodes": len(page["nodes"]),
                                                   "edges": len(page["edges"]), "preview_metrics": selected,
                                                   "finding_types": dict(finding_types), "file": output.name})
                    print(case, kind, selected["text"]["smallestPx"], selected["text"]["clipped"],
                          selected["crossingPairs"], dict(finding_types), flush=True)
                except (TimeoutError, ValueError, OSError) as exc:
                    result["review_pages"].append({"role": kind, "error": str(exc)[:400]})
    (args.results / "report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
