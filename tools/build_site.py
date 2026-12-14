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
PAGES = {"Start": "index", "Gallery": "gallery", "Scene3D": "scene",
         "Reader": "reader", "Slides": "slides", "API": "api", "License": "license"}


def build(dest):
    if dest.exists():
        raise ValueError("Use a new output directory")
    with TemporaryDirectory() as scratch:
        base = Path(scratch)
        docs = base / "docs"
        docs.mkdir()
        live = docs / "live"
        live.mkdir()
        for name in ("professional-gallery.py", "scene3d-ls1.py"):
            shutil.copy(ROOT / "examples" / name, docs / name)
        subprocess.run([sys.executable, str(docs / "professional-gallery.py"), str(base / "gallery")],
                       check=True, cwd=base)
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
        def save(key, text):
            front = "---\nhide: [navigation, toc]\n---\n" if key in ("index", "gallery", "scene") else ""
            (docs / (key + ".md")).write_text(front + text.strip() + "\n", encoding="utf8")

        def frame(key, label):
            return (f'<iframe loading="lazy" title="{label}" src="live/{key}.html" '
                    'style="width:100%;height:clamp(440px,65vh,740px);border:0"></iframe>\n\n'
                    f'[Open {label} full screen](live/{key}.html)')

        intro = (ROOT / "README.md").read_text("utf8").split("## Quick start\n")[1]
        save("index", """# Turn a workflow into an editable diagram

Build in Python or R, edit in your browser and share an offline reader.
Select a step in the release workflow to inspect its connections.

""" + frame("executive-process-reader", "release workflow") + """

[Browse eight live examples](gallery.md){ .md-button .md-button--primary }
[Explore the V8 assembly](scene.md){ .md-button }

## Quick start
""" + intro.split("## From an edit")[0])
        gallery = "# Explore the gallery\n\nRecreate all eight examples with [Python](professional-gallery.py) or [R](professional-gallery.R). Both scripts write JSON, an editor, a reader and an editable PowerPoint deck. Install Node.js 18+ and the Python slides extra first.\n\n"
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
        config = {"site_name": "DiagramEngine", "site_dir": str(dest), "use_directory_urls": False,
                  "theme": {"name": "material", "font": False, "features": ["navigation.tabs", "content.code.copy"],
                            "palette": {"primary": "blue grey", "accent": "teal"}},
                  "nav": [{label: key + ".md"} for label, key in PAGES.items()],
                  "extra_css": ["style.css"], "plugins": [], "markdown_extensions": ["attr_list", "pymdownx.superfences"]}
        (base / "mkdocs.yml").write_text(json.dumps(config), encoding="utf8")
        subprocess.run([sys.executable, "-m", "mkdocs", "build", "--strict"], cwd=base, check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output.resolve())
