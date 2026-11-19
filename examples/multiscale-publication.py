"""Build three traceable native graphs for multi-scale publication qualification."""
from __future__ import annotations

import argparse
import ast
from collections import defaultdict
from hashlib import sha256
import json
import math
from pathlib import Path, PurePosixPath
import re
import runpy
import subprocess
import symtable

from diagramengine import Diagram, Edge, EdgeParams, Node, NodeParams, Open, Restyle, Save


HERE = Path(__file__).resolve().parent
SOURCE = "eac926bfc5a0735595be5a0b0ac4b37b4947421d"
LOCKS = {
    "runtime": ("package-lock.json", "Browser and build packages"),
    "studio": ("studio/package-lock.json", "Desktop Studio packages"),
}
CALL_MODULES = {
    "raster_reconstruction": "Raster observations",
    "reconstruction": "Validation and reconstruction",
    "image_review": "Native comparison",
}
DEPENDENCY_FIELDS = (
    "dependencies", "devDependencies", "optionalDependencies", "peerDependencies",
)
LITERAL_IMPORT = re.compile(
    r'^\s*(?:import\s+(?:[\w$*{},\s]+?\s+from\s+)?|'
    r'export\s+[\w$*{},\s]+?\s+from\s+)["\x27]([^"\x27\r\n]+)["\x27]',
    re.MULTILINE,
)


def pin(repo, path):
    """Read a committed file, independent of the working tree and index."""
    spec = f"{SOURCE}:{path}"
    raw = subprocess.check_output(["git", "-C", str(repo), "show", spec], timeout=20)
    blob = subprocess.check_output(["git", "-C", str(repo), "rev-parse", spec], timeout=20).decode().strip()
    return raw.decode("utf-8"), {"path": path, "blob": blob, "sha256": sha256(raw).hexdigest()}


def identity(prefix, *parts):
    data = json.dumps(parts, separators=(",", ":"), ensure_ascii=True).encode()
    return f"{prefix}:{sha256(data).hexdigest()[:24]}"


def label_words(name):
    return name.strip("_").replace("_", " ").capitalize()


class Witness:
    """Native data records with modest authored geometry for the original appendix."""

    def __init__(self, key, title, metadata):
        self.key = key
        self.title = title
        self.metadata = metadata
        self.sections = {}
        self.children = defaultdict(list)
        self.records = defaultdict(list)
        self.edges = []

    def section(self, key, label, parent=None):
        self.sections[key] = label
        self.children[parent].append(key)

    def item(self, section, key, label, metadata, shape="roundrect"):
        self.records[section].append((key, label, metadata, shape))

    def connect(self, key, source, target, metadata, label=""):
        self.edges.append(Edge(key, source, target, label, metadata=metadata,
                               EdgeParams=EdgeParams(routing="orthogonal")))

    def document(self):
        nodes = []
        # Child compartments hold authored source domains. Tile placement supplies
        # the unchanged original only; generated page layout uses the engine.
        sizes = {}
        positions = {}

        def measure(section):
            child = self.children[section]
            records = self.records[section]
            count = len(records)
            columns = min(5, max(1, math.ceil(math.sqrt(count))))
            width = max(300, 48 + 245 * columns)
            height = 56 + ((count + columns - 1) // columns) * 88
            member = []
            for i, (key, label, metadata, shape) in enumerate(records):
                member.append((key, label, metadata, shape, 23 + (i % columns) * 245, 50 + (i // columns) * 88))
            nested = []
            for offset in range(0, len(child), 2):
                x, row_height = 24, 0
                for item in child[offset:offset + 2]:
                    child_width, child_height = measure(item)
                    nested.append((item, x, height))
                    x += child_width + 25
                    row_height = max(row_height, child_height)
                width = max(width, x)
                height += row_height + 22
            positions[section] = member, nested
            sizes[section] = width, max(height + 20, 150)
            return sizes[section]

        def place(section, x, y, parent=None):
            width, height = sizes[section]
            nodes.append(Node(section, self.sections[section], NodeParams=NodeParams(
                x=x, y=y, width=width, height=height, shape="group", parent=parent)))
            member, nested = positions[section]
            for key, label, metadata, shape, item_x, item_y in member:
                nodes.append(Node(key, label, NodeParams=NodeParams(
                    x=item_x, y=item_y, width=220, height=65, shape=shape, parent=section),
                    metadata=metadata))
            for child, child_x, child_y in nested:
                place(child, child_x, child_y, section)

        x = 30
        for top in self.children[None]:
            width, _ = measure(top)
            place(top, x, 30)
            x += width + 72
        return Diagram(nodes, self.edges, id=self.key, title=self.title, metadata=self.metadata)


def resolve_package(packages, package_path, dependency):
    start = PurePosixPath(package_path or ".")
    directories = (start, *start.parents)
    for directory in directories:
        if directory.name == "node_modules":
            continue
        at = str(directory / "node_modules" / dependency)
        if at in packages:
            return at
    return None


def lock_category(record):
    if record.get("optional"):
        return "Optional and platform packages"
    if record.get("dev"):
        return "Build and qualification"
    return "Runtime and workspace"


def enterprise(repo):
    extract = runpy.run_path(str(HERE / "production-module-dependencies.py"))["read_dependency_evidence"]
    internal = extract(repo, SOURCE)
    input_locks = {}
    for scope, (path, _) in LOCKS.items():
        encoded, receipt = pin(repo, path)
        parsed = json.loads(encoded)
        if parsed.get("lockfileVersion") != 3:
            raise ValueError("The witness supports the pinned npm lockfileVersion 3 only")
        input_locks[scope] = parsed["packages"], receipt

    witness = Witness("enterprise-architecture", "DiagramEngine software architecture", {
        "origin": "Pinned DiagramEngine static modules and npm lockfile package declarations",
        "source_commit": internal["commit"], "source_tree": internal["tree"],
        "locks": [receipt for _, receipt in input_locks.values()],
        "relationship_scope": [
            "Literal relative JavaScript imports and re-exports",
            "Literal package imports whose instance is resolved in an admitted lock",
            "Locked package dependency declarations",
        ],
    })
    witness.section("application", "Application modules")
    for name, label in (("js", "Browser runtime and kernel"), ("studio", "Desktop host and authoring"),
                        ("schema", "Native schema")):
        witness.section(f"app:{name}", label, "application")
    for path, record in internal["modules"].items():
        directory = path.split("/")[0] if "/" in path else "schema"
        witness.item(f"app:{directory}", identity("js", path), path.rsplit("/", 1)[-1],
                     {"path": path, **record}, "document" if directory == "schema" else "roundrect")
    for link in internal["dependencies"]:
        full_id = identity("module-import", link["source"], link["target"])
        witness.connect(full_id, identity("js", link["source"]), identity("js", link["target"]), {
            "relation": "static local import", "declarations": link["declarations"],
        })

    for scope, (packages, receipt) in input_locks.items():
        parent = f"lock:{scope}"
        witness.section(parent, LOCKS[scope][1])
        categories = ("Runtime and workspace", "Build and qualification", "Optional and platform packages")
        category_ids = {name: f"{parent}:{index + 1}" for index, name in enumerate(categories)}
        for name, section in category_ids.items():
            if any(lock_category(record) == name for record in packages.values()):
                witness.section(section, name, parent)
        unresolved = {}
        for path, record in sorted(packages.items()):
            name = record.get("name") or path.rsplit("node_modules/", 1)[-1]
            witness.item(category_ids[lock_category(record)], identity("npm", scope, path), name, {
                "workspace": scope, "lock_path": receipt["path"], "package_path": path,
                "version": record["version"], "dev": bool(record.get("dev")),
                "optional": bool(record.get("optional")), "platform_os": list(record.get("os", [])),
                "platform_cpu": list(record.get("cpu", [])),
            }, "document" if not path else "roundrect")
            by_resolved_path = defaultdict(list)
            for field in DEPENDENCY_FIELDS:
                for package, specifier in sorted(record.get(field, {}).items()):
                    target_path = resolve_package(packages, path, package)
                    if target_path is None:
                        target = unresolved.setdefault(package, identity("npm-unresolved", scope, package))
                    else:
                        target = identity("npm", scope, target_path)
                    by_resolved_path[target].append({
                        "kind": field, "package": package, "specifier": specifier, "resolved_path": target_path,
                    })
            for target, declarations in by_resolved_path.items():
                witness.connect(identity("npm-link", scope, path, target), identity("npm", scope, path), target,
                                {"relation": "npm lock declaration", "declarations": declarations})
        if unresolved:
            section = f"{parent}:unresolved"
            witness.section(section, "Declarations without a locked instance", parent)
            for package, key in sorted(unresolved.items()):
                witness.item(section, key, package, {"workspace": scope, "declared_only": True}, "note")

    for path in internal["modules"]:
        if path.endswith(".json"):
            continue
        source, _ = pin(repo, path)
        by_package = defaultdict(list)
        for match in LITERAL_IMPORT.finditer(source):
            specifier = match[1]
            if specifier.startswith((".", "node:")):
                continue
            parts = specifier.split("/")
            package = "/".join(parts[:2]) if specifier.startswith("@") else parts[0]
            scopes = ("studio", "runtime") if path.startswith("studio/") else ("runtime",)
            for scope in scopes:
                packages, _ = input_locks[scope]
                resolved = resolve_package(packages, "", package)
                if resolved is not None:
                    by_package[(scope, resolved)].append({
                        "line": source.count("\n", 0, match.start(1)) + 1,
                        "specifier": specifier, "package": package,
                    })
                    break
        for (scope, resolved), declarations in by_package.items():
            witness.connect(identity("package-import", path, scope, resolved), identity("js", path),
                            identity("npm", scope, resolved), {
                                "relation": "static import resolved by the relevant lock",
                                "declarations": declarations,
                            })
    return witness.document()


def direct_calls(function):
    """Walk a top-level function body while avoiding nested lexical scopes."""
    pending = list(reversed(function.body))
    while pending:
        item = pending.pop()
        if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda,
                             ast.ListComp, ast.DictComp, ast.SetComp, ast.GeneratorExp)):
            continue
        if isinstance(item, ast.Call) and isinstance(item.func, ast.Name):
            yield item
        pending.extend(reversed(list(ast.iter_child_nodes(item))))


def computational(repo):
    receipts, modules, scopes = {}, {}, {}
    for name in CALL_MODULES:
        source, receipts[name] = pin(repo, f"python/diagramengine/{name}.py")
        modules[name] = ast.parse(source)
        scopes[name] = symtable.symtable(source, receipts[name]["path"], "exec")
    definitions = {
        name: {fn.name: fn for fn in module.body if isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef))}
        for name, module in modules.items()
    }
    witness = Witness("computational-reconstruction", "Native reconstruction computation", {
        "origin": "Static direct calls in actual reconstruction source",
        "source_commit": SOURCE, "files": list(receipts.values()),
        "relationship_scope": "Qualified unshadowed direct calls between three admitted modules",
        "execution": "No image processing, scientific estimation or source execution",
    })
    for name, title in CALL_MODULES.items():
        witness.section(f"py:{name}", title)
        witness.section(f"py:{name}:entry", "Public operations", f"py:{name}")
        witness.section(f"py:{name}:internal", "Internal operations", f"py:{name}")
        imported = {}
        for row in modules[name].body:
            if isinstance(row, ast.ImportFrom) and row.level == 1 and row.module in definitions:
                imported.update({alias.asname or alias.name: (row.module, alias.name) for alias in row.names
                                 if alias.name in definitions[row.module]})
        admitted = imported | {fn: (name, fn) for fn in definitions[name]}
        for function, declaration in definitions[name].items():
            section = "internal" if function.startswith("_") else "entry"
            key = identity("python", name, function)
            witness.item(f"py:{name}:{section}", key, label_words(function), {
                **receipts[name], "symbol": function, "line": declaration.lineno,
                "kind": "local function declaration",
            }, "roundrect" if function.startswith("_") else "document")
            scope, = [t for t in scopes[name].get_children()
                      if t.get_name() == function and t.get_lineno() == declaration.lineno]
            declarations = defaultdict(list)
            for call in direct_calls(declaration):
                target = call.func.id
                if target in admitted and scope.lookup(target).is_global():
                    declarations[admitted[target]].append(call.lineno)
            for (target_module, target_function), lines in declarations.items():
                witness.connect(identity("call", name, function, target_module, target_function), key,
                                identity("python", target_module, target_function), {
                                    "relation": "qualified static direct call",
                                    "caller_path": receipts[name]["path"], "declaration_lines": sorted(lines),
                                    "target_symbol": target_function,
                                })
    return witness.document()


OPERATIONS = {
    "Intake and policy": {
        "Request admission": {
            "receive": "Receive change request", "normalize": "Normalize supplied request",
            "owner": "Confirm accountable owner", "scope": "Record affected systems",
            "triage": "Classify release path", "request-more": "Request clarification",
        },
        "Policy assessment": {
            "standard": "Check standard policy", "major": "Start major-change review",
            "emergency": "Request emergency authorization", "risk": "Record impact assessment",
            "policy": "Decide policy admissibility", "policy-hold": "Hold unapproved change",
        },
    },
    "Readiness and authorization": {
        "Evidence readiness": {
            "baseline": "Freeze source baseline", "test": "Run maintained tests",
            "rollback": "Exercise rollback plan", "security": "Review security evidence",
            "evidence": "Review readiness evidence", "rework": "Return deficient evidence",
        },
        "Release authorization": {
            "capacity": "Confirm operating capacity", "calendar": "Confirm change window",
            "support": "Confirm responder coverage", "sign": "Record authorization",
            "schedule": "Schedule approved rollout", "defer": "Defer to a later window",
        },
    },
    "Controlled execution": {
        "Artifact release": {
            "package": "Build immutable artifact", "verify": "Verify artifact identity",
            "promote": "Promote release candidate", "announce": "Notify release channels",
            "cancel": "Abort artifact promotion", "rollout-plan": "Finalize deployment plan",
        },
        "Deployment control": {
            "canary": "Start canary deployment", "sample": "Collect prepared measures",
            "judge": "Review canary decision", "expand": "Expand rollout",
            "switch": "Activate production artifact", "revert": "Restore prior artifact",
        },
    },
    "Assurance and closure": {
        "Service assurance": {
            "watch": "Monitor first use", "signal": "Review outcome signal",
            "route": "Decide incident escalation", "incident": "Open incident record",
            "restore": "Confirm service recovery", "stable": "Confirm stable operations",
        },
        "Evidence closure": {
            "users": "Notify service owners", "artifact": "Record promoted version",
            "review": "Review release outcome", "follow-up": "Capture follow-up work",
            "archive": "Seal release evidence", "close": "Close release record",
        },
    },
    "Shared services": {
        "Control services": {
            "directory": "Service ownership directory", "inventory": "System inventory",
            "registry": "Artifact registry", "change-calendar": "Change calendar",
            "audit": "Accountable audit ledger", "approval": "Authorization service",
        },
        "Operational services": {
            "ci": "Maintained CI service", "telemetry": "Telemetry collector",
            "notifier": "Release notification service", "response": "Incident response desk",
            "support-roster": "On-call roster", "catalog": "Release catalog",
        },
    },
}
# Literal scenario requirements. Arrows mean predecessor/supplied relationship
# for this prepared example. Shared-service edges have the distinct kind below.
CONTROL_ROUTES = (
    "receive normalize owner scope triage",
    "owner request-more normalize",
    "triage standard risk policy",
    "triage major risk policy",
    "triage emergency policy",
    "policy policy-hold",
    "policy baseline test evidence",
    "baseline rollback evidence",
    "baseline security evidence",
    "evidence rework baseline",
    "evidence capacity calendar support sign",
    "calendar defer calendar",
    "sign schedule package verify promote rollout-plan canary sample judge",
    "verify cancel",
    "promote announce",
    "judge expand switch watch signal route",
    "judge revert watch",
    "route incident restore stable",
    "route stable",
    "stable users artifact review",
    "review follow-up archive close",
    "review archive",
)
SERVICE_LINKS = (
    ("owner", "directory"), ("scope", "inventory"), ("risk", "inventory"),
    ("emergency", "approval"), ("sign", "approval"), ("sign", "audit"),
    ("calendar", "change-calendar"), ("schedule", "change-calendar"),
    ("support", "support-roster"), ("test", "ci"), ("package", "ci"),
    ("promote", "registry"), ("revert", "registry"), ("announce", "notifier"),
    ("users", "notifier"), ("sample", "telemetry"), ("watch", "telemetry"),
    ("incident", "response"), ("artifact", "catalog"), ("archive", "audit"),
)


def operational(_repo):
    witness = Witness("release-operations", "Controlled release operations", {
        "origin": "Prepared release operations scenario",
        "relationship_scope": "Explicit handoffs and shared-service uses",
        "qualification_only": True,
    })
    # Native typed IDs and exact finite values are intentional witnesses.
    def typed(value):
        return {"receive": 1, "directory": "1"}.get(value, value)

    for top_num, (top, sections) in enumerate(OPERATIONS.items(), start=1):
        group = f"operations:{top_num}"
        witness.section(group, top)
        for section_num, (label, members) in enumerate(sections.items(), start=1):
            section = f"{group}:{section_num}"
            witness.section(section, label, group)
            for name, caption in members.items():
                record = {"prepared_step": name}
                if name in ("receive", "directory"):
                    record["exact_values"] = [-0.0, 1.0000000000000002]
                shape = "document" if top == "Shared services" else "roundrect"
                if name in ("triage", "policy", "judge", "route"):
                    shape = "diamond"
                witness.item(section, typed(name), caption, record, shape)
    derived = {}
    for route in CONTROL_ROUTES:
        names = route.split()
        for source, target in zip(names, names[1:]):
            derived.setdefault((source, target), []).append(route)
    for (source, target), routes in derived.items():
        witness.connect(identity("handoff", source, target), typed(source), typed(target), {
            "relation": "explicit handoff", "prepared_routes": routes,
        })
    for source, target in SERVICE_LINKS:
        witness.connect(identity("service", source, target), typed(source), typed(target), {
            "relation": "explicit service use",
        }, "uses")
    return witness.document()


FIXTURES = {
    "enterprise": enterprise, "computation": computational, "operations": operational,
}


def generate(output, repo, fixture_names):
    output.mkdir(parents=True, exist_ok=True)
    day, night = runpy.run_path(str(HERE / "design-system.py"))["designs"]()
    receipts = []
    for name in fixture_names:
        native = FIXTURES[name](repo)
        target = output / name
        target.mkdir()
        leaf_count = sum(node["NodeParams"]["shape"] != "group" for node in native["nodes"])
        record = {
            "fixture": name, "title": native["title"], "source": native["metadata"],
            "native_nodes": len(native["nodes"]), "objects": leaf_count, "relationships": len(native["edges"]),
            "files": {},
        }
        for design_name, doc in (("source", native), ("executive", Restyle(native, day)),
                                 ("technical", Restyle(native, night))):
            path = target / f"{design_name}.diagram.json"
            Save(doc, path)
            if Open(path) != doc:
                raise ValueError(f"Native Save/Open mismatch: {path}")
            record["files"][path.name] = sha256(path.read_bytes()).hexdigest()
        receipts.append(record)
    (output / "receipts.json").write_text(json.dumps(receipts, indent=2) + "\n", encoding="utf-8")
    return receipts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--repo", type=Path, default=HERE.parent)
    parser.add_argument("--fixture", choices=FIXTURES, action="append")
    args = parser.parse_args()
    print(json.dumps(generate(args.output, args.repo, args.fixture or list(FIXTURES)), indent=2))
