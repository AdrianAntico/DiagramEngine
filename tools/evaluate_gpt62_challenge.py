"""Compare installed DiagramEngine and pinned Graphviz on the frozen professional graphs.

Run from the repository with the installed package first on PYTHONPATH:
    python tools/evaluate_gpt62_challenge.py NEW_EXTERNAL_DIR
Requires the repository's Node dependencies, Python Playwright, and Chrome.
"""
import argparse
import hashlib
import os
import sys
import json
from pathlib import Path
import subprocess
from urllib.parse import unquote_to_bytes

import diagramengine as de
from playwright.sync_api import sync_playwright

TOOLS = Path(__file__).resolve().parent
CORPUS = TOOLS.parent / "tests/fixtures/gpt62-challenge/heldout.json"
METRICS = (TOOLS / "evaluate_gpt62_challenge_metrics.js").read_text(encoding="utf-8")
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def author(case):
    nodes = [de.Node(i, label, de.NodeParams(parent=parent, shape="group", width=460, height=290))
             for i, label, parent in case["groups"]]
    nodes += [de.Node(i, label, de.NodeParams(parent=parent, width=175, height=68),
                      de.NodeStyleParams(font_family="Arial", font_weight=400, font_size=14))
              for i, label, parent in case["nodes"]]
    edges = [de.Edge(f"e{i}", s, t, label, de.EdgeParams(routing="orthogonal"),
                     de.EdgeStyleParams(font_family="Arial", font_size=12))
             for i, (s,t,label) in enumerate(case["edges"])]
    return de.Diagram(nodes,edges,id=case["id"],title=case["title"],
                      ThemeParams=de.ThemeParams(font_family="Arial"),LayoutParams=de.LayoutParams(direction="LR"))

def dot(case):
    quote = json.dumps
    lines = ['digraph G {', 'graph [rankdir=LR,splines=ortho,forcelabels=true,fontname=Arial,fontsize=14];',
             'node [shape=box,fixedsize=true,width=2.430556,height=.944444,fontname=Arial,fontsize=14];',
             'edge [fontname=Arial,fontsize=12];']
    def group(owner):
        for ident,label,parent in case["nodes"]:
            if parent == owner:
                lines.append(f'{quote(ident)} [id={quote(ident)}, label={quote(label)}];')
        for ident,label,parent in case["groups"]:
            if parent == owner:
                lines.append(f'subgraph {quote("cluster_"+ident)} {{label={quote(label)};')
                group(ident)
                lines.append('}')
    group(None)
    for i,(s,t,label) in enumerate(case["edges"]):
        lines.append(f'{quote(s)} -> {quote(t)} [id="e{i}", xlabel={quote(label)}];')
    return '\n'.join(lines+['}'])

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    parser.add_argument("--rscript",type=Path,help="Installed Rscript executable to execute generated R")
    parser.add_argument("--rlib",type=Path,help="Installed candidate R library")
    args=parser.parse_args()
    if bool(args.rscript)!=bool(args.rlib): parser.error("--rscript and --rlib must be supplied together")
    out=args.output.resolve()
    out.mkdir(parents=True,exist_ok=False)
    spec=json.loads(CORPUS.read_text(encoding="utf-8"))
    results={"fixturesSha256":digest(CORPUS),"installedPython":str(Path(de.__file__).resolve()),"cases":[]}
    assets=Path(de.__file__).parent / "assets"
    results["installedRuntimeSha256"]=digest(assets/"runtime.js")
    results["scriptsSha256"]={name:digest(TOOLS/name) for name in (
        Path(__file__).name,"evaluate_gpt62_challenge_metrics.js","evaluate_gpt62_challenge_graphviz.mjs")}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome",headless=True)
        try:
            editor=browser.new_page(viewport={"width":1280,"height":900})
            plate=browser.new_page(viewport={"width":1080,"height":608},device_scale_factor=1)
            results["browser"]=browser.version
            for case in spec["cases"]:
                folder=out/case["id"]
                folder.mkdir()
                native=author(case)
                de.Save(native,folder/"diagram.json")
                assert de.Open(folder/"diagram.json")==native
                de.Export(native,folder/"author.html")
                (folder/"comparison.dot").write_text(dot(case),encoding="utf-8")
                competitor=subprocess.run(["node",str(TOOLS/"evaluate_gpt62_challenge_graphviz.mjs"),
                                           str(folder/"comparison.dot"),str(folder/"graphviz.svg")],
                                          capture_output=True,text=True,check=True)
                editor.goto((folder/"author.html").as_uri())
                editor.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
                editor.evaluate("""() => {const root=document.querySelector('[data-de-mount]');
                    const original=root.diagramEngine.Save();root.diagramEngine.Destroy();
                    DiagramEngineRuntime.mount(root,original,{mode:'author',desktopWorkspace:true});}""")
                editor.wait_for_function("document.querySelector('[data-de-mount]')?.diagramEngine?.flow")
                # The public Layout operation retains an undoable native document. Source geometry is recoverable.
                arranged=editor.evaluate("""async () => {const api=document.querySelector('[data-de-mount]').diagramEngine;
                    const original=JSON.stringify(api.Save());await api.Layout();
                    const arranged=api.Save(), svg=DiagramEngineRuntime.svg(arranged,false);
                    api.Undo();if(JSON.stringify(api.Save())!==original)throw Error('Layout undo changed source');
                    return {arranged,svg};}""")
                assert [(e["id"],e["source"],e["target"],e["label"]) for e in arranged["arranged"]["edges"]] == [
                    (e["id"],e["source"],e["target"],e["label"]) for e in native["edges"]]
                assert [(n["id"],n["label"],n["NodeParams"]["parent"]) for n in arranged["arranged"]["nodes"]] == [
                    (n["id"],n["label"],n["NodeParams"]["parent"]) for n in native["nodes"]]
                de.Save(arranged["arranged"],folder/"arranged.json")
                for lang,suffix in [("python","py"),("r","R")]:
                    (folder/f"rebuild.{suffix}").write_text(de.Code(arranged["arranged"],lang),encoding="utf-8")
                with (folder/"rebuild.py").open("a",encoding="utf-8") as script:
                    script.write('\nSave(diagram, "python-rebuilt.json")\n')
                subprocess.run([sys.executable,"rebuild.py"],cwd=folder,check=True,timeout=30)
                assert de.Open(folder/"python-rebuilt.json")==arranged["arranged"]
                if args.rscript:
                    with (folder/"rebuild.R").open("a",encoding="utf-8") as script:
                        script.write('\nSave(diagram, "r-rebuilt.json")\n')
                    subprocess.run([str(args.rscript),"--vanilla","rebuild.R"],cwd=folder,
                                   env={**os.environ,"R_LIBS":str(args.rlib)},check=True,timeout=30)
                    assert de.Open(folder/"r-rebuilt.json")==arranged["arranged"]
                (folder/"arrange.svg").write_text(arranged["svg"],encoding="utf-8")
                editor.get_by_text("Align & layers",exact=True).click()
                editor.get_by_role("button",name="Preview slide layout",exact=True).click()
                modal=editor.get_by_role("dialog",name="Slide layout preview",exact=True)
                ready=".de-slide-layout-dialog .de-authoring-fields[aria-busy=false]"
                editor.wait_for_selector(ready)
                modal.get_by_role("checkbox",name="Reflow contents and rebuild routes",exact=True).check()
                editor.wait_for_selector(ready)
                images=modal.locator("img")
                outputs=["arrange","graphviz"]
                entry={"case":case["id"],"inputSha256":digest(folder/"diagram.json"),
                       "graphviz":json.loads(competitor.stdout),"outputs":{}}
                if images.count()==2:
                    uri=images.nth(1).get_attribute("src")
                    (folder/"publication.svg").write_bytes(unquote_to_bytes(uri.split(",",1)[1]))
                    outputs.append("publication")
                else:
                    entry["publicationRefusal"]=modal.inner_text()
                entry["reconstruction"]={"python":True,"r":True if args.rscript else None}
                entry["layoutUndoRestoredSource"]=True
                for name in outputs:
                    svg=(folder/(name+".svg")).read_text(encoding="utf-8")
                    svg=svg[svg.index("<svg"):]
                    plate.set_content('<style>body{margin:0;background:white}svg{display:block;width:1080px;height:608px}</style>'+svg)
                    entry["outputs"][name]=plate.evaluate(METRICS,case)
                    plate.screenshot(path=folder/(name+".png"),animations="disabled")
                results["cases"].append(entry)
                (out/"results.json").write_text(json.dumps(results,indent=2),encoding="utf-8")
                print(case["id"], list(entry["outputs"]),flush=True)
        finally:
            browser.close()
if __name__ == "__main__":
    main()
