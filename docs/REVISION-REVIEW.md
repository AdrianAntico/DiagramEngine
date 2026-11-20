# Review native diagram revisions

Use `CompareRevisions(before, after)` to review two saved revisions of the same diagram. The result lists additions, removals, field updates and record order changes. Each record operation identifies the node or connector by its native typed ID. Fields are represented as path segments, so `["NodeParams", "x"]` identifies a horizontal position without treating the ID or path as a string expression.

Use `ReconcileRevisions(base, reviewed, incoming)` when a source rebuild arrives after a visual review. Supply the saved diagram used as the starting point for both revisions. Reconciliation proposes a detached native diagram by applying the reviewed edits to the incoming revision. Equal edits are adopted once. An overlapping change returns the first conflict with its original, reviewed and incoming values where available. If independently valid changes combine into an invalid graph, such as a connection to a deleted node, the native validation message describes the refusal. A refusal returns no document.

```python
from diagramengine import CompareRevisions, Diagram, Node, NodeParams, ReconcileRevisions, Update

base = Diagram(id="release-flow", nodes=[Node("review", "Review")])
reviewed = Update(base, "review", NodeParams=NodeParams(x=240, y=70))
incoming = Update(base, "review", label="Technical review")

changes = CompareRevisions(base, reviewed)
proposal = ReconcileRevisions(base, reviewed, incoming)
assert proposal["status"] == "ready"
assert proposal["document"]["nodes"][0]["label"] == "Technical review"
assert proposal["document"]["nodes"][0]["NodeParams"]["x"] == 240
```

```r
library(DiagramEngine)

base <- Diagram(id = "release-flow", nodes = list(Node("review", "Review")))
reviewed <- Update(base, "review", NodeParams = NodeParams(x = 240, y = 70))
incoming <- Update(base, "review", label = "Technical review")

changes <- CompareRevisions(base, reviewed)
proposal <- ReconcileRevisions(base, reviewed, incoming)
stopifnot(proposal$status == "ready",
          proposal$document$nodes[[1]]$label == "Technical review",
          proposal$document$nodes[[1]]$NodeParams$x == 240)
```

Use the same persisted diagram ID for all inputs. Inputs may be native diagrams or paths accepted by `Open`. Numeric IDs and their string spellings are independent. Array edits and changes to a metadata object's set of keys are compared as whole values. When replaying a whole metadata update, independent top-level keys can change in the same refresh. For example, a review annotation can survive an incoming update to a source commit and tree. Each key's value remains atomic in this check, including nested objects and arrays. Deletion, explicit null, and a supplied value are separate states. Different changes to the same key report its name and retain both complete values for review.

Concurrent connector endpoint and direction changes are reviewed together. A change of parent and a competing change in group-relative coordinates also require review. These conflicts report the coupled fields as `paths`, with values in the same order. Independent reorders of separate spans merge by typed identity. Equal reorders are retained once. Source additions and removals outside a reviewed span can coexist with its reorder when every member stays contiguous and in either its original or reviewed order. Source insertions inside the span, lost members and competing orders still require review. For a conflict with reason `overlapping_edit`, `incoming_present` distinguishes a missing target from an explicit null value. The results cover individual native diagrams. Use the page documents individually for document books.

After accepting a refresh, retain both its incoming source diagram and its reviewed result. Use that pair as `base` and `reviewed` for the next source revision. This keeps review edits attached to their original provenance through repeated Save and Open.

## Resolve competing field edits

An overlapping edit reports the exact typed record, original value, reviewed value, incoming value and available `choices`. Review the current conflict, then retry with its receipt and a choice of `"visual"` for the reviewed value or `"source"` for the incoming value. Carry forward the earlier decisions if another conflict is returned. Python, R and MCP use the same decision records.

```python
incoming = Update(base, "review", label="Incoming label")
reviewed = Update(base, "review", label="Approved label")
first = ReconcileRevisions(base, reviewed, incoming)
accepted = ReconcileRevisions(base, reviewed, incoming,
    decisions=[{"conflict": first["conflict"], "choice": "visual"}])
assert accepted["document"]["nodes"][0]["label"] == "Approved label"
```

```r
incoming <- Update(base, "review", label = "Incoming label")
reviewed <- Update(base, "review", label = "Approved label")
first <- ReconcileRevisions(base, reviewed, incoming)
accepted <- ReconcileRevisions(base, reviewed, incoming,
  decisions = list(list(conflict = first$conflict, choice = "visual")))
stopifnot(accepted$document$nodes[[1]]$label == "Approved label")
```

Up to 32 exact receipts can be supplied in one call. Changed alternatives require a current decision. A `stale_decision` refusal identifies unused decisions by one-based list position. Independent incoming and reviewed changes still merge. Choices are available for titles, labels, styles, metadata and positions within the same unchanged parent. When both revisions choose different shapes for the same plain node, a decision keeps that shape together with its path, vertices, clipping, sector geometry and image settings. Labels, positions and other independent edits can still merge. Structural conflicts involving missing records, competing orders, connector endpoints or group frames need an explicit revision with the intended structure. Native validation still governs the detached proposal.

The host chooses when to save an accepted proposal and must verify the current revision before persisting it. These operations read literal documents, require Node.js 18+, and leave all input objects and files untouched. Studio source rebuilds use the same native field operations and retain their existing dedicated canvas view decision.
