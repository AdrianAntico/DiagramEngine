"""Compare native SVG projection and explicit slide reflow in one headless Chrome process."""
import argparse
from pathlib import Path
import json
import subprocess
import tempfile

from playwright.sync_api import sync_playwright


def build(worktree, target):
    code = """require('esbuild').buildSync({stdin:{contents:process.argv[1],resolveDir:process.cwd()},bundle:true,format:'iife',globalName:'M',outfile:process.argv[2]});"""
    api = """export * from './js/model';export * from './js/route-review';export {arrangeForSlide} from './js/slide-layout';import ELK from 'elkjs/lib/elk.bundled.js';export const make=()=>new ELK();"""
    subprocess.run(['node', '-e', code, api, str(target)], cwd=worktree, check=True)


render = """async ({source,reflow,width,height})=>{
 const d=M.parseData(source),before=M.stringifyData(d),p=reflow?await M.arrangeForSlide(d,M.make,{reflow:true,width,height}):d;
 const svg=M.svg(p,false),view=document.getElementById('view');
 view.innerHTML=svg;const image=view.firstElementChild;
 const box=image.viewBox.baseVal,scale=Math.min(width/box.width,height/box.height);
 const routes=[...image.querySelectorAll('path[data-edge-id]')].map(e=>({id:JSON.parse(e.getAttribute('data-edge-id')),path:e.getAttribute('d')}));
 const cross=M.routeCrossings(p,routes),overlap=M.routeOverlaps(p,routes);
 if(!cross.complete||!overlap.complete||before!==M.stringifyData(d))throw Error('Incomplete review or mutated original');
 const labelPx=scale*Math.min(...[...image.querySelectorAll('text[font-size]')].filter(e=>e.textContent.trim()).map(e=>Number(e.getAttribute('font-size'))));
 image.setAttribute('width',width);image.setAttribute('height',height);
 return {crossingPairs:cross.pairs.length,crossingPoints:cross.pairs.reduce((s,p)=>s+p.points.length,0),overlapPairs:overlap.pairs.length,labelPx,viewBox:[box.x,box.y,box.width,box.height]};
}"""

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('baseline', 'candidate', 'corpus', 'purchase', 'output'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    evidence = args.output.resolve()
    evidence.mkdir(parents=True, exist_ok=True)
    result = {}
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as driver:
        browser = driver.chromium.launch(channel='chrome', headless=True)
        for version, repo in [('before', args.baseline), ('after', args.candidate)]:
            bundle = Path(temp) / (version + '.js')
            build(repo, bundle)
            page = browser.new_page(viewport={'width':1080, 'height':608},device_scale_factor=1)
            html=Path(temp)/'viewer.html'
            html.write_text('<body style="margin:0"><div id="view" style="display:inline-flex"></div></body>',encoding='utf-8')
            page.goto(html.as_uri())
            page.add_script_tag(path=bundle)
            result[version] = {}
            cases = [('purchase', args.purchase, 800, False)]
            corpus_files = sorted(args.corpus.glob('*/diagram.json'))
            if len(corpus_files) != 7:
                raise ValueError('Expected seven prepared professional caption fixtures')
            for file in corpus_files:
                cases.extend((file.parent.name, file, width, True) for width in (1080,800))
            for name, file, width, reflow in cases:
                case = f'{name}-{width}'
                result[version][case] = page.evaluate(render,dict(source=file.read_text('utf-8-sig'),width=width,height=608,reflow=reflow))
                if case in ('pipeline-800','purchase-800'):
                    page.locator('#view').screenshot(path=evidence/f'{version}-{case}.png',timeout=5000)
            page.close()
        browser.close()
    (evidence/'chrome-publication.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    for name,a in result['before'].items():
        b=result['after'][name]
        print(name, a['crossingPoints'], b['crossingPoints'],a['overlapPairs'],b['overlapPairs'],round(a['labelPx'],3),round(b['labelPx'],3))
