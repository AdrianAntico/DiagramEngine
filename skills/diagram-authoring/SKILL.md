---
name: diagram-authoring
description: Author and visually edit DiagramEngine diagrams with typed R/Python APIs, preserving identities and readable code round trips.
---

1. Read the installed Discover signatures and the repository contract. Use existing supplied node/edge data.
2. Create Diagram with Node, Edge and named Params; direct tables are Polars in Python, data.table in R.
3. Use explicit stable IDs. Put exact scientific quantities in metadata strings when textual precision or signed-zero representation matters.
4. Render or Export HTML. In the visual editor, use handles, property inspector, grouping and Arrange. Arrange is explicit and replaces positions.
5. Inspect the edited native value. Use the editor's R/Python export; execute the readable public constructors and compare the native model.
6. For hosts, load Assets once, use Render(assets=False), retain component instances, call Update and listen for diagramengine:change. Read actual DOM/rendered results separately from model acknowledgment.
7. Save native JSON. Host Export can also create editable PowerPoint (`.pptx`; optional R zip package). Keep JSON/code: PowerPoint edits are not imported. SVG/PNG are browser image exports, never editable diagram sources.
8. Report unsupported export/embedding limits explicitly. Use the optional existing MCP stdio tools only when an agent transport is needed; never execute workflow nodes.

Use Code(document, mode="concise") for readable source or mode="complete" for every persistent field. Both reconstruct the native document. Python Literal annotations and docs/API.md expose enum choices. Browser Fit labels explicitly enlarges leaf text boxes; Arrange then applies layout. Caption drag offsets persist in EdgeParams. Layout and fit are explicit geometry edits; ordinary Update preserves manual geometry.

For 6.0, use NodeContentParams for literal technical compartments and explicit Arrange with elk-layered for compound layout. Node.js 18+ is required for host Arrange/interchange. Browser ELK layout is asynchronous and revision guarded. Read docs/TECHNICAL-DIAGRAMMING.md before importing foreign formats; never represent bounded subset import as arbitrary format fidelity.
