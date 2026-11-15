# DiagramEngine Studio

Studio is the Windows workspace for DiagramEngine. Edit a diagram visually, work in R or Python, or keep both in **Split**. Save the source, native diagram, references, and compatible visual overrides together. Export editable PowerPoint from the same project.

[First project](#first-project) · [Reference reconstruction](#reconstruct-from-a-reference) · [Analytical boards](#open-an-analytical-board) · [Workspace and agent CLI](#workspace-and-agent-cli) · [Build and install](#build-the-portable-folder) · [Acceptance](ACCEPTANCE.md)

Open **DiagramEngine Studio.exe** with the other files still beside it, or run
`install-studio.cmd` for an unsigned per-user installation under LocalAppData.
The installer accepts a new destination directory and refuses to overwrite an
existing one. The full runtime build bundles R, Python, the analytical owner
packages, and native PowerPoint support. Visual editing and local Save/Open work
with the application-only portable build. One desktop process owns each Studio profile. Launching Studio again returns to the open window; use **Open project** there to change projects.

## Explore the Northline showcase

![Unified Studio displaying the native Northline operations dashboard](../docs/images/studio-northline-system.png)

**Northline Grid Operations** is a two-page analytical project with nine native panels and an editable workflow diagram. PlotEngine renders the demand and capacity charts, TableEngine provides the grouped dispatch ledger, and TextEngine renders the operating brief, rich commentary, and reserve equation. The Diagram view opens the native DiagramEngine workflow. The data are synthetic and the full project saves its sources and owner archives.

- Open the [showcase and Windows launch instructions](showcase/README.md).
- Switch to **Zone dispatch** and select a zone to highlight matching observations in both charts and the ledger.
- Use **Edit** for owner-backed parameters, **Place** for canvas movement and resizing, or the checkboxes to select panels for **Arrange panels**. Undo and Redo apply to project edits.

<details>
<summary>See linked dispatch, canvas placement, and the native text inspector</summary>

![Zone dispatch page showing linked charts, a grouped table, and a native reserve equation](../docs/images/studio-northline-dispatch.png)

![Direct keyboard and pointer placement in the Unified Studio canvas](../docs/images/studio-northline-placement.png)

![Native TextEngine inspector with independently editable formatted runs](../docs/images/studio-northline-inspector.png)

</details>

## First project

1. Open Studio and edit the starter flowchart. Use the diagram toolbar and properties to add or group nodes and change connections.
2. Use **Save project** to store the workspace or **File → Save project as** to keep a separate copy. **Open project** opens a saved Studio workspace. **File → Import diagram as new project** starts a separate workspace from native diagram JSON. The project name shows whether your changes have been saved.
3. Switch to **Code** or **Split**. Select R or Python. In Split or Compare, drag the divider or focus it and use the arrow keys to give either pane more room. Use **Open source file**, **Generate from diagram**, or enter source that assigns its result to `diagram`. Opening a source file leaves it inert until you choose **Build diagram**.
4. Choose **Build diagram**. The first execution of a given source version in that workspace prompts for approval. The project runs with your operating-system permissions. Treat the source and all its imports as trusted code.
5. Make another visual edit and save. Open **Visual overrides** to inspect or remove changes. A rebuild applies the same operations to the new source result. Studio reports a conflict when the source and visual editor independently change the same field. When only the canvas view conflicts, choose which view to keep or cancel. The CLI accepts `--viewport=visual` or `--viewport=source` after `--trust-source` for that case.

The optional runtime directory supplies relocatable Python and R. If present, Studio selects
the bundled interpreters, runs Python in isolated mode, and limits R to the bundled library.
Use a bundle with DiagramEngine and its slide extra for editable PowerPoint. Analytical editing
also needs the owner packages. `DIAGRAMENGINE_PYTHON` and `DIAGRAMENGINE_RSCRIPT` explicitly
choose external interpreters. A visual-only build can use `python` or `Rscript` on PATH for
runtime operations. A partial bundled runtime reports a missing interpreter rather than switching to a workstation interpreter. See [the acceptance matrix](ACCEPTANCE.md) for verified scope.

Press **F1** or choose **Keyboard shortcuts** for the workspace controls.

## Reconstruct from a reference

Choose **File → Import reference** for raster images and UTF-8 source or technical documents. Open
**Compare**, add any context, then choose **Prepare agent handoff**. Give the generated
folder to your existing coding agent. It contains your reference files, request, and
the current native diagram, plus its starting diagram when there are visual edits to
reconcile. Choose **Adopt result** to load a returned native diagram,
with optional R or Python source. Confirm the replacement, review it beside the reference,
and use Visual or Split to refine it before saving or exporting.

Up to 20 files and 8 MiB of combined reference content travel with the project. Studio
displays source as text on import. Adoption replaces the diagram and source, preserves
references and context, and offers to replay compatible visual edits on the same diagram ID.
Studio preserves the current project if replay conflicts. Use a separate workspace if you need both versions. Studio leaves interpretation to your coding agent.

The equivalent terminal commands are:

```powershell
studio-cli reference WORKSPACE architecture.png
studio-cli context WORKSPACE reconstruction-notes.md
studio-cli handoff WORKSPACE NEW_OUTPUT_DIRECTORY
studio-cli adopt WORKSPACE native.json authored.py python --handoff=NEW_OUTPUT_DIRECTORY/request.json
```

The optional `context` command reads a UTF-8 file into the same reconstruction brief that appears in Compare. Use an empty file to clear the brief.

For a mixed board, the handoff also includes its owner and component manifest
with artifact hashes. Use `studio-cli component-export WORKSPACE PANEL_ID
NEW_DIRECTORY` to explicitly extract an authored component, its settings, and
the accompanying source and data where available.

Use **Check handoff receipt** in desktop Studio or pass `--handoff` in the CLI to
verify a new handoff against the current project. The check refuses adoption if the
project changed after the request was prepared. Use `--replay-overrides` in the CLI
to apply compatible visual edits to the reconstruction. Review both versions in separate
workspaces or prepare a fresh request before proceeding. Older requests can be
reviewed through adoption without a receipt.

## Create a chart in Plot Studio

Choose **Add to board** → **Create chart** in Unified Studio. Import a prepared UTF-8 CSV, choose a
chart family and select its fields. The visual form includes line, bar, area,
scatter, heatmap, pie, funnel, candlestick, forest, and histogram of supplied bins. Grouping is optional.
The inspector shows supported typed settings from the installed PlotEngine
signatures. Use **Grouped display** to arrange group panels in a grid, tabs, or
sections. The inspector also exposes one Cartesian axis at a time, along with
the relevant line, fill, or mark settings. For supported Cartesian charts,
**Additional series and axes** maps separate numeric columns to the primary or
secondary Y axis. Leave an input blank to use the
engine or theme default.

**Add chart** builds the editable native chart and opens the existing board reader.
Use **Edit board** and **Edit in Plot Studio** to change an authored chart. **Save**
keeps its mapping, source CSV, and native archive in the Studio project. **Inspect
native options** displays the PlotEngine option. **Export native chart** writes the
archive, interactive HTML, original CSV, and generated R and Python files. Run the
R example from the export directory. Use the standalone HTML for viewing and the
archive for continued Python PlotEngine editing.

CSV import uses Polars type inference, with a limit of 2 MiB, 50,000 rows and 80
columns. The original CSV travels with the chart. Verify inferred types before
choosing fields. The visual authoring form covers a subset of PlotEngine; use the
exported code to access the rest. R code re-creates the chart from the CSV using
the installed R package.

For local automation, use the same native authoring path through the CLI.

```powershell
studio-cli plot-data WORKSPACE observations.csv
studio-cli plot-build WORKSPACE chart-settings.json observations.csv
studio-cli plot-inspect WORKSPACE PANEL_ID
studio-cli plot-option WORKSPACE PANEL_ID
studio-cli plot-build WORKSPACE chart-settings.json --replace=PANEL_ID
studio-cli plot-export WORKSPACE PANEL_ID NEW_DIRECTORY
```

`plot-data` lists detected columns, supported families and typed settings. The
build returns the stable panel ID. A settings file for a CSV with `month` and
`revenue` columns looks like this.

```json
{
  "family": "Lines",
  "title": "Observed revenue",
  "theme": "nocturne",
  "mappings": {"x": "month", "y": "revenue"},
  "components": {"TitleParams": {"TextStyleParams": {"fontSize": 24}}}
}
```

## Create a table in Table Studio

To retain a handwritten R or Python program, choose **Build from source**. The
[source authoring guide](NATIVE-AUTHORING.md) covers the native inspector,
rebuild and conflict handling, and the matching local agent commands.

Choose **Add to board** → **Create table**, import a prepared UTF-8 CSV, and set its title, density,
theme, and available sorting, filtering, search, and pagination controls. The preview
uses the native TableEngine grid. Use **Edit board** for column formatting or
**Edit in Table Studio** for table-wide settings. Save the project to keep the
table archive and original CSV alongside your charts and text. **Export native
table** includes R and Python entry points that open the native table archive,
including its formatted columns and retained values.

## Write notes in Text Studio

Choose **Add to board** → **Create text** to add a native TextEngine component. Add headings, plain
or bold paragraphs, code, and LaTeX equations as blocks. Reorder blocks with
**Move up** and **Move down**. Open **Text typography** to change the document
font, size, line height, or alignment. The board reader displays the result beside existing
charts. Open **Edit board**, select the component, and choose **Edit in Text Studio**
to continue. Save the project to keep the native document and block identities.
**Export native text** includes R and Python constructors for the authored blocks
and typography.

Local agents can create and inspect all three native analytical component types
in the same workspace. Get column metadata with `plot-data`, then use
`table-build WORKSPACE SETTINGS_JSON CSV` or `text-build WORKSPACE SETTINGS_JSON`.
Use `table-inspect` and `text-inspect` with the returned panel ID. Add
`--replace=PANEL_ID` to replace a component using the retained inputs. For text
edits, keep the block IDs returned by inspection to preserve block identities.

```json
{
  "title": "Prepared data",
  "density": "compact",
  "interactions": {"sorting": true, "filtering": true, "search": true, "pagination": false}
}
```

```json
{
  "title": "Analyst notes",
  "blocks": [
    {"kind": "heading", "text": "Observed data"},
    {"kind": "paragraph", "text": "Values are supplied observations."}
  ]
}
```

## Open an analytical board

Build an owner-backed board using the [R or Python analytical examples](../docs/ANALYTICAL-COMPOSITION.md).
Use `PreparePublication()` to stage the reader and owner assets, including companion files, and
save its returned manifest as JSON in that directory. In Studio, choose **Board actions** → **Import board** and
select the manifest. **View board** opens the board in the shared workspace.
Choose **Edit** on a panel to open its properties or **Place** to change its
position and size. **Native source** shows the retained R or Python program for
supported authored panels. Use **Export panel files** to continue editing in the
owner package. **Back to diagram** returns to
diagram authoring and keeps the board mounted for a return visit. The existing
selection and filtering behavior remains available. The validated files travel with the Studio project and its portable archive.
Include the owner manifest and every file it lists for a directory-based PlotEngine export.
Studio checks those nested files against the PlotEngine receipt when it is supplied.
Only import trusted publications. A fresh Studio session asks before running the saved board.
Use **Settings** on a panel to change its title or stacked height. The toolbar’s **Panel settings** follows the selected panel.
The toolbar’s **Undo** and **Redo** cover edits to the board, diagram, and source in order. Save keeps the current project.
Use **Panel order** to move a panel earlier or later in the narrow layout or
duplicate or remove a panel created in Studio. Undo restores the native files and the panel's
place in the board. Reordering keeps the wide positions. Readers generated by
the current version retain their mounted panels during reordering in bundled
Electron. An older reader may reopen on its first reorder.
The equivalent CLI operation is
`studio-cli board-organize WORKSPACE PANEL_ID earlier|later|duplicate|remove`.
For a TextEngine panel with its matching native JSON beside the HTML, Studio can also replace
the text, alignment, or font size of a single plain paragraph while retaining its identity and other styling. Clear the loaded text field to keep an empty paragraph. Include the JSON in the
publication artifact list, and use a Studio Python runtime that has TextEngine installed.
A TableEngine panel with a matching JSON artifact supports changing a display label by
choosing a native column from the owner-provided list and setting decimal places for a numeric column.
The editor shows the existing label and precise formatting before you make a change.
You can also set column width and alignment. **Number display** exposes
percentage, scientific notation, and digit grouping for unlinked numeric
columns. These choices use TableEngine's native formatting.
The linked selection column keeps its label and display values. The runtime
must include TableEngine for this operation.
For a single PlotEngine chart with a matching native archive, **Chart settings**
can choose a common PlotEngine theme, set and show the title, name either single Cartesian
axis, and show or hide the legend. Set a hex color for a single bar, line, area, or
scatter series. The area option changes its outline.
Use **Space above plot** on charts with one Cartesian grid to give a heading more room.
Choose **Chart title visibility** to show or hide the heading while retaining its text.
Blank fields keep the existing settings. Include the archive in the publication and install
PlotEngine in the matching Studio runtime. Use a Python JSON archive with standalone HTML,
or an R RDS archive with the directory export and its owner manifest. Use owner APIs for multiple axes in one direction,
multiple titles or legends, advanced table settings, and rich text. Prepare and import a new
snapshot when an owner artifact changes outside Studio. With the viewer open, Studio
refreshes the edited panel and preserves the other frames and linked selection.
If the viewer needs to reopen, Studio can resume the linked selection in this session.
Filters independently set inside the edited panel can reset when that panel reloads.

### Place panels

In **Edit board**, choose **Wide board placement** to position and size a
top-level panel with explicit X, Y, width, and height. The owner chart, table, or
text stays mounted while the native diagram anchor changes. At narrow widths,
the board still uses its stacked order and the separate stacked-height setting. Wide layouts also
stack if the authored anchors exceed the available canvas.

The CLI offers `board-position WORKSPACE PANEL_ID` and
`board-place WORKSPACE PANEL_ID GEOMETRY_JSON`. Supply `x`, `y`, `width`, and
`height`. Save after using the visual placement controls.

### Work across board pages

Choose **Board actions** → **Add board page**, name the page, then use **Add to
board** to populate it. Use the page chooser or its Previous and Next buttons to move between pages inside the same workspace. **Page settings** renames, reorders, or removes the
current page. Board Undo and Redo include page edits. Save keeps each page's
layout, panel IDs, and owner files, along with the active page. Page changes
remount the reader for the chosen page. **Arrange page** applies a single
column, two columns, or a lead panel with supporting panels to Studio-authored
boards. This updates the existing native placement anchors and keeps the panel
reading order. Use Undo to recover the previous placement.

Use `studio-cli board-layout WORKSPACE stack|columns|lead` for the same operation.

`studio-cli board-page WORKSPACE add|select|rename|earlier|later|remove [VALUE]`
provides the same page operations. Supply the new name for `add` or `rename` and
the page ID for `select`. Other component and export commands address the active
page. Use `studio-cli inspect WORKSPACE` to see the page IDs.

### Publish an interactive HTML board

Choose **Export** → **Current page as interactive HTML**. Studio writes the exact
reader, native composition, and owner files into a new folder with a
`studio-board.json` receipt. Import that receipt back into Studio, or serve
the complete folder from a trusted HTTP origin and open
`composition-reader.html`. Owner panels use same-origin iframe access, so the
HTML needs an HTTP host. Keep the files together.

Use **All pages as interactive HTML** to create one folder with a page navigator.
Serve the whole folder and open `index.html`. Each populated page keeps its own
HTML, native composition, and verified receipt. Use the Studio project archive
to reopen all pages for editing.

The corresponding CLI commands are
`studio-cli export-board-html WORKSPACE NEW_DIRECTORY` for one page and
`studio-cli export-board-book WORKSPACE NEW_DIRECTORY` for all pages.

### Editable PowerPoint from Studio-authored components

Choose **Export** → **Current page as PowerPoint** to publish editable native PowerPoint objects.
For a board built in Studio, supported components use their saved native archives
directly. The current conversion supports single-view bar and line charts with distinct
categories and the same category set in every series, tables up to 25 rows by 12
columns, and plain text, headings, or code text. It refuses duplicate chart rows,
missing values, unsupported chart families, and text blocks such as equations.
Imported boards still take a supplied representations file. At the CLI, you can
also pass that file explicitly for a Studio-authored board.

**All pages as PowerPoint** writes one widescreen deck and a `.book.json`
companion. Each page starts with its title and editable diagram, followed by its
supported native component slides. Empty pages get a title slide. If any panel
has no supported editable representation, Studio leaves both destination files
uncreated and names the page and component. For a whole book, the populated
pages must be Studio-authored. Export an imported page individually with its
explicit editable representations.

`studio-cli export-board-book-slides WORKSPACE OUTPUT_PPTX` uses the same path.

## Workspace and agent CLI

`studio.json` contains the project version and revision, source text and language, the last native source build, and ordered visual operations. Native IDs keep their string or numeric type. Visual operations carry old and new values, allowing replay and conflict detection without rewriting handwritten source. A `.destudio` file contains the same data-only project. It can be opened directly, packed, or unpacked. It does not copy external inputs or dependencies.

Run these commands in an agent's ordinary terminal. The portable folder also includes `studio-cli.cmd`, which runs the same commands with bundled Electron instead of system Node.js.

```powershell
node studio/dist/cli.mjs init ./my-project "Analysis workflow"
node studio/dist/cli.mjs inspect ./my-project
node studio/dist/cli.mjs validate ./my-project
node studio/dist/cli.mjs set-label ./my-project request "Load observations"
node studio/dist/cli.mjs export ./my-project ./diagram.py python
node studio/dist/cli.mjs source ./my-project ./diagram.py python
node studio/dist/cli.mjs build ./my-project --trust-source
node studio/dist/cli.mjs export ./my-project ./diagram.pptx pptx
node studio/dist/cli.mjs publication ./my-project ./board/handoff.json
node studio/dist/cli.mjs export-board ./my-project ./board.pptx ./representations.json
node studio/dist/cli.mjs pack ./my-project ./project.destudio
node studio/dist/cli.mjs unpack ./second-project ./project.destudio
```

Use the CLI or a same-directory atomic replacement when editing the workspace while Studio is open. A clean session refreshes in place. Save publishes visual edits to the workspace. Unsaved edits are checkpointed to the local Studio profile. Restore resumes the original project when its saved revision matches. Choose Quit and keep recovery to leave the draft untouched, or Discard recovery to remove it explicitly. If the original changed or is missing, Studio restores an unsaved copy for Save As. If an external update conflicts with unsaved changes, use Save As to keep both versions. CLI and Studio saves refuse stale revisions and coordinate with an adjacent lock file. If a writer crashes and leaves that lock behind, first confirm no writer is active.

## Build the portable folder

From a development checkout on Windows with Node.js installed:

```powershell
npm ci
npm --prefix studio ci
node studio/node_modules/electron/install.js
npm --prefix studio run build
npm --prefix studio test
node studio/package-windows.mjs C:/path/to/new-studio-folder
```

For a runtime build, supply an offline Windows x64 runtime directory with the following layout.

```text
runtime/
  python/python.exe
  python/Lib/site-packages/
  R/bin/Rscript.exe
  R/library/
```

Use Windows-compatible wheels for the included Python version and packages built for the
bundled R version. Build the DiagramEngine wheel and R package from the same source tree; package versions alone do not identify the bundled browser assets. Compare the installed runtime.js in each DiagramEngine package with its corresponding tracked asset before packaging. Install wheels into `Lib/site-packages` before packaging. For Windows
embedded Python, include `Lib/site-packages` in its `._pth` file and omit `import site`
so that user startup files and user packages cannot add paths. Include the R package
dependencies in `R/library`. Packaging checks the supplied runtime and requires the same editor asset in Studio, Python DiagramEngine, and R DiagramEngine before copying it.
Studio performs no dependency installation at runtime.

```powershell
node studio/verify-runtime.mjs C:/path/to/runtime | Out-File -Encoding utf8 runtime-versions.json
node studio/package-windows.mjs C:/path/to/new-studio-folder C:/path/to/runtime
node studio/verify-runtime.mjs C:/path/to/new-studio-folder/resources/runtime
node studio/release-manifest.mjs C:/path/to/new-studio-folder FULL_GIT_SHA runtime-versions.json | Out-File -Encoding utf8 release-manifest.json
node studio/release-manifest.mjs C:/path/to/installed-studio --verify release-manifest.json
```

Store the manifests outside the build directory. Removing the installed application folder
removes its executable and bundled runtimes. Studio stores recovery and recent-project
information separately in its application profile. Keep the profile and your workspaces if you
intend to retain their data.

The desktop renderer runs in Electron's sandbox with context isolation and no Node integration. It uses a fixed preload API. Studio never builds imported source on open. The external build process is separate from the renderer and has the user's normal privileges.

## Current scope

Press Tab on launch to reach **Skip to workspace**. The CodeMirror editor provides Python and R highlighting, line numbers, search, bracket matching, and indentation. Build diagnostics appear in the status area. For imported boards, supply the editable slide representations produced by DiagramEngine. The exporter uses the native composition and the existing Office writer. Choose a new output name on a filesystem that supports hard links, such as NTFS. Studio stages both the deck and its composition companion beside the destination and checks for existing files before publishing. The main **Export** action exports the editable diagram with its native diagram and slide mapping companions. Both PowerPoint export paths use the same staged publication. The portable build is an unsigned directory distribution. A signed installer, a clean-machine deployment check, independent reconstruction, and screen-reader acceptance are pending. Unlisted owner files, external source inputs, and package dependencies still travel separately.
