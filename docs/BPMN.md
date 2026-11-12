# BPMN process modeling and exchange

DiagramEngine imports and exports a bounded, non-executable BPMN 2.0 process with Diagram Interchange. Use .bpmn in R, Python, MCP, or the browser Open and Export controls. Native Save and Open retain the full DiagramEngine document for continued editing.

| Construct | Supported exchange |
| --- | --- |
| Process | One non-executable process and one diagram plane. An optional single participant references that process. |
| Lanes | Flat horizontal lanes, with explicit node membership. Lanes can belong to the supported pool. |
| Events | Plain start and end events with directed sequence flows. |
| Activities | Task, user task, manual task and service task identities remain distinct in XML. The native task presentation uses the same editable task shape. |
| Gateways | Exclusive, inclusive and parallel branches or joins support explicit direction. Exclusive and inclusive gateways accept outgoing literal conditions and an optional unconditional default flow. Parallel flows reject conditions and defaults. |
| Relationships | Sequence flows and literal formal conditions. No conditions or external references execute. |
| Diagram Interchange | Shape bounds, label bounds, label styles, shape and edge IDs, and 2 to 66 waypoint coordinates per sequence flow. Existing orthogonal routing supplies points for native processes without literal DI. |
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

Intermediate, message, timer, error and boundary events, subprocesses, event-based gateways, multiple pools, message flows, associations, execution flags and nonempty vendor extensions are outside the current subset. Such XML raises a diagnostic. Layout and routing remain explicit native operations. A supported source may include a curved route in an external editor only if BPMN DI supplies a representable polyline. Native curve-mode export refuses.

The namespace definitions and XML Schema are published in the [OMG BPMN 2.0.2 specification](https://www.omg.org/spec/BPMN/2.0.2/).

Use `Template("parallel-review")` for concurrent budget and risk paths with a typed split and join. The browser palette also exposes **BPMN parallel gateway**. Its plus marker survives native Save/Open, SVG, BPMN XML and editable PowerPoint.

The [14.0 qualification](qualification/BUSINESS-MODELING-14.md) records the installed browser, independent XML, and Office workflows.
