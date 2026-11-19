# DiagramEngine professional workflow qualification

The [capability roadmap](../roadmap/DIAGRAMENGINE-10-KILLER-CAPABILITIES.md) tracks the Product-Ready assessment. The [preceding competitive review](COMPETITIVE-GAPS.md) records the comparator workflows and independent acceptance gates.

## Trace nested manufacturing release scenarios

The [manufacturing release example](../../examples/manufacturing-release.py) models optional batch and sensor evidence. The sensor path contains its own inclusive split and join. Choosing only batch evidence completes at 7,000 ms. Choosing both sensor checks completes at 5,500 ms, since the inner join waits until the later arrival at 4,500 ms. Choosing batch and thermal evidence together completes at 7,000 ms, with the outer join waiting for the batch arrival. These are supplied scenario durations.

Installed R and Python and Chrome reproduced all three traces. The browser offered both outer and inner branch choices and displayed the exact event timeline. Its native document, engine instance, history and supplied signed zero stayed exact. Tests also verified concurrent visits to one split and refusal of an inclusive join with independent inputs. Native BPMN exchange retained each scenario's exact trace.

[Manufacturing release diagram](product-ready-development/manufacturing-reader.png) · [Nested timeline](product-ready-development/manufacturing-timeline.png)

Hidden PowerPoint 16 opened the editable deck, changed a caption's content and style, moved its group, reattached a connector, and retained the changes through SaveAs and a new Open. All 11 connectors kept both endpoint references, and the archived native data remained exact. Office placed imported BPMN labels inside their shapes and wrapped short labels in the narrow gateways. That visual difference remains a publication issue.

The paired join uses the authored graph to match each split flow to a distinct join input. The trace accepts nested closed pairs and retains separate arrival state for concurrent visits. Production BPMN runtimes expose broader synchronization and task execution. DiagramEngine's current scope is a read-only timeline driven by supplied choices and task times. [Flowable inclusive gateways](https://www.flowable.com/open-source/docs/bpmn/ch07b-BPMN-Constructs#inclusive-gateway)

## Reconcile independent ordering edits

An existing 255-node, 419-connection repository architecture was used to test two simultaneous record-order edits. Each reversed a different sibling pair. The previous source reported an order conflict. The successor merged both permutations and retained every remaining native record exactly. Reapplying the same review produced no further changes. Installed R and Python also verified numeric and string identities with the same spelling. Different overlapping permutations still produce a structured refusal.

The functional source for this checkpoint is `523ba2cc344e64ca5fa2695ca488ac220bfc4b7f`. The isolated Python wheel passed 30 focused tests and two subtests. Three installed R scripts and the cross-host scenario replay passed. Browser and hidden Office checks used temporary artifacts outside the working source.
