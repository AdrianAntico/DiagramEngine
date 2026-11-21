"""Native multi-scale technical publications."""

from dataclasses import asdict, dataclass
from typing import Literal

from . import Open, _config, _fail, _kernel
from .params import NodeStyleParams


@dataclass(frozen=True)
class PublicationEditorialParams:
    """Native editorial framing for derived pages. The original is left intact."""

    placement: Literal["banner", "rail"] = "banner"
    context: str | None = None
    heading_style: NodeStyleParams | None = None
    context_style: NodeStyleParams | None = None


@dataclass(frozen=True)
class PublicationParams:
    """Target viewing geometry and page budget for a technical publication."""

    width: int = 1440
    height: int = 900
    minimum_label: int = 16
    max_pages: int = 160
    editorial: PublicationEditorialParams | None = None


def _publication_frame(settings):
    if not isinstance(settings, PublicationParams):
        _fail("Use the named PublicationParams constructor")
    editorial = settings.editorial
    if editorial is not None and not isinstance(editorial, PublicationEditorialParams):
        _fail("Use the named PublicationEditorialParams constructor")
    frame = asdict(settings)
    if editorial is None:
        del frame["editorial"]
        return frame
    for name in ("heading_style", "context_style"):
        style = getattr(editorial, name)
        if style is not None:
            frame["editorial"][name] = _config(style, "NodeStyleParams")
    return frame


def ComposePublication(document, PublicationParams: PublicationParams = PublicationParams(), *,
                       node: str = "node", timeout: float = 120):
    """Compose one native diagram as editable views and an exact original appendix."""
    return Open(_kernel(dict(operation="composePublication", document=Open(document),
                             frame=_publication_frame(PublicationParams)), node, timeout))


def RefreshPublication(previous, incoming, *, reviewed=None, PublicationParams: PublicationParams | None = None,
                       decisions: dict | tuple[dict, ...] | list[dict] | None = None,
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
    return _write_publication_review(previous, proposal, path)


def _write_publication_review(previous, proposal, path, *, decision_files=None, choice_bundle=None,
                              choice_note=None, render_review=None, node="node", timeout=120):
    import html
    from pathlib import Path

    from . import _render_native

    before = Open(previous)
    report = _kernel(dict(operation="verifyPublicationReview", previous=before, proposal=proposal), node, timeout)
    if decision_files:
        report["decisionFiles"] = decision_files
        report["choiceBundle"] = choice_bundle
    if choice_note:
        report["choiceNote"] = choice_note
    if render_review is not None:
        chosen = next(candidate for candidate in render_review["candidates"]
                      if candidate["id"] == render_review["selected"])
        findings_by_page = [{"id": page["id"], "labels": len(page["findings"]) + page["findingsOmitted"]}
                            for page in chosen["pages"] if page["findings"] or page["findingsOmitted"]]
        report["renderReview"] = {"selectionStatus": render_review["selectionStatus"],
                                  "findings": render_review["findings"], "pages": findings_by_page}
    book = Open(proposal.get("publication")) if report["status"] == "ready" else before
    markup = _render_native(book, True, "reader", standalone=True, review=report)
    output = ('<!doctype html><html lang="en"><meta charset="utf-8">'
              '<meta name="viewport" content="width=device-width,initial-scale=1">'
              '<title>' + html.escape(book["title"]) + ' - Publication review</title>'
              '<body style="margin:0">' + str(markup) + '</body></html>')
    Path(path).write_text(output,encoding="utf8")
    return str(path)
