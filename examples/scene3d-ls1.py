"""Build a Scene3D record. Run python examples/scene3d-ls1.py ls1.scene3d.json --compile."""
import math, sys
from pathlib import Path
from diagramengine import *

def q(x):
    """14 significant digits, with libm residuals below 1e-12 snapped to 0.

    R and Python libm differ in the last bits. Both examples run computed
    coordinates through this same decimal so Save is byte-identical.
    """
    x = float(x)
    if abs(x) < 1e-12:
        return 0.0
    return float(format(x, ".14g"))

# ---- public LS1 numbers (mm) ----
BORE, STROKE, ROD = 99.0, 92.0, 154.8892          # rod 6.098 in
DECK, BS, BANK = 234.7, 111.76, 90
CH, MAIN_D, PIN_D, BANK_OFFSET = 33.8, 64.99, 53.34, 22.0
FIRING = [1, 8, 7, 2, 6, 5, 4, 3]
PIN_PHI = [45, 135, -45, -135]                     # crankpin angles from +Y toward +X, derived from the firing order
R, BORE_R = STROKE / 2, BORE / 2
D = math.pi / 180

bank_beta = lambda c: (1 if c % 2 else -1) * BANK / 2          # odd = left bank (+X seen from the front)
pin_idx = lambda c: (c - 1) >> 1
pin_z = lambda i: q((1.5 - i) * BS)
cyl_z = lambda c: q(pin_z(pin_idx(c)) + (1 if c % 2 else -1) * BANK_OFFSET / 2)
def bank_pt(beta_deg, u, s):
    b = beta_deg * D
    return [q(u * math.cos(b) + s * math.sin(b)), q(-u * math.sin(b) + s * math.cos(b))]
def bank_poly(beta, pts): return [bank_pt(beta, u, s) for u, s in pts]
def circle(cx, cy, r, n=32, a0=0.0, a1=2 * math.pi):
    full = a1 - a0 >= 2 * math.pi - 1e-9
    denom = n - (0 if full else 1)
    return [[q(cx + r * math.cos(a0 + (a1 - a0) * k / denom)), q(cy + r * math.sin(a0 + (a1 - a0) * k / denom))] for k in range(n)]
def hull(pts):
    p = sorted(map(tuple, pts)); cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for q in p:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], q) <= 0: lo.pop()
        lo.append(q)
    for q in reversed(p):
        while len(up) >= 2 and cr(up[-2], up[-1], q) <= 0: up.pop()
        up.append(q)
    return [list(x) for x in lo[:-1] + up[:-1]]
def rrect(x0, y0, x1, y1, r, seg=6, bottom_square=False):
    o = []
    def C(cx, cy, a0):
        for k in range(seg + 1):
            a = a0 + k / seg * math.pi / 2; o.append([q(cx + r * math.cos(a)), q(cy + r * math.sin(a))])
    if bottom_square: o.append([x1, y0]); C(x1 - r, y1 - r, 0); C(x0 + r, y1 - r, math.pi / 2); o.append([x0, y0])
    else: C(x1 - r, y1 - r, 0); C(x0 + r, y1 - r, math.pi / 2); C(x0 + r, y0 + r, math.pi); C(x1 - r, y0 + r, 1.5 * math.pi)
    return o
def web_profile(phi):            # same shape the crankThrow primitive builds (pin boss 37, hub 41.4, counterweight 76 over 124 deg)
    d = [q(math.sin(phi * D)), q(math.cos(phi * D))]; pts = circle(d[0] * R, d[1] * R, 37, 28) + circle(0, 0, 37 * 1.12, 28)
    base = q(math.atan2(-d[1], -d[0])); pts += circle(0, 0, 76, 22, base - 62 * D, base + 62 * D); return hull(pts)
def pipe(a, b, z):               # cylinder along +Z placed from a to b in the XY plane at depth z
    dx, dy = b[0] - a[0], b[1] - a[1]
    return q(math.hypot(dx, dy)), Scene3DTransformParams(translate=[a[0], a[1], z], rotate_deg=[-90, 0, q(math.degrees(math.atan2(-dx, dy)))])

b = 45
BLOCK = [[-112, -105]] + (lambda Rr: Rr + [[-p[0], p[1]] for p in reversed(Rr)][:-1])([[112, -105], [112, 10], bank_pt(b, 62, 112), bank_pt(b, 62, DECK), bank_pt(b, -62, DECK), bank_pt(b, -62, 94)])
PAN = [[-112, -105], [112, -105], [108, -150], [94, -172], [-94, -172], [-108, -150]]
HEAD = [[-70, DECK], [70, DECK], [70, 340], [62, 352], [-62, 352], [-70, 340]]
src = "LS1 public specification (2002 Corvette)"

materials = {
    "alu": Scene3DMaterialParams(color="#8a8f96", metal=0.55, gloss=28, spec=0.3), "alu2": Scene3DMaterialParams(color="#9a9ea4", metal=0.6, gloss=34, spec=0.35), "iron": Scene3DMaterialParams(color="#6f7276", metal=0.5, gloss=20, spec=0.25),
    "cover": Scene3DMaterialParams(color="#2a2c30", metal=0.25, gloss=40, spec=0.45), "coil": Scene3DMaterialParams(color="#18191b", metal=0.1, gloss=30, spec=0.3), "comp": Scene3DMaterialParams(color="#232427", metal=0.05, gloss=16, spec=0.18),
    "tb": Scene3DMaterialParams(color="#c9ccd0", metal=0.85, gloss=70, spec=0.8), "exh": Scene3DMaterialParams(color="#5d554f", metal=0.35, gloss=12, spec=0.15), "steel": Scene3DMaterialParams(color="#9da3ab", metal=0.9, gloss=80, spec=0.9),
    "rod": Scene3DMaterialParams(color="#858b93", metal=0.85, gloss=60, spec=0.7), "piston": Scene3DMaterialParams(color="#b4b5b3", metal=0.6, gloss=40, spec=0.45), "ring": Scene3DMaterialParams(color="#2c2e31", metal=0.6, gloss=50, spec=0.5),
    "crown": Scene3DMaterialParams(color="#6f6c68", metal=0.4, gloss=30, spec=0.3), "rubber": Scene3DMaterialParams(color="#141416", metal=0, gloss=10, spec=0.1), "mark": Scene3DMaterialParams(color="#f2f2f2", metal=0, gloss=10, spec=0.2),
    "flex": Scene3DMaterialParams(color="#5e6369", metal=0.8, gloss=50, spec=0.6), "pan": Scene3DMaterialParams(color="#7d8188", metal=0.55, gloss=24, spec=0.3), "red": Scene3DMaterialParams(color="#b4302a", metal=0.2, gloss=30, spec=0.4)}

assemblies = [Scene3DAssembly("ls1", "LS1 5.7L V8"), Scene3DAssembly("structure", "Block & heads", "ls1"), Scene3DAssembly("induction", "Induction", "ls1"),
              Scene3DAssembly("exhaust", "Exhaust", "ls1"), Scene3DAssembly("rotating_assembly", "Rotating assembly", "ls1", expanded=True)]

SEC = "section_AA"
MAPPED = {"crankshaft": ["n_main_journal", "n_crank_web", "n_crankpin"], "piston_1": ["n_piston_L", "n_wristpin_L"], "piston_2": ["n_piston_R", "n_wristpin_R"],
          "rod_1": ["n_rod_L"], "rod_2": ["n_rod_R"], "liner_1": ["n_liner_L"], "liner_2": ["n_liner_R"], "block": ["n_block"],
          "head_left": ["n_head_L"], "head_right": ["n_head_R"], "valve_cover_left": ["n_cover_L"], "valve_cover_right": ["n_cover_R"],
          "oil_pan": ["n_pan"], "intake_manifold": ["n_intake"], "exhaust_left": ["n_exhaust_L"], "exhaust_right": ["n_exhaust_R"]}
EXPL = Scene3DDrillExploded("rotating_assembly", camera="exploded", label="Exploded rotating assembly",
                     note="Pistons, rods, balancer and flexplate pulled apart along their axes; crank stays put")
def drills(pid, rotating=False):
    d = []
    if pid in MAPPED: d.append(Scene3DDrillSection(SEC, label="2D section A–A"))
    if rotating: d.append(EXPL)
    if not d: d.append(Scene3DDrillFocus())
    return d

parts = []
def P(id, label, kind, parent, material, geometry, rotating=False, **kw):
    parts.append(Scene3DPart(id, label, parent, material, geometry, kind=kind, drill_down=drills(id, rotating), **kw))

P("block", "Engine block", "cylinder block (aluminum)", "structure", "alu", [Scene3DExtrude(BLOCK, -240, 240)], ghost=True,
  specs=[Scene3DSpec("Bore", BORE, "mm", src), Scene3DSpec("Deck height", DECK, "mm", src), Scene3DSpec("Bore spacing", BS, "mm", src), Scene3DSpec("Bank angle", BANK, "deg", src)])
for c in range(1, 9):
    P(f"liner_{c}", f"Cylinder liner {c}", "cylinder liner (cast iron)", "structure", "iron",
      [Scene3DTube(BORE_R, BORE_R + 4.5, 92, DECK, segments=56, transform=Scene3DTransformParams(translate=[0, 0, cyl_z(c)], rotate_deg=[-90, 0, -bank_beta(c)]))], ghost=True)
for side, beta, out, label in [("left", 45, 1, "left bank"), ("right", -45, -1, "right bank")]:
    bank_cyls = range(1 if out == 1 else 2, 9, 2)
    P(f"head_{side}", f"Cylinder head, {label}", "cylinder head (" + "-".join(map(str, bank_cyls)) + ")", "structure", "alu2",
      [Scene3DExtrude(HEAD, -236, 236, transform=Scene3DTransformParams(rotate_deg=[0, 0, -beta]))], ghost=True)
    geo = [Scene3DExtrude(rrect(-60, 352, 60, 398, 20, 6, True), -226, 226, smooth_deg=40, transform=Scene3DTransformParams(rotate_deg=[0, 0, -beta]))]
    for c in bank_cyls:
        t = Scene3DTransformParams(translate=bank_pt(beta, out * 26, 398) + [cyl_z(c)], rotate_deg=[0, 0, -beta])
        geo += [Scene3DBox([-19, 0, -24], [19, 34, 24], material="coil", transform=t), Scene3DBox([-12, 34, -8], [12, 40, 8], material="coil", transform=t),
                Scene3DCylinder(6.5, 0, 46, segments=14, material="red", transform=Scene3DTransformParams(translate=bank_pt(beta, out * 36, 414) + [cyl_z(c)], rotate_deg=[0, out * 90, -beta]))]
    P(f"valve_cover_{side}", f"Valve cover + coils, {side}", "valve cover", "structure", "cover", geo, ghost=True)
    geo = []
    for c in bank_cyls:
        ln, t = pipe(bank_pt(beta, out * 62, 284), bank_pt(beta, out * 136, 284), cyl_z(c))
        geo.append(Scene3DCylinder(19, 0, ln, segments=24, transform=t))
        geo.append(Scene3DBox([-30, -30, 0], [30, 30, 8], transform=Scene3DTransformParams(translate=bank_pt(beta, out * 70, 284) + [cyl_z(c)], rotate_deg=[0, out * 90, -beta])))
    lp = bank_pt(beta, out * 150, 284)
    geo += [Scene3DCylinder(27, -215, 205, center=lp, segments=32), Scene3DCylinder(30, -219, -213, center=lp, segments=32), Scene3DCylinder(30, 203, 209, center=lp, segments=32)]
    P(f"exhaust_{side}", f"Exhaust manifold, {side}", "exhaust manifold", "exhaust", "exh", geo, ghost=True)
P("oil_pan", "Oil pan", "oil pan (cast aluminum)", "structure", "pan",
  [Scene3DExtrude(PAN, -238, 238), Scene3DCylinder(9, 0, 10, segments=16, material="steel", transform=Scene3DTransformParams(translate=[60, -172, -150], rotate_deg=[90, 0, 0]))], ghost=True)
geo = [Scene3DExtrude(rrect(-92, 292, 92, 368, 24, 6), -206, 206, smooth_deg=40), Scene3DExtrude(rrect(-70, 366, 70, 378, 6, 3), -190, 190, smooth_deg=40)]
for c in range(1, 9):
    out = 1 if c % 2 else -1; ln, t = pipe([out * 70, 318], bank_pt(bank_beta(c), -out * 60, 296), cyl_z(c))
    geo.append(Scene3DCylinder(22, 0, ln, segments=24, transform=t))
P("intake_manifold", "Intake manifold", "intake manifold (composite)", "induction", "comp", geo, ghost=True)
tb = Scene3DTransformParams(translate=[0, 334, 0])
P("throttle_body", "Throttle body", "throttle body (75 mm)", "induction", "tb",
  [Scene3DTube(32, 40, 206, 252, segments=40, transform=tb), Scene3DCylinder(31, 228, 229.5, segments=32, material="iron", transform=tb), Scene3DBox([-46, -44, 206], [46, 44, 214], transform=tb)], ghost=True)
# rotating assembly
geo = [Scene3DCylinder(MAIN_D / 2, -12 + (2 - j) * BS, 12 + (2 - j) * BS) for j in range(5)]
geo += [Scene3DCrankThrow(PIN_PHI[i], R, PIN_D / 2, 44, 21.8, 37, 76, pin_z(i), counterweight_span_deg=124) for i in range(4)]
geo += [Scene3DCylinder(22, 235, 254, segments=32), Scene3DCylinder(50, -254, -235)]
P("crankshaft", "Crankshaft", "crankshaft (cross-plane)", "rotating_assembly", "steel", geo, rotating=True, explode_label="Crankshaft",
  description="Cross-plane crank, 4 crankpins at 90°, 5 main journals. Turns piston thrust into torque.",
  specs=[Scene3DSpec("Stroke", STROKE, "mm", src), Scene3DSpec("Main journal Ø", MAIN_D, "mm", src), Scene3DSpec("Crankpin Ø", PIN_D, "mm", src),
         Scene3DSpec("Crankpins", 4, None, src), Scene3DSpec("Firing order", "-".join(map(str, FIRING)), None, src)])
P("damper", "Harmonic balancer", "torsional damper", "rotating_assembly", "steel",
  [Scene3DCylinder(38, 254, 292), Scene3DTube(72, 101, 260, 286, segments=64, material="rubber"), Scene3DTube(38, 73, 268, 276, material="iron"), Scene3DBox([-3, 86, 286], [3, 100, 288], material="mark")]
  + [Scene3DCylinder(6, 290, 296, center=[0, 24], segments=16, material="iron", transform=Scene3DTransformParams(rotate_deg=[0, 0, k * 120])) for k in range(3)],
  rotating=True, explode=[0, 0, 170], explode_label="Harmonic balancer")
P("flexplate", "Flexplate", "flexplate", "rotating_assembly", "flex",
  [Scene3DCylinder(140, -262, -258, segments=72), Scene3DTube(136, 150, -266, -256, segments=96, material="iron")]
  + [Scene3DBox([-14, 108, -270], [14, 128, -262], material="steel", transform=Scene3DTransformParams(rotate_deg=[0, 0, k * 120 + q(math.degrees(0.3))])) for k in range(3)]
  + [Scene3DCylinder(6, -270, -262, center=[0, 36], segments=14, material="iron", transform=Scene3DTransformParams(rotate_deg=[0, 0, k * 60])) for k in range(6)],
  rotating=True, explode=[0, 0, -160], explode_label="Flexplate")
PR_ = BORE_R - 0.25; up = Scene3DTransformParams(rotate_deg=[-90, 0, 0])
for c in range(1, 9):
    d = [q(math.sin(bank_beta(c) * D)), q(math.cos(bank_beta(c) * D)), 0]
    P(f"rod_{c}", f"Connecting rod {c}", "connecting rod", "rotating_assembly", "rod", [Scene3DHullExtrude([[0, 0, 33], [0, ROD, 14]], -9.8, 9.8)], rotating=True,
      explode=[v * 125 for v in d], explode_label="Connecting rods ×8" if c == 3 else None,
      specs=[Scene3DSpec("Length c-c", ROD, "mm", src), Scene3DSpec("Cylinder", c)])
for c in range(1, 9):
    d = [q(math.sin(bank_beta(c) * D)), q(math.cos(bank_beta(c) * D)), 0]
    P(f"piston_{c}", f"Piston {c}", "piston (hypereutectic)", "rotating_assembly", "piston",
      [Scene3DCylinder(PR_, -22, CH - 3, segments=48, transform=up), Scene3DCylinder(PR_ - 0.4, CH - 3, CH, segments=48, material="crown", glow="power", transform=up)]
      + [Scene3DCylinder(PR_ + 0.2, z0, z1, segments=48, caps=False, material="ring", transform=up) for z0, z1 in [(CH - 9, CH - 7.2), (CH - 14, CH - 12.2), (CH - 19.5, CH - 16.5)]]
      + [Scene3DCylinder(11, -31, 31, segments=24, material="steel")], rotating=True,
      explode=[v * 250 for v in d], explode_label="Pistons ×8" if c == 1 else None,
      specs=[Scene3DSpec("Bore", BORE, "mm", src), Scene3DSpec("Compression height", CH, "mm", src), Scene3DSpec("Cylinder", c), Scene3DSpec("Bank", "left" if c % 2 else "right")])

kin = Scene3DKinematics([Scene3DRevolute("crank", ["crankshaft", "damper", "flexplate"], origin=[0, 0], direction="cw")]
                 + [Scene3DSliderCrank(f"cyl_{c}", "crank", f"rod_{c}", f"piston_{c}", R, ROD, PIN_PHI[pin_idx(c)], bank_beta(c), z=cyl_z(c), cylinder=c) for c in range(1, 9)],
                 rpm=800, rate=0.025, cycle_deg=720, rpm_range=[500, 6500], firing=Scene3DFiring(FIRING))

# ---- Section A-A: front view through crankpin 1 (cylinders 1 and 2), drawing coords = scene XY ----
cl = lambda a, bb: Scene3DLine(a, bb, style="center")
els = [Scene3DPath([PAN, [[-107, -105], [107, -105], [103, -148], [90, -167], [-90, -167], [-103, -148]]], node="n_pan"),
       Scene3DPolygon([[-102, -146], [102, -146], [90, -167], [-90, -167]], style="fluid")]
cav_r = [[95, 15], bank_pt(b, 54, 80), bank_pt(b, 54, DECK), bank_pt(b, -54, DECK), bank_pt(b, -54, 80)]
cav = [[-95, -105], [95, -105]] + cav_r + [[0, 72]] + [[-p[0], p[1]] for p in reversed(cav_r)]
els.append(Scene3DPath([BLOCK, cav], node="n_block", style="hatchA"))
for side, beta in [("L", 45), ("R", -45)]:
    o = 1 if side == "L" else -1
    els.append(Scene3DGroup([Scene3DPolygon(bank_poly(beta, [[sg * 49.5, 92], [sg * 54, 92], [sg * 54, DECK], [sg * 49.5, DECK]]), style="hatchB") for sg in (1, -1)], node=f"n_liner_{side}"))
    els.append(Scene3DPath([bank_poly(beta, HEAD), bank_poly(beta, [[-38, DECK], [38, DECK], [30, DECK + 11], [-30, DECK + 11]]),
                     bank_poly(beta, [[-o * 70, 270], [-o * 70, 302], [-o * 26, DECK + 11], [-o * 12, DECK + 11]]),
                     bank_poly(beta, [[o * 70, 268], [o * 70, 296], [o * 26, DECK + 11], [o * 12, DECK + 11]])], node=f"n_head_{side}", style="hatchA"))
    for sg in (-o, o):
        els.append(Scene3DLine(bank_pt(beta, sg * 30, DECK + 12.5), bank_pt(beta, sg * 9, DECK + 12.5), style="bold"))
        els.append(Scene3DLine(bank_pt(beta, sg * 19.5, DECK + 13), bank_pt(beta, sg * 34, 346), style="thin"))
    els.append(Scene3DGroup([Scene3DPolygon(bank_poly(beta, rrect(-60, 352, 60, 398, 20, 6, True))), Scene3DPolygon(bank_poly(beta, [[o * 7, 398], [o * 45, 398], [o * 45, 432], [o * 7, 432]]))], node=f"n_cover_{side}"))
    lc = bank_pt(beta, o * 150, 284)
    els.append(Scene3DGroup([Scene3DPolygon(bank_poly(beta, [[o * 62, 265], [o * 132, 265], [o * 132, 303], [o * 62, 303]])),
                      Scene3DPolygon(bank_poly(beta, [[o * 70, 254], [o * 78, 254], [o * 78, 314], [o * 70, 314]])),
                      Scene3DPath([circle(lc[0], lc[1], 27, 40), circle(lc[0], lc[1], 21, 40)])], node=f"n_exhaust_{side}"))
runners = []
for beta, o in [(45, 1), (-45, -1)]:
    a, bb = [o * 70, 318], bank_pt(beta, -o * 60, 296); L = q(math.hypot(bb[0] - a[0], bb[1] - a[1])); n = [q(-(bb[1] - a[1]) / L * 22), q((bb[0] - a[0]) / L * 22)]
    runners.append(Scene3DPolygon([[a[0] + n[0], a[1] + n[1]], [bb[0] + n[0], bb[1] + n[1]], [bb[0] - n[0], bb[1] - n[1]], [a[0] - n[0], a[1] - n[1]]], style="hatchC"))
els.append(Scene3DGroup(runners + [Scene3DPath([rrect(-92, 292, 92, 368, 24, 6), rrect(-84, 300, 84, 360, 18, 6)], style="hatchC"), Scene3DPolygon(rrect(-70, 366, 70, 378, 6, 3))], node="n_intake"))
# moving parts: authored in each part's local frame and attached with follow, so they move with the 3D kinematics
els.append(Scene3DGroup([Scene3DPolygon(web_profile(PIN_PHI[0]), style="moving"), Scene3DCircle([0, 22], 5, style="hidden")], node="n_crank_web", follow="crankshaft"))
els.append(Scene3DCircle([0, 0], MAIN_D / 2, node="n_main_journal", style="hidden"))
for side, c in [("L", 1), ("R", 2)]:
    els.append(Scene3DPath([hull(circle(0, 0, 33, 32) + circle(0, ROD, 14, 24)), circle(0, ROD, 11.5, 28), circle(0, 0, PIN_D / 2 + 0.6, 36)], node=f"n_rod_{side}", follow=f"rod_{c}", style="moving"))
els.append(Scene3DCircle([q(R * math.sin(PIN_PHI[0] * D)), q(R * math.cos(PIN_PHI[0] * D))], PIN_D / 2, node="n_crankpin", follow="crankshaft", style="outline"))
for side, c in [("L", 1), ("R", 2)]:
    RR = BORE_R - 0.25
    rings = [Scene3DLine([sg * RR, y], [sg * (RR - 4), y], style="bold") for y in (CH - 8, CH - 13, CH - 18) for sg in (-1, 1)]
    els.append(Scene3DGroup([Scene3DPolygon([[-RR, -22], [-RR, CH], [RR, CH], [RR, -22], [RR - 5, -22], [RR - 5, 18], [-RR + 5, 18], [-RR + 5, -22]], style="moving")] + rings,
                     node=f"n_piston_{side}", follow=f"piston_{c}"))
    els.append(Scene3DGroup([Scene3DCircle([0, 0], 11, style="fill"), Scene3DCircle([0, 0], 5, style="outline")], node=f"n_wristpin_{side}", follow=f"piston_{c}"))
for beta in (45, -45): els.append(cl(bank_pt(beta, 0, -30), bank_pt(beta, 0, 445)))
els += [cl([-60, 0], [60, 0]), cl([0, -60], [0, 60])]
t = bank_pt(45, 0, 222)
els.append(Scene3DDimension(bank_pt(45, -49.5, 214), bank_pt(45, 49.5, 214), "Ø%.1f" % BORE, text_at=[t[0] - 22, t[1] + 14], text_rotate_deg=-45))
sT, sB = ROD + R, ROD - R
els += [Scene3DLine(bank_pt(-45, -58, s), bank_pt(-45, -176, s), style="thin") for s in (sT, sB)]
tt = bank_pt(-45, -186, 155)
els.append(Scene3DDimension(bank_pt(-45, -166, sB), bank_pt(-45, -166, sT), "%.1f stroke" % STROKE, text_at=[tt[0] - 40, tt[1]]))
els.append(Scene3DArcDimension([0, 0], 420, -45, 45, "%d° bank angle" % BANK))

callouts = [
    Scene3DCallout("Cylinder head (R bank)", bank_pt(-45, 0, 315), [-340, 335], "left", ["n_head_R"], "aluminum, cathedral ports"),
    Scene3DCallout("Piston, cylinder 2", bank_pt(-45, -30, 150), [-340, 215], "left", ["n_piston_R"], "Ø%g bore · CH %g" % (BORE, CH)),
    Scene3DCallout("Connecting rod 2", bank_pt(-45, 0, 70), [-340, 120], "left", ["n_rod_R"], "%.1f mm (6.098 in) c-c" % ROD),
    Scene3DCallout("Crankshaft", [-30, -26], [-340, 22], "left", ["n_main_journal", "n_crank_web", "n_crankpin"], "main Ø%g · pin Ø%g" % (MAIN_D, PIN_D)),
    Scene3DCallout("Oil pan", [-98, -150], [-340, -120], "left", ["n_pan"], "cast aluminum, structural"),
    Scene3DCallout("Intake manifold", [40, 372], [340, 372], "right", ["n_intake"], "composite, 8 runners"),
    Scene3DCallout("Cylinder head (L bank)", bank_pt(45, 40, 326), [340, 290], "right", ["n_head_L"]),
    Scene3DCallout("Exhaust manifold (L)", bank_pt(45, 150, 284), [340, 170], "right", ["n_exhaust_L"], "cast iron log"),
    Scene3DCallout("Cylinder liner 1", bank_pt(45, 52, 120), [340, 70], "right", ["n_liner_L"], "cast iron in aluminum block"),
    Scene3DCallout("Engine block", [104, -60], [340, -50], "right", ["n_block"], "aluminum, deep skirt")]
view = Scene3DView2D(SEC, "SECTION A–A", [-470, -215, 940, 665], els, camera="front",
              subtitle="Front view through crankpin 1 · cylinders 1 (left bank) & 2 (right bank)", callouts=callouts,
              title_block=["LS1 5.7L V8 (Gen III) · SECTION A–A", "Bore %g · stroke %g · rod %.1f · deck %g · %d° V" % (BORE, STROKE, ROD, DECK, BANK),
                          "Units mm · view section_AA · counterpartMap v1 · compiled by de3d"])
cmap = Scene3DCounterpartMap([Scene3DCounterpart(p, SEC, n, role="section") for p, n in MAPPED.items()])
cameras = {"home": Scene3DCamera(az_deg=round(math.degrees(0.66), 3), el_deg=round(math.degrees(0.36), 3)),
           "front": Scene3DCamera(az_deg=0, el_deg=0),
           "exploded": Scene3DCamera(az_deg=round(math.degrees(0.78), 3), el_deg=round(math.degrees(0.30), 3), fit=Scene3DFitAssembly("rotating_assembly"), zoom=0.95)}
scene = Scene3D(meta=Scene3DMetaParams(id="ls1_v8", title="LS1 5.7L V8", units="mm", subtitle="DiagramEngine 3D · compiled from scene3d spec",
                           description="Gen III small-block V8, self-built parametric geometry from public LS1 dimensions."),
                materials=materials, assemblies=assemblies, parts=parts, cameras=cameras, kinematics=kin, views2d=[view], counterpart_map=cmap)

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=Path("ls1.scene3d.json"))
    parser.add_argument("--compile", action="store_true", help="Write an offline HTML view beside the JSON")
    args = parser.parse_args()
    target = args.output
    if target.suffix.lower() != ".json":
        parser.error("Use a JSON output path, for example engine.scene3d.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    Save(scene, target)
    if args.compile:
        Export(scene, target.with_name(target.stem.removesuffix(".scene3d") + ".html"))
