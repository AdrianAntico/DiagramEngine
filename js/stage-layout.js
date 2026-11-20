import {topologicalOrder} from './dependencies';
import {clone,defaultSides,defaults,portPoint,theme,validate} from './model';

const shapes=new Set(['rectangle','roundrect','ellipse','diamond']);

function compactLabel(node,font){
 const {NodeParams:g,NodeStyleParams:s}=node;
 if(!node.label)return true;
 if((s.font_family||font)!=='Arial'||s.border_width>2||s.label_angle)return false;
 // The compact case is limited to single letters or short decimal badges
 // that fit inside the native label margins and the shape's actual outline.
 const numeric=/^[0-9]{1,3}$/.test(node.label);
 if(!numeric&&!/^[A-Za-z]$/.test(node.label))return false;
 const halfWidth=s.font_size*(numeric ? .31*node.label.length : .5);
 const halfHeight=.75*s.font_size;
 if(halfWidth>g.width/2-8||halfHeight>g.height/2-4||
    node.label.length>1&&2*halfWidth>g.width*(g.shape==='diamond' ? .7 : 1)-24)return false;
 const wide=halfWidth/(g.width/2-1),tall=halfHeight/(g.height/2-1);
 if(g.shape==='diamond')return wide+tall<=1;
 if(g.shape==='ellipse')return wide**2+tall**2<=1;
 return true;
}

function improveOrder(ranks,incoming,outgoing){
 const row=new Map(), position=ids=>ids.forEach((id,i)=>row.set(id,i));
 ranks.forEach(position);
 const sections=ranks.map(ids=>ids.flatMap(id=>outgoing.get(id)));
 function crossings(i){
  let count=0;
  const edges=sections[i];
  for(let a=0;a<edges.length;a++)for(let b=a+1;b<edges.length;b++){
   const first=edges[a],second=edges[b];
   if((row.get(first.source)-row.get(second.source))*(row.get(first.target)-row.get(second.target))<0)count++;
  }
  return count;
 }
 const score=i=>(i?crossings(i-1):0)+(i+1<ranks.length?crossings(i):0);
 for(let pass=0;pass<6;pass++){
  let improved=false;
  for(const reverse of [false,true]){
   const start=reverse?ranks.length-2:1,step=reverse?-1:1;
   for(let i=start;reverse?i>=0:i<ranks.length;i+=step){
    const ids=ranks[i];
    const centers=new Map(ids.map(id=>{
     const adjacent=(reverse?outgoing:incoming).get(id);
     const center=adjacent.length?adjacent.reduce((sum,e)=>sum+row.get(reverse?e.target:e.source),0)/adjacent.length:row.get(id);
     return [id,center];
    }));
    const alternative=[...ids].sort((a,b)=>centers.get(a)-centers.get(b)||row.get(a)-row.get(b));
    const previous=score(i);
    position(alternative);
    if(score(i)<previous){ranks[i]=alternative;improved=true;}
    else position(ids);
   }
  }
  if(!improved)break;
 }
 return row;
}

// Flat switch fabrics and staged pipelines can keep their declared ranks
// intact while sharing routing lanes that carry disjoint vertical spans.
export function arrangeAdjacentStages(document){
 const {nodes,edges,LayoutParams:layout}=document,font=theme(document).font;
 if(edges.length<8||edges.length>80||nodes.some(n=>n.ports.length||n.NodeParams.parent!==null||
    n.NodeParams.clip_path||n.NodeStyleParams.mask_path||n.NodeContentParams.kind!=='plain'||
    !shapes.has(n.NodeParams.shape)||!compactLabel(n,font))||
    edges.some(edge=>edge.label||edge.EdgeParams.routing!=='orthogonal'||edge.EdgeParams.waypoints.length||
     edge.EdgeParams.label_offset_x||edge.EdgeParams.label_offset_y))return null;
 const draft=clone(document),ids=nodes.map(n=>n.id),index=new Map(draft.nodes.map(n=>[n.id,n]));
 const incoming=new Map(ids.map(id=>[id,[]])),outgoing=new Map(ids.map(id=>[id,[]]));
 for(const e of draft.edges){outgoing.get(e.source).push(e);incoming.get(e.target).push(e);}
 if(ids.some(id=>!incoming.get(id).length&&!outgoing.get(id).length))return null;
 const order=topologicalOrder(ids,incoming,outgoing);
 if(!order)return null;
 const rank=new Map(ids.map(id=>[id,0])),ranks=[];
 for(const id of order){
  const level=rank.get(id);
  (ranks[level]??=[]).push(id);
  for(const edge of outgoing.get(id))rank.set(edge.target,Math.max(rank.get(edge.target),level+1));
 }
 if(ranks.length<3||draft.edges.some(e=>rank.get(e.source)+1!==rank.get(e.target)))return null;
 const row=improveOrder(ranks,incoming,outgoing),direction=layout.direction;
 const vertical=direction==='TB'||direction==='BT',sign=direction==='LR'||direction==='TB'?1:-1;
 const across=vertical?'x':'y',along=vertical?'y':'x',breadth=vertical?'width':'height',depth=vertical?'height':'width';
 const [exit,enter]=defaultSides(direction);
 const ink=Math.max(...edges.map(e=>e.EdgeStyleParams.width));
 const pitch=Math.max(4,Math.ceil(ink)+2),gutter=Math.max(1,ink/2),lead=16;
 const attachments=new Map();
 for(const stage of ranks){
  let top=0;
  for(const id of stage){
   const node=index.get(id),g=node.NodeParams;
   g[across]=top;top+=g[breadth]+8;
   for(const [role,side,links] of [['target',enter,incoming.get(id)],['source',exit,outgoing.get(id)]]){
    const peer=role==='target'?'source':'target';
    links.sort((a,b)=>row.get(a[peer])-row.get(b[peer]));
    const separate=links.length>1&&g.shape!=='diamond';
    if(separate&&.6*g[breadth]/links.length<ink+1)return null;
    for(const [i,edge] of links.entries()){
     const offset=separate ? .2+.6*(i+.5)/links.length : .5;
     if(separate){
      const port='stage-'+(node.ports.length+1);
      node.ports.push({...defaults('Port'),id:port,side,offset});
      edge.EdgeParams[role+'_port']=port;
     }
     const at=g[across]+portPoint(g,side,offset)[across];
     if(!attachments.has(edge))attachments.set(edge,{});
     attachments.get(edge)[role]=at;
    }
   }
  }
 }
 let start=0;
 for(const stage of ranks){
  const span=Math.max(...stage.map(id=>index.get(id).NodeParams[depth]));
  for(const id of stage){
   const g=index.get(id).NodeParams;
   g[along]=(sign===1?start:-start-span)+(span-g[depth])/2;
  }
  const links=stage.flatMap(id=>outgoing.get(id)).map(edge=>({edge,...attachments.get(edge)}));
  const up=links.filter(a=>a.source>a.target).sort((a,b)=>a.source-b.source||a.target-b.target);
  const down=links.filter(a=>a.source<a.target).sort((a,b)=>b.source-a.source||b.target-a.target);
  const lanes=[];
  for(const {edge,source,target} of [...up,...down]){
   const low=Math.min(source,target),high=Math.max(source,target);
   let lane=0;
   for(const prior of lanes)
    if(low<=prior.high+gutter&&high>=prior.low-gutter)lane=Math.max(lane,prior.lane+1);
   lanes.push({low,high,lane});
   const rail=sign*(start+span+lead+lane*pitch);
   edge.EdgeParams.waypoints=vertical?[[source,rail],[target,rail]]:[[rail,source],[rail,target]];
  }
  start+=span+2*lead+pitch*Math.max(0,...lanes.map(item=>item.lane));
 }
 return validate(draft);
}
