# Intelligence-powered Studio qualification

## Matched local-model comparison

All rows used the installed Mistral 7.2B model on Ollama 0.1.44, the same three tasks and native document, JSON output, temperature 0, seed 42, 3,072 context tokens, a 320-token per-call cap, four threads, and immediate unload. The baseline supplied the existing operator action catalog and selected native records. Guided runs supplied compact instructions, optional owner guidance and at most one correction after a native refusal. The revised guided run also used temporary handles for selected object identities. Timings are total wall time across three tasks, with model load and subprocess overhead. GPU memory was not measured.

| Workflow | Exact tasks | Native previews | Refused attempts | Model calls | Input tokens | Output tokens | Wall time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Existing contract, one shot | 0/3 | 0/3 | 3 | 3 | 1,956 | 521 | 21.54 s |
| Initial guided, native IDs | 0/3 | 1/3 | 4 | 5 | 3,656 | 589 | 32.55 s |
| Guided with typed handles | 1/3 | 2/3 | 2 | 4 | 3,113 | 635 | 28.63 s |

The exact task renamed integer `1` and string `"1"` differently without changing their connections. The connected component used the correct endpoints, but the new node was at the document root instead of in the requested group. Exact comparison caught that semantic error even though native validation passed. The branch-and-style case was held out for the first run. After inspecting it during development, both revised attempts still refused invalid fields or IDs. The refused plans left the native document intact.

CommunicationIntelligence provided a checked evidence constraint for the exact rename task and refused guidance for the other two. ReasoningIntelligence reviewed declared dependencies in the connected-component plan. The comparison captures the combined prompt, handle and validation changes. A separate control would be needed to estimate each owner's contribution. The measured exact improvement is limited to this small set.

## Packaged Studio and deterministic checks

A separate packaged Studio run selected two nodes in the sample approval workflow and requested two renames in ordinary language. Mistral proposed both changes in one call with 704 input and 101 output tokens and 5.93 seconds of provider time. The mounted preview was exact, Apply was explicit, and project Undo/Redo and saved reopening preserved the expected values. Invalid or duplicate JSON fields and a stale plan were refused. The packaged run used a hidden isolated profile.

Injected invalid-first proposals verified that the host supplies structured feedback, requests at most one replacement and stages the correct result in the same native transaction. The tests exercised integer versus string handles, scoped endpoints, exact selected records, topology, and history. A native edit during inference canceled the result without requesting a retry.

## Targeted model recovery

The branch-and-style case was rerun as a development probe after its failure was understood. A whole-plan retry that included the first candidate repeated the invalid connection ID. After narrowing the retry to the flagged connection ID, Mistral supplied the exact requested ID in nine output tokens. The first proposal used 134 output tokens. Both calls took 11.19 seconds wall time. The host changed only the refused field, then validated the whole plan. The directed branch and scoped style edit matched the native expected output exactly. Undo, redo and native reopen passed. This is one real recovery from an observed error on a previously used case.

A fresh held-out group-and-style task ran after the correction was fixed. Mistral proposed the requested group and fill, then added a third move at coordinates that collided with the group layout. It repeated the move after feedback. Both attempts took 15.04 seconds total and generated 358 tokens. Native validation refused the whole batch and preserved the diagram. Further work should address redundant placement actions without weakening atomic validation.

Five installed operator tests covered unavailable owners, a checked CommunicationIntelligence brief, ReasoningIntelligence cycle diagnostics for declared step dependencies, and a focused provider reply that is permitted to supply only the flagged connection ID. Seventeen Studio regression tests and the eight-action mounted operator witness passed. The [comparison driver](../../studio/verify-intelligence.cjs) saves every provider response, reason for refusal, token count and actual edited footprint. The [packaged driver](../../studio/verify-studio-operator.cjs) verifies the standalone flow.

```powershell
node studio/verify-intelligence.cjs C:/path/to/evidence mistral:latest
node studio/verify-studio-operator.cjs C:/path/to/portable C:/path/to/evidence --model=mistral:latest
```

See [installed owner sources and guarantees](../architecture/INTELLIGENCE-INTEGRATION.md) and [source-bound image review](IMAGE-EVIDENCE-REVIEW.md).
