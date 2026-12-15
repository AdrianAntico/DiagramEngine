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
    # A connected tip can inflate a rectangular contour. A real side
    # must extend up to both corners, not just touch the port.
    for i,(_, (x,y,a,b),_) in enumerate(parts):
        tile=binary[y:y+b,x:x+a]
        rails=np.flatnonzero(tile.mean(0)>.88)
        if len(rails)<2 or rails[-1]-rails[0]<.72*a:continue
        l,r=int(rails[0]),int(rails[-1])
        if max(l,a-1-r)<12:continue
        if min(side[:,l:r].any(0).mean() for side in [tile[:5],tile[-5:]])<.9:continue
        l=max(0,l-2)
        r=min(a,r+3)
        parts[i]=('panel',(x+l,y,r-l,b),np.ones((b,r-l),np.uint8))
    # Table compartments have touching, continuous rails of the same width.
    for i,(_, (x,y,a,b),_) in enumerate(parts):
        for j in range(len(parts)-1,i,-1):
            u,v,c,d=parts[j][1]
            if abs(x-u)>3 or abs(a-c)>4 or min(abs(y+b-v),abs(v+d-y))>3:continue
            l,t=min(x,u),min(y,v)
            r,z=max(x+a,u+c),max(y+b,v+d)
            if min(binary[t:z,k-3:k+4].any(1).mean() for k in (l,r))<.9:continue
            parts[i]=('panel',(l,t,r-l,z-t),np.ones((z-t,r-l),np.uint8))
            parts.pop(j)
            break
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
    # A closed round event can be much smaller than its adjacent task.
    for c in sorted(cv2.findContours((delta>104).astype('uint8'),cv2.RETR_LIST,cv2.CHAIN_APPROX_SIMPLE)[0],key=cv2.contourArea,reverse=True):
        x,y,a,b=cv2.boundingRect(c)
        if min(a,b)<32 or abs(a-b)>3 or not .70<cv2.contourArea(c)/(a*b)<.82:continue
        if any(x<i+u and x+a>i and y<j+v and y+b>j for _,(i,j,u,v),_ in parts):continue
        if len(parts)<24:parts.append(('panel',(x,y,a,b),np.ones((b,a),np.uint8)))
    for x,y,a,b in candidates:
        if len(parts)>=24 or min(x,y,w-x-a,h-y-b)<1:continue
        # A closed loop of crossing strokes has no ink at its centre.
        if not binary[y+3*b//8:y+5*b//8,x+3*a//8:x+5*a//8].any():continue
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


def resolve_crossing(paths, distance):
    # At an unmarked crossing a shortest path can turn onto the wrong line.
    # Only resolve a complete 2x2 ambiguity with two continuous paths and
    # two sharp turns at the same location. Preserve marked junctions.
    if len(paths)!=4:
        return paths
    turns=[]
    for route in paths:
        p=route[8].astype(float)
        if len(p)<65:
            return paths
        v=p[16:]-p[:-16]
        v/=np.maximum(np.linalg.norm(v,axis=1,keepdims=True),1)
        bend=1-(v[16:]*v[:-16]).sum(1)
        turns.append((bend,p[16:-16]))
    for i,j in [(0,1),(0,2),(0,3),(1,2),(1,3),(2,3)]:
        if paths[i][0]==paths[j][0] or paths[i][1]==paths[j][1]:
            continue
        b,p=turns[i]
        c,q=turns[j]
        # Competing turns can occur anywhere along the strokes, including
        # on connectors that already have elbows near their terminals.
        for k in np.flatnonzero(b>.30):
            near=np.flatnonzero((c>.30)&(((q-p[k])**2).sum(1)<64))
            if not len(near):
                continue
            center=(p[k]+q[near[c[near].argmax()]])/2
            x,y=np.rint(center).astype(int)
            peak=distance[max(0,y-8):y+9,max(0,x-8):x+9].max()
            keep=[]
            for n,(angles,points) in enumerate(turns):
                if n in (i,j):
                    continue
                radius=((points-center)**2).sum(1)
                if radius.min()>36 or angles[radius<=100].max()>.09:
                    break
                # A junction dot is wider than the crossing strokes.
                band=points[(radius>324)&(radius<784)].astype(int)
                if not len(band) or peak>max(3,1.95*np.median(distance[band[:,1],band[:,0]])):
                    break
                keep.append(paths[n])
            if len(keep)==2:
                return keep
    return paths


def routes(rgb,parts,cut):
    if len(parts)<2 or any(k!='panel' for k,_,_ in parts):return []
    delta=np.abs(rgb-np.median(rgb[::6,::6],axis=(0,1))).max(2)
    if (delta<30).mean()<.80:return []
    boxes=[b for _,b,_ in parts]
    allowed=cv2.dilate(cut,np.ones((11,11),np.uint8))==0
    mask=((delta>(min(144,np.percentile(delta,99)*.86) if np.median(rgb[::6,::6])>128 else 96))&allowed).astype('uint8')
    distance=cv2.distanceTransform(mask,cv2.DIST_L2,5)
    # Label gaps split a stroke. Bridge adjacent fragments only when both
    # are long strokes, and keep inferred pixels out of the erasure mask.
    _,components,stats,_=cv2.connectedComponentsWithStats(mask)
    spans=[]
    span_min=15 if np.median(rgb[::16,::16])>128 else 28
    for i,(x,y,a,b,n) in enumerate(stats.tolist()[1:],1):
        if max(a,b)<span_min or n>max(a,b)*10:continue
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
                if gap[l,r]>44**2 or (gap[l,r]>26**2 and not (max(a,b)<180 and max(c,d)<180)):continue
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
        peaks={}
        for i,(_,point,anchor) in terminals.items():
            v,u=point
            near=(xx-u-x)**2+(yy-v-y)**2<22**2
            # On a short link a tip may be within reach of both boxes.
            peak=distance[yy[near],xx[near]].max()
            peaks[i]=peak
            if peak>=3.4:
                core=np.flatnonzero(near & (distance[yy,xx]>=peak-.2))
                if min(terminals,key=lambda k: min((xx[core]-x-terminals[k][1][1])**2+
                       (yy[core]-y-terminals[k][1][0])**2))==i:tips.add(i)
        # At the origin of a thick fork the two diverging strokes can
        # resemble a tip. Only resolve it when every other tip is wider
        # and the stroke broadens away from the port.
        if len(tips)==len(terminals)>2:
            first,second=sorted(tips,key=peaks.get)[:2]
            _,(v,u),anchor=terminals[first]
            axis=anchor['side'] in ('left','right')
            along=np.abs(xx-x-u if axis else yy-y-v)
            across=np.abs(yy-y-v if axis else xx-x-u)
            start=across[along<4]
            fork=across[(along>=20)&(along<25)]
            if (peaks[first]*1.25<peaks[second] and start.size and fork.size
                    and fork.max()>start.max()+1):
                tips.remove(first)
        starts=set(terminals)-tips
        if not tips and len(terminals)==2:
            starts={min(terminals)}
        elif not starts or not tips:continue
        crossing=min(len(starts),len(tips))>1
        first_path=len(out)
        for i in sorted(starts):
            _,origin,src=terminals[i]
            ends={point:j for j,(_,point,_) in terminals.items() if j not in starts}
            for end,j in ends.items():
                local=cost
                if crossing:
                    # Follow a destination colour back through a crossing. Require
                    # support for that colour at both ends of the proposed link.
                    y0,x0=end
                    patch=rgb[region]
                    v,u=np.nonzero(block & (distance[region]>=2.8))
                    k=np.argmin((v-y0)**2+(u-x0)**2-30*distance[region][v,u])
                    tone=patch[v[k],u[k]].astype(float)
                    match=(np.abs(patch-tone).max(2)<45)&block
                    v,u=np.nonzero(match)
                    if ((v-origin[0])**2+(u-origin[1])**2<32**2).sum()<10:continue
                    # A caption can conceal the crossing. Connect matching
                    # colour fragments across this gap, never across a panel.
                    local=np.where(match,cost,cost*9)
                    _,regions,stats2,_=cv2.connectedComponentsWithStats(match.astype('uint8'))
                    if len(stats2)>80:continue
                    for r in range(1,len(stats2)):
                        if stats2[r,4]<15:continue
                        yy2,xx2=np.nonzero(regions==r)
                        outside=np.where((regions!=r)&match & (stats2[regions,4]>=15))
                        if not len(outside[0]):continue
                        for z in {xx2.argmin(),xx2.argmax(),yy2.argmin(),yy2.argmax()}:
                            a0,b0=yy2[z],xx2[z]
                            dist=(outside[0]-a0)**2+(outside[1]-b0)**2
                            k=dist.argmin()
                            if dist[k]>52**2:continue
                            line=np.rint(np.linspace((a0,b0),(outside[0][k],outside[1][k]),80)).astype(int)
                            if allowed[region][line[:,0],line[:,1]].all():
                                local[line[:,0],line[:,1]]=4
                path=next((p for _,p in walk(local,origin,{end})),None)
                if not path:continue

                pts=np.array(path,np.int32)[:,::-1]+np.int32([x,y])
                if crossing and match[pts[:,1]-y,pts[:,0]-x].mean()<.59:continue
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
        if len(starts)==len(tips)==2:
            out[first_path:]=resolve_crossing(out[first_path:],distance)
    out.extend(caption_links(rgb,boxes,allowed,delta,out))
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
        if len(pts)==2:
            # Exclude text from the eraser across an inferred span.
            cv2.line(trail,tuple(pts[0]),tuple(pts[0]+[12,0]),1,3)
        else:
            cv2.polylines(trail,[pts],False,1,6)
        if directed:cv2.circle(trail,tuple(pts[-1]),19,1,-1)
        yy,xx=np.nonzero(trail)
        hits=(np.abs(rgb[yy,xx]-stroke).mean(1)<68)
        ink[yy[hits],xx[hits]]=1
    cut|=cv2.dilate(ink,np.ones((3,3),np.uint8))


def caption_links(rgb,boxes,allowed,delta,found):
    # Require both a short shaft and a taper, with printed ink in the gap.
    taken={frozenset(item[:2]) for item in found}
    for i,(x,y,a,b) in enumerate(boxes):
        for j,(u,v,c,d) in enumerate(boxes):
            gap=u-x-a
            if not 40<=gap<=180 or abs(y+b/2-v-d/2)>22 or frozenset((i,j)) in taken:continue
            left=x+a
            mid=round(y+b/2)
            end=round(v+d/2)
            if min(mid,end)<13 or max(mid,end)+13>=len(rgb):continue
            if not allowed[mid,left+5:u-5].all():continue
            ink=delta[mid-2:mid+3,left+1:left+14]>100
            if ink.any(0).sum()<3:continue
            tip=delta[end-11:end+12,u-22:u-1]>100
            span=tip.sum(0)
            # A long caption can obscure all but the last few pixels of
            # the triangle. Check taper, centring and shaft colour together.
            if span.max()<8 or span[-5:].mean()>=span.max()*.8:
                window=rgb[end-6:end+7,u-7:u]
                tone=np.median(rgb[mid-2:mid+3,left+1:left+14][ink],axis=0)
                same=np.abs(window-tone).max(2)<40
                widths=same.sum(0)
                if not any(widths[k]>=5 and widths[k]>widths[k+1]>=widths[k+2]>=2
                           and same[6,k:k+3].all() for k in range(5)):continue
            if not (delta[min(mid,end)-9:max(mid,end)+10,left+14:u-20]>80).any():continue
            stroke=np.median(rgb[mid-2:mid+3,left+1:left+14][ink],axis=0)
            shaft=np.array([[left+2,mid],[u-3,end]],np.int32)
            # Only remove observed ink at either end. Leave the caption intact.
            yield (i,j,dict(side='right',offset=.5),dict(side='left',offset=.5),
                   True,False,shaft,stroke,shaft)


def clear_halos(rgb,cut,parts,restore):
    # Restore sparse flat canvases from their dominant paper colour rather
    # than spreading the remaining outline and shadow into the empty space.
    if not parts or any(k!='panel' for k,_,_ in parts):return restore(rgb,cut)
    bg=np.median(rgb[::6,::6],axis=(0,1))
    delta=np.abs(rgb-bg).max(2)
    # Estimate uniformity from visible paper only. A large panel fill is
    # foreground and must not disqualify a flat background.
    outside=delta[cut==0]
    if not outside.size or (outside<16).mean()<.80:return restore(rgb,cut)
    result=rgb.copy()
    radius=max(4,min(18,round(max(rgb.shape)/90)))
    near=cv2.dilate(cut,np.ones((radius*2+1,)*2,np.uint8))>0
    rim=np.zeros_like(cut)
    for _,(x,y,a,b),_ in parts:
        cv2.rectangle(rim,(x,y),(x+a-1,y+b-1),1,6)
    # Use the surrounding local paper tone inside pale nested containers.
    # Preserve long frame lines through the clean-up margin.
    erased=(cut>0)|(rim>0)
    paper=near & (delta<75)
    for size in ((60,1),(1,60)):
        frame=cv2.morphologyEx((delta>38).astype('uint8'),cv2.MORPH_OPEN,np.ones(size,np.uint8))
        # A long edge parallel to a removed box may itself be its halo.
        # Preserve only rules which continue beyond the removal area.
        border=np.zeros_like(cut)
        for _,(x,y,a,b),_ in parts:
            cv2.rectangle(border,(x,y),(x+a-1,y+b-1),1,16)
        paper[(frame>0)&(border==0)]=False
    repair=erased|paper
    if bg.mean()>128:
        valid=((delta<25)&~repair).astype('float32')
        weight=cv2.GaussianBlur(valid,(0,0),16)
        tone=cv2.GaussianBlur(rgb.astype('float32')*valid[:,:,None],(0,0),16)
        field=tone/np.maximum(weight[:,:,None],1e-5)
        field[weight<.001]=bg
        result[repair]=np.clip(np.rint(field[repair]),0,255).astype('uint8')
    else:
        result[repair]=bg
    return result
