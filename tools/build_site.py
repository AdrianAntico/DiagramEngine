"""Build a local documentation site with live readers from the installed wheel."""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import json
import re
import shutil
import subprocess
import sys

from atlas import inspect_model, playground

ROOT = Path(__file__).resolve().parents[1]
PAGES = {"Home":"index", "Getting Started":"start",
         "User Guide":[{"Design and edit":"guide"},{"Reader":"reader"},{"Themes and export":"delivery"},{"Slides":"slides"},{"Install extras":"extras"}],
         "Atlas":"gallery","Playground":"playground","3D":"scene","API":[{"Python":"python"},{"R":"r"},{"Settings":"api"}],
         "Changelog":"changes","License":"license"}


def build(dest):
    if dest.exists():
        raise ValueError("Use a new output directory")
    with TemporaryDirectory() as scratch:
        base = Path(scratch)
        docs = base / "docs"
        docs.mkdir()
        live = docs / "live"
        live.mkdir()
        r_code = """library(DiagramEngine)
        ns <- getNamespaceExports("DiagramEngine")
        signatures <- setNames(lapply(ns,function(n) {
          f <- getExportedValue("DiagramEngine",n)
          sub("function ",n,paste(head(deparse(args(f),width.cutoff=95),-1L),collapse="\\n"),fixed=TRUE)
        }),ns)
        cat(jsonlite::toJSON(signatures,auto_unbox=TRUE))"""
        (base/"reference.R").write_text(r_code,encoding="utf8")
        r_signatures = json.loads(subprocess.check_output(["Rscript","--vanilla",str(base/"reference.R")],encoding="utf8"))
        motion = ("pump-transfer","inspection-cell","damped-oscillator","rack-drive")
        for name in ("professional-gallery.py", "fieldwork.py","scene3d-ls1.py","scene3d-fourbar.py",
                     "scene3d-single.py","scene3d-fourbar.R","scene3d-single.R",*(m+"-motion.py" for m in motion)):
            shutil.copy(ROOT / "examples" / name, docs / name)
        subprocess.run([sys.executable, str(docs / "professional-gallery.py"), str(base / "gallery"),"--reader-only"],
                       check=True, cwd=base)
        work = base/"gallery"
        for script in ("fieldwork", *(m+"-motion" for m in motion)):
            subprocess.run([sys.executable,str(docs/(script+".py")),str(work)],check=True,cwd=base)
        for name in motion:
            (work/(name+".html")).rename(work/(name+"-reader.html"))
        for name in ("fourbar","single"):
            subprocess.run([sys.executable,str(docs/("scene3d-"+name+".py")),
                            str(live/(name+".scene3d.json")),"--compile"],check=True,cwd=base)
        # Fit gallery readers and the playground only after mounting.
        setup = """<style>.de-app{height:100vh!important}</style>
<script>
window.addEventListener("load", () => {
  const mount = document.querySelector("[data-de-mount]");
  const deadline = performance.now() + 10000;
  function start() {
    if (!mount.diagramEngine?.Fit || !mount.querySelector(".react-flow__node")) {
      if (performance.now() < deadline) requestAnimationFrame(start);
      return;
    }
    mount.diagramEngine.Fit();
  }
  requestAnimationFrame(start);
}, {once: true});
</script>"""
        for page in work.glob("*-reader.html"):
            page_html = page.read_text("utf8")
            split = page_html.rindex("</body>")
            (live / page.name).write_text(page_html[:split] + setup + page_html[split:], encoding="utf8")
        subprocess.run([sys.executable, str(docs / "scene3d-ls1.py"),
                        str(live / "engine.scene3d.json"), "--compile"], check=True, cwd=base)
        for name in ("professional-gallery.R", "scene3d-ls1.R"):
            shutil.copy(ROOT / "examples" / name, docs / name)
        shutil.copy(ROOT / "scene3d.schema.json", docs)
        for name in ("LICENSE", "NOTICE", "inst/assets/THIRD-PARTY-NOTICES.txt"):
            shutil.copy(ROOT / name, docs)
        shutil.copy(live/"engine.html",live/"ls1.html")
        def save(key, text):
            front = "---\nhide: [navigation, toc]\n---\n" if key in ("index", "gallery", "scene", "playground") or (docs/"images"/(key+".png")).exists() else ""
            (docs / (key + ".md")).write_text(front + text.strip() + "\n", encoding="utf8")

        def frame(key, label):
            return (f'<iframe loading="lazy" title="{label}" src="live/{key}.html" '
                    'style="width:100%;height:clamp(440px,65vh,740px);border:0"></iframe>\n\n'
                    f'[Open {label} full screen](live/{key}.html)')

        readme = (ROOT / "README.md").read_text("utf8")
        intro = readme.split("## Quick start\n")[1].split("## Gallery")[0]
        intro = re.sub(r"</?details[^>]*>", "", intro)
        intro = re.sub(r"<summary>(.*?)</summary>", r"## \1", intro)
        save("playground", playground(docs, work, setup))
        save("delivery", """# Themes and export

## Pick a design

[Backbone](backbone.md) uses neon accents to separate routes on a dark canvas. [The release workflow](executive-process.md) uses a lighter background for reviewers. Set the theme when you create the diagram. Try changing `ink` to `neon` in the [pipeline example](guide.md#keep-the-layout-deliberate).

## Choose what the recipient can change

| Deliverable | How to create it |
| --- | --- |
| Editable diagram | Save the JSON or use `Export` with an HTML filename. |
| Interactive reader | Use `mode="reader"`. The recipient can inspect the model offline. |
| Static document | Choose **Print / PDF** in the editor and select Save as PDF. |
| [Editable presentation](slides.md) | Export to a PowerPoint filename. Keep the JSON for later edits. |
| [3D inspection](scene.md) | Compile a scene to HTML. The original scene file retains the geometry. |

## Build your first slide

Install Node.js 18+ and `python -m pip install "diagramengine[slides]"`. For R, set `DIAGRAMENGINE_PYTHON` to the Python executable in that environment.

""" + readme.split("## Editable PowerPoint", 1)[1].split("![", 1)[0].split("\n\n", 2)[-1])
        save("index", """# DiagramEngine

<div class="lead">From code to a working model</div>

Build in R or Python. Edit in your browser. Share an interactive diagram that works offline.

[Open the Atlas](gallery.md){ .md-button .md-button--primary }
[Try the editor](playground.md){ .md-button }
[First diagram](start.md){ .md-button }

**LS1 V8 · 37 parts** &nbsp; Drag to orbit, select **Piston 1** or change the RPM. [See how it’s built](ls1.md#inside-the-model).

""" + frame("engine", "V8 assembly") + """

## Go deeper

<div class="tiles" markdown="1">

[![A standby pump takes over](images/pump-transfer.png) **Play a handover**](pump-transfer.md)

[![A network with two routes](images/backbone.png) **Trace a network**](backbone.md)

[![V8 in section](images/ls1.png) **Inspect the V8**](ls1.md)

</div>
""")
        save("start", """# Your first diagram

Once installed, run the example in any writable folder.

""" + intro + """
## Make the first edit

Open the editor. Select **Review**, change the label to **Peer review** and click **Apply properties**. Check the new label on the canvas before clicking **Save**. Name the downloaded JSON file `reviewed.json`. Open a fresh session in that file's folder.

=== "Python"

    ```python
    from diagramengine import Open, Export
    Export(Open("reviewed.json"), "updated.html", mode="reader")
    ```

=== "R"

    ```r
    library(DiagramEngine)
    Export(Open("reviewed.json"), "updated.html", mode="reader")
    ```

[Choose a layout](guide.md) · [Browse diagrams](gallery.md)
""")
        save("guide", """# Design for the next edit

## Start with identities

For repeatable exports, set the diagram’s own `id` explicitly. Otherwise each new diagram gets a unique identity. Give each step a short, stable ID. Use a label for the text on screen. Changing the label preserves the ID. An edge points to IDs, including their types. If an endpoint is missing, check for a numeric ID written as text.

## Keep the layout deliberate

Supply coordinates with `NodeParams` to preserve a specific arrangement. For a larger graph, install Node.js 18 or later and use `Arrange`. Keep a copy before replacing manual positions.

=== "Python"

    ```python
    from diagramengine import Template, ThemeParams, Export
    flow = Template("pipeline", ThemeParams=ThemeParams(mode="ink"))
    Export(flow, "pipeline.html")
    ```

=== "R"

    ```r
    library(DiagramEngine)
    flow <- Template("pipeline", ThemeParams=ThemeParams(mode="ink"))
    Export(flow, "pipeline.html")
    ```

## Build a pipeline from columns

Use one row per step and one row per connection. Keep the IDs stable when a label changes. Install `data.table` in R or `polars` in Python for these examples.

=== "R"

    ```r
    library(DiagramEngine)
    stages <- c("ingest", "verify", "publish")
    nodes <- data.table::data.table(
      id = stages, label = c("Receive", "Check", "Release"),
      x = c(30, 300, 570), y = 40)
    edges <- data.table::data.table(
      id = c("first", "second"), source = head(stages, -1), target = tail(stages, -1))
    flow <- Diagram(nodes = nodes, edges = edges, id = "release")
    Export(flow, "release.html")
    ```

=== "Python"

    ```python
    import diagramengine as de
    import polars as pl

    stages = ["ingest", "verify", "publish"]
    nodes = pl.DataFrame({
        "id": stages, "label": ["Receive", "Check", "Release"],
        "x": [30, 300, 570], "y": [40, 40, 40],
    })
    edges = pl.DataFrame({
        "id": ["first", "second"], "source": stages[:-1], "target": stages[1:],
    })
    flow = de.Diagram(nodes=nodes, edges=edges, id="release")
    de.Export(flow, "release.html")
    ```

The examples below use the current [GitHub source](https://github.com/AdrianAntico/DiagramEngine). Assign both attachment points together. Their offsets are shared. Give each side its own ID.

=== "R"

    ```r
    library(DiagramEngine)
    step <- Node("verify", "Check",
      ports = Port(id = c("in", "out"), side = c("left", "right"), offset = 0.5))
    ```

=== "Python"

    ```python
    import diagramengine as de

    step = de.Node("verify", "Check",
        ports=de.Port(id=["in", "out"], side=["left", "right"], offset=0.5))
    ```

## Pick the delivery format

| Task | Keep | Send |
| --- | --- | --- |
| Revise a workflow | Native JSON from Save | [Reader HTML](reader.md) |
| Present to a team | JSON and original code | [Editable slides](slides.md) |
| Inspect an assembly | Scene JSON | [Interactive 3D](scene.md) |

## Publish a native file

Name the saved file `workflow.diagram.json` so `PublishSource` can identify it. If the name is `workflow.json`, set `source_kind="native"` explicitly. Give each review a new output directory.

## Optional tools

The basic editor needs only the installed package. Install Node.js 18+ for templates, layout, interchange and 3D compilation. Run `python -m pip install "diagramengine[slides]"` for slides or `python -m pip install "diagramengine[preview]"` and `python -m playwright install chromium` for previews.

R uses the installed Python worker for slides, source publication, visual review, raster reconstruction and the source imports listed in the [R reference](r.md). Set `DIAGRAMENGINE_PYTHON` to the executable inside that environment. Install the matching source extra for [specialized inputs](extras.md). The reader embeds diagram data. Share it only with people who can see that data.

## Troubleshooting

- **Duplicate identity** — give each node a distinct ID. Labels may repeat.
- **Missing node** — use the exact ID and type from the nodes list.
- **Empty canvas** — use Fit, then check the selected page and any collapsed groups.
- **Missing module** — check the interpreter selected by `DIAGRAMENGINE_PYTHON` and install extras with that executable.
""")
        import inspect
        import diagramengine as de
        exports = sorted(re.findall(r"^export\((\w+)\)", (ROOT/"NAMESPACE").read_text(), re.M))
        if set(exports) != set(de.__all__):
            raise ValueError("Installed API differs from R exports")
        worker = set(re.findall(r"^(\w+) <- function", (ROOT/"R/worker.R").read_text(), re.M))
        for lang, label in (("python","Python"),("r","R")):
            ref = f"# {label} reference\n\n{len(exports)} public operations and constructors. Use `Discover()` to inspect your installation.\n\n"
            if lang == "r":
                ref += "The following operations call the installed Python worker. " + ", ".join(sorted(worker)) + ". See [installation](guide.md#optional-tools).\n\n"
            for name in exports:
                operation = getattr(de, name)
                signature = (name + str(inspect.signature(operation))) if lang=="python" else r_signatures[name]
                doc = (inspect.getdoc(operation) or "").split("\n")[0]
                if doc.startswith(name + "(") or "<" in doc:
                    doc = ""
                ref += f"## {name}\n\n{doc if lang=='python' else ''}\n\n```{lang}\n{signature}\n```\n\n"
            save(lang, ref)
        save("extras", """# Match the input to the installation

For PDF support run `python -m pip install "diagramengine[pdf]"`. R callers install it in the worker environment.

| Operation | Extra |
| --- | --- |
| ImportPDFNavigation | pdf |
| ImportJavaScriptSource | javascript-source |
| ImportPythonProject | python-project |
| ImportKubernetes | kubernetes |
| ImportCompose | compose |
| ImportGitHubWorkflow | workflows |
| ReconstructRaster | reconstruction |
| RenderPreview, ComparePreviews, ExploreLayouts | preview |
| Export to PowerPoint | slides |
| Prepared tables | tables |
""")
        save("changes", (ROOT/"CHANGELOG.md").read_text("utf8"))
        shutil.copytree(ROOT/"docs/images/atlas",docs/"images")
        index = "# Atlas\n\nExplore 25 interactive diagrams. Open a card to inspect the underlying records and run the R or Python code. Examples use illustrative data.\n\n<input type=\"search\" id=\"atlas-query\" placeholder=\"Find a diagram or topic\" aria-label=\"Search the Atlas\"><output id=\"atlas-count\" aria-live=\"polite\"></output>\n\n"
        group = ""
        for part in re.split(r"(?m)(?=^## )", (ROOT/"docs/GALLERY.md").read_text("utf8"))[1:]:
            group = part.splitlines()[0]
            index += group + '\n\n<div class="tiles" markdown="1">\n\n'
            for card in part.split("### ")[1:]:
                title = card.splitlines()[0]
                key = re.search(r"atlas/([\w-]+).png",card)[1]
                script = re.search(r"examples/([\w-]+).py",card)[1]
                view = key if script.startswith("scene3d-") else key+"-reader"
                index += f'[![{title}](images/{key}.png) **{title}**]({key}.md)\n\n'
                body = card[len(title):].split(")\n\n",1)[1].replace("../examples/","")
                save(key, "# "+title+"\n\n"+frame(view,title)+"\n\n"+inspect_model(docs,work,key,script.startswith("scene3d-"))+"\n\n## Recreate it\n\nRun from the checkout with Node.js 18+ and DiagramEngine installed. Download the source or use the copy in `examples/`.\n\n"+body+"\n[Back to the gallery](gallery.md)")
            index += "</div>\n\n"
        gallery = index + "## Eight live starters\n\nUse the full-screen link to inspect a dense example.\n\n"

        source = (ROOT / "docs/PROFESSIONAL-GALLERY.md").read_text("utf8")
        for key, title, prompt in re.findall(r'<a id="([\w-]+)"></a>\s+## ([^\n]+)\s+([^\n]+)', source):
            gallery += f"## {title}\n\n{prompt}\n\n{frame(key+'-reader', title)}\n\n"
        save("gallery", gallery)
        scene = (ROOT / "docs/SCENE3D.md").read_text("utf8")
        save("scene", scene.replace("../scene3d.schema.json", "scene3d.schema.json").replace(
            "# Scene3D\n", "# Scene3D\n\n" + frame("engine", "V8 assembly") +
            "\n\n[Python source](scene3d-ls1.py) · [R source](scene3d-ls1.R) · [Editable scene](live/engine.scene3d.json)\n"))
        for key, name in (("api", "API"), ("slides", "SLIDES"), ("reader", "READER-MODE")):
            text = (ROOT / ("docs/" + name + ".md")).read_text("utf8")
            def local(match):
                stem = match[2].split("#")[0]
                if stem in ("SCENE3D.md", "READER-MODE.md"):
                    return "[" + match[1] + "](" + ("scene" if stem == "SCENE3D.md" else "reader") + ".md)"
                return match[1]
            save(key, re.sub(r"\[([^\]]+)\]\(([^)]+)\)", local, text))
        save("license", """# License

DiagramEngine is distributed under the [Apache License 2.0](LICENSE).
Read the [attribution notice](NOTICE) and [bundled licenses](THIRD-PARTY-NOTICES.txt).
""")
        (docs / "style.css").write_text(".md-grid{max-width:76rem}.md-main__inner{margin-top:.6rem}.md-typeset h1{margin-bottom:.3em}.md-typeset iframe{display:block}.md-typeset iframe{background:#f3f6fa;border-radius:10px}.md-typeset h1{font-weight:700;color:var(--md-default-fg-color)}", encoding="utf8")
        with (docs/"style.css").open("a") as css:
            css.write("""
.lead{font-size:clamp(1.6rem,4vw,2.6rem);font-weight:800;letter-spacing:-.045em;line-height:1.08;text-wrap:balance}
.md-header,.md-tabs{background:#071a32}
.md-typeset h1{letter-spacing:-.04em}
.tiles{display:grid;gap:.9rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))}
.tiles p{margin:0;border:1px solid #8496b44d;border-radius:.65rem;overflow:hidden}
.tiles a,.tiles strong{display:block}.tiles strong{padding:.4rem .7rem .75rem}
.tiles img{width:100%;aspect-ratio:2.3;object-fit:contain;background:#101d2e}
.de-search{position:relative;font-size:.72rem;margin-right:.45rem}
.de-search input{width:min(30vw,13rem);color:white;background:#ffffff1f;padding:.38rem .5rem;border-radius:.3rem}
.de-search input::placeholder{color:#e5eef7}
.de-search div{position:absolute;right:0;top:110%;width:min(70vw,20rem);max-height:60vh;overflow:auto;background:var(--md-default-bg-color);color:var(--md-default-fg-color);box-shadow:0 6px 25px #071a3240;padding:.5rem}
.de-search a{padding:.4rem;display:block;overflow-wrap:anywhere}
.de-search a:hover,.de-search a:focus{background:#098f8725}
.tiles p:hover{border-color:#098f87}
.md-typeset iframe{box-shadow:0 8px 32px #112a450f}
.md-typeset pre>code{white-space:pre-wrap;overflow-wrap:anywhere}
""")
        with (docs/"style.css").open("a", encoding="utf8") as css:
            css.write((ROOT/"tools/site.css").read_text("utf8"))
        (docs/"find.js").touch()
        def nav(item):
            return item+".md" if isinstance(item,str) else [{k:nav(v) for k,v in d.items()} for d in item]
        config = {"site_name": "DiagramEngine", "repo_url":"https://github.com/AdrianAntico/DiagramEngine", "edit_uri":"", "site_dir": str(dest), "use_directory_urls": False,
                  "theme": {"name": "material", "font": False, "features": ["navigation.tabs", "navigation.top", "content.code.copy"],
                            "palette": [{"scheme":"default","primary":"custom","accent":"teal","toggle":{"icon":"material/weather-night","name":"Dark mode"}},{"scheme":"slate","primary":"custom","accent":"teal","toggle":{"icon":"material/weather-sunny","name":"Light mode"}}]},
                  "nav": [{label: nav(key)} for label, key in PAGES.items()],
                  "extra_css": ["style.css", "code.css"], "plugins": [], "extra_javascript": ["find.js"], "markdown_extensions": ["attr_list","tables","md_in_html",{"pymdownx.highlight":{"use_pygments":False}},"pymdownx.superfences",{"pymdownx.tabbed":{"alternate_style":True}}]}
        shutil.copy(ROOT / "tools/code.css", docs / "code.css")
        config["theme"]["palette"].reverse()
        (base / "mkdocs.yml").write_text(json.dumps(config), encoding="utf8")
        subprocess.run([sys.executable, "-m", "mkdocs", "build", "--strict"], cwd=base, check=True)

        from code_display import render
        render(dest)
        from doc_tables import render_tables
        render_tables(dest)

        # Index the final heading IDs so local files and the hosted site use identical links.
        from bs4 import BeautifulSoup
        entries = []
        for page in sorted(dest.glob("*.html")):
            if page.name == "404.html":
                continue
            article = BeautifulSoup(page.read_text("utf8"), "html.parser").select_one("article")
            if not article or not article.h1:
                continue
            title = article.h1.get_text(strip=True)
            for h in article.select("h1, h2[id], h3[id]"):
                label = title if h.name == "h1" else h.get_text(strip=True) + " · " + title
                entries.append([label, page.name + ("#" + h["id"] if h.get("id") else "")])
        (dest/"find.js").write_text("(() => {const entries = " + json.dumps(entries) + """;
const box = document.createElement("div");
box.className = "de-search";
box.innerHTML = '<input type="search" placeholder="Find a topic" aria-label="Search topics and API"><div hidden></div>';
document.querySelector(".md-header__inner .md-header__title").after(box);
const [field, results] = box.children;
function search() {
  const query = field.value.trim().toLowerCase();
  results.hidden = !query;
  results.replaceChildren();
  if (!query) return;
  const matches = entries.filter(([name]) => name.toLowerCase().includes(query));
  matches.sort(([a],[b]) => a.toLowerCase().indexOf(query) - b.toLowerCase().indexOf(query));
  for (const [label, href] of matches) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = label;
    link.onclick = () => {results.hidden = true};
    results.append(link);
  }
  if (!matches.length) results.textContent = "No matching topics";
}
field.oninput = field.onfocus = search;
field.onkeydown = event => {
  if (event.key === "Enter") results.firstChild?.click?.();
};
box.onkeydown = event => {
  if (event.key === "Escape") {field.focus(); results.hidden = true}
};
box.onfocusout = event => {if (!box.contains(event.relatedTarget)) results.hidden = true};
})();""" + (ROOT/"tools/site.js").read_text("utf8"),encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output.resolve())
