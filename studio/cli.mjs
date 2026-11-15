import {resolve, dirname} from "node:path";
import {writeFile} from "node:fs/promises";
import {applyRevision, projectHistory, saveWithBoardHistory, activeBoardId, activePublication, boardPageIndex, boardPages, changeBoardPages, withPublication, project, load, save, saveProjectEdit, effective, exportProject, makeOperations, check, parseData, stringifyData, workspaceFile} from "./project.mjs";
import {writeHandoff, adoptResult, readText} from "./handoff.mjs";
import {exportBoardBook, exportPublicationFolder, readPublication} from "./analytical.mjs";
import {readReference} from "./references.mjs";
import {alignBoardPanels, arrangeBoardPanel, authoredText, boardPanelGeometry, buildPlotPublication, buildTablePublication, buildTextPublication, exportAuthoredComponent, inspectAuthoredPlot, inspectAuthoredTable, inspectPlotData, layoutBoard, organizeBoard, readPlotOptions} from "./plot-authoring.mjs";
import {applyNativeComponent, applyNativeTransaction, duplicateNativeComponent, exportNativeComponent, inspectNativeComponent, isNativeComponent, readComponentSource} from "./native-authoring.mjs";
import {buildProject, exportPowerPoint, exportBoardPowerPoint, exportBoardBookPowerPoint, runPlotAuthoring} from "./runner.mjs";

async function main() {
  const [command, location, arg, option, extra, ...remaining] = process.argv.slice(2);
  const authorBuild = { "plot-build": buildPlotPublication, "table-build": buildTablePublication };
  if (!location || !["init", "inspect", "validate", "source", "reference", "context", "publication", "handoff", "adopt", "set-label", "build", "export", "export-board", "export-board-html", "export-board-book", "export-board-book-slides", "plot-data", "plot-build", "plot-inspect", "plot-option", "plot-export", "table-build", "table-inspect", "text-build", "text-inspect", "board-place", "board-page", "board-layout", "board-align", "board-organize", "board-position", "component-export", "project-history", "native-inspect", "native-apply", "native-preview", "pack", "unpack"].includes(command)) {
    throw Error("Native authoring: native-inspect WORKSPACE ID | native-apply|native-preview WORKSPACE OPERATION_JSON [SOURCE_FILE --trust-source]\n" +
      "Component commands: table-build|table-inspect|text-build|text-inspect|board-place|board-page|board-layout|board-align|board-organize|board-position|component-export WORKSPACE [ARG]\n" +
      "Plot commands: plot-data|plot-build|plot-inspect|plot-option|plot-export WORKSPACE [ARG]\n" +
      "Usage: studio init|inspect|project-history|validate|source|reference|context|publication|handoff|adopt|set-label|build|export|export-board|export-board-html|export-board-book|export-board-book-slides|pack|unpack WORKSPACE [ARG]");
  }
  const path = workspaceFile(location);
  if (command === "init") {
    await save(path, project(arg));
    return;
  }
  if (command === "unpack") {
    await save(path, (await load(resolve(arg))).value);
    return;
  }
  const {value, token} = await load(path);
  const {boardJournal, ...active} = value;
  const publication = activePublication(value);
  if (command === "inspect") {
    const document = effective(value);
    console.log(stringifyData({title: value.title, revision: value.revision, receipt: token, language: value.language,
      sourceBytes: Buffer.byteLength(value.source), references: value.references.map(({id, name, type}) => ({id, name, type})), operations: value.operations.length, nodes: document.nodes.length,
      edges: document.edges.length,
      publication: publication?.manifest ?? null, boardPage: activeBoardId(value), boardPages: boardPageIndex(value)}, 2));
  } else if (command === "project-history") {
    if (!["undo", "redo"].includes(arg) || !option || extra)
      throw Error("Use project-history WORKSPACE undo|redo PROJECT_RECEIPT");
    if (option !== token) throw Error("Stale project receipt. Inspect the current revision before restoring history.");
    const history = projectHistory(value);
    const undo = arg === "undo", index = (history?.cursor ?? 0) - Number(undo);
    const step = history?.entries[index];
    if (!step) throw Error("No project history in this direction.");
    const next = applyRevision(value, undo ? step.next : step.previous, undo ? step.previous : step.next);
    const {token: receipt} = await saveWithBoardHistory(path, next, token, history.entries, history.cursor + (undo ? -1 : 1));
    console.log(stringifyData({receipt, origin: step.origin, direction: arg}, 2));
  } else if (command === "validate") {
    check(value);
    console.log("Valid Studio project");
  } else if (command === "source") {
    const language = option || value.language;
    const source = await readText(resolve(arg), 1000000);
    await saveProjectEdit(path, value, {...active, language, source}, token);
  } else if (command === "reference") {
    const reference = await readReference(resolve(arg));
    await save(path, {...value, references: [...value.references, reference]}, token);
  } else if (command === "context") {
    if (!arg || option) throw Error("Use context WORKSPACE UTF8_TEXT_FILE");
    const context = await readText(resolve(arg), 400000);
    await save(path, {...value, context}, token);
  } else if (command === "publication") {
    if (!arg) throw Error("Provide a publication manifest");
    await saveProjectEdit(path, value, withPublication(value, await readPublication(resolve(arg))), token);
  } else if (command === "handoff") {
    if (!arg) throw Error("Provide a new handoff directory");
    await writeHandoff(value, resolve(arg));
  } else if (command === "adopt") {
    if (!arg) throw Error("Provide native diagram JSON");
    const args = [option, extra, ...remaining].filter(item => item !== undefined);
    const receipt = args.find(item => item.startsWith("--handoff="));
    const replay = args.includes("--replay-overrides");
    const positional = args.filter(item => !item.startsWith("--"));
    if (args.length - positional.length !== Number(Boolean(receipt)) + Number(replay) ||
        receipt === "--handoff=" || positional.length > 2)
      throw Error("Use adopt WORKSPACE DIAGRAM_JSON [SOURCE_FILE [r|python]] [--handoff=REQUEST_JSON] [--replay-overrides]");
    const [source, language] = positional;
    await saveProjectEdit(path, value, await adoptResult(active, resolve(arg), source && resolve(source), language,
      receipt && resolve(receipt.slice("--handoff=".length)), replay), token);
  } else if (command === "set-label") {
    if (!arg || typeof option !== "string") throw Error("Provide a string node ID and label");
    const document = effective(value);
    const node = document.nodes.find(item => item.id === arg);
    if (!node) throw Error("Unknown string node ID");
    node.label = option;
    await saveProjectEdit(path, value, {...active, operations: makeOperations(value.base, document)}, token);
  } else if (command === "build") {
    if (arg !== "--trust-source") throw Error("Build executes local code with your permissions. Pass --trust-source explicitly.");
    if (option?.startsWith("--viewport=") && !["--viewport=visual", "--viewport=source"].includes(option))
      throw Error("Choose --viewport=visual or --viewport=source");
    await saveProjectEdit(path, value, await buildProject(active, dirname(path), option?.startsWith("--viewport=") ? undefined : option,
      option === "--viewport=visual" ? () => "visual" : option === "--viewport=source" ? () => "source" : undefined), token);
  } else if (command === "export") {
    if (!arg || !option) throw Error("Provide an output path and export format");
    if (option === "pptx") await exportPowerPoint(value, resolve(arg));
    else await exportProject(value, resolve(arg), option);
  } else if (command === "native-inspect") {
    if (!arg || option) throw Error("Use native-inspect WORKSPACE COMPONENT_ID");
    console.log(stringifyData(await inspectNativeComponent(publication, arg), 2));
  } else if (command === "native-apply" || command === "native-preview") {
    if (!arg || remaining.length || (option ? extra !== "--trust-source" : extra))
      throw Error("Use native-apply|native-preview WORKSPACE OPERATION_JSON [SOURCE_FILE --trust-source]");
    const operation = parseData(await readText(resolve(arg), 1000000));
    const source = option ? await readComponentSource(resolve(option)) : undefined;
    if (source && Array.isArray(operation)) throw Error("A batch applies retained data-only edits. Use one operation when building source.");
    const next = Array.isArray(operation) ? await applyNativeTransaction(publication, operation) :
      await applyNativeComponent(publication, operation, source);
    if (command === "native-apply") await saveProjectEdit(path, value, withPublication(value, next.publication), token);
    const preview = command === "native-preview";
    const components = next.publication.manifest.components;
    const result = next.ids ? {ids: next.ids, preview, components: components.filter(item => next.ids.includes(item.id))} :
      {id: next.id, preview, component: components.find(item => item.id === next.id)};
    console.log(stringifyData(result, 2));
  } else if (command === "plot-data") {
    if (!arg || option) throw Error("Use plot-data WORKSPACE PREPARED_CSV");
    const {data: _data, ...info} = await inspectPlotData(resolve(arg), runPlotAuthoring);
    console.log(stringifyData(info, 2));
  } else if (command === "plot-build" || command === "table-build") {
    if (!arg || remaining.length || (option?.startsWith("--replace=") && extra) ||
        (extra && !extra.startsWith("--replace=")))
      throw Error("Use " + command + " WORKSPACE SETTINGS_JSON [PREPARED_CSV] [--replace=PANEL_ID]");
    const replacement = (extra ?? option)?.startsWith("--replace=") ? (extra ?? option).slice(10) : null;
    const input = option && !option.startsWith("--replace=") ? await inspectPlotData(resolve(option), runPlotAuthoring) : null;
    if ((!replacement && !input) || replacement === "") throw Error("Specify a prepared CSV or an existing panel to replace.");
    const recipe = parseData(await readText(resolve(arg), 32 * 1024));
    const next = await authorBuild[command](publication, input, recipe, runPlotAuthoring, replacement);
    await saveProjectEdit(path, value, withPublication(value, next.publication), token);
    console.log(stringifyData({panel: next.id}, 2));
  } else if (command === "text-build") {
    if (!arg || extra || (option && !option.startsWith("--replace=")))
      throw Error("Use text-build WORKSPACE SETTINGS_JSON [--replace=PANEL_ID]");
    const panel = option ? option.slice(10) : null;
    if (panel === "") throw Error("Supply an existing panel ID after --replace=.");
    const recipe = parseData(await readText(resolve(arg), 256 * 1024));
    const next = await buildTextPublication(publication, recipe, runPlotAuthoring, panel);
    await saveProjectEdit(path, value, withPublication(value, next.publication), token);
    console.log(stringifyData({panel: next.id}, 2));
  } else if (command === "table-inspect") {
    if (!arg || option) throw Error("Use table-inspect WORKSPACE PANEL_ID");
    console.log(stringifyData(await inspectAuthoredTable(publication, arg, runPlotAuthoring), 2));
  } else if (command === "text-inspect") {
    if (!arg || option) throw Error("Use text-inspect WORKSPACE PANEL_ID");
    console.log(stringifyData(authoredText(publication, arg), 2));
  } else if (command === "plot-inspect") {
    if (!arg || option) throw Error("Use plot-inspect WORKSPACE PANEL_ID");
    console.log(stringifyData(await inspectAuthoredPlot(publication, arg, runPlotAuthoring), 2));
  } else if (command === "plot-option") {
    if (!arg || option) throw Error("Use plot-option WORKSPACE PANEL_ID");
    console.log(await readPlotOptions(publication, arg, runPlotAuthoring));
  } else if (command === "board-position") {
    if (!arg || option) throw Error("Use board-position WORKSPACE PANEL_ID");
    console.log(stringifyData(boardPanelGeometry(publication, arg), 2));
  } else if (command === "board-place") {
    if (!arg || !option || extra) throw Error("Use board-place WORKSPACE PANEL_ID GEOMETRY_JSON");
    const geometry = parseData(await readText(resolve(option), 8192));
    const next = await arrangeBoardPanel(publication, arg, geometry, runPlotAuthoring);
    await saveProjectEdit(path, value, withPublication(value, next.publication), token);
  } else if (command === "board-organize") {
    if (!arg || !option || extra) throw Error("Use board-organize WORKSPACE PANEL_ID earlier|later|duplicate|remove");
    const next = option === "duplicate" && isNativeComponent(publication, arg) ? await duplicateNativeComponent(publication, arg)
      : await organizeBoard(publication, arg, option, runPlotAuthoring);
    await saveProjectEdit(path, value, withPublication(value, next.publication), token);
    if (option === "duplicate") console.log(stringifyData({panel: next.id}, 2));
  } else if (command === "board-align") {
    const ids = [option, extra, ...remaining].filter(id => id !== undefined);
    if (!arg || ids.length < 2)
      throw Error("Use board-align WORKSPACE left|right|top|bottom|horizontal|vertical PANEL_ID PANEL_ID [...]");
    const {publication: next} = await alignBoardPanels(publication, arg, ids, runPlotAuthoring);
    if (next !== publication) await saveProjectEdit(path, value, withPublication(value, next), token);
  } else if (command === "board-layout") {
    if (!arg || option) throw Error("Use board-layout WORKSPACE stack|columns|lead");
    const next = await layoutBoard(publication, arg, runPlotAuthoring);
    await saveProjectEdit(path, value, withPublication(value, next.publication), token);
  } else if (command === "board-page") {
    if (!arg || extra || remaining.length) throw Error("Use board-page WORKSPACE add|select|rename|earlier|later|remove [VALUE]");
    const next = changeBoardPages(value, arg, option);
    if (next !== value) {
      if (arg === "select") await save(path, next, token);
      else await saveProjectEdit(path, value, next, token);
    }
    console.log(stringifyData({active: activeBoardId(next), pages: boardPageIndex(next)}, 2));
  } else if (command === "component-export") {
    if (!arg || !option || extra) throw Error("Use component-export WORKSPACE PANEL_ID NEW_DIRECTORY");
    if (isNativeComponent(publication, arg)) await exportNativeComponent(publication, arg, resolve(option));
    else await exportAuthoredComponent(publication, arg, resolve(option));
  } else if (command === "plot-export") {
    if (!arg || !option || extra) throw Error("Use plot-export WORKSPACE PANEL_ID NEW_DIRECTORY");
    await exportAuthoredComponent(publication, arg, resolve(option), false);
  } else if (command === "export-board-book-slides") {
    if (!arg || option || extra) throw Error("Use export-board-book-slides WORKSPACE OUTPUT_PPTX");
    await exportBoardBookPowerPoint(boardPages(value), resolve(arg));
  } else if (command === "export-board-book") {
    if (!arg || option || extra) throw Error("Use export-board-book WORKSPACE NEW_DIRECTORY");
    console.log(await exportBoardBook(boardPages(value), value.title, resolve(arg)));
  } else if (command === "export-board-html") {
    if (!arg || option || extra) throw Error("Use export-board-html WORKSPACE NEW_DIRECTORY");
    console.log(await exportPublicationFolder(publication, resolve(arg)));
  } else if (command === "export-board") {
    if (!arg || extra) throw Error("Use export-board WORKSPACE OUTPUT_PPTX [REPRESENTATIONS_JSON]");
    await exportBoardPowerPoint(publication, resolve(arg), option ? resolve(option) : null);
  } else {
    await writeFile(resolve(arg), stringifyData(value, 2) + "\n", {flag: "wx"});
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
