"""Local inference-free reconstruction of hidden background and high contrast strokes."""
import cv2
import numpy as np


def restore(rgb, cut):
    """Continue edge colours inward, bridging aligned stripes and smooth gradients."""
    if not cut.any():
        return rgb.copy()
    if cut.all():
        raise ValueError("No surrounding background. Leave a margin around the diagram.")
    # Multi-scale diffusion keeps large holes from collapsing into a constant patch.
    mask=cut.astype('uint8')
    field=cv2.inpaint(np.ascontiguousarray(rgb),mask,4,cv2.INPAINT_NS)
    estimates=[]
    weights=[]
    for vertical in (False,True):
        holes=mask.T if vertical else mask
        src=rgb.transpose(1,0,2) if vertical else rgb
        rows,cols=np.nonzero(holes)
        index=np.arange(holes.shape[1])
        first=np.maximum.accumulate(np.where(holes,-1,index),axis=1)[rows,cols]
        last=np.minimum.accumulate(np.where(holes,holes.shape[1],index)[:,::-1],axis=1)[:,::-1][rows,cols]
        ok=(first>=0)&(last<holes.shape[1])
        r,c=rows[ok],cols[ok]
        l,u=first[ok],last[ok]
        a,b=src[r,l].astype(float),src[r,u].astype(float)
        distance=(u-l).astype(float)
        similarity=np.abs(a-b).mean(1)
        weight=np.zeros(mask.shape,np.float32)
        guess=np.zeros_like(rgb)
        key=(c,r) if vertical else (r,c)
        weight[key]=1/(1+similarity/18)**2/distance
        guess[key]=(a+(b-a)*((c-l)/distance)[:,None]).round()
        weights.append(weight)
        estimates.append(guess)
    w=(weights[0]+weights[1])
    valid=w>0
    bridge=sum(g.astype('float32')*v[:,:,None] for g,v in zip(estimates,weights))
    # Long, unrelated edges should have less influence than nearby visible pixels.
    alpha=np.minimum(.94,1000*w[valid,None])
    field[valid]=np.rint((1-alpha)*field[valid]+alpha*bridge[valid]/w[valid,None])
    return field


def extra_strokes(rgb,parts,lines):
    """Dark or light lines, including antialiased and dashed segments."""
    field=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(float)
    for i,(kind,(x,y,a,b),_) in enumerate(parts):
        for j,(other,(u,v,c,d),_) in enumerate(parts[:i]):
            if any({i,j}==set(edge[:2]) for edge in lines):continue
            if 'prism' in (kind,other) or max(a,c)>3*min(a,c) or max(b,d)>3*min(b,d):continue
            for vertical in (False,True):
                view=field.T if vertical else field
                boxes=[(q,p,h,w) if vertical else (p,q,w,h) for _,(p,q,w,h),_ in parts]
                left,right=sorted([i,j],key=lambda t:boxes[t][0])
                l,t,width,height=boxes[left]
                end,r,_,size=boxes[right]
                start=l+width
                if not 6<=end-start<=min(300,7*min(size,height)):continue
                if abs(t+height/2-r-size/2)>max(4,.18*min(height,size)):continue
                mid=round((t+height/2+r+size/2)/2)
                if not 8<=mid<len(view)-8:continue
                if any(k not in (i,j) and p<end and p+w>start and q<=mid<q+h for k,(p,q,w,h) in enumerate(boxes)):continue
                sample=view[mid-7:mid+8,start:end]
                delta=sample[4:11]-np.median(sample[[0,1,13,14]],axis=0)
                for polarity in (1,-1):
                    high=delta*polarity>23
                    row=int(high.sum(1).argmax())
                    hits=high[max(row-1,0):row+2].any(0)
                    missing=np.diff(np.r_[-1,np.flatnonzero(hits),len(hits)])-1
                    if hits.mean()>=.68 and missing.max()<=5 and (high.sum(0)>=6).mean()<.18:
                        lines.append((left,right,vertical,start,end,mid+row-3))
                        break
