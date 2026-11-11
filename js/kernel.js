import ELK from 'elkjs/lib/elk.bundled.js';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {arrangeGraph} from './layout';
import {insertStep,removeStep} from './process-edit';
import {importInterchange,exportInterchange} from './interchange';
import {stringifyData,validate,parseData} from './model';
if(!globalThis.crypto)globalThis.crypto=webcrypto;
try{const request=parseData(readFileSync(0,'utf8'));let value;
 if(request.operation==='arrange')value=await arrangeGraph(validate(request.document),request.ids??null,request.fixed??[],()=>new ELK());
 else if(request.operation==='insertStep')value=insertStep(request.document,request.connection,request.step,request.next_id,request.input_port,request.output_port);
 else if(request.operation==='removeStep')value=removeStep(request.document,request.node_id);
 else if(request.operation==='import')value=await importInterchange(request.text,request.format,request.preserve??true);
 else if(request.operation==='export')value=await exportInterchange(request.document,request.format);
 else throw Error('Unknown native operation');process.stdout.write(stringifyData(value));
}catch(e){process.stderr.write(String(e.message));process.exitCode=1;}
