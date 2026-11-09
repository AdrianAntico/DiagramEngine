"""Generate signatures and choices from the installed DiagramEngine package."""
from pathlib import Path
from importlib.resources import files
import json
import diagramengine as de
root=Path(__file__).resolve().parents[1]
schema=json.loads(files('diagramengine').joinpath('assets/schema.json').read_text(encoding='utf8'))
lines=['# Public API','', 'Discover returns actual installed signatures. Python imports diagramengine; R uses library(DiagramEngine). Named configuration records replace the specified complete configuration.','']
for name,signature in de.Discover().items():
    lines+=['## '+name,'','```python',name+signature,'```','']
    if name=='Export':lines+=['Host formats: JSON, HTML, editable PowerPoint (`pptx`), readable R/Python. Browser-only SVG/PNG. R PowerPoint needs optional `zip`; see [PowerPoint fidelity](POWERPOINT.md).','']
    if name in schema['params']:
        lines+=['| Field | Type | Default | Choices / bounds |','|---|---|---|---|']
        for k,v in schema['params'][name].items():
            bounds=', '.join(str(x) for x in v.get('choices',[])) or ' / '.join(str(v[t]) for t in ['min','max'] if t in v)
            lines+=['| `'+k+'` | '+v['type']+(' or null' if v.get('nullable') else '')+' | `'+str(v.get('default','required'))+'` | '+bounds+' |']
        lines+=['']
lines+=['## Return values','', 'Node and Edge return native records; *Params and Port return typed configuration records. Diagram, Open, Update and Rename return validated detached native documents. Inspect returns a detached element or {id, nodes, edges, document}. Save/Export write local files; Code returns readable source; Render/Assets return embeddable executable HTML; Discover returns public signatures.','', 'Host Update appends new node/edge identities through nodes/edges; existing identities require target. Browser Update replaces explicitly supplied arrays. Use source_id/target_id for endpoint editing. R/Python Update does not contact a live mount. See [the full contract](CONTRACT.md).','']
(root/'docs/API.md').write_text('\n'.join(lines),encoding='utf8')
