"""Local recognition contract checks, including negative and partial evidence."""
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory

import cv2
import numpy as np
import study_vision as vision
from study_parts import initial, links, words

with TemporaryDirectory() as tmp:
    frame=np.zeros((20,40,3),np.uint8)
    with patch.object(vision,'ollama',return_value=dict(response="Icon",digest="test")) as model:
        assert vision.ask(Path(tmp),frame,"category")=="Icon"
        assert vision.ask(Path(tmp),frame,"category")=="Icon"
        assert model.call_count==1
        frame[0,0]=255
        vision.ask(Path(tmp),frame,"category")
        vision.ask(Path(tmp),frame,"description")
        assert model.call_count==3

def fixture(name):
    return cv2.imread("docs/visual-references/"+name+".png")[:,:,::-1]

rgb=fixture('holographic')
parts=initial(rgb)
edges=links(rgb,parts)
n=len(edges)
with patch.object(vision,'ask',return_value="UNKNOWN"):
    vision.supplement(rgb,parts,edges,[],None)
    assert len(edges)==n and len(parts)==20
with patch.object(vision,'ask',return_value="yes"):
    vision.supplement(rgb,parts,edges,[],None)
    assert len(edges)>n
    assert all(not e[2] for e in edges[n:])
rgb=fixture('enterprise-ai-reference')
with patch.object(vision,'extra',return_value=[]), patch.object(vision,'read_words',return_value=[
        dict(box=[748,635,118,20],label="Observability"),
        dict(box=[1046,407,109,14],label="Approved / Release"),
        dict(box=[131,17,198,41],label="<script>")]):
    accepted=[]
    vision.supplement(rgb,initial(rgb),[],accepted,None)
    assert [v[0] for v in accepted]==['Observability']
print("PASS local cache, abstention, line evidence, caption matching and incorrect text rejection")
