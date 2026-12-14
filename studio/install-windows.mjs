import {cp, lstat, mkdir, mkdtemp, realpath, rename, rm} from "node:fs/promises";
import {basename, dirname, isAbsolute, join, relative, resolve, sep} from "node:path";

async function canonical(path) {
  try { return await realpath(path); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    if (dirname(path) === path) throw error;
    return join(await canonical(dirname(path)), basename(path));
  }
}
async function install() {
  const source = await realpath(dirname(process.execPath));
  const requested = resolve(process.argv[2] ?? join(process.env.LOCALAPPDATA, "Programs", "Diagram Studio Preview 0.3.0"));
  const destination = await canonical(requested);
  const inside = relative(source, destination);
  if (!inside || (!isAbsolute(inside) && inside !== ".." && !inside.startsWith(".." + sep)))
    throw Error("Choose an installation folder outside the portable application.");
  await lstat(destination).then(() => {
    throw Error("The installation folder already exists. Choose a new folder.");
  }, error => { if (error.code !== "ENOENT") throw error; });
  const parent = dirname(destination);
  await mkdir(parent, {recursive: true});
  const staging = await mkdtemp(join(parent, ".diagramengine-install-"));
  try {
    const app = join(staging, "app");
    await cp(source, app, {recursive: true, errorOnExist: true, force: false});
    await rename(app, destination);
  } finally {
    await rm(staging, {recursive: true, force: true});
  }
  console.log("Installed DiagramEngine Studio in " + destination);
}

install().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
