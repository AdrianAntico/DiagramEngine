import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {copyFile, mkdtemp, mkdir, readFile, writeFile, rm, lstat, link, unlink, readdir, rename} from "node:fs/promises";
import {join, basename, dirname, relative, sep} from "node:path";
import {constants, existsSync} from "node:fs";
import {tmpdir} from "node:os";
import {nativePublication, readPublication} from "./analytical.mjs";
import {authoredSlideRepresentations, plotDriver} from "./plot-authoring.mjs";
import {rChartSlides} from "./native-r-slides.mjs";
import {plotRDriver} from "./native-r-plot.mjs";
import {nativeDriver} from "./native-driver.mjs";
import {readBoundedFile} from "./read-file.mjs";
import {effective, rebuilt, parseData, stringifyData, ViewportConflict} from "./project.mjs";

const run = promisify(execFile);
const python = String.raw`import os, runpy, sys
from diagramengine import Save
source, output = sys.argv[1:3]
sys.argv = [source]
sys.path.insert(0, os.getcwd())
namespace = runpy.run_path(source, run_name="__main__")
if "diagram" not in namespace:
    raise ValueError("Assign the result to diagram")
Save(namespace["diagram"], output)
`;
const r = String.raw`args <- commandArgs(trailingOnly=TRUE)
workspace <- new.env()
sys.source(args[[1]], envir=workspace, keep.source=TRUE)
if(!exists("diagram",envir=workspace,inherits=FALSE)) stop("Assign the result to diagram")
DiagramEngine::Save(workspace$diagram,args[[2]])
`;

function bundledInterpreter(language) {
  const resources = process.resourcesPath || (process.env.ELECTRON_RUN_AS_NODE ? join(dirname(process.execPath), "resources") : null);
  if (!resources) return null;
  const path = language === "python"
    ? join(resources, "runtime", "python", "python.exe")
    : join(resources, "runtime", "R", "bin", "Rscript.exe");
  return existsSync(join(resources, "runtime")) ? path : null;
}

function resolveInterpreter(language) {
  const override = language === "python" ? process.env.DIAGRAMENGINE_PYTHON : process.env.DIAGRAMENGINE_RSCRIPT;
  return override || bundledInterpreter(language) || (language === "python" ? "python" : "Rscript");
}

function runInterpreter(language, args, options, executable = resolveInterpreter(language)) {
  if (executable !== bundledInterpreter(language)) return run(executable, args, options);
  if (!existsSync(executable))
    throw Error("The bundled " + (language === "python" ? "Python" : "R") + " interpreter is missing. Reinstall the complete Studio runtime.");
  const env = {...process.env};
  const python = bundledInterpreter("python");
  // Use the bundled catalogs instead of user or site libraries and profiles.
  for (const name of Object.keys(env)) {
    if (/^(?:PYTHON[A-Z_]*|R_(?:HOME|USER|LIBS.*|ENVIRON.*|PROFILE.*))$/i.test(name)) delete env[name];
  }
  env.R_LIBS_SITE = "NULL";
  env.R_LIBS_USER = "NULL";
  if (python) env.DIAGRAMENGINE_PYTHON = python;
  env.PYTHONNOUSERSITE = "1";
  const isolated = language === "python" ? (args[0] === "-I" ? args : ["-I", ...args]) :
    args[0] === "--vanilla" ? args : ["--vanilla", ...args];
  return run(executable, isolated, {...options, env});
}

export async function runPlotAuthoring(...args) {
  const work = await mkdtemp(join(tmpdir(), "studio-owner-driver-"));
  try {
    const script = join(work, "driver.py");
    await writeFile(script, plotDriver);
    const {stdout} = await runInterpreter("python", ["-I", script, ...args],
      {timeout: 45000, windowsHide: true, maxBuffer: 2 * 1024 * 1024});
    return stdout;
  } catch (error) {
    throw Error((error.stderr || error.message).trim().slice(-1800));
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

const nativeR = String.raw`
args <- commandArgs(trailingOnly = TRUE)
env <- new.env()
source(args[[1]], local = env, encoding = "UTF-8", keep.source = TRUE)
if (!exists("component", envir = env, inherits = FALSE)) stop("Assign the native result to component.")
getExportedValue(args[[2]], "Save")(env$component, args[[3]])
`;

export async function runNativeAuthoring({kind, mode, language, archive, source, options}) {
  const work = await mkdtemp(join(tmpdir(), "studio-native-"));
  try {
    const rPlot = kind === "plot" && language === "r";
    const archiveName = rPlot ? "component.rds" : "component.json";
    if (archive) await writeFile(join(work, archiveName), archive);
    if (rPlot) {
      await writeFile(join(work, "inspect.R"), plotRDriver);
      if (source) await writeFile(join(work, "component.R"), source);
    }
    const limit = {cwd: work, timeout: 45000, windowsHide: true, maxBuffer: 2 * 1024 * 1024};
    if (!rPlot && source && language === "r") {
      const script = join(work, "component.R");
      const wrapper = join(work, "build.R");
      await writeFile(script, source);
      await writeFile(wrapper, nativeR);
      const engine = {table: "TableEngine", text: "TextEngine"}[kind];
      if (!engine) throw Error("This engine does not yet support R source authoring.");
      await runInterpreter("r", ["--vanilla", wrapper, script, engine, join(work, "component.json")], limit);
    } else if (source && !rPlot) await writeFile(join(work, "component.py"), source);
    if (options) await writeFile(join(work, "options.json"), stringifyData(options));
    const driver = join(work, "driver.py");
    await writeFile(driver, nativeDriver);
    const steps = ["-I", driver, !rPlot && source && language === "r" ? "replay" : mode, kind, work];
    if (rPlot) steps.push(resolveInterpreter("r"));
    await runInterpreter("python", steps, limit);
    const result = parseData((await readBoundedFile(join(work, "result.json"), 16 * 1024 * 1024, "Native inspection")).toString("utf8"));
    if (mode === "inspect") return {result};
    const retained = await readBoundedFile(join(work, archiveName), 48 * 1024 * 1024, "Native archive");
    const exportPath = join(work, "component.html");
    const files = rPlot ? await readNativePlotExport(exportPath) :
      [["", await readBoundedFile(exportPath, 48 * 1024 * 1024, "Native HTML")]];
    return {result, archive: retained, files};
  } catch (error) {
    const output = (error.stderr || error.message).trim().split("\n");
    const last = output.at(-1).trim();
    throw Error(last === "Execution halted" ? output.slice(-4, -1).join("\n").trim() || last : last);
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

async function readNativePlotExport(directory) {
  const files = [];
  let size = 0;
  for (const entry of await readdir(directory, {recursive: true, withFileTypes: true})) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile() || files.length >= 128) throw Error("Unsupported PlotEngine export directory.");
    const path = join(entry.parentPath, entry.name);
    const data = await readBoundedFile(path, 48 * 1024 * 1024 - size, "PlotEngine export asset");
    files.push(["/" + relative(directory, path).split(sep).join("/"), data]);
    size += data.length;
  }
  return files;
}

export function requireBuildSource(value) {
  if (!value.source.trim()) throw Error("Write source and assign the result to diagram before building.");
}

export async function buildProject(value, directory, interpreter, chooseViewport) {
  requireBuildSource(value);
  const work = await mkdtemp(join(tmpdir(), "diagramengine-studio-"));
  const py = value.language === "python";
  const source = join(work, py ? "source.py" : "source.R");
  const driver = join(work, py ? "build.py" : "build.R");
  const output = join(work, "diagram.json");
  try {
    await writeFile(source, value.source);
    await writeFile(driver, py ? python : r);
    try {
      await runInterpreter(value.language, [driver, source, output],
        {cwd: directory, timeout: 60000, maxBuffer: 1048576, windowsHide: true}, interpreter);
    } catch (error) {
      throw Error((error.stderr || error.message).slice(-5000));
    }
    const bytes = await readBoundedFile(output, 64 * 1024 * 1024, "Build output");
    const base = parseData(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
    try {
      return rebuilt(value, base);
    } catch (error) {
      if (!(error instanceof ViewportConflict) || !chooseViewport) throw error;
      const choice = await chooseViewport();
      return choice === null ? null : rebuilt(value, base, choice);
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

function occupiedPowerPointPath(path) {
  return Error("PowerPoint output already exists: " + basename(path) + ". Choose a new name.");
}

async function requireNewPowerPointPaths(paths) {
  for (const path of paths) {
    const exists = await lstat(path).then(() => true, error => {
      if (error.code !== "ENOENT") throw error;
      return false;
    });
    if (exists) throw occupiedPowerPointPath(path);
  }
}

export async function publishPowerPoint(output, companionSuffixes, render) {
  if (!/[.]pptx$/i.test(output)) throw Error("Choose a .pptx output file.");
  // Publish the deck last so a successful publish always points to all companions.
  const suffixes = [...companionSuffixes, ".pptx"];
  const paths = suffixes.map(suffix => output.replace(/[.]pptx$/i, suffix));
  await requireNewPowerPointPaths(paths);
  const work = await mkdtemp(join(dirname(output), ".diagramengine-export-"));
  try {
    await render(work, join(work, "export.pptx"));
    const staged = await Promise.all(suffixes.map(async (suffix, index) => {
      const input = join(work, "export" + suffix);
      const file = await lstat(input).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
      });
      if (!file?.isFile() || !file.size)
        throw Error("PowerPoint export did not produce " + basename(paths[index]) + ".");
      return {input, path: paths[index]};
    }));
    const published = [];
    try {
      for (const {input, path} of staged) {
        try {
          await link(input, path);
        } catch (error) {
          if (error.code === "EEXIST") throw occupiedPowerPointPath(path);
          throw error;
        }
        published.push(path);
      }
    } catch (error) {
      const remaining = [];
      for (const path of published.reverse()) {
        try { await unlink(path); }
        catch (cleanup) { if (cleanup.code !== "ENOENT") remaining.push(basename(path)); }
      }
      if (remaining.length)
        throw Error(error.message + " Studio could not remove these companions: " + remaining.join(", ") + ".", {cause: error});
      throw error;
    }
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

export async function exportPowerPoint(value, output, interpreter) {
  await publishPowerPoint(output, [".diagram.json", ".slides.json"], async (work, staged) => {
    const input = join(work, "diagram.json");
    await writeFile(input, stringifyData(effective(value)));
    const code = "from diagramengine import Export; import sys; Export(sys.argv[1], sys.argv[2], format='pptx')";
    try {
      await runInterpreter("python",
        ["-c", code, input, staged], {timeout: 60000, windowsHide: true, maxBuffer: 1048576}, interpreter);
    } catch (error) {
      throw Error("DiagramEngine PowerPoint export failed. " + (error.stderr || error.message).slice(-4000));
    }
  });
}

export async function tablePanelColumns(publication, id) {
  const panel = publication?.manifest.components.find(item => item.id === id && item.kind === "table");
  const index = panel ? publication.manifest.artifacts.findIndex(item =>
    item.path === panel.source.replace(/[.]html$/, ".json")) : -1;
  if (index === -1) throw Error("Include the matching TableEngine JSON to edit table columns.");
  const work = await mkdtemp(join(tmpdir(), "diagramengine-studio-columns-"));
  try {
    const archive = join(work, "table.json");
    await writeFile(archive, Buffer.from(publication.assets[index], "base64"));
    const driver = String.raw`import json, sys
try:
    from tableengine import Inspect, Open
except ModuleNotFoundError as error:
    if error.name != "tableengine":
        raise
    sys.exit("Install TableEngine in Studio's Python runtime to edit table columns.")
table = Open(sys.argv[1])
info = Inspect(table)
styles = info["supplied_columns"]
print(json.dumps([{"name": name, "label": styles.get(name, {}).get("header", name),
                   "digits": styles.get(name, {}).get("digits"),
                   "width": styles.get(name, {}).get("width"),
                   "align": styles.get(name, {}).get("align"),
                   "percent": styles.get(name, {}).get("percent"),
                   "scientific": styles.get(name, {}).get("scientific"),
                   "grouping": styles.get(name, {}).get("grouping"),
                   "numeric": table["types"][name] in ("integer", "number")} for name in info["columns"]]))`;
    const {stdout} = await runInterpreter("python", ["-c", driver, archive],
      {timeout: 15000, windowsHide: true, maxBuffer: 1048576});
    return JSON.parse(stdout);
  } catch (error) {
    throw Error((error.stderr || error.message).slice(-4000));
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

const plainParagraph = String.raw`def plain_paragraph(document):
    blocks = document["content"].get("content", [])
    if len(blocks) != 1 or blocks[0]["type"] != "paragraph":
        raise ValueError("Studio paragraph editing requires a single plain TextEngine paragraph.")
    block = blocks[0]
    items = block.get("content", [])
    if any(item["type"] != "text" or item.get("marks") for item in items):
        raise ValueError("Use TextEngine to edit paragraphs with inline styling.")
    return block["attrs"], "".join(item["text"] for item in items)
`;

export async function textPanelParagraph(publication, id) {
  const panel = publication?.manifest.components.find(item => item.id === id && item.kind === "text");
  const index = panel ? publication.manifest.artifacts.findIndex(item =>
    item.path === panel.source.replace(/[.]html$/, ".json")) : -1;
  if (index === -1) throw Error("Include the matching TextEngine JSON to edit the paragraph.");
  const work = await mkdtemp(join(tmpdir(), "diagramengine-studio-paragraph-"));
  try {
    const archive = join(work, "notes.json");
    await writeFile(archive, Buffer.from(publication.assets[index], "base64"));
    const driver = String.raw`import json, sys
try:
    from textengine import Open
except ModuleNotFoundError as error:
    if error.name != "textengine":
        raise
    sys.exit("Install TextEngine in Studio's Python runtime to inspect this paragraph.")
${plainParagraph}
attrs, text = plain_paragraph(Open(sys.argv[1]))
style = attrs["style"]
print(json.dumps({"text": text,
                  "align": style.get("align"), "size": style.get("font_size")}))
`;
    const {stdout} = await runInterpreter("python", ["-c", driver, archive],
      {timeout: 15000, windowsHide: true, maxBuffer: 1048576});
    return JSON.parse(stdout);
  } catch (error) {
    throw Error((error.stderr || error.message).slice(-4000));
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

export async function updateBoardPanel(publication, id, changes, ownerEdit = null) {
  const work = await mkdtemp(join(tmpdir(), "diagramengine-studio-panel-"));
  const {manifest, assets} = publication;
  const outputs = [manifest.entry, manifest.native];
  try {
    const directory = join(work, "publication");
    await mkdir(directory);
    let retained = [];
    const panel = manifest.components.find(item => item.id === id);
    const rArchive = panel?.source.replace(/[.]html$/, ".rds");
    const rPlot = ownerEdit !== null && panel?.kind === "plot" &&
      manifest.artifacts.some(item => item.path === rArchive) &&
      manifest.artifacts.some(item => item.path === panel.source + "/index.html");
    if (ownerEdit !== null && panel && manifest.components.some(item => item.id !== id &&
      (item.source === panel.source || (rPlot && item.source.startsWith(panel.source + "/")))))
      throw Error("Publish separate owner artifacts before editing a shared panel source.");
    for (const [index, {path}] of manifest.artifacts.entries()) {
      if (outputs.includes(path)) continue;
      retained.push(path);
      const output = join(directory, ...path.split("/"));
      await mkdir(dirname(output), {recursive: true});
      await writeFile(output, Buffer.from(assets[index], "base64"));
    }
    if (rPlot) {
      const target = join(directory, panel.source);
      const prefix = panel.source + "/";
      const receiptPath = prefix + "manifest.json";
      if (!retained.includes(receiptPath))
        throw Error("Include the PlotEngine export manifest to edit an R chart.");
      const receipt = JSON.parse(await readFile(join(directory, receiptPath), "utf8"));
      if (receipt.contract !== "plotengine.export" || !Array.isArray(receipt.files))
        throw Error("Include the PlotEngine export manifest to edit an R chart.");
      const previousFiles = new Set([receiptPath, ...receipt.files.map(item => prefix + item.path)]);
      const rRequest = join(work, "r-plot-change.json");
      const script = join(work, "r-plot-edit.R");
      const output = join(work, "r-plot-export");
      await writeFile(rRequest, JSON.stringify(ownerEdit));
      await writeFile(script, String.raw`args <- commandArgs(trailingOnly=TRUE)
if (!requireNamespace("PlotEngine", quietly=TRUE))
  stop("Install PlotEngine in Studio's R runtime to edit this chart.", call.=FALSE)
edit <- jsonlite::read_json(args[[1L]])
archive <- args[[2L]]
chart <- PlotEngine::Open(archive)
option <- PlotEngine::PlotOption(chart)
if (!is.list(option) || is.null(option$series))
  stop("Studio chart editing requires a single chart.", call.=FALSE)
setting <- list(chart=chart)
if (!is.null(edit$chartTheme)) setting$theme <- PlotEngine::Theme(edit$chartTheme)
multiple <- function(x) is.list(x) && is.null(names(x)) && length(x) > 1L
if (!is.null(edit$chartTitle) || !is.null(edit$titleVisible)) {
  if (multiple(option$title)) stop("Use PlotEngine to edit a chart with multiple titles.", call.=FALSE)
  title <- list(show=if (is.null(edit$titleVisible)) TRUE else edit$titleVisible)
  if (!is.null(edit$chartTitle)) title$text <- edit$chartTitle
  setting$TitleParams <- do.call(PlotEngine::TitleParams, title)
}
if (!is.null(edit$gridTop)) {
  if (!is.list(option$grid) || !length(option$grid) || multiple(option$grid))
    stop("Space above plot requires one existing Cartesian grid.", call.=FALSE)
  setting$GridParams <- PlotEngine::GridParams(top=edit$gridTop)
}
if (!is.null(edit$legendVisible)) {
  if (multiple(option$legend)) stop("Use PlotEngine to edit a chart with multiple legends.", call.=FALSE)
  setting$LegendParams <- PlotEngine::LegendParams(show=edit$legendVisible)
}
axes <- list()
for (axis in c("x", "y")) {
  label <- edit[[paste0(axis, "AxisLabel")]]
  if (is.null(label)) next
  native <- option[[paste0(axis, "Axis")]]
  if (!is.list(native) || !length(native) || multiple(native))
    stop("Studio axis labels require one existing axis per edited direction.", call.=FALSE)
  axes[[length(axes)+1L]] <- PlotEngine::AxisParams(axis=axis, index=0L, name=label)
}
if (length(axes)) setting$AxisParams <- do.call(PlotEngine::ComponentsParams, axes)
if (!is.null(edit$seriesColor)) {
  series <- option$series
  if (length(series) != 1L || !(series[[1L]]$type %in% c("line", "bar", "scatter")))
    stop("Series color requires a single bar, line, area, or scatter series.", call.=FALSE)
  series <- series[[1L]]
  target <- if (!is.null(series$id)) series$id else series$name
  if (is.null(target) || !nzchar(target))
    stop("Series color requires a named series.", call.=FALSE)
  setting$SeriesParams <- if (series$type == "line")
    PlotEngine::SeriesParams(target=target, LineStyleParams=PlotEngine::LineStyleParams(color=edit$seriesColor))
  else PlotEngine::SeriesParams(target=target, ItemStyleParams=PlotEngine::ItemStyleParams(color=edit$seriesColor))
}
updated <- do.call(PlotEngine::Update, setting)
PlotEngine::Save(updated, archive, overwrite=TRUE)
PlotEngine::Export(updated, args[[3L]])
`);
      await runInterpreter("r", ["--vanilla", script, rRequest, join(directory, rArchive), output],
        {timeout: 60000, windowsHide: true, maxBuffer: 1048576});
      const fresh = await readdir(output, {recursive: true, withFileTypes: true});
      const nextPaths = fresh.filter(item => item.isFile()).map(item => {
        const path = join(item.parentPath, item.name);
        return prefix + relative(output, path).split(sep).join("/");
      });
      for (const path of retained.filter(path => path.startsWith(prefix) && !previousFiles.has(path))) {
        const destination = join(output, path.slice(prefix.length));
        await mkdir(dirname(destination), {recursive: true});
        await copyFile(join(directory, path), destination, constants.COPYFILE_EXCL);
      }
      await rename(target, join(work, "previous-plot-export"));
      await rename(output, target);
      retained = retained.filter(path => !previousFiles.has(path)).concat(nextPaths);
      ownerEdit = null;
    }
    const input = join(work, "panel-change.json");
    const handoff = join(work, "panel-handoff.json");
    await writeFile(input, JSON.stringify({id, changes, ownerEdit, files: retained,
      evidence: Object.fromEntries(manifest.components.map(panel => [panel.id, panel.evidence_ids])),
      composition: "panel-source.json"}));
    await writeFile(join(work, "panel-source.json"), nativePublication(publication));
    const driver = String.raw`import json, sys
from pathlib import Path
from diagramengine import PreparePublication, UpdateComponent
${plainParagraph}
source, output, directory = map(Path, sys.argv[1:])
request = json.loads(source.read_text(encoding="utf-8"))
composition = UpdateComponent(source.parent / request["composition"], request["id"], **request["changes"])
edit = request["ownerEdit"]
if edit is not None:
    panel = next(panel for panel in composition["components"] if panel["id"] == request["id"])
    native = str(Path(panel["source"]).with_suffix(".json")).replace(chr(92), "/")
    if native not in request["files"]:
        raise ValueError("Include the matching owner JSON beside the panel HTML")
    archive = directory / native
    if panel["kind"] == "plot":
        try:
            from plotengine import (Open, Update, AxisParams, ComponentsParams, GridParams, LegendParams, Theme,
                                    TitleParams, SeriesParams, LineStyleParams, ItemStyleParams, PlotOption, Save, Export)
        except ModuleNotFoundError as error:
            if error.name != "plotengine":
                raise
            sys.exit("Install PlotEngine in Studio's Python runtime to edit this chart.")
        chart = Open(archive)
        option = PlotOption(chart)
        if not isinstance(option, dict):
            raise ValueError("Studio chart editing requires a single chart")
        settings = {}
        if "chartTheme" in edit:
            settings["theme"] = Theme(edit["chartTheme"])
        if "chartTitle" in edit or "titleVisible" in edit:
            if isinstance(option.get("title"), list) and len(option["title"]) > 1:
                raise ValueError("Use PlotEngine to edit a chart with multiple titles")
            title = {"show": edit.get("titleVisible", True)}
            if "chartTitle" in edit:
                title["text"] = edit["chartTitle"]
            settings["TitleParams"] = TitleParams(**title)
        if "gridTop" in edit:
            grid = option.get("grid")
            if not (isinstance(grid, dict) and grid or isinstance(grid, list) and len(grid) == 1):
                raise ValueError("Space above plot requires one existing Cartesian grid.")
            settings["GridParams"] = GridParams(top=edit["gridTop"])
        if "legendVisible" in edit:
            if isinstance(option.get("legend"), list) and len(option["legend"]) > 1:
                raise ValueError("Use PlotEngine to edit a chart with multiple legends")
            settings["LegendParams"] = LegendParams(show=edit["legendVisible"])
        axes = []
        for axis in ("x", "y"):
            field = axis + "AxisLabel"
            if field not in edit:
                continue
            native = option.get(axis + "Axis")
            if not isinstance(native, dict) and not (isinstance(native, list) and len(native) == 1):
                raise ValueError("Studio axis labels require one existing axis per edited direction")
            axes.append(AxisParams(axis=axis, index=0, name=edit[field]))
        if axes:
            settings["AxisParams"] = ComponentsParams(*axes)
        if "seriesColor" in edit:
            series = option.get("series", [])
            if len(series) != 1 or series[0].get("type") not in {"line", "bar", "scatter"}:
                raise ValueError("Series color requires a single bar, line, area, or scatter series.")
            series = series[0]
            target = series.get("id") or series.get("name")
            if not target:
                raise ValueError("Series color requires a named series.")
            style = {"LineStyleParams": LineStyleParams(color=edit["seriesColor"])} if series["type"] == "line" else {
                "ItemStyleParams": ItemStyleParams(color=edit["seriesColor"])}
            settings["SeriesParams"] = SeriesParams(target=target, **style)
        updated = Update(chart, **settings)
        Save(updated, archive, overwrite=True)
        Export(updated, directory / panel["source"], overwrite=True)
    elif panel["kind"] == "table" and "column" in edit:
        try:
            from tableengine import Open, Update, ColumnStyleParams, Save, Export
        except ModuleNotFoundError as error:
            if error.name != "tableengine":
                raise
            sys.exit("Install TableEngine in Studio's Python runtime to edit this column.")
        table = Open(archive)
        column = edit["column"]
        if column not in table["order"]:
            raise ValueError("Enter an existing native table column name")
        previous = table["presentation"]["ColumnStyleParams"].get(column, {}).get("header", column)
        linked = panel["key_column"]
        settings = {}
        if "header" in edit:
            if linked is not None and linked in (column, previous, edit["header"]):
                raise ValueError("The linked selection column must keep its current label")
            settings["header"] = edit["header"]
        number_fields = ("digits", "percent", "scientific", "grouping")
        if any(field in edit for field in number_fields):
            if table["types"][column] not in ("integer", "number"):
                raise ValueError("Number formatting applies to numeric table columns")
            if linked is not None and linked in (column, previous):
                raise ValueError("The linked selection column must keep its display values")
            settings.update({field: edit[field] for field in number_fields if field in edit})
        for field in ("width", "align"):
            if field in edit:
                settings[field] = edit[field]
        updated = Update(table, ColumnStyleParams=ColumnStyleParams(column=column, **settings))
        if updated["values_digest"] != table["values_digest"]:
            raise ValueError("The column formatting edit changed the admitted table values")
        Save(updated, archive)
        Export(updated, directory / panel["source"])
    elif panel["kind"] == "text":
        try:
            from textengine import Open, Update, Paragraph, StyleParams, Save, Export
        except ModuleNotFoundError as error:
            if error.name != "textengine":
                raise
            sys.exit("Install TextEngine in Studio's Python runtime to edit this paragraph.")
        document = Open(archive)
        attrs, current_text = plain_paragraph(document)
        style = dict(attrs["style"])
        if "textAlign" in edit:
            style["align"] = edit["textAlign"]
        if "textSize" in edit:
            style["font_size"] = edit["textSize"]
        text = edit.get("paragraph", current_text)
        document = Update(document, target=attrs["id"], content=Paragraph(
            text, id=attrs["id"], StyleParams=StyleParams(**style)))
        Save(document, archive)
        Export(document, directory / panel["source"])
    else:
        raise ValueError("The requested edit does not apply to this panel")
receipt = PreparePublication(composition, directory, files=request["files"], evidence=request["evidence"])
output.write_text(json.dumps(receipt), encoding="utf-8")`;
    await runInterpreter("python", ["-c", driver, input, handoff, directory],
      {timeout: 60000, windowsHide: true, maxBuffer: 1048576});
    return await readPublication(handoff, directory, publication);
  } catch (error) {
    throw Error((error.stderr || error.message).slice(-4000));
  } finally {
    await rm(work, {recursive: true, force: true});
  }
}

async function stageRChartSlides(directory, ids) {
  const path = join(directory, "r-chart-slides.R");
  await writeFile(path, rChartSlides);
  try {
    await runInterpreter("r", ["--vanilla", path, directory, ...ids],
      {timeout: 30000, windowsHide: true, maxBuffer: 1024 * 1024});
  } catch (error) {
    const message = (error.stderr || error.message).trim().split("\n").filter(line => !line.includes("Execution halted"));
    throw Error(message.slice(-2).join("\n"));
  }
}

export async function exportBoardPowerPoint(publication, output, representationPath = null) {
  if (!publication) throw Error("Import an analytical board first.");
  await publishPowerPoint(output, [".composition.json"], async (work, staged) => {
    const input = join(work, "composition.json");
    await writeFile(input, nativePublication(publication));
    if (representationPath === null) {
      representationPath = join(work, "representations.json");
      await writeFile(representationPath, await authoredSlideRepresentations(publication, runPlotAuthoring, stageRChartSlides));
    }
    try {
      await runInterpreter("python", ["-m", "diagramengine.slides", "analytical",
        "--component", input, "--target", staged, "--representations", representationPath],
        {timeout: 60000, windowsHide: true, maxBuffer: 1048576});
    } catch (error) {
      throw Error((error.stderr || error.message).slice(-4000));
    }
  });
}

export async function exportBoardBookPowerPoint(pages, output) {
  if (!pages.some(page => page.publication)) throw Error("Add content to a board page before exporting.");
  await publishPowerPoint(output, [".book.json"], async (work, staged) => {
    const pagesFile = join(work, "board-pages.json");
    const native = [];
    for (const {id, title, publication} of pages) {
      try {
        native.push({id, title, composition: publication ? parseData(nativePublication(publication).toString("utf8")) : null,
          representations: publication ? parseData(await authoredSlideRepresentations(publication, runPlotAuthoring, stageRChartSlides)) : []});
      } catch (error) {
        throw Error(title + ": " + error.message);
      }
    }
    await writeFile(pagesFile, stringifyData(native));
    const driver = "from diagramengine.analytical_slides import export_book_slides; from pathlib import Path; " +
      "import json,sys; export_book_slides(json.loads(Path(sys.argv[1]).read_text(encoding='utf-8')),sys.argv[2])";
    try {
      await runInterpreter("python", ["-c", driver, pagesFile, staged],
        {timeout: 60000, windowsHide: true, maxBuffer: 1048576});
    } catch (error) {
      throw Error((error.stderr || error.message).slice(-4000));
    }
  });
}
