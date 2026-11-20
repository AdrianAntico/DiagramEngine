"""Exercise a reader with ranked views and typed cross-page trace targets."""
import argparse
import json
import math
from copy import deepcopy
from pathlib import Path

from diagramengine import Diagram, DiagramDocument, Edge, EdgeParams, Export, Node, NodeParams, Open, Port
from playwright.sync_api import expect, sync_playwright


def publication_book():
    origin_source = Node(1, "Prepared observations",
                         NodeParams(x=0, y=60), ports=[Port("outlet", direction="output")],
                         metadata={"reading": -0.0})
    origin_target = Node("1", "Review supplied results",
                         NodeParams(x=320, y=60), ports=[Port("inlet", side="left", direction="input")])
    edge = Edge(1, 1, "1", "Declared handoff",
                EdgeParams(source_port="outlet", target_port="inlet", direction="directed"))
    extras = [Node(f"record-{i}", f"Diagnostic record {i}",
                   NodeParams(x=600 + (i % 5)*200, y=(i//5)*110)) for i in range(18)]
    source = Diagram([origin_source, origin_target, *extras], [edge], id="source", title="Original workflow")
    view = lambda kind, parent, links: {"kind": kind, "parent": parent, "links": links}
    overview = Diagram([Node("operations", "Operations", NodeParams(x=80, y=80))],
                       id="brief", title="Executive overview",
                       metadata={"publication": view("overview", None, [
                           {"node": "operations", "page": "operations"}
                       ]), "publicationIndex": {"version": 1, "source": "source",
                           "nodes": [{"id": 1, "page": "collection"}, {"id": "1", "page": "review"},
                                     *[{"id": item["id"], "page": "source"} for item in extras]],
                           "edges": [{"id": 1, "page": "handoffs"}]}})
    operations = Diagram([Node("collection", "Collection", NodeParams(x=80, y=80)),
                          Node("review", "Review", NodeParams(x=340, y=80))],
                         id="operations", title="Operations subsystem",
                         metadata={"publication": view("subsystem", "brief", [
                            {"node": "collection", "page": "collection", "target": 1},
                            {"node": "review", "page": "review", "target": "1"}
                         ])})
    detail = Diagram([origin_source], id="collection", title="Collection detail",
                     metadata={"publication": view("detail", "operations", [])})
    review = Diagram([origin_target], id="review", title="Review detail",
                     metadata={"publication": view("detail", "operations", [])})
    handoffs = Diagram([origin_source, origin_target], [edge], id="handoffs", title="Process handoffs",
                       metadata={"publication": view("relationships", "brief", [])})
    return DiagramDocument([overview, operations, detail, review, handoffs, source],
                           title="Multi-scale workflow")


def verify(evidence):
    evidence.mkdir()
    book = publication_book()
    html = evidence / "publication.html"
    Export(book, html, mode="reader")
    invalid = deepcopy(book)
    invalid["pages"][0]["metadata"]["publicationIndex"]["nodes"][0]["id"] = "1"
    invalid_html = evidence / "malformed.html"
    Export(invalid, invalid_html, mode="reader")

    with sync_playwright() as driver, driver.chromium.launch(channel="chrome", headless=True) as browser:
        page = browser.new_page(viewport={"width": 1080, "height": 770})
        page.set_default_timeout(7500)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(html.resolve().as_uri())
        nav = page.get_by_role("navigation", name="Diagram document")
        panel = page.get_by_role("region", name="Publication index")
        section = nav.get_by_role("button", name="Open selected section")
        page_menu = nav.get_by_role("combobox")

        def current():
            state = page.evaluate("document.querySelector('[data-de-page]').diagramEngine.Inspect()")
            return state["document"]["id"], state["selection"]

        def canvas_node(identity):
            encoded = json.dumps(identity)
            return page.locator(".react-flow__node").filter(
                has=page.locator(f"[data-de-node={json.dumps(encoded)}]"))

        expect(section).to_be_disabled()
        canvas_node("operations").press("Enter")
        expect(section).to_be_enabled()
        section.press("Enter")
        assert current()[0] == "operations"
        expect(page_menu).to_be_focused()
        canvas_node("collection").press("Enter")
        section.press("Enter")
        assert current() == ("collection", {"nodes": [1], "edges": []})
        expect(panel.get_by_text("Executive overview / Operations subsystem / Collection detail", exact=True)).to_be_visible()
        relationship = panel.get_by_role("button", name="Declared handoff", exact=False)
        expect(relationship).to_contain_text("Outgoing")
        relationship.press("Enter")
        assert current() == ("handoffs", {"nodes": [], "edges": [1]})
        expect(panel.get_by_text("Source at port outlet", exact=False)).to_be_visible()
        expect(panel.get_by_text("Target at port inlet", exact=False)).to_be_visible()

        # Resize the host and follow the link in one browser task, before its
        # ResizeObserver runs. Navigation must read the current host width.
        panel.get_by_role("button", name="Target at port inlet", exact=False).evaluate(
            """button => {
              const host = button.closest('.de-publication-panel').parentElement;
              host.style.width = '390px';
              button.click();
            }""")
        assert current() == ("review", {"nodes": ["1"], "edges": []})
        expect(page.get_by_role("region", name="Diagram canvas")).to_be_focused()
        page.set_viewport_size({"width": 390, "height": 770})
        panel.evaluate("element => element.parentElement.style.removeProperty('width')")
        panel.get_by_text("Relationships for Review supplied results (1)", exact=True).press("Enter")
        expect(panel.get_by_role("button", name="Declared handoff", exact=False)).to_contain_text("Incoming")
        assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
        page.screenshot(path=evidence / "relationship-phone.png")

        nav.get_by_role("button", name="Open original graph").press("Enter")
        assert current()[0] == "source"
        nav.get_by_role("button", name="Back to previous view").press("Enter")
        assert current()[0] == "review"
        nav.get_by_role("button", name="Back to parent").press("Enter")
        assert current()[0] == "operations"

        opener = panel.get_by_text("Find components and relationships", exact=True)
        opener.press("Enter")
        search = panel.get_by_role("searchbox", name="Search publication")
        search.fill("1")
        expect(panel.get_by_role("button", name="Prepared observations Component 1", exact=False)).to_be_visible()
        expect(panel.get_by_role("button", name='Review supplied results Component "1"', exact=False)).to_be_visible()
        search.fill('"1"')
        expect(panel.get_by_role("button", name='Review supplied results Component "1"', exact=False)).to_be_visible()
        expect(panel.get_by_role("button", name="Prepared observations Component 1", exact=False)).to_have_count(0)
        panel.get_by_role("button", name='Review supplied results Component "1"', exact=False).press("Enter")
        assert current() == ("review", {"nodes": ["1"], "edges": []})
        opener.press("Enter")
        search.fill("Declared handoff")
        matches = panel.get_by_role("list")
        expect(matches.get_by_role("button", name="Relationship 1 / Process handoffs", exact=False)).to_be_visible()
        assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
        page.screenshot(path=evidence / "search-phone.png")

        search.fill("Diagnostic record")
        expect(matches.get_by_role("listitem")).to_have_count(16)
        panel.get_by_role("button", name="More matches").press("Enter")
        expect(matches.get_by_role("listitem")).to_have_count(2)
        matches.get_by_role("button", name="Diagnostic record 17", exact=False).press("Enter")
        assert current() == ("source", {"nodes": ["record-17"], "edges": []})

        save = nav.get_by_role("button", name="Save document")
        expect(save).to_be_hidden()
        nav.get_by_text("Export and print", exact=True).press("Enter")
        expect(save).to_be_visible()
        with page.expect_download() as saved:
            save.press("Enter")
        saved.value.save_as(evidence / "reopened.diagram.json")
        reopened = Open(evidence / "reopened.diagram.json")
        assert reopened == book
        assert math.copysign(1, reopened["pages"][-1]["nodes"][0]["metadata"]["reading"]) == -1
        engine = page.evaluate("document.querySelector('[data-de-page]').diagramEngine.Inspect().engineId")
        page.set_viewport_size({"width": 1080, "height": 770})
        expect(save).to_be_visible()
        expect(nav.get_by_text("Export and print", exact=True)).to_be_hidden()
        assert page.evaluate("document.querySelector('[data-de-page]').diagramEngine.Inspect().engineId") == engine

        # A fit initiated by a publication link must follow a later change
        # in available width. A viewer's explicit camera change must survive it.
        opener.press("Enter")
        search.fill('"1"')
        panel.get_by_role("button", name='Review supplied results Component "1"', exact=False).press("Enter")
        target_fits = """id => {
          const node = [...document.querySelectorAll('[data-de-node]')].find(
              item => item.dataset.deNode === JSON.stringify(id));
          const target = node?.getBoundingClientRect();
          const canvas = node?.closest('.react-flow')?.getBoundingClientRect();
          return Boolean(target && canvas && target.left >= canvas.left && target.right <= canvas.right
                  && target.top >= canvas.top && target.bottom <= canvas.bottom);
        }"""
        page.wait_for_function(target_fits, arg="1")
        page.set_viewport_size({"width": 740, "height": 800})
        page.set_viewport_size({"width": 390, "height": 770})
        page.wait_for_function(target_fits, arg="1")
        assert current() == ("review", {"nodes": ["1"], "edges": []})
        page.screenshot(path=evidence / "linked-fit-after-narrow-resize.png")
        viewport = "() => document.querySelector('[data-de-page]').diagramEngine.flow.getViewport()"
        before = page.evaluate(viewport)
        page.locator(".react-flow__controls-zoomout").click()
        page.wait_for_function(f"zoom => ({viewport})().zoom < zoom", arg=before["zoom"])
        manual = page.evaluate(viewport)
        page.set_viewport_size({"width": 1080, "height": 770})
        expect(save).to_be_visible()
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        assert page.evaluate(viewport) == manual
        assert page.evaluate("document.querySelector('[data-de-page]').diagramEngine.Inspect().engineId") == engine

        # Document scroll and the diagram camera are separate. A fitted caption
        # needs to be visible in the browser viewport as well as inside the canvas.
        caption = page.get_by_role("button", name="Connection caption: Declared handoff", exact=True)
        opener.press("Enter")
        search.fill("Declared handoff")
        matches.get_by_role("button", name="Relationship 1 / Process handoffs", exact=False).press("Enter")
        expect(caption).to_be_in_viewport(ratio=0.98)
        page.set_viewport_size({"width": 390, "height": 480})
        expect(caption).to_be_in_viewport(ratio=0.98)
        expect(page.get_by_role("region", name="Diagram canvas")).to_be_focused()
        expect(panel.get_by_text("Target at port inlet", exact=False)).to_be_hidden()
        expect(caption).to_have_css("outline-style", "solid")
        expect(nav.get_by_role("status")).to_contain_text("Selected Declared handoff")
        assert current() == ("handoffs", {"nodes": [], "edges": [1]})
        opener.press("Enter")
        search.fill("Declared handoff")
        matches.get_by_role("button", name="Relationship 1 / Process handoffs", exact=False).press("Enter")
        expect(caption).to_be_in_viewport(ratio=0.98)
        expect(page.get_by_role("region", name="Diagram canvas")).to_be_focused()
        page.screenshot(path=evidence / "caption-immediately-visible-on-phone.png")

        page.goto(invalid_html.resolve().as_uri())
        expect(panel).to_have_count(0)
        expect(section).to_have_count(0)
        page_menu.select_option(index=5)
        assert current()[0] == "source"
        assert not errors, errors

    receipt = {"production": "installed reader runtime", "viewportWidths": [1080, 390],
               "typedNodeIds": [1, "1"], "typedEdgeId": 1,
               "relationshipTracing": ["source", "target", "cross-page"], "nativeSaveExact": True,
               "malformedIndexUsesOrdinaryReader": True, "pagedSearch": True,
               "compactExportDisclosure": True, "retainedAfterResize": True,
               "linkedFitSurvivesResize": True, "manualCameraPreserved": True,
               "typedCaptionRevealedInPhoneViewport": True}
    (evidence / "receipt.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print("Multi-scale hierarchy, typed search and tracing, and exact reader save passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    verify(parser.parse_args().evidence)
