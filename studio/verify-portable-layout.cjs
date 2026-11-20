const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const {mkdirSync, readFileSync, writeFileSync} = require("node:fs");
const {join, resolve} = require("node:path");

const [portable, destination] = process.argv.slice(2);
if (process.platform !== "win32" || !portable || !destination)
  throw Error("Use node studio/verify-portable-layout.cjs PORTABLE NEW_EVIDENCE on Windows.");
const app = resolve(portable);
const evidence = resolve(destination);
mkdirSync(evidence);
const executable = join(app, "DiagramEngine Studio.exe");
const cli = join(app, "resources", "app", "dist", "cli.mjs");
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  !/^(?:PATH|PYTHON.*|R_(?:HOME|USER|LIBS.*|ENVIRON.*|PROFILE.*)|DIAGRAMENGINE_(?:PYTHON|RSCRIPT|STUDIO_NODE))$/i.test(key)));
env.Path = [join(env.SystemRoot, "System32"), env.SystemRoot].join(";");
env.ELECTRON_RUN_AS_NODE = "1";

function command(...args) {
  return execFileSync(executable, [cli, ...args], {
    cwd: evidence, env, windowsHide: true, timeout: 45000, encoding: "utf8",
  });
}

const sources = {
  python: `from diagramengine import Arrange, Diagram, Edge, Node, LayoutParams
diagram = Arrange(Diagram([Node(1, "Prepared", metadata={"signed": -0.0, "sample": 1.0000000000000002}),
  Node("1", "Reviewed")], [Edge("handoff", 1, "1")], id="portable-layout",
  LayoutParams=LayoutParams(algorithm="elk-layered")))
`,
  r: `library(DiagramEngine)
diagram <- Arrange(Diagram(list(Node(1L, "Prepared", metadata=list(signed=-0.0,sample=1.0000000000000002)),
  Node("1", "Reviewed")), list(Edge("handoff", 1L, "1")), id="portable-layout",
  LayoutParams=LayoutParams(algorithm="elk-layered")))
`,
};
const native = {};
for (const [language, source] of Object.entries(sources)) {
  const project = join(evidence, language + ".destudio");
  const path = join(evidence, language === "r" ? "layout.R" : "layout.py");
  writeFileSync(path, source, {flag: "wx"});
  command("init", project, "Portable layout");
  command("source", project, path, language);
  assert.throws(() => command("build", project), /--trust-source/);
  command("build", project, "--trust-source");
  command("validate", project);
  const saved = JSON.parse(readFileSync(join(project, "studio.json"), "utf8"));
  assert.equal(saved.source, source);
  const diagram = saved.base;
  assert.notDeepEqual(diagram.nodes.map(node => [node.NodeParams.x, node.NodeParams.y]),
                      [[0, 0], [0, 0]]);
  assert.deepEqual(diagram.nodes.map(node => node.id), [1, "1"]);
  assert.deepEqual(diagram.edges.map(edge => [edge.id, edge.source, edge.target]), [["handoff", 1, "1"]]);
  assert.ok(Object.is(diagram.nodes[0].metadata.signed, -0));
  assert.equal(diagram.nodes[0].metadata.sample, 1.0000000000000002);
  native[language] = diagram;
  command("export", project, join(evidence, language + ".pptx"), "pptx");
}
assert.deepEqual(native.python, native.r);
console.log(JSON.stringify({bundledLanguages: Object.keys(native), systemOnlyPath: env.Path,
                            nativeParity: true, precision: true, pptx: true}));
