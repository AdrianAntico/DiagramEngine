"""Compile documentation tables with the installed TableEngine public API."""
from pathlib import Path
import json
import re
import shutil

from bs4 import BeautifulSoup
import tableengine as te


TABLE = re.compile(r"<table\b[^>]*>.*?</table>", re.S)
HERE = Path(__file__).parent


def fragment(source, name, shortcut=False):
    dom = BeautifulSoup(source, "html.parser")
    headers = [cell.get_text(strip=True) for cell in dom.select("th")]
    if shortcut:
        headers = ["Action", "Controls"]
    rows = [[cell.get_text(" ", strip=True) for cell in row.select("td")]
            for row in dom.select("tr") if row.find("td")]
    if not headers or any(len(row) != len(headers) for row in rows):
        raise ValueError(f"Nonrectangular table {name}: {headers}")
    keys = [f"field{i}" for i in range(len(headers))]
    frame = {key: [row[i] for row in rows] for i, key in enumerate(keys)}
    formatting = {}
    numeric = headers[1:] == ["Seconds", "File, MB"]
    if numeric:
        frame = {key: list(map(int if i == 0 else float, values))
                 for i, (key, values) in enumerate(frame.items())}
        formatting = dict(grouping=False, digits=[0, 2, 2])
    tools = len(rows) > 10 and not dom.caption and not shortcut and not dom.img
    table = te.Table(
        frame, theme="studio", density="compact",
        ColumnStyleParams=te.ColumnStyleParams(column=keys, header=headers, **formatting),
        InteractionParams=te.InteractionParams(
            filtering=False, search=tools, copy=tools, export=tools,
            columnVisibility=tools, reordering=False, visibleRows=100 if len(rows) <= 100 else "auto"
        ),
    )
    markup = te.Render(table, id=name, embed=True)
    # Share the vendor stylesheet and scripts across every table on the page.
    body = markup[markup.index("<section"):markup.rindex("<script>")]
    payload = json.loads(body.split('type="application/json"')[1].split(">", 1)[1].split("</script>")[0])
    if ([c["header"] for c in payload["columns"]] != headers or
            payload["count"] != len(rows) or
            any(payload["text"][key] != [row[i] for row in rows] for i, key in enumerate(keys))):
        raise ValueError(f"TableEngine changed a documentation value in {name}")
    title = f'<div class="dt-caption">{dom.caption.decode_contents()}</div>' if dom.caption else ""
    return (f'<div class="doc-grid" data-grid="{name}" data-tools="{int(tools)}">'
            f'<div class="dt-source">{source}</div><div class="dt-view" hidden>{title}{body}</div></div>')


def render_tables(site):
    vendor = te.grid_assets()
    out = site / "doc-tables"
    out.mkdir(exist_ok=True)
    for kind, filename in (("boot", "grid.js"), ("script", "community.js"), ("style", "grid.css")):
        shutil.copyfile(vendor[kind], out / filename)
    for name in ("tables.js", "tables.css"):
        shutil.copyfile(HERE / name, out / name)
    total = 0
    for page in site.rglob("*.html"):
        relative = page.relative_to(site)
        if relative.parts[0] == "live":
            continue
        source = page.read_text("utf8")
        if "<table" not in source:
            continue
        ids = iter(range(1, 10000))
        source, count = TABLE.subn(lambda m: fragment(m[0], f"doc-table-{next(ids)}"), source)
        if count:
            prefix = "../" * (len(relative.parts) - 1)
            page.write_text(inject(source, prefix), "utf8")
            total += count
    # These are documentation copies of the interactive 3D scenes.
    # The inspector supplies its current values after a part is selected.
    for scene in (site / "live").glob("*.html"):
        page = scene.read_text("utf8")
        if 'id="de-scene3d-spec"' not in page:
            continue
        page, count = TABLE.subn(
            lambda m: fragment(m[0], "shortcuts", True) if "<kbd>" in m[0] else m[0], page)
        if count != 2:
            raise ValueError(f"Inspect the viewer tables in {scene}")
        facts = fragment("<table><tr><th>Property</th><th>Value</th></tr></table>", "properties")
        page = page.replace("</body>", '<template id="part-grid">' + facts + "</template></body>")
        scene.write_text(inject(page, "../"), "utf8")
        total += count
    if total < 73:
        raise ValueError(f"Lost documentation tables: {total}")
    print(f"Verified {total} TableEngine grids and their source cells")


def inject(source, prefix):
    root = prefix + "doc-tables/"
    tags = "".join(f'<link rel="stylesheet" href="{root}{f}">' for f in ("grid.css", "tables.css"))
    tags += "".join(f'<script defer src="{root}{f}"></script>' for f in ("community.js", "grid.js", "tables.js"))
    return source.replace("</head>", tags + "</head>", 1)
