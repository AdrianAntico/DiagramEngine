"""Run the installed DiagramEngine R regressions and their maintained fixture producers."""
import argparse
from collections import Counter
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
TESTS = ROOT / "tests"

# A producer may also assert Python behavior before writing a cross-host witness.
SELF_PREPARED = {
    "first_diagram", "analytical_composition", "authoring2", "bpmn_timer", "bpmn_trace", "codegen3", "codegen8",
    "dependencies", "design-system", "export4", "multiscale", "named_components", "native",
    "performance_pptx", "ports7", "radial_layout", "reader51", "retained8",
    "revisions", "routes5", "routes51", "serialization6", "source-hierarchy", "typography-system", "waypoints",
}
DIRECT_ARGUMENT = {
    "a11y_ports_fixture", "bounded_alignment", "deployment_stencils", "flowchart_stencils",
    "lane_compaction", "process_excellence8", "process_insert", "process_professional9",
    "process_professional10", "product_completion11", "regional_layout", "resize_room",
    "section_completion11", "sections_professional10", "pptx_perpendicular_ports", "quiet_ports_fixture",
}
SAME_NAME_PRODUCER = {
    "bounded_alignment", "branch_batch_fixture", "caption_footprint_fixture",
    "compound_arrangement_fixture", "compound_transfer", "contained_labels_fixture",
    "cross_branch_fixture", "deployment_stencils", "flowchart_stencils", "multi_drag_fixture",
    "multiple_replacements_fixture", "nonadjacent_fixture", "process_excellence8",
    "process_professional9", "process_professional10", "product_completion11",
    "professional_editor_fixture", "publication_typed_compartments_fixture", "quiet_ports_fixture",
    "regional_layout", "resize_room", "section_completion11",
    "section_routes", "sections_professional10", "stencil_coverage_fixture",
    "scene3d",
}
SPECIAL_PRODUCERS = {
    "content6": ROOT / "tools" / "prepare_qualification6.py",
    "layout6": ROOT / "tools" / "prepare_qualification6.py",
}
FROZEN_INPUTS = {
    "bounded_alignment": ("alignment.json",),
    "lane_compaction": ("compact-before.json", "compact-after.json"),
}
SLIDE_FILES = {"pptx_compartments", "pptx_picture_fit", "pptx_rectangle_ports"}
SLIDES = TESTS / "slides_conformance.py"


def run(command, cwd, env, log, timeout):
    start = time.monotonic()
    with log.open("wb") as stream:
        try:
            code = subprocess.run(command, cwd=cwd, env=env, stdout=stream,
                                  stderr=subprocess.STDOUT, timeout=timeout).returncode
        except subprocess.TimeoutExpired:
            stream.write(b"\nTest command timed out.\n")
            code = 124
    return {"command": [str(part) for part in command], "log": log.name,
            "exit_code": code, "seconds": round(time.monotonic() - start, 3)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--r-library", type=Path, required=True)
    parser.add_argument("--python-library", type=Path,
                        help="Installed wheel target, if outside the active Python environment")
    parser.add_argument("--rscript", default=shutil.which("Rscript"))
    parser.add_argument("--timeout", type=int, default=300)
    args = parser.parse_args()
    out = args.out.resolve()
    if ROOT in (out, *out.parents) or (out.exists() and any(out.iterdir())):
        parser.error("--out must be an empty directory outside the source checkout")
    if not args.rscript or not shutil.which(args.rscript):
        parser.error("Rscript is unavailable; supply its path with --rscript")
    rscript = Path(shutil.which(args.rscript)).resolve()
    if not shutil.which("node"):
        parser.error("Node.js is required by the installed layout and interchange kernel")
    env = os.environ.copy()
    env["PATH"] = str(rscript.parent) + os.pathsep + env["PATH"]
    rlib = str(args.r_library.resolve())
    env["R_LIBS"] = os.pathsep.join(filter(None, (rlib, env.get("R_LIBS"))))
    env["DIAGRAMENGINE_R_LIBRARY"] = rlib
    env["DIAGRAMENGINE_PYTHON"] = sys.executable
    if args.python_library:
        env["PYTHONPATH"] = str(args.python_library.resolve())
    drivers = {path.stem: path for path in TESTS.glob("*.R")}
    known = SELF_PREPARED | DIRECT_ARGUMENT | SAME_NAME_PRODUCER | SPECIAL_PRODUCERS.keys() | SLIDE_FILES | {
        "publication_origin", "render_wire_2d", "shape_discovery_fixture",
        "slides_conformance", "test_appearance_records", "test_editor_only_update",
    }
    if set(drivers) != known:
        parser.error(f"unclassified or missing R drivers: {sorted(set(drivers) ^ known)}")
    out.mkdir(parents=True, exist_ok=True)
    checks = [
        ([sys.executable, "-c", "import diagramengine; from importlib.metadata import version; print(diagramengine.__file__, version('diagramengine'))"], "python"),
        ([rscript, "--vanilla", "-e", "library(DiagramEngine); library(zip); cat(find.package('DiagramEngine'))"], "r"),
    ]
    for command, name in checks:
        result = run(command, out, env, out / f"preflight-{name}.log", args.timeout)
        if result["exit_code"]:
            parser.error(f"installed {name} preflight failed; see {out / result['log']}")
    results = []
    for name, script in sorted(drivers.items()):
        case = out / name
        case.mkdir()
        case_env = {**env, "DIAGRAMENGINE_EVIDENCE": str(case),
                    "DIAGRAMENGINE_SLIDES_EVIDENCE": str(case)}
        case_env.pop("DIAGRAMENGINE_PROBE_NAME", None)
        for filename in FROZEN_INPUTS.get(name, ()):
            shutil.copyfile(TESTS / "fixtures" / filename, case / filename)
        if name == 'product_completion11':
            (case / 'gallery').mkdir()
        producer = SPECIAL_PRODUCERS.get(name)
        if producer is None and name in SAME_NAME_PRODUCER:
            producer = script.with_suffix(".py")
        steps = []
        if producer:
            producer_args = ([case] if name in DIRECT_ARGUMENT or name in {"content6", "layout6"}
                             else ["candidate"] if name == "compound_arrangement_fixture" else [])
            if name == "publication_typed_compartments_fixture":
                producer_args = [case / "python"]
            steps.append(run([sys.executable, producer, *producer_args], case, case_env,
                             case / "fixture.log", args.timeout))
        if not steps or steps[-1]["exit_code"] == 0:
            r_args = [case] if name in DIRECT_ARGUMENT else []
            if name in SLIDE_FILES:
                r_args = [case / (name + ".pptx")]
                if name == "pptx_picture_fit":
                    r_args.append(TESTS / "fixtures" / "picture-fit")
            if name == "publication_typed_compartments_fixture":
                r_args = [case / "python", case / "r"]
            command = ([sys.executable, SLIDES, "-v", "SlideContract.test_r_parity"]
                       if name == "slides_conformance" else
                       [rscript, "--vanilla", script, *r_args])
            steps.append(run(command, case, case_env, case / "test.log", args.timeout))
        status = "pass" if steps[-1]["exit_code"] == 0 else "fail"
        category = ("browser_fixture" if name.endswith("_fixture") else
                    "unit" if name in SELF_PREPARED else "integration")
        results.append({"name": name, "category": category, "status": status, "steps": steps})
        print(f"{status.upper()} {category} {name}", flush=True)
    external = out / "libreoffice"
    external.mkdir()
    external_env = {**env, "DIAGRAMENGINE_SLIDES_EVIDENCE": str(external)}
    result = run([sys.executable, SLIDES, "-v", "SlideContract.test_libreoffice_round_trip_and_edit"],
                 external, external_env, external / "test.log", args.timeout)
    log = (external / result["log"]).read_text(encoding="utf-8", errors="replace")
    status = ("fail" if result["exit_code"] else
              "unavailable" if "skipped 'LibreOffice is not installed'" in log else
              "skip" if "OK (skipped=1)" in log else "pass")
    results.append({"name": "libreoffice", "category": "external_application", "status": status,
                    "steps": [result]})
    counts = dict(Counter(case["status"] for case in results))
    summary = {"counts": counts, "results": results,
               "browser_interactions": "Separate browser drivers required",
               "microsoft_powerpoint": "Separate installed Office verification required"}
    (out / "summary.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(counts)
    return int("fail" in counts)


if __name__ == "__main__":
    sys.exit(main())
