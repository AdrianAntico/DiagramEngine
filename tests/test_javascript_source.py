from collections import Counter
from hashlib import sha256
import json
import subprocess
import sys

import pytest

import diagramengine as de


pytest.importorskip("tree_sitter")
pytest.importorskip("tree_sitter_javascript")
pytest.importorskip("tree_sitter_typescript")


def files(root, sources):
    for path, content in sources.items():
        target = root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content.encode("utf-8"))


def nodes_by_path(diagram):
    return {node["metadata"]["source_path"]: node for node in diagram["nodes"] if "source_path" in node["metadata"]}


def test_static_statements_and_exact_unlinked_evidence(tmp_path):
    files(tmp_path, {
        "entry.ts": """// import Fake from './missing.ts';
/* café */ import type { T } from './model.ts';
import { type X as Y, use } from /* kept */ "./model.ts";
import "./side.ts";
export { type Z } from './side.ts';
export * as Maps from './views/render.tsx';
import data from 'redux';
import './binary.wasm';
import './side.ts?raw';
import './m\\x6fdel.ts';
import '../outside.ts';
const phantom = `import Nope from './gone.ts';`;
const text = "export * from './missing.ts'";
const job = import(/* lazy */ './side.ts');
const other = import(text);
const call = require('./model.ts');
import Alias = require('./model.ts');
throw new Error("never executed");
""",
        "model.ts": "export type T = string; export const use = 1;",
        "side.ts": "globalThis.alert('source must be data')",
        "views/render.tsx": "export const Component = () => <button />;",
        "node_modules/skip.ts": "invalid source intentionally ignored ?!!!",
        ".tooling/skip.ts": "invalid source intentionally ignored ?!!!",
    })
    diagram = de.ImportJavaScriptSource(tmp_path)
    modules = nodes_by_path(diagram)
    assert set(modules) == {"entry.ts", "model.ts", "side.ts", "views/render.tsx"}
    assert modules["views/render.tsx"]["metadata"]["source_dialect"] == "tsx"
    start = modules["entry.ts"]
    binary = (tmp_path / "entry.ts").read_bytes()
    assert start["metadata"]["source_sha256"] == sha256(binary).hexdigest()
    edges = {edge["target"]: edge for edge in diagram["edges"]}
    assert {edge["source"] for edge in edges.values()} == {start["id"]}
    model = edges[modules["model.ts"]["id"]]["metadata"]["declarations"]
    assert [item["usage"] for item in model] == ["type", "mixed"]
    assert model[0]["line"] == 2 and model[0]["utf8_column"] == len("/* café */ ".encode("utf-8"))
    assert edges[modules["side.ts"]["id"]]["EdgeStyleParams"]["dash"] == "solid"
    for node in modules.values():
        unresolved = node["metadata"]["unlinked_declarations"]
        for item in unresolved:
            if "specifier_span" in item:
                span = item["specifier_span"]
                source = (tmp_path / node["metadata"]["source_path"]).read_bytes()
                assert source[span["byte_start"]:span["byte_end"]].decode("utf-8") == item["raw_specifier"]
    for edge in edges.values():
        for item in edge["metadata"]["declarations"]:
            span = item["specifier_span"]
            assert binary[span["byte_start"]:span["byte_end"]].decode("utf-8") == item["raw_specifier"]
    assert Counter(item["reason"] for item in start["metadata"]["unlinked_declarations"]) == {
        "non_relative_specifier": 1, "relative_module_outside_selected_source": 1,
        "unsupported_relative_url_syntax": 1, "escaped_specifier": 1, "relative_path_outside_source_root": 1,
        "import_call_unresolved": 2, "require_resolution_unsupported": 2,
    }
    assert diagram["metadata"]["source"]["declarations"] == 14


def test_scope_explicit_resolution_ambiguity_and_types(tmp_path):
    files(tmp_path, {
        "entry.ts": "import type {A} from './a.js'; export * from './ambiguous'; export * from './folder';",
        "a.ts": "export type A = number;",
        "ambiguous.ts": "export const one = 1;",
        "ambiguous.tsx": "export const two = 2;",
        "folder/index.ts": "export const three = 3;",
    })
    default = de.ImportJavaScriptSource(tmp_path)
    assert not default["edges"]
    ts = de.ImportJavaScriptSource(tmp_path, resolution="typescript")
    assert len(ts["edges"]) == 2
    entry = nodes_by_path(ts)["entry.ts"]
    marks = entry["metadata"]["unlinked_declarations"]
    assert len(marks) == 1 and marks[0]["reason"] == "ambiguous_relative_candidates"
    assert marks[0]["candidates"] == ["ambiguous.ts", "ambiguous.tsx"]
    paired = next(edge for edge in ts["edges"] if edge["target"] == nodes_by_path(ts)["a.ts"]["id"])
    assert paired["EdgeStyleParams"]["dash"] == "dashed"
    assert paired["metadata"]["declarations"][0]["resolution"] == "typescript_source_convention"
    scope = de.ImportJavaScriptSource(tmp_path, ["folder/index.ts", "entry.ts"], resolution="typescript")
    assert len(scope["edges"]) == 1
    assert [x["reason"] for x in nodes_by_path(scope)["entry.ts"]["metadata"]["unlinked_declarations"]] == [
        "relative_module_outside_selected_source", "relative_module_outside_selected_source",
    ]
    assert paired["target"] == nodes_by_path(ts)["a.ts"]["id"]
    assert entry["id"] == nodes_by_path(scope)["entry.ts"]["id"]
    assert ts == de.ImportJavaScriptSource(tmp_path, list(reversed(list(nodes_by_path(ts)))), resolution="typescript")


def test_jsx_parse_refusal_filters_and_bounds(tmp_path, monkeypatch):
    files(tmp_path, {
        "view.jsx": "import React from 'react'; import { title } from './parts.mjs'; export const App = () => <h1>{title}</h1>;",
        "parts.mjs": "export const title = 'literal';",
        "invalid.js": "import { missing } from ;",
    })
    with pytest.raises(ValueError, match="invalid.js at line 1"):
        de.ImportJavaScriptSource(tmp_path)
    for selection in ([], ["../outside.js"], ["view.jsx", "view.jsx"], ["view.jsx:stream"], [None]):
        with pytest.raises(ValueError):
            de.ImportJavaScriptSource(tmp_path, selection)
    selected = ["view.jsx", "parts.mjs"]
    diagram = de.ImportJavaScriptSource(tmp_path, selected)
    assert len(diagram["edges"]) == 1
    import diagramengine.javascript_source as adapter
    monkeypatch.setattr(adapter, "_DECLARATION_LIMIT", 1)
    with pytest.raises(ValueError, match="recorded declarations"):
        de.ImportJavaScriptSource(tmp_path, selected)
    monkeypatch.setattr(adapter, "_FILE_BYTES", 10)
    with pytest.raises(ValueError, match="per-file"):
        de.ImportJavaScriptSource(tmp_path, selected)


def test_cli_native_refresh_preserves_id_and_reviewed_paint(tmp_path):
    before, after = tmp_path / "before", tmp_path / "after"
    modules = {"web.mjs": "export * from './core.mjs';", "core.mjs": "export const stable = 1;"}
    files(before, modules)
    files(after, {**modules, "web.mjs": "\n" + modules["web.mjs"],
                  "extra.mjs": "import './core.mjs';"})
    cli = subprocess.run(
        [sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path),
         "import-javascript-source", "before", "module.json"],
        capture_output=True, text=True, check=True,
    )
    assert json.loads(cli.stdout)["source"]["files"] == 2
    prior = de.Open(tmp_path / "module.json")
    fresh = de.ImportJavaScriptSource(after)
    assert "ImportJavaScriptSource" in de.Discover()
    core = nodes_by_path(prior)["core.mjs"]
    reviewed = de.Update(prior, core["id"], NodeStyleParams=de.NodeStyleParams(fill="#DEEDE8"))
    book = de.ComposePublication(prior)
    proposal = de.RefreshPublication(book, fresh, reviewed=reviewed)
    assert proposal["status"] == "ready"
    accepted = proposal["publication"]["pages"][-1]
    assert de.Inspect(accepted, core["id"])["NodeStyleParams"]["fill"] == "#DEEDE8"
    assert prior["edges"][0]["id"] in {edge["id"] for edge in accepted["edges"]}
    assert accepted["metadata"]["source"]["sha256"] == fresh["metadata"]["source"]["sha256"]
    assert nodes_by_path(accepted)["extra.mjs"] == nodes_by_path(fresh)["extra.mjs"]
