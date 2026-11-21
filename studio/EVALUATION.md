# One week with Diagram Studio

Double-click **Start Diagram Studio.cmd** at the checkout root, or run `node studio/start-windows.mjs`. Choose an output folder outside the checkout. Start with the built-in sample. The launcher installs the checkout-matched Python tools for source, reconstruction, visual design, and PowerPoint. Search Commands for **technical manifest** to open a dependency declaration and **editable PowerPoint** to reach export. [Windows setup](README.md#start-from-a-windows-checkout)

Use these prepared inputs during the week:

| Start with | Try it in Studio |
| --- | --- |
| **Built-in approval flow** | Use **File → New from sample** for an editable flow, or **File → New blank project** to start with an empty canvas. |
| **Field observation service** | Use **Open project** to select the [first manifest](pilot/release-1/go.mod). Save a project in your output folder and export an editable PowerPoint. The [second manifest](pilot/release-2/go.mod) supports the source-refresh exercise below. These files contain illustrative declarations only. |
| **Flowchart image** | Open [the prepared reference](../tests/fixtures/reconstruction-flowchart.png) in **Compare → Reconstruct from image**. Check each label and connector before applying the native result. |

| Day | Task | What to verify |
| --- | --- | --- |
| 1 | Open the sample, rename a node, add a connected step, and save a new `.destudio` file. Quit and reopen it. | The label, route, endpoints, and intended positions survive. Note anything that took longer to find than to perform. |
| 2 | Start an approval flow from a blank page or template. Add two outcomes to a decision, group related steps, and refine one connector route. | Try both pointer and keyboard selection. Move the group and verify attached connectors. Undo and redo the move. [Manual authoring](MANUAL-AUTHORING.md) · [Route editing](ROUTE-EDITING.md) |
| 3 | Open **Compare**, choose a screenshot you own, and try **Reconstruct from image** on a clean flowchart. Use your coding agent with **Prepare agent handoff** for a more complex reference. | Count missing or extra nodes, incorrect endpoints, and label corrections before adopting the result. Edit one recovered label and connector to verify they are native objects. [Reconstruction and handoff](README.md#reconstruct-from-a-reference) |
| 4 | Generate Python from your diagram, edit a source label in **Code**, and make a separate canvas edit. Use **Review build**, then accept it as one change. | The canvas edit survives where compatible. Repeat with both edits targeting the same field and verify that the choice is clear and reversible. [Source review](README.md#review-a-source-build) |
| 5 | Use **Visual design** to restyle a previously edited diagram and export an SVG. Open it at the intended publication size. | Read labels at that size and trace decision routes. Compare the old and new layouts, inspect group hierarchy, and confirm Undo restores the intended appearance. [Visual design](README.md#apply-a-visual-design) |
| 6 | Export a previously edited diagram as **Editable PowerPoint**. In PowerPoint, move a node, edit a label, and save and reopen a copy of the deck. | Check that the objects are independently editable and examine whether the intended connectors remain attached. Keep the original `.destudio` and the generated companions. [Editable PowerPoint](../docs/POWERPOINT.md) |
| 7 | Choose a small real project or a familiar system. Give your coding agent a scoped source folder and an architecture question. Ask it for an editable diagram, native source, and a presentation or SVG. Adopt, verify, revise, and share the result. | Ask a reader to identify one component and explain one relationship from the deliverable. Change an input source and note how much reviewed layout and styling you can retain. [Agent visual review](../docs/AGENT-VISUAL-REVIEW.md) |

Choose **Open source file** in the Code workspace and build the [flowchart stencil example](../examples/flowchart-stencils.py) for a repeatable code-editing exercise. The [Enterprise AI platform](../examples/enterprise-ai-platform.json) is a larger editable input for publication and agent-assisted reconstruction.

## Try a source refresh with your coding agent

Copy the two pilot manifest folders into your output folder and give your coding agent access to that folder. For MCP, [connect the managed tools](README.md#set-up-python-for-the-evaluation). You can ask:

> Publish editable architecture documentation from `release-1/go.mod`. Open the linked reader and show me the original editable source diagram. Keep the native publication and the provenance receipt. Then refresh it against `release-2/go.mod` in a separate output folder. Show which declared dependencies were added, changed, and removed. Preserve my unrelated edits and give me any conflicts to review.

Before the refresh, change the fill of an unchanged dependency in Studio and export the reviewed source as Diagram JSON. The second release upgrades Viper from 1.19.0 to 1.20.1, adds YAML, and removes Sync. Check the reviewed fill, the new declarations, and the linked reader. To exercise a conflict, also edit the `v1.19.0` connector caption pointing into Viper in your reviewed source. The incoming release changes that same caption. The [file-first walkthrough](../docs/SOURCE-HIERARCHY.md#publish-directly-from-a-local-source) lists the workflow through the public API and CLI.

## Try two editions of a Kubernetes workload diagram

Save the Online Boutique v0.8.0 and v0.10.7 manifests in separate folders as `kubernetes-manifests.yaml`. Open v0.8.0 in Studio. Find the `frontend` Service and change its fill, then choose **Review updated manifest** and select v0.10.7. Confirm that the preview adds the declared ServiceAccounts and their workload connections. Apply the update, check the reviewed fill, then Undo and Redo. Save a project and reopen it. The editable source describes declared resources and bindings. [v0.8.0 manifest](https://github.com/GoogleCloudPlatform/microservices-demo/blob/v0.8.0/release/kubernetes-manifests.yaml) · [v0.10.7 manifest](https://github.com/GoogleCloudPlatform/microservices-demo/blob/v0.10.7/release/kubernetes-manifests.yaml) · [Source limits](../docs/KUBERNETES-SOURCE.md)

Export **Editable PowerPoint → Quality-reviewed publication**. Choose **Briefing** or **Relationship tracing** based on what your reader needs to do. Open the linked reader, follow a connection between a Service and workload, and check the review file for warnings before sharing.

## Capture the first point of friction

Fill out one [observation card](pilot/OBSERVATION.md) when you hesitate, need help, or hit an error. A version, input, goal, and the last action before the issue are enough. If you repeat a task elsewhere, keep the same input and intended outcome.
