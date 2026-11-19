from copy import deepcopy
from hashlib import sha256

import pytest

from diagramengine import Discover, ImportPythonSource, Open, Save


def _write(root, path, source=b""):
    file = root / path
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_bytes(source)


def _modules(diagram):
    return {node["metadata"]["module"]: node for node in diagram["nodes"] if "module" in node["metadata"]}


def _links(diagram):
    names = {node["id"]: name for name, node in _modules(diagram).items()}
    return {(names[edge["source"]], names[edge["target"]]): edge for edge in diagram["edges"]}


def test_python_source_preserves_occurrences_without_loading_modules(tmp_path):
    _write(tmp_path, "pkg/__init__.py")
    _write(tmp_path, "pkg/worker.py")
    _write(tmp_path, "pkg/batch/job.py", b"from .. import worker\n")
    _write(tmp_path, "main.py", (
        b"# coding: latin-1\nfrom __future__ import annotations\n"
        b"raise RuntimeError('must not execute')\n"
        b"import pkg.worker as worker, missing\n"
        b"from pkg import worker as module\n"
        b"def later():\n"
        b"    if choose:\n"
        b"        import pkg.worker  # l\xe9gende\n"
        b"\nfrom . import wrong_relative\n"
        b"__import__('missing_dynamic')\n"
    ))
    _write(tmp_path, "venv/ignored.py", b"not interpreted!")
    native = ImportPythonSource(tmp_path)
    modules = _modules(native)
    assert set(modules) == {"main", "pkg", "pkg.worker", "pkg.batch.job"}
    assert set(_links(native)) == {("main", "pkg.worker"), ("main", "pkg"), ("pkg.batch.job", "pkg")}
    main = modules["main"]["metadata"]
    digest = sha256((tmp_path / "main.py").read_bytes()).hexdigest()
    assert main["source_sha256"] == digest
    assert {(item["module"], item["reason"]) for item in main["unlinked_imports"]} == {
        ("__future__", "compiler_directive"), ("missing", "module_outside_selected_source"),
        ("", "relative_base_outside_source_root"),
    }
    declarations = _links(native)["main", "pkg.worker"]["metadata"]["declarations"]
    assert [item["line"] for item in declarations] == [4, 8]
    assert declarations[0]["members"] == [{"name": "pkg.worker", "alias": "worker"}]
    assert declarations[1]["utf8_column"] == 8
    assert declarations[1]["lexical_scopes"] == [
        {"kind": "FunctionDef", "line": 6, "name": "later"},
        {"kind": "If", "line": 7},
    ]
    assert _links(native)["main", "pkg"]["metadata"]["declarations"][0]["local_member_candidates"] == ["pkg.worker"]
    assert _links(native)["pkg.batch.job", "pkg"]["metadata"]["declarations"][0]["level"] == 2
    count = native["metadata"]["source"]["declarations"]
    receipts = sum(len(node["metadata"]["unlinked_imports"]) for node in modules.values())
    assert count == receipts + sum(len(edge["metadata"]["declarations"]) for edge in native["edges"])
    assert list(Discover("ImportPythonSource")) == ["ImportPythonSource"]
    path = tmp_path / "diagram.json"
    Save(native, path)
    assert Open(path) == native


def test_selected_namespaces_and_full_revision_identity(tmp_path):
    _write(tmp_path, "pkg/worker.py")
    _write(tmp_path, "pkg/entry.py", b"from . import worker\nfrom .worker import work\n")
    files = ["pkg/worker.py", "pkg/entry.py"]
    native = ImportPythonSource(tmp_path, files)
    unchanged = deepcopy(native)
    assert ImportPythonSource(tmp_path, files[::-1]) == native
    assert set(_links(native)) == {("pkg.entry", "pkg.worker")}
    omitted = _modules(native)["pkg.entry"]["metadata"]["unlinked_imports"]
    assert omitted[0]["local_member_candidates"] == ["pkg.worker"]
    assert omitted[0]["reason"] == "module_outside_selected_source"
    _write(tmp_path, "pkg/entry.py", b"\nfrom . import worker\nfrom .worker import work\n")
    refresh = ImportPythonSource(tmp_path, files)
    assert list(_modules(refresh)) == list(_modules(native))
    assert [edge["id"] for edge in refresh["edges"]] == [edge["id"] for edge in native["edges"]]
    assert refresh["metadata"]["source"]["sha256"] != native["metadata"]["source"]["sha256"]
    assert native == unchanged


def test_source_refusals_are_scoped(tmp_path):
    _write(tmp_path, "module.py")
    with pytest.raises(ValueError, match="relative .py paths"):
        ImportPythonSource(tmp_path, ["../module.py"])
    with pytest.raises(ValueError, match="must be distinct"):
        ImportPythonSource(tmp_path, ["module.py", "module.py"])
    _write(tmp_path, "module/__init__.py")
    with pytest.raises(ValueError, match="More than one selected source file defines module module"):
        ImportPythonSource(tmp_path)
    _write(tmp_path, "syntax.py", b"import\n")
    with pytest.raises(ValueError, match=r"Cannot parse Python source syntax.py at line 1"):
        ImportPythonSource(tmp_path, ["syntax.py"])
    _write(tmp_path, "large.py", b"#" * 1_000_001)
    with pytest.raises(ValueError, match="1 MB per file"):
        ImportPythonSource(tmp_path, ["large.py"])
