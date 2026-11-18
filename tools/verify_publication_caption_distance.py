"""Measure screen-space separation between actual SVG caption plates and their owning routes."""
from pathlib import Path
import argparse
import json
import tempfile
from playwright.sync_api import sync_playwright
from verify_gpt62_routing import build, render

parser=argparse.ArgumentParser()
parser.add_argument('worktree',type=Path)
parser.add_argument('corpus',type=Path)
parser.add_argument('output',type=Path)
parser.add_argument('--case',choices=['pipeline','nested','architecture','business'],action='append')
args=parser.parse_args()
args.output.mkdir(parents=True,exist_ok=True)
metrics="""()=>{
 const svg=document.querySelector('#view svg'), vb=svg.viewBox.baseVal,
 scale=Math.min(svg.width.baseVal.value/vb.width,svg.height.baseVal.value/vb.height);
 return [...svg.querySelectorAll('path[data-edge-id]')].flatMap(path=>{
  const cap=path.nextElementSibling;if(cap?.tagName!=='g')return [];
  const rect=cap.querySelector('rect');if(!rect)return [];
  const b=rect.getBBox(),pts=[...path.getAttribute('d').matchAll(/[ML]\\s*([-+.0-9e]+)[, ]+([-+.0-9e]+)/gi)].map(m=>[Number(m[1]),Number(m[2])]);
  const gap=Math.min(...pts.slice(1).map(([x,y],i)=>{
   const [px,py]=pts[i];
   return Math.hypot(Math.max(0,Math.min(x,px)-b.x-b.width,b.x-Math.max(x,px)),Math.max(0,Math.min(y,py)-b.y-b.height,b.y-Math.max(y,py)));
  }));
  return [{id:path.getAttribute('data-edge-id'),label:cap.textContent,gapPx:scale*gap}];
 });
}"""
res={}
with tempfile.TemporaryDirectory() as temp, sync_playwright() as p:
    bundle=Path(temp)/'model.js';build(args.worktree,bundle)
    browser=p.chromium.launch(channel='chrome',headless=True)
    page=browser.new_page(viewport={'width':800,'height':608})
    html=Path(temp)/'index.html';html.write_text('<body style="margin:0"><div id="view" style="display:inline-flex"></div></body>',encoding='utf8')
    page.goto(html.as_uri());page.add_script_tag(path=bundle)
    for name in args.case or ['pipeline','nested','architecture','business']:
        source=(args.corpus/name/'diagram.json').read_text('utf-8-sig')
        output=page.evaluate(render,dict(source=source,reflow=True,width=800,height=608))
        caps=page.evaluate(metrics)
        res[name]={**output,'captions':caps}
        print(name,len(caps),round(sum(c['gapPx'] for c in caps),1),round(max(c['gapPx'] for c in caps),1))
        if name in ('pipeline','architecture'):
            page.locator('#view').screenshot(path=args.output/(name+'.png'))
    browser.close()
(args.output/'measurements.json').write_text(json.dumps(res,indent=2),encoding='utf8')
