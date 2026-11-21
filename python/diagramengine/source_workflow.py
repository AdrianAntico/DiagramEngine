"""Publish a local technical source through the existing native review pipeline."""

from contextlib import ExitStack
from pathlib import Path
import re
from shutil import copyfileobj
from tempfile import TemporaryDirectory
from typing import Literal, get_args

from . import (
    Export, ImportCompose, ImportGitHubWorkflow, ImportGoModule, ImportKubernetes, ImportNpmLock, ImportOpenAPI,
    ImportPythonProject, ImportSQLiteSchema, Open, PublicationParams, Save,
    SelectSourcePublication, SourceDeliveryParams, _fail,
)
from ._source_delivery_bridge import _delivery_response
from .github_actions_source import _looks_like_workflow, _require_compatible_actions
from .kubernetes_source import _require_compatible_kubernetes
from .multiscale import _write_publication_review
from .preview import _json_bytes, _mkdir
from ._publication_vectors import export_publication_vectors
from .source_delivery import _DEFAULT_DELIVERY, _SourceRefreshConflict, _settings

SourceKind = Literal["auto", "native", "compose", "go", "npm", "python-project", "sqlite", "openapi", "kubernetes",
                     "github-actions"]
_NAMED_SOURCES = {
    "compose.yaml": "compose", "compose.yml": "compose", "compose.json": "compose",
    "docker-compose.yaml": "compose", "docker-compose.yml": "compose", "docker-compose.json": "compose",
    "go.mod": "go", "go.work": "go", "package-lock.json": "npm", "npm-shrinkwrap.json": "npm",
    "pyproject.toml": "python-project", "openapi.json": "openapi",
    "kubernetes.yaml": "kubernetes", "kubernetes.yml": "kubernetes", "kubernetes.json": "kubernetes",
    "kubernetes-manifests.yaml": "kubernetes", "kubernetes-manifests.yml": "kubernetes",
}
_ADAPTERS = {
    "compose": (ImportCompose, "services"), "go": (ImportGoModule, "members"),
    "npm": (ImportNpmLock, "package_paths"), "python-project": (ImportPythonProject, None),
    "sqlite": (ImportSQLiteSchema, "tables"), "openapi": (ImportOpenAPI, "operations"),
    "kubernetes": (ImportKubernetes, "namespaces"),
    "github-actions": (ImportGitHubWorkflow, "jobs"),
}


def _read_source(path, kind, selection):
    if kind not in get_args(SourceKind):
        _fail("Choose a supported source_kind")
    if not path.is_file():
        _fail("Choose one existing local source file")
    if kind == "auto":
        name = path.name.lower()
        kind = _NAMED_SOURCES.get(name)
        if _looks_like_workflow(path):
            kind = "github-actions"
        if name.endswith(".diagram.json"):
            kind = "native"
        if path.suffix.lower() in (".sqlite", ".sqlite3", ".db"):
            kind = "sqlite"
        if kind is None:
            _fail("Set source_kind for this filename, or supply an editable .diagram.json source")
    if selection is not None and (
            not isinstance(selection, (list, tuple)) or not selection or
            any(not isinstance(item, str) or not item for item in selection)):
        _fail("Supply a nonempty selection of exact source names")
    if kind == "native":
        if selection is not None:
            _fail("Select the scope before saving a native source diagram")
        return kind, Open(path)
    importer, selector = _ADAPTERS[kind]
    if kind == "openapi" and selection is None:
        _fail("Choose OpenAPI operation IDs with selection")
    if selector is None and selection is not None:
        _fail("Select the Python project view through ImportPythonProject before publication")
    return kind, importer(path, **({selector: selection} if selection is not None else {}))


def _provenance(ingested, kind):
    metadata = ingested["metadata"]
    declared = metadata.get("source")
    result = {"kind": kind, "sha256": None, "authority": "supplied" if kind == "native" else "parsed"}

    def digest(value):
        return value.lower() if isinstance(value, str) and re.fullmatch(r"[0-9a-fA-F]{64}", value) else None

    if isinstance(declared, dict):
        for label in (declared.get("kind"), declared.get("format")):
            if isinstance(label, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}", label):
                result["kind"] = label
                break
        result["sha256"] = digest(declared.get("sha256"))
        return result
    go = metadata.get("go_source")
    if isinstance(go, dict) and isinstance(go.get("source_sha256"), dict) and isinstance(go.get("input"), str):
        digests = go["source_sha256"]
        return {**result, "kind": "go-source", "sha256": digest(digests.get(go["input"])),
                "sourceFiles": len(digests)}
    npm = metadata.get("npm_lock_source")
    if isinstance(npm, dict):
        return {**result, "kind": "npm-lock", "sha256": digest(npm.get("sha256"))}
    return result


def _checked_prior(previous, source, label, check):
    book = Open(previous)
    if book["format"] != "DiagramEngineDocument" or not book["pages"]:
        _fail(f"Refresh {label} from its earlier editable publication")
    check(book["pages"][-1], source)
    return book


def _kubernetes_prior(previous, source):
    return _checked_prior(previous, source, "Kubernetes", _require_compatible_kubernetes)


def _deliver(stage, destination):
    # Reserve the directory only after render and export succeed. Own individual
    # files exclusively so a racing writer can neither be overwritten nor removed.
    with ExitStack() as rollback:
        _mkdir(destination, rollback)
        for entry in sorted(stage.rglob("*"), key=lambda entry: (
                entry.name == "delivery.json", len(entry.relative_to(stage).parts), entry.name)):
            target = destination / entry.relative_to(stage)
            if entry.is_dir():
                _mkdir(target, rollback)
                continue
            with entry.open("rb") as source, target.open("xb") as output:
                rollback.callback(target.unlink)
                copyfileobj(source, output)
        rollback.pop_all()


def _conflict_delivery(stage, source, previous, proposal, provenance, bundle, node):
    conflict = proposal["conflict"]
    pending = proposal.get("conflicts", [conflict])
    files = {"incoming": "incoming.diagram.json", "review": "review.json", "reader": "review.html",
             "receipt": "delivery.json"}
    choices = []
    prior = bundle["decisions"]
    note = None
    if len(prior) >= 32:
        note = "This refresh exceeds 32 decisions. Review a smaller set of changes."
    elif conflict["reason"] == "stale_decision":
        note = "Run without the prior decisions to review the current conflicts."
    for choice in () if note else conflict.get("choices", ()):
        path, label = {
            "source": ("use-incoming.json", "Use incoming source"),
            "visual": ("keep-reviewed.json", "Keep reviewed edit"),
        }[choice]
        (stage / path).write_bytes(_json_bytes({**bundle, "decisions": [
            *prior, *({"choice": choice, "conflict": item} for item in pending),
        ]}))
        choices.append({"choice": choice, "label": label, "path": path})
    Save(source, stage / files["incoming"])
    (stage / files["review"]).write_bytes(_json_bytes(proposal))
    _write_publication_review(previous, proposal, stage / files["reader"], decision_files=choices,
                              choice_bundle=bundle, choice_note=note, node=node)
    return {"format": "DiagramEngineSourcePublication", "version": 1, "status": "conflict",
            "artifacts": files, "source": provenance,
            "conflict": {"reason": conflict["reason"], "count": len(pending), "choices": choices,
                         "note": note, "reconciliationReceipt": proposal["reviewReceipt"]}}


def PublishSource(
    source: str | Path,
    output: str | Path,
    PublicationParams: PublicationParams | None = None,
    SourceDeliveryParams: SourceDeliveryParams | None = None,
    *,
    source_kind: SourceKind = "auto",
    selection: list[str] | tuple[str, ...] | None = None,
    previous: str | Path | None = None,
    reviewed: str | Path | None = None,
    decisions: dict | list[dict] | tuple[dict, ...] | None = None,
    powerpoint: bool = False,
    vector: bool = False,
    code: bool = False,
    evidence: bool = False,
    channel: Literal["chrome", "msedge"] | None = None,
    node: str = "node",
    timeout: float = 120,
) -> dict:
    """Publish one local source to a new directory with a concise review receipt.

    Auto detection recognizes conventional filenames. For other names set
    source_kind explicitly. selection limits Compose services, Go workspace members,
    npm package paths, SQLite tables, OpenAPI operation IDs, Kubernetes namespaces or GitHub Actions
    jobs and their prerequisites. Other importers
    and customized adapter settings can produce a native source with Save.

    A ready delivery saves the editable book, linked HTML reader, full rendered
    review and a delivery receipt. Optional PowerPoint, vector PDF and SVG pages,
    and code export the same native book. Pass the previous editable book to
    retain its accepted architecture and eligible reviewed edits. A refresh
    saves a browser review of the changed pages in the delivered edition.
    Supply a separately edited source diagram as
    reviewed. Conflicts return status="conflict" with a standalone review and
    native choice files when a resolution is supported. Resolve eligible competing
    fields together in the browser review. Pass a decoded choice file as decisions
    and use a new output directory to resume.
    """
    if any(type(value) is not bool for value in (powerpoint, vector, code, evidence)):
        _fail("powerpoint, vector, code and evidence must be boolean")
    destination = Path(output)
    if destination.exists() or destination.is_symlink() or not destination.parent.is_dir():
        _fail("Choose a new delivery directory under an existing parent")
    kind, native = _read_source(Path(source), source_kind, selection)
    if native["format"] != "DiagramEngine":
        _fail("Supply a single native source diagram, rather than an existing book")
    if kind == "kubernetes" and previous is not None:
        previous = _kubernetes_prior(previous, native)
    if kind == "github-actions" and previous is not None:
        previous = _checked_prior(previous, native, "GitHub Actions", _require_compatible_actions)
    provenance = {"id": native["id"], "title": native["title"][:180], **_provenance(native, kind)}
    with TemporaryDirectory(prefix=".diagramengine-source-", dir=destination.parent) as temporary:
        stage = Path(temporary)
        try:
            selected = SelectSourcePublication(
                native, PublicationParams, SourceDeliveryParams, previous,
                reviewed=reviewed, decisions=decisions, channel=channel,
                evidence=stage / "rendered" if evidence else None, node=node, timeout=timeout,
            )
        except _SourceRefreshConflict as error:
            receipt = _conflict_delivery(stage, native, error.previous, error.proposal, provenance, error.choices, node)
        else:
            receipt = _publish_selected(stage, selected, provenance, powerpoint, code, evidence)
            if previous is not None:
                review = selected["review"]
                proposal = {**review["refresh"], "publication": selected["publication"]}
                review_path = "refresh-review.html"
                _write_publication_review(previous, proposal, stage / review_path, render_review=review,
                                          node=node, timeout=timeout)
                receipt["artifacts"]["refreshReview"] = review_path
            if vector:
                browser_channel, _ = _settings(_DEFAULT_DELIVERY if SourceDeliveryParams is None else SourceDeliveryParams, channel, None, timeout)
                reader = stage / receipt["artifacts"]["reader"]
                export_publication_vectors(selected["publication"], reader.read_text("utf-8"),
                                           stage, selected["review"]["frame"], browser_channel, timeout)
                receipt["artifacts"].update(pdf="publication.pdf", svg="svg-pages/manifest.json")
        (stage / receipt["artifacts"]["receipt"]).write_bytes(_json_bytes(receipt))
        _deliver(stage, destination)
    return {"output": str(destination), **receipt}


def _publish_selected(stage, selected, provenance, powerpoint, code, evidence):
    book = selected["publication"]
    artifacts = {"publication": "publication.diagram.json", "source": "source.diagram.json",
                 "reader": "publication.html",
                 "review": "review.json", "receipt": "delivery.json"}
    original = book["pages"][-1]
    Save(book, stage / artifacts["publication"])
    Save(original, stage / artifacts["source"])
    Export(book, stage / artifacts["reader"], "html", "reader")
    (stage / artifacts["review"]).write_bytes(_json_bytes(selected["review"]))
    if powerpoint:
        artifacts["powerpoint"] = "publication.pptx"
        Export(book, stage / artifacts["powerpoint"], "pptx")
    if code:
        artifacts.update(python="publication.py", r="publication.R")
        Export(book, stage / artifacts["python"], "python")
        Export(book, stage / artifacts["r"], "r")
    if evidence:
        artifacts["rendered"] = "rendered"
    compact = _delivery_response(selected, artifacts["publication"], artifacts["review"])
    receipt = {
        "format": "DiagramEngineSourcePublication", "version": 1, "status": "ready", "artifacts": artifacts,
        "pages": compact["pages"], "review": compact["review"],
        "source": provenance,
    }
    refresh = selected["review"].get("refresh")
    if refresh is not None:
        receipt["refresh"] = {name: len(refresh[name]) for name in (
            "sourceChanges", "reviewedChanges", "changedPages", "removedPages",
        )}
        receipt["refresh"]["reconciliationReceipt"] = refresh["reviewReceipt"]
    return receipt
