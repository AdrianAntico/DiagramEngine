from . import Open, _fail, _kernel


def AnalyzeDependencies(document, edges, targets=None, *, prerequisite_end="source", node="node", timeout=60, structure=False):
    """Analyze explicitly selected directed links and plan prerequisite order.

    Pass edge identities in a list or tuple and choose which endpoint is the
    prerequisite. When targets is None, analyze all declared endpoints. The
    result includes typed path witnesses and a plan, or cycles and a null plan.
    Neither node operations nor supplied metadata are evaluated. A multi-page
    document requires selecting one of its diagrams first.
    """
    if not isinstance(edges, (list, tuple)):
        _fail("dependency edge identities must be a list or tuple")
    if targets is not None and not isinstance(targets, (list, tuple)):
        _fail("target node identities must be a list or tuple")
    return _kernel({
        "operation": "analyzeDependencies",
        "document": Open(document),
        "edges": list(edges),
        "targets": None if targets is None else list(targets),
        "prerequisite_end": prerequisite_end,
        "structure": structure,
    }, node, timeout)


def DependencyView(document, edges, targets, *, id: str | int, title: str | None = None,
                   direction: str = "prerequisites", prerequisite_end: str = "source",
                   node: str = "node", timeout: float = 60):
    """Make an editable, evidence-scoped view of a supplied dependency graph."""
    if not isinstance(edges, (list, tuple)) or not isinstance(targets, (list, tuple)):
        _fail("Dependency view needs explicit edge and target identity sequences")
    result = _kernel({
        "operation": "dependencyView", "document": Open(document), "edges": list(edges),
        "targets": list(targets), "id": id, "title": title, "direction": direction,
        "prerequisite_end": prerequisite_end,
    }, node, timeout)
    result["document"] = Open(result["document"])
    return result
