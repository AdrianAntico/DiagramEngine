"""Measure native and reference SVGs in the same bounded headless viewport."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
from time import perf_counter

from diagramengine import Render
from diagramengine.preview import _browser, _document, _page
from playwright.sync_api import Error as PlaywrightError


_HTML = """<!doctype html><html lang=en><meta charset=utf-8>
<meta http-equiv="Content-Security-Policy" content="default-src 'none';
 script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;
 worker-src blob:; connect-src 'none'; base-uri 'none'">
<style>html,body{width:100%;height:100%;margin:0;overflow:hidden;background:#f2f6fb}
 body>svg{display:block;width:100vw;height:100vh}</style><body>"""

_NATIVE_SVG = """async () => {
  await document.fonts.ready;
  const api=document.querySelector("[data-de-mount]").diagramEngine;
  const svg=api.Export("svg");
  api.Destroy();
  const markup=new DOMParser().parseFromString(svg,"image/svg+xml").documentElement;
  if (markup.localName!=="svg") throw Error("Native renderer returned no SVG.");
  document.body.replaceChildren(document.importNode(markup,true));
  await document.fonts.ready;
  return svg;
}"""

_MEASURE = r"""({native,labels,connections,minima}) => {
  const svg=document.querySelector("body>svg");
  const key=value=>JSON.stringify(value);
  const entries=new Map(labels.map(([id,text,group,parent])=>[key(id),{id,text,group,parent}]));
  const expectedEdges=new Map(connections.map(([id,source,target,caption])=>
    [key(id),{source: key(source),target: key(target),caption}]));
  const normalize=text=>text.trim().replace(/\s+/g," ");
  const box=element=>{
    const {left,top,right,bottom}=element.getBoundingClientRect();
    return {left,top,right,bottom};
  };
  const lineText=text=>{
    const lines=[...text.querySelectorAll(":scope > tspan")];
    return lines.length ? lines.map(line=>line.textContent).join(" ") : text.textContent;
  };
  const overlap=(a,b,tolerance=.5)=>a.left<b.right-tolerance&&b.left<a.right-tolerance&&
    a.top<b.bottom-tolerance&&b.top<a.bottom-tolerance;
  const round=value=>Number(value.toFixed(3));
  const lineMetrics=text=>({content:lineText(text),box:box(text),
    font_px:round(parseFloat(getComputedStyle(text).fontSize)*
    Math.hypot(text.getScreenCTM().a,text.getScreenCTM().b))});
  const nodes=[],lost=[],outsideShape=[];
  for (const element of svg.querySelectorAll(native ? "[data-node-id]" : "g.node,g.cluster")) {
    const id=native?JSON.parse(element.getAttribute("data-node-id")):element.id, lookup=key(id);
    const record=entries.get(lookup);
    if (!record) throw Error("Unexpected SVG node "+lookup);
    const shape=element.querySelector(":scope > rect,:scope > path,:scope > ellipse,:scope > polygon");
    const lines=[...element.querySelectorAll(":scope > text")].filter(text=>text.textContent.trim()).map(lineMetrics);
    const actual=normalize(lines.map(({content})=>content).join(" "));
    const expected=normalize(record.text);
    if ((native&&record.group ? actual.toLowerCase()!==expected.toLowerCase() : actual!==expected) ||
      !shape || !lines.length) lost.push({id,expected:record.text,actual});
    if (!shape) continue;
    const shapeBox=box(shape);
    if (lines.some(({box:b})=>b.left<shapeBox.left-1 || b.right>shapeBox.right+1 ||
        b.top<shapeBox.top-1 || b.bottom>shapeBox.bottom+1)) outsideShape.push(id);
    nodes.push({id,lookup,group:record.group,parent:record.parent,box:shapeBox,
      font_px:lines.length?Math.min(...lines.map(line=>line.font_px)):null});
  }
  if (nodes.length!==labels.length) throw Error("Rendered SVG node coverage disagrees with native input.");
  const paths=[];
  for (const element of svg.querySelectorAll(native?"path[data-edge-id]":"g.edge > path")) {
    const id=native?JSON.parse(element.getAttribute("data-edge-id")):element.parentElement.id;
    const expected=expectedEdges.get(key(id));
    if (!expected) throw Error("Unexpected SVG connector "+key(id));
    const transform=element.getScreenCTM(),length=element.getTotalLength();
    const count=Math.min(40,Math.max(4,Math.ceil(length*Math.hypot(transform.a,transform.b)/5)));
    const points=Array.from({length:count+1},(_,i)=>{
      const p=element.getPointAtLength(i*length/count).matrixTransform(transform);
      return [p.x,p.y];
    });
    const segments=[];
    for(let i=1;i<points.length;i++){
      const [a,b]=points.slice(i-1,i+1);
      segments.push({a,b,left:Math.min(a[0],b[0]),right:Math.max(a[0],b[0]),
        top:Math.min(a[1],b[1]),bottom:Math.max(a[1],b[1])});
    }
    paths.push({id,...expected,box:box(element),points,segments});
  }
  if (paths.length!==connections.length) throw Error("Rendered SVG connector coverage disagrees with native input.");
  const leaf=nodes.filter(record=>!record.group);
  const overlaps=[];
  for (const [i,record] of leaf.entries())
    for (const earlier of leaf.slice(0,i)) if (overlap(record.box,earlier.box)) overlaps.push([record.id,earlier.id]);
  const containers=nodes.filter(record=>record.group);
  const shapesById=new Map(nodes.map(record=>[record.lookup,record]));
  const containerOverlaps=[];
  for (const [i,record] of containers.entries()) for (const earlier of containers.slice(0,i))
    if (key(record.parent)===key(earlier.parent) && overlap(record.box,earlier.box)) containerOverlaps.push([record.id,earlier.id]);
  const overflowedChildren=nodes.filter(record=>{
    const parent=shapesById.get(key(record.parent));
    if (!parent) return false;
    const a=record.box,b=parent.box;
    return a.left<b.left-1||a.right>b.right+1||a.top<b.top-1||a.bottom>b.bottom+1;
  }).map(record=>record.id);
  const contacts=[];
  for (const path of paths) for(const node of leaf) {
    if (node.lookup===path.source || node.lookup===path.target) continue;
    const {left,right,top,bottom}=node.box;
    if (path.points.some(([x,y])=>x>left+1&&x<right-1&&y>top+1&&y<bottom-1)) contacts.push([path.id,node.id]);
  }
  const det=(x,y)=>x[0]*y[1]-x[1]*y[0];
  const minus=(x,y)=>[x[0]-y[0],x[1]-y[1]];
  const within=(a,b)=>a.left<=b.right+.01&&b.left<=a.right+.01&&a.top<=b.bottom+.01&&b.top<=a.bottom+.01;
  function pointOfCrossing({a,b},{a:c,b:d}) {
    const r=minus(b,a),s=minus(d,c),divisor=det(r,s),offset=minus(c,a);
    if (Math.abs(divisor)<1e-7) return null;
    const t=det(offset,s)/divisor,u=det(offset,r)/divisor;
    if (t<-.00001||t>1.00001||u<-.00001||u>1.00001) return null;
    return [a[0]+t*r[0],a[1]+t*r[1]];
  }
  const crossingPairs=[];
  let segmentChecks=0, searchComplete=true;
  pathLoop: for (const [i,path] of paths.entries()) for(const before of paths.slice(0,i)){
    if ([path.source,path.target].includes(before.source) || [path.source,path.target].includes(before.target) ||
      !within(path.box,before.box)) continue;
    let at=null;
    for (const a of path.segments) {
      for (const b of before.segments) {
        if (++segmentChecks>200000) { searchComplete=false; break pathLoop; }
        if (!within(a,b)) continue;
        const point=pointOfCrossing(a,b);
        if (point && [path.points[0],path.points.at(-1),before.points[0],before.points.at(-1)]
          .every(([x,y])=>Math.hypot(point[0]-x,point[1]-y)>2)) { at=point; break; }
      }
      if (at) break;
    }
    if (at) crossingPairs.push([path.id,before.id]);
  }
  const captions=new Map();
  for (const text of svg.querySelectorAll(native ? "[data-edge-label-id] > text" : "g.edge > text")) {
    const id=native ? JSON.parse(text.parentElement.getAttribute("data-edge-label-id")) : text.parentElement.id;
    const token=key(id);
    if (!captions.has(token)) captions.set(token,[]);
    captions.get(token).push(lineMetrics(text));
  }
  const missingCaptions=connections.filter(([id,,,caption])=>caption&&
    normalize((captions.get(key(id))??[]).map(line=>line.content).join(" "))!==normalize(caption)).map(([id])=>id);
  const smallest=nodes.map(record=>record.font_px).filter(value=>value!==null).sort((a,b)=>a-b);
  const extent={
    width: round(Math.max(...nodes.map(record=>record.box.right))-Math.min(...nodes.map(record=>record.box.left))),
    height: round(Math.max(...nodes.map(record=>record.box.bottom))-Math.min(...nodes.map(record=>record.box.top))),
  };
  return {rendered_nodes:nodes.length,rendered_connections:paths.length,group_labels:nodes.length-leaf.length,
    connector_caption_labels:captions.size,missing_or_changed_caption:missingCaptions,node_label_min_px:smallest[0],
    node_label_p10_px:smallest[Math.floor(smallest.length*.1)],
    node_label_middle_px:smallest[Math.floor(smallest.length/2)],
    node_labels_below:Object.fromEntries(minima.map(min=>[min,smallest.filter(size=>size<min).length])),
    canvas_extent_px:extent,canvas_occupancy:round(extent.width*extent.height/(innerWidth*innerHeight)),
    incomplete_or_changed_label:lost,label_outside_shape:outsideShape,node_overlaps:overlaps,
    sibling_group_overlaps:containerOverlaps,group_escaping_children:overflowedChildren,
    estimated_nonendpoint_route_node_contacts:contacts,estimated_nonincident_crossings:crossingPairs,
    crossing_search_complete:searchComplete,segment_checks:segmentChecks};
}"""


def compare(layouts, channel, seconds):
    source = layouts / "layouts.json"
    report = json.loads(source.read_text(encoding="utf-8"))
    expiry = perf_counter() + seconds
    measured = []
    with _browser(channel, min(seconds * 1000, 12000)) as browser:
        for case in report["cases"]:
            folder = layouts / case["id"]
            result = []
            for row in case["engines"]:
                if not row["verified"]:
                    result.append(row)
                    continue
                name = row["name"]
                try:
                    remaining = min(12000, int(1000 * (expiry - perf_counter())))
                    if remaining <= 0:
                        raise TimeoutError("Exhausted the headless portfolio budget.")
                    frame = dict(zip(("width", "height"), case["frame"], strict=True))
                    start = perf_counter()
                    if row["native"]:
                        value, _ = _document(folder / (name + ".json"))
                        html = _HTML + str(Render(value, mode="reader")) + "</body>"
                    else:
                        svg = (folder / (name + ".svg")).read_text(encoding="utf-8")
                        html = _HTML + svg[svg.index("<svg"):] + "</body>"
                    with _page(browser, frame, remaining, html) as page:
                        if row["native"]:
                            page.wait_for_function("Boolean(document.querySelector('[data-de-mount]')?.diagramEngine)")
                            svg = page.evaluate(_NATIVE_SVG)
                            with (folder / (name + ".svg")).open("x", encoding="utf-8") as output:
                                output.write(svg)
                        page.evaluate("document.fonts.ready")
                        result_metrics = page.evaluate(_MEASURE, {**row, "minima": report["review_minimums_px"]})
                        picture = page.screenshot(animations="disabled", timeout=remaining)
                    with (folder / (name + ".png")).open("xb") as output:
                        output.write(picture)
                    result.append({**row, "render_review_ms": round((perf_counter() - start) * 1000, 1),
                                   "viewport": frame, "png_sha256": sha256(picture).hexdigest(),
                                   "metrics": result_metrics})
                    print(case["id"], name, result_metrics["node_label_min_px"],
                          len(result_metrics["estimated_nonincident_crossings"]), flush=True)
                except (PlaywrightError, ValueError, RuntimeError, TimeoutError, OSError) as error:
                    result.append({**row, "visual_verified": False, "error": str(error)[:450]})
                    print(case["id"], name, "visual error", str(error)[:120], flush=True)
            measured.append({**case, "engines": result})
        chrome = browser.version
    measured_report = {**report, "chrome": chrome,
                       "metric_scope": ("Computed nominal SVG font in one shared CSS viewport. Label preservation compares "
                                        "visible text strings and node bounds. Connector contacts and crossings sample "
                                        "at most 40 segments per route. Incident path pairs do not contribute to crossings."),
                       "cases": measured}
    with (layouts / "measurements.json").open("x", encoding="utf-8") as output:
        json.dump(measured_report, output, indent=2, ensure_ascii=False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("layouts", type=Path)
    parser.add_argument("--channel", choices=("chrome", "msedge"), default="chrome")
    parser.add_argument("--seconds", type=int, default=72)
    arguments = parser.parse_args()
    if not 1 <= arguments.seconds <= 120:
        parser.error("Use a finite budget between 1 and 120 seconds.")
    compare(arguments.layouts, arguments.channel, arguments.seconds)
