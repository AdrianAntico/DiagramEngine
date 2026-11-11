async page=>{
 await page.setViewportSize({width:1440,height:1000});
 await page.goto(new URL('/final/dense.html',page.url()).href);
 await page.waitForFunction(()=>document.querySelector('[data-de-mount]')?.diagramEngine?.flow?.getNodes().length===10000);
 await page.evaluate(async()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine;
  await a.Fit();
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 });
 const target=await page.evaluate(()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine;
  for(const hit of document.querySelectorAll('.react-flow__edge-interaction')){
   const length=hit.getTotalLength(),edge=hit.closest('.react-flow__edge');
   for(const fraction of [.25,.5,.75]){
    const point=hit.getPointAtLength(length*fraction).matrixTransform(hit.getScreenCTM());
    if(document.elementFromPoint(point.x,point.y)?.closest('.react-flow__edge')===edge)
     return {x:point.x,y:point.y,id:a.flow.getEdge(edge.dataset.id).data.edge.id};
   }
  }
  throw Error('No physical edge target after Fit');
 });
 await page.mouse.click(target.x,target.y);
 await page.waitForFunction(id=>document.querySelector('[data-de-mount]').diagramEngine.Inspect().selection.edges.includes(id),target.id);
 return page.evaluate(async()=>{
  const a=document.querySelector('[data-de-mount]').diagramEngine;
  const paths=[...document.querySelectorAll('.react-flow__edge-path')].map(el=>el.getAttribute('d'));
  const v=a.flow.getViewport(),width=1440,height=510;
  const scope=document.createElement('div');
  Object.assign(scope.style,{position:'fixed',inset:'0 auto auto 0',zIndex:99999,background:'#fff'});
  document.body.append(scope);
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('width',width);svg.setAttribute('height',height);
  const canvas=document.createElement('canvas'),webgl=document.createElement('canvas');
  canvas.width=webgl.width=width;canvas.height=webgl.height=height;
  const ctx=canvas.getContext('2d'),gl=webgl.getContext('webgl');
  const lines=[];
  for(const path of paths){
   const points=path.match(/[ML] [^ ,]+,[^ ]+/g)?.map(p=>p.slice(2).split(',').map(Number))||[];
   for(let i=1;i<points.length;i++)for(const [x,y] of [points[i-1],points[i]])lines.push(2*(x*v.zoom+v.x)/width-1,1-2*(y*v.zoom+v.y)/height);
  }
  let program,buffer;
  if(gl){
   const shader=(kind,source)=>{const s=gl.createShader(kind);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
   program=gl.createProgram();
   gl.attachShader(program,shader(gl.VERTEX_SHADER,'attribute vec2 p; void main(){gl_Position=vec4(p,0.0,1.0);}'));
   gl.attachShader(program,shader(gl.FRAGMENT_SHADER,'precision mediump float; void main(){gl_FragColor=vec4(0.1,0.5,0.6,1.0);}'));
   gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
   gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
   const attr=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
  }
  const vertices=new Float32Array(lines),raster=[];
  const frame=()=>new Promise(requestAnimationFrame);
  try{
   for(let trial=0;trial<8;trial++)for(const mode of (trial%2?['webgl','canvas','svg']:['svg','canvas','webgl'])){
    if(mode==='webgl'&&!gl)continue;
    const element={svg,canvas,webgl}[mode];scope.replaceChildren(element);await frame();
    const start=performance.now();
    if(mode==='svg'){
     const group=document.createElementNS(ns,'g');group.setAttribute('transform','translate('+v.x+' '+v.y+') scale('+v.zoom+')');
     group.setAttribute('fill','none');group.setAttribute('stroke','#1a8099');
     for(const d of paths){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);group.append(path);}
     svg.replaceChildren(group);
    }else if(mode==='canvas'){
     ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,width,height);
     ctx.setTransform(v.zoom,0,0,v.zoom,v.x,v.y);ctx.strokeStyle='#1a8099';
     for(const d of paths)ctx.stroke(new Path2D(d));
    }else{
     gl.clear(gl.COLOR_BUFFER_BIT);gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STREAM_DRAW);
     gl.drawArrays(gl.LINES,0,vertices.length/2);gl.finish();
    }
    const submit=performance.now()-start;
    await frame();await frame();raster.push({mode,submit,twoFrames:performance.now()-start});
   }
  }finally{scope.remove();if(gl){gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();}}
  return {physicalPostFitSelection:true,paths:paths.length,linearSegments:vertices.length/4,webgl:!!gl,raster,
   scope:'Raw path-only redraw. No wrappers, ports, markers, labels, editing or accessibility in the substrate probe.'};
 });
}
