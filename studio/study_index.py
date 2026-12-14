"""Offline region index. Model text is escaped and never interpreted as a command."""
import base64
from html import escape


def write_index(folder, regions, objects=None):
    image = base64.b64encode((folder / "refined.png").read_bytes()).decode()
    links, entries = [], []
    for r in regions:
        i = r["region"]
        name = escape(r["suggested_name"] or f"Region {i}")
        ids = r["paths"]
        links.append(f'<a href="#area-{i}" aria-label="Region {i}"><span>{i}</span></a>')
        tag = " · extra detail" if r["extra_detail"] else ""
        items = "".join(f"<code>{escape(path)}</code> " for path in ids)
        entries.append(f'<section id="area-{i}"><b>{i}. {name}</b> · {len(ids)} paths{tag}<p>{items}</p></section>')
    page = """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Studio · Find a path</title><style>
body{background:#091321;color:#e7efff;font:16px/1.5 system-ui;margin:3% auto;width:94%;max-width:1200px}
main{display:grid;grid-template-columns:1fr 1fr;gap:18px}aside{align-self:start;position:sticky;top:12px}
figure{position:relative;margin:0}img{display:block;width:100%}nav{position:absolute;inset:0;display:grid;grid-template-columns:repeat(3,1fr)}
a{color:white;text-decoration:none;border:1px solid #ffffff55;padding:6px}a:hover,a:focus{background:#63f0da44}
span{padding:1px 6px;background:#061020cf;border-radius:4px}section{padding:12px;background:#112238;margin-bottom:8px}
b{color:#77efd5}section:target{outline:2px solid #77efd5}code{display:inline-block;background:#041226;padding:4px;margin:3px;user-select:all}
@media(max-width:740px){main{display:block}aside{position:static}}</style>
<h1>Find an editable path</h1><main><aside><figure><img alt="Corrected drawing" src="data:image/png;base64,"""
    page += image+'"><nav>'+"".join(links)+'</nav></figure>'
    page += """<p>Select a region and copy a path ID to locate it in Studio. Names are unverified suggestions.
    A path collects contours of one color. It may cover parts of several objects.</p></aside><div>"""
    if objects is not None:
        page += '<section><b>Recognized objects</b><p>Find the group ID to move all its paths together. Verify labels and connections against the original.</p>'
        for part in objects["parts"]:
            count = len(part["children"])
            page += f'<div><code>{escape(part["id"])}</code> '+(f'{count} paths' if count else 'junction')+'</div>'
        for word in objects["words"]:
            page += f'<div><code>{escape(word["id"])}</code> {escape(word["label"])}</div>'
        for edge in objects["links"]:
            symbol = '&rarr;' if edge.get('direction')=='directed' else '&mdash;'
            page += f'<div><code>{escape(edge["id"])}</code> {escape(edge["source"])} {symbol} {escape(edge["target"])}</div>'
        page += '</section>'
    (folder/"index.html").write_text(page+"".join(entries)+"</div></main>", encoding="utf8")
