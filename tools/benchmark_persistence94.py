"""Repeat public native persistence and HTML export on one installed build."""
import json
import statistics
import sys
import time
from hashlib import sha256
from pathlib import Path

import diagramengine as de


def trial(source, output):
    timings = {}

    def measure(name, action):
        start = time.perf_counter()
        result = action()
        timings[name] = time.perf_counter() - start
        return result

    path = output / "saved.json"
    native = measure("open", lambda: de.Open(source))
    measure("save", lambda: de.Save(native, path))
    reopened = measure("reopen", lambda: de.Open(path))
    assert reopened == native
    for node in reopened["nodes"]:
        assert node["metadata"]["zero"].hex() == "-0x0.0p+0"
        assert node["metadata"]["ulp"].hex() == "0x1.0000000000001p+0"
    first = native["nodes"][0]
    geometry = {**first["NodeParams"], "width": first["NodeParams"]["width"] + 1}
    updated = measure("target", lambda: de.Update(native, first["id"], NodeParams=de.NodeParams(**geometry)))
    assert updated["nodes"][0] == {**first, "NodeParams": geometry}
    assert updated["nodes"][1:] == native["nodes"][1:] and updated["edges"] == native["edges"]
    assert updated["nodes"][0]["metadata"]["zero"].hex() == "-0x0.0p+0"
    rendered = output / "export.html"
    measure("export", lambda: de.Export(native, rendered))
    return {
        "seconds": timings,
        "nativeBytes": path.stat().st_size,
        "nativeSHA256": sha256(path.read_bytes()).hexdigest(),
        "htmlBytes": rendered.stat().st_size,
        "exactCompanions": True,
    }


if __name__ == "__main__":
    source, output = map(Path, sys.argv[1:3])
    output.mkdir(parents=True, exist_ok=True)
    rows = [trial(source, output) for _ in range(int(sys.argv[3]))]
    medians = {key: statistics.median(r["seconds"][key] for r in rows) for key in rows[0]["seconds"]}
    (output / "RESULT.json").write_text(json.dumps({"rows": rows, "medians": medians}, indent=2) + "\n", encoding="utf8")
    print(medians)
