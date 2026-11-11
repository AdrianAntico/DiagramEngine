"""Time native Open and Save in one authenticated installed Python process."""
from hashlib import sha256
import json
from pathlib import Path
import sys
import time

import diagramengine as de


def main():
    original, directory = map(Path, sys.argv[1:])
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / "saved.json"
    start = time.perf_counter()
    document = de.Open(original)
    opened = time.perf_counter() - start
    start = time.perf_counter()
    de.Save(document, target)
    saved = time.perf_counter() - start
    start = time.perf_counter()
    reopened = de.Open(target)
    reopen = time.perf_counter() - start
    assert reopened == document
    assert all(n["metadata"]["zero"].hex() == "-0x0.0p+0" and n["metadata"]["ulp"].hex() == "0x1.0000000000001p+0" for n in reopened["nodes"])
    report = {
        "installed": de.__file__, "nodes": len(document["nodes"]), "edges": len(document["edges"]),
        "openSeconds": opened, "saveSeconds": saved, "reopenSeconds": reopen,
        "outputBytes": target.stat().st_size, "outputSHA256": sha256(target.read_bytes()).hexdigest(),
        "exactValuesAndStructure": True,
    }
    (directory / "RESULT.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
