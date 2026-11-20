"""Discover, decompose, and publish one native source graph."""

from dataclasses import asdict, dataclass
import json
from typing import Literal, TypedDict

from . import Open, _fail, _kernel
from .multiscale import PublicationParams as _PublicationParams, _publication_frame


SourceStrategy = Literal["adaptive", "whole", "authored", "source", "community", "scc"]


@dataclass(frozen=True)
class SourceDecompositionParams:
    """Select a partition strategy and bound recursive decomposition."""

    strategy: SourceStrategy = "adaptive"
    max_leaf_nodes: int = 24
    max_depth: int = 4


class _WorkspaceReceipt(TypedDict):
    document: dict
    component: str
    boundary: dict | list
    fingerprint: str


def _options(settings):
    if not isinstance(settings, SourceDecompositionParams):
        _fail("Use the named SourceDecompositionParams constructor")
    return asdict(settings)


def _write_receipt(path, value):
    with path.open("w", encoding="utf-8") as stream:
        json.dump(value, stream, ensure_ascii=True, allow_nan=False)
        stream.write("\n")


def SourceIndex(document, *, node: str = "node", timeout: float = 60) -> dict:
    """Index typed entities, declared relationships, containment, and provenance."""
    return _kernel(dict(operation="sourceIndex", document=Open(document)), node, timeout)


def DecomposeSource(
    document,
    SourceDecompositionParams: SourceDecompositionParams = SourceDecompositionParams(),
    *,
    node: str = "node",
    timeout: float = 60,
) -> dict:
    """Plan an editable hierarchy and report the candidate partition evidence."""
    return _kernel(dict(operation="decomposeSource", document=Open(document),
                        options=_options(SourceDecompositionParams)), node, timeout)


def SourceWorkspace(
    document,
    plan: dict,
    component: str | None = None,
    *,
    node: str = "node",
    timeout: float = 60,
) -> _WorkspaceReceipt:
    """Extract one editable native scope and its exact boundary evidence."""
    result = _kernel(dict(operation="sourceWorkspace", document=Open(document),
                          plan=plan, component=component), node, timeout)
    result["document"] = Open(result["document"])
    return result


def ComposeSourcePublication(
    document,
    plan: dict,
    PublicationParams: _PublicationParams | None = None,
    *,
    previous=None,
    workspaces: list[_WorkspaceReceipt] | tuple[_WorkspaceReceipt, ...] | None = None,
    node: str = "node",
    timeout: float = 120,
) -> dict:
    """Assemble linked native pages from a current source plan and reviewed workspaces."""
    settings = PublicationParams
    if settings is None and previous is None:
        settings = _PublicationParams()
    frame = None if settings is None else _publication_frame(settings)
    request = dict(operation="composeSourcePublication", document=Open(document), plan=plan, frame=frame,
                   previous=None if previous is None else Open(previous),
                   workspaces=[] if workspaces is None else workspaces)
    return Open(_kernel(request, node, timeout))
