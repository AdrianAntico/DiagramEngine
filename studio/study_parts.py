"""Offline component study. Geometry, contrast and font outlines only."""
import cv2
import numpy as np
from functools import lru_cache
from PIL import ImageFont, Image, ImageDraw


def components(rgb):
    h, w = rgb.shape[:2]
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    proposals = []
    for threshold in range(30, 221, 10):
        binary = (gray >= threshold).astype('uint8')
        for c in cv2.findContours(binary, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)[0]:
            x,y,a,b = cv2.boundingRect(c)
            if a < 16 or b < 8 or a > .5*w or b > .52*h or x*y==0:
                continue
            area = cv2.contourArea(c)/(a*b)
            pts = cv2.approxPolyDP(c, .045*cv2.arcLength(c,True),True).reshape(-1,2)
            if len(pts) != 4:
                continue
            if 1.45<a/b<2.65 and .36<area<.61:
                # Opposite corners on each axis identify the projected top face.
                positions = (pts-[x,y])/[a,b]
                if max(min(np.linalg.norm(positions-t,axis=1)) for t in [[0,.5],[.5,0],[1,.5],[.5,1]]) < .19:
                    proposals.append(('prism',x,y,a,b))
            if area>.84 and 1.4<a/b<7 and b>=18:
                proposals.append(('panel',x,y,a,b))
    return proposals


def outline(x,y,w,h,cap):
    return np.array([[x+w/2,y],[x+w-1,y+cap/2],[x+w-1,y+h-cap/2],
                     [x+w/2,y+h],[x,y+h-cap/2],[x,y+cap/2]],int)


def shapes(rgb, explore=False):
    h,w=rgb.shape[:2]
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
    edges=cv2.Canny(gray,40,95)
    near=cv2.dilate(edges,np.ones((3,3),np.uint8))>0
    picks=[]
    candidates=components(rgb)
    for kind,x,y,a,b in set(candidates):
        votes=sum(k==kind and abs(u-x)+abs(v-y)+abs(i-a)+abs(j-b)<12 for k,u,v,i,j in candidates)
        if kind=='panel':
            if votes>=3:picks.append((3+min(votes,12)*.01,kind,(x,y,a,b),None))
        elif a>=24 and votes>=(1 if explore else 3):
            # Score a V-shaped base and two vertical sides below each diamond.
            xx=np.arange(a)
            v=np.round(np.minimum(xx,a-1-xx)*b/a).astype(int)
            contrast=np.abs(np.diff(gray[:,x:x+a].astype(float),axis=0))
            best=(0,0)
            for length in range(int(a*.58),min(int(2.35*a),h-y-b-2)):
                yy=y+b//2+length+v
                responses=np.max([contrast[yy+j,xx] for j in (-2,-1,0,1)],axis=0)
                sides=near[y+b//2:y+b//2+length,[x,x+a-1]].mean()
                score=np.minimum(responses,70).mean()+sides*25-length/a*12
                best=max(best,(score,length))
            if best[0]>32:
                picks.append((best[0]/30,kind,(x,y,a,b+best[1]),b))
    for c in cv2.findContours(edges,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE)[0]:
        if len(c)<24:continue
        x,y,a,b=cv2.boundingRect(c)
        if a<17 or b<14 or not .78<a/b<1.45:continue
        d=np.linalg.norm((c[:,0,:]-[x+(a-1)/2,y+(b-1)/2])/[a/2,b/2],axis=1)
        if np.abs(d-1).mean()<.085 and cv2.contourArea(c)>.60*a*b:
            picks.append((1.1,'disc',(x,y,a,b),None))
    # For a broken circular outline, require strong support on multiple inner rings.
    large=cv2.HoughCircles(gray,cv2.HOUGH_GRADIENT,1.25,min(h,w)*.32,
                          param1=110,param2=72,minRadius=int(min(h,w)*.18),maxRadius=int(min(h,w)*.48))
    if large is not None:
        ang=np.arange(0,6.28,.02)
        for cx,cy,_ in large[0]:
            cx,cy=round(cx),round(cy)
            radii=[r for r in range(min(h,w)//6,min(cx,cy,h-cy,w-cx))
                   if near[(cy+np.sin(ang)*r).astype(int),(cx+np.cos(ang)*r).astype(int)].mean()>.87]
            if len(radii)>=10 and len(set(r//8 for r in radii))>=7 and np.std(
                    [gray[(cy+np.sin(ang)*r).astype(int),(cx+np.cos(ang)*r).astype(int)].mean()
                     for r in range(5,max(radii))])>22:
                r=max(radii)+1
                picks.append((6,'disc',(cx-r,cy-r,2*r,2*r),None))
    circles=cv2.HoughCircles(gray,cv2.HOUGH_GRADIENT,1,18,param1=100,param2=28,minRadius=6,maxRadius=17)
    if circles is not None:
        for cx,cy,r in np.rint(circles[0]).astype(int).tolist():
            if min(cx,cy,w-cx,h-cy)>r+1:
                theta=np.arange(0,6.28,.08)
                if near[(cy+r*np.sin(theta)).round().astype(int),(cx+r*np.cos(theta)).round().astype(int)].mean()>.91:
                    picks.append((1,'disc',(cx-r,cy-r,2*r+1,2*r+1),None))
    # Bright round junctions with a compact core and a pronounced halo.
    cores=cv2.morphologyEx((gray>=156).astype('uint8'),cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5)))
    for c in cv2.findContours(cores,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)[0]:
        x,y,a,b=cv2.boundingRect(c)
        if 6<=a<=15 and .77<a/b<1.32 and cv2.contourArea(c)>.48*a*b:
            picks.append((1.07,'junction',(x-1,y-1,a+2,b+2),None))
    if sum(k=='prism' for _,k,_,_ in picks)<5 or sum(k=='panel' for _,k,_,_ in picks)>10:
        picks=[p for p in picks if p[1]!='prism']
    used=np.zeros((h,w),np.uint8)
    result=[]
    for score,kind,box,cap in sorted(picks,key=lambda p:(-p[0],-p[2][2],p[2])):
        x,y,a,b=box
        patch=used[y:y+b,x:x+a]
        mask=np.zeros_like(patch)
        if x<0 or y<0 or x+a>w or y+b>h:continue
        if kind in ('disc','junction'):cv2.ellipse(mask,((a-1)//2,(b-1)//2),(a//2,b//2),0,0,360,1,-1)
        elif kind=='panel':mask[:]=1
        else:cv2.fillPoly(mask,[outline(0,0,a,b,cap).astype('int32')],1)
        if np.any(mask & patch):continue
        patch |= mask
        result.append((kind,box,mask))
        if len(result)>=(64 if explore else 32):break
    return result


def initial(rgb):
    parts=shapes(rgb)
    if sum(k=='prism' for k,_,_ in parts)>=3:
        parts=[p for p in parts if p[0]=='prism']
    if any(k=='panel' for k,_,_ in parts):
        parts=[p for p in parts if p[0]=='panel'][:18]
    return parts[:20]


async def panel_captions(rgb, parts):
    """Confirm a complete line twice before replacing artwork with live text."""
    from winrt.windows.media.ocr import OcrEngine
    from winrt.windows.graphics.imaging import SoftwareBitmap, BitmapPixelFormat
    from winrt.windows.security.cryptography import CryptographicBuffer
    from winrt.windows.globalization import Language
    engine=OcrEngine.try_create_from_language(Language('en-US'))
    if engine is None:
        raise ValueError("Install Windows English OCR in Language options to recognize small panel text.")
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
    if np.median(gray[::8,::8])<128:gray=255-gray
    async def read(f):
        im=cv2.resize(gray,None,fx=f,fy=f,interpolation=cv2.INTER_CUBIC)
        buf=CryptographicBuffer.create_from_byte_array(im.tobytes())
        bitmap=SoftwareBitmap.create_copy_from_buffer(buf,BitmapPixelFormat.GRAY8,im.shape[1],im.shape[0])
        result=await engine.recognize_async(bitmap)
        # Windows returns rectangles in deskewed page coordinates.
        # Map their centres back before testing containment or consensus.
        angle=np.deg2rad(result.text_angle or 0)
        cx,cy=gray.shape[1]/2,gray.shape[0]/2
        rows=[]
        for line in result.lines:
            row=[]
            for word in line.words:
                r=word.bounding_rect
                x,y,a,b=[round(v/f) for v in (r.x,r.y,r.width,r.height)]
                dx,dy=x+a/2-cx,y+b/2-cy
                x=round(cx+dx*np.cos(angle)-dy*np.sin(angle)-a/2)
                y=round(cy+dx*np.sin(angle)+dy*np.cos(angle)-b/2)
                if row and (x-row[-1][2]>b or y>row[-1][3]):
                    rows.append(row)
                    row=[]
                row.append((x,y,x+a,y+b,word.text))
            if row:rows.append(row)
        found=[]
        for row in rows:
            s=' '.join(t[-1] for t in row)
            if not 3<=len(s)<=48 or not any(c.isalpha() for c in s):continue
            x,y=min(t[0] for t in row),min(t[1] for t in row)
            a,b=max(t[2] for t in row)-x,max(t[3] for t in row)-y
            if not 6<=b<=26 or not any(kind=='panel' and l+3<x and t+3<y and
                x+a<l+w-3 and y+b<t+h-3 for kind,(l,t,w,h),_ in parts):continue
            found.append((s,x,y,a,b))
        return found
    scale=min(3,OcrEngine.max_image_dimension/max(gray.shape))
    first=await read(scale)
    second=await read(scale*.75)
    accepted=[]
    for s,x,y,a,b in first:
        if not any(v==s and abs(x-i)+abs(y-j)<=5 and abs(a-c)+abs(b-d)<=7
                   for v,i,j,c,d in second):continue
        patch=gray[y-2:y+b+2,x-2:x+a+2]
        diff=np.abs(patch.astype(float)-np.median(patch))
        mask=(diff>52).astype('uint8')
        u,v,w,h=cv2.boundingRect(mask)
        if h<6 or w<.8*a or h<.6*b or mask.mean()>.55:continue
        if max(mask.mean(1))>.83:continue
        # OCR can turn an underscore into whitespace. Only join at a
        # separate, thin baseline stroke with ink on both sides.
        if ' ' in s:
            font=ImageFont.truetype('segoeui.ttf',48)
            length=font.getlength(s)
            for i,j,c,d,_ in cv2.connectedComponentsWithStats(mask)[2][1:]:
                if c<4 or d>2 or c<3*d or j<v+.75*h or i<=u or i+c>=u+w:continue
                gaps=[(abs((font.getlength(s[:k]+' ')*w/length+u)-(i+c/2)),k)
                      for k,ch in enumerate(s) if ch==' ']
                if gaps and min(gaps)[0]<h*.65:
                    k=min(gaps)[1]
                    s=s[:k]+'_'+s[k+1:]
        accepted.append((s,None,(x+u-2,y+v-2,w,h)))
    return accepted


def compose(rgb, image, recipe, vision=None):
    """Separate supported foreground before tracing the remaining artwork."""
    from local_study import actions, color, layers
    h,w=rgb.shape[:2]
    scale=3400/max(h,w)
    parts=initial(rgb)
    # Inspect outlined panels on both light and dark canvases.
    if not any(k in ('panel','prism') for k,_,_ in parts):
        panels=[p for p in shapes(255-rgb) if p[0]=='panel']
        if len(panels)>=2 and not any(p[1][2]>w*.4 for p in parts):
            parts=panels[:18]
    from study_routes import panels, routes, erase_routes, clear_halos
    panels(rgb,parts)
    lines=links(rgb,parts)
    text=words(rgb)
    from study_repair import restore, extra_strokes
    from study_vision import match
    if vision is not None:
        from study_vision import supplement
        supplement(rgb,parts,lines,text,vision)
    for frame in (rgb,255-rgb):
        for s,confidence,box in words(frame,small=True):
            x,y,a,b=box
            if any(x<i+w0 and i<x+a and y<j+h0 and j<y+b for _,_,(i,j,w0,h0) in text):continue
            margin=max(2,round(b*.2))
            strip=frame[y:y+b].min(2)
            if any(np.count_nonzero(side>126)>b*.18 for side in
                   (strip[:,max(0,x-margin):x],strip[:,x+a:x+a+margin])):continue
            if not (s.istitle() or s.isupper()):continue
            score,value=match(frame[y:y+b,x:x+a],s)
            if score>=.86:text.append((value,round(score,3),box))
    extra_strokes(rgb,parts,lines)
    cut=np.zeros((h,w),np.uint8)
    for _,(x,y,a,b),mask in parts:
        cut[y:y+b,x:x+a]|=mask
    traced=routes(rgb,parts,cut)
    if traced:
        import asyncio,sys
        if sys.platform=='win32':
            import importlib.util
            if importlib.util.find_spec('winrt') is not None and importlib.util.find_spec('winrt.windows.media') is not None and importlib.util.find_spec('winrt.windows.media.ocr') is not None:
                for label in asyncio.run(panel_captions(rgb,parts)):
                    x,y,a,b=label[2]
                    text=[t for t in text if not (x<t[2][0]+t[2][2] and t[2][0]<x+a and
                          y<t[2][1]+t[2][3] and t[2][1]<y+b)]
                    text.append(label)
    erase_routes(rgb,traced,cut)
    pairs={frozenset(r[:2]) for r in traced}
    lines=[r for r in lines if frozenset(r[:2]) not in pairs]
    for i,j,vertical,start,end,mid in lines:
        target=cut.T if vertical else cut
        target[mid-2:mid+3,start:end]=1
    ink=np.zeros_like(cut)
    labels=[]
    for s,confidence,(x,y,a,b) in text:
        owner=next((i for i,(kind,(l,t,c,d),_) in enumerate(parts)
                    if kind=='panel' and l<x and t<y and x+a<l+c and y+b<t+d),None)
        if owner is None and cut[y:y+b,x:x+a].any():continue
        ink[max(y-1,0):y+b+1,max(x-1,0):x+a+1]=1
        patch=rgb[y:y+b,x:x+a].reshape(-1,3)
        light=patch.mean(1)
        dark=np.median(rgb[max(y-2,0):y+b+2,max(x-2,0):x+a+2])<128
        foreground=patch[light.argmax() if dark else light.argmin()]
        labels.append(dict(id=f'word-{len(labels)+1}',label=s,score=confidence,box=(x,y,a,b),
                           owner=owner,color=color(foreground),method='Windows OCR / two scales' if confidence is None else 'glyph match'))
    cleared=restore(rgb,ink)
    clean=clear_halos(cleared,cut,parts,restore)
    # Use a native-resolution vector pass for sparse paper: captions and
    # lane dividers can be thinner than a single preview pixel.
    sparse=bool(traced) and max(rgb.shape)<=1600 and (np.abs(clean-np.median(clean[::6,::6],axis=(0,1))).max(2)<25).mean()>.90
    if sparse:
        back=clean
    else:
        back=cv2.resize(clean,image.shape[1::-1],interpolation=cv2.INTER_AREA)
    background=actions(back,recipe)
    for n in background:n['z_index']-=900
    front=[]
    def emit(item):
        x,y,a,b=item['box']
        size=min(96,b*scale*1.12,a*scale/len(item['label'])*1.56)
        width=a*scale
        weight=600
        if item['score'] is None:
            # Fit actual glyph advances instead of assuming equal widths.
            tones=rgb[y:y+b,x:x+a].mean(2)
            weight=400 if (np.abs(tones-np.median(tones))>95).mean()<.24 else 600
            font=ImageFont.truetype('segoeui.ttf' if weight==400 else 'seguisb.ttf',64)
            size=min(96,b*scale*1.68,width*64/font.getlength(item['label']))
            width*=1.08
        front.append(dict(action_type='add_node',shape='rectangle',id=item['id'],label=item['label'],
                          x=(x+a/2)*scale-width/2-12,y=y*scale-10,width=max(36,width+24),height=max(30,b*scale+20),z_index=600,
                          style=dict(fill_opacity=0,border_width=0,shadow=False,color=item['color'],font_weight=weight,font_size=max(6,size))))
    records=[]
    for index,(kind,(x,y,a,b),mask) in enumerate(parts):
        name=f'{kind}-{index+1}'
        left,top=x,y
        if sparse and kind=='panel' and max(a,b)<=360:
            # Carry the outline and soft falloff with the group. Keep the
            # original measured bounds for ports, excluding the outer glow.
            pad=min(11,max(4,round(min(a,b)*.13)))
            left,top=max(0,x-pad),max(0,y-pad)
            right,bottom=min(w,x+a+pad),min(h,y+b+pad)
            region=np.s_[top:bottom,left:right]
            mask=(np.abs(cleared[region].astype('int16')-clean[region]).max(2)>4).astype('uint8')
            mask[y-top:y+b-top,x-left:x+a-left]=1
            for route in traced:
                if index not in route[:2]:continue
                src=index==route[0]
                anchor=route[2 if src else 3]
                side=anchor['side']
                horizontal=side in ('left','right')
                at=round(anchor['offset']*(b if horizontal else a))
                extent=5 if src else 13
                block=mask if horizontal else mask.T
                origin=y-top if horizontal else x-left
                edge=x-left if horizontal else y-top
                row=slice(max(0,origin+at-extent),origin+at+extent+1)
                if side in ('left','top'):block[row,:edge]=0
                else:block[row,edge+(a if horizontal else b):]=0
        pixels=cleared[top:top+mask.shape[0],left:left+mask.shape[1]]
        local_scale=scale
        limit=305 if recipe.get("palette_scale",1)>1 else 290
        if sparse:limit=390
        if max(a,b)>limit:
            ratio=limit/max(a,b)
            pixels=cv2.resize(pixels,None,fx=ratio,fy=ratio,interpolation=cv2.INTER_AREA)
            mask=cv2.resize(mask,pixels.shape[1::-1],interpolation=cv2.INTER_NEAREST)
            local_scale=scale/ratio
        record=dict(id=name,box=(x,y,a,b),kind=kind,children=[])
        records.append(record)
        if kind=='junction':
            fill=color(np.median(pixels[mask>0],axis=0))
            front.append(dict(action_type='add_node',shape='ellipse',id=name,label='',x=x*scale,y=y*scale,
                              width=max(36,a*scale),height=max(30,b*scale),z_index=100,
                              style=dict(fill=fill,border_color=fill,border_width=1,shadow=False)))
            continue
        cv2.setRNGSeed(42)
        k=14 if a*b>5000 else 7
        if recipe.get('palette_scale',1)>1 and max(a,b)<=290:
            k=min(20,k*2)
        _,ix,palette=cv2.kmeans(pixels[mask>0].astype('float32'),k,None,
            (cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_MAX_ITER,15,.3),1,cv2.KMEANS_PP_CENTERS)
        zones=np.full(mask.shape,-1)
        zones[mask>0]=ix.ravel()
        for j in np.argsort(-np.bincount(ix.ravel(),minlength=k)):
            epsilon=.18 if sparse else .25 if recipe.get("palette_scale",1)>1 and max(a,b)<=290 else .55
            for obj in layers(zones==j,np.array([left,top])*scale/local_scale,local_scale,color(palette[j]),epsilon):
                child=f'{name}-ink-{len(record["children"])}'
                record['children'].append(child)
                front.append(dict(action_type='add_node',id=child,label='',z_index=100+len(record['children']),**obj))
        for item in labels:
            if item['owner']==index:
                emit(item)
                record['children'].append(item['id'])
        ids=record['children']
        if not ids:raise ValueError("No visible contours for "+name)
        if len(ids)>50:
            # Preserve the editable leaves while respecting the per-action limit.
            roots=[]
            for chunk in range(0,len(ids),50):
                sub=f'{name}-layer-{chunk//50}'
                front.append(dict(action_type='group',ids=ids[chunk:chunk+50],id=sub,label=''))
                front.append(dict(action_type='set_style',kind='node',ids=[sub],
                                  style=dict(fill_opacity=0,border_width=0,shadow=False)))
                roots.append(sub)
            record['leaves']=ids
            record['children']=ids=roots
        bounds={}
        if any(index in route[:2] for route in traced):
            bounds['bounds']=dict(x=x*scale,y=y*scale,width=a*scale,height=b*scale)
        front.append(dict(action_type='group',ids=ids,id=name,label='',**bounds))
        front.append(dict(action_type='set_style',kind='node',ids=[name],
                          style=dict(fill_opacity=0,border_width=0,shadow=False)))
    for item in labels:
        if item['owner'] is None:emit(item)
    edges=[]
    for i,j,vertical,start,end,mid in lines:
        if parts[i][1][int(vertical)]>parts[j][1][int(vertical)]:i,j=j,i
        sample=(rgb.transpose(1,0,2) if vertical else rgb)[mid-2:mid+3,start:end]
        bg=(rgb.transpose(1,0,2) if vertical else rgb)[mid-5,start:end]
        contrast=np.abs(sample.astype(float)-bg).mean(2)
        stroke=color(np.median(sample[contrast.argmax(0),np.arange(end-start)],axis=0))
        edge=dict(id=f'link-{len(edges)+1}',source=records[i]['id'],target=records[j]['id'])
        edges.append(edge)
        front.append(dict(action_type='add_connection',**edge,routing='straight',direction='undirected'))
        front.append(dict(action_type='set_style',kind='edge',ids=[edge['id']],style=dict(color=stroke,width=min(8,max(1,scale)))))
    # A small jog at an arrow tip can make a square fork look curved.
    # Promote a whole exit only if all its long segments are axial.
    from collections import Counter
    def exit_key(r):
        return (r[0],r[2]['side'],r[2]['offset'])
    forks=Counter(exit_key(r) for r in traced)
    for route in traced:
        i,j,src,dst,directed,curve,path,stroke,_=route
        elbow=len(path)>2
        if forks[exit_key(route)]>1:
            delta=np.abs(np.diff(path,axis=0))
            if (delta.min(1)<=np.maximum(5,delta.max(1)*.16)).all():
                curve=False
                elbow=True
        edge=dict(id=f'link-{len(edges)+1}',source=records[i]['id'],target=records[j]['id'],
                  direction='directed' if directed else 'undirected',
                  source_anchor=src,target_anchor=dst,routing='curve' if curve else 'orthogonal' if elbow else 'straight',
                  traced_stroke=True)
        edges.append(edge)
        front.append(dict(action_type='add_connection',**edge))
        front.append(dict(action_type='set_style',kind='edge',ids=[edge['id']],
                          style=dict(color=color(stroke),width=min(8,max(1,scale*2)))))
    return background,front,dict(parts=records,words=labels,links=edges),back


def links(rgb, parts, relaxed=False):
    """Only promote short, straight strokes between distinct aligned boundaries."""
    gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY).astype(float)
    h,w=gray.shape
    lines=[]
    for i,(kind,(x,y,a,b),_) in enumerate(parts):
        for j,(other,(u,v,c,d),_) in enumerate(parts[:i]):
            if kind!=other or kind=='prism' or max(a,b,c,d)>3*min(a,b,c,d):continue
            for vertical in [False,True]:
                if vertical:
                    left,right,ca,cb,field=(y,y+b),(v,v+d),x+a//2,u+c//2,gray.T
                else:
                    left,right,ca,cb,field=(x,x+a),(u,u+c),y+b//2,v+d//2,gray
                if abs(ca-cb)>3:continue
                l,r=sorted([left,right])
                start,end=l[1],r[0]
                mid=(ca+cb)//2
                if not 4<=end-start<=5*min(a,b,c,d) or not 6<=mid<len(field)-6:continue
                if any(k not in (i,j) and ((u1<=mid<u1+w1 and v1<end and v1+h1>start) if vertical else
                       (v1<=mid<v1+h1 and u1<end and u1+w1>start))
                       for k,(_, (u1,v1,w1,h1),_) in enumerate(parts)):continue
                patch=field[mid-5:mid+6,start:end]
                contrast=patch-np.median(patch[[0,1,-2,-1]],axis=0)
                strength=np.max(np.mean(contrast[3:8]>17,axis=1))
                if strength>=(.60 if relaxed else .78):
                    lines.append((i,j,vertical,start,end,mid))
    return lines



def glyph(a):
    y,x=np.nonzero(a>0)
    roi=a[y.min():y.max()+1,x.min():x.max()+1]
    v=cv2.resize(roi,(16,24),interpolation=cv2.INTER_AREA).astype(float).ravel()
    return v/np.linalg.norm(v)


@lru_cache(None)
def alphabet():
    chars,features,ratios=[],[],[]
    for face in ('segoeui','segoeuib','arial','arialbd','calibri','calibrib'):
        for size in (14,28):
            try:
                font=ImageFont.truetype(face+'.ttf',size)
            except OSError:
                continue
            for ch in 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghkmnopqrstuvwxyz0123456789':
                img=Image.new('L',(48,48))
                ImageDraw.Draw(img).text((2,1),ch,font=font,fill=255)
                im=np.asarray(img)
                x,y,w,h=cv2.boundingRect((im>100).astype('uint8'))
                ratios.append(w/h)
                chars.append(ch)
                features.append(glyph(np.maximum(im.astype(int)-100,0).astype('uint8')))
    if not chars:
        raise ValueError("Install Segoe UI, Calibri or Arial before matching lettering.")
    return np.array(features),np.array(ratios),chars


def letters(rgb):
    # Bright, nearly neutral glyph strokes on a contrasting field.
    light=rgb.min(2).astype('int16')
    mask=(light>126).astype('uint8')
    _,ids,boxes,_=cv2.connectedComponentsWithStats(mask)
    features,ratios,chars=alphabet()
    found=[]
    for i,(x,y,w,h,count) in enumerate(boxes.tolist()[1:],1):
        if h<6 or h>rgb.shape[0]*.1 or w>h*1.48 or count<5:continue
        if w<=max(2,h*.22):
            found.append((x,y,w,h,'l',.99))
            continue
        patch=light[y:y+h,x:x+w]
        v=glyph(np.where(ids[y:y+h,x:x+w]==i,patch-126,0).astype('uint8'))
        scores=np.sum(features*v,axis=1)-.13*np.abs(np.log(ratios*h/w))
        j=scores.argmax()
        found.append((x,y,w,h,chars[j],scores[j]))
    return found


def words(rgb,small=False):
    letters_left=sorted(letters(rgb))
    result=[]
    while letters_left:
        group=[letters_left.pop(0)]
        while letters_left:
            x,y,w,h,*_=group[-1]
            candidate=next((p for p in letters_left if x+w-1<=p[0]<=x+w+max(2,h*.32)
                            and abs(p[1]+p[3]-y-h)<=max(2,h*.42)
                            and .53<=p[3]/h<=1.8),None)
            if candidate is None:break
            group.append(candidate)
            letters_left.remove(candidate)
        if len(group)<3:continue
        l=min(p[0] for p in group);t=min(p[1] for p in group)
        r=max(p[0]+p[2] for p in group);b=max(p[1]+p[3] for p in group)
        text=''.join(p[4] for p in group)
        if text.isupper() or all(c.isupper() or c=='l' for c in text):text=text.replace('l','I')
        score=np.mean([p[5] for p in group])
        if ((small and score>=.84 and len(text)>=4 and b-t>=7) or
            (score>=.93 and len(text)>=5 and b-t>=16 and len(set(text.lower()))>=4)):
            value=''
            for x,y,w,h,ch,_ in group:
                if ch in 'Il':
                    dots=rgb[max(0,y-h//2):y-1,x:x+w].min(2)
                    ch='i' if (dots>150).sum()>=w else 'l'
                value+=ch
            if small and value.isalpha():
                result.append((value,round(float(score),3),(l,t,r-l,b-t)))
            elif value[0].isupper() and value.isalpha():
                result.append((value.capitalize(),round(float(score),3),(l,t,r-l,b-t)))
    return result
