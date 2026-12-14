"""Build a local documentation site with live readers from the installed wheel."""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import json
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
PAGES = {"Home":"index", "Getting Started":"start",
         "User Guide":[{"Design and edit":"guide"},{"Reader":"reader"},{"Slides":"slides"},{"Install extras":"extras"}],
         "Gallery":"gallery","3D":"scene","API":[{"Python":"python"},{"R":"r"},{"Settings":"api"}],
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
        for page in (base / "gallery").glob("*-reader.html"):
            # Fit after the embedded canvas has a size. Only the examples
            # request this view, preserving the author's saved viewport.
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
            front = "---\nhide: [navigation, toc]\n---\n" if key in ("index", "gallery", "scene") or (docs/"images"/(key+".png")).exists() else ""
            (docs / (key + ".md")).write_text(front + text.strip() + "\n", encoding="utf8")

        def frame(key, label):
            return (f'<iframe loading="lazy" title="{label}" src="live/{key}.html" '
                    'style="width:100%;height:clamp(440px,65vh,740px);border:0"></iframe>\n\n'
                    f'[Open {label} full screen](live/{key}.html)')

        readme = (ROOT / "README.md").read_text("utf8")
        intro = readme.split("## Quick start\n")[1].split("## Gallery")[0]
        intro = re.sub(r"</?details[^>]*>", "", intro)
        intro = re.sub(r"<summary>(.*?)</summary>", r"## \1", intro)
        save("index", """# DiagramEngine

<div class="lead">Draw once. Keep every connection.</div>

Build in R or Python. Edit in your browser. Reopen the diagram in either language or share an offline reader.

[Make a diagram](start.md){ .md-button .md-button--primary }
[Browse 25 examples](gallery.md){ .md-button }
[Explore 3D](scene.md){ .md-button }

## Can the release go ahead?

Select **Run integration checks**, then **Focus selection** to trace the decision.

""" + frame("executive-process-reader", "release workflow") + """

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

## Pick the delivery format

| Task | Keep | Send |
| --- | --- | --- |
| Revise a workflow | Native JSON from Save | [Reader HTML](reader.md) |
| Present to a team | JSON and original code | [Editable slides](slides.md) |
| Inspect an assembly | Scene JSON | [Interactive 3D](scene.md) |

## Publish a native file

Name the saved file `workflow.diagram.json` so `PublishSource` can identify it. If the name is `workflow.json`, set `source_kind="native"` explicitly. Give each review a new output directory.

## Optional tools

The basic editor needs only the installed package. Install Node.js 18+ for templates, layout, interchange and 3D compilation. In the checkout run `python -m pip install ".[slides]"` for slides or `python -m pip install ".[preview]"` and `python -m playwright install chromium` for previews.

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

Install the extra from the checkout, for example `python -m pip install ".[pdf]"`. R callers install it in the worker environment.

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
        index = "# Gallery\n\nChoose a diagram to open the interactive reader and download its program. All 25 examples use illustrative data.\n\n"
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
                save(key, "# "+title+"\n\n"+frame(view,title)+"\n\n## Recreate it\n\nRun from the checkout with Node.js 18+ and DiagramEngine installed. Download the source or use the copy in `examples/`.\n\n"+body+"\n[Back to the gallery](gallery.md)")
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
        (docs/"find.js").touch()
        def nav(item):
            return item+".md" if isinstance(item,str) else [{k:nav(v) for k,v in d.items()} for d in item]
        config = {"site_name": "DiagramEngine", "site_dir": str(dest), "use_directory_urls": False,
                  "theme": {"name": "material", "font": False, "features": ["navigation.tabs", "content.code.copy"],
                            "palette": [{"scheme":"default","primary":"custom","accent":"teal","toggle":{"icon":"material/weather-night","name":"Dark mode"}},{"scheme":"slate","primary":"custom","accent":"teal","toggle":{"icon":"material/weather-sunny","name":"Light mode"}}]},
                  "nav": [{label: nav(key)} for label, key in PAGES.items()],
                  "extra_css": ["style.css"], "plugins": [], "extra_javascript": ["find.js"], "markdown_extensions": ["attr_list","tables","md_in_html","pymdownx.superfences",{"pymdownx.tabbed":{"alternate_style":True}}]}
        (base / "mkdocs.yml").write_text(json.dumps(config), encoding="utf8")
        subprocess.run([sys.executable, "-m", "mkdocs", "build", "--strict"], cwd=base, check=True)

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
})();""",encoding="utf8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output.resolve())
