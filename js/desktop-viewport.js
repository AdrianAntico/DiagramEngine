function visible(box, viewport, surface) {
 const {x,y,zoom}=viewport;
 const left=box.x*zoom+x,top=box.y*zoom+y,width=box.width*zoom,height=box.height*zoom;
 const overlapX=Math.min(left+width,surface.width)-Math.max(left,0);
 const overlapY=Math.min(top+height,surface.height)-Math.max(top,0);
 return overlapX>=Math.min(12,width/2,surface.width/2)&&overlapY>=Math.min(12,height/2,surface.height/2);
}

export function viewportAfterResize(authored,displayed,previous,next,boxes) {
 if(boxes.some(box=>visible(box,authored,next)))return authored;
 const previouslyVisible=boxes.filter(box=>visible(box,displayed,previous));
 if(!previouslyVisible.length)return displayed;
 if(previouslyVisible.some(box=>visible(box,displayed,next)))return displayed;

 // Keep the same world point at the center before seeking an individual shape.
 const {zoom}=displayed;
 const centered={x:displayed.x+(next.width-previous.width)/2,
  y:displayed.y+(next.height-previous.height)/2,zoom};
 if(previouslyVisible.some(box=>visible(box,centered,next)))return centered;

 // In a sparse diagram, the preserved center may fall between shapes.
 let target,distance=Infinity;
 for(const box of previouslyVisible){
  const x=(box.x+box.width/2)*zoom,y=(box.y+box.height/2)*zoom;
  const offset=Math.hypot(x+displayed.x-previous.width/2,y+displayed.y-previous.height/2);
  if(offset<distance){target={x,y};distance=offset;}
 }
 return {x:next.width/2-target.x,y:next.height/2-target.y,zoom};
}
