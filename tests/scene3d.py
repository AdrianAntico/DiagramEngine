"""Python scene3d checks used by pytest and by tools/run_r_regressions.py.

The R driver tests/scene3d.R repeats the cross-host Save comparison itself.
execute_doc_snippets runs every Python and R fence in docs/SCENE3D.md.
"""
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from diagramengine import Export, Open, Save, Scene3D, Scene3DBox, Scene3DPart, ValidateScene3D

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests" / "fixtures" / "scene3d"
EXAMPLES = ("fourbar", "single", "ls1")


def example_path(name, language):
    return ROOT / "examples" / f"scene3d-{name}.{language}"


def fixture_path(name):
    return FIXTURES / f"{name}.scene3d.json"


def python_save(name, dest):
    subprocess.run([sys.executable, str(example_path(name, "py")), str(dest)], check=True)


def rscript():
    chosen = os.environ.get("DIAGRAMENGINE_RSCRIPT")
    if chosen:
        return chosen
    found = shutil.which("Rscript")
    if found:
        return found
    raise AssertionError("Rscript was not found. Set DIAGRAMENGINE_RSCRIPT.")


def r_save(name, dest):
    subprocess.run([rscript(), "--vanilla", str(example_path(name, "R")), str(dest)], check=True)


def python_matches_fixtures(dest_dir):
    for name in EXAMPLES:
        dest = Path(dest_dir) / f"{name}.scene3d.json"
        python_save(name, dest)
        if dest.read_bytes() != fixture_path(name).read_bytes():
            raise AssertionError(f"Python Save of scene3d-{name} is not the committed fixture")


def r_and_python_match_fixtures(dest_dir):
    dest_dir = Path(dest_dir)
    for name in EXAMPLES:
        py = dest_dir / f"{name}-py.scene3d.json"
        rs = dest_dir / f"{name}-r.scene3d.json"
        python_save(name, py)
        r_save(name, rs)
        fixture = fixture_path(name).read_bytes()
        if py.read_bytes() != fixture or rs.read_bytes() != fixture:
            raise AssertionError(f"R and Python Save of scene3d-{name} are not byte-identical to the fixture")


def open_save_roundtrip(dest):
    scene = Open(fixture_path("fourbar"))
    Save(scene, dest)
    if Open(dest) != scene:
        raise AssertionError("Open(Save(x)) is not structurally equal")


def m2_envelope_refused(dest_dir):
    bad = {"format": "de3d.scene3d", "version": 1}
    try:
        Open(bad)
    except ValueError as error:
        if not str(error).startswith("DIAGRAMENGINE:"):
            raise
    else:
        raise AssertionError("Open accepted the M2 envelope")
    path = Path(dest_dir) / "m2-envelope.json"
    path.write_text('{"format":"de3d.scene3d","version":1}\n', encoding="utf-8")
    try:
        Open(path)
    except ValueError as error:
        if not str(error).startswith("DIAGRAMENGINE:"):
            raise
    else:
        raise AssertionError("Open accepted an M2 envelope file")


def constructor_type_errors():
    try:
        Scene3D("no", {}, [], [], {})
    except ValueError as error:
        if "meta must be Scene3DMetaParams" not in str(error):
            raise
    else:
        raise AssertionError("Scene3D accepted a non-meta value")
    try:
        Scene3DBox([0, 0, 0], [1, 1, 1], transform="no")
    except ValueError as error:
        if "transform must be Scene3DTransformParams" not in str(error):
            raise
    else:
        raise AssertionError("Scene3DBox accepted a bad transform")
    try:
        Scene3DPart("p", "P", "parent", "mat", [1])
    except ValueError as error:
        if "geometry must be a Scene3D primitive" not in str(error):
            raise
    else:
        raise AssertionError("Scene3DPart accepted a non-primitive")


def validate_empty():
    result = ValidateScene3D({})
    if result.get("ok") is not False:
        raise AssertionError(f"empty scene validated: {result!r}")
    code = result["errors"][0]["code"]
    if not isinstance(code, str) or not code:
        raise AssertionError(f"ValidateScene3D error code missing: {result!r}")
    return code


def export_invalid_writes_nothing(dest):
    scene = Open(fixture_path("single"))
    del scene["parts"][0]["label"]
    dest = Path(dest)
    try:
        Export(scene, dest)
    except ValueError as error:
        if not str(error).startswith("DIAGRAMENGINE:"):
            raise
    else:
        raise AssertionError("Export accepted an invalid scene")
    if dest.exists():
        raise AssertionError("Export wrote a file for an invalid scene")


def execute_doc_snippets():
    """Run every Python and R fence in docs/SCENE3D.md."""
    doc = ROOT / "docs" / "SCENE3D.md"
    if not doc.exists():
        raise AssertionError("docs/SCENE3D.md is missing")
    blocks = re.findall(r"```(python|r)\n(.*?)```", doc.read_text(encoding="utf-8"), re.S)
    if not blocks:
        raise AssertionError("docs/SCENE3D.md has no executable snippets")
    for language, source in blocks:
        if language == "python":
            subprocess.run([sys.executable, "-c", source], check=True)
        else:
            path = Path(tempfile.mkdtemp(prefix="scene3d-snippet-")) / "snippet.R"
            path.write_text(source, encoding="utf-8")
            subprocess.run([rscript(), "--vanilla", str(path)], check=True)


def main():
    execute_doc_snippets()
    print("PASS docs/SCENE3D.md snippets")
    with tempfile.TemporaryDirectory(prefix="scene3d-py-") as temp:
        temp = Path(temp)
        python_matches_fixtures(temp)
        print("PASS Python Save of fourbar, single and ls1 matches the fixtures")
        open_save_roundtrip(temp / "round.scene3d.json")
        print("PASS Open(Save(x)) structural equality")
        m2_envelope_refused(temp)
        print("PASS M2 envelope de3d.scene3d is refused")
        constructor_type_errors()
        print("PASS constructor type errors")
        code = validate_empty()
        print(f"PASS ValidateScene3D empty object ok=false code={code}")
        export_invalid_writes_nothing(temp / "invalid.html")
        print("PASS Export of an invalid scene raises and writes nothing")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print(f"FAIL {error}")
        sys.exit(1)
