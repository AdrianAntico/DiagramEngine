"""Run outside the checkout with baseline Python & released R installed."""
import csv, hashlib, json, os, shutil, subprocess, sys, time
from pathlib import Path

baseline = os.environ.copy()
candidate = {**baseline, "PYTHONPATH": str(Path(sys.argv[2]).resolve()) + os.pathsep + baseline["PYTHONPATH"]}
hashes = json.loads(Path("asset-sha256.json").read_text())
scratch = Path("saveproof-work")
scratch.mkdir(exist_ok=True)
for name in ("saveproof-before", "saveproof-after"):
    Path(name).mkdir(exist_ok=True)
with open("saveproof-exports.csv","w",newline="") as fd:
    out = csv.writer(fd)
    out.writerow(["round","version","size","state","export_ms","load_ms","declare_ms","from_import_ms","child_wall_ms","sha256"])
    for i in range(7):
        versions = ["before", "after", "r"]
        for size in (["small","dense"] if i % 2 == 0 else ["dense","small"]):
            for version in versions[i % 3:] + versions[:i % 3]:
                host = "r" if version=="r" else "python"
                cmd = [sys.argv[1],"finger-export.R"] if host=="r" else [sys.executable,"finger-export.py"]
                start = time.perf_counter()
                result = subprocess.run(cmd+[size,str(scratch)],env=candidate if version=="after" else baseline,
                    capture_output=True,text=True,check=True)
                wall_ms = (time.perf_counter()-start)*1000
                rows = list(csv.reader(result.stdout.splitlines()))
                assert [r[0] for r in rows]==["cold","warm"], rows
                for state,load,declare,elapsed,total,*_ in rows:
                    src = scratch/f"{size}-{host}-ri-{state}.html"
                    name = f"{size}-{host}-ri.html"
                    sha = hashlib.sha256(src.read_bytes()).hexdigest()
                    assert sha==hashes[name], (version,size,state,sha)
                    out.writerow([i+1,version,size,state,elapsed,load,declare,total,wall_ms,sha])
                    for label in (["before","after"] if host=="r" else [version]):
                        shutil.copyfile(src,Path("saveproof-"+label)/name)
                fd.flush()
