"""Build a Scene3D record. Run python examples/scene3d-single.py single.scene3d.json --compile."""
import sys
from pathlib import Path
from diagramengine import *

up = Scene3DTransformParams(rotate_deg=[-90, 0, 0])
parts = [
    Scene3DPart("barrel", "Cylinder barrel", "engine", "alu", [Scene3DTube(34, 42, 40, 190, transform=up)] + [Scene3DTorus(46, 3, z=z, transform=up) for z in (70, 95, 120, 145, 170)],
         kind="air-cooled barrel", ghost=True, specs=[Scene3DSpec("Bore", 68, "mm")], drill_down=[Scene3DDrillSection("sec"), Scene3DDrillFocus()]),
    Scene3DPart("head", "Cylinder head", "engine", "alu", [Scene3DExtrude([[-50, 190], [50, 190], [50, 230], [30, 250], [-30, 250], [-50, 230]], -50, 50)],
         kind="cylinder head", ghost=True, drill_down=[Scene3DDrillSection("sec")]),
    Scene3DPart("carb", "Carburettor (imported mesh)", "engine", "alu", [Scene3DMesh("parts/carb.glb", "glb", [55, 200, -20], [120, 240, 20])],
         kind="placeholder for an imported glTF", drill_down=[Scene3DDrillFocus()]),
    Scene3DPart("crankshaft", "Crankshaft", "rotating", "steel",
         [Scene3DCylinder(14, -45, -18), Scene3DCylinder(14, 18, 45), Scene3DCrankThrow(0, 30, 11, 24, 8, 18, 44, 0, counterweight_span_deg=140)],
         kind="single-throw crank", explode_label="Crankshaft", drill_down=[Scene3DDrillSection("sec"), Scene3DDrillExploded("rotating", camera="exploded")]),
    Scene3DPart("flywheel", "Flywheel", "rotating", "iron", [Scene3DCylinder(80, -62, -50, segments=64), Scene3DCylinder(16, -50, -45)], kind="flywheel",
         explode=[0, 0, -60], explode_label="Flywheel", drill_down=[Scene3DDrillExploded("rotating", camera="exploded")]),
    Scene3DPart("rod", "Connecting rod", "rotating", "steel", [Scene3DHullExtrude([[0, 0, 19], [0, 110, 11]], -6, 6)], kind="connecting rod",
         explode=[0, 60, 0], explode_label="Rod", drill_down=[Scene3DDrillSection("sec"), Scene3DDrillExploded("rotating", camera="exploded")]),
    Scene3DPart("piston", "Piston", "rotating", "alu2", [Scene3DLathe([[0, -18], [33.6, -18], [33.6, 24], [30, 28], [0, 28]], transform=up, glow="power"), Scene3DCylinder(7, -24, 24, segments=20, material="steel")],
         kind="piston", explode=[0, 130, 0], explode_label="Piston", drill_down=[Scene3DDrillSection("sec"), Scene3DDrillExploded("rotating", camera="exploded")])]
els = [
    Scene3DGroup([Scene3DPolygon([[-42, 40], [-34, 40], [-34, 190], [-42, 190]], style="hatchA"), Scene3DPolygon([[34, 40], [42, 40], [42, 190], [34, 190]], style="hatchA")], node="n_barrel"),
    Scene3DPath([[[-50, 190], [50, 190], [50, 230], [30, 250], [-30, 250], [-50, 230]], [[-30, 196], [30, 196], [24, 212], [-24, 212]]], node="n_head", style="hatchA"),
    Scene3DGroup([Scene3DPolyline([[0, 0], [0, 30]], style="bold"), Scene3DCircle([0, 30], 11, style="moving"), Scene3DCircle([0, 0], 14, style="hidden")], node="n_crank", follow="crankshaft"),
    Scene3DPath([[[-14, 0], [14, 0], [9, 110], [-9, 110]], [[-6, 110], [6, 110], [6, 104], [-6, 104]]], node="n_rod", follow="rod", style="moving"),
    Scene3DGroup([Scene3DPolygon([[-33.6, -18], [33.6, -18], [33.6, 24], [30, 28], [-30, 28], [-33.6, 24]], style="moving"), Scene3DCircle([0, 0], 7, style="fill")], node="n_piston", follow="piston"),
    Scene3DLine([0, -60], [0, 270], style="center"),
    Scene3DArcDimension([0, 0], 60, -30, 30, "θ", text_at=[0, 68]),
    Scene3DDimension([75, 110], [75, 170], "stroke 60", text_at=[80, 140], text_rotate_deg=-90),
    Scene3DText([-120, -70], "θ = {angle}", bind="angle", anchor="start")]
view = Scene3DView2D("sec", "SECTION", [-140, -90, 300, 360], els, subtitle="Single-cylinder four-stroke, front section", camera="front",
              callouts=[Scene3DCallout("Piston", [-20, 150], [-110, 210], "left", ["n_piston"]), Scene3DCallout("Crankshaft", [10, -10], [110, -40], "right", ["n_crank"], "throw 30")],
              title_block=["SINGLE-CYLINDER · SECTION", "Bore 68 · stroke 60 · rod 110"])
scene = Scene3D(
    meta=Scene3DMetaParams(id="single_cylinder", title="Single-cylinder four-stroke", units="mm", subtitle="DiagramEngine 3D · R/Python constructor parity example"),
    materials={"alu": Scene3DMaterialParams(color="#9aa0a8", metal=0.5, gloss=30, spec=0.3), "alu2": Scene3DMaterialParams(color="#b8b9b6", metal=0.6, gloss=40, spec=0.45), "steel": Scene3DMaterialParams(color="#9da3ab", metal=0.9, gloss=80, spec=0.9), "iron": Scene3DMaterialParams(color="#5e6369", metal=0.6, gloss=30, spec=0.4)},
    assemblies=[Scene3DAssembly("single", "Single-cylinder engine"), Scene3DAssembly("engine", "Engine", "single"), Scene3DAssembly("rotating", "Rotating parts", "single", expanded=True)],
    parts=parts,
    cameras={"home": Scene3DCamera(35, 18), "front": Scene3DCamera(0, 0, fit=Scene3DFitParts(["barrel", "head", "crankshaft", "flywheel"])), "exploded": Scene3DCamera(50, 15, fit=Scene3DFitAssembly("rotating"))},
    kinematics=Scene3DKinematics([Scene3DRevolute("crank", ["crankshaft", "flywheel"], origin=[0, 0], direction="cw"),
                           Scene3DSliderCrank("cyl_1", "crank", "rod", "piston", 30, 110, 0, 0, z=0, cylinder=1)],
                          rpm=900, rate=0.05, cycle_deg=720, playing=True, firing=Scene3DFiring([1], glow=True)),
    views2d=[view],
    counterpart_map=Scene3DCounterpartMap([Scene3DCounterpart("barrel", "sec", ["n_barrel"], "section"), Scene3DCounterpart("head", "sec", ["n_head"], "section"),
                                   Scene3DCounterpart("crankshaft", "sec", ["n_crank"], "section", note="web drawn as a line"), Scene3DCounterpart("rod", "sec", ["n_rod"]),
                                   Scene3DCounterpart("piston", "sec", ["n_piston"])]),
    floor=Scene3DFloor(grid=20))

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=Path("single.scene3d.json"))
    parser.add_argument("--compile", action="store_true", help="Write an offline HTML view beside the JSON")
    args = parser.parse_args()
    target = args.output
    if target.suffix.lower() != ".json":
        parser.error("Use a JSON output path, for example engine.scene3d.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    Save(scene, target)
    if args.compile:
        Export(scene, target.with_name(target.stem.removesuffix(".scene3d") + ".html"))
