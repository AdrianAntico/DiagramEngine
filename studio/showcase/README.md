# Northline Grid Operations

Northline is a two-page sample project built from synthetic dispatch data. All nine panels are native owner components. The Diagram view includes an editable four-step operations workflow with generated R and Python source.

## Open the portable Windows build

On the configured workstation, run this single PowerShell line. The command uses a dedicated profile for the showcase.

```powershell
$env:DIAGRAMENGINE_STUDIO_PROFILE='C:\Users\Bizon\Documents\GitHub\DiagramEngine\Northline-Studio-Profile'; Start-Process -FilePath 'C:\Users\Bizon\Documents\GitHub\DiagramEngine\UnifiedStudio-Authoring\DiagramEngine Studio.exe' -WorkingDirectory 'C:\Users\Bizon\Documents\GitHub\DiagramEngine' -ArgumentList '--studio-project=C:\Users\Bizon\Documents\GitHub\DiagramEngine\Northline-Showcase\studio.json','--studio-board'
```

Review the first-launch trust prompt before opening the native analytical content. The project loads in Diagram view without the optional `--studio-board` argument. Use **File → Save project as** to keep a clean copy of the example. Save and close any Studio window using this profile before switching to the updated executable.

## Explore and edit

1. **System performance** opens with a native TextEngine brief, Python PlotEngine demand and dispatch-cost charts, an R PlotEngine grouped capacity chart, and a native TableEngine ledger with grouped headings.
2. Switch to **Zone dispatch**. Choose **Harbor** in **Linked items** to highlight the two matching PlotEngine bars and select the TableEngine row. Read the supplied reserve definition and native equation beside the ledger.
3. Choose **Edit** on the reserve methodology panel and search for `interpretation content`. Edit one labeled text run and choose **Apply change**. The surrounding emphasis, other blocks, and original source are retained. Use the ledger’s native inspector to edit an ordered column-header path.
4. If canvas zoom or pan moves the layout out of view, Studio puts the panels at the top of a scrollable stack. Choose **Restore board view** to return to the authored arrangement. Choose **Place** to move or resize a panel. The handles support pointer input and arrow keys. Check multiple panels to align or distribute them with **Arrange panels**. Undo and Redo apply to these edits.
5. Save the project to reopen both analytical pages and their source archives. **Export → All pages as interactive HTML** creates interactive HTML. **Export → Current page as PowerPoint** creates editable PowerPoint for supported panels on the current page. Equation-rich text can remain interactive in the project and HTML. Use **System performance** for the slide example.
6. Switch to **Diagram** to edit native nodes and attached edges. Use **Split** or **Code** to inspect the diagram source.

## Rebuild the project

Use a Windows Studio checkout with Node.js and the installed native engines in both languages. Set `DIAGRAMENGINE_PYTHON` and `DIAGRAMENGINE_RSCRIPT` to the installed interpreters that Studio will use. Then run these commands from the checkout root with a new output directory.

```powershell
node studio/build.mjs
& $env:DIAGRAMENGINE_PYTHON studio/showcase/build.py C:/path/to/new/Northline-Showcase
```

The [project builder](build.py) writes `studio.json` and a `sources` directory. The project embeds its native owner archives and source text so it can travel independently. Keep the source directory for convenient inspection and reuse. See [portable build instructions](../README.md#build-the-portable-folder) and [verification scope](../ACCEPTANCE.md).
