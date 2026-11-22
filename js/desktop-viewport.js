function anchor(box) {
 return {x:box.x+(box.anchorX??box.width/2),y:box.y+box.height/2};
}

function visible(box, viewport, surface) {
 const {x,y,zoom}=viewport;
 const left=box.x*zoom+x,top=box.y*zoom+y,width=box.width*zoom,height=box.height*zoom;
 const point=anchor(box),atX=point.x*zoom+x,atY=point.y*zoom+y;
 const insetX=Math.min(12,surface.width/4),insetY=Math.min(12,surface.height/4);
 if(atX<insetX||atX>surface.width-insetX||atY<insetY||atY>surface.height-insetY)return false;
 const overlapX=Math.min(left+width,surface.width)-Math.max(left,0);
 const overlapY=Math.min(top+height,surface.height)-Math.max(top,0);
 return overlapX>=Math.min(width*.55,surface.width*.7)&&overlapY>=Math.min(height*.55,surface.height*.7);
}

export function viewportAfterResize(authored,displayed,previous,next,boxes,selection=[]) {
 if(boxes.some(box=>visible(box,authored,next)))return authored;
 const previouslyVisible=boxes.filter(box=>visible(box,displayed,previous));
 if(!previouslyVisible.length)return displayed;
 const selected=new Set(selection),preferred=previouslyVisible.filter(box=>selected.has(box.id));
 const focus=preferred.length?preferred:previouslyVisible;
 if(focus.some(box=>visible(box,displayed,next)))return displayed;

 // Keep the same world point at the center before seeking an individual shape.
 const {zoom}=displayed;
 const centered={x:displayed.x+(next.width-previous.width)/2,
  y:displayed.y+(next.height-previous.height)/2,zoom};
 if(focus.some(box=>visible(box,centered,next)))return centered;

 // In a sparse diagram, the preserved center may fall between shapes.
 let target,distance=Infinity;
 for(const box of focus){
  const point=anchor(box);
  const offset=Math.hypot(point.x*zoom+displayed.x-previous.width/2,point.y*zoom+displayed.y-previous.height/2);
  if(offset<distance){target=point;distance=offset;}
 }
 return {x:next.width/2-target.x*zoom,y:next.height/2-target.y*zoom,zoom};
}
