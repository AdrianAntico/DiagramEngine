"""Trace sparse raster diagrams into native connections. No layout or label priors."""
import heapq
import cv2
import numpy as np


def panels(rgb, parts):
    """Recover outlined decisions, capsules and partially occluded peers."""
    if not parts or any(k!='panel' for k,_,_ in parts):
        return
    h,w=rgb.shape[:2]
    bg=np.median(rgb[::6,::6],axis=(0,1))
    delta=np.abs(rgb-bg).max(2)
    if (delta<30).mean()<.80:
        return
    binary=(delta>42).astype('uint8')
    boxes=[b for _,b,_ in parts]
    candidates=[]
    for x,y,a,b,n in cv2.connectedComponentsWithStats(1-binary)[2].tolist()[1:]:
        if a<w*.4 and .42*a*b<n and a>40 and b>25:
            candidates.append((x-3,y-3,a+6,b+6))
    # A corner may be hidden by a label. Require three supported sides.
    for c in cv2.findContours(binary,cv2.RETR_LIST,cv2.CHAIN_APPROX_SIMPLE)[0]:
        x,y,a,b=cv2.boundingRect(c)
        if any(abs(a-u)<u*.06 and abs(b-v)<v*.06 for _,_,u,v in boxes):
            roi=binary[y:y+b,x:x+a]
            if sum(z.any(axis).mean()>.78 for z,axis in
                   [(roi[:5],0),(roi[-5:],0),(roi[:,:5],1),(roi[:,-5:],1)])>=3:
                candidates.append((x,y,a,b))
    for x,y,a,b in candidates:
        if len(parts)>=24 or min(x,y,w-x-a,h-y-b)<1:continue
        if not any(.68*u<a<1.5*u and .6*v<b<1.8*v for _,_,u,v in boxes):continue
        if any(x<i+u and x+a>i and y<j+v and y+b>j for _,(i,j,u,v),_ in parts):continue
        parts.append(('panel',(x,y,a,b),np.ones((b,a),np.uint8)))


def walk(cost, origin, targets):
    """Least-cost ink paths from a terminal to other contacts. Prefer stroke centres."""
    h,w=cost.shape
    heap=[(0,origin)]
    seen=set()
    prev={origin:None}
    best={origin:0}
    pending=set(targets)
    while heap and pending:
        d,p=heapq.heappop(heap)
        if p in seen:continue
        seen.add(p)
        if p in pending:
            pending.remove(p)
            path=[]
            q=p
            while q is not None:
                path.append(q)
                q=prev[q]
            yield p,path[::-1]
        y,x=p
        for v in range(max(0,y-1),min(h,y+2)):
            for u in range(max(0,x-1),min(w,x+2)):
                q=v,u
                if not cost[q] or q in seen:continue
                score=d+cost[q]*(1.414 if u!=x and v!=y else 1)
                if score<best.get(q,float('inf')):
                    best[q]=score
                    prev[q]=p
                    heapq.heappush(heap,(score,q))


def routes(rgb,parts,cut):
    if len(parts)<2 or any(k!='panel' for k,_,_ in parts):return []
    delta=np.abs(rgb-np.median(rgb[::6,::6],axis=(0,1))).max(2)
    if (delta<30).mean()<.80:return []
    boxes=[b for _,b,_ in parts]
    allowed=cv2.dilate(cut,np.ones((11,11),np.uint8))==0
    mask=((delta>(min(122,np.percentile(delta,99)*.72) if np.median(rgb[::6,::6])>128 else 96))&allowed).astype('uint8')
    distance=cv2.distanceTransform(mask,cv2.DIST_L2,5)
    # Label gaps split a stroke. Bridge adjacent fragments only when both
    # are long strokes, and keep inferred pixels out of the erasure mask.
    _,components,stats,_=cv2.connectedComponentsWithStats(mask)
    spans=[]
    for i,(x,y,a,b,n) in enumerate(stats.tolist()[1:],1):
        if max(a,b)<28 or n>max(a,b)*10:continue
        yy,xx=np.nonzero(components[y:y+b,x:x+a]==i)
        spans.append((x,y,a,b,np.column_stack((xx+x,yy+y))))
    joined=mask.copy()
    if len(spans)<100:
        for ix,(x,y,a,b,p) in enumerate(spans):
            for u,v,c,d,q in spans[:ix]:
                if max(x-u-c,u-x-a,y-v-d,v-y-b)>44:continue
                # Match on a decimated boundary for long spans.
                left,right=p[::1+len(p)//400],q[::1+len(q)//400]
                gap=((left[:,None,:]-right)**2).sum(2)
                l,r=np.unravel_index(gap.argmin(),gap.shape)
                if gap[l,r]>44**2 or (gap[l,r]>12**2 and not (max(a,b)<180 and max(c,d)<180)):continue
                start,end=left[l],right[r]
                bridge=np.rint(np.linspace(start,end,50)).astype(int)
                if allowed[bridge[:,1],bridge[:,0]].all():
                    cv2.line(joined,tuple(start),tuple(end),1,1)
    _,cc,stats,_=cv2.connectedComponentsWithStats(joined)
    out=[]
    for index,(x,y,a,b,n) in enumerate(stats.tolist()[1:],1):
        if max(a,b)<14 or n>30000:continue
        region=np.s_[y:y+b,x:x+a]
        block=cc[region]==index
        yy,xx=np.nonzero(block & (mask[region]>0))
        xx+=x
        yy+=y
        terminals={}
        for i,(l,t,c,d) in enumerate(boxes):
            for side,gap,across,width in [('left',l-xx,yy-t,d),('right',xx-l-c+1,yy-t,d),
                                           ('top',t-yy,xx-l,c),('bottom',yy-t-d+1,xx-l,c)]:
                hit=np.flatnonzero((gap>=5)&(gap<=14)&(abs(across-width/2)<width*.32))
                if not hit.size:continue
                best=hit[np.argmin(gap[hit]+abs(across[hit]-width/2)*.2)]
                u,v=int(xx[best]),int(yy[best])
                score=gap[best]+abs(across[best]-width/2)*.2
                if i in terminals and terminals[i][0]<=score:continue
                offset=across[best]/width
                if abs(offset-.5)<.06:offset=.5
                terminals[i]=(score,(v-y,u-x),dict(side=side,offset=float(offset)))
        if not 2<=len(terminals)<=12:continue
        cost=np.where(block, np.where(mask[region],1+3/(.25+distance[region]),6),0)
        tips=set()
        for i,(_,point,anchor) in terminals.items():
            v,u=point
            near=(xx-u-x)**2+(yy-v-y)**2<22**2
            if distance[yy[near],xx[near]].max()>=3.4:tips.add(i)
        starts=set(terminals)-tips
        if not tips and len(terminals)==2:
            starts={min(terminals)}
        elif not starts or not tips or min(len(starts),len(tips))>1:continue
        for i in sorted(starts):
            _,origin,src=terminals[i]
            ends={point:j for j,(_,point,_) in terminals.items() if j not in starts}
            for end,path in walk(cost,origin,ends):
                j=ends[end]
                pts=np.array(path,np.int32)[:,::-1]+np.int32([x,y])
                vals=mask[pts[:,1],pts[:,0]]
                if len(pts)<10 or vals.mean()<.54:continue
                # Reject long runs parallel to box borders and wide solid fills.
                thick=distance[pts[:,1],pts[:,0]]
                if np.median(thick)>4:continue
                shape=cv2.approxPolyDP(pts,4.5,False).reshape(-1,2)
                if len(shape)>30:continue
                diag=np.abs(np.diff(shape,axis=0))
                curve=bool(len(shape)>2 and (diag.min(1)>5).any())
                sample=pts[(thick>0)&(thick<4)]
                if not len(sample):continue
                ink=rgb[sample[:,1],sample[:,0]]
                stroke=np.median(ink,axis=0)
                out.append((i,j,src,terminals[j][2],bool(tips),curve,shape,stroke,pts))
    unique={}
    for route in out:
        unique.setdefault(frozenset(route[:2]),route)
    return list(unique.values())


def erase_routes(rgb,traced,cut):
    # Limit the wider terminal mask to pixels near the measured arrow colour.
    if not traced:return
    ink=np.zeros_like(cut)
    for _,_,_,_,directed,_,_,stroke,pts in traced:
        trail=np.zeros_like(cut)
        cv2.polylines(trail,[pts],False,1,8)
        if directed:cv2.circle(trail,tuple(pts[-1]),23,1,-1)
        yy,xx=np.nonzero(trail)
        hits=(np.abs(rgb[yy,xx]-stroke).mean(1)<68)
        ink[yy[hits],xx[hits]]=1
    cut|=cv2.dilate(ink,np.ones((3,3),np.uint8))
