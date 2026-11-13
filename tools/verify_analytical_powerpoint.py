"""Edit the native analytical example in desktop PowerPoint and verify on reopen."""
from hashlib import sha256
import json
from pathlib import Path
from shutil import copyfile
import sys
from zipfile import ZipFile
from xml.etree import ElementTree
from io import BytesIO

from pywintypes import com_error
import win32com.client


def chart_values(deck):
    shape = deck.Slides(2).Shapes("DE component plot")
    if shape.HasChart != -1:
        raise AssertionError("Expected a native Office chart")
    return shape.Chart.SeriesCollection(1).Values


def verify(app, source, output):
    saved = output / "edited-analytical.pptx"
    if saved.exists():
        raise FileExistsError(saved)
    copyfile(source, saved)
    source_hash = sha256(source.read_bytes()).hexdigest()
    deck = app.Presentations.Open(str(saved), 0, 0, -1)
    try:
        assert tuple(chart_values(deck)) == (120, 104, 96)
        chart = deck.Slides(2).Shapes("DE component plot").Chart
        data = chart.ChartData
        data.Activate()
        workbook = data.Workbook
        sheet = workbook.Worksheets(1)
        sheet.Cells(3, 2).Value = 105
        workbook.Close(True)
        # COM does not refresh the plotted cache after a cell write on this host.
        chart.SeriesCollection(1).Values = (120, 105, 96)
        chart.Refresh()
        table = deck.Slides(3).Shapes("DE component table").Table
        assert table.Cell(2, 3).Shape.TextFrame.TextRange.Text == "1.0000000000000002"
        assert table.Cell(3, 3).Shape.TextFrame.TextRange.Text == "-0.0"
        table.Cell(2, 1).Shape.TextFrame.TextRange.Text = "Ingest stage"
        notes = deck.Slides(4).Shapes("DE component notes").TextFrame.TextRange
        notes.Paragraphs(1).Text = "Revised observations\r"
        deck.Save()
    finally:
        deck.Close()
    deck = app.Presentations.Open(str(saved), -1, 0, 0)
    try:
        assert deck.Slides.Count == 4
        assert tuple(chart_values(deck)) == (120, 105, 96)
        table = deck.Slides(3).Shapes("DE component table").Table
        assert table.Cell(2, 1).Shape.TextFrame.TextRange.Text == "Ingest stage"
        assert table.Cell(2, 3).Shape.TextFrame.TextRange.Text == "1.0000000000000002"
        assert table.Cell(3, 3).Shape.TextFrame.TextRange.Text == "-0.0"
        assert deck.Slides(4).Shapes("DE component notes").TextFrame.TextRange.Text.startswith("Revised observations")
        for i, name in enumerate(("diagram", "chart", "table", "notes"), 1):
            height = round(1200 * deck.PageSetup.SlideHeight / deck.PageSetup.SlideWidth)
            deck.Slides(i).Export(str(output / f"{name}.png"), "PNG", 1200, height)
        assert sha256(source.read_bytes()).hexdigest() == source_hash
        with ZipFile(saved) as archive:
            sheet = next(name for name in archive.namelist() if name.startswith("ppt/embeddings/"))
            with ZipFile(BytesIO(archive.read(sheet))) as workbook:
                cells = ElementTree.fromstring(workbook.read("xl/worksheets/sheet1.xml"))
                assert any(cell.get("r") == "B3" and next(iter(cell)).text == "105" for cell in cells.iter())
            chart_xml = ElementTree.fromstring(archive.read("ppt/charts/chart1.xml"))
            values = chart_xml.find(".//{*}ser/{*}val/{*}numRef/{*}f")
            workbook_link_retained = values is not None and "$B$2:$B$4" in values.text
        return {"office": app.Version, "chart": list(chart_values(deck)),
                "table_cell": "Ingest stage", "notes": "Revised observations",
                "edited_workbook_value": 105, "workbook_series_link_retained": workbook_link_retained,
                "exact_table_strings": ["1.0000000000000002", "-0.0"], "source_sha256": source_hash}
    finally:
        deck.Close()


if __name__ == "__main__":
    source, output = map(lambda value: Path(value).resolve(), sys.argv[1:])
    output.mkdir(parents=True, exist_ok=True)
    try:
        app = win32com.client.GetActiveObject("PowerPoint.Application")
        owned = False
    except com_error:
        app = win32com.client.Dispatch("PowerPoint.Application")
        owned = True
    try:
        result = verify(app, source, output)
        receipt = json.dumps(result, indent=2)
        (output / "office.json").write_text(receipt + "\n", encoding="utf-8")
        print(receipt)
    finally:
        if owned and not app.Presentations.Count:
            app.Quit()
