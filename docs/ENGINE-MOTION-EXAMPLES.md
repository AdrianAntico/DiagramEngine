# Editable engine motion studies

[Build the two studies](../examples/engine-motion.py) with the installed DiagramEngine package.

```console
python examples/engine-motion.py output
```

Open `single-cylinder.html` for a sectional view of the piston, wrist pin, connecting rod, crank and valves through one four-stroke cycle. The phase strip and live panel show the crank angle, piston travel from top dead centre, engine speed and both valve lifts. Intake and exhaust use idealized 180° windows with zero overlap. Set the valve timing offset in **Simulation parameters**. Call the example's `single_cylinder()` with bore, stroke, rod centre distance and compression ratio to generate a different section within the illustrated dimension range.

Open `ls1-v8.html` for eight synchronized cylinders. The unrolled two-bank view puts each cylinder on its own vertical bore axis. The crossed crank throws use the shared journal pairs 1/2, 3/4, 5/6 and 7/8. Cylinder 1 starts on its firing TDC, and the highlighted firing slot advances through 1–8–7–2–6–5–4–3 at 90° increments. The slot indicates the most recent firing event. The individual stroke labels show which cylinders remain on the full 180° power stroke.

The example uses the 2002 Corvette LS1's 99 mm nominal bore, 92 mm stroke and 10.1:1 compression ratio with a 6.098 in rod centre distance. It models rigid planar kinematics. Valve lift, gas colors and timing labels are explanatory. The study has no pressure, thermodynamics, inertia, load, flex or production cam profile. [Chevrolet's 2002 Corvette service specifications](https://news.chevrolet.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet/2002-Chevrolet-Corvette.pdf) · [GM LS connecting-rod specifications](https://www.chevrolet.com/content/dam/chevrolet/na/us/english/index/performance/order-catalog/Chevrolet_Performance_Catalog.pdf)

## Playback and native files

Both readers start from an editable native document saved alongside the HTML as `.diagram.json`. Select **Motion** to play, pause, or scrub the timeline. **Simulation parameters** contains the engine speed in revolutions per minute, while the separate playback speed controls how fast the viewer traverses the timeline. The default 15 rpm maps the two crank revolutions to an eight-second cycle. Custom values can reach a partial cycle at the end of the fixed eight-second window. Looping a partial cycle jumps to the initial phase.

The swept geometry, readouts and colors evaluate from the saved motion data. The generated `.R` and `.py` files reconstruct the same native diagram and timeline. Use `EvaluateMotion(Open(path), time=2.5)` in either host to inspect the numeric values and the named-object property changes at an explicit time. The [mechanical tests](../tests/test_engine_motion_example.py) measure the crank orbit, rigid rod and piston stroke from those changes. They also check the quadrant between shared bank-local journal vectors and the firing order independently of the example's expression construction.
