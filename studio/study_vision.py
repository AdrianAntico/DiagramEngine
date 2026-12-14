"""Evidence-gated local vision for the optional Studio reconstruction client."""
import hashlib
import json
import re
import cv2
import numpy as np
from local_study import ollama

def supplement(rgb,parts,lines,text,folder):
    from study_parts import links
    def intersects(box, other):
        x,y,a,b=box
        i,j,c,d=other
        return x<i+c and i<x+a and y<j+d and j<y+b
    families={p[0] for p in parts}
    for kind,box,mask in extra(rgb,parts,folder):
        if any(intersects(box,t[2]) for t in text): continue
        if families in ({"panel"},{"prism"}) and kind not in families: continue
        parts.append((kind,box,mask))
    for item in read_words(rgb,folder):
        x,y,a,b=item['box']
        value=item['label']
        if b<5 or value.upper()=='UNKNOWN' or not re.fullmatch(r"[A-Za-z][A-Za-z0-9 ,&/.-]{1,38}[a-zA-Z0-9]",value):continue
        if any(intersects(item['box'],t[2]) for t in text):continue
        roi=rgb[y:y+b,x:x+a]
        score,caption=max(match(roi,value),match(255-roi,value))
        if score>=(.62 if caption.isupper() and len(caption)>=6 else .65 if len(caption)>=6 else .80):
            text.append((caption,round(score,3),(x,y,a,b)))
    # Require a physical stroke as well as a local vision vote.
    for edge in links(rgb,parts,relaxed=True):
        i,j,vertical,start,end,mid=edge
        if edge in lines or vertical or end-start<7: continue
        if parts[i][0] not in ('junction','disc'): continue
        crop=rgb[mid-10:mid+11,max(0,start-14):end+14]
        if not crop.size:continue
        answer=ask(folder,cv2.resize(crop,None,fx=6,fy=6),'Is there a thin horizontal line between the two objects? Reply yes or no only.')
        if answer.lower().strip(' .')=='yes':
            lines.append((j,i,vertical,start,end,mid) if parts[i][1][0]>parts[j][1][0] else edge)


def match(roi,value):
    from PIL import ImageFont, Image, ImageDraw
    values=roi.min(2).astype('float32')
    h,w=values.shape
    best=(0,'')
    for label in dict.fromkeys([value,value.title(),value.upper()]):
        for face in ('arial','arialbd','segoeui','segoeuib','calibri','calibrib'):
            try: font=ImageFont.truetype(face+'.ttf',32)
            except OSError:continue
            left,top,right,bottom=font.getbbox(label)
            if not .68<(right-left)*h/((bottom-top)*w)<1.55:continue
            im=Image.new('L',(right-left,bottom-top))
            ImageDraw.Draw(im).text((-left,-top),label,font=font,fill=255)
            ref=cv2.resize(np.asarray(im),(w,h),interpolation=cv2.INTER_AREA)
            score=float(np.corrcoef(values.ravel(),ref.ravel())[0,1])
            best=max(best,(score,label))
    return best

def ask(folder, rgb, prompt):
    data = cv2.imencode('.png', rgb[:, :, ::-1])[1].tobytes()
    key = hashlib.sha256(prompt.encode()+data).hexdigest()
    folder.mkdir(exist_ok=True,parents=True)
    receipt = folder/(key+'.json')
    if not receipt.exists():
        result = ollama('llava:latest', prompt, data)
        receipt.write_text(json.dumps(result),encoding='utf8')
        (folder/(key+'.png')).write_bytes(data)
    return json.loads(receipt.read_text(encoding='utf8'))['response'].strip()


def captions(rgb):
    seen=np.zeros(rgb.shape[:2],bool)
    candidates=list(bright(rgb))+list(bright(255-rgb))
    for x,y,a,b in sorted(candidates,key=lambda box:-box[2]*min(18,box[3])):
        if not seen[y:y+b,x:x+a].any():
            seen[y:y+b,x:x+a]=True
            yield x,y,a,b


def bright(rgb):
    h,w=rgb.shape[:2]
    boxes=[]
    for threshold in [120,85]:
        m=(rgb.min(2)>threshold).astype('uint8')
        _,labels,stats,_=cv2.connectedComponentsWithStats(m)
        strokes=np.zeros_like(m)
        for i,(x,y,a,b,n) in enumerate(stats.tolist()[1:],1):
            if 3<=b<=h*.1 and a<=2*b and n>=3:
                strokes[y:y+b,x:x+a]|=labels[y:y+b,x:x+a]==i
        for width in [4,8]:
            rows=cv2.dilate(strokes,np.ones((2,width),np.uint8))
            for c in cv2.findContours(rows,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)[0]:
                x,y,a,b=cv2.boundingRect(c)
                if x<=1 or y<=1 or x+a>=w-1 or y+b>=h-1:continue
                ids=np.unique(labels[y:y+b,x:x+a])[1:]
                if len(ids)<4 or not 2.6<a/b<19 or b<6 or b>h*.09:continue
                sizes=stats[ids]
                if sizes[:,3].max()>b or sizes[:,2].max()>2*b:continue
                if np.median(sizes[:,3])<b*.47:continue
                x,y=sizes[:,:2].min(0)
                a,b=(sizes[:,:2]+sizes[:,2:4]).max(0)-[x,y]
                if a<19 or b<5:continue
                boxes.append((len(ids)*b,tuple(map(int,(x,y,a,b)))))
    used=np.zeros((h,w),bool)
    for _,(x,y,a,b) in sorted(boxes,reverse=True):
        if used[y:y+b,x:x+a].any():continue
        used[y:y+b,x:x+a]=True
        yield x,y,a,b


def read_words(rgb,folder):
    results=[]
    for x,y,a,b in list(captions(rgb))[:48]:
        roi=rgb[y:y+b,x:x+a]
        zoom=cv2.resize(roi,(a*6,b*6),interpolation=cv2.INTER_CUBIC)
        pad=cv2.copyMakeBorder(zoom,30,30,30,30,cv2.BORDER_CONSTANT,value=tuple(map(int,roi[0,0])))
        answer=ask(folder,pad,'Transcribe the visible text exactly, preserving case. Output just the text, no quotes or explanation. If unreadable answer UNKNOWN.')
        if answer.upper()=='UNKNOWN' and b<=16:
            mono=cv2.cvtColor(zoom,cv2.COLOR_RGB2GRAY)
            mono=cv2.threshold(mono,0,255,cv2.THRESH_BINARY|cv2.THRESH_OTSU)[1]
            if np.median(mono)==0:mono=255-mono
            paper=cv2.copyMakeBorder(mono,32,32,32,32,cv2.BORDER_CONSTANT,value=255)
            answer=ask(folder,cv2.cvtColor(paper,cv2.COLOR_GRAY2RGB),'Read this single printed label. Return only the exact characters or UNKNOWN.')
        results.append(dict(box=[x,y,a,b],label=answer))
    return results

def extra(rgb,parts,folder):
    from study_parts import shapes
    used=np.zeros(rgb.shape[:2],np.uint8)
    edges=cv2.Canny(cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY),40,95)
    for k,(x,y,a,b),mask in parts:
        used[y:y+b,x:x+a]|=mask
    for kind,box,mask in shapes(rgb,True):
        x,y,a,b=box
        if kind=='junction' or np.any(used[y:y+b,x:x+a]&mask):continue
        # Reject faces whose projected sides cut through neighbouring artwork.
        if kind=='prism':
            sides=[edges[y+a//3:y+b-a//3,max(0,i-3):i+4] for i in (x,x+a)]
            if any(not s.size or s.any(1).mean()<.90 for s in sides):continue
        patch=rgb[y:y+b,x:x+a]
        view=cv2.resize(patch,None,fx=5,fy=5,interpolation=cv2.INTER_CUBIC)
        result=ask(folder,view,'Classify the central object. Choose exactly one category: server, cube, button, icon, panel, text, noise. Return only one word.')
        vote=result.lower().strip(' .')
        if vote in dict(prism=['server','cube'],disc=['icon','button'],panel=['panel','button','text'])[kind]:
            used[y:y+b,x:x+a]|=mask
            yield kind,box,mask
