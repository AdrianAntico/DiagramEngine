# Author an analytical panel from source

In Unified Studio, choose **Add to board ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ Build from source**, select the engine, and give the panel a title. Choose a trusted UTF-8 .R or .py file that binds the native result to a variable named **component**. The file can use functions, loops and computed configuration. It runs with your local permissions in a temporary working directory. Use absolute paths for any external inputs. Studio retains the exact program bytes and the native owner archive. Export both from the inspector.

From **Edit board ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬Ãƒâ€šÃ‚Â ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â‚¬Å¾Ã‚Â¢ Edit native component**, search by target, exact Params constructor, or property. The inspector shows the ownerÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢s current value, documented type choices where available, and defaults that the constructor declares. Applying a property creates a visual override and updates the addressed native archive. Original source stays available under **Source and visual overrides**.

To continue in code, edit the original file and choose **Rebuild and replay overrides**. Studio refuses when the addressed native target disappears or changes type, or source and visual editing assign different values to the same field. Edit the source and retry, choose **Rebuild without selected override** to keep your other overrides, or explicitly select **Rebuild using source only** to discard them all. A refusal retains the last trusted panel, project and source. Use **Undo** or **Redo** in the project toolbar to traverse diagram edits, source revisions, builds, panel edits, page operations, layout changes, and native CLI transactions in order. Page navigation and viewport changes do not add history steps. Save retains up to four steps within an 8 MiB history budget, sharing owner artifacts and diagram revisions by hash. Reopen restores both Undo and Redo where the steps fit. The 64 MiB project limit takes priority over history. Crash recovery restores the latest project content.

For a chart with named views, choose a **View** and a **Target** to narrow the field list. The inspector exposes named axes and series, plus a chart’s single retained legend. Ordered padding uses labelled side controls. TextEngine typography exposes named variable-font axes as editable rows. The same inspected field contracts accept numeric lists or tag-value records through the CLI. Rendering a font axis requires a font that supports that tag.

Single, source-authored R or Python PlotEngine charts can keep the current frame and chart instance when editing an existing plain title or caption. Studio compares the retained owner configuration, then requires the native finished receipt and title readback. Edits outside this boundary use the normal panel refresh. Use Native null when a present field explicitly accepts it.

Supported numeric-format edits on source-authored table columns retain the TableEngine grid when the new export has the same native values, columns, and interaction configuration. TableEngine keeps the filter, search, and selected row while it applies the new display values. Column definitions and source changes continue through the native panel refresh.

## Examples

~~~python
import polars as pl
import plotengine as pe

def signal(offset):
    return [offset + i**2 for i in range(6)]

component = pe.Lines(
    data=pl.DataFrame({"step": list(range(6)), "response": signal(2)}),
    x="step",
    y="response",
    AxisParams=pe.AxisParams(
        axis="x",
        AxisLabelParams=pe.AxisLabelParams(rotate=12),
    ),
)
~~~

~~~r
signal <- function(offset) offset + (0:5)^2
component <- PlotEngine::Lines(
  data = data.table::data.table(step = 0:5, response = signal(2)),
  x = "step",
  y = "response",
  AxisParams = PlotEngine::AxisParams(
    axis = "x",
    AxisLabelParams = PlotEngine::AxisLabelParams(rotate = 12)
  )
)
~~~

Set the x-axis label rotation to 24 in the inspector. Changing the source offset from 2 to 3 allows the rotation to replay. Changing the original rotation from 12 to 9 produces a conflict.

For a partitioned chart, the inspector groups fields by the installed owner's view name. A visual override follows that view if the source changes its order. In a CLI change, include the inspected **view** alongside **target** and **path**.

Use a native TableEngine table or TextEngine document for the corresponding panel type. Give text blocks explicit IDs if you intend to restyle or move them across rebuilds. Use distinct series names for R charts that do not expose explicit series IDs.

## Place source-authored panels

Wide boards support the same layouts for source-authored panels and panels created in Studio. Choose **Place** in a panel header to show move and resize grips on the panel. Drag a grip or use arrow keys. Movement snaps to eight pixels or a nearby panel edge. Hold Shift for fine adjustment. Choose **Apply** to save the placement in the current revision, or press Escape to cancel. Compact boards and precise edits use the numeric placement controls.

Use **Arrange panels** to align selected top-level panels or distribute at least three with equal gaps. Distribution keeps the selection inside its original span and refuses when the panels cannot fit without overlapping. The CLI provides the same operation through `board-align WORKSPACE left|right|top|bottom|horizontal|vertical PANEL_ID PANEL_ID [...]`. An arrangement is one project history step.

Use **Duplicate** under panel organization to make an independent copy of a source-authored panel. The copy carries the existing source, native model, and visual overrides under a new panel ID. Studio publishes the copied archive without running its source. The reader reopens to mount the added panel.

## Local agent workflow

The Studio CLI uses the same validated operations. Pass an operation JSON file to **native-apply** or **native-preview**. Pass a source file and **--trust-source** for creation or rebuild. The preview validates against the current native archive and reports the resulting component without saving the project.

~~~text
studio native-inspect PROJECT COMPONENT_ID
studio native-preview PROJECT OPERATION_JSON [SOURCE_FILE --trust-source]
studio native-apply PROJECT OPERATION_JSON [SOURCE_FILE --trust-source]
studio component-export PROJECT COMPONENT_ID NEW_DIRECTORY
~~~

Create with **{"mode":"create","kind":"plot","title":"Response"}**. The kinds are **plot**, **table** and **text**. Inspect the resulting component for its current receipt and field paths. Use values of the declared type.

~~~json
{
  "mode": "edit",
  "id": "ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦",
  "receipt": "ÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â¦",
  "change": {
    "target": "xAxis",
    "path": ["AxisParams", "AxisLabelParams", "rotate"],
    "value": 24
  }
}
~~~

Use **mode: "rebuild"** with the same ID and receipt to replay visual overrides against trusted new source. Set **resolution: "source"** to discard all visual overrides, or pass **discard** with zero-based indices into the inspected operation list to omit only those overrides. A stale receipt is refused. The CLI also compares the project file with the version it originally read before committing a change.

### Apply a batch

For a data-only operation across two to six distinct panels, pass an array of edit operations instead of a single operation. Inspect each panel for its own receipt first. Studio checks all receipts against the same saved page, stages the native edits, and publishes the page once. A refused operation leaves the saved project intact. Preview follows the same validation path without saving.

A committed native transaction is one project history step. Undo restores all of its owner revisions together. Use `inspect WORKSPACE` to obtain the current project receipt, then run `project-history WORKSPACE undo RECEIPT` or `project-history WORKSPACE redo RECEIPT`. Read a fresh receipt after each change.

## Scope

- PlotEngine editing uses the owner's native options and accepts partitioned views with distinct, stable names. Editable candidates come from typed constructor signatures and native title, axis, and series properties. R uses its installed signatures and actual R **Update()** read-back. Multiple unnamed axes and ambiguous series identities are withheld. Some fields may be rejected by the owner for a particular chart.
- TableEngine covers column formatting matched by column name and owner type. Data comes from the source program. The edit verifies the exact owner values digest. TableEngine and TextEngine use their shared JSON archives; visual edits call the installed Python owner APIs, including for R-authored source.
- TextEngine supports document typography, styles of identified top-level blocks, moving a block before another identified block, and direct editing of single-run headings and paragraphs, code, and equations. Code is edited as multiline text. Existing native block metadata and marks are retained. The move conflicts if its recorded neighborhood changes. Structured callbacks, arbitrary property collections, new observation bindings, and multi-run or nested text editing remain outside this inspector.
- The original source, owner-native archive, interactive HTML export and operation record can be extracted together. Automatic editable PowerPoint uses supported native tables, plain text blocks, and single-dataset R or Python line and bar charts on one primary categorical axis. Multiple named series share the native categories. Partitioned charts, secondary axes, equations, and other unsupported content need an explicit editable representation. HTML retains the ownerÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢s full styling and interactivity; native slides have the existing slide formatÃƒÆ’Ã†â€™Ãƒâ€šÃ‚Â¢ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¡Ãƒâ€šÃ‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã…Â¾Ãƒâ€šÃ‚Â¢s limits.
- The panel ID and unaffected panels survive a property edit. The edited owner frame refreshes from its verified new export, so transient viewport and selection state within that frame are outside the retained-authoring contract.
