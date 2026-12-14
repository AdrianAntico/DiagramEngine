"""Masked controls with known hidden pixels, independent of any real source."""
import numpy as np
from study_repair import restore,extra_strokes
from local_study import actions

pixel=np.zeros((90,90,3),np.uint8)
changed=pixel.copy()
changed[11,14]=[75,130,202]
one=actions(changed,dict(priority=[]),pixel)
assert len(one)==1 and one[0]['style']['fill']=='#4b82ca'

y,x=np.indices((145,224))
field=np.stack([x, y, (x+y)//2],axis=2).astype('uint8')
field[52:55]=240
cut=np.zeros(x.shape,'uint8')
cut[25:113,67:147]=1
damaged=field.copy()
damaged[cut>0]=[222,0,100]
patched=restore(damaged,cut)
flat=damaged.copy()
rim=field[19:119,61:153][cut[19:119,61:153]==0]
flat[cut>0]=np.median(rim,axis=0)
err=lambda v:np.abs(v.astype(float)-field)[cut>0].mean()
assert np.array_equal(patched[cut==0],field[cut==0])
print('Masked background MAE, flat and repaired:',err(flat),err(patched))
assert err(patched)<err(flat)/2
for vertical in (False, True):
    img=np.full((120,120,3),240,np.uint8)
    nodes=[('panel',(i,40,20,20),None) for i in (10,90)]
    if vertical:nodes=[(k,(b,a,c,d),m) for k,(a,b,c,d),m in nodes]
    edges=[]
    extra_strokes(img,nodes,edges)
    assert not edges
    img[50,30:90]=10
    img[50,35:90:5]=240
    extra_strokes(img.transpose(1,0,2) if vertical else img,nodes,edges)
    assert len(edges)==1 and edges[0][2]==vertical
print('PASS continuous background, untouched exterior, negative controls and broken dark strokes')
