"""Prepare a reader handoff and editable Office slides from an existing board."""
from pathlib import Path
import json
import sys

import diagramengine as de

root = Path(sys.argv[1])
value = de.Open(root / "composition.json")
handoff = de.PreparePublication(value, root, files=["plot.json", "table.json", "notes.json"],
                                evidence={"table": ["stage-observations"]})
(root / "handoff.json").write_text(json.dumps(handoff, indent=2), encoding="utf-8")
de.ExportCompositionSlides(value, root / "analytical.pptx", [
    de.ChartSlideParams("plot", ["ingest", "validate", "publish"],
                        [de.ChartSeries("records", [120, 104, 96])],
                        category_title="Stage", value_title="Records"),
    de.TableSlideParams("table", ["Stage", "Records", "Exact score"], [
        ["ingest", "120", "1.0000000000000002"],
        ["validate", "104", "-0.0"], ["publish", "96", "0.8125"],
    ]),
    de.TextSlideParams("notes", ["Supplied observations", "Counts and scores describe distinct fields."],
                       bold_first=True),
])
