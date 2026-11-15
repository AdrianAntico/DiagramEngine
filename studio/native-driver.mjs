// Run only a trusted source program, or open a retained owner archive and
// apply data-only operations through the installed package's public Update.
export const nativeDriver = String.raw`
import ast
import functools
import importlib
import inspect
import json
import math
import runpy
import subprocess
from secrets import token_hex
import sys
import typing
from copy import deepcopy
from pathlib import Path

ENGINE = {"plot": "plotengine", "table": "tableengine", "text": "textengine"}
MODE, KIND, DIR = sys.argv[1:4]
R_PLOT = KIND == "plot" and len(sys.argv) == 5
R_ACK = token_hex(16) if R_PLOT else None
engine = importlib.import_module(ENGINE[KIND])
root = Path(DIR)
archive = root / ("component.rds" if R_PLOT else "component.json")
ABSENT = {"present": False}
# These bindings describe native read-back and targeting, not field schemas.
AXES = {"xAxis": "x", "yAxis": "y", "xAxis3D": "x3D", "yAxis3D": "y3D", "zAxis3D": "z3D",
        "radiusAxis": "radius", "angleAxis": "angle", "singleAxis": "single", "parallelAxis": "parallel"}
ROUTING = {"id", "index", "axis", "target", "column", "name", "type", "data", "encode", "datasetId",
           "datasetIndex", "coordinateSystem", "dimensions", "seriesLayoutBy"}
COLUMN_TYPES = {"digits": [int], "percent": [bool], "scientific": [bool], "grouping": [bool],
                "width": [int, str], "align": [str], "header": [str], "fontFamily": [str],
                "fontSize": [int], "color": [str], "currency": [str]}


@functools.lru_cache
def constructor(name):
    fn = getattr(engine, name, None)
    if not callable(fn):
        return None, {}, {}
    return fn, inspect.signature(fn).parameters, typing.get_type_hints(fn)


def scalar_types(annotation):
    if isinstance(annotation, str):
        # Generated PlotEngine signatures carry string annotations. Parse only
        # primitive unions and Literal entries, without evaluating expressions.
        def from_node(node):
            if isinstance(node, ast.BinOp) and isinstance(node.op, ast.BitOr):
                left, right = from_node(node.left), from_node(node.right)
                return left[0] + right[0], left[1] + right[1]
            if isinstance(node, ast.Name):
                return {"str": [str], "bool": [bool], "int": [int], "float": [float]}.get(node.id, []), []
            if isinstance(node, ast.Constant) and node.value is None:
                return [type(None)], []
            if (isinstance(node, ast.Subscript) and isinstance(node.value, ast.Name) and
                    node.value.id == "Literal"):
                values = node.slice.elts if isinstance(node.slice, ast.Tuple) else [node.slice]
                return [], [value.value for value in values if isinstance(value, ast.Constant)]
            return [], []
        return from_node(ast.parse(annotation, mode="eval").body)
    if typing.get_origin(annotation) is typing.Literal:
        return [], list(typing.get_args(annotation))
    types, choices = [], []
    for item in typing.get_args(annotation) or (annotation,):
        if item in (str, bool, int, float, type(None)):
            types.append(item)
        elif typing.get_origin(item) is typing.Literal:
            choices.extend(typing.get_args(item))
    return types, choices


def run_r(action):
    R_PROCESS.stdin.write(action + "\n")
    R_PROCESS.stdin.flush()
    for line in R_PROCESS.stdout:
        if line.rstrip() == R_ACK:
            break
    else:
        raise ValueError("The installed R PlotEngine worker exited before completing " + action)
    failure = root / "r-error.txt"
    if failure.exists():
        raise ValueError(failure.read_text(encoding="utf-8", errors="replace").strip())
    return json.loads((root / "r-snapshot.json").read_text(encoding="utf-8"))


def packet(obj, field):
    return {"present": True, "value": obj[field]} if field in obj else ABSENT


def equal(a, b):
    if type(a) in (int, float) and type(b) in (int, float):
        return a == b and (a != 0 or math.copysign(1, a) == math.copysign(1, b))
    if type(a) is not type(b):
        return False
    if type(a) is dict:
        return a.keys() == b.keys() and all(equal(a[k], b[k]) for k in a)
    if type(a) in (list, tuple):
        return len(a) == len(b) and all(equal(x, y) for x, y in zip(a, b))
    return a == b


def records(value):
    return [value] if isinstance(value, dict) else value if isinstance(value, list) else []


def native_targets(model, option=None):
    if KIND == "table":
        info = engine.Inspect(model)
        result = []
        for name in info["columns"]:
            slot = info["supplied_columns"].get(name, {})
            target = ({"column": name}, model["types"][name])
            result.append((name, ["ColumnStyleParams"], *target, slot))
            if constructor("HeaderPathParams")[0]:
                path = slot.get("header_path") or ([slot["group"]] if slot.get("group") else [])
                result.append((name, ["HeaderPathParams"], *target, {"level": path}))
        return result
    if KIND == "text":
        document = engine.Inspect(model)["document"]
        result = [(document["id"], ["TypographyParams"], {}, "document", document["typography"])]
        result.extend((block["attrs"]["id"], ["StyleParams"], {}, block["type"], block["attrs"]["style"])
                      for block in document["content"]["content"] if isinstance(block.get("attrs", {}).get("style"), dict))
        return result

    result = []
    titles = records(option.get("title"))
    if len(titles) == 1:
        result.append(("title", ["TitleParams"], {}, "title", titles[0]))
    legends = records(option.get("legend"))
    if len(legends) == 1 and isinstance(legends[0], dict):
        result.append(("legend", ["LegendParams"], {}, legends[0].get("id"), legends[0]))
    for role, axis in AXES.items():
        axes = records(option.get(role))
        # A positional group of unnamed axes does not establish a stable target.
        for index, config in enumerate(axes):
            identity = config.get("id")
            if identity and sum(item.get("id") == identity for item in axes) == 1:
                target = role + ":" + identity
            elif len(axes) == 1:
                target = role
                identity = config.get("name")
            else:
                continue
            result.append((target, ["AxisParams"], {"axis": axis, "index": index},
                           [config.get("type"), identity], config))
    series = records(option.get("series"))
    for part in series:
        identifier = part.get("id") or (part.get("name") if R_PLOT else None)
        if isinstance(identifier, str) and sum((item.get("id") or (item.get("name") if R_PLOT else None)) == identifier for item in series) == 1:
            result.append((identifier, ["SeriesParams"], {"target": identifier},
                           [part.get("type"), part.get("name")], part))
    return result


def owner_views(model):
    if KIND != "plot":
        return [(None, None)]
    option = model["option"] if R_PLOT else engine.PlotOption(model)
    if isinstance(option, dict) and "series" in option:
        return [(None, option)]
    ids = model.get("view_ids") if R_PLOT else getattr(model, "ids", None)
    if (type(option) is not list or not isinstance(ids, (list, tuple)) or len(option) != len(ids) or
            not all(isinstance(identity, str) and identity for identity in ids) or len(set(ids)) != len(ids) or
            not all(isinstance(item, dict) and "series" in item for item in option)):
        raise ValueError("PlotEngine views need stable, distinct native identities.")
    return zip(ids, option)


def property_collection(group, field, annotation):
    if KIND == "table" and group == "HeaderPathParams" and field == "level":
        return {"kind": "headerPath", "max": 6}
    if KIND == "plot" and field == "padding" and "Sequence[float]" in str(annotation):
        return {"kind": "insets", "lengths": [2, 3, 4]}
    if (KIND == "text" and field == "FontAxisParams" and group in ("TypographyParams", "StyleParams") and
            typing.get_args(annotation) == (engine.FontAxisParams, Ellipsis)):
        return {"kind": "fontAxes", "max": 16}
    return None


def schema_for(groups, target, identity, native, depth=0, signatures=None):
    group = groups[-1]
    _, signature, hints = constructor(group)
    for field, param in signature.items():
        if signatures is not None and field not in signatures.get(group, ()):
            continue
        if field in ROUTING or field.lower().endswith("js") or field in {"link", "sublink"}:
            continue
        if param.kind in (param.VAR_POSITIONAL, param.VAR_KEYWORD):
            continue
        current = packet(native, field)
        # PlotEngine nested Params use the same name as the public constructor.
        # Read them only when the corresponding native component exists.
        if KIND == "plot" and field.endswith("Params") and depth < 3:
            native_key = field[0].lower() + field[1:-6]
            value = native.get(native_key)
            if isinstance(value, dict):
                yield from schema_for([*groups, field], target, identity, value, depth + 1, signatures)
            continue
        annotation = hints.get(field, param.annotation)
        allowed, choices = scalar_types(annotation)
        if group == "ColumnStyleParams":
            allowed = COLUMN_TYPES.get(field, [])
        collection = property_collection(group, field, annotation)
        if not allowed and not choices and not collection:
            continue
        value = current.get("value")
        if type(value) not in (str, bool, int, float, type(None)) and not (
                type(value) is list and collection and valid_collection(collection, value)):
            continue
        # For PlotEngine require an observed native field or a recognized nested
        # style group; do not offer family-incompatible fields from union schemas.
        if KIND == "plot" and not current["present"] and (depth == 0 or group == "TitleParams"):
            continue
        default = param.default
        description = inspect.getdoc(getattr(engine, group)) or ""
        yield {"target": target, "path": [*groups, field], "identity": identity, "current": current,
               "types": [t.__name__ for t in allowed], "choices": choices,
               "default": default if type(default) in (str, bool, int, float, type(None)) else None,
               "hasDefault": type(default) in (str, bool, int, float, type(None)),
               "description": description.splitlines()[0] if description else "",
               **({"collection": collection} if collection else {})}


def text_blocks(model):
    return engine.Inspect(model)["document"]["content"]["content"]


def block_order(model):
    return [(block["attrs"]["id"], block["type"]) for block in text_blocks(model)]


def content_slot(block):
    kind = block["type"]
    if kind == "blockMath" and isinstance(block.get("attrs", {}).get("latex"), str):
        return block["attrs"], "latex"
    children = block.get("content", ())
    if (kind in ("heading", "paragraph", "codeBlock") and len(children) == 1 and
            children[0].get("type") == "text" and isinstance(children[0].get("text"), str)):
        return children[0], "text"
    return None


def content_field(block):
    slot = content_slot(block)
    base = {"target": block["attrs"]["id"], "path": ["Update", "content"],
            "choices": [], "hasDefault": False}
    if slot is not None:
        record, key = slot
        return {**base, "identity": block["type"], "current": packet(record, key),
                "types": ["str"], "multiline": True,
                "description": "Edit the selected block while keeping its type, style, and identity."}
    runs = block.get("content", ())
    if (block["type"] not in ("paragraph", "heading") or not 2 <= len(runs) <= 16 or
            not all(run.get("type") == "text" and type(run.get("text")) is str for run in runs)):
        return None
    identity = [{key: value for key, value in run.items() if key != "text"} for run in runs]
    return {**base, "identity": [block["type"], identity], "types": [],
            "current": {"present": True, "value": [run["text"] for run in runs]},
            "collection": {"kind": "textRuns", "labels": [
                ", ".join(mark["type"] for mark in run.get("marks", ())) for run in runs]},
            "description": "Edit the words in each span. The marks, order, and block identity stay intact."}


def move_field(order, position):
    target, kind = order[position]
    successor = order[position + 1][0] if position + 1 < len(order) else None
    return {"target": target, "path": ["Update", "before"], "identity": kind,
            "current": {"present": True, "value": successor}, "types": [], "choices": [
                key for key, _ in order if key != target], "hasDefault": False,
            "description": "Move this block before the named sibling."}


def fields(model):
    result = []
    signatures = model["signatures"] if R_PLOT else None
    for view, option in owner_views(model):
        for target, groups, _, identity, value in native_targets(model, option):
            for record in schema_for(groups, target, identity, value, signatures=signatures):
                result.append({**record, "view": view} if view is not None else record)
    if KIND == "text":
        order = block_order(model)
        if len(order) > 1:
            result += [move_field(order, position) for position in range(len(order))]
        result.extend(field for block in text_blocks(model) if (field := content_field(block)) is not None)
    return result


def matching(model, change):
    if KIND == "text" and change["path"] == ["Update", "before"]:
        order = block_order(model)
        for position, (target, _) in enumerate(order):
            if target == change["target"]:
                return move_field(order, position), {}, {}
    elif KIND == "text" and change["path"] == ["Update", "content"]:
        for block in text_blocks(model):
            if block["attrs"]["id"] == change["target"] and (field := content_field(block)) is not None:
                return field, {}, block
    else:
        signatures = model["signatures"] if R_PLOT else None
        for view, option in owner_views(model):
            if view != change.get("view"):
                continue
            for target, groups, selector, identity, native in native_targets(model, option):
                if target == change["target"] and groups[0] == change["path"][0]:
                    for field in schema_for(groups, target, identity, native, signatures=signatures):
                        if field["path"] == change["path"]:
                            return field, selector, native
    raise ValueError("The native target or field is missing: " + label(change))


def label(change):
    parts = [change.get("view"), change["target"], ".".join(change["path"])]
    return " / ".join(part for part in parts if part is not None)


def finite_number(value):
    return (type(value) is int and abs(value) <= 9007199254740991 or
            type(value) is float and math.isfinite(value))


def valid_collection(collection, value):
    if collection["kind"] == "insets":
        return len(value) in collection["lengths"] and all(finite_number(item) for item in value)
    if collection["kind"] == "headerPath":
        return len(value) <= collection["max"] and all(
            type(item) is str and 0 < len(item) <= 120 and item.strip() and chr(0) not in item for item in value)
    if collection["kind"] == "textRuns":
        return len(value) == len(collection["labels"]) and all(
            type(item) is str and 0 < len(item) <= 10000 and chr(0) not in item for item in value)
    return (len(value) <= collection["max"] and all(
        type(item) is dict and set(item) == {"tag", "value"} and type(item["tag"]) is str and
        len(item["tag"]) == 4 and item["tag"].isascii() and item["tag"].isalnum() and finite_number(item["value"])
        for item in value) and len({item["tag"] for item in value}) == len(value))


def valid_value(field, value):
    if type(value) is list:
        return "collection" in field and valid_collection(field["collection"], value)
    name = type(value).__name__
    return (name in field["types"] or (name == "int" and "float" in field["types"]) or
            any(equal(value, choice) for choice in field["choices"])) and (
            name != "int" or abs(value) <= 9007199254740991) and (
            name != "float" or math.isfinite(value)) and (
            name != "str" or len(value) <= 10000 and chr(0) not in value)


def set_field(model, change, field, selector, native):
    *groups, property_name = change["path"]
    value = change["value"]
    if not valid_value(field, value):
        raise ValueError("Value does not match the installed constructor for " + label(change))
    if KIND == "text" and change["path"] == ["Update", "before"]:
        updated = engine.Update(model, target=change["target"], action="move", before=value)
        result, _, _ = matching(updated, change)
        if result["current"]["value"] != value:
            raise ValueError("TextEngine did not move the block: " + label(change))
        return updated
    if KIND == "text" and change["path"] == ["Update", "content"]:
        replacement = deepcopy(native)
        if type(value) is list:
            for run, words in zip(replacement["content"], value, strict=True):
                run["text"] = words
        else:
            record, key = content_slot(replacement)
            record[key] = value
        updated = engine.Update(model, target=change["target"], content=replacement)
        _, _, actual = matching(updated, change)
        if not equal(replacement, actual):
            raise ValueError("TextEngine did not retain the block replacement: " + label(change))
        return updated
    if R_PLOT:
        request = {**change, "selector": selector, "vector": type(value) is list,
                   "title_field": plain_title_field(change)}
        (root / "edit.json").write_text(json.dumps(request, ensure_ascii=True, allow_nan=False), encoding="utf-8")
        updated = run_r("edit")
        result, _, _ = matching(updated, change)
        if not equal(result["current"], {"present": True, "value": value}):
            raise ValueError("R PlotEngine did not apply this value: " + label(change))
        return updated
    args = {property_name: value}
    if KIND == "text":
        # TextEngine replaces the entire addressed Params object.
        args = {**native, **args}
        if "FontAxisParams" in args:
            args["FontAxisParams"] = tuple(engine.FontAxisParams(**item) for item in args["FontAxisParams"])
    for group in reversed(groups[1:]):
        args = {group: constructor(group)[0](**args)}
    if groups[0] == "HeaderPathParams" and not value:
        options = {"ColumnStyleParams": engine.ColumnStyleParams(**selector, group=None)}
    else:
        options = {groups[0]: constructor(groups[0])[0](**selector, **args)}
    if KIND == "plot" and "view" in change:
        options["view"] = change["view"]
    before = engine.Inspect(model)["values_digest"] if KIND == "table" else None
    if groups[0] == "StyleParams" and KIND == "text":
        options["target"] = change["target"]
    updated = engine.Update(model, **options)
    result, _, _ = matching(updated, change)
    if not equal(result["current"], {"present": True, "value": value}):
        raise ValueError("The owner did not apply this value: " + label(change))
    if KIND == "table" and engine.Inspect(updated)["values_digest"] != before:
        raise ValueError("A table presentation update changed the supplied values.")
    return updated


def checked_operation(change):
    if (type(change) is not dict or type(change.get("target")) is not str or
            type(change.get("path")) is not list or not 2 <= len(change["path"]) <= 5 or
            any(type(part) is not str or not part.isidentifier() for part in change["path"]) or
            ("view" in change and (KIND != "plot" or type(change["view"]) is not str or not 1 <= len(change["view"]) <= 1024)) or
            "value" not in change or type(change["value"]) not in (str, bool, int, float, list, type(None)) or
            type(change["value"]) is list and len(change["value"]) > 16):
        raise ValueError("Supply an explicit native target, Params field path, and typed value.")


def edit(model, operation, history):
    checked_operation(operation)
    change = {key: operation[key] for key in ("target", "path", "value", "view") if key in operation}
    field, selector, native = matching(model, change)
    previous = None if change["path"] == ["Update", "before"] else next(
        (item for item in history if (item.get("view"), item["target"], item["path"]) == (change.get("view"), change["target"], change["path"])), None)
    if previous:
        history.remove(previous)
    original = previous["original"] if previous else field["current"]
    if not equal(field["current"], {"present": True, "value": change["value"]}):
        model = set_field(model, change, field, selector, native)
    if not equal(original, {"present": True, "value": change["value"]}):
        history.append({**change, "original": original, "identity": field["identity"]})
    if len(history) > 100:
        raise ValueError("This component already has 100 visual overrides. Rebuild explicitly from source to start a new set.")
    return model


def replay(model, history):
    for change in history:
        checked_operation(change)
        field, selector, native = matching(model, change)
        if not equal(field["identity"], change["identity"]):
            raise ValueError("Source rebuild conflict: native target changed: " + label(change))
        if equal(field["current"], {"present": True, "value": change["value"]}):
            continue
        if not equal(field["current"], change["original"]):
            raise ValueError("Source rebuild conflict: both source and visual editing changed " + label(change))
        model = set_field(model, change, field, selector, native)
    return model


def plain_title_field(change):
    if (KIND == "plot" and MODE == "edit" and type(change) is dict and
            change.get("target") == "title" and "view" not in change and
            change.get("path") in (["TitleParams", "text"], ["TitleParams", "subtext"]) and
            type(change.get("value")) is str):
        return change["path"][1]
    return None


def title_edit_before(model, change):
    field = plain_title_field(change)
    if R_PLOT or field is None:
        return None
    option = engine.PlotOption(model)
    if type(option) is not dict or type(option.get("title")) is not dict:
        return None
    previous = option["title"].get(field)
    if type(previous) is not str or previous == change["value"]:
        return None
    expected = {**option, "title": {**option["title"], field: change["value"]}}
    return (expected, {"field": field, "previous": previous, "value": change["value"]})


def main():
    if R_PLOT:
        model = run_r("build" if MODE in ("create", "rebuild") else "inspect")
    elif MODE in ("create", "rebuild"):
        source = root / "component.py"
        sys.argv = [str(source)]
        sys.path.insert(0, str(root))
        namespace = runpy.run_path(str(source), run_name="__main__")
        if "component" not in namespace:
            raise ValueError("Assign the native PlotEngine, TableEngine, or TextEngine result to component.")
        model = namespace["component"]
        engine.Save(model, archive)
    if not R_PLOT:
        model = engine.Open(archive)
    if MODE == "inspect":
        result = {"engine": ENGINE[KIND], "fields": fields(model)}
    else:
        options = json.loads((root / "options.json").read_text(encoding="utf-8"))
        history = options["operations"]
        operation = options.get("operation")
        title = title_edit_before(model, operation)
        table_digest = (engine.Inspect(model)["values_digest"] if KIND == "table" and MODE == "edit" and
                        type(operation) is dict and operation.get("path") in (
                            ["ColumnStyleParams", "digits"], ["ColumnStyleParams", "percent"],
                            ["ColumnStyleParams", "scientific"], ["ColumnStyleParams", "grouping"],
                            ["ColumnStyleParams", "currency"]) else None)
        model = edit(model, options["operation"], history) if MODE == "edit" else replay(model, history)
        r_title = model.get("title_edit") if R_PLOT else None
        if R_PLOT:
            model = run_r("export")
        else:
            archive.unlink()
            engine.Save(model, archive)
            model = engine.Open(archive)
            engine.Export(model, root / "component.html")
        result = {"engine": ENGINE[KIND], "operations": history, "fields": fields(model)}
        if title and equal(title[0], engine.PlotOption(model)):
            result["titleEdit"] = title[1]
        if r_title is not None:
            result["titleEdit"] = r_title
        if table_digest is not None and engine.Inspect(model)["values_digest"] == table_digest:
            result["tableDisplayEdit"] = True
    (root / "result.json").write_text(json.dumps(result, ensure_ascii=True, allow_nan=False), encoding="utf-8")


if __name__ == "__main__":
    if R_PLOT:
        with (root / "r-diagnostics.txt").open("wb") as diagnostics:
            with subprocess.Popen([sys.argv[4], "--vanilla", str(root / "inspect.R"), str(root), R_ACK],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=diagnostics,
                                  encoding="utf-8", errors="replace",
                                  creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)) as R_PROCESS:
                try:
                    main()
                finally:
                    R_PROCESS.stdin.close()
                    try:
                        R_PROCESS.wait(timeout=3)
                    except subprocess.TimeoutExpired:
                        R_PROCESS.kill()
    else:
        main()
`;
