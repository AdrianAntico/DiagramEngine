"""Render a supplied raster beside a real installed DiagramEngine authoring canvas.

This comparison page does not perform image inference. Supply the native diagram
prepared through the public API or a Studio agent handoff.
"""
from hashlib import sha256
from importlib.metadata import version
from importlib.resources import files
from pathlib import Path
import json
import shutil
import sys
from diagramengine import Assets, Open

reference, native, output = map(Path, sys.argv[1:4])
if reference.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
    raise ValueError("Supply a raster reference image")
diagram = Open(native)
if diagram["format"] != "DiagramEngine":
    raise ValueError("Supply one native diagram for this comparison")
output.mkdir(parents=True)  # Preserve earlier output instead of overwriting it.
image_name = "reference" + reference.suffix.lower()
shutil.copyfile(reference, output / image_name)
payload = json.dumps(diagram, ensure_ascii=True, separators=(",", ":")).replace("<", "\\u003c")
page = """<!doctype html><meta charset="utf-8"><title>Reference to native DiagramEngine</title>
<style>html,body{margin:0;background:#0d1724;color:#dce9f6;font:16px Segoe UI,sans-serif}header{padding:20px 26px}h1{margin:0 0 7px;font-size:30px}p{margin:4px 0;color:#abc0d4}main{display:grid;grid-template-columns:42% minmax(0,1fr);gap:16px;padding:0 20px 20px}section{min-width:0;background:#152336;border:1px solid #30465f;border-radius:10px;overflow:hidden}h2{font-size:18px;margin:0;padding:14px 18px;border-bottom:1px solid #30465f}.reference{width:100%;display:block;margin:125px 0 22px}.caption{padding:0 18px 18px;line-height:1.55}#diagram{height:850px}.de-desktop-workspace{height:850px!important;max-height:850px!important;border-radius:0!important}.de-properties[hidden]{display:none}.foot{padding:0 26px 18px;color:#abc0d4;font-size:14px}</style>
<header><h1>From a ChatGPT image to an editable native diagram</h1><p>Agent-assisted reconstruction using DiagramEngine's public APIs and Studio's guarded handoff.</p></header>
<main><section><h2>Supplied image reference</h2><img class="reference" src=""" + '"' + image_name + '"' + """ alt="User-supplied architecture image"><p class="caption">The image supplies the visual target. Its KPI values are illustrative reference content.</p></section><section><h2>Native DiagramEngine authoring canvas</h2>""" + str(Assets()) + """<div id="diagram"></div><script type="application/json" id="native">""" + payload + """</script><script>DiagramEngineRuntime.mount(document.querySelector('#diagram'),document.querySelector('#native').textContent,{mode:'author',desktopWorkspace:true});</script></section></main>
<div class="foot">Live native objects, text, ports and connectors &middot; Save/Open &middot; R/Python source &middot; Editable PowerPoint. Maintained reconstruction; Studio handoff/adoption verified separately.</div>"""
(output / "comparison.html").write_text(page, encoding="utf-8")
asset_root = files("diagramengine").joinpath("assets")
receipt = {"packageVersion": version("diagramengine"), "referenceSha256": sha256(reference.read_bytes()).hexdigest(),
           "nativeSha256": sha256(native.read_bytes()).hexdigest(), "nodes": len(diagram["nodes"]), "edges": len(diagram["edges"]),
           "assets": {name: sha256(asset_root.joinpath(name).read_bytes()).hexdigest() for name in ("runtime.js", "style.css")}}
(output / "source.json").write_text(json.dumps(receipt, indent=2), encoding="utf-8")
print(json.dumps(receipt))
