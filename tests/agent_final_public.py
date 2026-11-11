"""Run the maintained MCP authoring task via installed public Python calls."""
import copy
import json
import sys
import time
from pathlib import Path

import diagramengine as de


def main():
    root, mcp = map(Path, sys.argv[1:])
    root.mkdir(parents=True, exist_ok=True)
    calls = []

    def invoke(fn, *args, expected_refusal=False, **kwargs):
        start = time.perf_counter()
        try:
            result = fn(*args, **kwargs)
        except ValueError as error:
            if not expected_refusal or "Declared port value types must match" not in str(error):
                raise
            calls.append({"operation": fn.__name__, "seconds": time.perf_counter() - start, "expectedRefusal": True})
        else:
            assert not expected_refusal
            calls.append({"operation": fn.__name__, "seconds": time.perf_counter() - start, "expectedRefusal": False})
            return result

    invoke(de.Discover, "Port")
    nodes = []
    for ident, label, kind, ports in [
        ("source", "Prepared source", "erd-entity", [("out", "output", "Observation")]),
        ("validate", "Validation service", "uml-component", [("in", "input", "Observation"), ("out", "output", "Validated")]),
        ("report", "Report adapter", "uml-component", [("in", "input", "Validated")]),
    ]:
        declared = [de.Port(pid, direction=direction, value_type=value, max_connections=1) for pid, direction, value in ports]
        nodes.append(invoke(de.Node, ident, label, NodeContentParams=de.NodeContentParams(
            kind=kind, details="Prepared observations; no inferred relationships"), ports=declared,
            metadata={"ulp": 1.0000000000000002, "zero": "-0"}))

    edges = [invoke(de.Edge, ident, source, target, label, EdgeParams=de.EdgeParams(
        source_port="out", target_port="in", routing="orthogonal")) for ident, source, target, label in [
        ("source-validation", "source", "validate", "Supplied observations"),
        ("validation-report", "validate", "report", "Supplied validated rows"),
    ]]
    bad = copy.deepcopy(nodes)
    bad[2]["ports"][0]["value_type"] = "Other"
    invoke(de.Diagram, bad, edges, id="agent7", expected_refusal=True)
    document = invoke(de.Diagram, nodes, edges, id="agent7", title="Prepared-data technical integration",
                      LayoutParams=de.LayoutParams(algorithm="elk-layered"))
    document = invoke(de.Arrange, document)
    assert invoke(de.Inspect, document, "validate")["ports"][0]["value_type"] == "Observation"
    out = de.Port("out", direction="output", value_type="Validated", max_connections=1)
    wrong = de.Port("in", direction="input", value_type="Wrong")
    invoke(de.Update, document, "validate", ports=[wrong, out], expected_refusal=True)
    document = invoke(de.Update, document, "validate", ports=[
        de.Port("in", direction="input", value_type="Observation", max_connections=2), out])
    invalid = copy.deepcopy(document)
    invalid["nodes"][1]["ports"][0]["value_type"] = "Wrong"
    invoke(de.Code, invalid, language="python", expected_refusal=True)
    invoke(de.Save, invalid, root / "invalid.json", expected_refusal=True)
    assert not (root / "invalid.json").exists()
    invoke(de.Open, document)
    native = root / "agent7.json"
    invoke(de.Save, document, native)
    assert invoke(de.Open, native) == document
    for language, extension in (("python", "py"), ("r", "R")):
        (root / ("agent7." + extension)).write_text(invoke(de.Code, document, language=language), encoding="utf8")
    scope = {}
    exec((root / "agent7.py").read_text(encoding="utf8"), scope)
    assert scope["diagram"] == document
    for extension in ("html", "pptx", "drawio"):
        invoke(de.Export, document, root / ("agent7." + extension))
    assert invoke(de.Import, root / "agent7.drawio") == document
    assert de.Open(mcp / "agent7.json") == document
    (root / "PUBLIC-VERIFIED.json").write_text(json.dumps({
        "calls": len(calls), "expectedRefusals": sum(row["expectedRefusal"] for row in calls),
        "unexpectedFailures": 0, "exactMcpDocument": True, "tokenUsage": None,
        "scope": "Instrumented top-level operations; nested parameter constructors are excluded.",
        "operations": calls,
    }, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
