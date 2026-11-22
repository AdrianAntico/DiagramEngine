import {readFile} from "node:fs/promises";

const frozen=JSON.parse(await readFile(new URL("studio-agent-effectiveness.json",import.meta.url),"utf8"));
const recovery=frozen.cases.find(item=>item.id==="text-recovery-network").expect;

export function recoveryRegions(size,format) {
  const regions=Math.floor(size/(recovery.labels.length+1));
  const remaining=size-regions*(recovery.labels.length+1);
  const nested=Math.min(4,remaining);
  const groups=Array.from({length:regions},(_,i)=>"Region "+(i+1));
  const nodes=[], connections=[];
  const localId=name=>recovery.labels.indexOf(name)+1;
  for (let region=1;region<=regions;region++) {
    const offset=nodes.length;
    const response=region<=nested ? groups.push(["Response services",region]) : region;
    for (const label of recovery.labels)
      nodes.push([label+" · R"+region,["Detection service","Triage console"].includes(label)?response:region]);
    for (const [source,target] of recovery.relationships)
      connections.push([offset+localId(source),offset+localId(target)]);
    if (region>1)
      connections.push([offset-recovery.labels.length+localId("Closeout desk"),
        offset+localId("Regional intake"),"handoff","directed"]);
  }
  for (let i=0;i<remaining-nested;i++) {
    nodes.push(["Standby console "+(i+1),i+1]);
    connections.push([i*recovery.labels.length+localId("Health probe"),nodes.length,"status","directed"]);
  }
  return {format,title:"Federated recovery network",direction:"TB",groups,nodes,connections};
}
