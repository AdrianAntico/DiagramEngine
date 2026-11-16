import {execFileSync} from "node:child_process";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";

const [output, runtime, option] = process.argv.slice(2);
if (process.platform !== "win32" || !output || process.argv.length > 5 ||
    (option !== undefined && (option !== "--python-only" || !runtime))) {
  throw Error("Use node studio/build-windows.mjs OUTPUT [RUNTIME [--python-only]] on Windows.");
}
const destination = resolve(output);
if (existsSync(destination)) throw Error("Choose a new portable output directory.");
const root = fileURLToPath(new URL("../", import.meta.url));
const run = (command, args) => execFileSync(command, args, {cwd: root, stdio: "inherit", windowsHide: true});
// npm.cmd requires cmd.exe on Windows. These commands contain no caller input.
const npm = command => run(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", command]);
npm("npm.cmd ci --no-audit --no-fund");
npm("npm.cmd --prefix studio ci --no-audit --no-fund");
npm("npm.cmd run build");
npm("npm.cmd --prefix studio run build");
run(process.execPath, ["studio/package-windows.mjs", destination, ...(runtime ? [resolve(runtime)] : []),
  ...(option ? [option] : [])]);
