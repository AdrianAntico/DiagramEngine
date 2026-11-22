# DiagramEngine in Studio and Analytics Workstation

DiagramEngine owns the native diagram, editor, rendering, layout, Motion, reconstruction and diagram-specific proposals. Analytics Workstation owns provider selection, execution, credentials and provider policy. A host supplies durable persistence and an inference callback to the existing [native editor host](../../studio/HOST.md). Electron Studio keeps its project and review interface. Neither host needs a second editor.

## Inventory from Analytics Workstation

The audited private AW base is `594781da7f1eaf628c219eda424f65d1f002040d`, tree `73be3993512913264fcd8c1228e8998159b70487`.

| Concern | Authority and behavior at the baseline |
| --- | --- |
| Configuration and provider registry | `genai_provider_registry()`, `genai_config()` and `genai_default_config()` supply provider identity, explicit model, defaults and local discovery. AW initializes configuration through `R/app_server.R`. |
| Execution | `genai_chat()`, `genai_generate()` and `genai_list_models()` dispatch to adapters in `R/genai_service.R`. Ollama uses native tags, chat and generate. LM Studio and OpenAI-compatible endpoints have separate existing adapters. |
| Credentials | `governed_provider_config()` resolves credential references under the active profile in `R/identity_connection_services.R`. AW owns the keyring and policy. The local Ollama configuration uses no credential. |
| Text, images and JSON | The Ollama adapter accepts structured output and image arrays through the native generate payload. The registry is provider-level capability information. It does not prove that a given installed model can read an image. |
| Time, usage and errors | HTTP requests have explicit timeouts and normalize replies to the AW service result. `genai_telemetry_record()` captures estimates, provider-reported tokens, timing and image diagnostics. Exact paid cost is not established by a token count. |
| Streaming and tools | Some provider records declare these capabilities. The audited JSON helpers perform synchronous, one-shot requests. The local diagram wire delivers bounded results and job progress without streaming provider tokens or executing tool calls. |
| Sessions and cancellation | The AW application owns session and profile state. The local diagram operation takes one explicit request and shares no conversation transcript or credentials. A host can terminate its isolated request process. |

Source references [provider and telemetry implementation](https://github.com/AdrianAntico/AnalyticsWorkstation/blob/594781da7f1eaf628c219eda424f65d1f002040d/R/genai_service.R) · [identity policy and credentials](https://github.com/AdrianAntico/AnalyticsWorkstation/blob/594781da7f1eaf628c219eda424f65d1f002040d/R/identity_connection_services.R) · [application startup](https://github.com/AdrianAntico/AnalyticsWorkstation/blob/594781da7f1eaf628c219eda424f65d1f002040d/R/app_server.R).

## Shared local service

In AW, the host can call `aw_diagram_ai_request()` in the installed application package. For Studio, AW's build tool assembles the same provider definitions into the optional, small `AWGenAI` R package. Its installed command reads one bounded JSON request and returns an AW receipt. The Studio bridge starts that command in an isolated R process. Launching or using the editor offline does not require AW or its Shiny runtime.

The qualified owner service is `853f45f33aeb325b32b7f7160c256a1bf0d41aff`, tree `bebb52136b5946ccd69cc0b2043d28e144b0859a`. To reproduce the optional runtime, run the owner build from a clean checkout of that commit, then install its generated package into the bundled R library. Studio's runtime verifier checks the installed provenance, exact CLI blob and response to an offline refusal before packaging. For development with an explicitly installed provider, set `DIAGRAMENGINE_AW_RSCRIPT` and, if needed, `DIAGRAMENGINE_AW_R_LIBRARY` in the trusted launcher environment. [Owner API and package build](https://github.com/AdrianAntico/AnalyticsWorkstation/blob/853f45f33aeb325b32b7f7160c256a1bf0d41aff/docs/DIAGRAM-AI-PROVIDER.md)

The trusted host sends `{"operation":"models"}` or a `generate` request with an explicitly chosen model, bounded prompt, JSON format and optional encoded image. A success receipt identifies the model, local provider, finish reason and any reported usage. `validated_json` means the owner verified a complete JSON object when a legacy provider omitted a terminal acknowledgment. DiagramEngine still checks the typed proposal. The host owns the loopback address. The renderer never chooses the endpoint or receives a credential. No cloud fallback is part of these workflows.

Assistant edits on existing diagrams take selected native records and ask for data-only actions. On a blank canvas the model returns labels and directed relationships. DiagramEngine assigns native identities and uses its own layout. Both paths preview through the revision-bound Operator and require explicit Apply. The same controller provides Undo/Redo, Save/Open and native exports. The embedded contract leaves artifact identity, persistence and revision acknowledgments to the host.

## Image conversion and visual feedback

Studio compiles the deterministic image observations into a native draft and presents it as soon as it is available. The optional model receives a bounded menu of evidence-supported corrections alongside the original image, or the prepared image after an explicit photo correction. With render review enabled, it receives an aligned comparison of the same regions in the reference and the production render. A model answer can only reorder the first native trial. The native optimizer renders that trial and compares its topology, text, geometry and style to the source evidence before accepting it. Later trials use the ordinary deterministic ordering. Cancellation retains the last validated draft. Working document edits and undo history stay under the editor's revision controls.

The report separates source and render image digests, locally reported model usage, requested ranks and the independent native application decision. This supports three matched benchmark modes without treating a proposed repair as a measured improvement. The local model sees at most one image per request, up to 2.5 MB. The two phases share a bounded deadline within the reconstruction job. [Benchmark runner](../../tools/verify_incremental_reconstruction.py)

An embedded host can send bounded image bytes and explicit model options to the same installed optimizer through `onReconstructionRequest`. It receives a validated native candidate from that worker. The mounted document and durable revision stay unchanged through preview; the host may open the reviewed candidate as a new artifact. Revision changes and cancellation invalidate late results. [Embedded reconstruction contract](../../studio/HOST.md#preview-an-image-reconstruction)

See the [installed and live qualification](../qualification/AW-DUAL-HOST.md) for native authoring, image reconstruction, and export evidence.
