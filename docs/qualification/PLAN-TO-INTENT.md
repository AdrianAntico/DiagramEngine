# Plan-to-intent qualification

The matched comparison used Mistral 7.2B on Ollama 0.1.44, the same two selected-record tasks, one development case and one previously unseen group-placement case. All profiles used seed 42, temperature 0, 3,072 context tokens, a 320-token output cap per call and four threads. Each load used immediate release after the request. One device snapshot during inference showed the TITAN RTX with Ollama reporting a 5.3 GB loaded model at 100% GPU placement. Peak memory was not measured.

| Profile | Exact tasks | Valid native previews | Refused attempts | Calls | Input / output tokens | Wall time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Existing operator contract | 0/2 | 0/2 | 2 | 2 | 1,291 / 349 | 15.73 s |
| Structured context | 0/2 | 2/2 | 1 | 3 | 2,457 / 652 | 24.73 s |
| Structured plus CommunicationIntelligence cue | 0/2 | 0/2 | 4 | 4 | 3,503 / 912 | 34.03 s |
| Structured plus ReasoningIntelligence goal evaluation | 1/2 | 1/2 | 3 | 4 | 2,499 / 660 | 30.85 s |
| Combined owner guidance and goal evaluation | 0/2 | 0/2 | 4 | 4 | 3,503 / 912 | 33.77 s |

Structured context admitted two plans that did not match the task. One omitted the parent and the other changed an extra group record. Goal evaluation rejected both. For the development case, the sole conflicting predicate was `node.parent` with actual null and expected group `"right"`. A focused model call returned the selected group handle in eight output tokens. The corrected full plan verified exactly before and after Apply and preserved the existing topology and all unrelated records. The held-out task still failed after one whole-plan correction. It retained the wrong parent and changed an extra object.

The communication cue profiles used the same declared goal information and received a cue. Those plans introduced unsupported or incomplete operations before semantic evaluation could approve them. This small comparison supports keeping the compiled recipe quiet for this model. It does not establish a general negative effect of communication guidance. The goal-enabled profile includes a bounded repair and uses the same native checks as every other profile.

In the deterministic contract witness, both structurally valid wrong-parent plans refused with the inspected value, then passed predicted and observed checks after one replacement. Token counts and raw refusals are available from the [matched comparison driver](../../studio/verify-intelligence.cjs). ReasoningIntelligence separately qualified the same interface on batch partitioning, a non-diagram task.

The standalone packaged run used the ReasoningIntelligence profile without the extra cue. A real model produced the root-level mistake and corrected it in one field-specific retry. A deliberate manual deletion of the parent was also refused. Applying the admitted plan verified the parent, coordinates, direction, and unchanged unrelated records. Undo/Redo and exact project save/reopen passed. A first harness run reached the manual refusal but used an ambiguous text locator. The scoped status locator completed the repeat without a product change.

The final combined wheel passed seven operator tests and fifteen image tests. Seventeen Studio tests and the existing eight-action mounted regression witness also passed.

```powershell
node studio/verify-intelligence.cjs C:/path/to/evidence mistral:latest --goal-controls
node studio/verify-studio-goal.cjs C:/path/to/portable C:/path/to/evidence mistral:latest
```

See the [integration boundary and owner identities](../architecture/INTELLIGENCE-INTEGRATION.md) and [controlled skewed-raster evidence](RECTIFIED-IMAGE-EVIDENCE.md).

The dependency witness exercised two corrected plans in headless Chrome against the installed owner. Both reported that the connection action depended on the new node action. Both passed exact native scope, topology, observed-state and history checks. A separate field-map check distinguishes node and edge identities and numeric IDs from identically spelled strings. This projects dependencies on records created by the submitted actions. It does not infer scientific dependencies from existing connectors.

## Direct preview for a fully specified request

A follow-up compared the full native action vocabulary against the two actions used by the supported recipe. On a previous refusal and a new held-out task, both profiles completed zero of two exactly. Each task took two calls. Per-task elapsed times were 17.37 and 15.74 seconds for the full vocabulary and 15.18 and 14.67 seconds for the reduced vocabulary. The reduced vocabulary changed the errors without resolving them.

The packaged Studio then used **Preview exact request** for that held-out task. The current editor exposes this path through **Preview request**. It staged a node inside the selected group and a directed connection from the selected endpoint, preserving string identity `"1"` distinctly from integer `1`. A single click-to-preview observation took 2.87 seconds, including the native preview and Python validation. The run used zero model calls. Removing the parent from the staged plan refused before Apply. The original preview passed native observation after Apply, preserved unrelated records, and passed Undo, Redo, and save/reopen. This result covers the explicit recipe and is separate from the model comparison. The [packaged witness driver](../../studio/verify-studio-goal.cjs) runs it with `--exact`.
