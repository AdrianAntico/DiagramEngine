// node live-client.cjs SESSION.json inspect | discover | status | pause | fit
// or send a single JSON request on stdin. The credential never goes on the command line.
const fs=require('node:fs'),net=require('node:net');
function request(file,request) {
  const {key,port}=JSON.parse(fs.readFileSync(file,'utf8'));
  return new Promise((resolve,reject)=>{
    const socket=net.connect(port,'127.0.0.1',()=>socket.write(JSON.stringify({key,request})+'\n'));
    let out='';
    socket.setTimeout(15000,()=>socket.destroy(Error('Timeout. Inspect before retrying.')));
    socket.setEncoding('utf8').on('data',s=>out+=s).on('error',reject).on('end',()=>{
      try{resolve(JSON.parse(out));}catch{reject(Error('Lost connection. Inspect before retrying.'));}
    });
  });
}
module.exports=request;
if(require.main===module) (async()=>{
  const result=await request(process.argv[2],process.argv[3]?{operation:process.argv[3]}:JSON.parse(fs.readFileSync(0,'utf8')));
  console.log(JSON.stringify(result));
  if(result.error)process.exitCode=1;
})().catch(e=>{console.error(e.message);process.exitCode=1;});
