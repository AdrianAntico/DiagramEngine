import {spawn} from 'node:child_process';
import {join} from 'node:path';

export function launchStudy(python, directory, profile, folder, options, signal) {
  const {mode, labelsOnly, digest, cloud} = options;
  if(!['standard','ollama','cloud','vision'].includes(mode)||!/^[a-f0-9]{64}$/.test(digest))
    throw Error('Invalid reconstruction request.');
  if(mode==='cloud' && (cloud?.consent!==true || !cloud.key || !cloud.endpoint))
    throw Error('Confirm image sharing and supply the endpoint and key.');
  const args=[join(directory,'local_study.py'),join(profile,'live-session.json'),folder,'--mode',mode,'--desktop'];
  if(labelsOnly)args.push('--labels-only');
  if(options.parts)args.push('--parts');
  return new Promise((resolve,reject)=>{
    const child=spawn(python,args,{windowsHide:true,signal,stdio:['pipe','ignore','pipe']});
    let errors='';
    child.stderr.on('data',chunk=>{ errors=(errors+chunk).slice(-3000); });
    child.on('error',()=>reject(Error(signal.aborted?'Reconstruction stopped. Inspect the canvas.':'Set DIAGRAMENGINE_PYTHON to a Python interpreter with numpy, opencv-python and playwright.')));
    child.stdin.on('error',()=>{}); // Early process failure is reported by error or close.
    child.stdin.end(JSON.stringify({digest,cloud:mode==='cloud'?cloud:null}));
    child.on('close',code=>{
      if(code===0)return resolve();
      if(errors.includes('ModuleNotFoundError'))return reject(Error('Install numpy, opencv-python and playwright in DIAGRAMENGINE_PYTHON.'));
      const message=errors.match(/local_study\.py: error: (.+)/)?.[1];
      reject(Error(message||'Tracing failed. Check Edge and Python dependencies, then inspect any partial edits.'));
    });
  });
}
