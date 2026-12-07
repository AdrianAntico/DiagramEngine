"""Verify the frozen publications and summarize independent runs."""
import csv, json, statistics
from collections import defaultdict
from pathlib import Path

median = statistics.median
exports = list(csv.DictReader(Path("saveproof-exports.csv").open()))
hashes = json.loads(Path("asset-sha256.json").read_text())
times = defaultdict(list)
for row in exports:
    host = "r" if row["version"] == "r" else "python"
    assert row["sha256"] == hashes[row["size"]+"-"+host+"-ri.html"]
    times[row["size"], row["state"], row["version"]].append(float(row["export_ms"]))
assert len(exports)==84 and len(times)==12 and all(len(v)==7 for v in times.values())
reader = [json.loads(line) for line in Path("saveproof-reader.jsonl").read_text().splitlines()]
assert len(reader)==32 and len({(r["iteration"],r["stage"],r["report"]) for r in reader})==32
for size in ("small","dense"):
    for host in ("r","python"):
        name = size+"-"+host+"-ri.html"
        assert (Path("saveproof-before")/name).read_bytes()==(Path("saveproof-after")/name).read_bytes()
        for v in ("before","after"):
            rows = [r["total"] for r in reader if r["stage"]=="saveproof-"+v and r["report"]==name]
            print("reader",size,host,v,median(rows))
for k, data in sorted(times.items()):
    print("export",*k,round(median(data),1),[round(min(data),1),round(max(data),1)])
