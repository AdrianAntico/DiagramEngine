import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';

// No HTTP, arbitrary scripts, shell commands or caller-specified file paths.
export async function liveBridge(folder, invoke) {
  const key=randomBytes(32).toString('hex'), path=join(folder,'live-session.json');
  let busy=false, stopped=false;
  const server=createServer(socket=>{
    socket.on('error',()=>socket.destroy());
    socket.setTimeout(10000,()=>socket.destroy());
    let raw='';
    socket.setEncoding('utf8');
    socket.on('data',async chunk=>{
      raw+=chunk;
      if(raw.length>70000)return socket.destroy();
      if(!raw.includes('\n'))return;
      socket.removeAllListeners('data');
      const reply=data=>socket.end(JSON.stringify(data)+'\n');
      let payload;
      try{payload=JSON.parse(raw);}catch{return socket.destroy();}
      if(stopped||payload.key!==key)return reply({error:'Unauthorized session.'});
      if(busy)return reply({error:'Busy. Inspect again.'});
      busy=true;
      try{reply(await invoke(payload.request));}
      catch{reply({error:'Studio unavailable. Inspect before retrying.'});}
      finally{busy=false;}
    });
  });
  server.maxConnections=8;
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  try{await writeFile(path,JSON.stringify({key,port:server.address().port}),{mode:0o600});}
  catch(error){server.close();throw error;}
  // Wake Electron's main-loop socket polling while a live session is enabled.
  const wake=setInterval(()=>{},50);
  wake.unref();
  return async()=>{stopped=true;clearInterval(wake);server.close();await unlink(path).catch(()=>{});};
}
