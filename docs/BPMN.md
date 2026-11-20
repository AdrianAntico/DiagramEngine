# BPMN process modeling and exchange

DiagramEngine imports and exports a bounded, non-executable BPMN 2.0 process with Diagram Interchange. Use .bpmn in R, Python, MCP, or the browser Open and Export controls. Native Save and Open retain the full DiagramEngine document for continued editing.

| Construct | Supported exchange |
| --- | --- |
| Process | One non-executable process and one diagram plane. An optional single participant references that process. |
| Lanes | Flat horizontal lanes, with explicit node membership. Lanes can belong to the supported pool. |
| Events | Plain start and end events, plus an intermediate timer catch event with one incoming and one outgoing sequence flow and a positive literal day/time duration. |
| Activities | Task, user task, manual task and service task identities remain distinct in XML. The native task presentation uses the same editable task shape. |
| Gateways | Exclusive, inclusive and parallel branches or joins support explicit direction. Exclusive and inclusive gateways accept outgoing literal conditions and an optional unconditional default flow. Parallel flows reject conditions and defaults. |
| Relationships | Sequence flows and literal formal conditions. No conditions or external references execute. |
| Diagram Interchange | Shape bounds, label bounds, label styles, shape and edge IDs, and 2 to 66 waypoint coordinates per sequence flow. Native orthogonal routing supplies points without literal DI. Automatic straight self-loops also use the exterior native route and the declared endpoint positions. |
| Metadata | Literal documentation, target namespace, process type, expression language and type language. Native styles and arbitrary metadata remain in the native document. |

`ValidateBpmn(document)` returns structural counts in R and Python. The browser exposes `component.ValidateBpmn()` and MCP exposes `diagram_validate_bpmn`. Validation checks the declared roles, sequence-flow direction, unique XML identities, required connections, start-to-end reachability, exclusive, inclusive and parallel gateway relationships, and conditional/default flow ownership. Import additionally checks lane and DI references, supported namespaces and XML structure. Export checks representable geometry. These checks do not establish BPMN execution or full standards conformance.

Use **Start from template** and choose **Purchase approval across teams** to create an editable process with three lanes. The existing Insert step action creates a BPMN task in an imported process or BPMN template. The existing placement rules refuse when no clear position exists or when a connection has authored bends. R and Python can pass an explicitly positioned typed task to InsertStep. Undo restores the original browser revision.

```python
from diagramengine import Export, Import, Save, Template, ValidateBpmn

process = Template("purchase-approval")
print(ValidateBpmn(process))
Export(process, "purchase-approval.bpmn")
Save(Import("purchase-approval.bpmn"), "purchase-approval.diagram.json")
```

```r
library(DiagramEngine)

process <- Template("purchase-approval")
print(ValidateBpmn(process))
Export(process, "purchase-approval.bpmn")
Save(Import("purchase-approval.bpmn"), "purchase-approval.diagram.json")
```

BPMN exchange is intentionally literal. `preserve` does not add a private companion to BPMN XML. Native browser and SVG event labels use retained external positions when present. Office and browser presentation can differ from the target application's marker, label and typography conventions. Keep a native JSON file for a full-fidelity native round trip.

When an imported gateway or event has a name and its diagram has no label bounds, the browser, SVG and editable PowerPoint place that name outside the symbol. The default prefers a side without a connector port. Imported exclusive gateways show the cross by default and honor an explicitly hidden marker. These presentation choices leave the native node geometry and supplied BPMN interchange positions intact.

Other intermediate events, boundary timers, message and error events, subprocesses, event-based gateways, multiple pools, message flows, associations, execution flags and nonempty vendor extensions are outside the current subset. Such XML raises a diagnostic. Layout and routing remain explicit native operations. A supported source may include a curved route in an external editor only if BPMN DI supplies a representable polyline. Native curve-mode export refuses.

## Author process details

Use the same named BpmnParams constructor in R and Python. Set the role on group nodes to declare lanes or a participant. A gateway can set gateway_direction and default_flow. An outgoing sequence flow can set condition. Targeted Update applies only supplied BPMN properties and preserves imported DI, authored geometry and other metadata. Inspect exposes the canonical result. An explicit metadata replacement can remove existing optional BPMN fields. In the browser, open the selected element's properties and use the BPMN fields. Validate the complete process after editing.

```python
from diagramengine import BpmnParams, Node, NodeContentParams, NodeParams

lane = Node("operations", "Operations", NodeParams=NodeParams(shape="group"),
            BpmnParams=BpmnParams(role="lane"))
timer = Node("window", "Review window", NodeContentParams=NodeContentParams(kind="bpmn-timer-catch"),
             BpmnParams=BpmnParams(duration="PT15M"))
```

```r
library(DiagramEngine)

lane <- Node("operations", "Operations", NodeParams = NodeParams(shape = "group"),
             BpmnParams = BpmnParams(role = "lane"))
timer <- Node("window", "Review window", NodeContentParams = NodeContentParams(kind = "bpmn-timer-catch"),
              BpmnParams = BpmnParams(duration = "PT15M"))
```

Timer durations are literal positive day/time expressions such as PT15M, PT0.5S and P2DT3H. Calendar dates, recurrence, expression evaluation, and timers attached to activity boundaries are unsupported. PowerPoint represents the timer symbol with editable text. Native HTML and SVG render the clock and intermediate-event ring.

The namespace definitions and XML Schema are published in the [OMG BPMN 2.0.2 specification](https://www.omg.org/spec/BPMN/2.0.2/).

Use `Template("parallel-review")` for concurrent budget and risk paths with a typed split and join. The browser palette also exposes **BPMN parallel gateway**. Its plus marker survives native Save/Open, SVG, BPMN XML and editable PowerPoint.

## Trace a supplied scenario

`TraceBpmn()` follows one declared start through native sequence-flow IDs on a logical millisecond clock. Tasks use supplied times or zero. Timer catch events use their declared literal duration. Parallel forks schedule all outgoing flows and parallel joins wait for one arrival on each incoming flow. Exclusive and inclusive splits require an explicit outcome for each visit, including when you choose a declared default. An inclusive join matched to a structured split waits for the flows selected on that particular visit. A mixed parallel gateway joins one arrival from each input and then releases all outgoing flows together. Conditions, scripts, and external tasks remain inert.

In Studio or a standalone HTML author or reader, open **Trace workflow** from the header of a diagram with a BPMN start event. Choose a start if there are several, then use **Task durations** to record any supplied times. Select **Run trace**. At each branching gateway, choose the outgoing flow or flows for that visit and select **Continue trace**. Declared defaults and condition text are shown with the native flow labels. Use **Restart trace** to try other choices with the same timings.

The timeline shows the logical clock, events and native diagram nodes. Select a node from the timeline to return to the canvas with that node selected. Reopen the dialog to resume the same scenario on the same process. Waiting joins list their outstanding incoming flows. **Download trace** exports the supplied start, decisions and timings beside the exact result as JSON. Editing process objects invalidates the previous trace. Trace inputs and results are session state kept outside native Save/Open and undo history.

Select **Pin current run as baseline** on a completed trace, then restart or change the declared inputs and run another scenario. The comparison shows elapsed time, event count, end arrivals and differences in the supplied start, durations and choices. **Download comparison** saves both input and result records. Closing the dialog retains the pinned run for the current process. Editing process objects or reopening a native file starts a new scenario session. Run the [comparison browser check](../tools/verify_scenario_comparison.py) to exercise this workflow against the installed reader.

**Sequence flow changes** shows which native flows arrived more or fewer times in each run, including alternatives with the same elapsed time and end event. The downloaded comparison includes these counts as `flow_changes`. Replay recomputes them alongside the full traces. Earlier comparison files without the field continue to replay. For a single run, Python `include_path=True`, R `include_path=TRUE`, or MCP `"include_path": true` adds `flow_traversals` to `TraceBpmn` results. Counts describe observed arrivals, including arrivals at waiting joins. Scheduled tokens and the repeated flow recorded at a task or timer completion are excluded.

Open **Replay saved results** to load a downloaded trace or comparison in a fresh scenario session. DiagramEngine recomputes each result from its supplied inputs and requires the complete trace to match. A comparison also checks the process identity and requires two completed runs. A refused file leaves the current scenario intact. A successful replay establishes the same events on the current process for those inputs. Other paths and visual changes are outside that comparison.

Use the [infrastructure cutover example](../examples/infrastructure-cutover.py) to generate a native process, reader, editable PowerPoint, BPMN exchange file and two trace receipts. Run the example with a new destination directory. The inputs are illustrative and the clock describes that supplied scenario.

```python
from diagramengine import BpmnDecision, BpmnTaskTime, Open, TraceBpmn

process = Open("cutover.diagram.json")
trace = TraceBpmn(process, decisions=[BpmnDecision("decision", ["apply-route"])],
                  task_times=[BpmnTaskTime("observe", 6500)])
print(trace["status"], trace["elapsed_ms"])
```

```r
library(DiagramEngine)

process <- Open("cutover.diagram.json")
trace <- TraceBpmn(process, decisions = list(BpmnDecision("decision", "apply-route")),
                   task_times = list(BpmnTaskTime("observe", 6500L)))
print(c(trace$status, trace$elapsed_ms))
```

The browser exposes the same trace as `component.TraceBpmn()`. An unresolved choice, waiting join, or event limit returns the partial trace with a distinct status. The supported inclusive pair uses a split with one incoming flow and a separate join with one outgoing flow. Every split branch must reach a distinct input of its join through a single-token path. A branch may contain a complete inclusive, parallel or exclusive pair, up to 64 combined nesting levels. The nested parallel fork follows every branch and its join waits for one arrival from each input in that activation. A nested exclusive pair traces the single selected leg and passes one arrival to its enclosing scope. An unmatched or mixed join cannot stand in for a structured pair. The trace also refuses external inputs into these branches, mixed inclusive gateways, implicit task branching and fractional milliseconds. An exclusive or inclusive merge with a condition on its sole exit can be exchanged as BPMN. A scenario needs an unconditional merge exit or a downstream gateway with explicit choices. Concurrent visits to one split keep their own expected arrivals. Native Save/Open and scenario tracing are independent operations. The event trace leaves authored diagram state and selection intact.

The [manufacturing release example](../examples/manufacturing-release.py) has nested optional evidence paths. Run the [browser check](../tools/verify_manufacturing_trace.py) to create and exercise the installed reader, then pass its output folder to the [R replay](../tools/verify_scenario_replay.R). This is a structured scenario subset of the synchronization described by production BPMN runtimes. [Flowable inclusive gateways](https://www.flowable.com/open-source/docs/bpmn/ch07b-BPMN-Constructs#inclusive-gateway)

The [commissioning release example](../examples/commissioning-release.py) combines an optional configuration review with two required parallel bench checks on another optional path. In the supplied scenario, the configuration-only review completes at 5,000 ms, and both scenarios that include bench checks complete at 7,500 ms. The parallel join waits at 2,500 ms and continues at 6,500 ms when the second check arrives. The example writes the same replay files for the R verifier above. See the [BPMN gateway semantics](https://www.omg.org/spec/BPMN/2.0.2/PDF) for the underlying parallel flow rule.

The [transport exception example](../examples/transport-exception.py) checks shipment records concurrently with one chosen recovery route. The supplied road and rail scenarios complete at 5,700 and 7,700 ms. The example writes the reader, BPMN exchange, PowerPoint and the inputs for the same R replay verifier.

The [14.0 qualification](qualification/BUSINESS-MODELING-14.md) records the installed browser, independent XML, and Office workflows.
