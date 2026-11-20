"""Native multi-scale technical publications."""

from dataclasses import asdict, dataclass

from . import Open, _fail, _kernel


@dataclass(frozen=True)
class PublicationParams:
    """Target viewing geometry and page budget for a technical publication."""

    width: int = 1440
    height: int = 900
    minimum_label: int = 16
    max_pages: int = 160


def _publication_frame(settings):
    if not isinstance(settings, PublicationParams):
        _fail("Use the named PublicationParams constructor")
    return asdict(settings)


def ComposePublication(document, PublicationParams: PublicationParams = PublicationParams(), *,
                       node: str = "node", timeout: float = 120):
    """Compose one native diagram as editable views and an exact original appendix."""
    return Open(_kernel(dict(operation="composePublication", document=Open(document),
                             frame=_publication_frame(PublicationParams)), node, timeout))


def RefreshPublication(previous, incoming, *, reviewed=None, PublicationParams: PublicationParams | None = None,
                       decisions: tuple[dict, ...] | list[dict] | None = None,
                       node: str = "node", timeout: float = 120):
    """Preview a source refresh and retain compatible reviewed original and view edits."""
    frame = None if PublicationParams is None else _publication_frame(PublicationParams)
    result = _kernel(dict(operation="refreshPublication", previous=Open(previous),
                          incoming=Open(incoming), reviewed=None if reviewed is None else Open(reviewed),
                          frame=frame, decisions=[] if decisions is None else decisions), node, timeout)
    if result["status"] == "ready":
        result["publication"] = Open(result["publication"])
    return result


def ExportPublicationReview(previous, proposal, path):
    """Write a standalone, read-only review of a native publication refresh."""
    import html
    from pathlib import Path

    from . import _key, _render_native

    def source(book):
        if book["format"] != "DiagramEngineDocument":
            _fail("Review needs a native multi-scale publication")
        index = book["pages"][0]["metadata"].get("publicationIndex")
        if not isinstance(index, dict) or index.get("version") != 1:
            _fail("Review needs an indexed multi-scale publication")
        return index["source"]

    before = Open(previous)
    previous_source = source(before)
    fields = ("status", "sourceChanges", "reviewedChanges", "changedPages", "removedPages", "conflict")
    if not isinstance(proposal, dict) or not all(field in proposal for field in fields):
        _fail("Use a result from RefreshPublication")
    report = {field: proposal[field] for field in fields}
    if report["status"] not in ("ready", "conflict") or any(not isinstance(report[field],list) for field in fields[1:5]):
        _fail("Invalid publication review")
    book = Open(proposal.get("publication")) if report["status"] == "ready" else before
    if _key(source(book)) != _key(previous_source):
        _fail("The review refers to a different source diagram")
    markup = _render_native(book, True, "reader", standalone=True, review=report)
    output = ('<!doctype html><html lang="en"><meta charset="utf-8">'
              '<meta name="viewport" content="width=device-width,initial-scale=1">'
              '<title>' + html.escape(book["title"]) + ' - Publication review</title>'
              '<body style="margin:0">' + str(markup) + '</body></html>')
    Path(path).write_text(output,encoding="utf8")
    return str(path)
