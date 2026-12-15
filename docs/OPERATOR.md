# Operate a mounted diagram with structured actions

DiagramEngine exposes `component.Operator(request)` on the same mounted component that provides `Inspect`, `Update` and `Save`. A trusted local host can present these operations to an external model as structured tools. The model proposes JSON. The host inspects and applies the resulting native edit.

In standalone Studio, select the relevant objects, open **Code** or **Split**, and expand **Assistant edits**. **Copy editing context** copies the selected typed identities and action contract to the local clipboard. Paste a single JSON action or an ordered array of actions. Studio binds the preview to the opened or copied revision, so the model does not need to generate a revision envelope. Review the before and after fields and choose **Apply edits**. Undo, Redo, save and export use the existing Studio commands. A native edit or reopening invalidates a previously opened plan. Close and reopen the panel or copy a fresh editing context to start again.

Open **Describe an edit** and choose **Preview request**. Select up to 16 records, including the existing endpoints and groups the request can use. Start with a blank project to describe a diagram with new objects and connections. Fully specified requests use the native operations directly. For other requests, choose an installed Ollama model in **Local model settings**. The optional AWGenAI runtime handles local model calls. Studio requests one correction at most. **Cancel inference** stops an active request. **Request advanced interpretation** uses the selected model with a larger context and output budget.

The execution receipt separates selected strategy, provider calls, native preview, declared-goal checks, and observed state. Exact checked requests require ReasoningIntelligence in the Studio Python environment. Manual JSON and ordinary visual editing remain available without it. [Integration contract](architecture/INTELLIGENCE-INTEGRATION.md)

With the relevant nodes selected, combine exact statements in one request. Quote existing labels and new text, separate statements with periods, and use a six-digit hexadecimal fill.

> Rename "Read observations" to "Check intake". Set the fill of "Write observations" to #c5ecff. Connect "Read observations" to "Read review" with a directed connection ID intake-review.

The preview verifies the final labels, fills, typed endpoints, direction, and changed-record scope. It asks for clarification if an exact selected label has multiple matches. An unsupported clause leaves the entire request for interpretation and review.

Create a small workflow by declaring each new shape before referring to it. No existing selection is needed when every component is new and uses root coordinates.

> Add a rectangle labeled "Collect" with ID collect at root x=40, y=320. Add a roundrect labeled "Review" with ID review at root x=250, y=320. Connect "Collect" to "Review" with a directed connection ID collect-review.

For a selected group, replace the root placement with `inside "Review lane" at local x=40, y=40`. Preview verifies the new IDs, exact coordinates, parent, and connection. A reference to a label before its declaration asks for clarification.

### Check an explicit placement and connection goal

With ReasoningIntelligence 0.3.0 available to Studio's Python interpreter, select the intended group and existing endpoint. The following request compiles into typed native requirements:

> Add a roundrect labeled Cache review with ID cache-review inside Review lane at local x=165, y=75. Connect Save review to Cache review with a directed connection ID review-to-cache. Keep everything else as it is.

Choose **Preview request** to stage the two native actions directly when the request includes local coordinates and both selected objects resolve uniquely. When local coordinates are omitted, the selected model proposes them under the same declared checks. Review the changes and choose **Apply edits** when ready.

For a root-level edit, use `at root x=165, y=75` in place of the group and local coordinates. Select the existing endpoint. The preview checks that the new node has no parent. This form can add a connected node to an applied image reconstruction.

Studio checks that the IDs are new, the node has the requested parent, label, shape and coordinates, and the connection has the requested ID, endpoints and direction. The final sentence also checks the exact node and edge footprint. A root-level node fails the parent check even if its connection is valid. Changing the proposed JSON retains the goal until you open or copy a fresh editing context. After Apply, Studio reads the committed native state for a second check. Other wording continues to receive native validation and explicit review.

```javascript
const component = document.querySelector("#diagram").diagramEngine;
const discovery = component.Operator({operation: "discover"});
const found = component.Operator({operation: "find", query: "Cache", kind: "node"});
if (found.result.total !== 1) throw Error("Choose one typed match before editing");
const [{id}] = found.result.matches;
const {context, result} = component.Operator({
  operation: "preview",
  expected: found.context,
  actions: [{action_type: "set_label", kind: "node", id, label: "Read-through cache"}],
});
// Show result.changes to the person or host policy responsible for applying edits.
component.Operator({operation: "apply", expected: context, preview_id: result.preview_id});
```

| Operation | Result or arguments |
| --- | --- |
| `discover` | Versioned contract with operation and action fields, style schemas, execution classes and request limits. |
| `inspect` | Document summary, or exact native records with `kind` and `ids`. |
| `find` | Query by label, identity or connection endpoint. Returns typed results and total count. |
| `inspect_selection` | Typed summaries and count for current editor selection. |
| `preview` | Validate one batch against `expected` and return an ID and native before/after fields for every affected object. `scope: {nodes, edges}` optionally restricts existing edits and referenced endpoints or destination groups to those typed IDs. Optional `include_document: true` returns the exact staged diagram as native JSON for read-only inspection. Optional `checks` returns typed initial and predicted observations. |
| `apply` | Commit the exact current preview as a single edit with `expected` and `preview_id`. A checked preview also returns observations of the committed native state. |
| `undo`, `redo` | Use the current mounted editor history with `expected`. |
| `save` | Return exact native JSON text for the host. |
| `export` | Return content for `format` of `svg`, `python` or `r`. |

The planner supports `add_node`, `add_connection`, `set_label`, `set_style`, `move_section`, `group` and `arrange`. Each mutation uses explicit typed identities. A text match never becomes a mutation target automatically. Targeted style changes merge named native fields only, including explicit null where supported by that field. Adding a connection validates the endpoints, port direction, declared value types and connection capacity. Moving a section reuses the native operation's containment, collision and internal waypoint rules. Selected arrangement supports the native synchronous algorithms listed in Discover. Studio's regular Arrange command also offers background ELK layouts.

An expected context includes the mount identity, document identity, native revision and open generation. A normal edit, an intervening open including reopening the same values, or a different mount invalidates an older context. Mutations refuse during an uncommitted canvas gesture. Starting a new preview discards an older staged preview. Every action in the new batch is validated before staging, including visible and unlocked layer checks in Studio. The staged native document is immutable and an Apply consumes it. Undo and redo use the same rendered editor lifecycle as manual edits. Studio also records changes in its existing project history.

Keep commands, credentials and paths in the trusted host. Requests cannot execute code, open arbitrary paths, perform network calls or write files. Save returns serialized native JSON, preserving supported signed zero and other exact native values. To persist a Studio project or export PowerPoint, use Studio's existing host-managed Save or Export. Model integration and authorization policy are host responsibilities. The operation interface works without a provider.

The contract follows AnalyticsWorkstation's versioned operation discovery, explicit execution classes, and separation between proposal and application. The audit covered `R/agent_operation.R`, `R/governed_agent_execution.R` and `R/tool_contract_discovery.R` at source `594781da7f1eaf628c219eda424f65d1f002040d`. DiagramEngine owns its diagram actions and reuses the native editing store without requiring AnalyticsWorkstation.

## Qualification

Run the [headless browser witness](../studio/verify-operator.cjs) against the paired runtime assets and the [nested alignment fixture](../tests/fixtures/alignment.json). Its eight-action plan covers typed label and style edits, new connected objects, grouping, moving and anchored arrangement. It checks the exact unchanged context after refusal, a retained DOM node, one Apply event, Undo and Redo, exact native reopening and SVG label output.

The initial local Ollama Mistral 7.2B trial did not complete a model-driven edit. Its four-action plan arrived in 11.013 seconds and contained an unsupported rename action and the wrong identity type for the rename. The browser refused the batch and retained the document byte-for-byte. A narrower trial found the correct numeric identity and action payload in 4.773 seconds. Its response omitted the required actions array, and Ollama returned `done:false`. The supplied response was refused before Apply. Both cases keep provider success separate from a validated, approved edit.
