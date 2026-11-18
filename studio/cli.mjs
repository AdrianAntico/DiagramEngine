import {resolve, dirname} from "node:path";
import {writeFile} from "node:fs/promises";
import {applyRevision, projectHistory, saveWithHistory, project, load, save, saveProjectEdit, effective, exportProject, makeOperations, check, parseData, stringifyData, workspaceFile} from "./project.mjs";
import {writeHandoff, adoptResult, readText} from "./handoff.mjs";
import {readReference} from "./references.mjs";
import {buildProject, exportPowerPoint} from "./runner.mjs";

async function main() {
  const [command, location, arg, option, extra, ...remaining] = process.argv.slice(2);
  const commands = ["init", "inspect", "validate", "source", "reference", "context", "handoff",
    "adopt", "set-label", "build", "export", "project-history", "pack", "unpack"];
  if (!location || !commands.includes(command))
    throw Error("Usage: studio " + commands.join("|") + " WORKSPACE [ARG]");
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
  const {history: journal, ...active} = value;
  if (command === "inspect") {
    const document = effective(value);
    console.log(stringifyData({title: value.title, revision: value.revision, receipt: token, language: value.language,
      sourceBytes: Buffer.byteLength(value.source), references: value.references.map(({id, name, type}) => ({id, name, type})), operations: value.operations.length, nodes: document.nodes.length,
      edges: document.edges.length}, 2));
  } else if (command === "project-history") {
    if (!["undo", "redo"].includes(arg) || !option || extra)
      throw Error("Use project-history WORKSPACE undo|redo PROJECT_RECEIPT");
    if (option !== token) throw Error("Stale project receipt. Inspect the current revision before restoring history.");
    const history = projectHistory(value);
    const undo = arg === "undo", index = (history?.cursor ?? 0) - Number(undo);
    const step = history?.entries[index];
    if (!step) throw Error("No project history in this direction.");
    const next = applyRevision(value, undo ? step.next : step.previous, undo ? step.previous : step.next);
    const {token: receipt} = await saveWithHistory(path, next, token, history.entries, history.cursor + (undo ? -1 : 1));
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
  } else if (command === "handoff") {
    if (!arg || (option && !option.startsWith("--mode=")) || extra)
      throw Error("Use handoff WORKSPACE NEW_DIRECTORY [--mode=faithful|redesign]");
    await writeHandoff(value, resolve(arg), option?.slice("--mode=".length));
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
  } else {
    await writeFile(resolve(arg), stringifyData(value, 2) + "\n", {flag: "wx"});
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
