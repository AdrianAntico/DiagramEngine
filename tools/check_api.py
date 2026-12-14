"""Verify the two installed public interfaces without loading source files."""
import inspect
import json
from pathlib import Path
import subprocess
import tempfile

import diagramengine as de

with tempfile.TemporaryDirectory() as directory:
    script = Path(directory) / "exports.R"
    script.write_text("""
library(DiagramEngine)
exports <- getNamespaceExports("DiagramEngine")
stopifnot(setequal(names(Discover()), setdiff(exports, "Discover")))
params <- setNames(lapply(exports, function(n) {
  as.list(names(formals(getExportedValue("DiagramEngine",n))))
}), exports)
cat(jsonlite::toJSON(params, auto_unbox=TRUE))
""", encoding="utf8")
    r = json.loads(subprocess.check_output(["Rscript", "--vanilla", str(script)]))

assert set(de.__all__) == r.keys()
assert set(de.Discover()) == r.keys() - {"Discover"}
for name in r:
    fields = set(r[name])
    if name == "MotionExpression":
        fields.remove("...")
        fields.add("operands")
    py = {k for k, p in inspect.signature(getattr(de, name)).parameters.items()
          if p.kind != inspect.Parameter.VAR_KEYWORD}
    assert fields == py, (name, fields ^ py)
print(len(r), "matched exports,", sum(k.endswith("Params") for k in r), "shared Params constructors")
