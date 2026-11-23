# Diagram Studio Assistant

Use **Assistant** to turn a request into editable DiagramEngine objects or to improve an existing diagram. Studio runs the task against a separate native draft. You can compare the renders, apply the draft as one undoable revision, or leave the original open.

## Run a task

1. Start with a blank canvas or select the objects you want to change.
2. Open **Assistant**. For requests that need interpretation, choose an installed model under **Local model settings**. You can choose a separate vision-capable Ollama model for visual review. Use **Agent task options** to select **Whole diagram** when the task spans the page, or **Improve layout** to focus on presentation.
3. Describe the desired change and choose **Run agent**. To send actual renders to the selected local vision model, enable visual review. Studio can focus it on a measured trouble spot or send the full draft. The selection limits edits. Renders can include neighboring objects. As the agent retains verified changes, its draft preview updates while the active document stays available.
4. Review the current and proposed diagrams in **Compare rendered diagrams**. The expandable **Execution receipt** includes accepted and refused actions, available token counts, and measurements from the production renderer. Choose **Apply edits** to keep the draft. Undo and Redo work through normal Studio history.

For precise topology, try “Build a processing graph with these four exact labels: Cryostat, Detector, Quality gate, Archive. Draw only these directed links: Cryostat to Detector; Detector to Quality gate and Archive.” Studio can compile explicitly declared labels and connections directly. For a local edit, select the relevant objects and ask to adjust a specific label, style, connection, or position. Exact supported requests use native operations without consuming inference calls.

**Preview request** also supports exact operations without a provider. Try `Rename "Review" to "Final review".` with the shape selected. **Review a JSON edit plan** exposes the [documented Operator actions](../docs/OPERATOR.md).

In a larger brief, give each component one distinct title and group. Studio can recognize that title in later prose with different capitalization when it identifies one component. If two titles differ only by case, use their exact spelling. State any two-way or undirected connections explicitly. When a counted role has several possible meanings, **Clarify connections** shows the sentence and can offer a previous list of names. Confirming the list edits the request and lets you run it again.

### Check readability

Choose **Tools → Visual design → Preview layout**, or ask the Assistant to “Improve readability. Preserve every relationship.” Both paths compare production renders at 800 × 520 and show the result before applying it. The manual review can explicitly compare an alternate direction. It keeps selected shapes and connector endpoints fixed when selection protection is enabled. Locked and hidden objects, authored routes, explicit caption placements and Motion geometry constrain which candidates can be offered. For larger diagrams, **Export diagram → Editable PowerPoint → Multi-scale publication** can produce linked detail pages with a native source appendix.

### Build from prepared topology

On a blank canvas, paste declared JSON in **Assistant → What should change?** and choose **Run agent**. This runs without a model:

```json
{
  "format": "diagramengine-prepared-topology-v1",
  "title": "Telemetry delivery",
  "direction": "LR",
  "groups": ["Collection", ["Archive", 1]],
  "nodes": [["Receiver", 1], ["Observation store", "database", 2], "Review"],
  "connections": [[1, 2, "Persists", "directed"], [2, 3, "Supplies", "directed"]]
}
```

Connections and group memberships use one-based row numbers. Node rows accept a label, an optional supported shape and an optional parent group. Group rows accept a label and an optional parent group. Connections accept source, target, optional caption and optional direction. The limits are 200 objects including groups, 24 groups, 400 connections and 128 KiB of UTF-8 JSON. Studio keeps the declared order, labels and relationships and checks them against native rules before creating a reviewable draft.

### Describe a larger diagram

On a blank canvas, describe the named components, the groups that contain them, and the connections in plain language. Give each component a distinct name and repeat those names in the relationship statements. Include exact counts when you have them. For example, “Include exactly 12 components, exactly 3 groups, and exactly 13 directed connections.” A longer request can include up to 4,400 characters.

Studio checks the component inventory first, then checks relationship proposals against the numbered requirements. When exact directions and the complete connector count can be determined directly, Studio uses that evidence in place of another model call. It keeps the validated component inventory if it needs to retry a relationship proposal. The execution receipt reports the accepted counts, source requirements, and calls used. The staged path supports up to 100 objects including groups, 20 groups, and 160 connections. Review the draft against the description before applying it, especially when the request leaves relationships implicit.

## Native capabilities

| Workflow | What the agent can do |
| --- | --- |
| Construct and edit | Create a topology with native nodes, nested groups, connector directions and captions. Carry out successive scoped edits before entering layout review. One native patch can add a port and attach a connector to it. Whole-diagram scope enables native theme fields. |
| Inspect and refine | Review native records and routes. A vision model can request a production render of the whole diagram, a selection, a crop in diagram coordinates or a prepared publication page. Layout review reports measured labels, captions, crossings and coverage. Studio retains a measured repair only if it passes the original structure and visual checks. |
| Refresh from source | Open **Review updated manifest** and resolve conflicts with the native source review. Choose **Continue in Assistant** to inspect the prepared update. Applying preserves its reviewed declarations and compatible canvas edits together. |
| Animate | Inspect native Motion tracks, signals, parameters and cues. Add or replace a keyframe on an editable object, sample numerical values, and inspect the actual native frame at a named time. View or edit the result in Studio’s normal Motion controls. |
| Publish | Prepare native overview/detail or source hierarchy pages and inspect their structure. **Export prepared slides** writes editable PowerPoint, exact native JSON, slide metadata and an interactive HTML companion after you choose a destination. Use **Export diagram** for SVG and source or **Print / PDF** in the diagram editor. |
| Reconstruct an image | Paste, drop or select a reference in **Image** and convert it. Studio uses its deterministic strategy while source-confirmed connector repairs remain. If a vision model is selected, Studio considers its advice when distinct alternatives and time remain. Review the editable draft and use **Use this diagram** to adopt it. |

Studio owns Open, Save, project history, conflict choices and output destinations. Apply checks the project revision and native rules again. A stale draft, unsupported action, lock, or disabled connection setting can refuse a change. Select all affected descendants when moving a container. If follow-up inference stops, the last verified draft remains available for review. Cancel keeps the active revision.

## Model and data boundary

Diagram Studio calls the installed AWGenAI service for model catalogs and bounded structured completions. AWGenAI reuses AnalyticsWorkstation's provider registry, HTTP adapters, vision detection, and response accounting. The Windows package includes the shared service and runs it independently. [Workstation provider contract](https://github.com/AdrianAntico/AnalyticsWorkstation/blob/main/docs/DIAGRAM-AI-PROVIDER.md)

Ollama discovers installed local models on loopback. A trusted launcher can also provide `AWGENAI_LM_STUDIO_BASE_URL` for a local LM Studio endpoint ending in `/v1`. This bridge currently qualifies LM Studio text requests against a controlled local responder. Remote and paid providers remain outside this standalone interface. The bridge receives no account credentials. Studio displays phase-by-phase progress while the provider completes each request, and cancellation closes the owned request.

The agent has up to four inference calls and a 105-second job budget. Model-assisted editing supports up to 50 nodes and 50 connectors per draft. The measured layout review can examine up to 75 nodes and 150 connections. If the renderer cannot assess the whole frame, Studio keeps the existing layout. The execution receipt distinguishes provider time, render time, prompt size and completed stages. [Agent evaluation](../docs/qualification/AGENT-EFFECTIVENESS.md) · [Layout and routing qualification](../docs/qualification/STUDIO-VISUAL-QUALITY.md)
