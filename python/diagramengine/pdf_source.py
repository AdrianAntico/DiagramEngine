"""Import authored PDF navigation into the ordinary native diagram model."""
from collections import defaultdict
from hashlib import sha256
from io import BytesIO
from math import isfinite
from pathlib import Path
from textwrap import wrap
from typing import Literal

from . import Diagram, Edge, EdgeParams, EdgeStyleParams, LayoutParams, Node, NodeParams, NodeStyleParams, ThemeParams, _fail

PDFNavigationMode = Literal["outline", "links"]
_MAX_BYTES = 24 * 1024 * 1024
_MAX_PAGES = 512
_MAX_SCOPE = 64
_MAX_BOOKMARKS = 512
_MAX_REFS = 2048
_MAX_ANNOTATIONS = 4096
_FITS = {"/XYZ": 3, "/Fit": 0, "/FitH": 1, "/FitV": 1, "/FitR": 4, "/FitB": 0, "/FitBH": 1, "/FitBV": 1}


def _object(value):
    return None if value is None else value.get_object()


def _ref(value):
    if hasattr(value, "idnum") and hasattr(value, "generation"):
        return (value.idnum, value.generation)
    return None


def _visit(value, seen, maximum, description):
    key = _ref(value) or id(value)
    if key in seen or len(seen) >= maximum:
        _fail(f"PDF {description} contains a repeated reference or exceeds its structural limit")
    seen.add(key)
    return _object(value)


def _array(value, description):
    result = _object(value)
    if not isinstance(result, list):
        _fail(f"PDF {description} must be an array")
    return result


def _physical_pages(root):
    pending = [root.get("/Pages")]
    seen = set()
    pages = []
    while pending:
        raw = pending.pop()
        item = _visit(raw, seen, _MAX_REFS, "page tree")
        if not isinstance(item, dict):
            _fail("PDF page tree contains an invalid object")
        if item.get("/Type") == "/Pages":
            kids = _array(item.get("/Kids"), "page tree children")
            if len(pending) + len(kids) > _MAX_REFS:
                _fail("PDF page tree exceeds its structural limit")
            pending.extend(reversed(kids))
        elif item.get("/Type") == "/Page" and _ref(raw) and len(pages) < _MAX_PAGES:
            pages.append((raw, item))
        else:
            _fail("PDF page tree must contain at most 512 independently referenced physical pages")
    if not pages:
        _fail("PDF contains no physical pages")
    return pages


def _names(root):
    names = {}
    ambiguous = set()
    count = 0

    def record(key, value):
        nonlocal count
        count += 1
        key = _object(key)
        if not isinstance(key, str) or len(key) > 4096 or '\0' in key or count > _MAX_REFS:
            _fail("PDF named destinations exceed the supported structural limits")
        if key in names:
            ambiguous.add(key)
            del names[key]
        elif key not in ambiguous:
            names[key] = value

    legacy = _object(root.get("/Dests"))
    if legacy is not None:
        if not isinstance(legacy, dict):
            _fail("PDF legacy destinations must be a dictionary")
        for key, value in legacy.items():
            record(key, value)
    catalog = _object(root.get("/Names"))
    first = catalog.get("/Dests") if isinstance(catalog, dict) else None
    pending = [first] if first is not None else []
    seen = set()
    while pending:
        branch = _visit(pending.pop(), seen, _MAX_REFS, "named destination tree")
        if not isinstance(branch, dict):
            _fail("PDF named destination tree contains an invalid object")
        if "/Kids" in branch:
            kids = _array(branch.get("/Kids"), "named destination children")
            if len(pending) + len(kids) > _MAX_REFS:
                _fail("PDF named destination tree exceeds its structural limit")
            pending.extend(reversed(kids))
        if "/Names" in branch:
            entries = _array(branch.get("/Names"), "named destination entries")
            if len(entries) % 2 or len(entries) > 2 * _MAX_REFS:
                _fail("PDF named destination entries must be bounded name and destination pairs")
            for i in range(0, len(entries), 2):
                record(entries[i], entries[i + 1])
    return names


def _coordinates(items, *, allow_null):
    from pypdf.generic import FloatObject, NullObject, NumberObject

    result = []
    for raw in items:
        value = _object(raw)
        if allow_null and isinstance(value, NullObject):
            result.append(None)
        elif isinstance(value, (FloatObject, NumberObject)) and isfinite(value):
            result.append(int(value) if isinstance(value, NumberObject) else float(value))
        else:
            return None
    return result


def _destination(raw, names, page_index):
    value = _object(raw)
    name = str(value) if isinstance(value, str) else None
    if name is not None:
        if len(name) > 4096 or '\0' in name:
            return None
        value = _object(names.get(name))
        if isinstance(value, dict):
            value = _object(value.get("/D"))
    if not isinstance(value, list) or len(value) < 2:
        return None
    page = page_index.get(_ref(value[0]))
    fit = _object(value[1])
    if not page or not isinstance(fit, str) or _FITS.get(fit) != len(value) - 2:
        return None
    args = _coordinates(value[2:], allow_null=fit != "/FitR")
    if args is None:
        return None
    result = {"page": page, "fit": fit[1:], "arguments": args}
    if name is not None:
        result["name"] = name
    return result


def _navigation(item, names, page_index):
    direct = "/Dest" in item
    action = "/A" in item
    if direct and action:
        return None, "ambiguous_action", False
    if direct:
        destination = _destination(item.get("/Dest"), names, page_index)
        return destination, "direct" if destination is not None else "unresolved_destination", False
    if action:
        record = _object(item.get("/A"))
        if not isinstance(record, dict) or record.get("/S") != "/GoTo":
            return None, "unsupported_action", False
        destination = _destination(record.get("/D"), names, page_index)
        return destination, "go_to" if destination is not None else "unresolved_destination", "/Next" in record
    return None, "no_destination", False


def _object_identity(raw):
    ref = _ref(raw)
    return list(ref) if ref else None


def _bookmark_records(root, names, page_index):
    outline = _object(root.get("/Outlines"))
    if not isinstance(outline, dict) or "/First" not in outline:
        return []
    pending = [(outline.get("/First"), (), 1)]
    seen = set()
    records = []
    while pending:
        raw, parent, ordinal = pending.pop()
        declared_path = (*parent, ordinal)
        item = _visit(raw, seen, _MAX_BOOKMARKS, "bookmark tree")
        if not isinstance(item, dict) or len(declared_path) > 32:
            _fail("PDF bookmark tree contains an invalid record or exceeds 32 levels")
        label = _object(item.get("/Title"))
        if not isinstance(label, str) or len(label) > 4096 or "\0" in label:
            _fail("PDF bookmark requires a decoded title of at most 4,096 characters")
        destination, action, chained = _navigation(item, names, page_index)
        records.append((declared_path, {
            "object": _object_identity(raw), "path": list(declared_path), "title": str(label),
            "destination": destination, "action": action, "ignored_chain": chained,
        }))
        if "/Next" in item:
            pending.append((item.get("/Next"), parent, ordinal + 1))
        if "/First" in item:
            pending.append((item.get("/First"), declared_path, 1))
    return records


def _bookmark_id(path):
    address = ".".join(map(str, path))
    return "pdf-bookmark:" + (address if len(address) <= 80 else sha256(address.encode("ascii")).hexdigest())


def _outline_diagram(root, names, page_index, scope):
    records = _bookmark_records(root, names, page_index)
    matched = {path for path, record in records
               if scope is None or (record["destination"] and record["destination"]["page"] in scope)}
    included = {path[:level] for path in matched for level in range(1, len(path) + 1)}
    nodes = []
    edges = []
    for path, record in records:
        if path not in included:
            continue
        heading = " ".join(record["title"].split()) or "Untitled bookmark"
        if len(heading) > 107:
            heading = heading[:106].rstrip() + "…"
        lines = wrap(heading, width=35)
        destination = record["destination"]
        lines.append(
            (f"Page {destination['page']}" if destination else "No local destination")
            if path in matched else "Section above selected pages"
        )
        primary = len(path) == 1
        nodes.append(Node(
            _bookmark_id(path), "\n".join(lines),
            NodeParams=NodeParams(shape="roundrect", width=max(170, min(322, 32 + 8 * max(map(len, lines)))),
                                  height=27 + 20 * len(lines)),
            NodeStyleParams=NodeStyleParams(fill="#143B50" if primary else "#FFFFFF",
                                            color="#FFFFFF" if primary else "#173D53",
                                            border_color="#407286" if primary else "#95B8C5",
                                            shadow=False, font_size=15),
            metadata={"pdf_bookmark": {**record, "scope_ancestor": path not in matched}},
        ))
        if len(path) > 1:
            edges.append(Edge(
                _bookmark_id(path) + ":parent", _bookmark_id(path[:-1]), _bookmark_id(path),
                EdgeParams=EdgeParams(direction="directed", routing="orthogonal", arrow_size=8),
                EdgeStyleParams=EdgeStyleParams(color="#3D7489", width=1.8),
                metadata={"kind": "pdf-bookmark-hierarchy", "child_path": list(path)},
            ))
    if not nodes:
        _fail("PDF has no declared bookmarks in the selected physical pages")
    return nodes, edges, {"declared_bookmarks": len(records), "included_bookmarks": len(nodes)}


def _link_diagram(physical, names, page_index, scope):
    links = defaultdict(list)
    omitted = defaultdict(list)
    scanned = 0
    total = 0
    for page in scope:
        annotations = physical[page - 1][1].get("/Annots")
        if annotations is None:
            continue
        annotations = _array(annotations, "page annotations")
        scanned += len(annotations)
        if scanned > _MAX_ANNOTATIONS:
            _fail("Selected PDF pages exceed 4,096 annotations; choose fewer pages")
        for index, raw in enumerate(annotations, 1):
            item = _object(raw)
            if not isinstance(item, dict) or item.get("/Subtype") != "/Link":
                continue
            total += 1
            destination, action, chained = _navigation(item, names, page_index)
            rect = _object(item.get("/Rect"))
            rectangle = _coordinates(rect, allow_null=False) if isinstance(rect, list) and len(rect) == 4 else None
            record = {"annotation": index, "object": _object_identity(raw), "rectangle": rectangle,
                      "destination": destination, "action": action, "ignored_chain": chained}
            if destination is not None and destination["page"] in scope:
                links[page, destination["page"]].append(record)
            else:
                omitted[page].append({**record, "reason": "outside_scope" if destination is not None else action})
    nodes = [
        Node(f"pdf-page:{page}", f"PDF page {page}",
             NodeParams=NodeParams(shape="roundrect", width=172, height=57),
             NodeStyleParams=NodeStyleParams(fill="#FFFFFF", color="#143B50", border_color="#6C9EAA",
                                             shadow=False, font_size=16),
             metadata={"pdf_page": {"page": page, "object": _object_identity(physical[page - 1][0])},
                       "unshown_links": omitted[page]})
        for page in scope
    ]
    edges = [
        Edge(f"pdf-link:{source}:{target}", f"pdf-page:{source}", f"pdf-page:{target}",
             str(len(records)) + (" links" if len(records) != 1 else " link"),
             EdgeParams=EdgeParams(direction="directed", routing="orthogonal", arrow_size=8),
             EdgeStyleParams=EdgeStyleParams(color="#167982", width=1.9),
             metadata={"kind": "pdf-internal-link", "source_page": source, "target_page": target,
                       "annotations": records})
        for (source, target), records in links.items()
    ]
    return nodes, edges, {"declared_link_annotations": total, "shown_link_annotations": sum(map(len, links.values()))}


def ImportPDFNavigation(
    path: str | Path, *, mode: PDFNavigationMode = "outline",
    pages: tuple[int, ...] | list[int] | None = None,
    id: str | int = "pdf-navigation", title: str | None = None,
) -> dict:
    """Map declared bookmarks or internal page links from a local PDF to editable native elements.

    Pages use one-based physical order. Outline scopes retain ancestor bookmarks.
    Link scopes show only links with both endpoints in the selected pages.
    The reader never opens a destination or executes an action.
    """
    if mode not in ("outline", "links"):
        _fail("PDF navigation mode must be outline or links")
    if pages is not None and (
        not isinstance(pages, (tuple, list)) or not 1 <= len(pages) <= _MAX_SCOPE
        or any(type(page) is not int or page < 1 for page in pages) or len(set(pages)) != len(pages)
    ):
        _fail("PDF page scope requires 1 to 64 distinct one-based physical page numbers")
    try:
        from pypdf import PdfReader
        from pypdf.errors import PyPdfError
    except ImportError:
        _fail("PDF navigation requires the optional diagramengine[pdf] dependency")
    try:
        path = Path(path)
        if not path.is_file():
            _fail("PDF navigation requires a local regular file")
        with path.open("rb") as handle:
            raw = handle.read(_MAX_BYTES + 1)
        if len(raw) > _MAX_BYTES:
            _fail("PDF source exceeds 24 MiB")
        if not raw.startswith(b"%PDF-"):
            _fail("PDF navigation requires a PDF source")
        reader = PdfReader(BytesIO(raw), strict=True)
        if reader.is_encrypted:
            _fail("PDF navigation requires an unencrypted source")
        root = reader.root_object
        physical = _physical_pages(root)
        page_index = {_ref(ref): index for index, (ref, _) in enumerate(physical, 1)}
        scope = sorted(pages) if pages is not None else None
        if scope is not None and scope[-1] > len(physical):
            _fail(f"PDF source has {len(physical)} physical pages; a selected page is out of range")
        if mode == "links" and scope is None:
            if len(physical) > _MAX_SCOPE:
                _fail("PDF link view requires an explicit page scope for documents over 64 pages")
            scope = list(range(1, len(physical) + 1))
        names = _names(root)
        if mode == "outline":
            nodes, edges, counts = _outline_diagram(root, names, page_index, scope)
        else:
            nodes, edges, counts = _link_diagram(physical, names, page_index, scope)
    except OSError as error:
        _fail(f"Could not read local PDF source: {error.strerror or type(error).__name__}")
    except (PyPdfError, KeyError, IndexError, TypeError, OverflowError, RecursionError) as error:
        _fail(f"Could not inspect bounded PDF navigation: {type(error).__name__}")

    return Diagram(
        nodes, edges, id=id, title=title if title is not None else (
            f"{path.stem} · {'Document outline' if mode == 'outline' else 'Internal page navigation'}"
        ),
        ThemeParams=ThemeParams(mode="minimal-technical", background="#EEF4F6"),
        LayoutParams=LayoutParams(algorithm="elk-layered", direction="LR", gap=25, rank_gap=82, snap=False),
        metadata={"source": {"kind": "pdf-navigation", "name": path.name, "sha256": sha256(raw).hexdigest(),
                             "bytes": len(raw), "physical_pages": len(physical), "pages": scope,
                             "mode": mode, **counts},
                  "arrow_meaning": ("The PDF outline declares a parent bookmark and its child."
                                    if mode == "outline" else
                                    "A link annotation explicitly targets the indicated physical page.")},
    )
