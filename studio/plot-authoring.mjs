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
from pathlib import Path

import plotengine as pe
import polars as pl
from diagramengine import (ComponentParams, Composition, CompositionParams, Diagram, EditorParams,
                           Node, NodeParams, Open, PreparePublication, Update)

FAMILIES = {"Lines": "Line", "Bars": "Bar", "Areas": "Area", "Points": "Scatter", "Heatmap": "Heatmap"}
COMPONENTS = {
    "TitleParams": ("subtext", "left", "top", "textAlign", "show", "TextStyleParams"),
    "LegendParams": ("show", "orient", "left", "top", "bottom"),
    "TooltipParams": ("show", "trigger", "confine"),
    "GridParams": ("left", "right", "top", "bottom", "containLabel"),
    "TextStyleParams": ("color", "fontSize", "fontWeight", "fontFamily"),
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
        fields.append({"name": key, "type": signature, "default": repr(parameter.default),
                       "choices": choices, "kind": kind})
    return {"name": name, "fields": fields}


def families():
    result = []
    for name, label in FAMILIES.items():
        fn = getattr(pe, name, None)
        if not callable(fn):
            continue
        args = inspect.signature(fn).parameters
        fields = [key for key in ("x", "y", "value", "group") if key in args]
        components = [descriptor(key) for key in COMPONENTS if key in args and key != "TextStyleParams"]
        if {"x", "y"} <= set(fields) and "TitleParams" in args:
            result.append({"name": name, "label": label, "fields": fields, "components": components})
    return result


def dataset(path):
    frame = pl.read_csv(path, infer_schema_length=None, n_rows=50001, encoding="utf8")
    if frame.height == 0 or frame.height > 50000 or not 2 <= frame.width <= 80:
        raise ValueError("Use a prepared CSV with 1 to 50,000 rows and 2 to 80 named columns.")
    return frame


def inspect_data(source):
    frame = dataset(source)
    return {"rows": frame.height,
            "columns": [{"name": key, "type": str(dtype), "numeric": dtype.is_numeric()}
                        for key, dtype in frame.schema.items()],
            "families": families(), "themes": list(THEMES)}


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
            values[field] = value
    return getattr(pe, name)(**values)


def call(settings, frame):
    family = next((item for item in families() if item["name"] == settings["family"]), None)
    if family is None:
        raise ValueError("Choose an available chart family.")
    if (type(settings["title"]) is not str or not settings["title"].strip()
            or len(settings["title"]) > 200 or settings["theme"] not in THEMES):
        raise ValueError("Supply a chart title and choose a theme.")
    mappings = settings["mappings"]
    required = {"x", "y", "value"} if "value" in family["fields"] else {"x", "y"}
    numeric = "value" if "value" in required else "y"
    if (type(mappings) is not dict or not required <= mappings.keys()
            or not set(mappings) <= set(family["fields"])
            or any(type(column) is not str or column not in frame.columns for column in mappings.values())):
        raise ValueError("Choose a prepared column for each required field.")
    if not frame.schema[mappings[numeric]].is_numeric():
        raise ValueError("Choose a numeric column for " + numeric + ".")
    supplied = settings["components"]
    registry = {item["name"]: item for item in family["components"]}
    if type(supplied) is not dict or not set(supplied) <= registry.keys():
        raise ValueError("Choose settings supported by this chart.")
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
    if replace_key:
        panel = next(item for item in panels if item["id"] == key)
        panel["title"] = settings["title"]
    else:
        node = key + "-anchor"
        bottom = max((n["NodeParams"]["y"] + n["NodeParams"]["height"]
                      for n in doc["nodes"] if n["NodeParams"]["parent"] is None), default=0)
        doc = Update(doc, nodes=[Node(node, "", NodeParams=NodeParams(x=24, y=bottom + 24, width=920, height=510))])
        panels.append(ComponentParams(key, node, "plot", html, settings["title"], height=510))
    updated = Composition(doc, panels, bindings=bindings, CompositionParams=options)
    manifest = PreparePublication(updated, root, files=[*retained, archive, source.name, script, r_script, recipe], evidence=evidence)
    (root / "handoff.json").write_text(json.dumps(manifest, ensure_ascii=True), encoding="utf-8")


if sys.argv[1] == "inspect":
    print(json.dumps(inspect_data(Path(sys.argv[2])), ensure_ascii=True))
elif sys.argv[1] == "build":
    build(sys.argv[2], sys.argv[3], sys.argv[4] == "replace")
elif sys.argv[1] == "option":
    print(json.dumps(pe.PlotOption(pe.Open(sys.argv[2])), ensure_ascii=True, allow_nan=False))
`;

const csvLimit = 2 * 1024 * 1024;
const chartKey = /^plot-[a-f0-9]{32}$/;

function fileIn(publication, path) {
  const index = publication?.manifest.artifacts.findIndex(record => record.path === path) ?? -1;
  if (index < 0) throw Error("This chart does not include " + path + ".");
  return Buffer.from(publication.assets[index], "base64");
}

export function isAuthoredPlot(publication, id) {
  return typeof id === "string" && chartKey.test(id) &&
    publication?.manifest.components.some(item => item.id === id && item.kind === "plot" && item.source === id + ".html") &&
    publication.manifest.artifacts.some(item => item.path === id + "-authoring.json");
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

export async function buildPlotPublication(publication, input, recipe, run, previous) {
  validateRecipe(recipe);
  const work = await mkdtemp(join(tmpdir(), "studio-plot-build-"));
  try {
    const id = previous || "plot-" + randomUUID().replaceAll("-", "");
    const authored = input ?? (previous ? authoredPlot(publication, previous) : null);
    if (!authored) throw Error("Import a prepared CSV before building the chart.");
    if (previous) authoredPlot(publication, previous);
    await writeFile(join(work, "settings.json"), JSON.stringify({...recipe, fileName: authored.name}));
    await writeFile(join(work, id + ".csv"), authored.data);
    if (publication) {
      await writeFile(join(work, "prior.json"), nativePublication(publication));
      const {manifest} = publication;
      const replaced = new Set([".csv", ".json", ".html", ".py", ".R", "-authoring.json"].map(suffix => id + suffix));
      const retained = [];
      for (const [index, {path}] of manifest.artifacts.entries()) {
        if (path === manifest.entry || path === manifest.native || replaced.has(path)) continue;
        const parts = path.split("/");
        await mkdir(join(work, ...parts.slice(0, -1)), {recursive: true});
        await writeFile(join(work, ...parts), Buffer.from(publication.assets[index], "base64"));
        retained.push(path);
      }
      await writeFile(join(work, "prior-files.json"), JSON.stringify({
        files: retained,
        evidence: Object.fromEntries(manifest.components.map(item => [item.id, item.evidence_ids])),
      }));
    }
    await run("build", work, id, previous ? "replace" : "append");
    return {id, publication: await readPublication(join(work, "handoff.json"), work)};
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

export async function exportAuthoredPlot(publication, id, folder) {
  authoredPlot(publication, id);
  const artifacts = [".csv", ".json", ".html", ".py", ".R"].map(suffix => [id + suffix, fileIn(publication, id + suffix)]);
  await mkdir(folder);
  try {
    for (const [name, contents] of artifacts) await writeFile(join(folder, name), contents, {flag: "wx"});
  } catch (error) {
    await rm(folder, {recursive: true, force: true});
    throw error;
  }
}
