"""File-first host views of a native motion timeline and exact samples."""
import json
from sys import float_info

from . import EvaluateMotion, Open, _fail, _key


_SECTIONS = {"tracks": 256, "parameters": 64, "signals": 64, "events": 512}
_TIMING = ("version", "duration", "fps", "rate", "loop")
_PAGE_SIZE = 12
_INLINE_ITEMS_BYTES = 16_384


def _document_and_timeline(source):
    document = Open(source)
    if document["format"] != "DiagramEngine":
        _fail("Motion requires one native diagram page")
    timeline = document["metadata"].get("diagramEngineMotion")
    if timeline is None:
        _fail("The native diagram has no motion timeline")
    if type(timeline) is not dict or any(type(timeline.get(name)) is not list
            or len(timeline[name]) > capacity for name, capacity in _SECTIONS.items()):
        _fail("Invalid native motion timeline sections")
    return document, timeline


def _scope(document, section, kind, target):
    if section not in ("tracks", "changes") and (kind is not None or target is not None):
        _fail("Filter by kind or target only when reading motion tracks or changes")
    if kind is not None and kind not in ("node", "edge"):
        _fail("Motion kind must be node or edge")
    if target is None:
        return
    if kind is None or type(target) not in (str, int):
        _fail("Choose a node or edge kind and its original string or integer identity")
    if not any(_key(record["id"]) == _key(target) for record in document[kind + "s"]):
        _fail(f"Motion {kind} target {target!r} is absent from this diagram")


def _matching(records, kind, target):
    return [record for record in records if (kind is None or record["kind"] == kind)
            and (target is None or _key(record["target"]) == _key(target))]


def _page(items, offset, limit):
    if (type(offset) is not int or not 0 <= offset <= len(items)
            or type(limit) is not int or not 1 <= limit <= 32):
        _fail("Use an offset within the selected section and a motion page size from 1 to 32")
    visible, size = [], 2
    for item in items[offset:offset + limit]:
        size += len(json.dumps(item, ensure_ascii=True, allow_nan=False)) + 1
        if size > _INLINE_ITEMS_BYTES:
            if not visible:
                _fail("The motion item is too large for an inline page")
            break
        visible.append(item)
    end = offset + len(visible)
    return {"count": len(items), "offset": offset, "nextOffset": end if end < len(items) else None,
            "items": visible}


def inspect_motion(source, *, section="tracks", kind=None, target=None, offset=0, limit=_PAGE_SIZE):
    """Inspect authored metadata without evaluating expressions or returning keyframe arrays."""
    document, timeline = _document_and_timeline(source)
    if section not in _SECTIONS:
        _fail("Choose tracks, parameters, signals or events")
    _scope(document, section, kind, target)
    try:
        items = timeline[section]
        if section == "tracks":
            items = [{"kind": row["kind"], "target": row["target"], "property": row["property"],
                      "driver": "expression" if row["expression"] is not None else "keyframes",
                      "keyframes": len(row["keyframes"])} for row in _matching(items, kind, target)]
        elif section == "signals":
            items = [{"name": signal["name"], "interpolation": signal["interpolation"],
                      "keyframes": len(signal["keyframes"]), "first": signal["keyframes"][0]["time"],
                      "last": signal["keyframes"][-1]["time"]} for signal in items]
        timing = {name: timeline[name] for name in _TIMING}
    except (KeyError, IndexError, TypeError):
        _fail("Invalid native motion timeline metadata")
    clock = timeline.get("clock")
    if any(type(timing[name]) not in (int, float) for name in _TIMING[:-1]) or type(timing["loop"]) is not bool:
        _fail("Invalid native motion timing settings")
    if clock is not None and (type(clock) is not dict or set(clock) != {"parameter", "reference"}
            or type(clock["parameter"]) is not str or len(clock["parameter"]) > 64
            or type(clock["reference"]) not in (int, float)):
        _fail("Invalid native motion clock settings")
    return {"id": document["id"], "timeline": {**timing, "clock": clock},
            "counts": {name: len(timeline[name]) for name in _SECTIONS}, "section": section,
            **_page(items, offset, limit)}


def _finite_input(values, label):
    if values is not None and (type(values) is not dict or len(values) > 64 or
            any(type(key) is not str or len(key) > 64 or type(value) not in (int, float)
                or not -float_info.max <= value <= float_info.max for key, value in values.items())):
        _fail(f"Motion {label} require named finite numeric values")


def _new_sample_file(path):
    if path.exists() or not path.parent.is_dir():
        _fail("Choose a new motion sample file under an existing directory")


def _save_sample(path, sample):
    payload = json.dumps(sample, ensure_ascii=True, allow_nan=False).encode("utf-8") + b"\n"
    try:
        stream = path.open("xb")
    except FileExistsError:
        _fail("Choose a new motion sample file under an existing directory")
    except OSError:
        _fail("Unable to open the workspace file for the motion sample")
    try:
        with stream:
            stream.write(payload)
    except OSError:
        path.unlink(missing_ok=True)
        _fail("Unable to write the motion sample")


def evaluate_motion(source, time, *, parameters=None, signals=None, section="changes", kind=None,
                    target=None, offset=0, limit=_PAGE_SIZE, output=None):
    """Use the installed evaluator and page its detached result or write a full receipt."""
    if section not in ("changes", "events"):
        _fail("Choose changes or events in the motion sample")
    if type(time) not in (int, float) or not 0 <= time <= float_info.max:
        _fail("Motion time requires a nonnegative finite reference time")
    _finite_input(parameters, "parameters")
    _finite_input(signals, "signals")
    if output is not None:
        if section != "changes" or offset != 0 or limit != _PAGE_SIZE:
            _fail("Use section, offset and limit for inline pages. A motion sample file keeps the complete result.")
        _new_sample_file(output)
    document, _ = _document_and_timeline(source)
    _scope(document, section, kind, target)
    result = EvaluateMotion(document, time, parameters=parameters, signals=signals)
    result["changes"] = _matching(result["changes"], kind, target)
    counts = {name: len(result[name]) for name in ("changes", "events")}
    if output is not None:
        _save_sample(output, {"id": document["id"], **result})
        return {"id": document["id"], "time": result["time"], "counts": counts}
    state = {name: result[name] for name in ("time", "parameters", "signals")}
    return {"id": document["id"], **state, "counts": counts, "section": section,
            **_page(result[section], offset, limit)}
