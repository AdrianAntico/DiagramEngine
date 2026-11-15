import {mkdir, mkdtemp, rm, writeFile} from "node:fs/promises";
import {basename, join} from "node:path";
import {tmpdir} from "node:os";
import {randomUUID} from "node:crypto";
import {nativePublication, readPublication} from "./analytical.mjs";
import {readBoundedFile} from "./read-file.mjs";

// Studio selects the supported authoring workflows. Field availability, types,
// defaults and enum values come from the installed public constructors.
export const plotDriver = String.raw`
import inspect
import json
import math
import sys
import typing
from dataclasses import asdict
from pathlib import Path

if sys.argv[1] in ("inspect", "build", "slides", "option"):
    import plotengine as pe

from diagramengine import (ComponentParams, Composition, CompositionParams, Diagram, EditorParams,
                           Node, NodeParams, Open, PreparePublication, Update)

# Required field roles for the prepared-input workflows Studio exposes.
FAMILIES = {
    "Lines": ("Line", ("x", "y"), ("y",)),
    "Bars": ("Bar", ("x", "y"), ("y",)),
    "Areas": ("Area", ("x", "y"), ("y",)),
    "Points": ("Scatter", ("x", "y"), ("y",)),
    "Heatmap": ("Heatmap", ("x", "y", "value"), ("value",)),
    "Pie": ("Pie", ("label", "value"), ("value",)),
    "Funnel": ("Funnel", ("label", "value"), ("value",)),
    "Candles": ("Candlestick", ("x", "open", "close", "low", "high"), ("open", "close", "low", "high")),
    "Forest": ("Forest", ("label", "estimate", "lower", "upper"), ("estimate", "lower", "upper")),
    "Histogram": ("Histogram of supplied bins", ("lower", "upper", "count"), ("lower", "upper", "count")),
}
COMPONENTS = {
    "TitleParams": ("subtext", "left", "top", "textAlign", "show", "TextStyleParams"),
    "LegendParams": ("show", "orient", "left", "top", "bottom"),
    "TooltipParams": ("show", "trigger", "confine"),
    "GridParams": ("left", "right", "top", "bottom", "containLabel"),
    "DisplayParams": ("type", "columns", "gap"),
    "AxisParams": ("axis", "name", "min", "max", "scale", "inverse", "AxisLabelParams"),
    "AxisLabelParams": ("show", "rotate", "hideOverlap", "fontSize"),
    "LineStyleParams": ("color", "type", "width", "opacity"),
    "ItemStyleParams": ("color", "opacity", "borderWidth"),
    "AreaStyleParams": ("color", "opacity"),
    "TextStyleParams": ("color", "fontSize", "fontWeight", "fontFamily"),
}
NESTED_PARAMS = {"TextStyleParams", "AxisLabelParams"}
AXIS_VALUES = {
    "axis": ("enum", ("x", "y")),
    "min": ("number", ()),
    "max": ("number", ()),
}
NUMERIC_STYLE = {
    "DisplayParams": {"columns", "gap"},
    "AxisLabelParams": {"rotate", "fontSize"},
    "LineStyleParams": {"width", "opacity"},
    "ItemStyleParams": {"opacity", "borderWidth"},
    "AreaStyleParams": {"opacity"},
}
THEMES = ("nocturne", "studio", "aurora", "editorial", "copper", "ink")


def literal_choices(annotation):
    for arg in (annotation, *typing.get_args(annotation)):
        if typing.get_origin(arg) is typing.Literal:
            return [value for value in typing.get_args(arg) if type(value) is str]
    return []


def descriptor(name):
    constructor = getattr(pe, name)
    args = inspect.signature(constructor).parameters
    hints = typing.get_type_hints(constructor)
    fields = []
    for key in COMPONENTS[name]:
        if key not in args:
            continue
        if key in COMPONENTS:
            fields.append({"name": key, "component": descriptor(key)})
            continue
        parameter = args[key]
        annotation = hints.get(key, parameter.annotation)
        signature = str(annotation)
        choices = literal_choices(annotation)
        kind = ("enum" if choices else "bool" if signature.startswith("bool") else
                "number" if signature.startswith("float") and " | str" not in signature else
                "size" if signature.startswith(("float", "str | float")) else "text")
        if name == "AxisParams" and key in AXIS_VALUES:
            kind, choices = AXIS_VALUES[key]
        if key in NUMERIC_STYLE.get(name, ()):
            kind, choices = "number", []
        if key == "color" and name in ("LineStyleParams", "ItemStyleParams", "AreaStyleParams"):
            kind, choices = "text", []
        fields.append({"name": key, "type": signature, "default": repr(parameter.default),
                       "choices": choices, "kind": kind})
    return {"name": name, "fields": fields}


def families():
    result = []
    for name, (label, required, numeric) in FAMILIES.items():
        fn = getattr(pe, name, None)
        if not callable(fn):
            continue
        args = inspect.signature(fn).parameters
        fields = [*required, *(["group"] if "group" in args else [])]
        components = [descriptor(key) for key in COMPONENTS if key in args and key not in NESTED_PARAMS
                      and (key not in ("AxisParams", "GridParams") or name not in ("Pie", "Funnel"))]
        if all(key in args for key in required) and "TitleParams" in args:
            result.append({"name": name, "label": label, "fields": fields, "numeric": numeric, "multiY": "y" in required and "y_axis" in args, "components": components})
    return result


def dataset(path):
    import polars as pl
    frame = pl.read_csv(path, infer_schema_length=None, n_rows=50001, encoding="utf8")
    if frame.height == 0 or frame.height > 50000 or not 2 <= frame.width <= 80:
        raise ValueError("Use a prepared CSV with 1 to 50,000 rows and 2 to 80 named columns.")
    return frame


def inspect_data(source):
    import tableengine as te
    frame = dataset(source)
    return {"rows": frame.height,
            "columns": [{"name": key, "type": str(dtype), "numeric": dtype.is_numeric()}
                        for key, dtype in frame.schema.items()],
            "families": families(), "themes": list(THEMES), "tableThemes": te.theme_names()}


def typed(name, supplied, description):
    available = {field["name"]: field for field in description["fields"]}
    if type(supplied) is not dict or not set(supplied) <= available.keys():
        raise ValueError("Unsupported visual setting for " + name)
    values = {}
    for field, value in supplied.items():
        spec = available[field]
        if "component" in spec:
            values[field] = typed(field, value, spec["component"])
        else:
            if (type(value) not in (bool, int, float, str) or
                    (type(value) is str and (len(value) > 200 or "\x00" in value)) or
                    (type(value) is float and not math.isfinite(value)) or
                    (spec.get("choices") and value not in spec["choices"])):
                raise ValueError("Unsupported value for " + name + "." + field)
            if spec.get("kind") == "number" and type(value) not in (int, float):
                raise ValueError("Enter a finite number for " + name + "." + field)
            if spec.get("kind") == "bool" and type(value) is not bool:
                raise ValueError("Enter true or false for " + name + "." + field)
            values[field] = value
    if name == "AxisParams" and values.get("axis") not in ("x", "y"):
        raise ValueError("Choose the x or y axis before applying axis settings.")
    return getattr(pe, name)(**values)


def call(settings, frame):
    family = next((item for item in families() if item["name"] == settings["family"]), None)
    if family is None:
        raise ValueError("Choose an available chart family.")
    if (type(settings["title"]) is not str or not settings["title"].strip()
            or len(settings["title"]) > 200 or settings["theme"] not in THEMES):
        raise ValueError("Supply a chart title and choose a theme.")
    mappings = settings["mappings"]
    required = set(family["fields"]) - {"group"}
    allowed = set(family["fields"]) | ({"y_axis"} if family["multiY"] else set())
    if type(mappings) is not dict or not required <= mappings.keys() or not mappings.keys() <= allowed:
        raise ValueError("Choose a prepared column for each required field.")
    for field, value in mappings.items():
        if field == "y_axis":
            continue
        columns = value if field == "y" and family["multiY"] and type(value) is list else [value]
        if (not 1 <= len(columns) <= 8 or
                any(type(column) is not str or column not in frame.columns for column in columns)
                or len(set(columns)) != len(columns)):
            raise ValueError("Choose distinct prepared columns for " + field + ".")
        if field in family["numeric"] and any(not frame.schema[column].is_numeric() for column in columns):
            raise ValueError("Choose numeric columns for " + field + ".")
    if "y_axis" in mappings:
        columns = mappings["y"] if type(mappings["y"]) is list else [mappings["y"]]
        axes = mappings["y_axis"]
        if (type(axes) is not list or len(axes) != len(columns)
                or any(type(axis) is not int or axis not in (0, 1) for axis in axes)):
            raise ValueError("Assign a primary or secondary axis to each Y column.")
    supplied = settings["components"]
    registry = {item["name"]: item for item in family["components"]}
    if type(supplied) is not dict or not set(supplied) <= registry.keys():
        raise ValueError("Choose settings supported by this chart.")
    display = supplied.get("DisplayParams")
    if isinstance(display, dict) and display.get("type", "single") != "single" and "group" not in mappings:
        raise ValueError("Choose a group field to use a partitioned display.")
    params = {name: typed(name, value, registry[name]) for name, value in supplied.items()
              if name != "TitleParams"}
    title = supplied.get("TitleParams", {})
    typed("TitleParams", title, registry["TitleParams"])
    supplied = {**supplied, "TitleParams": {**title, "text": settings["title"]}}
    params["TitleParams"] = typed("TitleParams", supplied["TitleParams"],
                                  {"fields": [*registry["TitleParams"]["fields"], {"name": "text"}]})
    chart = getattr(pe, family["name"])(data=frame, **mappings, theme=settings["theme"], height=440, **params)
    return chart, supplied


def python_component(name, value):
    args = ", ".join(f"{key}={python_component(key, item) if type(item) is dict else repr(item)}"
                     for key, item in value.items())
    return f"pe.{name}({args})"


def r_value(value):
    if type(value) is list:
        return "c(" + ", ".join(r_value(item) for item in value) + ")"
    if type(value) is bool:
        return "TRUE" if value else "FALSE"
    return json.dumps(value, ensure_ascii=False)


def r_component(name, values):
    args = ", ".join(f"{key} = {r_component(key, item) if type(item) is dict else r_value(item)}"
                     for key, item in values.items())
    return f"PlotEngine::{name}({args})"


def build(directory, key, replace_key):
    root = Path(directory)
    settings = json.loads((root / "settings.json").read_text(encoding="utf-8"))
    source = root / (key + ".csv")
    chart, supplied = call(settings, dataset(source))
    archive, html, script = (key + suffix for suffix in (".json", ".html", ".py"))
    pe.Save(chart, root / archive)
    pe.Export(chart, root / html)
    if not (root / html).is_file():
        raise ValueError("This installed PlotEngine build did not provide a standalone chart preview.")
    args = ["    data=data,",
            *(f"    {field}={column!r}," for field, column in settings["mappings"].items()),
            f"    theme={settings['theme']!r},", "    height=440,",
            *(f"    {name}={python_component(name, values)}," for name, values in supplied.items())]
    (root / script).write_text("\n".join([
        "from pathlib import Path", "import plotengine as pe", "import polars as pl", "",
        f"data = pl.read_csv(Path(__file__).with_name({source.name!r}), infer_schema_length=None, encoding='utf8')",
        f"chart = pe.{settings['family']}(", *args, ")", "",
    ]), encoding="utf-8")
    r_script = key + ".R"
    r_args = ["  data = data", *(f"  {key} = {r_value(value)}" for key, value in settings["mappings"].items()),
              f"  theme = {r_value(settings['theme'])}", "  height = 440",
              *(f"  {name} = {r_component(name, value)}" for name, value in supplied.items())]
    (root / r_script).write_text("\n".join([
        f"data <- data.table::fread({r_value(source.name)}, encoding = \"UTF-8\")",
        f"chart <- PlotEngine::{settings['family']}(", ",\n".join(r_args), ")", "",
    ]), encoding="utf-8")
    recipe = key + "-authoring.json"
    (root / recipe).write_text(json.dumps(settings, ensure_ascii=True), encoding="utf-8")
    publish(root, key, replace_key, "plot", settings["title"], 510,
            [archive, source.name, script, r_script, recipe])


def size_board(doc, panels):
    panels = [asdict(panel) if isinstance(panel, ComponentParams) else panel for panel in panels]
    if not all(panel["node"] == panel["id"] + "-anchor" and
               panel["source"] == panel["id"] + ".html" for panel in panels):
        return doc
    anchors = {panel["node"] for panel in panels}
    nodes = [node["NodeParams"] for node in doc["nodes"] if node["id"] in anchors]
    if len(nodes) != len(anchors) or any(node["parent"] is not None for node in nodes):
        return doc
    # Include space for the native reader header and status outside the canvas.
    height = min(2000, max(680, math.ceil(max(node["y"] + node["height"] for node in nodes)) + 160))
    params = doc["EditorParams"]
    return doc if params["height"] == height else Update(doc, EditorParams=EditorParams(**{**params, "height": height}))


def publish(root, key, replace_key, kind, title, height, artifacts, replacements=None):
    prior = root / "prior.json"
    if prior.exists():
        meta = json.loads((root / "prior-files.json").read_text(encoding="utf-8"))
        composition = Open(prior)
        doc, panels, bindings, options = (composition[name] for name in ("diagram", "components", "bindings", "options"))
        retained, evidence = meta["files"], meta["evidence"]
    else:
        doc = Diagram([], title="Analytical workspace", id=key + "-board",
                      EditorParams=EditorParams(toolbar=False, palette=False, inspector=False, minimap=False))
        panels, bindings, options = [], [], CompositionParams()
        retained, evidence = [], {}
    if replacements is not None:
        for panel in panels:
            if panel["id"] in replacements:
                panel["title"] = replacements[panel["id"]]
    elif replace_key:
        panel = next(item for item in panels if item["id"] == key)
        panel["title"] = title
    else:
        node = key + "-anchor"
        bottom = max((n["NodeParams"]["y"] + n["NodeParams"]["height"]
                      for n in doc["nodes"] if n["NodeParams"]["parent"] is None), default=0)
        doc = Update(doc, nodes=[Node(node, "", NodeParams=NodeParams(x=24, y=bottom + 24, width=920, height=height))])
        panels.append(ComponentParams(key, node, kind, key + ".html", title, height=height))
    updated = Composition(size_board(doc, panels), panels, bindings=bindings, CompositionParams=options)
    manifest = PreparePublication(updated, root, files=[*retained, *artifacts], evidence=evidence)
    (root / "handoff.json").write_text(json.dumps(manifest, ensure_ascii=True), encoding="utf-8")


def text_sources(root, key, settings):
    block_calls = {"heading": "Heading", "paragraph": "Paragraph", "emphasis": "Paragraph",
                   "code": "Code", "equation": "Equation"}
    python_lines = ["import textengine as te", "", "document = te.Text("]
    r_lines = ["document <- TextEngine::Text("]
    for block in settings["blocks"]:
        kind, identifier = block["kind"], block["id"]
        fn = block_calls[kind]
        text, r_text = repr(block["text"]), r_value(block["text"])
        if kind == "emphasis":
            text = f"[te.Span({text}, bold=True)]"
            r_text = f"list(TextEngine::Span({r_text}, bold = TRUE))"
        pyargs = [text, *(["level=2"] if kind == "heading" else []), f"id={identifier!r}"]
        rargs = [r_text, *(["level = 2"] if kind == "heading" else []), f"id = {r_value(identifier)}"]
        python_lines.append(f"    te.{fn}({', '.join(pyargs)}),")
        r_lines.append(f"  TextEngine::{fn}({', '.join(rargs)}),")
    python_lines.extend([f"    title={settings['title']!r},", f"    id={key!r},"])
    r_lines.extend([f"  title = {r_value(settings['title'])},", f"  id = {r_value(key)},"])
    values = settings.get("TypographyParams", {})
    pyargs = ", ".join(f"{field}={value!r}" for field, value in values.items())
    rargs = ", ".join(f"{field} = {r_value(value)}" for field, value in values.items())
    python_lines.extend([f"    TypographyParams=te.TypographyParams({pyargs}),", ")", ""])
    r_lines.extend([f"  TypographyParams = TextEngine::TypographyParams({rargs})", ")", ""])
    return write_sources(root, key, python_lines, r_lines)


def write_sources(root, key, python_lines, r_lines):
    python_source, r_source = key + ".py", key + ".R"
    (root / python_source).write_text("\n".join(python_lines), encoding="utf-8")
    (root / r_source).write_text("\n".join(r_lines), encoding="utf-8")
    return [python_source, r_source]


def build_text(directory, key, replace_key):
    import textengine as te
    root = Path(directory)
    settings = json.loads((root / "settings.json").read_text(encoding="utf-8"))
    title, blocks = settings["title"], settings["blocks"]
    if type(title) is not str or not title.strip() or len(title) > 200 or type(blocks) is not list or not 1 <= len(blocks) <= 40:
        raise ValueError("Supply a title and one to forty text blocks.")
    constructors = {
        "heading": lambda text, attrs: te.Heading(text, level=2, **attrs),
        "paragraph": lambda text, attrs: te.Paragraph(text, **attrs),
        "emphasis": lambda text, attrs: te.Paragraph([te.Span(text, bold=True)], **attrs),
        "code": lambda text, attrs: te.Code(text, **attrs),
        "equation": lambda text, attrs: te.Equation(text, **attrs),
    }
    component = []
    used = set()
    for item in blocks:
        kind, text, id = item["kind"], item["text"], item["id"]
        if (kind not in constructors or type(text) is not str or not text.strip() or len(text) > 10000
                or type(id) is not str or not id.startswith(key + "-") or id in used):
            raise ValueError("Each text block needs a supported type, text and a distinct identity.")
        used.add(id)
        component.append(constructors[kind](text, {"id": id}))
    typography = settings.get("TypographyParams", {})
    if type(typography) is not dict or not set(typography) <= {"font_family", "font_size", "line_height", "align"}:
        raise ValueError("Choose supported text typography.")
    doc = te.Text(*component, title=title, id=key, TypographyParams=te.TypographyParams(**typography))
    archive, html, recipe = key + ".json", key + ".html", key + "-authoring.json"
    te.Save(doc, root / archive)
    te.Export(doc, root / html)
    (root / recipe).write_text(json.dumps(settings, ensure_ascii=True), encoding="utf-8")
    publish(root, key, replace_key, "text", title, 380, [archive, recipe, *text_sources(root, key, settings)])


def table_sources(root, key):
    # The native archive is authoritative, including later column and formatting edits.
    archive = key + ".json"
    return write_sources(root, key,
        ["from pathlib import Path", "import tableengine as te",
         f"table = te.Open(Path(__file__).with_name({archive!r}))", ""],
        [f"table <- TableEngine::Open({r_value(archive)})", ""])


def build_table(directory, key, replace_key, replace_data):
    import tableengine as te
    root = Path(directory)
    settings = json.loads((root / "settings.json").read_text(encoding="utf-8"))
    source = root / (key + ".csv")
    title, density = settings["title"], settings["density"]
    if type(title) is not str or not title.strip() or len(title) > 200:
        raise ValueError("Enter a table title.")
    if density not in ("compact", "comfortable"):
        raise ValueError("Choose a supported table density.")
    interaction = settings["interactions"]
    if (type(interaction) is not dict or set(interaction) != {"sorting", "filtering", "search", "pagination"}
            or any(type(value) is not bool for value in interaction.values())):
        raise ValueError("Choose supported table interactions.")
    options = {"title": title, "density": density, "InteractionParams": te.InteractionParams(**interaction)}
    theme = settings.get("theme")
    if theme is not None:
        if theme not in te.theme_names():
            raise ValueError("Choose a TableEngine theme.")
        options["theme"] = theme
    prior = root / "prior-table.json"
    if prior.exists():
        model = te.Open(prior)
        if replace_data:
            options["data"] = dataset(source)
        model = te.Update(model, **options)
    else:
        model = te.Table(dataset(source), **options)
    archive, html, recipe = key + ".json", key + ".html", key + "-authoring.json"
    te.Save(model, root / archive)
    te.Export(model, root / html)
    (root / recipe).write_text(json.dumps(settings, ensure_ascii=True), encoding="utf-8")
    publish(root, key, replace_key, "table", title, 435,
            [archive, recipe, source.name, *table_sources(root, key)])


def source_chart_slide(chart, key, title):
    option = pe.PlotOption(chart)
    datasets = option.get("dataset", [])
    series = option.get("series", [])
    if (not isinstance(datasets, list) or len(datasets) != 1 or not isinstance(series, list)
            or not 1 <= len(series) <= 12 or option.get("baseOption") or option.get("options")):
        raise ValueError(f"{title}: editable slides require a single native plot and one supplied dataset.")
    data = datasets[0].get("source")
    kind = series[0].get("type")
    if type(data) is not dict or kind not in ("line", "bar"):
        raise ValueError(f"{title}: only native line and bar charts with column data have automatic editable slides.")
    result, seen = [], set()
    x_column = y_column = None
    for item in series:
        binding = item.get("encode", {})
        x, y = binding.get("x"), binding.get("y")
        name = item.get("name")
        if (item.get("type") != kind or item.get("stack") or item.get("datasetIndex", 0) != 0
                or item.get("datasetId", datasets[0].get("id")) != datasets[0].get("id")
                or item.get("xAxisIndex", 0) != 0 or item.get("yAxisIndex", 0) != 0
                or type(name) is not str or name in seen or type(x) is not str or type(y) is not str
                or (x_column is not None and x != x_column) or x not in data or y not in data):
            raise ValueError(f"{title}: editable slide series need unique names and a common primary categorical axis.")
        x_column = x
        y_column = y if y_column is None else y_column
        seen.add(name)
        values = data[y]
        if (type(values) is not list or not all(type(value) in (int, float) and math.isfinite(value) for value in values)):
            raise ValueError(f"{title}: editable slides require finite supplied series values.")
        result.append({"name": name, "values": values})
    axes = option.get("xAxis")
    axes = [axes] if isinstance(axes, dict) else axes
    if not isinstance(axes, list) or len(axes) != 1 or axes[0].get("type") != "category":
        raise ValueError(f"{title}: automatic editable charts require a categorical X axis.")
    labels = data[x_column]
    if (type(labels) is not list or not 1 <= len(labels) <= 100
            or any(type(item) not in (str, int, float) or (type(item) is float and not math.isfinite(item)) for item in labels)
            or any(len(item["values"]) != len(labels) for item in result)):
        raise ValueError(f"{title}: editable slides require up to 100 matching supplied category labels.")
    labels = list(map(str, labels))
    if len(set(labels)) != len(labels):
        raise ValueError(f"{title}: duplicate categories need an explicit slide representation.")
    if len({item["encode"]["y"] for item in series}) > 1:
        y_column = ""
    return {"id": key, "kind": kind, "categories": labels, "category_title": x_column,
            "value_title": y_column, "series": result}


def slide_representations(directory):
    import csv
    import tableengine as te
    import textengine as text
    root = Path(directory)
    panels = json.loads((root / "panels.json").read_text(encoding="utf-8"))
    result = []
    for panel in panels:
        key, kind, title = panel["id"], panel["kind"], panel["title"]
        native = root / (key + ".json")
        if kind == "plot":
            recipe = root / (key + "-authoring.json")
            if not recipe.exists():
                result.append(source_chart_slide(pe.Open(native), key, title))
                continue
            settings = json.loads(recipe.read_text(encoding="utf-8"))
            family = settings["family"]
            if family not in ("Lines", "Bars"):
                raise ValueError(f"{title}: editable PowerPoint supports native bar and line charts.")
            if settings["components"].get("DisplayParams", {}).get("type", "single") != "single":
                raise ValueError(f"{title}: use a single grouped chart for editable PowerPoint.")
            frame = pe.Open(native).data()
            mapping = settings["mappings"]
            x, y, group = mapping["x"], mapping["y"], mapping.get("group")
            if type(y) is list or any(axis != 0 for axis in mapping.get("y_axis", ())):
                raise ValueError(f"{title}: editable slides currently require one Y column on the primary axis.")
            categories, categories_seen, grouped = [], set(), {}
            columns = list(dict.fromkeys([x, y, *([group] if group else [])]))
            for row in frame.select(columns).iter_rows(named=True):
                label, value, group_value = row[x], row[y], row[group] if group else y
                if (label is None or group_value is None or type(value) not in (float, int)
                        or not math.isfinite(value)):
                    raise ValueError(f"{title}: editable slides require supplied categories and finite values.")
                category, series = str(label), str(group_value)
                if category not in categories_seen:
                    if len(categories) >= 100:
                        raise ValueError(f"{title}: an editable slide chart supports at most 100 categories.")
                    categories.append(category)
                    categories_seen.add(category)
                if series not in grouped and len(grouped) >= 12:
                    raise ValueError(f"{title}: an editable slide chart supports at most 12 series.")
                values = grouped.setdefault(series, {})
                if category in values:
                    raise ValueError(f"{title}: more than one observation per category and series. No aggregation was applied.")
                values[category] = value
            if any(len(series) != len(categories) for series in grouped.values()):
                raise ValueError(f"{title}: each series needs the same supplied categories.")
            result.append({"id": key, "kind": "bar" if family == "Bars" else "line",
                           "categories": categories, "category_title": x, "value_title": y,
                           "series": [{"name": name, "values": [values[label] for label in categories]}
                                      for name, values in grouped.items()]})
        elif kind == "table":
            model = te.Open(native)
            info = te.Inspect(model)
            if info["nrow"] > 25 or info["ncol"] > 12:
                raise ValueError(f"{title}: an editable slide table supports up to 25 rows and 12 columns.")
            csv_path = root / (key + "-office.csv")
            te.Export(model, csv_path, format="csv")
            with csv_path.open(encoding="utf-8", newline="") as stream:
                header, *rows = list(csv.reader(stream))
            result.append({"id": key, "columns": header, "rows": rows})
        else:
            blocks = text.Open(native)["content"]["content"]
            paragraphs = []
            for block in blocks:
                if block["type"] not in ("heading", "paragraph", "codeBlock"):
                    raise ValueError(f"{title}: editable PowerPoint cannot convert {block['type']} to a native text block.")
                if any(span.get("marks") and (block["type"] != "heading" or
                       any(mark["type"] != "bold" for mark in span["marks"])) or span["type"] != "text"
                       for span in block["content"]):
                    raise ValueError(f"{title}: styled inline text requires an explicit slide representation.")
                paragraphs.append("".join(span["text"] for span in block["content"]))
            result.append({"id": key, "paragraphs": paragraphs, "bold_first": blocks[0]["type"] == "heading"})
    print(json.dumps(result, ensure_ascii=True, allow_nan=False))


def organize(directory, key):
    root = Path(directory)
    prior = Open(root / "prior.json")
    action = json.loads((root / "settings.json").read_text(encoding="utf-8"))
    panels = prior["components"]
    index = next(i for i, panel in enumerate(panels) if panel["id"] == key)
    native = prior["diagram"]
    if action == "remove":
        panel = panels.pop(index)
        native = Update(native, remove_nodes=[panel["node"]])
    else:
        neighbor = index + (-1 if action == "earlier" else 1)
        panels[index], panels[neighbor] = panels[neighbor], panels[index]
    value = Composition(size_board(native, panels), panels, prior["bindings"], prior["options"])
    meta = json.loads((root / "prior-files.json").read_text(encoding="utf-8"))
    manifest = PreparePublication(value, root, files=meta["files"], evidence=meta["evidence"])
    (root / "handoff.json").write_text(json.dumps(manifest, ensure_ascii=True), encoding="utf-8")


def layout_board(directory):
    root = Path(directory)
    prior = Open(root / "prior.json")
    scheme = json.loads((root / "settings.json").read_text(encoding="utf-8"))
    canvas = prior["diagram"]
    panels = prior["components"]
    anchors = {node["id"]: node for node in canvas["nodes"]}
    width, gap, y = 900, 24, 24
    groups = [[panel] for panel in panels] if scheme == "stack" else []
    if scheme != "stack":
        start = 1 if scheme == "lead" else 0
        if start:
            groups.append(panels[:1])
        groups.extend(panels[i:i+2] for i in range(start, len(panels), 2))
    for row in groups:
        column_width = (width - (len(row) - 1) * gap) / len(row)
        row_height = 0
        for i, panel in enumerate(row):
            node = anchors[panel["node"]]
            params = node["NodeParams"]
            if params["parent"] is not None:
                raise ValueError("Layout presets require top-level panel anchors.")
            row_height = max(row_height, params["height"])
            placement = NodeParams(**{**params, "x": 24 + i * (column_width + gap),
                                      "y": y, "width": column_width})
            canvas = Update(canvas, target=node["id"], NodeParams=placement)
        y += row_height + gap
    value = Composition(size_board(canvas, panels), panels, prior["bindings"], prior["options"])
    meta = json.loads((root / "prior-files.json").read_text(encoding="utf-8"))
    manifest = PreparePublication(value, root, files=meta["files"], evidence=meta["evidence"])
    (root / "handoff.json").write_text(json.dumps(manifest, ensure_ascii=True), encoding="utf-8")


def arrange(directory, key):
    root = Path(directory)
    settings = json.loads((root / "settings.json").read_text(encoding="utf-8"))
    prior = Open(root / "prior.json")
    panel = next((item for item in prior["components"] if item["id"] == key), None)
    if panel is None:
        raise ValueError("Choose an existing board component.")
    native = prior["diagram"]
    node = next(item for item in native["nodes"] if item["id"] == panel["node"])
    if node["NodeParams"]["parent"] is not None:
        raise ValueError("Use DiagramEngine to place a panel attached inside a group.")
    if (type(settings) is not dict or set(settings) != {"x", "y", "width", "height"} or
            any(type(settings[name]) not in (int, float) or not math.isfinite(settings[name])
                for name in settings) or
            not 0 <= settings["x"] <= 12000 or not 0 <= settings["y"] <= 12000 or
            not 120 <= settings["width"] <= 4000 or not 100 <= settings["height"] <= 1600):
        raise ValueError("Enter positions from 0 to 12,000 and positive panel dimensions.")
    params = NodeParams(**{**node["NodeParams"], **settings})
    updated = Update(native, target=node["id"], NodeParams=params)
    value = Composition(size_board(updated, prior["components"]), prior["components"], prior["bindings"], prior["options"])
    meta = json.loads((root / "prior-files.json").read_text(encoding="utf-8"))
    manifest = PreparePublication(value, root, files=meta["files"], evidence=meta["evidence"])
    (root / "handoff.json").write_text(json.dumps(manifest, ensure_ascii=True), encoding="utf-8")


def native_artifacts(root, key, settings):
    is_r = settings["language"] == "r"
    plot_r = is_r and settings["kind"] == "plot"
    files = [key + (".rds" if plot_r else ".json"), key + (".R" if is_r else ".py"), key + "-native-authoring.json"]
    if plot_r:
        files += [f.relative_to(root).as_posix() for f in (root / (key + ".html")).rglob("*") if f.is_file()]
    return files


if sys.argv[1] == "inspect":
    print(json.dumps(inspect_data(Path(sys.argv[2])), ensure_ascii=True))
elif sys.argv[1] == "build":
    build(sys.argv[2], sys.argv[3], sys.argv[4] == "replace")
elif sys.argv[1] == "text":
    build_text(sys.argv[2], sys.argv[3], sys.argv[4] == "replace")
elif sys.argv[1] == "table":
    build_table(sys.argv[2], sys.argv[3], sys.argv[4] == "replace", (Path(sys.argv[2]) / "replace-data").exists())
elif sys.argv[1] == "native":
    root = Path(sys.argv[2])
    key = sys.argv[3]
    settings = json.loads((root / "settings.json").read_text(encoding="utf-8"))
    publish(root, key, sys.argv[4] == "replace", settings["kind"], settings["title"], 440, native_artifacts(root, key, settings))
elif sys.argv[1] == "native-batch":
    root = Path(sys.argv[2])
    items = json.loads((root / "settings.json").read_text(encoding="utf-8"))
    artifacts = [path for item in items for path in native_artifacts(root, item["id"], item)]
    publish(root, None, False, None, None, None, artifacts, {item["id"]: item["title"] for item in items})
elif sys.argv[1] == "slides":
    slide_representations(sys.argv[2])
elif sys.argv[1] == "arrange":
    arrange(sys.argv[2], sys.argv[3])
elif sys.argv[1] == "layout":
    layout_board(sys.argv[2])
elif sys.argv[1] == "organize":
    organize(sys.argv[2], sys.argv[3])
elif sys.argv[1] == "option":
    print(json.dumps(pe.PlotOption(pe.Open(sys.argv[2])), ensure_ascii=True, allow_nan=False))
`;

const csvLimit = 2 * 1024 * 1024;
const authoredKey = /^(plot|text|table)-[a-f0-9]{32}$/;

export function fileIn(publication, path) {
  const index = publication?.manifest.artifacts.findIndex(record => record.path === path) ?? -1;
  if (index < 0) throw Error("This chart does not include " + path + ".");
  return Buffer.from(publication.assets[index], "base64");
}

export function isAuthoredComponent(publication, id, kind) {
  return typeof id === "string" && authoredKey.test(id) && id.startsWith(kind + "-") &&
    publication?.manifest.components.some(item => item.id === id && item.kind === kind && item.source === id + ".html") &&
    publication.manifest.artifacts.some(item => item.path === id + "-authoring.json");
}

export function isSourceAuthored(publication, id, kind) {
  return typeof id === "string" && /^native-[a-f0-9]{32}$/.test(id) &&
    publication?.manifest.components.some(panel => panel.id === id && panel.kind === kind && panel.source === id + ".html") &&
    publication.manifest.artifacts.some(file => file.path === id + "-native-authoring.json");
}

export const isAuthoredPlot = (publication, id) => isAuthoredComponent(publication, id, "plot");

export function authoredText(publication, id) {
  if (!isAuthoredComponent(publication, id, "text"))
    throw Error("Choose a component created in Text Studio.");
  return JSON.parse(fileIn(publication, id + "-authoring.json"));
}

export function authoredPlot(publication, id) {
  if (!isAuthoredPlot(publication, id))
    throw Error("Choose a chart created in Plot Studio.");
  const recipe = JSON.parse(fileIn(publication, id + "-authoring.json"));
  return {recipe, data: fileIn(publication, id + ".csv"), name: recipe.fileName};
}

async function describe(data, run) {
  const work = await mkdtemp(join(tmpdir(), "studio-plot-data-"));
  try {
    const file = join(work, "data.csv");
    await writeFile(file, data);
    return JSON.parse(await run("inspect", file));
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

export async function inspectPlotData(input, run) {
  const data = await readBoundedFile(input, csvLimit, "Prepared CSV");
  return {name: basename(input), metadata: await describe(data, run), data};
}

export async function inspectAuthoredPlot(publication, id, run) {
  const {recipe, data, name} = authoredPlot(publication, id);
  return {name, recipe, metadata: await describe(data, run)};
}

function validateRecipe(recipe) {
  if (!recipe || typeof recipe !== "object" || Array.isArray(recipe) ||
      Object.keys(recipe).length !== 5 ||
      !["family", "theme", "title"].every(key => typeof recipe[key] === "string" && recipe[key].length <= 200) ||
      !["mappings", "components"].every(key => recipe[key] && typeof recipe[key] === "object" && !Array.isArray(recipe[key])) ||
      Buffer.byteLength(JSON.stringify(recipe)) > 32 * 1024)
    throw Error("Supply chart family, theme, title, field mappings, and typed components.");
}

export async function inspectAuthoredTable(publication, id, run) {
  if (!isAuthoredComponent(publication, id, "table"))
    throw Error("Choose a component created in Table Studio.");
  const recipe = JSON.parse(fileIn(publication, id + "-authoring.json"));
  return {name: recipe.fileName, recipe, metadata: await describe(fileIn(publication, id + ".csv"), run)};
}

export function buildTablePublication(publication, input, recipe, run, previous) {
  if (!recipe || typeof recipe.title !== "string" || typeof recipe.density !== "string" ||
      !recipe.interactions || Buffer.byteLength(JSON.stringify(recipe)) > 8192)
    throw Error("Supply a title, density and table interactions.");
  if (previous && !isAuthoredComponent(publication, previous, "table"))
    throw Error("Choose a component created in Table Studio.");
  const prior = previous ? JSON.parse(fileIn(publication, previous + "-authoring.json")) : null;
  const authored = input ?? (previous ? {name: prior.fileName, data: fileIn(publication, previous + ".csv")} : null);
  if (!authored) throw Error("Import a prepared CSV before building the table.");
  return buildPublication(publication, "table", {...recipe, fileName: authored.name}, run, previous,
    async (work, id) => {
      await writeFile(join(work, id + ".csv"), authored.data);
      if (previous) {
        await writeFile(join(work, "prior-table.json"), fileIn(publication, previous + ".json"));
        if (input) await writeFile(join(work, "replace-data"), "");
      }
    });
}

export async function buildPlotPublication(publication, input, recipe, run, previous) {
  validateRecipe(recipe);
  const authored = input ?? (previous ? authoredPlot(publication, previous) : null);
  if (!authored) throw Error("Import a prepared CSV before building the chart.");
  if (previous) authoredPlot(publication, previous);
  return buildPublication(publication, "plot", {...recipe, fileName: authored.name}, run, previous,
    async (work, id) => writeFile(join(work, id + ".csv"), authored.data));
}

export function buildTextPublication(publication, recipe, run, previous) {
  if (!recipe || typeof recipe.title !== "string" || !Array.isArray(recipe.blocks) ||
      Buffer.byteLength(JSON.stringify(recipe)) > 256 * 1024)
    throw Error("Supply a title and typed text blocks.");
  if (previous) authoredText(publication, previous);
  return buildPublication(publication, "text", recipe, run, previous);
}

export function layoutBoard(publication, scheme, run) {
  if (!publication || !["stack", "columns", "lead"].includes(scheme))
    throw Error("Choose a supported layout and a populated page.");
  if (!publication.manifest.components.every(panel =>
      isAuthoredComponent(publication, panel.id, panel.kind) || isSourceAuthored(publication, panel.id, panel.kind)))
    throw Error("Apply page layouts to boards authored in Studio.");
  return buildPublication(publication, "layout", scheme, run);
}

export function arrangeBoardPanel(publication, id, geometry, run) {
  if (!publication?.manifest.components.some(panel => panel.id === id))
    throw Error("Choose an existing board component.");
  return buildPublication(publication, "arrange", geometry, run, id);
}

async function duplicateAuthoredPanel(publication, panel, run) {
  if (!isAuthoredComponent(publication, panel.id, panel.kind))
    throw Error("Duplicate imported panels in their original owner package.");
  const recipe = JSON.parse(fileIn(publication, panel.id + "-authoring.json"));
  const title = panel.title.slice(0, 193) + " (copy)";
  if (panel.kind === "text") {
    return buildTextPublication(publication, {...recipe, title, blocks: recipe.blocks.map(({id, ...block}) => block)}, run, null);
  }
  const data = fileIn(publication, panel.id + ".csv");
  if (panel.kind === "plot")
    return buildPlotPublication(publication, {name: recipe.fileName, data}, {...recipe, title}, run, null);
  return buildPublication(publication, "table", {...recipe, title}, run, null, async (work, id) => {
    await writeFile(join(work, id + ".csv"), data);
    await writeFile(join(work, "prior-table.json"), fileIn(publication, panel.id + ".json"));
  });
}

export async function organizeBoard(publication, id, action, run) {
  const panels = publication?.manifest.components ?? [];
  const index = panels.findIndex(panel => panel.id === id);
  if (index < 0 || !["earlier", "later", "duplicate", "remove"].includes(action))
    throw Error("Choose a board panel and a supported operation.");
  if (action === "duplicate") return duplicateAuthoredPanel(publication, panels[index], run);
  if (action === "remove") {
    if (!isAuthoredComponent(publication, id, panels[index].kind) &&
        !isSourceAuthored(publication, id, panels[index].kind))
      throw Error("Remove imported components through their original publication.");
    if (panels.length === 1) return {id, publication: null};
  } else if ((action === "earlier" && index === 0) ||
             (action === "later" && index + 1 === panels.length)) {
    throw Error("The panel is already at the end of this direction.");
  }
  return buildPublication(publication, "organize", action, run, id);
}

export function boardPanelGeometry(publication, id) {
  const panel = publication?.manifest.components.find(item => item.id === id);
  if (!panel) throw Error("Choose an existing board component.");
  const native = JSON.parse(nativePublication(publication));
  const node = native.diagram.nodes.find(item => item.id === panel.node);
  if (!node) throw Error("The component has no placement anchor.");
  const {x, y, width, height, parent} = node.NodeParams;
  return parent === null ? {x, y, width, height} : null;
}

export async function buildPublication(publication, kind, recipe, run, previous, stage) {
  const work = await mkdtemp(join(tmpdir(), "studio-component-"));
  try {
    const id = previous || kind + "-" + randomUUID().replaceAll("-", "");
    const settings = kind === "text" ? {...recipe, blocks: recipe.blocks.map(block =>
      ({...block, id: block.id || id + "-" + randomUUID().replaceAll("-", "")}))} : recipe;
    await writeFile(join(work, "settings.json"), JSON.stringify(settings));
    if (stage) await stage(work, id);
    if (publication) {
      await writeFile(join(work, "prior.json"), nativePublication(publication));
      const {manifest} = publication;
      const keepComponents = kind === "arrange" || kind === "layout" || (kind === "organize" && recipe !== "remove");
      const removed = keepComponents ? [] : kind === "native-batch" ? recipe.map(item => item.id) : [id];
      const replaced = new Set(removed.flatMap(key =>
        [".csv", ".json", ".rds", ".html", ".py", ".R", "-authoring.json", "-native-authoring.json"].map(suffix => key + suffix)));
      const retained = [];
      for (const [index, {path}] of manifest.artifacts.entries()) {
        if (path === manifest.entry || path === manifest.native || replaced.has(path) || removed.some(key => path.startsWith(key + ".html/"))) continue;
        const parts = path.split("/");
        await mkdir(join(work, ...parts.slice(0, -1)), {recursive: true});
        await writeFile(join(work, ...parts), Buffer.from(publication.assets[index], "base64"));
        retained.push(path);
      }
      await writeFile(join(work, "prior-files.json"), JSON.stringify({
        files: retained,
        evidence: Object.fromEntries(manifest.components
          .filter(item => !(kind === "organize" && recipe === "remove" && item.id === id))
          .map(item => [item.id, item.evidence_ids])),
      }));
    }
    await run(kind === "plot" ? "build" : kind, work, id, previous ? "replace" : "append");
    return {id, publication: await readPublication(join(work, "handoff.json"), work, publication)};
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

export async function readPlotOptions(publication, id, run) {
  authoredPlot(publication, id);
  const work = await mkdtemp(join(tmpdir(), "studio-plot-inspect-"));
  try {
    const archive = join(work, "plot.json");
    await writeFile(archive, fileIn(publication, id + ".json"));
    return await run("option", archive);
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

export function readAuthoredSource(publication, id, language) {
  const panel = publication?.manifest.components.find(item => item.id === id);
  if (!panel || !isAuthoredComponent(publication, id, panel.kind) || !["r", "python"].includes(language))
    throw Error("Choose an authored panel and a source language.");
  const path = id + (language === "r" ? ".R" : ".py");
  const entry = publication.manifest.artifacts.find(item => item.path === path);
  if (!entry) throw Error("This panel does not include source in that language.");
  if (entry.bytes > 1024 * 1024) throw Error("Export this panel to inspect its source files.");
  return new TextDecoder("utf-8", {fatal: true}).decode(fileIn(publication, path));
}

export async function exportAuthoredComponent(publication, id, folder, includeSettings = true) {
  const kind = publication?.manifest.components.find(panel => panel.id === id)?.kind;
  if (!isAuthoredComponent(publication, id, kind))
    throw Error("Choose a component created in Unified Studio.");
  const suffixes = {plot: [".csv", ".json", ".html", ".py", ".R"],
    table: [".csv", ".json", ".html"], text: [".json", ".html"]}[kind];
  if (kind !== "plot") {
    for (const suffix of [".py", ".R"])
      if (publication.manifest.artifacts.some(item => item.path === id + suffix)) suffixes.push(suffix);
  }
  if (includeSettings) suffixes.push("-authoring.json");
  const artifacts = suffixes.map(suffix => [id + suffix, fileIn(publication, id + suffix)]);
  await mkdir(folder);
  try {
    for (const [name, contents] of artifacts) await writeFile(join(folder, name), contents, {flag: "wx"});
  } catch (error) {
    await rm(folder, {recursive: true, force: true});
    throw error;
  }
}


export async function authoredSlideRepresentations(publication, run) {
  if (!publication) throw Error("Create or import an analytical board first.");
  const {components} = publication.manifest;
  for (const {id, kind, title} of components) {
    if (isAuthoredComponent(publication, id, kind)) continue;
    const paths = publication.manifest.artifacts.map(file => file.path);
    if (!paths.includes(id + "-native-authoring.json") || !paths.includes(id + ".json"))
      throw Error(title + ": supply an explicit editable slide representation for this owner archive.");
  }
  const work = await mkdtemp(join(tmpdir(), "studio-slide-data-"));
  try {
    await writeFile(join(work, "panels.json"), JSON.stringify(components));
    for (const {id} of components) {
      await writeFile(join(work, id + ".json"), fileIn(publication, id + ".json"));
      if (publication.manifest.artifacts.some(file => file.path === id + "-authoring.json"))
        await writeFile(join(work, id + "-authoring.json"), fileIn(publication, id + "-authoring.json"));
    }
    return await run("slides", work);
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}
