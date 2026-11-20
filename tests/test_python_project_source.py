"""Exact declaration mapping and discoverable agent access for Python projects."""

import asyncio
from hashlib import sha256
import json
import os
import subprocess
import sys

import pytest

from diagramengine import Code, DiagramDocument, Discover, ImportPythonProject, Open, ReconcileRevisions, Save, Update
from diagramengine import NodeStyleParams


if sys.version_info < (3, 11):
    pytest.importorskip("tomli")


_PROJECT = """
[project]
name = "Sample_Project"
version = "1.0"
requires-python = ">=3.10"
dependencies = [
    "Lib_API[secure]>=1.4 ; python_version >= '3.10'",
    "lib-api<3 ; os_name == 'nt'",
    "private-lib @ https://username:example-token@invalid.local/app?private=true",
]
dynamic = ["description"]

[project.optional-dependencies]
test = ["pytest>=8"]

[project.scripts]
check-run = "sample.cli:run"

[project.gui-scripts]
check-run = "sample.ui:run"

[project.entry-points."example.plugins"]
"GUI plugin" = "sample.plugin"

[dependency-groups]
Test = ["pytest", {include-group = "basic_tests"}]
basic-tests = ["importlib-metadata>=6"]

[build-system]
requires = ["hatchling>=1.6"]
build-backend = "hatchling.build"
backend-path = ["internal/private-repo"]

[tool.uninspected]
some_name = "uninspected-secret"
"""


def manifest(tmp_path, text=_PROJECT):
    path = tmp_path / "pyproject.toml"
    path.write_text(text, encoding="utf-8")
    return path


def roles(document, role):
    return [node for node in document["nodes"] if node["metadata"]["role"] == role]


def test_project_preserves_requirements_and_separates_installation_groups_and_scripts(tmp_path):
    path = manifest(tmp_path)
    document = ImportPythonProject(path, id=12)
    assert document["id"] == 12 and type(document["id"]) is int
    meta = document["metadata"]["source"]
    assert meta["sha256"] == sha256(path.read_bytes()).hexdigest()
    assert meta["dynamic"] == ["description"]
    assert meta["observations"] == [
        {"reason": "direct_reference_not_copied", "section": "installation",
         "distribution": "private-lib", "pointer": ["project", "dependencies", 2]},
        {"reason": "backend_paths_uninspected", "section": "installation",
         "count": 1, "pointer": ["build-system", "backend-path"]},
    ]
    payload = json.dumps(document)
    assert all(value not in payload for value in ("example-token", "invalid.local", "private-repo", "uninspected-secret"))

    packages = {node["label"]: node["id"] for node in roles(document, "distribution")}
    archived = [edge for edge in document["edges"] if edge["target"] == packages["lib-api"]]
    assert len(archived) == 1 and archived[0]["metadata"]["relationship"] == "runtime_requirement"
    assert archived[0]["metadata"]["declarations"] == [
        {"literal": "Lib_API[secure]>=1.4 ; python_version >= '3.10'", "extras": ["secure"],
         "marker": 'python_version >= "3.10"', "specifier": ">=1.4", "pointer": ["project", "dependencies", 0]},
        {"literal": "lib-api<3 ; os_name == 'nt'", "extras": [], "marker": 'os_name == "nt"',
         "specifier": "<3", "pointer": ["project", "dependencies", 1]},
    ]
    groups = {node["metadata"]["name"]: node["id"] for node in roles(document, "group")}
    include, = [edge for edge in document["edges"] if edge["metadata"]["relationship"] == "includes_group"]
    assert (include["source"], include["target"]) == (groups["Test"], groups["basic-tests"])
    assert include["metadata"]["declarations"] == [
        {"literal": "basic_tests", "pointer": ["dependency-groups", "Test", 1, "include-group"]},
    ]
    assert len(roles(document, "extra")) == 1 and len(groups) == 2

    installation, development, commands = [ImportPythonProject(path, view=scope)
                                           for scope in ("installation", "development", "entry_points")]
    assert not roles(installation, "group") and not roles(development, "extra")
    assert not roles(development, "build") and roles(installation, "build")
    assert not roles(commands, "distribution") and not commands["metadata"]["source"]["observations"]
    named = {node["metadata"]["entry_point_group"]: node for node in roles(commands, "entry_point")}
    assert named["console_scripts"]["id"] != named["gui_scripts"]["id"]
    assert named["example.plugins"]["metadata"]["name"] == "GUI plugin"
    assert {node["label"] for node in roles(commands, "target")} == {"sample.cli:run", "sample.ui:run", "sample.plugin"}
    assert {edge["id"] for edge in document["edges"]} == {
        edge["id"] for page in (installation, development, commands) for edge in page["edges"]
    }
    assert len(ImportPythonProject(path, view="requirements")["edges"]) == (
        len(installation["edges"]) + len(development["edges"])
    )

    book = DiagramDocument([installation, development, commands])
    output = tmp_path / "three-views.diagram.json"
    Save(book, output)
    assert Open(output) == book
    namespace = {}
    exec(Code(book, "python"), namespace)
    assert namespace["diagram"] == book
    assert "view:" in Discover("ImportPythonProject")["ImportPythonProject"]


def test_manifest_refresh_retains_a_reviewed_color_and_updates_literal_versions(tmp_path):
    path = manifest(tmp_path)
    base = ImportPythonProject(path, view="installation")
    reviewed = Update(base, base["nodes"][0]["id"], NodeStyleParams=NodeStyleParams(border_color="#4567AB"))
    changed = _PROJECT.replace('Lib_API[secure]>=1.4', 'lib-api[secure]>=2.0').replace('version = "1.0"', 'version = "1.1"')
    incoming = ImportPythonProject(manifest(tmp_path, changed), view="installation")
    assert [edge["id"] for edge in incoming["edges"]] == [edge["id"] for edge in base["edges"]]
    result = ReconcileRevisions(base, reviewed, incoming)
    assert result["status"] == "ready"
    refreshed = result["document"]
    assert refreshed["nodes"][0]["NodeStyleParams"]["border_color"] == "#4567AB"
    assert refreshed["nodes"][0]["metadata"]["version"] == "1.1"
    assert refreshed["edges"] == incoming["edges"]
    assert refreshed["metadata"]["source"]["sha256"] == sha256(path.read_bytes()).hexdigest()


@pytest.mark.parametrize(("text", "error"), [
    ('[project]\nname = "demo"\nname = "duplicate"', "unique declarations"),
    ('[project]\ndynamic = ["name"]', "bounded single-line string"),
    ('[project]\nname = "demo"\ndynamic = ["dependencies"]\ndependencies = []', "absent from the static"),
    ('[project]\nname = "demo"\ndependencies = ["lib ?? 1"]', "valid Python dependency"),
    ('[project]\nname = "demo"\n[dependency-groups]\nX_y = []\nx-y = []', "names collide"),
    ('[project]\nname = "demo"\n[dependency-groups]\na = [{include-group = "b"}]', "target is absent"),
    ('[project]\nname = "demo"\n[dependency-groups]\na = [{include-group = "a"}]', "contain a cycle"),
    ('[project]\nname = "demo"\n[dependency-groups]\na = [{other = "b"}]', "explicit include-group"),
    ('[project]\nname = "demo"\n[project.scripts]\nmycmd = "package.module"', "module:object"),
    ('[project]\nname = "demo"\n[project.entry-points.console_scripts]\na = "mod:fn"', "dedicated script tables"),
    ('[project]\nname = "demo"\n[build-system]\nbuild-backend = "module"', "bounded TOML array"),
])
def test_malformed_and_ambiguous_sources_refuse(tmp_path, text, error):
    with pytest.raises(ValueError, match=error):
        ImportPythonProject(manifest(tmp_path, text))


def test_dynamic_and_uninspected_metadata_stay_explicit(tmp_path):
    source = manifest(tmp_path, '[project]\nname = "demo"\ndynamic = ["dependencies", "entry-points"]')
    document = ImportPythonProject(source)
    assert document["metadata"]["source"]["dynamic"] == ["dependencies", "entry-points"]
    assert len(document["nodes"]) == 1 and not document["edges"]
    with pytest.raises(ValueError, match="Choose a Python project view"):
        ImportPythonProject(source, view="plugins")
    with pytest.raises(ValueError, match="local pyproject.toml"):
        ImportPythonProject(tmp_path)


def test_cli_and_mcp_agree_with_public_manifest_view(tmp_path, capfd):
    path = manifest(tmp_path)
    expected = ImportPythonProject(path, view="entry_points")
    cli = subprocess.run([
        sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path),
        "import-python-project", "pyproject.toml", "cli.diagram.json", "--view", "entry_points",
    ], check=True, capture_output=True, text=True)
    assert json.loads(cli.stdout)["source"]["view"] == "entry_points"
    assert Open(tmp_path / "cli.diagram.json") == expected

    pytest.importorskip("mcp")
    from mcp import Client, StdioServerParameters
    from mcp.client.stdio import stdio_client

    async def verify():
        server = StdioServerParameters(command=sys.executable, args=[
            "-m", "diagramengine", "--workspace", str(tmp_path), "mcp",
        ], env=dict(os.environ))
        async with Client(stdio_client(server, errlog=sys.stderr), read_timeout_seconds=30) as client:
            tools = {item.name: item.input_schema for item in (await client.list_tools()).tools}
            op = "diagram_import_python_project"
            assert set(tools[op]["properties"]["view"]["enum"]) == {
                "all", "requirements", "installation", "development", "entry_points",
            }
            result = await client.call_tool(op, {"path": "pyproject.toml", "view": "entry_points"})
            assert not result.is_error, result.model_dump_json()
            assert result.structured_content == expected
            escaped = await client.call_tool(op, {"path": "../pyproject.toml"})
            assert escaped.is_error, escaped.model_dump_json()

    asyncio.run(verify())
    assert "Pydantic serializer warnings" not in capfd.readouterr().err
