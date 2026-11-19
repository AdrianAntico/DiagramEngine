# Adaptive Studio qualification

The packaged Studio combined an exact group-placement edit with a separate typed rename, fill, and connection transaction. The actual editor refused a missing selected reference and a manually changed parent, and preserved the original state before Apply. Confirmed plans used zero model calls. The grouped edit passed Undo, Redo, and exact save/reopen. The multi-action preview recorded seven satisfied checks and verified the committed result. The packaged run observed 425 ms for one warm multi-action preview and 2.88 seconds for the first grouped preview. These are single observations.

A separate packaged request declared two new root nodes and the connector between them, with no existing selection. Studio compiled the three operations, checked 17 requirements, left all prior records exact and applied the new workflow as one undoable edit. The native direction, coordinates, ID dependencies and observed state were checked after Apply.

## Matched native Chrome cases

The [comparison driver](../../studio/verify-adaptive-controls.cjs) ran on installed, byte-checked browser assets with the same native goal contract in both routes. The fixed route used Mistral 7.2B, seed 42, temperature zero, up to two calls per case, a 3,072-token context, a 320-token output cap per call, and four threads. The adaptive route used direct native previews for fully specified edits and stopped on ambiguity.

| Held-out case | Adaptive | Fixed guided model |
| --- | --- | --- |
| Quoted typed rename | Exact, 396 ms | Refused an extra connector on both attempts, 14.22 s |
| Reverse branch and neighbor fill | Exact, 376 ms | Exact, 7.20 s |
| Two selected nodes with the same label | Asked for clarification, 0.4 ms | Refused structurally invalid guesses, 14.85 s |

Adaptive used zero calls and tokens. The fixed route used five calls, 4,261 input tokens and 668 output tokens. All refused plans kept the native document intact. Completed cases were checked against the same exact native oracle and inspected through Undo and Redo. One Ollama process sample showed a 5.3 GB model with 100% GPU placement. Peak memory and broad generalization were outside this test.

The first exact branch-and-fill preview passed native construction and failed the declared precondition check. The connection-existence fact had been omitted from the preview's inspection request, leaving no evidence that the ID was unused. The final workflow checks that fact separately before and after the edit. Its executable test covers the combined operation.

## Ordinary-language editing and bounded repair

The packaged app used the explicitly selected local Mistral model once to rename two selected nodes from an ordinary-language request. Native preview and Apply matched both requested labels and every unrelated record. Source retention, Undo/Redo, save/reopen and stale preview refusal passed. The provider reported 666 input and 101 output tokens. CommunicationIntelligence reported silence. This case used manual review and a test oracle for intent, since its wording was outside the compiled grammar.

For a checked model plan, the [direction-repair witness](../../studio/verify-direction-repair.cjs) induced a native-valid connector with the wrong direction. Studio identified the single contradicted edge predicate and asked for the declared direction at one typed action. A reply with an extra field refused. Two unmet requirements also refused the field-only repair. The accepted response passed the complete preview, observed-state check, Undo, Redo and exact reopen. The installed transport used fixed provider replies for this witness.

## Evidence-backed strategy preference

ReasoningIntelligence 0.3.0 and EpistemicIntelligence were built and tested separately. A controlled batch workload on three matched cases selected the independently better eligible option. Budget, cohort and insufficient-evidence controls kept the default. The historical Studio comparison only had two matched cases and produced no preference. The active Studio editor still uses one explicitly selected local model and keeps per-attempt receipts available for inspection. Adaptive model selection from accumulated production outcomes remains unqualified.
