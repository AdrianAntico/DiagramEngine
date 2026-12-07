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


# Named suites share the three committed fixtures. generic and smoke load those same files.
CODE_SUITES = (
    ("ls1", "ls1"),
    ("four-bar", "fourbar"),
    ("single-cylinder", "single"),
    ("generic-ls1", "ls1"),
    ("generic-fourbar", "fourbar"),
    ("generic-single", "single"),
    ("smoke-ls1", "ls1"),
    ("smoke-fourbar", "fourbar"),
    ("smoke-single", "single"),
)


def coverage_scene():
    """One record that sets every Scene3D constructor argument, including ones the fixtures omit."""
    from diagramengine import (
        Scene3D, Scene3DArcDimension, Scene3DAssembly, Scene3DBox, Scene3DCallout, Scene3DCamera,
        Scene3DCircle, Scene3DCounterpart, Scene3DCounterpartMap, Scene3DCrankThrow, Scene3DCylinder,
        Scene3DDimension, Scene3DDrillExploded, Scene3DDrillFocus, Scene3DDrillSection, Scene3DExtrude,
        Scene3DFiring, Scene3DFitAssembly, Scene3DFitParts, Scene3DFloor, Scene3DFourBar, Scene3DGroup,
        Scene3DHullExtrude, Scene3DKinematics, Scene3DLathe, Scene3DLine, Scene3DMaterialParams,
        Scene3DMesh, Scene3DMetaParams, Scene3DPart, Scene3DPath, Scene3DPolygon, Scene3DPolyline,
        Scene3DRevolute, Scene3DRoundedBox, Scene3DSliderCrank, Scene3DSpec, Scene3DText, Scene3DTorus,
        Scene3DTransformParams, Scene3DTube, Scene3DView2D,
    )
    paint = dict(
        material="steel",
        transform=Scene3DTransformParams(translate=[1, 0, 0], rotate_deg=[0, 90, 0], scale=[1, 2, 1]),
        glow="power",
        segments=12,
    )
    geometry = [
        Scene3DBox([0, 0, 0], [1, 1, 1], **paint),
        Scene3DCylinder(2, 0, 10, [0, 0], True, **paint),
        Scene3DTube(1, 2, 0, 5, **paint),
        Scene3DRoundedBox([4, 4, 4], 0.5, [0, 0, 0], **paint),
        Scene3DTorus(8, 1, 2, **paint),
        Scene3DExtrude([[0, 0], [1, 0], [0, 1]], 0, 2, 30, **paint),
        Scene3DHullExtrude([[0, 0, 1], [0, 4, 1]], 0, 2, **paint),
        Scene3DLathe([[1, 0], [2, 3], [1, 6]], **paint),
        Scene3DCrankThrow(0, 20, 5, 10, 4, 12, 18, 0, 90, **paint),
        Scene3DMesh("parts/carb.glb", "glb", [0, 0, 0], [10, 10, 10], **paint),
    ]
    elements = [
        Scene3DPolygon([[0, 0], [1, 0], [0, 1]], node="n1", follow="box", style="hatchA"),
        Scene3DPath([[[0, 0], [2, 0], [1, 1]], [[3, 3], [4, 3], [3, 4]]], style="outline"),
        Scene3DCircle([5, 5], 1, style="thin"),
        Scene3DLine([0, 0], [1, 1], style="center"),
        Scene3DPolyline([[0, 0], [1, 2]], style="bold"),
        Scene3DGroup([Scene3DCircle([0, 0], 0.5)], style="fill"),
        Scene3DDimension([0, 0], [10, 0], "10", [5, 1], 15, style="solid"),
        Scene3DArcDimension([0, 0], 4, 0, 90, "90", [1, 1], style="moving"),
        Scene3DText([2, 2], "angle", 3, "middle", 700, 10, "angle", style="fluid"),
    ]
    return Scene3D(
        Scene3DMetaParams("coverage", "Coverage", "cm", subtitle="all fields", theme="light", description="every constructor", xray=False),
        {"steel": Scene3DMaterialParams("#9da3ab", 0.3, 40, 0.5), "cast-iron": Scene3DMaterialParams("#555555")},
        [Scene3DAssembly("root", "Root"), Scene3DAssembly("sub", "Sub", "root", True)],
        [Scene3DPart(
            "box", "Box", "sub", "steel", geometry,
            kind="sample", description="covers fields",
            specs=[Scene3DSpec("Bore", 68, "mm", "measured"), Scene3DSpec("Note", "cast")],
            explode=[1, 0, 0], explode_label="Box",
            drill_down=[
                Scene3DDrillSection("front", "Section", "cut"),
                Scene3DDrillExploded("sub", "home", "Exploded", "spread"),
                Scene3DDrillFocus("home", "Focus", "close"),
            ],
            ghost=True,
        ), Scene3DPart("rod", "Rod", "sub", "steel", [Scene3DCylinder(1, 0, 4)]),
           Scene3DPart("piston", "Piston", "sub", "steel", [Scene3DCylinder(2, 0, 3)]),
           Scene3DPart("crank", "Crank", "sub", "steel", [Scene3DBox([0, 0, 0], [1, 1, 1])]),
           Scene3DPart("coupler", "Coupler", "sub", "steel", [Scene3DBox([0, 0, 0], [1, 1, 1])]),
           Scene3DPart("rocker", "Rocker", "sub", "cast-iron", [Scene3DBox([0, 0, 0], [1, 1, 1])])],
        {"home": Scene3DCamera(az_deg=10, el_deg=20, fit="all", zoom=1.5, target=[0, 1, 2], distance=300),
         "asm": Scene3DCamera(fit=Scene3DFitAssembly("sub")),
         "picked": Scene3DCamera(fit=Scene3DFitParts(["box", "rod"]))},
        kinematics=Scene3DKinematics(
            [Scene3DRevolute("spin", ["box"], [0, 0], 2, 15, "cw"),
             Scene3DSliderCrank("slide", "spin", "rod", "piston", 20, 80, 345, 0, 5, 1),
             Scene3DFourBar("link", [[0, 0], [200, 0]], 60, 180, 140, "crank", "coupler", "rocker", 15, "ccw", -1, 3)],
            rpm=60, rate=0.5, cycle_deg=720, playing=False, rpm_range=[10, 100],
            firing=Scene3DFiring([1], True)),
        views2d=[Scene3DView2D(
            "front", "Front", [0, 0, 100, 80], elements,
            subtitle="sheet", camera="home",
            callouts=[Scene3DCallout("note", [0, 0], [5, 5], "left", ["n1"], "sub")],
            title_block=["A", "B"])],
        counterpart_map=Scene3DCounterpartMap([Scene3DCounterpart("box", "front", ["n1"], "section", "note")]),
        floor=Scene3DFloor(0, 10, True),
    )


def _r_env():
    env = os.environ.copy()
    library = env.get("DIAGRAMENGINE_R_LIBRARY")
    if library:
        env["R_LIBS"] = library + os.pathsep + env.get("R_LIBS", "")
    return env


def _run_generated(source, language, dest):
    dest = Path(dest)
    quoted = str(dest).replace("\\", "/")
    if language == "python":
        script = dest.with_suffix(".py")
        script.write_text(source + f"\nSave(scene, r'{quoted}')\n", encoding="utf-8")
        subprocess.run([sys.executable, str(script)], check=True)
    else:
        script = dest.with_suffix(".R")
        script.write_text(source + f'\nSave(scene, "{quoted}")\n', encoding="utf-8")
        subprocess.run([rscript(), "--vanilla", str(script)], check=True, env=_r_env())
    return dest.read_bytes()


def _r_code(scene_path, language, mode):
    program = Path(tempfile.mkdtemp(prefix="scene3d-code-")) / "code.R"
    scene_path = str(scene_path).replace("\\", "/")
    out = str(program.with_suffix(".txt")).replace("\\", "/")
    program.write_text(
        '.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"), .libPaths()))\n'
        "suppressPackageStartupMessages(library(DiagramEngine))\n"
        f'scene <- Open("{scene_path}")\n'
        f'cat(Code(scene, "{language}", "{mode}"), file="{out}")\n',
        encoding="utf-8")
    subprocess.run([rscript(), "--vanilla", str(program)], check=True, env=_r_env())
    return Path(out).read_text(encoding="utf-8")


def _expect_code_error(scene, fragment):
    from diagramengine import Code
    try:
        Code(scene, "python", "concise")
    except ValueError as error:
        if fragment not in str(error):
            raise AssertionError(str(error)) from error
    else:
        raise AssertionError("Code accepted " + fragment)


def code_roundtrips(dest_dir):
    """Build, Code(), run in a fresh session, Save. Bytes match within and across languages.

    The floor is 40 in R and Python: nine named suites plus the coverage scene,
    each language, each mode. The suites share three fixture files.
    """
    from diagramengine import Code, Open, Save
    dest_dir = Path(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    cache = {}
    count = 0
    for label, name in CODE_SUITES:
        fixture = fixture_path(name).read_bytes()
        scene = Open(fixture_path(name))
        for language in ("python", "r"):
            for mode in ("concise", "complete"):
                key = (name, language, mode)
                if key not in cache:
                    source = Code(scene, language, mode)
                    cache[key] = _run_generated(source, language, dest_dir / f"{name}-{language}-{mode}.json")
                if cache[key] != fixture:
                    raise AssertionError(f"{label} {language} {mode} Code round-trip is not the fixture")
                count += 1
    scene = coverage_scene()
    oracle_path = dest_dir / "coverage.scene3d.json"
    Save(scene, oracle_path)
    oracle = oracle_path.read_bytes()
    for language in ("python", "r"):
        for mode in ("concise", "complete"):
            source = Code(scene, language, mode)
            if _run_generated(source, language, dest_dir / f"coverage-{language}-{mode}.json") != oracle:
                raise AssertionError(f"coverage {language} {mode} Code round-trip is not the original Save")
            count += 1
    parity = 0
    fourbar = dest_dir / "fourbar-host.scene3d.json"
    Save(Open(fixture_path("fourbar")), fourbar)
    for language in ("python", "r"):
        for mode in ("concise", "complete"):
            python_source = Code(Open(fourbar), language, mode)
            if _r_code(fourbar, language, mode) != python_source:
                raise AssertionError(f"R and Python Code disagree for fourbar {language} {mode}")
            parity += 1
    refusal = 0
    unknown = Open(fixture_path("fourbar"))
    unknown["meta"]["not_a_field"] = "x"
    _expect_code_error(unknown, 'Code cannot express scene3d field "/meta/not_a_field"')
    refusal += 1
    schema = Open(fixture_path("fourbar"))
    schema["$schema"] = "scene3d.schema.json"
    _expect_code_error(schema, 'Code cannot express scene3d field "/$schema"')
    refusal += 1
    explicit_null = Open(fixture_path("fourbar"))
    explicit_null["meta"]["subtitle"] = None
    _expect_code_error(explicit_null, 'Code cannot express scene3d field "/meta/subtitle"')
    refusal += 1
    program = dest_dir / "refuse.R"
    target = str(fixture_path("fourbar")).replace("\\", "/")
    program.write_text(
        '.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"), .libPaths()))\n'
        "suppressPackageStartupMessages(library(DiagramEngine))\n"
        f'scene <- Open("{target}")\n'
        'scene$meta$not_a_field <- "x"\n'
        'unknown <- tryCatch(Code(scene), error=function(e) conditionMessage(e))\n'
        'scene <- Open("' + target + '")\n'
        'scene[["$schema"]] <- "scene3d.schema.json"\n'
        'schema <- tryCatch(Code(scene), error=function(e) conditionMessage(e))\n'
        'scene <- Open("' + target + '")\n'
        'scene$meta["subtitle"] <- list(NULL)\n'
        'blank <- tryCatch(Code(scene), error=function(e) conditionMessage(e))\n'
        'cat(unknown, "\\n", schema, "\\n", blank, "\\n", sep="")\n',
        encoding="utf-8")
    messages = subprocess.run([rscript(), "--vanilla", str(program)], check=True, env=_r_env(),
                              capture_output=True, text=True).stdout
    for fragment in (
        'Code cannot express scene3d field "/meta/not_a_field"',
        'Code cannot express scene3d field "/$schema"',
        'Code cannot express scene3d field "/meta/subtitle"',
    ):
        if fragment not in messages:
            raise AssertionError(messages)
        refusal += 1
    schema_check = subprocess.run(["node", str(ROOT / "tests" / "scene3d_code.mjs")], check=True,
                                  capture_output=True, text=True)
    if schema_check.stdout.strip() != "PASS scene3d Code schema fields 141":
        raise AssertionError(schema_check.stdout)
    if count != 40 or parity != 4 or refusal != 6:
        raise AssertionError(f"round_trip={count} host_parity={parity} refusal={refusal}")
    return {"round_trip": count, "host_parity": parity, "refusal": refusal, "schema_fields": 141}


def _r_export(scene_path, dest, fmt):
    program = Path(tempfile.mkdtemp(prefix="scene3d-export-")) / "export.R"
    scene_path = str(scene_path).replace("\\", "/")
    dest = str(Path(dest)).replace("\\", "/")
    program.write_text(
        '.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"), .libPaths()))\n'
        "suppressPackageStartupMessages(library(DiagramEngine))\n"
        f'scene <- Open("{scene_path}")\n'
        f'Export(scene, "{dest}", "{fmt}")\n',
        encoding="utf-8")
    subprocess.run([rscript(), "--vanilla", str(program)], check=True, env=_r_env())


def _export_bytes(path):
    return Path(path).read_bytes()


def sheet_exports(dest_dir):
    """SVG, PDF, and PowerPoint bytes match across a second export and across R and Python."""
    dest_dir = Path(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    check = subprocess.run(["node", str(ROOT / "tests" / "scene3d_sheets.mjs")], check=True,
                           capture_output=True, text=True)
    expected = (
        "PASS scene3d sheet export fixtures 3 follow 1 refusal 1\n"
        "PASS scene3d sheet hatch spacing 3"
    )
    if check.stdout.strip() != expected:
        raise AssertionError(check.stdout + check.stderr)
    coverage = dest_dir / "coverage.scene3d.json"
    Save(coverage_scene(), coverage)
    sources = [(name, fixture_path(name)) for name in EXAMPLES] + [("coverage", coverage)]
    parity = 0
    for label, source in sources:
        for fmt in ("svg", "pdf", "pptx"):
            first = dest_dir / f"{label}-py.{fmt}"
            second = dest_dir / f"{label}-py2.{fmt}"
            other = dest_dir / f"{label}-r.{fmt}"
            Export(Open(source), first, fmt)
            Export(Open(source), second, fmt)
            left = _export_bytes(first)
            if left != _export_bytes(second):
                raise AssertionError(f"{label} {fmt} Python export is not deterministic")
            magic = b"<?xml" if fmt == "svg" else b"%PDF-" if fmt == "pdf" else b"PK"
            if not left.startswith(magic):
                raise AssertionError(f"{label} {fmt} export has the wrong signature")
            _r_export(source, other, fmt)
            right = _export_bytes(other)
            if left != right:
                limit = min(len(left), len(right))
                at = next((i for i in range(limit) if left[i] != right[i]), limit)
                raise AssertionError(f"{label} {fmt} R and Python export bytes differ at {at}: {len(left)} vs {len(right)}")
            parity += 1
    from diagramengine import (
        Scene3D, Scene3DAssembly, Scene3DCamera, Scene3DCylinder, Scene3DMaterialParams,
        Scene3DMetaParams, Scene3DPart,
    )
    scene = Scene3D(
        Scene3DMetaParams("bare", "Bare", "mm"),
        {"steel": Scene3DMaterialParams("#9da3ab")},
        [Scene3DAssembly("root", "Bare")],
        [Scene3DPart("bar", "Bar", "root", "steel", [Scene3DCylinder(4, 0, 10)])],
        {"home": Scene3DCamera(35, 20)},
    )
    refused = dest_dir / "none.svg"
    try:
        Export(scene, refused, "svg")
    except ValueError as error:
        if "this scene has no views2d" not in str(error):
            raise AssertionError(str(error)) from error
    else:
        raise AssertionError("Export accepted a scene with no views2d")
    if refused.exists():
        raise AssertionError("Export wrote a file for a scene with no views2d")
    if parity != 12:
        raise AssertionError(f"sheet parity {parity}")
    return {"parity": parity, "fixtures": 3, "follow": 1, "refusal": 2}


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


def _loaded_scene(mesh, units):
    from diagramengine import (
        Scene3D, Scene3DAssembly, Scene3DCamera, Scene3DMaterialParams, Scene3DMetaParams, Scene3DPart,
    )
    return Scene3D(
        Scene3DMetaParams("cube", "Cube", units),
        {"steel": Scene3DMaterialParams("#9da3ab")},
        [Scene3DAssembly("root", "Cube")],
        [Scene3DPart("block", "Block", "root", "steel", [mesh])],
        {"home": Scene3DCamera(35, 20)},
    )


def _r_import_scene(mesh_path, units, dest):
    program = Path(tempfile.mkdtemp(prefix="scene3d-import-")) / "import.R"
    mesh_path = str(mesh_path).replace("\\", "/")
    dest = str(Path(dest)).replace("\\", "/")
    program.write_text(
        '.libPaths(c(Sys.getenv("DIAGRAMENGINE_R_LIBRARY"), .libPaths()))\n'
        "suppressPackageStartupMessages(library(DiagramEngine))\n"
        f'imported <- ImportScene3DMesh("{mesh_path}")\n'
        "scene <- Scene3D(\n"
        f'  Scene3DMetaParams("cube", "Cube", "{units}"),\n'
        '  list(steel = Scene3DMaterialParams("#9da3ab")),\n'
        '  list(Scene3DAssembly("root", "Cube")),\n'
        '  list(Scene3DPart("block", "Block", "root", "steel", list(imported$mesh))),\n'
        "  list(home = Scene3DCamera(35, 20)))\n"
        f'Save(scene, "{dest}")\n',
        encoding="utf-8")
    subprocess.run([rscript(), "--vanilla", str(program)], check=True, env=_r_env())


def mesh_imports(dest_dir):
    """Import the real STEP and glTF samples and round-trip the stored triangles."""
    from diagramengine import Code, ImportScene3DMesh, Save, ValidateScene3D
    dest_dir = Path(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    meshes = FIXTURES / "meshes"
    cube = (meshes / "cube-mm.step").as_posix()
    box = (meshes / "Box.glb").as_posix()
    gltf = (meshes / "Box.gltf").as_posix()
    binary = (meshes / "Box0.bin").as_posix()

    def same(left, right, label):
        if left != right:
            raise AssertionError(f"{label}: {left!r} != {right!r}")

    step = ImportScene3DMesh(cube)
    same(step.triangles, 12, "step triangles")
    same(step.source_unit, "mm", "step unit")
    same(step.unit_basis, "declared", "step basis")
    same(step.scale, 1, "step scale")
    same(list(step.unsupported), [], "step unsupported")
    same(list(step.mesh.bounds_min), [0, 0, 0], "step min")
    same(list(step.mesh.bounds_max), [10, 10, 10], "step max")
    scene = _loaded_scene(step.mesh, "mm")
    validation = ValidateScene3D(scene)
    if not validation["ok"] or any(item["code"] == "W_MESH_PLACEHOLDER" for item in validation["warnings"]):
        raise AssertionError(validation)
    py_path = dest_dir / "cube-mm.scene3d.json"
    Save(scene, py_path)
    oracle = py_path.read_bytes()
    for language in ("python", "r"):
        for mode in ("concise", "complete"):
            source = Code(scene, language, mode)
            if "Scene3DMeshGeometry" not in source:
                raise AssertionError(source[:500])
            if _run_generated(source, language, dest_dir / f"cube-{language}-{mode}.json") != oracle:
                raise AssertionError(f"loaded mesh {language} {mode} Code round-trip differs")
    r_path = dest_dir / "cube-mm-r.scene3d.json"
    _r_import_scene(cube, "mm", r_path)
    if r_path.read_bytes() != oracle:
        raise AssertionError("R and Python Save of the imported STEP mesh differ")
    scaled = ImportScene3DMesh(cube, scale=2)
    same(list(scaled.mesh.bounds_max), [20, 20, 20], "scaled max")
    mirrored = ImportScene3DMesh(cube, scale=-1)
    same(list(mirrored.mesh.bounds_min), [-10, -10, -10], "mirror min")
    same(list(mirrored.mesh.bounds_max), [0, 0, 0], "mirror max")
    glb = ImportScene3DMesh(box)
    same(glb.triangles, 12, "glb triangles")
    same(glb.source_unit, "m", "glb unit")
    same(glb.unit_basis, "gltf convention", "glb basis")
    same(list(glb.unsupported), ["materials"], "glb unsupported")
    same(list(glb.mesh.bounds_min), [-0.5, -0.5, -0.5], "glb min")
    same(list(glb.mesh.bounds_max), [0.5, 0.5, 0.5], "glb max")
    same(list(glb.mesh.geometry.positions[:3]), [-0.5, 0.5, 0.5], "glb first")
    external = ImportScene3DMesh(gltf, buffers={"Box0.bin": binary})
    same(external.triangles, 12, "gltf triangles")
    same(list(external.mesh.geometry.positions[:3]), [-0.5, 0.5, 0.5], "gltf first")
    same(list(external.unsupported), ["materials"], "gltf unsupported")
    same(ImportScene3DMesh(cube).triangles, 12, "inferred step")
    try:
        ImportScene3DMesh(cube + ".txt")
    except ValueError as error:
        if "format is required" not in str(error):
            raise AssertionError(str(error)) from error
    else:
        raise AssertionError("a path without a mesh suffix was accepted")
    box_py = dest_dir / "box.scene3d.json"
    Save(_loaded_scene(glb.mesh, "m"), box_py)
    box_r = dest_dir / "box-r.scene3d.json"
    _r_import_scene(box, "m", box_r)
    if box_py.read_bytes() != box_r.read_bytes():
        raise AssertionError("R and Python Save of the imported GLB differ")
    return {"step_triangles": 12, "glb_triangles": 12, "gltf_triangles": 12}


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
        counts = code_roundtrips(temp / "code")
        print("PASS scene3d Code round-trip", counts["round_trip"],
              "host_parity", counts["host_parity"], "refusal", counts["refusal"],
              "schema_fields", counts["schema_fields"])
        imported = mesh_imports(temp / "import")
        print("PASS scene3d mesh import", imported["step_triangles"],
              "glb", imported["glb_triangles"], "gltf", imported["gltf_triangles"])
        sheets = sheet_exports(temp / "sheets")
        print("PASS scene3d sheet export parity", sheets["parity"],
              "fixtures", sheets["fixtures"], "follow", sheets["follow"],
              "refusal", sheets["refusal"])
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print(f"FAIL {error}")
        sys.exit(1)
