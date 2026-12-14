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
