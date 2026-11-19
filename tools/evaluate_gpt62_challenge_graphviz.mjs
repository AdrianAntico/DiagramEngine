// Execute the locally pinned Graphviz WASM. No hosted service receives diagrams.
import {readFile, writeFile} from 'node:fs/promises';
import {instance, graphvizVersion} from '@viz-js/viz';

const [source, destination, engine = 'dot'] = process.argv.slice(2);
const viz = await instance();
const result = viz.render(await readFile(source, 'utf8'), {engine, format:'svg'});
if (result.status !== 'success') throw Error(JSON.stringify(result.errors));
await writeFile(destination, result.output);
console.log(JSON.stringify({graphvizVersion, diagnostics:result.errors}));
