'''Render the maintained DiagramEngine JavaScript module graph as a native diagram.'''
from __future__ import annotations

import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess

from diagramengine import Diagram, Edge, EdgeParams, EdgeStyleParams, LayoutParams, Node, NodeParams, NodeStyleParams, Save, ThemeParams


SOURCE_COMMIT = "71ff4c364f2b14d5c9763f18fbfb285e4e4d3593"
ENTRY_MODULES = (
    "js/kernel.js",
    "js/runtime.jsx",
    "studio/cli.mjs",
    "studio/diagram-host.js",
    "studio/main.mjs",
    "studio/renderer.js",
)
# These declarations are the syntax used by the pinned production modules.
# Dynamic imports, CSS, package imports, and CommonJS are outside this graph.
STATIC_MODULE = re.compile(
    r'^[ \t]*(?:import[ \t]+(?:[\w$*{},\s]+?[ \t]+from[ \t]+)?'
    r'|export[ \t]+[\w$*{},\s]+?[ \t]+from[ \t]+)["\x27](\.[^"\x27\r\n]+)["\x27]',
    re.MULTILINE,
)


def _git(repo: Path, *args: str) -> bytes:
    return subprocess.check_output(["git", "-C", str(repo), *args], timeout=20)


def read_dependency_evidence(repo: Path, revision: str = SOURCE_COMMIT) -> dict:
    '''Extract literal local module declarations from committed Git objects.'''
    commit = _git(repo, "rev-parse", "--verify", "--end-of-options", f"{revision}^{{commit}}").decode().strip()
    tree = _git(repo, "rev-parse", f"{commit}^{{tree}}").decode().strip()
    entries = _git(repo, "ls-tree", "-rz", commit, "--", "js", "studio", "schema.json").decode().split("\0")
    blobs = {entry.split("\t", 1)[1]: entry.split()[2] for entry in entries if entry}
    sources = {}
    dependencies = defaultdict(list)
    pending = list(reversed(ENTRY_MODULES))
    while pending:
        path = pending.pop()
        if path in sources:
            continue
        if path not in blobs:
            raise ValueError(f"Missing production module at {commit}: {path}")
        blob = _git(repo, "cat-file", "blob", blobs[path])
        sources[path] = {"git_blob": blobs[path], "sha256": sha256(blob).hexdigest()}
        if path.endswith(".json"):
            continue
        text = blob.decode("utf-8")
        for item in STATIC_MODULE.finditer(text):
            specifier = item.group(1)
            base = posixpath.normpath(posixpath.join(posixpath.dirname(path), specifier))
            candidates = [base, *(base + extension for extension in (".js", ".jsx", ".mjs", ".json"))]
            matches = [candidate for candidate in candidates if candidate in blobs]
            if len(matches) != 1:
                raise ValueError(f"Found {len(matches)} committed matches for import {specifier!r} in {path}")
            target = matches[0]
            dependencies[path, target].append({"line": text.count("\n", 0, item.start()) + 1, "specifier": specifier})
            pending.append(target)
    return {
        "schema": "diagramengine_module_dependencies_v1",
        "repository": "AdrianAntico/DiagramEngine",
        "commit": commit,
        "tree": tree,
        "entry_modules": list(ENTRY_MODULES),
        "modules": dict(sorted(sources.items())),
        "dependencies": [
            {"source": source, "target": target, "declarations": evidence}
            for (source, target), evidence in sorted(dependencies.items())
        ],
    }


def _module_id(path: str) -> str:
    return "module:" + path.replace("/", ":")


def _diagram(evidence: dict) -> dict:
    paths = evidence["modules"]
    entries = set(evidence["entry_modules"])
    module_style = NodeStyleParams(fill="#ffffff", color="#243848", border_color="#839bad", font_size=16, shadow=False)
    entry_style = NodeStyleParams(fill="#eaf3fa", color="#1a4665", border_color="#4b82a8", font_size=16, shadow=False)
    group_style = NodeStyleParams(fill="#f0f4f8", color="#243848", border_color="#b0bfcb", font_size=20, shadow=False)
    group_sizes = []
    children = []
    groups = []
    x = 36
    for directory, columns in (("js", 3), ("studio", 2)):
        members = [path for path in paths if path.startswith(directory + "/")]
        width = 66 + columns * 268
        height = 79 + ((len(members) + columns - 1) // columns) * 93
        parent = "dir:" + directory
        groups.append(Node(parent, directory + "/", NodeParams=NodeParams(
            x=x, y=125, width=width, height=height, shape="group", parent="repo"), NodeStyleParams=group_style,
            metadata={"source_directory": directory}))
        for index, path in enumerate(members):
            row, column = divmod(index, columns)
            children.append(Node(_module_id(path), PurePosixPath(path).name, NodeParams=NodeParams(
                x=28 + column * 268, y=62 + row * 93, width=230, height=56, parent=parent),
                NodeStyleParams=entry_style if path in entries else module_style,
                metadata={"source_path": path, **paths[path], "entry_module": path in entries}))
        group_sizes.append(height)
        x += width + 44
    root_files = [path for path in paths if "/" not in path]
    for index, path in enumerate(root_files):
        children.append(Node(_module_id(path), path, NodeParams=NodeParams(
            x=36 + index * 268, y=58, width=230, height=52, shape="document", parent="repo"),
            NodeStyleParams=entry_style, metadata={"source_path": path, **paths[path], "entry_module": path in entries}))
    outer = Node("repo", "DiagramEngine source repository", NodeParams=NodeParams(
        x=0, y=0, width=x - 8, height=161 + max(group_sizes), shape="group"),
        NodeStyleParams=NodeStyleParams(fill="#f8fafc", color="#243848", border_color="#8ca2b4", font_size=22, shadow=False))
    edges = []
    for link in evidence["dependencies"]:
        source, target = link["source"], link["target"]
        crosses = posixpath.dirname(source) != posixpath.dirname(target)
        edges.append(Edge("import:" + source.replace("/", ":") + ":" + target.replace("/", ":"),
                          _module_id(source), _module_id(target),
                          EdgeParams=EdgeParams(direction="directed", routing="orthogonal", arrow_size=6),
                          EdgeStyleParams=EdgeStyleParams(
                              color="#2d6a8c" if crosses else "#607f96", width=1.4, opacity=0.76),
                          metadata={"kind": "literal-static-module-import", **link}))
    return Diagram([outer, *groups, *children], edges, id="diagramengine-module-dependencies",
                   title="DiagramEngine module dependencies", ThemeParams=ThemeParams(mode="minimal-technical"),
                   LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=36, rank_gap=82,
                                             snap=False, padding=28, header=44),
                   metadata={"source_commit": evidence["commit"], "source_tree": evidence["tree"],
                             "arrow_meaning": "The source module imports or re-exports the target module."})


def build_dependency_diagram(repo: Path, revision: str = SOURCE_COMMIT) -> dict:
    '''Build native shapes and connectors using installed DiagramEngine.'''
    return _diagram(read_dependency_evidence(repo, revision))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--revision", default=SOURCE_COMMIT)
    parser.add_argument("--output", type=Path, required=True, help="Native DiagramEngine JSON output")
    parser.add_argument("--receipt", type=Path, help="Git-blob and exact declaration provenance")
    arguments = parser.parse_args()
    evidence = read_dependency_evidence(arguments.repo, arguments.revision)
    Save(_diagram(evidence), arguments.output)
    if arguments.receipt is not None:
        arguments.receipt.write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print(f"{len(evidence['modules'])} modules, {len(evidence['dependencies'])} directed dependencies")


if __name__ == "__main__":
    main()
