# Editable engine motion studies

[Build the two studies](../examples/engine-motion.py) with the installed DiagramEngine package.

```console
python examples/engine-motion.py output
```

Open `single-cylinder.html` for a sectional view of the piston, wrist pin, connecting rod, crank and valves through one four-stroke cycle. The phase strip and live panel show the crank angle, piston travel from top dead centre, engine speed and both valve lifts. Intake and exhaust use idealized 180° windows with zero overlap. Set the valve timing offset in **Simulation parameters**. Call the example's `single_cylinder()` with bore, stroke, rod centre distance and compression ratio to generate a different section within the illustrated dimension range.

Open `ls1-v8.html` for an axially exploded cutaway of eight cylinders in two banks at 90°. Each pair has one gold crankpin shared by both rods, with native counterweights and a flywheel turning around the main bearings. Silver pistons and wrist pins follow their bores. Cyan intake and copper exhaust valves move in their seats, and the visible chamber extends to the current piston crown. The four section planes are separated along the crankshaft so the two rods at every journal remain visible. Cylinder 1 starts at firing top dead centre. The latest firing slot advances through 1–8–7–2–6–5–4–3 at 90° increments. The eight stroke labels continue to show each cylinder’s state throughout its full 180° stroke.

The example uses the 2002 Corvette LS1's 99 mm nominal bore, 92 mm stroke and 10.1:1 compression ratio with a 6.098 in rod centre distance. Call `ls1_v8(bore_mm=87, stroke_mm=81, rod_mm=143, compression_ratio=9.1)` to rebuild the native geometry with another set of dimensions. The mechanism uses rigid planar kinematics. Valve lift follows an idealized cam, and the colored chamber and flow arrows illustrate the declared stroke and lift. The study has no pressure, thermodynamics, inertia, load, flex or production cam profile. [Chevrolet's 2002 Corvette service specifications](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet/2002-Chevrolet-Corvette.pdf) · [GM LS connecting-rod specifications](https://www.chevrolet.com/content/dam/chevrolet/na/us/english/index/performance/order-catalog/Chevrolet_Performance_Catalog.pdf)

## Playback and native files

Both readers start from an editable native document saved alongside the HTML as `.diagram.json`. Select **Motion** to play, pause, step, or scrub the timeline. The single-cylinder reader defaults to 15 rpm and maps a full cycle to eight seconds. Changing RPM on that legacy study can leave a partial cycle at the end of its fixed time window.

The V8 uses a clock that advances the same 720° reference cycle at the current RPM. It starts paused at an 800 rpm idle setting and 0.025× inspection speed so the individual joints remain distinguishable. Set playback to 1× for real operating cadence. At 800 rpm, a 60 Hz display samples 80° per frame, and higher speeds can make the turning parts appear to reverse. Use inspection speed or step through single poses to examine faster mechanisms. **Simulation parameters** changes the V8’s RPM and valve timing without rebuilding the geometry. For the V8, `EvaluateMotion(Open(path), time=2.5)` is always a 225° reference pose. RPM changes how quickly live playback reaches it.

The generated `.R` and `.py` files reconstruct the same native diagram and timeline. The [mechanical tests](../tests/test_engine_motion_example.py) recover both rigid rod endpoints, the shared crankpin orbits, valve lift, and the exact piston crown boundary of the animated chambers from the native pose records. They check altered dimensions, the firing order, and that changing RPM does not change geometry at a given reference pose.
