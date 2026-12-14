"""Create the inspectable model and reproducible source views for the site."""
import html
import shutil
from textwrap import indent

import diagramengine as de


def table(caption, columns, records):
    esc = lambda v: html.escape(str(v))
    body = "".join("<tr>" + "".join(f"<td>{esc(v)}</td>" for v in row) + "</tr>" for row in records)
    head = "".join(f'<th scope="col">{esc(name)}</th>' for name in columns)
    return (f'<table><caption>{caption} · {len(records)}</caption>'
            f'<thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>')


def inspect_model(docs, work, key, scene):
    folder = docs / "models"
    folder.mkdir(exist_ok=True)
    if scene:
        stem = "engine" if key == "ls1" else key
        model = docs / "live" / (stem + ".scene3d.json")
    else:
        model = folder / (key + ".diagram.json")
        shutil.copy(work / model.name, model)
    data = de.Open(model)
    if scene:
        rows = table("Parts", ["ID", "Part", "Assembly", "Material"],
                     [(p["id"], p.get("label", ""), p.get("parent", ""), p.get("material", "")) for p in data["parts"]])
    else:
        labels = {n["id"]: n["label"] for n in data["nodes"]}
        rows = table("Nodes", ["ID", "Label", "Shape"],
                     [(repr(n["id"]), n["label"], n["NodeParams"]["shape"]) for n in data["nodes"]])
        rows += table("Connections", ["ID", "From", "To", "Label"],
                      [(repr(e["id"]), labels[e["source"]], labels[e["target"]], e["label"]) for e in data["edges"]])
    out = f"""## Inside the model

[Download native JSON]({model.relative_to(docs).as_posix()}) · [Open the playground](playground.md)

=== "Data"

    <div class="inventory"><input type="search" placeholder="Filter the model inventory" aria-label="Filter the model inventory"><output aria-live="polite"></output>{rows}</div>
"""
    for lang, ext in (("Python", "py"), ("R", "R")):
        if scene:
            file = docs / f"scene3d-{key}.{ext}"
            command = ("python" if ext == "py" else "Rscript") + f" {file.name} model.scene3d.json --compile"
        else:
            file = folder / f"{key}.{ext}"
            code = de.Code(data, language=lang.lower())
            file.write_text(code + f'\nExport(diagram, "{key}.html", mode="reader")\n', encoding="utf8")
            command = ("python" if ext == "py" else "Rscript") + " " + file.name
        src = indent(file.read_text("utf8").strip(), "    ")
        out += f"""
=== "{lang}"

    [Download {file.name}]({file.relative_to(docs).as_posix()}) · Run `{command}`

    ```{lang.lower()}
{src}
    ```
"""
    return out


def playground(docs, work, setup):
    page = docs / "live/playground.html"
    model = de.Open(work / "backbone.diagram.json")
    de.Export(model, page)
    content = page.read_text("utf8")
    split = content.rindex("</body>")
    page.write_text(content[:split] + setup + content[split:], encoding="utf8")
    return """# Playground

Edit the network below. Select **West fibre**, change its label to **West trunk** and choose **Apply properties**. Use **Undo** to reverse the edit or **Save** to download your diagram as JSON. Reloading starts over.

[Open full editor](live/playground.html){ .md-button .md-button--primary }
[View the original data and code](backbone.md#inside-the-model){ .md-button }

<iframe title="Editable network" src="live/playground.html" style="width:100%;height:80vh;border:0"></iframe>

## Keep your edits

Use **Open** to restore your saved JSON. To generate a reader, rename the file to `network.json` and run one of these examples in its folder.

=== "Python"

    ```python
    from diagramengine import Open, Export
    Export(Open("network.json"), "network.html", mode="reader")
    ```

=== "R"

    ```r
    library(DiagramEngine)
    Export(Open("network.json"), "network.html", mode = "reader")
    ```

## Diagram Studio for Windows

The desktop application is maintained separately. Its visual workspace, code view and split view belong to the Windows app. The browser editor above needs no desktop installation. Compiled 3D scenes are read-only. Edit their source in [Python or R](ls1.md#inside-the-model) and recompile.
"""
