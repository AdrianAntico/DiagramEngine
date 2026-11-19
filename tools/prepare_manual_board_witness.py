"""Prepare a controlled oblique JPEG for Studio's manual frame verification."""

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path, help="New folder for the fixture and exact source coordinates")
root = parser.parse_args().output
root.mkdir()

width,height=666,336
board=Image.new('RGB',(width,height),'#f8faf6')
draw=ImageDraw.Draw(board)
font=ImageFont.truetype("arial.ttf",22)
labels={'Plan shift':(35,59,193,120),'Check load':(252,59,410,120),
        'Publish bids':(472,59,630,120),'Review peak':(252,207,410,268)}
for label,(x,y,r,b) in labels.items():
    draw.rectangle((x,y,r,b),fill='#e3eff7',outline='#2c4352',width=4)
    draw.text(((x+r)//2,(y+b)//2),label,font=font,fill='#173343',anchor='mm')
for shaft,head in [
    ((193,89,252,89), ((252,89),(236,80),(236,98))),
    ((331,120,331,207), ((331,207),(321,190),(341,190))),
]:
    draw.line(shaft,fill='#1a3850',width=3)
    draw.polygon(head,fill='#1a3850')
draw.line((410,89,472,89),fill='#1a3850',width=3)
draw.text((35,20),'Reserve monitoring',font=font,fill='#253847')
corners=[[9,63],[869,101],[822,492],[24,454]]
mapping=[]
for (x,y),(u,v) in zip(corners,[[0,0],[width,0],[width,height],[0,height]]):
    mapping.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]])
coefficients=np.linalg.solve(mapping,[0,0,width,0,width,height,0,height])
photograph=board.transform((920,530),Image.Transform.PERSPECTIVE,coefficients.tolist(),
                           resample=Image.Resampling.BICUBIC,fillcolor='#13222d')
exif=photograph.getexif()
exif[274]=6
photograph.save(root/'reserve-monitoring-oblique.jpg',quality=95,subsampling=0,exif=exif)
board.save(root/'reserve-monitoring-plan.png')
(root/'expected-frame.json').write_text(json.dumps({'corners':corners,'width':width,'height':height},indent=2),encoding='utf-8')
