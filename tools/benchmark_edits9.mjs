import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const [baseline, fixtures, output] = process.argv.slice(2).map(value => path.resolve(value));
await mkdir(output, {recursive: true});
const versions = [];
for (const [name, directory] of [['baseline',baseline],['candidate',process.cwd()]]) {
  const result = await build({
    stdin:{contents:"export * from './js/model.js'; export {makeStore} from './js/store.js';",resolveDir:directory},
    bundle:true,platform:'node',format:'esm',write:false,
  });
  const file = path.join(output,name+'.mjs');
  await writeFile(file,result.outputFiles[0].text);
  versions.push([name,await import(pathToFileURL(file).href)]);
}

const rows = [];
for (const nodes of [100,1000,5000]) for (const density of [1,2]) {
  const text = await readFile(path.join(fixtures,nodes+'-'+density+'.json'),'utf8');
  for (const [name,model] of density===1?versions:versions.toReversed()) {
    const initial = model.parseJSON(text);
    const store = model.makeStore(new EventTarget(), initial, 'author');
    const before = store.get(), times = [];
    for (let i=-4; i<30; i++) {
      const started = performance.now();
      const next = model.update(store.get(),{target:'n0',label:'Measured label '+i});
      assert.equal(store.commit(next).status,'model_applied');
      if (i>=0) times.push(performance.now()-started);
    }
    const after = store.get();
    assert.equal(after.nodes[0].label,'Measured label 29');
    assert.equal(after.edges,before.edges);
    assert(after.nodes.slice(1).every((node,i)=>node===before.nodes[i+1]));
    assert(model.equalNative(after.nodes[0].metadata,before.nodes[0].metadata));
    store.history('undo');
    assert.equal(store.get().nodes[0].label,'Measured label 28');
    store.history('redo');
    assert.equal(store.get(),after);
    store.destroy();
    const sorted = times.toSorted((a,b)=>a-b);
    rows.push({name,nodes,edges:before.edges.length,density,p50:sorted[14],p95:sorted[28],p99:sorted[29],raw:times});
  }
}
await writeFile(path.join(output,'MODEL-EDIT.json'),JSON.stringify(rows,null,2));
console.table(rows.map(({raw,...summary})=>summary));
