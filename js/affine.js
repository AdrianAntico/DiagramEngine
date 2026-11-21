// Core's planar transform convention matches the SVG affine matrix order.
export const identityAffine=Object.freeze([1,0,0,1,0,0]);

export function composeAffine([a,b,c,d,x,y],[e,f,g,h,u,v]) {
 return [a*e+c*f,b*e+d*f,a*g+c*h,b*g+d*h,a*u+c*v+x,b*u+d*v+y];
}

export function boxAffine({x,y,width,height},pose) {
 const w=pose.width??width,h=pose.height??height;
 const radians=((pose.rotation??0)%360)*Math.PI/180;
 const scale=pose.scale??1,c=Math.cos(radians)*scale,s=Math.sin(radians)*scale;
 return {rigid:[c,s,-s,c,(pose.x??x)+w/2-c*w/2+s*h/2,(pose.y??y)+h/2-s*w/2-c*h/2],
  ratio:[w/width,0,0,h/height,0,0]};
}

export function affineBounds([a,b,c,d,tx,ty],{x,y,right,bottom}) {
 const px=tx+a*x+c*y,py=ty+b*x+d*y;
 const ax=a*(right-x),ay=b*(right-x),bx=c*(bottom-y),by=d*(bottom-y);
 return {x:px+Math.min(0,ax)+Math.min(0,bx),y:py+Math.min(0,ay)+Math.min(0,by),
  right:px+Math.max(0,ax)+Math.max(0,bx),bottom:py+Math.max(0,ay)+Math.max(0,by)};
}
