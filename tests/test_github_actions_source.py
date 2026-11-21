"""Static workflow intake and exact native, CLI, and Studio refresh boundaries."""

from hashlib import sha256
import json
import subprocess
import sys

import pytest

from diagramengine import Code, ComposePublication, Discover, ImportGitHubWorkflow, Open, Save
from diagramengine._source_open import _main as studio_source
from diagramengine.github_actions_source import _require_compatible_actions
from diagramengine.source_workflow import _provenance, _read_source


def workflow(path, text):
    pytest.importorskip("yaml")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode("utf-8"))
    return path


def jobs(doc):
    return {node["metadata"]["job"]: node for node in doc["nodes"]
            if node["metadata"]["kind"] == "github-actions-job"}


def test_literal_dependencies_and_opaque_calls_from_a_selected_workflow(tmp_path):
    path = workflow(tmp_path / ".github/workflows/ci.yaml", """name: Release readiness
on:
  push:
    branches: [review-branch-visible-only-in-source]
  pull_request:
jobs:
  verify:
    name: Verify package
    runs-on: [self-hosted, '${{ matrix.platform }}']
    steps:
      - run: never-copy-this-command
  package:
    needs: verify
    uses: ./.github/workflows/package.yml
    with:
      token: never-copy-this-input
  publish:
    needs: [verify, package]
    uses: owner/repo/.github/workflows/publish.yaml@v1.8
    if: ${{ always() }}
    secrets: inherit
  optional:
    runs-on: ubuntu-latest
""")
    kind, result = _read_source(path, "auto", ["publish"])
    assert kind == "github-actions"
    assert "ImportGitHubWorkflow" in Discover()
    assert result["title"] == "Release readiness"
    assert set(jobs(result)) == {"verify", "package", "publish"}
    dependency_edges = [edge for edge in result["edges"] if edge["metadata"]["kind"].endswith("needs")]
    assert {(edge["metadata"]["from_job"], edge["metadata"]["to_job"], edge["metadata"]["pointer"])
            for edge in dependency_edges} == {
        ("verify", "package", "/jobs/package/needs"),
        ("verify", "publish", "/jobs/publish/needs/0"),
        ("package", "publish", "/jobs/publish/needs/1"),
    }
    by_job = jobs(result)
    for edge in dependency_edges:
        assert edge["source"] == by_job[edge["metadata"]["from_job"]]["id"]
        assert edge["target"] == by_job[edge["metadata"]["to_job"]]["id"]
    calls = [edge for edge in result["edges"] if edge["metadata"]["kind"].endswith("call")]
    assert {edge["metadata"]["uses"] for edge in calls} == {
        "./.github/workflows/package.yml", "owner/repo/.github/workflows/publish.yaml@v1.8",
    }
    assert by_job["verify"]["metadata"]["runners"] == {"labels": ["self-hosted"], "dynamic": True}
    assert by_job["publish"]["metadata"]["conditional"]
    opaque = [node for node in result["nodes"] if node["metadata"].get("opaque")]
    assert {node["id"] for node in opaque} == {edge["target"] for edge in calls}
    source = result["metadata"]["source"]
    assert source["events"] == ["pull_request", "push"]
    assert source["declared_jobs"] == 4
    assert source["selected_jobs"] == ["publish"]
    assert source["sha256"] == sha256(path.read_bytes()).hexdigest()
    assert _provenance(result, kind) == {
        "kind": "github-actions-workflow", "sha256": source["sha256"], "authority": "parsed",
    }
    raw = json.dumps(result)
    for value in ("never-copy-this-command", "never-copy-this-input", "review-branch-visible-only-in-source",
                  "matrix.platform", "always()"):
        assert value not in raw
    scope = {}
    exec(Code(result, mode="complete"), scope)
    assert Open(scope["diagram"]) == result


def test_stable_identity_and_source_bound_studio_refresh(tmp_path):
    first = workflow(tmp_path / "first/.github/workflows/release.yml", """name: Prepare release
on: push
jobs:
  lint: &check {runs-on: ubuntu-latest}
  verify: *check
  publish: {needs: [lint, verify], uses: owner/repo/.github/workflows/deploy.yml@v1}
""")
    second = workflow(tmp_path / "next/.github/workflows/release.yml", """name: Ship release
on: [push, workflow_dispatch]
jobs:
  publish: {needs: [lint, verify], uses: owner/repo/.github/workflows/deploy.yml@v2}
  verify: {runs-on: windows-latest}
  lint: {runs-on: ubuntu-latest}
  docs: {runs-on: ubuntu-latest}
""")
    before = ImportGitHubWorkflow(first, ["publish"])
    after = ImportGitHubWorkflow(second, ["publish"])
    _require_compatible_actions(before, after)
    assert before["id"] == after["id"]
    assert before["metadata"]["source"]["sha256"] != after["metadata"]["source"]["sha256"]
    assert set(jobs(before)) == set(jobs(after)) == {"lint", "verify", "publish"}
    assert [node["id"] for node in before["nodes"]] == [node["id"] for node in after["nodes"]]
    assert [edge["id"] for edge in before["edges"]] == [edge["id"] for edge in after["edges"]]
    assert {edge["metadata"].get("ref") for edge in after["edges"]} == {None, "v2"}
    before_file = tmp_path / "before.diagram.json"
    Save(before, before_file)
    result = tmp_path / "result"
    result.mkdir()
    studio_source(second, result, "read", before_file)
    assert Open(result / "source.diagram.json") == after
    with pytest.raises(ValueError, match="same GitHub Actions workflow filename and job selection"):
        _require_compatible_actions(before, ImportGitHubWorkflow(second))

    other = workflow(tmp_path / "other/.github/workflows/release.yml", """on: push
jobs:
  check: {runs-on: ubuntu-latest}
""")
    with pytest.raises(ValueError, match="No shared GitHub Actions job"):
        _require_compatible_actions(ImportGitHubWorkflow(first), ImportGitHubWorkflow(other))


@pytest.mark.parametrize(("body", "diagnostic"), [
    ("accept: {needs: ghost}", "undeclared job"),
    ("verify: {needs: publish}\n  publish: {needs: verify}", "prerequisites contain a cycle"),
    ("verify: {}\n  publish: {needs: [verify, verify]}", "repeats a prerequisite"),
    ("verify: {}\n  verify: {}", "duplicate mapping keys"),
    ("call: {uses: https://example.org/deploy.yml}", "literal GitHub Actions reusable workflow location"),
    ("call: {uses: ./.github/workflows/deploy.yml, steps: []}", "mixes a reusable call"),
    ("verify: &runner {runs-on: ubuntu-latest}\n  test: {<<: *runner}", "does not support YAML merge keys"),
    ("1-job: {runs-on: windows-latest}", "literal GitHub Actions job identities"),
])
def test_refuses_unsupported_or_ambiguous_dependencies(tmp_path, body, diagnostic):
    path = workflow(tmp_path / "github-actions.yml", f"on: push\njobs:\n  {body}\n")
    with pytest.raises(ValueError, match=diagnostic):
        ImportGitHubWorkflow(path)


def test_cli_outputs_compact_exact_native_handoff(tmp_path):
    path = workflow(tmp_path / "ci.yml", "on: push\njobs:\n  verify: {runs-on: windows-latest}\n  publish: {needs: verify}\n")
    cmd = [sys.executable, "-m", "diagramengine", "--workspace", str(tmp_path),
           "import-github-workflow", path.name, "jobs.diagram.json", "--job", "publish"]
    result = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=30)
    receipt = json.loads(result.stdout)
    assert receipt["jobs"] == 2 and receipt["connections"] == 1
    assert len(result.stdout) < 500
    assert receipt["source"]["sha256"] == sha256(path.read_bytes()).hexdigest()
    expected = ImportGitHubWorkflow(path, ["publish"])
    assert Open(tmp_path / "jobs.diagram.json") == expected
    book = ComposePublication(expected)
    assert Open(book)["pages"][-1] == expected
    before = path.read_bytes()
    collision = subprocess.run([*cmd[:-3], path.name, "--job", "publish"], capture_output=True, text=True, timeout=30)
    assert collision.returncode and "separate from the workflow input" in collision.stderr
    assert path.read_bytes() == before
