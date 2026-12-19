"""Build a Scene3D record. Run python examples/scene3d-fourbar.py fourbar.scene3d.json --compile."""
import sys
from pathlib import Path
from diagramengine import *

ss = [Scene3DDrillSection("schematic")]
link_drill = [Scene3DDrillSection("schematic"), Scene3DDrillExploded("linkage", camera="exploded"), Scene3DDrillFocus()]
parts = [
    Scene3DPart("base", "Base plate", "frame", "frame",
         [Scene3DRoundedBox([300, 60, 10], 12, center=[100, -40, -27]), Scene3DBox([-15, -40, -22], [15, 0, -14]), Scene3DBox([185, -40, -22], [215, 0, -14])],
         kind="ground link (fixed)", description="Fixed link. Carries pivot A (crank) and pivot B (rocker), 200 mm apart.",
         specs=[Scene3DSpec("Ground length A-B", 200, "mm")], drill_down=[Scene3DDrillSection("schematic"), Scene3DDrillFocus()]),
    Scene3DPart("pivot_a", "Pivot A (crank bearing)", "frame", "pin", [Scene3DCylinder(7, -22, 4, segments=24), Scene3DCylinder(16, -24, -12, segments=32)],
         kind="revolute pair, fixed", drill_down=ss),
    Scene3DPart("pivot_b", "Pivot B (rocker bearing)", "frame", "pin", [Scene3DCylinder(7, -22, 4, segments=24, center=[200, 0]), Scene3DCylinder(16, -24, -12, segments=32, center=[200, 0])],
         kind="revolute pair, fixed", drill_down=ss),
    Scene3DPart("crank", "Crank", "moving_links", "crank", [Scene3DHullExtrude([[0, 0, 13], [0, 60, 11]], -12, -4), Scene3DCylinder(6, -4, 9, center=[0, 60], segments=20, material="pin")],
         kind="input link (full rotation)", description="Shortest link. Grashof: 60 + 200 <= 180 + 140, so it can turn a full revolution.",
         specs=[Scene3DSpec("Length", 60, "mm"), Scene3DSpec("Motion", "full rotation")], explode=[0, 0, 40], explode_label="Crank", drill_down=link_drill),
    Scene3DPart("coupler", "Coupler", "moving_links", "coupler", [Scene3DHullExtrude([[0, 0, 11], [0, 180, 11], [-50, 95, 9]], -2, 6), Scene3DCylinder(5, 6, 14, center=[-50, 95], segments=20, material="pin")],
         kind="floating link (ternary)", description="Joins crank pin P to rocker pin Q. Coupler point C traces the coupler curve.",
         specs=[Scene3DSpec("Length P-Q", 180, "mm"), Scene3DSpec("Coupler point C", "(-50, 95) in link frame", "mm")], explode=[0, 0, 80], explode_label="Coupler", drill_down=link_drill),
    Scene3DPart("rocker", "Rocker", "moving_links", "rocker", [Scene3DHullExtrude([[0, 0, 13], [0, 140, 11]], -12, -4), Scene3DCylinder(6, -4, 9, center=[0, 140], segments=20, material="pin")],
         kind="output link (oscillates)", specs=[Scene3DSpec("Length", 140, "mm"), Scene3DSpec("Motion", "oscillation")], explode=[0, 0, 40], explode_label="Rocker", drill_down=link_drill)]
els = [
    Scene3DGroup([Scene3DLine([0, 0], [200, 0], style="center"), Scene3DPolygon([[-22, -14], [22, -14], [0, 0]], style="outline"), Scene3DPolygon([[178, -14], [222, -14], [200, 0]], style="outline"),
           Scene3DPolygon([[-30, -22], [30, -22], [30, -14], [-30, -14]], style="hatchA"), Scene3DPolygon([[170, -22], [230, -22], [230, -14], [170, -14]], style="hatchA")], node="n_ground"),
    Scene3DGroup([Scene3DPolygon([[-5, 0], [5, 0], [5, 60], [-5, 60]], style="moving")], node="n_crank", follow="crank"),
    Scene3DGroup([Scene3DPolygon([[0, 0], [0, 180], [-50, 95]], style="moving"), Scene3DCircle([-50, 95], 4, style="fill"), Scene3DText([-62, 95], "C", anchor="end", weight=700)], node="n_coupler", follow="coupler"),
    Scene3DGroup([Scene3DPolygon([[-5, 0], [5, 0], [5, 140], [-5, 140]], style="moving")], node="n_rocker", follow="rocker"),
    Scene3DCircle([0, 0], 6, node="n_pivot_A", style="hidden"), Scene3DCircle([200, 0], 6, node="n_pivot_B", style="hidden"),
    Scene3DCircle([0, 60], 5, node="n_pin_P", follow="crank", style="hidden"), Scene3DCircle([0, 140], 5, node="n_pin_Q", follow="rocker", style="hidden"),
    Scene3DText([-8, -40], "A", anchor="middle", weight=700), Scene3DText([208, -40], "B", anchor="middle", weight=700),
    Scene3DDimension([0, -60], [200, -60], "ground 200", text_at=[100, -54])]
view = Scene3DView2D("schematic", "KINEMATIC SCHEMATIC", [-100, -80, 380, 300], els, subtitle="Crank-rocker four-bar, front view; links follow the live 3D pose", camera="front",
              callouts=[Scene3DCallout("Crank (input)", [0, 0], [-60, 120], "left", ["n_crank"], "60 mm, full rotation"),
                        Scene3DCallout("Rocker (output)", [200, 0], [270, 140], "right", ["n_rocker"], "140 mm, oscillates"),
                        Scene3DCallout("Ground link", [100, 0], [270, -40], "right", ["n_ground"], "fixed, A-B 200 mm")],
              title_block=["FOUR-BAR · CRANK-ROCKER", "s + l = 60 + 200 = 260 <= p + q = 320 (Grashof)", "Units mm · view schematic · counterpartMap v1"])
scene = Scene3D(
    meta=Scene3DMetaParams(id="fourbar_crank_rocker", title="Crank-rocker four-bar linkage", units="mm", subtitle="DiagramEngine 3D · hand-written scene3d spec", theme="light",
               description="Grashof crank-rocker: ground 200, crank 60, coupler 180, rocker 140. The crank turns fully; the rocker oscillates. Written as JSON only.", xray=False),
    materials={"frame": Scene3DMaterialParams(color="#59606a", metal=0.4, gloss=20, spec=0.25), "crank": Scene3DMaterialParams(color="#d0632a", metal=0.3, gloss=40, spec=0.45), "coupler": Scene3DMaterialParams(color="#2f7fc1", metal=0.3, gloss=40, spec=0.45),
     "rocker": Scene3DMaterialParams(color="#3f9a5a", metal=0.3, gloss=40, spec=0.45), "pin": Scene3DMaterialParams(color="#c9ccd0", metal=0.9, gloss=80, spec=0.9)},
    assemblies=[Scene3DAssembly("linkage", "Four-bar linkage"), Scene3DAssembly("frame", "Ground frame", "linkage"), Scene3DAssembly("moving_links", "Moving links", "linkage", expanded=True)],
    parts=parts,
    cameras={"home": Scene3DCamera(18, 24), "front": Scene3DCamera(0, 0), "exploded": Scene3DCamera(40, 22, fit=Scene3DFitAssembly("linkage"), zoom=0.95)},
    kinematics=Scene3DKinematics([Scene3DFourBar("loop", [[0, 0], [200, 0]], 60, 180, 140, "crank", "coupler", "rocker", direction="ccw", branch=1)], rpm=30, rate=1, cycle_deg=360, rpm_range=[5, 120]),
    views2d=[view],
    counterpart_map=Scene3DCounterpartMap([Scene3DCounterpart("base", "schematic", ["n_ground"], "schematic"), Scene3DCounterpart("pivot_a", "schematic", ["n_pivot_A"], "symbol"),
                                   Scene3DCounterpart("pivot_b", "schematic", ["n_pivot_B"], "symbol"), Scene3DCounterpart("crank", "schematic", ["n_crank", "n_pin_P"], "schematic"),
                                   Scene3DCounterpart("coupler", "schematic", ["n_coupler"], "schematic"), Scene3DCounterpart("rocker", "schematic", ["n_rocker", "n_pin_Q"], "schematic")]),
    floor=Scene3DFloor(show=True))

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=Path("fourbar.scene3d.json"))
    parser.add_argument("--compile", action="store_true", help="Write an offline HTML view beside the JSON")
    args = parser.parse_args()
    target = args.output
    if target.suffix.lower() != ".json":
        parser.error("Use a JSON output path, for example engine.scene3d.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    Save(scene, target)
    if args.compile:
        Export(scene, target.with_name(target.stem.removesuffix(".scene3d") + ".html"))
