"""Generated stroke tests, independent of the Atlas evaluation images."""
import cv2
import numpy as np
from study_routes import routes, erase_routes


def fixture(boxes):
    rgb=np.full((340,540,3),245,np.uint8)
    cut=np.zeros(rgb.shape[:2],np.uint8)
    parts=[]
    for x,y in boxes:
        cut[y:y+60,x:x+100]=1
        parts.append(('panel',(x,y,100,60),None))
    return rgb,cut,parts


ink=(35,61,98)
rgb,cut,parts=fixture([(220,20),(80,240),(360,240)])
assert not routes(rgb,parts,cut)
cv2.line(rgb,(270,80),(270,155),ink,2)
cv2.line(rgb,(130,155),(410,155),ink,2)
for x in [130,410]:
    cv2.line(rgb,(x,155),(x,230),ink,2)
    cv2.fillConvexPoly(rgb,np.int32([[x-9,220],[x+9,220],[x,240]]),ink)
found=routes(rgb,parts,cut)
assert sorted((i,j) for i,j,*_ in found)==[(0,1),(0,2)]
assert all(s['side']=='bottom' and t['side']=='top' and directed for _,_,s,t,directed,*_ in found)
erase_routes(rgb,found,cut)
assert cut[225,130] and cut[155,270] and not cut[200,270]

rgb,cut,parts=fixture([(20,45),(420,220)])
t=np.linspace(0,1,301)
points=np.column_stack((120+300*t,75+175*t*t*(3-2*t))).astype('int32')
cv2.polylines(rgb,[points],False,ink,2)
found=routes(rgb,parts,cut)
assert len(found)==1 and found[0][5] and not found[0][4]
cv2.fillConvexPoly(rgb,np.int32([[120,75],[142,65],[142,85]]),ink)
found=routes(rgb,parts,cut)
assert len(found)==1 and found[0][:2]==(1,0) and found[0][4]
print('PASS blank, branch, arrow erasure, undirected curve and reversed arrow')

from study_routes import panels, clear_halos
from study_repair import restore

rgb,cut,parts=fixture([(30,85),(255,85)])
cv2.line(rgb,(130,115),(142,115),ink,2)
cv2.putText(rgb,'request',(155,119),cv2.FONT_HERSHEY_SIMPLEX,.5,ink,1)
assert not routes(rgb,parts,cut)
cv2.fillConvexPoly(rgb,np.int32([[253,115],[236,105],[236,125]]),ink)
assert len(routes(rgb,parts,cut))==1
rgb,cut,parts=fixture([(30,85),(30,145)])
for _,(x,y,a,b),_ in parts:
    cv2.rectangle(rgb,(x,y),(x+a,y+b),ink,2)
panels(rgb,parts)
assert len(parts)==1 and parts[0][1]==(30,85,100,120)
rgb[205:210,30:130]=210
clean=clear_halos(rgb,cut,parts,restore)
assert np.all(clean[85:210,30:130]==245)
print('PASS interrupted caption, absent arrow, joined compartments and halo')

from study_parts import initial
rng=np.random.default_rng(66423)
results=[]
for i in range(30):
 im=np.full((420,850,3),248,np.uint8)
 x,y=map(int,rng.integers(40,95,2))
 boxes=[(x,y+95),(x+455,y),(x+455,y+199)]
 ink=(23,68,147)
 for k,(l,t) in enumerate(boxes):
    cv2.rectangle(im,(l,t),(l+174,t+64),ink,2)
    cv2.putText(im,str(k+1),(l+67,t+42),0,.8,ink,2)
 expected=set()
 for j in (1,2):
    if i%5==0:continue
    expected.add((0,j))
    src=(x+175,y+127)
    end=(x+455,boxes[j][1]+32)
    a,b=src;c,d=end
    if i%2:
        t=np.linspace(0,1,351)
        path=np.column_stack((a+(c-a)*t,b+(d-b)*t*t*(3-2*t))).astype('int32')
    else:path=np.int32([src,[a+120,b],[a+120,d],end])
    cv2.polylines(im,[path],False,ink,1+i%3)
    cv2.fillConvexPoly(im,np.int32([[c,d],[c-19,d-9],[c-19,d+9]]),ink)
 parts=initial(im);panels(im,parts)
 cut=np.zeros(im.shape[:2],np.uint8);mapping=[]
 for _,(u,v,w,h),mask in parts:
    cut[v:v+h,u:u+w]=mask
    mapping.append(int(np.argmin([abs(u-l)+abs(v-t) for l,t in boxes])))
 found=[(mapping[s],mapping[t]) for s,t,_,_,directed,*_ in routes(im,parts,cut) if directed]
 results.append(dict(id=i,expected=sorted(expected),found=found,groups=len(parts)))
assert all(sorted(item['found'])==item['expected'] for item in results)
print('PASS 24 fork diagrams and six disconnected controls')

# A connected arrow must not widen the detected target.
rgb,cut,parts=fixture([(40,40),(320,40)])
cv2.rectangle(rgb,(320,40),(419,99),ink,2)
parts[1]=('panel',(297,39,124,63),np.ones((63,124),np.uint8))
panels(rgb,parts)
assert abs(parts[1][1][0]-320)<5

# A soft rim belongs to the moving panel, not to the paper. Exercise
# an actual composition so relative port bounds and child paths agree.
from study_parts import compose
from local_study import standard
rgb=np.full((300,900,3),12,np.uint8)
for x in (90,560):
    cv2.rectangle(rgb,(x-5,95),(x+205,185),(40,55,68),-1)
    cv2.rectangle(rgb,(x,100),(x+200,180),(20,33,60),-1)
    cv2.rectangle(rgb,(x,100),(x+200,180),(160,220,240),2)
cv2.arrowedLine(rgb,(292,140),(559,140),(180,230,255),2,tipLength=.05)
small=cv2.resize(rgb,(480,160))
base,ops,objects,paper=compose(rgb,small,dict(standard(small),palette_scale=2))
assert len(objects['links'])==1 and paper.shape==rgb.shape
assert np.max(paper[96:99,110:270])<25
for part in objects['parts']:
    group=next(op for op in ops if op.get('id')==part['id'] and op['action_type']=='group')
    assert group['bounds']['width']==part['box'][2]*(3400/900)
    assert min(op['y'] for op in ops if op.get('id') in group['ids'])<group['bounds']['y']
print('PASS native paper, movable glow and unchanged ports')

# A dot joins strokes. Without that dot the two paths pass through.
for offset in [0,24,66]:
 for width in (1,2,3):
  image=np.full((480,730,3),248,np.uint8); cut=np.zeros(image.shape[:2],np.uint8)
  boxes=[(20,50),(20,350),(600,50+offset),(600,350-offset)]
  parts=[('panel',(l,t,100,60),None) for l,t in boxes]
  for l,t in boxes:cut[t:t+60,l:l+100]=1
  for i in (0,1):
   a,b=(120,boxes[i][1]+30);c,d=(600,boxes[3-i][1]+30)
   q=np.int32([(a,b),(180,b),(540,d),(c,d)])
   cv2.polylines(image,[q],False,(45,60,130),width)
   cv2.fillConvexPoly(image,np.int32([[c,d],[c-22,d-10],[c-22,d+10]]),(45,60,130))
  found=routes(image,parts,cut)
  assert sorted(r[:2] for r in found)==[(0,3),(1,2)]
  assert all(r[4] for r in found)
  cv2.circle(image,(round(180+360*150/(300-offset)),230),10,(45,60,130),-1)
  assert sorted(r[:2] for r in routes(image,parts,cut))==[(0,2),(0,3),(1,2),(1,3)]
print('PASS 9 crossings and 9 marked junctions')
