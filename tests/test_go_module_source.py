from hashlib import sha256
from pathlib import Path
import json

import pytest

from diagramengine import Code, Discover, ImportGoModule, Open, ReconcileRevisions, Save, Update
from diagramengine.params import NodeParams, NodeStyleParams


def manifest(root, name, body):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body.encode("utf-8"))
    return path


def modules(document):
    return {node["metadata"].get("module"): node for node in document["nodes"]}


def links(document):
    reverse = {node["id"]: node["metadata"].get("module") for node in document["nodes"]}
    return {(reverse[edge["source"]], reverse[edge["target"]]): edge for edge in document["edges"]}


def test_module_maps_only_literal_requirements_and_retains_rule_evidence(tmp_path):
    path = manifest(tmp_path, "go.mod", 'module "example.org/main"\r\n'
        'go 1.23.0\r\n'
        'toolchain go1.23.1\r\n'
        'require (\r\n'
        '    `example.org/lib/v2` v2.0.0\r\n'
        '    example.org/tools v0.0.0-20241104100929-3ea5e8cea738 // indirect\r\n'
        ')\r\n'
        'replace example.org/lib/v2 v2.0.0 => example.org/fork/v2 v2.1.0\r\n'
        'replace example.org/local => "../private copy"\r\n'
        'replace example.org/secret => "/unrelated/private-directory"\r\n'
        'exclude example.org/lib/v2 v2.0.0\r\n'
        'retract [v2.0.0, v2.0.1] // source-owner note\r\n'
        'tool example.org/tools/cmd/test\r\n')
    diagram = ImportGoModule(path, id=17)
    assert diagram["id"] == 17 and type(diagram["id"]) is int
    assert Discover("ImportGoModule")["ImportGoModule"]
    observed = links(diagram)
    assert set(observed) == {
        ("example.org/main", "example.org/lib/v2"), ("example.org/main", "example.org/tools")
    }
    direct = observed["example.org/main", "example.org/lib/v2"]
    assert direct["metadata"]["declarations"] == [{
        "file": "go.mod", "line": 5, "directive": "require", "module": "example.org/lib/v2",
        "version": "v2.0.0", "indirect": False,
    }]
    assert observed["example.org/main", "example.org/tools"]["EdgeStyleParams"]["dash"] == "dashed"
    root = modules(diagram)["example.org/main"]["metadata"]
    assert root["directives"]["toolchain"]["value"] == "go1.23.1"
    replace, sibling, absolute, exclude, retract, tool = root["observations"]
    assert replace["replacement"] == {
        "kind": "module_version", "followed": False, "module": "example.org/fork/v2", "version": "v2.1.0",
    }
    assert sibling["replacement"]["relative_path"] == "../private copy"
    assert absolute["replacement"] == {"kind": "local_directory", "followed": False}
    assert exclude["module"] == "example.org/lib/v2"
    assert retract["reason"] == tool["reason"] == "outside_module_relationship_view"
    assert "private-directory" not in json.dumps(diagram)
    assert diagram["metadata"]["go_source"]["source_sha256"] == {"go.mod": sha256(path.read_bytes()).hexdigest()}

    focused = ImportGoModule(path, include_indirect=False)
    assert ("example.org/main", "example.org/tools") not in links(focused)
    filtered = modules(focused)["example.org/main"]["metadata"]["observations"][-1]
    assert filtered["reason"] == "indirect_view_disabled" and filtered["line"] == 6
    native = tmp_path / "observed.diagram.json"
    Save(diagram, native)
    assert Open(native) == diagram
    generated = {}
    exec(Code(diagram), generated)
    assert generated["diagram"] == diagram


def test_workspace_scope_reads_only_selected_manifests_and_joins_exact_member_paths(tmp_path):
    path = manifest(tmp_path, "go.work", 'go 1.23.0\nuse (\n  "./app dir"\n  ./core\n  ./unopened\n)\n'
                    'replace example.org/plain => ./unopened\n')
    app = manifest(tmp_path, "app dir/go.mod", "module example.org/app\nrequire example.org/core v1.0.0\n"
                   "require example.org/plain v2.5.0+incompatible\n")
    core = manifest(tmp_path, "core/go.mod", "module example.org/core\nrequire example.org/plain v1.2.0\n")
    diagram = ImportGoModule(path, members=["./app dir", "core"])
    assert set(modules(diagram)) == {None, "example.org/app", "example.org/core", "example.org/plain"}
    workspace = modules(diagram)[None]["metadata"]
    assert workspace["uninspected_members"] == [
        {"directive": "use", "file": "go.work", "line": 5, "member": "unopened"},
    ]
    assert workspace["observations"][0]["replacement"]["followed"] is False
    edges = links(diagram)
    relationship = edges["example.org/app", "example.org/core"]["metadata"]
    assert relationship["target_in_selected_sources"] is True
    assert edges[None, "example.org/app"]["metadata"]["declarations"][0]["line"] == 3
    assert edges["example.org/core", "example.org/plain"]["label"] == "v1.2.0"
    assert edges["example.org/app", "example.org/plain"]["label"] == "v2.5.0+incompatible"
    assert diagram["metadata"]["go_source"]["source_sha256"] == {
        "go.work": sha256(path.read_bytes()).hexdigest(),
        "app dir/go.mod": sha256(app.read_bytes()).hexdigest(),
        "core/go.mod": sha256(core.read_bytes()).hexdigest(),
    }
    with pytest.raises(ValueError, match="no readable go.mod"):
        ImportGoModule(path)
    with pytest.raises(ValueError, match="distinct locations"):
        ImportGoModule(path, members=["core", "./core"])
    with pytest.raises(ValueError, match="distinct locations"):
        ImportGoModule(path, members=["unlisted"])


def test_refresh_preserves_reviewed_layout_and_declared_requirement_id(tmp_path):
    path = manifest(tmp_path, "go.mod", "module example.org/app\nrequire example.org/lib v1.0.0\n")
    before = ImportGoModule(path)
    node = modules(before)["example.org/lib"]
    reviewed = Update(before, node["id"], NodeParams=NodeParams(x=320, y=140),
                      NodeStyleParams=NodeStyleParams(fill="#864052"))
    manifest(tmp_path, "go.mod", "module example.org/app\nrequire example.org/lib v1.1.0\n")
    incoming = ImportGoModule(path)
    proposal = ReconcileRevisions(before, reviewed, incoming)
    assert proposal["status"] == "ready"
    updated = modules(proposal["document"])["example.org/lib"]
    assert updated["id"] == node["id"]
    assert updated["NodeParams"]["x"] == 320 and updated["NodeParams"]["y"] == 140
    assert updated["NodeStyleParams"]["fill"] == "#864052"
    original, refreshed = before["edges"][0], proposal["document"]["edges"][0]
    assert refreshed["id"] == original["id"] and refreshed["label"] == "v1.1.0"


@pytest.mark.parametrize(
    "name, body, error",
    [
        ("go.work", "use ./x\n", "requires a go directive"),
        ("go.work", "go 1.23.0\nuse ../private\n", "contained relative"),
        ("go.work", "go 1.23.0\nuse /private\n", "contained relative"),
        ("go.work", "go 1.23.0\nuse C:/private\n", "contained relative"),
        ("go.work", "go 1.23.0\nuse .\nuse .\n", "distinct use"),
        ("go.mod", "go 1.23.0\n", "requires a module directive"),
        ("go.mod", "module demo\nrequire (\n demo2 v1.0.0\n", "Unclosed"),
        ("go.mod", "module demo\nrequire demo2 latest\n", "literal Go module version"),
        ("go.mod", "module demo\nreplace demo2 => provider\n", "directory path"),
        ("go.mod", "module demo\nrequire demo2 v1.0.0 extra\n", "module path and literal"),
        ("go.mod", "module demo\nunknown directive\n", "Unsupported Go manifest"),
        ("go.mod", "module ../escape\n", "Go module path"),
        ("go.mod", "module demo\n/* unsupported block */\n", "Unsupported Go manifest"),
    ],
)
def test_refuses_invalid_or_out_of_scope_go_manifests(tmp_path, name, body, error):
    with pytest.raises(ValueError, match=error):
        ImportGoModule(manifest(tmp_path, name, body))


def test_refuses_linked_member_without_reading_alternate_file(tmp_path):
    outside = tmp_path / "elsewhere"
    manifest(outside, "go.mod", "module private.example/library\n")
    root = tmp_path / "workspace"
    path = manifest(root, "go.work", "go 1.23.0\nuse ./local\n")
    link = root / "local"
    try:
        link.symlink_to(outside, target_is_directory=True)
    except OSError:
        pytest.skip("Creating symbolic links is unavailable")
    with pytest.raises(ValueError, match="linked path"):
        ImportGoModule(path)
