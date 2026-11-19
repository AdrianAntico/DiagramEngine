"""Exercise atomic connected-port edits through installed native browser assets."""
from __future__ import annotations

import argparse
from copy import deepcopy
import json
import math
from pathlib import Path

from diagramengine import Diagram, Edge, EdgeParams, Export, Node, NodeParams, Open, Port, Save
from playwright.sync_api import expect, sync_playwright


def fixture():
    return Diagram(
        [
            Node(1, "Primary signal reader", NodeParams(x=200, y=170, width=240),
                 ports=[Port("signal", "right", offset=0.3, label="Signal", direction="both",
                             value_type="event", max_connections=3),
                        Port("quality", "bottom", label="Quality", value_type="event"),
                        Port("spare", "left", label="Spare")],
                 metadata={"unit": "event", "zero": -0.0, "next": math.nextafter(1.0, 2.0)}),
            Node("1", "Secondary signal reviewer", NodeParams(x=610, y=150, width=245),
                 ports=[Port("signal", "left", offset=0.3, label="Signal", direction="input",
                             value_type="event"),
                        Port("audit", "bottom", label="Audit", value_type="event")]),
            Node("control", "Supervisory control", NodeParams(x=195, y=430, width=240),
                 ports=[Port("bus", "right", label="Bus", value_type="event")]),
        ],
        [
            Edge(1, 1, "1", "Review signal",
                 EdgeParams(routing="orthogonal", source_port="signal", target_port="signal",
                            waypoints=[(530.25, 197)]), metadata={"exact": -0.0}),
            Edge("1", "control", 1, "Return signal",
                 EdgeParams(routing="orthogonal", source_port="bus", target_port="signal",
                            waypoints=[(540.125, 364.5)])),
            Edge("local-loop", 1, 1, "Loopback",
                 EdgeParams(routing="orthogonal", source_port="signal", target_port="signal")),
            Edge("audit", "1", "control", "Audit",
                 EdgeParams(routing="orthogonal", source_port="audit", target_port="bus")),
        ],
        id="connected-ports",
        title="Connected signal contracts",
    )


def canon(value):
    if isinstance(value, dict):
        return {key: canon(item) for key, item in value.items()}
    if isinstance(value, list):
        return [canon(item) for item in value]
    if isinstance(value, bool):
        return ("boolean", value)
    return value


def renamed(document):
    expected = deepcopy(document)
    expected["nodes"][0]["ports"][0]["id"] = "signals-v2"
    expected["edges"][0]["EdgeParams"]["source_port"] = "signals-v2"
    expected["edges"][1]["EdgeParams"]["target_port"] = "signals-v2"
    expected["edges"][2]["EdgeParams"]["source_port"] = "signals-v2"
    expected["edges"][2]["EdgeParams"]["target_port"] = "signals-v2"
    return expected


def verify(output, baseline):
    output.mkdir()
    document = fixture()
    Save(document, output / "input.diagram.json")
    source = output / "author.html"
    Export(document, source)
    with sync_playwright() as tooling, tooling.chromium.launch(channel="chrome", headless=True) as browser:
        tab = browser.new_page(viewport={"width": 1330, "height": 850}, accept_downloads=True)
        tab.set_default_timeout(8000)
        errors = []
        tab.on("pageerror", lambda error: errors.append(str(error)))
        tab.goto(source.as_uri())
        tab.wait_for_function("() => document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
        tab.evaluate("""() => {
            window.portProof = document.querySelector('[data-de-mount]').diagramEngine;
            window.portFlow = window.portProof.flow;
        }""")
        tab.wait_for_function("() => document.querySelectorAll('.react-flow__edge-path').length === 4")
        get_paths = lambda: tab.locator(".react-flow__edge-path").evaluate_all(
            "(paths) => paths.map(path => path.getAttribute('d')).sort()")
        initial_paths = get_paths()
        before = tab.evaluate("() => portProof.Save()")
        before_revision = tab.evaluate("() => portProof.Inspect().revision")
        initial_routes = tab.evaluate("() => portProof.Routing()")
        primary = tab.get_by_role("group", name="Primary signal reader", exact=False).first
        primary.focus()
        primary.press("Space")
        assert tab.evaluate("() => portProof.Inspect().selection.nodes") == [1]
        inspector = tab.get_by_role("complementary", name="Diagram inspector")
        inspector.get_by_text("Ports and connection points", exact=True).press("Enter")
        port = inspector.get_by_role("group", name="Port 1", exact=True)
        port.get_by_role("textbox", name="id", exact=True).fill("signals-v2")
        inspector.get_by_role("button", name="Apply properties", exact=True).press("Enter")

        if baseline:
            expect(tab.locator(".de-status")).to_contain_text("Unknown or incompatible endpoint port")
            assert canon(tab.evaluate("() => portProof.Save()")) == canon(before)
            assert tab.evaluate("() => portProof.Inspect().revision") == before_revision
            tab.screenshot(path=output / "baseline-refusal.png")
            return {"baseline_refused": True, "untouched_revision": before_revision}

        expected = renamed(before)
        assert canon(tab.evaluate("() => portProof.Save()")) == canon(expected)
        assert tab.evaluate("() => portProof.Inspect().revision") == before_revision + 1
        assert tab.evaluate("() => portProof.flow === portFlow")
        assert tab.evaluate("() => portProof.Inspect().selection.nodes") == [1]
        assert tab.evaluate("() => portProof.Routing()") == initial_routes
        assert get_paths() == initial_paths
        assert tab.evaluate("() => 1 / portProof.Save().nodes[0].metadata.zero < 0")
        from diagramengine import RenamePort
        assert canon(RenamePort(document, 1, "signal", "signals-v2")) == canon(renamed(document))
        expect(port.get_by_text("3 connections", exact=False)).to_be_visible()
        expect(port.get_by_role("button", name="Remove port 1")).to_be_disabled()
        field = port.get_by_role("textbox", name="id", exact=True)
        field.scroll_into_view_if_needed()
        expect(field).to_have_value("signals-v2")
        tab.screenshot(path=output / "attached-rename.png")

        field.fill("quality")
        inspector.get_by_role("button", name="Apply properties", exact=True).press("Enter")
        expect(tab.locator(".de-status")).to_contain_text("Duplicate port: quality")
        assert canon(tab.evaluate("() => portProof.Save()")) == canon(expected)
        assert tab.evaluate("() => portProof.Inspect().revision") == before_revision + 1
        inspector.get_by_role("button", name="Reload properties", exact=True).press("Enter")
        stale = tab.evaluate("""() => {
          try {portProof.RenamePort(1,'signals-v2','stale-id',0);} catch(error) {return String(error);}
        }""")
        assert "Stale revision" in stale

        tab.get_by_role("button", name="Undo", exact=True).press("Enter")
        assert canon(tab.evaluate("() => portProof.Save()")) == canon(before)
        tab.get_by_role("button", name="Redo", exact=True).press("Enter")
        assert canon(tab.evaluate("() => portProof.Save()")) == canon(expected)

        with tab.expect_download() as downloaded:
            tab.get_by_role("button", name="Save", exact=True).press("Enter")
        snapshot = output / "reopened.diagram.json"
        downloaded.value.save_as(snapshot)
        reopened = Open(snapshot)
        assert canon(reopened) == canon(expected)
        assert math.copysign(1, reopened["nodes"][0]["metadata"]["zero"]) == -1
        assert reopened["nodes"][0]["metadata"]["next"] == math.nextafter(1.0, 2.0)

        tab.get_by_role("button", name="Undo", exact=True).press("Enter")
        assert tab.evaluate("() => portProof.Save().nodes[0].ports[0].id") == "signal"
        with tab.expect_file_chooser() as chooser:
            tab.get_by_role("button", name="Open", exact=True).press("Enter")
        chooser.value.set_files(snapshot)
        tab.wait_for_function("() => portProof.Save().nodes[0].ports[0].id === 'signals-v2'")
        assert canon(tab.evaluate("() => portProof.Save()")) == canon(expected)
        assert not errors, errors

    return {"original_named_ports": 6, "changed_connections": 3, "changed_endpoint_occurrences": 4,
            "single_revision": True, "route_geometry_exact": True, "flow_retained": True,
            "undo_redo_save_reopen_exact": True, "duplicate_and_stale_edits_refused": True,
            "python_host_equivalent": True}


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output", type=Path)
    cli.add_argument("--baseline", action="store_true")
    args = cli.parse_args()
    result = verify(args.output, args.baseline)
    (args.output / "receipt.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))
