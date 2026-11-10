import ELK from 'elkjs/lib/elk-api.js';
import workerSource from 'elk-worker-source';
import {fail} from './model';

// Native ELK Web Worker; only solver inputs/results cross this boundary.
// The mounted document, revision checks and React Flow commit remain in runtime.
export function browserLayoutSolver(jobs){
 if(typeof Worker!=='function')fail('Compound layout requires Web Workers; use host Arrange in this environment');
 if(jobs.size)fail('A compound layout is already running for this diagram');
 let worker,url,disposed=false,rejectFailure;
 const failure=new Promise((_,reject)=>{rejectFailure=reject;});
 try{url=URL.createObjectURL(new Blob([workerSource],{type:'application/javascript'}));worker=new Worker(url);}
 catch(e){if(url)URL.revokeObjectURL(url);fail('Cannot start compound-layout worker: '+e.message);}
 const elk=new ELK({workerFactory:()=>worker});
 const solver={layout:graph=>Promise.race([elk.layout(graph),failure]),dispose:()=>{if(disposed)return;disposed=true;worker.terminate();URL.revokeObjectURL(url);jobs.delete(solver);rejectFailure(Error('DIAGRAMENGINE: Compound layout was cancelled'));}};
 worker.addEventListener('error',event=>{event.preventDefault();rejectFailure(Error('DIAGRAMENGINE: Compound-layout worker failed; check worker-src CSP: '+(event.message||'worker unavailable or blocked')));});
 worker.addEventListener('messageerror',()=>rejectFailure(Error('DIAGRAMENGINE: Compound-layout worker response could not be decoded')));
 jobs.add(solver);return solver;
}
