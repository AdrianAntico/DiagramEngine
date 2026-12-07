"""One fresh process, one warmup, then repeated public saves to alternating paths."""
import hashlib
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter_ns

import diagramengine as de

fixture = sys.argv[1]
doc = de.Open(fixture + ".json")
with TemporaryDirectory() as directory:
    paths = [Path(directory) / (str(i)+".json") for i in range(2)]
    de.Save(doc, paths[0])
    original = paths[0].read_bytes()
    elapsed = []
    for i in range(20):
        path = paths[i % 2]
        start = perf_counter_ns()
        de.Save(doc, path)
        elapsed.append((perf_counter_ns()-start)/1e6)
        assert path.read_bytes() == original
print(json.dumps(dict(size=fixture, version=sys.argv[2], iteration=sys.argv[3],
                      ms=elapsed, sha256=hashlib.sha256(original).hexdigest())))
