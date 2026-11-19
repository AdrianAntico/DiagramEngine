# DiagramEngine professional workflow qualification

The [capability roadmap](../roadmap/DIAGRAMENGINE-10-KILLER-CAPABILITIES.md) tracks the Product-Ready assessment. The [preceding competitive review](COMPETITIVE-GAPS.md) records the comparator workflows and independent acceptance gates.

## Trace nested manufacturing release scenarios

The [manufacturing release example](../../examples/manufacturing-release.py) models optional batch and sensor evidence. The sensor path contains its own inclusive split and join. Choosing only batch evidence completes at 7,000 ms. Choosing both sensor checks completes at 5,500 ms, since the inner join waits until the later arrival at 4,500 ms. Choosing batch and thermal evidence together completes at 7,000 ms, with the outer join waiting for the batch arrival. These are supplied scenario durations.

Installed R and Python and Chrome reproduced all three traces. The browser offered both outer and inner branch choices and displayed the exact event timeline. Its native document, engine instance, history and supplied signed zero stayed exact. Tests also verified concurrent visits to one split and refusal of an inclusive join with independent inputs. Native BPMN exchange retained each scenario's exact trace.

[Manufacturing release diagram](product-ready-development/manufacturing-reader.png) · [Nested timeline](product-ready-development/manufacturing-timeline.png)

Hidden PowerPoint 16 opened the editable deck, changed a caption's content and style, moved its group, reattached a connector, and retained the changes through SaveAs and a new Open. All 11 connectors kept both endpoint references, and the archived native data remained exact. This first verification also exposed Office placing the imported BPMN labels inside their shapes and wrapping short captions in narrow gateways. The comparison below records the correction.

The paired join uses the authored graph to match each split flow to a distinct join input. The trace accepts nested closed pairs and retains separate arrival state for concurrent visits. Production BPMN runtimes expose broader synchronization and task execution. DiagramEngine's current scope is a read-only timeline driven by supplied choices and task times. [Flowable inclusive gateways](https://www.flowable.com/open-source/docs/bpmn/ch07b-BPMN-Constructs#inclusive-gateway)

## Reconcile independent ordering edits

An existing 255-node, 419-connection repository architecture was used to test two simultaneous record-order edits. Each reversed a different sibling pair. The previous source reported an order conflict. The successor merged both permutations and retained every remaining native record exactly. Reapplying the same review produced no further changes. Installed R and Python also verified numeric and string identities with the same spelling. Different overlapping permutations still produce a structured refusal.

The functional source for this checkpoint is `523ba2cc344e64ca5fa2695ca488ac220bfc4b7f`. The isolated Python wheel passed 30 focused tests and two subtests. Three installed R scripts and the cross-host scenario replay passed. Browser and hidden Office checks used temporary artifacts outside the working source.

## Recover colored connections that cross

The offline reconstruction path follows independently supported colored strands through an unmarked orthogonal crossing. It retains the observed route and endpoint evidence for review. Ambiguous monochrome crossings and explicit junction marks are withheld.

| Identical raster passed to both versions | Correct connectors before | Correct connectors after | Labels recovered |
| --- | ---: | ---: | ---: |
| Native reader captured in Chrome | 0 | 2 | 4 |
| Graphviz 16.1.0 DOT witness | 0 | 2 | 4 |

Each result keeps one bidirectional and one directed connection as native objects. Chrome editing, Undo and exact reopening passed, and each exported deck contains two attached connectors. These fixtures use colored orthogonal strokes on light backgrounds. Dark references, freehand strokes, photos and closely spaced or multiway crossings need broader verification.

[Graphviz raster](product-ready-development/crossing-reference.png) ? [Editable reconstruction](product-ready-development/crossing-editable.png)

## Fit dense publication typography

Derived pages below their requested label size can make a bounded refit using the native layout and route solver. A refit must improve fitted text without worsening the measured crossing, route-sharing, collision or caption checks. The original appendix and existing reviewed page geometry retain their native records.

Across six books, all ten previously under-target derived views met the 16 px native planning target. The 255-node, 419-connection architecture kept its 59-page plan and native index. In Chrome's A4 portrait layout, minimum rendered label sizes increased from 6.65 to 11.45 CSS px for **Desktop host and authoring** and from 7.97 to 12.18 CSS px for **Build and qualification**. All 27 inspected layout labels stayed inside their shapes. The vector PDF resolved 426 destinations, and structural inspection of the PowerPoint found 1,000 shapes, 856 attached connectors and zero pictures.

A matched Graphviz run on the desktop-host chapter's 15 nodes and 23 links measured 6.80 CSS px for its left-to-right layout and 6.79 CSS px for top-to-bottom. Graphviz kept labels on one line and used curved paths. The DiagramEngine result uses editable connectors and wraps some filenames. This comparison covers these layouts and paper dimensions. [Graphviz dot](https://graphviz.org/docs/layouts/dot/)

[Chrome before](product-ready-development/publication-before.png) ? [Chrome after](product-ready-development/publication-after.png)

## Reposition BPMN captions in PowerPoint

R and Python exports place authored event and gateway captions in separate editable text boxes. Native shapes retain their gateway symbols and attachments. The same manufacturing input was exported before and after, opened in PowerPoint 16, edited with its native object model, saved and freshly reopened. The two current exports render the six event and gateway captions at their authored offsets. Eleven connector relationships and their connection sites survived, including the intentionally reattached test connector.

An independent text box follows its native Office group. Moving just the event or gateway shape can require moving its caption separately. Office typography, route editing and standalone document reconstruction retain their existing limits.

[Prior PowerPoint render](product-ready-development/office-before.png) ? [Current PowerPoint render](product-ready-development/office-after.png)

## Preview a design system in Studio

The **Visual design** command previews Editorial, Systems blue, Signal dark and Monochrome using the same native document. A revision check guards Apply. Selected styles and locked or hidden layers can retain their exact overrides. The authoring canvas and typed selection remain mounted.

Hidden Electron verified desktop and narrow layouts, preview and cancellation, stale Apply refusal, retained selection, Undo/Redo, Save/Open and editable PPTX export. The four default profiles used the same typed parameters in R and Python. Enlarged labels inside tight existing shapes can require the canvas's explicit Fit labels operation before export.

[Studio visual design preview](product-ready-development/design-preview.png)

## Combined verification

The installed engine source is `703af361de2195f982c9d66da70351b94d4a439b`, tree `8e99b256370e96d5f5389a18688ce0bacfe5c501`. Separate R and Python installations shared exact Git runtime, kernel, stylesheet and schema bytes. Twelve installed Python modules passed 59 tests and 28 subtests. Six installed R checks and the R manufacturing replay passed. Studio's 26 focused tests passed, and the design workflow ran in hidden Electron. The four original manufacturing caption coordinates were whole numbers emitted as fractional JSON lexemes, which R normalized on Save. The example now writes those whole numbers as integers, with unchanged coordinates and an exact R reopen. Native signed zero and the supplied adjacent binary64 value remained exact.

## Keep accepted edits across repeated source refreshes

The coastal observations example contains distinct numeric `1` and string `"1"` identities. The first refresh combined a source label change with a reviewed fill and position. After Save/Open, a second source revision changed a different label. The previous implementation silently dropped the reviewed fill. The current implementation recovered the prior source base and retained both review edits. A competing source color returned the original, reviewed and incoming values without producing a changed publication. The review panel can locate the corresponding native node.

The native book stores the source values needed for the next refresh. Native companions and the overview SVG can include that history. A fresh book composed from approved material omits the receipt. [Native publishing and source review](../MULTISCALE-PUBLICATION.md#refresh-and-review-a-source-change)

[Exact competing values in Chrome](product-ready-development/source-conflict.png)

## Keep literal conditions separate from completed scenarios

The infrastructure cutover remains structurally valid and exchangeable after adding a literal condition to the merge's sole outgoing flow. The prior trace reported completion by traversing the guarded exit automatically. The current trace refuses that structure and offers an unconditional exit or an explicit downstream decision. Both exclusive and inclusive merges were checked. The installed reader displayed the refusal and retained the mounted diagram, history, 12 relations and signed zero.

[Reader refusing a guarded merge trace](product-ready-development/guarded-merge.png)

The combined source is `faa4ac625fb0e47682c7bc8197988dda6d9ede5c`, tree `20a5bada3ae9414e2bbcf9bfbdbbff8f6e024077`. Its installed R and Python kernels are byte-identical. Python passed 37 tests and two subtests. The two installed R workflows passed. The official stdio client discovered 35 tools, made 16 successful calls including conflict results, and verified five deliberate refusals. R and Python preserved native typed identities, signed zero, and the supplied adjacent binary64 value through repeated source refresh.

## Recover captions that interrupt a connector

The same Chrome PNG of an authored, centered caption plate went from two shapes and zero connections to a native `Request ? Review` edge with the editable ?Requires review? caption. The recovery requires visibly matched shaft fragments, two supported box attachments, an arrowhead, a bounded plate and recognized text. An explicit note calls for review. The short-plate regression has a valid visual gap and two horizontal rules with no observable sides. The intermediate implementation incorrectly proposed a connector for it. The published candidate withholds it.

Chrome retained the native canvas while editing the caption and undoing the change. R and Python reconstructed and reopened the same route and caption records. Open XML inspection confirms both endpoint attachments. The verified recovery covers one centered, single-line caption on a horizontal connector with light-background evidence.

[Original raster](product-ready-development/caption-reference.png) ? [Editable Chrome result](product-ready-development/caption-editable.png)

## Inspect declared dependencies in Studio

Choose directed connectors and open **Commands ? Analyze dependencies**. Select the arrow direction and an optional typed target. The dialog shows prerequisite paths, downstream impact, a prerequisite-first order and closed cycle witnesses. Locate opens a read-only native preview. Project history, selection, native geometry and supplied values remain exact.

The source-derived import graph has 38 modules and 84 declared relationships. For `runner.mjs`, the installed workflow displayed ten prerequisites, two downstream impacts and an order of eleven nodes. Hidden Electron verified the 1280 px and 620 px layouts, typed numeric and string connector Locate, isolated targets, refusal of undirected connectors and invalidation when the selection changes. Locate uses Studio's bounded preview. The analysis also works when the preview is too large.

[Studio dependency paths](product-ready-development/studio-dependencies.png)

## Use intermediate typography sizes in dense views

On the same Chrome A4 portrait page at a requested 23 px planning target, trying intermediate font sizes increased the smallest actual rendered label from 9.23 to 11.82 CSS px. The estimated native size rose from 12.93 to 16.55 px. The architecture retained 59 pages, its typed relationship index, 17 crossings, 22 shared route pairs and zero shape collisions on that view. Dense A4 content can still fall below 16 CSS px, and some filenames wrap across adjacent lines.

[23 px target before](product-ready-development/larger-target-before.png) ? [23 px target after](product-ready-development/larger-target-after.png)

The final installed source is `5eceb5fe1ddddb03db3cbb6ce96714809782d46c`, tree `52a13c8a26200da5238bda8e070d5f6800849d00`. The combined Python check passed 38 tests and 12 subtests. Three focused R checks passed with the same kernel bytes. Fresh R replay passed against the final reconstructed sample. The 26 Studio tests passed, and hidden Electron exercised the final installed Python host. An independent source review reproduced a short-plate false positive and an external Python environment refusal before the fixes. Installed verification confirmed both corrections.

## Wrap technical names at their authored separators

The SVG and vector print path prefers existing separators in long names when the same number of lines fits. On the same native A4 chapter, DiagramEngine now wraps `diagram-host.js`, `project-history.mjs` and `operator-goals.mjs` at their hyphens. The R and Python exports produced identical text layout for all 15 labels. The viewport, source document, and graphic dimensions were identical. Names with an individual segment wider than the shape still use grapheme-safe wrapping.

[Technical names before](product-ready-development/technical-names-before.png) ? [Technical names after](product-ready-development/technical-names-after.png)

Installed source `36d4825cd01ad53711efdaa74a38d5ce340cfc6f`, tree `d8b539afd740267f3b6d6d4fe5b00dacc3c3770f` passed 14 Python tests and 12 subtests, two focused R scripts, and the core slide-frame checks. Chrome verified matching output at the installed R and Python rendering boundary.
