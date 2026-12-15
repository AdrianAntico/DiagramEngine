# Diagram Studio

Diagram Studio is the Windows editor for DiagramEngine diagrams. Build with shapes, connectors, groups, ports, labels, and rich diagram content. Use **Diagram** for visual edits, **Code** for R or Python, **Split** to work with both, or **Image** to paste, convert, or compare a reference.

[Start from a Windows checkout](#start-from-a-windows-checkout) · [Try the one-week evaluation](EVALUATION.md) · [Manual authoring](MANUAL-AUTHORING.md) · [Layers and shape libraries](ADVANCED-AUTHORING.md) · [Windows acceptance](ACCEPTANCE.md)

## 0.3.0 Preview on Windows x64

Run **DiagramEngine Studio.exe** from the complete portable folder or use the per-user setup. The preview keeps its own profile, recent files and recovery under %APPDATA%/Diagram Studio Preview 0.3. It does not migrate older projects. Work on a copy if you need to keep the original. Uninstall leaves your profile intact.

1. Choose **Approval flow**, **Team map** or **Services**. Edit a label, then save a project and reopen it with **Open project**. Choose **PowerPoint** for editable slides or **Export diagram** for a shareable SVG. In the Save dialog, change the file type to export a PNG, PDF, interactive reader or source file.
2. For a long process, clear the selection and run **Arrange**, then **Fit**. Studio folds simple left-to-right paths and terminal branches when that improves fitted scale by more than 15%. Bends use editable ports. Undo reverses the arrangement. Select all first for ordinary layered layout. Groups, annotated links and manually routed diagrams keep the standard layout behavior.
3. **V8 in 3D** creates a working copy in the profile's Examples folder. Edits save there. Return via **Close 3D view** and use recent files to reopen the copy.

The Windows standalone build includes an isolated Python runtime for source execution, reconstruction and PowerPoint. The editor-only build needs an external Python for those features. R source execution needs a separate R installation. Use **Save scene copy** to share editable 3D JSON. Edits continue in the original file. Compiled HTML is read-only. Night mode changes the workspace independently of the diagram's publication colors.

For standalone Windows x64, use the embedded Python 3.12.10 distribution in RUNTIME/python with Lib/site-packages enabled in python312._pth. Install the freshly built DiagramEngine wheel and the packages in `studio/standalone-requirements.txt` there with pip --target and --no-compile. From the repository root run `npm --prefix studio run build`, then `node studio/package-windows.mjs PORTABLE RUNTIME --python-only`. Use new absolute paths.

To build the installer from a new portable folder (editor-only or verified Python-only runtime), set `MAKENSIS` to the NSIS 3 compiler and run `node studio/setup-windows.mjs PORTABLE NEW_SETUP_EXE`. Interactive setup creates a separate Start menu shortcut. Silent setup only extracts the preview and uninstaller.

## Let a local agent edit the open diagram

Open a 2D project and select **Live agent → Allow live edits**. Choose **Copy session path** and give that path to a trusted local client. Studio does not start a model or send the diagram to a hosted service. The session file contains a private credential. Never paste its contents into a prompt or commit it.

### Work from an image

For [editable vector tracing](LOCAL-STUDY.md), connect a shared image on a blank canvas and select **Reconstruct image** in the footer. Standard uses the CPU without an AI account. Optional AI modes can suggest region names.

1. Open a blank project and use **File → Import reference**. Select a PNG, JPEG or WebP. With multiple files, choose the image under **Reference files**.
2. Choose **Live agent**, confirm the filename, check **Share the selected image with the agent**, and allow edits. Sharing starts off for every connection. The credential lets the client read the approved image even after you return to Diagram view. Only share with clients you trust.
3. Ask your agent to read `reference`, then inspect the diagram, preview and apply small batches and compare `render` with the original. The first operation returns the image as base64. The second returns a diagram-only SVG. The original stays in the project as a reference. Stop the connection to revoke further reads. This cannot recall a copy already received.
4. Use **Fit** to view the drawing and **Save project** to keep it editable. To share only the drawing use **Export diagram**.

For gauges and fine details, `add_node` accepts `shape: "sector"` with clockwise `sector_start` and `sector_sweep` in degrees and `sector_inner` as a radius fraction. For `shape: "path"`, use space-separated M, L, C and Z commands with coordinates normalized to 0–1 inside the shape. Use `vertices` for polygons, `z_index` for stacking and `style` for native paint settings. A drawn path is artwork. Use `add_connection` when a line needs to follow a moved endpoint. The agent supplies the visual interpretation.

### Connect a client

In PowerShell, from the portable folder, use the clipboard path to inspect the canvas.

```powershell
$session = Get-Clipboard
.\studio-agent.cmd $session discover
.\studio-agent.cmd $session inspect
```

The command accepts JSON on standard input. With Node, use the same client directly. Save this example as `add.cjs` beside the portable executable and run `node add.cjs "$session"` on a blank canvas.

```js
const request = require("./resources/app/dist/live-client.cjs");
const send = async (operation, fields = {}) => {
  const reply = await request(process.argv[2], {operation, ...fields});
  if (reply.error) throw Error(reply.error);
  return reply;
};
(async () => {
  const {expected, nodes} = await send("inspect");
  if (nodes.length) throw Error("Start with a blank diagram.");
  const actions = [
    {action_type:"add_node", id:"request", label:"Request", x:40, y:120},
    {action_type:"add_node", id:"review", label:"Review", x:340, y:120},
    {action_type:"add_connection", id:"link", source:"request", target:"review"}
  ];
  const plan = await send("preview", {expected, actions});
  console.log(plan.changes);
  await send("apply", {expected, preview_id:plan.preview_id});
  await send("fit");
})().catch(error => {console.error(error.message); process.exitCode=1;});
```

**Pause agent** invalidates a pending preview. An already committed batch stays in project history. Edit the canvas normally, then select **Resume agent**. The client must inspect again, respect the changed records and preview a new plan. A policy for a cooperative client is to poll `status` while paused, then replan using the new `expected` value. Studio does not restart an exited client. Each batch has at most 20 actions. Use **Undo** to reverse a batch and **Stop** to revoke access.

The bridge binds only to loopback while enabled. One trusted client per session is intended. The client can read diagram data and apply edits without a confirmation for each batch. Pause between batches for manual review. Saving projects, exporting files, running source, changing projects, resuming and interacting with 3D remain under desktop control.

## Start from a Windows checkout

From a DiagramEngine checkout on Windows with Node.js 22.12 or newer, its bundled npm, and Python 3.11 or newer:

Double-click **Start Diagram Studio.cmd** in the repository folder, or run the same setup from a terminal:

```powershell
node studio/start-windows.mjs
```

The first run installs the checkout's Node lockfiles and pinned Electron, builds Studio, and installs the matching DiagramEngine Python package into a private virtual environment. This enables technical manifest import, Python source builds, visual design, reconstruction, editable PowerPoint, rendered review, and MCP without manually configuring Python libraries. Cold setup may need the npm registry, Electron release downloads, and the Python package index. Access to an installed Chrome or Edge browser enables quality-reviewed publication.

The checkout has its own Studio profile for recovery, appearance, and recent projects. The launcher prints the profile and Python paths. The managed Python environment stays in a short per-user path to support Windows native libraries. Later runs reuse a healthy environment for identical package bytes and reuse locked Node dependencies. Use a checkout with its own writable `node_modules` and `studio/dist` directories.

Add `--check-only` to check Node, Python, paired checkout assets and browser discovery before downloading or building. Add `--prepare-only` to install without opening a window, or `--editor-only` to skip managed Python setup. The editor-only launch can create, edit, save, reopen, and export native JSON, SVG, and source. If you set `DIAGRAMENGINE_PYTHON`, setup checks that the installed Python package matches the current checkout. For a distributable folder, see the [portable build](#build-the-portable-folder).

## Night mode

Use **Night mode** in the top bar, or find it through **Commands**. It darkens workspace controls, the code editor, inspector and dialogs, and requests matching native application appearance from Electron. The choice is remembered on this computer; a first launch uses the operating system's color preference. The setting is applied before page styles load.

Night mode is an editing-interface preference. To restyle the diagram itself, use **Visual design** or edit its ThemeParams. Older builds kept the Night mode switch under File as Dark appearance.

## Open, edit, and save

1. [Start Studio from a Windows checkout](#start-from-a-windows-checkout) or launch `DiagramEngine Studio.exe` from its portable folder. The blank canvas offers **Add first shape**, **Start from template**, and **From image**. Choose **Start from template** to browse 20 editable diagrams. Try a design, inspect the preview, and choose **Use template**. Undo returns to the blank canvas. Use **Open project** to resume existing work or **File → New from sample** for an editable example.
2. On an empty canvas choose **Add first shape** and give it a label. With that shape focused, **Shift+Enter** adds the next named shape and its connection together. Use **Add connection** to choose endpoints and ports separately. Double-click a label to edit it or drag nodes to position them. **Properties**, **Arrange**, and **Fit** work on the same editable canvas.
3. Select a shape or connection and open **Properties** for labels, dimensions, appearance, ports, and arrowheads. **Quick styles** formats the selection. **Organize selection** groups, aligns, distributes, or reorders it. In **Canvas tools**, use **Copy appearance** and **Apply appearance** to reuse styling. Choose **Apply** in Properties before selecting another object.
4. Use **Save project** to retain source, references, visual edits, and recent diagram and source history in a `.destudio` file. A new save suggests the diagram title as its filename. Choose **Open project** to resume. To start from a native DiagramEngine file, select it using **Open project**. Studio opens a new draft and preserves the original diagram file.
5. Use **Export diagram** to save a vector PDF, an interactive HTML reader, SVG, native JSON, R or Python source, Mermaid, Graphviz, draw.io, or editable PowerPoint. PDF and SVG publish visible layers. PDF fits the current diagram to one A4 page and picks its orientation from the drawing. For Letter paper or a different orientation, open **Canvas tools → Print / PDF**. Embed linked images before printing. The HTML reader includes the native diagram and opens offline with embedded images. Show all layers before exporting a reader. Editable PowerPoint writes the deck and companion JSON files together and needs Python with DiagramEngine's slides dependencies.

Use **Open project** or **File → Import diagram as new project** to open a supported draw.io file, directed Graphviz DOT, Mermaid flowchart or BPMN drawing. Studio imports supported objects and relationships into an editable new project. When a file includes a matching DiagramEngine companion, Studio restores its original native data. If an external editor changed a file containing that companion, Studio asks before importing the external drawing as a separate copy.

Undo and Redo keep your current view while editing one diagram. When an operation replaces the entire diagram, such as applying an image reconstruction, history restores the destination diagram's authored view.

Use **Commands** (Ctrl+Shift+P) and search for `technical manifest` or `editable PowerPoint` to find the respective Open or Export action. Studio announces active source reading or publication in its status bar. Editing resumes when the action finishes or is cancelled.

The visual editor, save/reopen, and source generation work without R, Python, or Shiny installed. Running handwritten source needs the corresponding installed DiagramEngine package. **Build diagram** explicitly executes trusted source with your operating-system permissions. Studio can generate source from the current diagram and replay compatible visual overrides after a rebuild. Conflicts leave your prior diagram intact.

### Open a technical manifest

Choose **File → Open repository** to select a local checkout and find supported manifests at its root or YAML workflows under `.github/workflows/`. Choose one when several are available. **Open project** (Ctrl+O) also accepts a local `go.mod`, `go.work`, `pyproject.toml`, `package-lock.json`, `npm-shrinkwrap.json`, supported Kubernetes manifest, or GitHub Actions workflow.

Studio opens an editable draft from those declarations. For ordinary-sized graphs it tries native layouts and measures label and connector clarity in a local browser before adopting an improvement. It retains the parsed draft when review is unavailable or no candidate qualifies. If a full fit would make dense labels too small, Studio can start near the project root. Use **Fit** to see the whole diagram. The input file remains unchanged. Every retained node and connector still represents the original declaration with its source identity and evidence. The file is read as data without running build commands or project code.

Use **Save project** to keep the draft. For dense graphs, **Export diagram** can produce a deeper reviewed publication when that export option is available. Use **Review updated manifest** for a named Go module, Python project, npm root, Kubernetes workload view or GitHub Actions workflow. Studio checks source compatibility, puts declaration changes before generated positions, and keeps compatible canvas edits through one undoable update. Competing edits have the same choices as a source build. [Source build review](#review-a-source-build)

Use a matching Python installation, with `diagramengine[python-project]` for Python manifests, `diagramengine[kubernetes]` for Kubernetes YAML and `diagramengine[workflows]` for GitHub Actions. Repository opening uses the importers' default views and input limits. Use the source publication workflow to refresh entire native publications or select an imported source scope. [Source publication](../docs/SOURCE-HIERARCHY.md#publish-directly-from-a-local-source), [GitHub Actions workflow intake](../docs/GITHUB-ACTIONS-SOURCE.md)

### Set up Python for the evaluation

The default checkout launcher sets up Python for the complete evaluation. To use your own interpreter, install the matching checkout and extras into that environment, then set DIAGRAMENGINE_PYTHON to its full executable path. Set DIAGRAMENGINE_RSCRIPT to a full Rscript path with DiagramEngine installed for R source builds.

To connect a coding agent, point its stdio configuration at the Python executable printed by setup, with these arguments. Choose an explicit workspace that contains the inputs the tools should access.

```powershell
& "C:/path/printed/by/setup/python.exe" -m diagramengine --workspace "C:/path/to/workspace" mcp
```

### Apply a visual design

Choose **Visual design** beside the project history controls or find it in **Commands**. Pick a profile, optionally tune the body size and heading scale, then choose **Preview design**. The side-by-side comparison uses two native readers. Use **Keep current colors and effects** for a typography-only pass, or **Use profile spacing for future layouts** to stage the preset's spacing. Spacing takes effect when you explicitly arrange the diagram. Caption and note sizes follow the native typographic scale.

Select objects before opening the dialog to preserve their existing style records. Studio also protects records in locked or hidden layers. Protected objects may inherit colors from a changed diagram theme. Hidden layers stay out of the comparison. **Apply design** keeps the geometry, ports, relationships, and supplied data, and adds one undoable project edit. Choose **Fit labels** on the canvas if an enlarged technical label needs more room before export. Choose **Save project** to persist the design.

The visual comparison displays up to 350 visible nodes, 700 visible connections and 4 MiB of native JSON per view. Larger diagrams show a summary and can still be restyled within the normal Studio project limits. The design uses the installed DiagramEngine Python package. R and Python users can apply the same native style records through [DesignParams and Restyle](../docs/DESIGN-SYSTEMS.md).

### Analyze dependencies

Select the directed connectors whose arrows carry a dependency, then choose **Dependencies** or search **Commands** for **Analyze dependencies**. Choose which end is the prerequisite. Select nodes before opening the dialog to review several together, choose one declared endpoint from **Targets**, or inspect the whole selected graph for a prerequisite-first order and cycles. Select an independent node by itself to check its order without adding connectors.

The results identify prerequisite and downstream paths with their exact connectors. A required cycle shows a closed witness, and withholds the order. Choose **Locate** to select and frame the exact object in the read-only preview. Numeric and string identities are distinct. Studio uses the installed DiagramEngine Python package and preserves the project, canvas selection, and history. The Locate preview uses the same size limit as Visual design. [Native dependency analysis](../docs/DEPENDENCIES.md)

### Review a source build

In **Code** or **Split**, choose **Review build** to compare the current canvas with the proposed diagram before applying it. The list identifies changed objects by their native IDs. A numeric ID such as `1` and the string `"1"` appear separately. Choose **Locate** to frame a changed object in both previews.

If a build finds competing edits, Studio shows the previous source, current canvas, and newly built values. Keep the canvas value where supported, or accept the new source for the conflicting edit. Compatible edits carry through. For competing connector attachments, the choice applies to both endpoint identities, both port names, and direction together. The canvas choice is available when the attachment can be validated, including its named ports. Other changes on the connection, such as its caption or styling, are reviewed separately. A coordinate choice can keep the canvas position along the contested axis if the node has the same parent in all three revisions. Independent position edits on the other axis can carry through. A changed parent, removed record, or conflicting order can make the canvas change unsafe to replay.

When both versions change the same top-level metadata key, the review shows that key's competing values. A choice affects only that key and retains independent source provenance and canvas annotations. An absent entry and an explicit null are displayed separately.

If both versions choose different shapes for a plain node, **Shape geometry** shows the competing forms in the two previews. One choice keeps the shape with its path, vertices, clipping, sector geometry and image settings. Compatible changes to text, positioning and styling still carry through.

Choose **Apply build as one edit** to accept the proposal. Undo and Redo use the project history. Cancel leaves the canvas intact. Start a fresh review if the project changes before Apply. The side-by-side preview supports up to 350 nodes, 700 connections and 4 MiB of native JSON per diagram.

PowerPoint editable objects and fidelity are documented in the [PowerPoint guide](../docs/POWERPOINT.md). For native diagram documents with multiple pages, use the [DiagramEngine library APIs](../docs/API.md) and the document editor. Studio's project shell opens one diagram at a time.

## Explore large diagrams

Choose **Explore groups** to see one level of the existing diagram. The **Navigate** panel lists that level’s objects. Open a group to see its direct contents, or use the breadcrumbs to return to a parent. Group headers stay readable in the overview while detailed shapes appear as you open their group.

Dashed lines summarize declared connections between visible groups. Switch to **Connections** to see each actual link between branches or outside the current group. Open a connection to inspect its original endpoints. **Back to level** restores the previous view, and **Return to full diagram** restores the original camera and selection. The **Find** panel still searches the whole diagram by label or typed ID.

Use **Edit** beside a shape to open its regular properties. Edits apply to the same native diagram and use the usual Undo, Redo and Save. Navigation views are temporary and publication still uses the full diagram.

## Publish a multi-page diagram

Choose **Export diagram**, select **Editable PowerPoint**, and choose **Linked slides** for linked levels of detail. The deck and HTML reader share the same native overview, component and relationship views, and exact original appendix. Search for original objects and trace their connections in the reader. This workflow uses the installed DiagramEngine Python package with its slides dependencies and the Node runtime embedded in Studio. [Multi-scale publication guide](../docs/MULTISCALE-PUBLICATION.md)

Choose **Review the layout** to compare rendered source layouts before the same export. Choose **Briefing** to favor opening-page readability, **Relationship tracing** to favor fewer links to reach editable connectors, or **Balanced** for the default review. Keep the `.review.json` decision report with the deck and companions. The Python environment needs `diagramengine[slides,preview]` and installed Chrome, or Edge with `DIAGRAMENGINE_PREVIEW_CHANNEL=msedge`. [Quality-reviewed publication](../docs/SOURCE-HIERARCHY.md#select-a-quality-reviewed-publication)

### Print a single diagram

Use **Canvas tools → Print / PDF** to choose paper size and orientation. Clear **Include shadows and glow** for line art. The authored drawing keeps its effects. Print keeps standard shape contours, text and connectors as vectors. Soft shadows use raster effects in PDF, and embedded photographs remain raster images.

When **Export diagram → PDF** fits a label below 8 pt on A4, Studio shows its measured size before saving. Choose **Keep one page** to preserve the authored view, or **Create linked pages** for an overview and detail sheets with the original drawing in the appendix. The result identifies pages that still contain small type. Show all layers to enable linked pages. Cancel leaves the destination empty when exporting to a new filename.

### Publish grouped diagrams

For a diagram with two to eight declared top-level groups, or distinct sections inside one unconnected outer group, choose **Export diagram**, select **Editable PowerPoint**, then choose **Overview and group details**. Studio uses the maintained [overview/detail builder](../examples/overview-detail-publication.py) to produce a projected overview, one detail page per group and the exact original diagram as an appendix. The original Studio project stays intact. The overview inherits source theme colors and the theme font. Detail pages retain authored object styles.

For an ungrouped diagram with two to eight independent workflows, choose **Overview and workflow details** in the same dialog. Each workflow includes shapes joined by connections in either direction. An isolated shape counts as its own workflow. Detail pages keep authored spacing, connections, and route waypoints together. The overview uses the first shape label in each workflow.

For one connected ungrouped diagram with 9–75 shapes and at most 300 connections, choose **Overview and section details**. The export splits the diagram using authored positions, estimated slide fit, and the number of connections that cross each proposed split. The overview shows the count and direction of connections between sections. The detail pages contain the shapes and internal connections for each section. The original appendix carries the complete graph, including every individual connection that crosses sections. Review the result at your intended display size.

In the exported HTML reader, select an overview shape and choose **Open selected section**. Use **Back to overview** from a detail page. These actions fit the destination to the reader canvas and leave the document unchanged. The Page menu still reaches every page, including the original appendix.

Show every declared layer before this export. Locked visible layers are supported. Keep the `.pptx`, `.diagram.json`, `.slides.json` and `.html` reader together. The native companion is a DiagramEngine document usable through R/Python and the document editor. **Single diagram** keeps the ordinary export available. Choose an unused output basename. Companions publish before the deck; a process crash can leave orphan companions.

## Arrange the workspace

Use **New**, **Open project**, or **Save project** from the top bar. In **Diagram**, the canvas keeps common commands close. Add a node or connection, select a native object, and use **Edit label** or **Object properties**. Drag resize handles to change shape geometry. Select a connector to change its endpoints. Grouping, arrangement, path tools, and playback are under **Canvas tools**. **Tools** in the project bar opens Visual design, dependency analysis, and keyboard shortcuts.

The authoring dock keeps **Layers**, **Shape library**, **Find**, and **Properties**
beside the canvas in wide windows and below it in narrow ones. Use **Hide panel**
for more drawing room. Find accepts labels, typed IDs, and layer names. Select
a result to focus it, then open Properties to edit it.

Drag the dock divider or use **Left** and **Right** with the divider focused.
Use **Up** and **Down** when the dock is below the canvas. **Shift** makes
larger adjustments. Studio remembers the active panel, the separate dock
proportions, Split and Image sizes, and open Properties sections in your
profile. Switching dock panels keeps the viewport, selection, and applicable
Properties draft. Scroll the code, source image, or Properties pane independently. **Fit** frames the diagram for the current canvas size. See the [professional workspace checks](PROFESSIONAL-WORKSPACE.md).

Use **Edit properties** next to a Find result to select that object and focus its
label without moving the canvas. **Ctrl+Enter** (or **Cmd+Enter**) does the same
from a focused result or a search with one match. Use ordinary **Enter** when
you want to select and frame the object on the canvas.

Prefix a query with `edge` to search connections by endpoint name, connection
label, ID, or layer. For example, `edge Review` finds connections incident to
Review even if they have no caption. The exact `edge number …` and `edge string …`
forms still select by typed connection ID.
Use **Up** and **Down** to move through the visible matches. **Escape** returns
from a result to the search box and from the search box to the canvas.

Choose **Find inside** on a group result to search its descendants and the
connections between them. You can drill into a nested group, search its parent,
or return to the whole diagram. Scoped search keeps the canvas and selection in
place. Search the whole diagram for connections that cross the group boundary.

Select a source and use [Add connected shape](CONNECTED-AUTHORING.md) to place
and wire a new shape with one undoable edit. Use [Preview slide layout](SLIDE-LAYOUT.md) to compare publication-scale readability before reflowing a wide diagram. In the Diagram workspace, press F6 or Shift+F6 to move between the panel tabs, diagram tools, canvas, and open panel. Use **Commands** (Ctrl+Shift+P) to find an available project, diagram, or selection action. Type part of its name, then use the arrow keys and Enter. Project actions from the File menu are available with the menu closed. Open source file, Generate from diagram, Build diagram, and Review build reveal the Code workspace when its controls are hidden. Save and source-execution confirmations still apply. Tab reaches individual controls, and the arrow keys switch authoring panels. Within the Diagram workspace, Ctrl+F focuses Find. In Find, Down Arrow moves to the first available result, Enter selects a single match, and Escape returns to the canvas. On the canvas, F2 edits the label of the selected node or connector. In Find, use `number 1` or `string 1` for exact typed identities. Prefix with `node` or `edge` to distinguish object kinds. Ctrl+Alt+P opens Properties, and Ctrl+Enter applies staged single-object or diagram properties. Adding a port focuses its identity field. See [Refine connector routes](ROUTE-EDITING.md) for pointer and keyboard waypoint editing.

## Reconstruct from a reference

Paste a copied image with Ctrl/Cmd+V outside text fields, or open **Image** and paste, drop or select a file. Choose **Convert image**. Studio shows the first editable candidate beside the reference while it checks refinements locally. Choose **Stop and edit draft** to keep the best available version. Click a shape to edit it, or open **Review findings** to examine a specific question. You can add another reference while the draft stays open. Studio asks before switching away from or discarding an edited draft. Choose **Use this diagram** when the draft is ready. It becomes the diagram that Save and Export act on. To save the original separately, switch back to **Diagram** first. Undo restores the previous diagram and source. If the reader finds no supported structure, Studio reports why and keeps the current diagram and image available. [Incremental workflow and evidence](../docs/INCREMENTAL-RECONSTRUCTION.md)

For a photograph or paper scan, open the image preparation options and select **Normalize uneven lighting on paper or a whiteboard** before conversion. Studio can recover slanted four-sided shapes across small breaks in the ink. In a faithful editable draft, open **Review findings** and choose **Shapes and groups** to inspect a suggested rounded outline alongside the source crop. **Add measured outline** creates an editable polygon in the measured position. You can label it, use it as a connection endpoint, or undo it. Handwriting, missing shapes and arrow direction can still require manual review.

For a measured route at a crossing, open **Review findings → Connections**. Follow both endpoints in the source image. Use **Trace … in the original** where available, then choose **Add route …** only if the source confirms that relationship. This adds an editable connector and its attachments to the draft in one Undo step. If an endpoint has moved or the evidence is ambiguous, use the native connection tools to make the correction yourself.

You can edit the first draft while refinement runs. Compatible corrections appear on the same canvas and remain present when you undo or redo your own edits. Studio keeps the draft you were editing when a later correction conflicts with your changes or arrives during an unfinished gesture or text edit.

For advanced controls, choose **Conversion options**, then **Reconstruct from image**. The reader detects closed boxes, rounded rectangles, diamonds and axis-aligned ovals. It reads supported visible nesting and straight arrows with independently visible heads and endpoint contacts. Windows OCR reads labels when the system has an OCR language installed. Check the proposed labels and arrows against the image. [Independent reference results](../docs/qualification/INDEPENDENT-FLOWCHARTS.md)

**Convert image** prepares large JPEG and WebP photographs automatically, up to 16 megapixels and 8 MiB. For a large PNG scan of paper, open **Conversion options**, select **Normalize uneven lighting on paper or a whiteboard**, then convert. Studio keeps the original image in the project and traces findings back to its source pixels. For a board photographed at a tilt, open **Correct a skewed board** under **Conversion options** and choose **Suggest board corners**. Inspect the outline when one is available. Add or correct its corners by selecting a corner and clicking inside the displayed image, or enter X and Y values using the source-pixel fields. Studio shows the encoded image orientation while placing corners. Enter a working width and height proportional to the board.

**Confirm frame and preview** prepares an editable reconstruction. **Apply preview** remains a separate action. The retained diagram and its generated Python source record the original image hash, source corners, working size, and rectified-pixel hash. Check detected topology and labels against the reference.

Switch between **Faithful Reconstruction** and **Professional Redesign** above the preview. Faithful preserves the detected geometry. Redesign lays out the same typed objects and relationships. When the reference has a clear reading direction, confirmed feedback keeps its attachment without reversing the main sequence. Open **Review findings** to work through one item at a time. Start with connections, then check shapes and groups, labels, and appearance. **Focus in diagram** selects and frames the native object while the original stays available beside it. When the conversion recorded a region in source pixels, the finding includes a crop of that area. **Review later** sets a finding aside until you return deferred items during this review. Use **Edit preview** to correct native objects while the current project stays open. For a transcription error, choose **Edit label**. **Save label and resolve note** changes the text and clears that note in one undoable edit. Use Ctrl/Cmd+Enter to save or Escape to cancel. After saving, focus moves to the next available note. For uncertain relationships, choose **Edit connection**. Set the source, target, attachments, direction, arrowhead, or caption in one edit. **Reverse endpoints** keeps compatible ports and reverses the order of authored route waypoints. If a port only accepts its original direction, choose a replacement attachment before applying. Both corrections are available on adopted diagrams under **Image**. Resolved notes and their dispositions travel with the native object in its review history. Faithful and redesign retain separate draft changes for the current review. **Reset preview edits** restores the selected generated version. Choose **Apply preview** to replace the diagram and source in one undoable edit. It keeps the reference files with the project. Use the regular editor to correct objects, save a project, or export SVG and editable PowerPoint.

The offline reader needs an installed DiagramEngine Python environment with the `reconstruction` extra. Set `DIAGRAMENGINE_PYTHON` to that environment's Python executable if Studio does not already use it. When Windows OCR is unavailable, labels are blank and flagged for review. The reader supports light screenshots and consistent dark fields, including horizontal and vertical dashed arrows with visibly painted heads. It can also recover a crossing when the reference shows a continuous wire with a clear gap on both sides in the other wire and both connections have independently measured endpoints. Handwriting, open shapes, uninterrupted crossings and mixed visual styles often require interpretation or manual review.

With the optional AWGenAI runtime and a local Ollama installation, choose **Local AI-assisted reader**, select an installed vision model, and choose **Generate preview**. Studio builds an editable draft first. The model can prioritize source-supported corrections, and **Compare a rendered draft with local AI** adds a second review of the production render. Check geometry and topology before applying it. **Import structured proposal** accepts a data-only proposal from another interpreter and validates it locally. [Reconstruction contract and CLI](../docs/IMAGE-RECONSTRUCTION.md)

### Hand off to a coding agent

In **Image**, expand **Coding agent handoff** for references that require an external interpreter. Add reference images or inert source files and describe what to preserve. **Prepare agent handoff** writes a local folder with the references, diagram, and guarded request. **Adopt result** opens a returned native diagram. You can apply it as a replacement, replay compatible visual edits, or specify companion source and a handoff receipt. Undo restores the prior diagram and source. Validation failure leaves the current project open.

For **Import structured proposal**, optionally select **Check against reference** before generating the preview. The local check compares supported outlines and arrows in the selected image against the original proposal's pixel coordinates. Review differences and use **Locate** to find the proposed object in the preview. If the reader cannot interpret the image, it explains why and leaves the imported proposal available to edit. The check remains attached to this preview and does not rerun when you edit or redesign it.

Choose **Faithful Reconstruction** to ask for the source image's visible layout and styling. Choose **Professional Redesign** to give the agent room to improve the composition while preserving documented objects and relationships. The requested mode is recorded in `request.json`. A returned node or connection can carry a plain-text note in `metadata.reconstructionUncertainty`. Open **Review findings** in Compare. Filter by the kind of finding you want to check, use **Previous** and **Next** to work through them, and use **Looks right** to accept a native note without editing its object. Notes travel with the native objects through save and reopen.

After checking an interpretation, use **Resolve note** to remove that note and keep the object and its other metadata. Use **Undo** to restore it.

![Supplied image and actual editable native reconstruction](../docs/images/chatgpt-to-native-80.png)

This controlled Chrome comparison uses the [maintained Enterprise AI example](../examples/enterprise-ai-platform.py): 1,075 native objects and 38 connections. An actual label edit and Undo preserve all native fields except the intentional viewport adjustment. Studio's reference import, guarded handoff, adoption and project save were checked separately. This is agent-assisted authoring, not automatic image inference; the displayed KPI values are illustrative.

## Edit with a request or a JSON plan

In **Code** or **Split**, open **Assistant edits**, select the relevant objects, then open **Describe an edit**. Write what should change and choose **Preview request**. Review the proposed changes before selecting **Apply edits**. An exact quoted rename, declared fill, connection, or supported placement can use native operations without invoking a model.

Choose **Assistant** in the toolbar. Start with a blank project or select the objects the agent may change. Describe the result you want, then choose **Run agent**. For an open-ended request, list and choose an installed model in **Local model settings**. Use **Whole diagram** beside **Run agent** to change the scope, or open **Agent task options** for a layout review. With a supported vision model, **Let the local model inspect rendered images** adds a production render to the request.

For diagrams up to 200 nodes and 400 connections, select up to eight individual shapes to edit existing labels or typography. The preview shows the selected area. Studio applies the change only after you review it and choose **Apply edits**. Resize an object first if the new text needs more room.

When Studio needs clarification, **Clarify connections** shows the requirements to revise and the connections already stated explicitly. **Edit this requirement** selects the original sentence in your request. To construct a diagram without a model, give exact component and group counts, list each group's members, and give the exact connection count with named arrows such as `Intake -> Review`. Inspect the editable draft before applying it.

If a requirement says “all three observations” and the previous sentence lists three candidates, Studio can offer their names for confirmation. Check the list, choose **Use** with those names, then choose **Run agent**. This updates the wording of your request. **Apply edits** is the separate action that changes the diagram.

Open **Compare rendered diagrams** to inspect the draft and **Execution receipt** to check the validation and quality measurements. **Apply edits** adds one undoable revision to the project. **Cancel inference** keeps the active diagram and stops the run. If a run prepared a publication, **Export prepared slides** opens a save dialog for the editable deck and its companion files.

For a changed technical manifest, choose **Review updated manifest**, resolve any conflicts, then choose **Continue in Assistant**. Run a layout review of the prepared update and apply it when ready. The declarations and compatible canvas edits stay in the same undoable revision. [Standalone agent guide](AGENT.md)

For a structured edit, open **Review a JSON edit plan**. Copy the current editing context or paste an action or array from the [operator contract](../docs/OPERATOR.md). Choose **Preview edits** and review the changes. Apply records one undoable edit. A changed diagram requires a fresh editing context. [Integration and verification](../docs/architecture/INTELLIGENCE-INTEGRATION.md)

## Build the portable folder

From the repository root on Windows with Node.js and npm available:

```powershell
node studio/build-windows.mjs C:/path/to/new/DiagramStudio
```

The launcher installs the two locked dependency sets, rebuilds the shared editor
and Studio, and creates a new portable folder. Launch
`DiagramEngine Studio.exe` from that folder.

For a Python-only distribution, provide a prepared runtime directory containing `python/python.exe` and an installed DiagramEngine package that matches the editor assets. Include the native Python dependencies for slides. A runtime directory can also include `R/bin/Rscript.exe` and a matching R package for R builds.

```powershell
node studio/build-windows.mjs C:/path/to/new/DiagramStudio C:/path/to/runtime --python-only
```

Omit `--python-only` to include the available bundled languages. For interpreters installed separately, set `DIAGRAMENGINE_PYTHON` or `DIAGRAMENGINE_RSCRIPT` to the full executable path. The optional `install-studio.cmd` copies the portable folder to a new per-user install folder. `studio-cli.cmd` provides project and agent commands.

When building R or Python source with a bundled interpreter, Studio can run automatic layout and other DiagramEngine kernel operations with Electron's included Node runtime. A system Node installation is optional for this workflow. Source execution still requires the usual explicit confirmation.

## Integration and verification

- [Browser host contract](HOST.md)
- [Desktop and browser acceptance](ACCEPTANCE.md)
- [Competitive comparison and frozen tasks](DESKTOP-COMPARISON.md)
- [Unified Studio migration and archival source](migration/README.md)
