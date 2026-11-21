# Orthogonal connectors during motion

Motion samples the native timeline and projects occupied rectangles into DiagramEngine Core coordinates. Core uses its existing orthogonal solver with the projected rectangles. Static tile and segment indexes are reused. A moving obstacle can change a route even when both connector endpoints are stationary.

Select an orthogonal connector with no authored waypoints to enable automatic detours in a motion study. The path keeps its exact named endpoints and moves its caption with the chosen route. Hidden and fully transparent animated nodes release the space they previously occupied. Rotated geometry uses its enclosing rectangle so an orthogonal path has clearance around the visible part. Groups use the same ancestor and header rules as Core.

Authored waypoints and waypoint tracks remain authoritative. They allow the author to choose a particular side of moving equipment or prescribe a route where the available clearance changes. Some dense poses have no clear route within Core's bounded search. The chosen path can change sides when a better channel becomes available.

Seeking and playback use the same pose, regardless of seek order. Motion HTML and sampled SVG/video use the same path projection. Save/Open and generated R/Python code preserve the original typed edge identities, endpoints, waypoints, and timeline.

## Rendered qualification

The equipment study has an automatically routed purge line, an independently animated sampler, and a stationary authored bypass. The baseline at e6a48f30 crossed the visible gate on 8 of 21 sampled poses and crossed the fixed cabinet on all 21. The projected router cleared both on all 21 poses. In matched Chrome captures, both automatic captions are legible and the authored bypass stays in place.

A separate rotating-gantry holdout places the obstacle and both endpoints in a nested technical enclosure. Full Chrome playback at the same viewport recorded 121 rendered updates in each run. The baseline intercepted the visible gantry in 66 updates. The projected router cleared all 121. The observed p95 interval was 17.5 ms for the baseline and 17.6 ms for the final staged candidate.

The [browser regression](../../tests/test_motion_routing.py) replays nonuniform timestamps and checks the displayed path attachments, clearance, caption placement, clearance at the first turn of a rotated endpoint, exact authored-waypoint preservation, and native save and snapshot behavior. Run it with the staged package and the configured headless Chrome channel.

```powershell
$env:DIAGRAMENGINE_PREVIEW_CHANNEL = "chrome"
python -m pytest -q tests/test_motion_routing.py
```
