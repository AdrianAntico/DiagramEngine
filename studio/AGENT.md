# Diagram Studio Assistant

Use **Assistant** to turn a request into editable DiagramEngine objects or to improve an existing diagram. Studio runs the task against a separate native draft. You can compare the renders, apply the draft as one undoable revision, or leave the original open.

## Run a task

1. Start with a blank canvas or select the objects you want to change.
2. Open **Assistant**, then **Local model settings**. List the models and select an installed model. You can choose a separate vision-capable Ollama model for visual review. Use **Agent task options** to select **Whole diagram** when the task spans the page, or **Improve layout** when labels, relationships and authored connector waypoints must stay intact.
3. Describe the desired change and choose **Run agent**. To send actual renders to the selected local vision model, enable visual review. Studio can focus it on a measured trouble spot or send the full draft. The selection limits edits. Renders can include neighboring objects. As the agent retains verified changes, its draft preview updates while the active document stays available.
4. Review the current and proposed diagrams in **Compare rendered diagrams**. The expandable **Execution receipt** includes accepted and refused actions, available token counts, and measurements from the production renderer. Choose **Apply edits** to keep the draft. Undo and Redo work through normal Studio history.

For precise topology, try “Build a processing graph with these four exact labels: Cryostat, Detector, Quality gate, Archive. Draw only these directed links: Cryostat to Detector; Detector to Quality gate and Archive.” Studio can compile explicitly declared labels and connections directly. For a local edit, select the relevant objects and ask to adjust a specific label, style, connection, or position. Exact supported requests use native operations without consuming inference calls.

**Preview request** also supports exact operations without a provider. Try `Rename "Review" to "Final review".` with the shape selected. **Review a JSON edit plan** exposes the [documented Operator actions](../docs/OPERATOR.md).

## Native capabilities

| Workflow | What the agent can do |
| --- | --- |
| Construct and edit | Create a topology with native nodes, nested groups, connector directions and captions. Carry out successive scoped edits before entering layout review. One native patch can add a port and attach a connector to it. Whole-diagram scope enables native theme fields. |
| Inspect and refine | Review native records and routes. A vision model can request a production render of the whole diagram, a selection, a crop in diagram coordinates or a prepared publication page. Layout review reports measured labels, captions, crossings and coverage. Studio retains a measured repair only if it passes the original structure and visual checks. |
| Refresh from source | Open **Review updated manifest** and resolve conflicts with the native source review. Choose **Continue in Assistant** to inspect the prepared update. Applying preserves its reviewed declarations and compatible canvas edits together. |
| Animate | Inspect native Motion tracks, signals, parameters and cues. Add or replace a keyframe on an editable object, sample numerical values, and inspect the actual native frame at a named time. View or edit the result in Studio’s normal Motion controls. |
| Publish | Prepare native overview/detail or source hierarchy pages and inspect their structure. **Export prepared slides** writes editable PowerPoint, exact native JSON, slide metadata and an interactive HTML companion after you choose a destination. Use **Export diagram** for SVG and source or **Print / PDF** in the diagram editor. |
| Reconstruct an image | Paste, drop or select a reference in **Image** and convert it. Use the existing local AI-assisted reader to ask a vision model to prioritize source-supported corrections. Review the editable draft and use **Use this diagram** to adopt it. |

Studio owns Open, Save, project history, conflict choices and output destinations. Apply checks the project revision and native rules again. A stale draft, unsupported action, lock, or disabled connection setting can refuse a change. Select all affected descendants when moving a container. If follow-up inference stops, the last verified draft remains available for review. Cancel keeps the active revision.

## Model and data boundary

Diagram Studio calls the installed AWGenAI service for model catalogs and bounded structured completions. AWGenAI reuses AnalyticsWorkstation's provider registry, HTTP adapters, vision detection, and response accounting. The Windows package includes the shared service and runs it independently. [Workstation provider contract](https://github.com/AdrianAntico/AnalyticsWorkstation/blob/main/docs/DIAGRAM-AI-PROVIDER.md)

Ollama discovers installed local models on loopback. A trusted launcher can also provide `AWGENAI_LM_STUDIO_BASE_URL` for a local LM Studio endpoint ending in `/v1`. This bridge currently qualifies LM Studio text requests against a controlled local responder. Remote and paid providers remain outside this standalone interface. The bridge receives no account credentials. Studio displays phase-by-phase progress while the provider completes each request, and cancellation closes the owned request.

The agent has up to four inference calls and a 105-second job budget. The current editable draft limit is 50 nodes and 50 connectors. Long or complex requests may need a smaller scope. Render comparison uses native SVG measurements, with incomplete search reported explicitly. The execution receipt distinguishes provider time, render time, prompt size and completed stages. Complex image interpretation, composed-layout quality and call reliability vary by model. Manual authoring and deterministic reconstruction remain available without a running model. [Frozen tasks and qualifications](../docs/qualification/AGENT-EFFECTIVENESS.md)
