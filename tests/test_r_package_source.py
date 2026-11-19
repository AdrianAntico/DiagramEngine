from hashlib import sha256
import json
import subprocess
import sys

import pytest

from diagramengine import Code, Discover, ImportRPackageSource, Open, Save


def prepared(root, folder, source):
    target = root / folder / "DESCRIPTION"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(source)
    return target


def test_r_description_preserves_literal_policy_constraints_and_source(tmp_path):
    first = prepared(tmp_path, "dotted.tools", (
        b"Package: dotted.tools\r\n"
        b"Version: 03.0-1\r\n"
        b"Authors@R: stop('untouched')\r\n"
        b"Description: latin1 byte caf\xe9\r\n"
        b"\t.\r\n"
        b"Depends: R (>= 4.0), R (>= r56550), R (< 5.0)\r\n"
        b"Imports:\r\n"
        b" support (>=\r\n"
        b"   1.02-0),\r\n"
        b" other\r\n"
        b"LinkingTo: support (>= 1.02-0)\r\n"
        b"Suggests: support (< 2.0)\r\n"
        b"Enhances: other\r\n"
    ))
    prepared(tmp_path, "support", b"Package: support\nVersion: 9.0\nDepends: R (>= 3.6)\n")
    diagram = ImportRPackageSource(tmp_path)
    assert "fields" in Discover("ImportRPackageSource")["ImportRPackageSource"]
    assert diagram["metadata"]["source"]["declarations"] == 9
    nodes = {item["id"]: item for item in diagram["nodes"]}
    assert nodes["r-package:dotted.tools"]["metadata"]["r_package"] == {
        "source_kind": "description", "package": "dotted.tools", "version": "03.0-1",
        "path": "dotted.tools/DESCRIPTION", "sha256": sha256(first.read_bytes()).hexdigest(),
        "bytes": first.stat().st_size,
    }
    assert nodes["r-package:R"]["metadata"]["r_package"]["source_kind"] == "r_runtime"
    assert nodes["r-package:other"]["metadata"]["r_package"] == {
        "package": "other", "source_kind": "uninspected_package",
    }
    assert "untouched" not in json.dumps(diagram) and "caf" not in json.dumps(diagram)
    own = {(edge["target"], edge["metadata"]["field"]): edge
           for edge in diagram["edges"] if edge["source"] == "r-package:dotted.tools"}
    assert len(own) == 6
    assert own["r-package:support", "Imports"]["metadata"]["declarations"] == [{
        "package": "support", "field": "Imports", "operator": ">=", "version": "1.02-0",
        "literal": "support (>=\r\n   1.02-0)", "source_lines": [8, 9],
    }]
    bounds = own["r-package:R", "Depends"]["metadata"]["declarations"]
    assert [(item["operator"], item["version"]) for item in bounds] == [
        (">=", "4.0"), (">=", "r56550"), ("<", "5.0"),
    ]
    assert {edge["metadata"]["field"] for edge in own.values()} == {
        "Depends", "Imports", "LinkingTo", "Suggests", "Enhances",
    }
    path = tmp_path / "native.json"
    Save(diagram, path)
    assert Open(path) == diagram
    namespace = {}
    exec(Code(diagram), namespace)
    assert namespace["diagram"] == diagram


def test_selected_scope_keeps_native_relationship_identity_and_omitted_facts(tmp_path):
    prepared(tmp_path, "app", (
        b"Package: myApp\nVersion: 1.0\nImports: provider (>= 1.1), other\nSuggests: testthat\n"
    ))
    prepared(tmp_path, "packages/core", b"Package: provider\nVersion: 3.0\n")
    files = ["app/DESCRIPTION", "packages/core/DESCRIPTION"]
    full = ImportRPackageSource(tmp_path, files)
    scoped = ImportRPackageSource(tmp_path, files, fields=["Imports"], include_uninspected=False, id=0)
    assert scoped["id"] == 0 and len(scoped["nodes"]) == 2
    assert scoped["edges"] == full["edges"][:1]
    omitted = scoped["nodes"][0]["metadata"]["unshown_dependencies"]
    assert [(d["package"], d["field"]) for d in omitted] == [("other", "Imports")]
    assert scoped["metadata"]["source"]["declarations"] == 2
    cli = subprocess.run([
        sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path),
        "import-r-package-source", ".", "cli.json", "--file", files[0], "--file", files[1],
        "--field", "Imports", "--selected-only",
    ], check=True, capture_output=True, text=True)
    assert json.loads(cli.stdout)["source"]["fields"] == ["Imports"]
    assert Open(tmp_path / "cli.json") == {**scoped, "id": "r-package-declarations"}


def test_dcf_scope_refuses_ambiguous_selection_or_old_layout(tmp_path):
    source = prepared(tmp_path, ".", b"Package: favorite\nVersion: 6.0\nImports: a, other\nSuggests: testthat\n")
    with pytest.raises(ValueError, match="Unsupported Imports"):
        ImportRPackageSource(tmp_path)
    assert len(ImportRPackageSource(tmp_path, fields=["Suggests"])["edges"]) == 1
    for fields in ([], ["Imports", "Imports"], ["NAMESPACE"]):
        with pytest.raises(ValueError, match="dependency fields"):
            ImportRPackageSource(tmp_path, fields=fields)
    for files in ([str(source)], ["../DESCRIPTION"], ["non-DESCRIPTION"]):
        with pytest.raises(ValueError, match="relative DESCRIPTION"):
            ImportRPackageSource(tmp_path, files)
    source.write_bytes(b"Package: favorite\nVersion: 6.0\nImports: other\nImports: testthat\n")
    with pytest.raises(ValueError, match="Repeated R DESCRIPTION field Imports"):
        ImportRPackageSource(tmp_path)
    source.write_bytes(b"Package: favorite\nVersion: 6.0\n\nPackage: another\nVersion: 1.0\n")
    with pytest.raises(ValueError, match="one record"):
        ImportRPackageSource(tmp_path)
    source.write_bytes(b"Package: favorite\nVersion: 6.0\n")
    prepared(tmp_path, "copy", source.read_bytes())
    with pytest.raises(ValueError, match="single release"):
        ImportRPackageSource(tmp_path, ["DESCRIPTION", "copy/DESCRIPTION"])
