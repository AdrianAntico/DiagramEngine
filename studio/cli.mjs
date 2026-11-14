import {resolve, dirname} from "node:path";
import {writeFile} from "node:fs/promises";
import {project, load, save, effective, exportProject, makeOperations, check, stringifyData, workspaceFile} from "./project.mjs";
import {writeHandoff, adoptResult, readText} from "./handoff.mjs";
import {readPublication} from "./analytical.mjs";
import {readReference} from "./references.mjs";
import {buildProject, exportPowerPoint, exportBoardPowerPoint} from "./runner.mjs";

async function main() {
  const [command, location, arg, option, extra, ...remaining] = process.argv.slice(2);
  if (!location || !["init", "inspect", "validate", "source", "reference", "context", "publication", "handoff", "adopt", "set-label", "build", "export", "export-board", "pack", "unpack"].includes(command)) {
    throw Error("Usage: studio init|inspect|validate|source|reference|context|publication|handoff|adopt|set-label|build|export|export-board|pack|unpack WORKSPACE [ARG]");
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
  if (command === "inspect") {
    const document = effective(value);
    console.log(stringifyData({title: value.title, revision: value.revision, language: value.language,
      sourceBytes: Buffer.byteLength(value.source), references: value.references.map(({id, name, type}) => ({id, name, type})), operations: value.operations.length, nodes: document.nodes.length,
      edges: document.edges.length,
      publication: value.publication?.manifest ?? null}, 2));
  } else if (command === "validate") {
    check(value);
    console.log("Valid Studio project");
  } else if (command === "source") {
    const language = option || value.language;
    const source = await readText(resolve(arg), 1000000);
    await save(path, {...value, language, source}, token);
  } else if (command === "reference") {
    const reference = await readReference(resolve(arg));
    await save(path, {...value, references: [...value.references, reference]}, token);
  } else if (command === "context") {
    if (!arg || option) throw Error("Use context WORKSPACE UTF8_TEXT_FILE");
    const context = await readText(resolve(arg), 400000);
    await save(path, {...value, context}, token);
  } else if (command === "publication") {
    if (!arg) throw Error("Provide a publication manifest");
    await save(path, {...value, publication: await readPublication(resolve(arg))}, token);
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
    await save(path, await adoptResult(value, resolve(arg), source && resolve(source), language,
      receipt && resolve(receipt.slice("--handoff=".length)), replay), token);
  } else if (command === "set-label") {
    if (!arg || typeof option !== "string") throw Error("Provide a string node ID and label");
    const document = effective(value);
    const node = document.nodes.find(item => item.id === arg);
    if (!node) throw Error("Unknown string node ID");
    node.label = option;
    await save(path, {...value, operations: makeOperations(value.base, document)}, token);
  } else if (command === "build") {
    if (arg !== "--trust-source") throw Error("Build executes local code with your permissions. Pass --trust-source explicitly.");
    if (option?.startsWith("--viewport=") && !["--viewport=visual", "--viewport=source"].includes(option))
      throw Error("Choose --viewport=visual or --viewport=source");
    await save(path, await buildProject(value, dirname(path), option?.startsWith("--viewport=") ? undefined : option,
      option === "--viewport=visual" ? () => "visual" : option === "--viewport=source" ? () => "source" : undefined), token);
  } else if (command === "export") {
    if (!arg || !option) throw Error("Provide an output path and export format");
    if (option === "pptx") await exportPowerPoint(value, resolve(arg));
    else await exportProject(value, resolve(arg), option);
  } else if (command === "export-board") {
    if (!arg || !option || extra) throw Error("Use export-board WORKSPACE OUTPUT_PPTX REPRESENTATIONS_JSON");
    await exportBoardPowerPoint(value.publication, resolve(arg), resolve(option));
  } else {
    await writeFile(resolve(arg), stringifyData(value, 2) + "\n", {flag: "wx"});
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
