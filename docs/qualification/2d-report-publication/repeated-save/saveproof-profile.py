"""Count repeated calls on the second installed public dense export."""
import cProfile
import json
import pstats
import sys
from pathlib import Path

import diagramengine as de
import reportintelligence as ri

app = ri.Application("flow-review", "Follow the dependency", "Inspect the destination of a connection.")
app.set_mode("reader")
app.section("flow", "Dependencies")
app.add(ri.EngineComponent("graph", "diagram", de.Open("dense.json"), "flow", "Dependency graph", height=560))
dest = Path("saveproof-profile.html")
app.export_html(dest)
profile = cProfile.Profile()
profile.runcall(app.export_html, dest)
stats = pstats.Stats(profile)
calls = []
for (filename, line, func), (primitive, total, own, inclusive, _) in stats.stats.items():
    if any(x in filename for x in ("reportintelligence", "diagramengine")):
        calls.append(dict(module=Path(filename).parent.name+"/"+Path(filename).name, line=line,
                          function=func, calls=total, self_ms=1000*own, cumulative_ms=1000*inclusive))
out = dict(total_calls=stats.total_calls, profiled_ms=1000*stats.total_tt,
           records=sorted(calls, key=lambda r: -r["cumulative_ms"]))
Path(sys.argv[1]).write_text(json.dumps(out, indent=2)+"\n", encoding="utf8")
