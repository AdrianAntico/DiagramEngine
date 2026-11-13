"""Edit the native analytical example in desktop PowerPoint and verify on reopen."""
from hashlib import sha256
import json
from pathlib import Path
from shutil import copyfile
import sys
from time import monotonic, sleep
from zipfile import ZipFile
from xml.etree import ElementTree
from io import BytesIO

from pywintypes import com_error
import win32com.client
import win32gui


def chart_values(deck):
    shape = deck.Slides(2).Shapes("DE component plot")
    if shape.HasChart != -1:
        raise AssertionError("Expected a native Office chart")
    return shape.Chart.SeriesCollection(1).Values


def workbook_edit(deck):
    window = deck.Windows(1)
    window.View.GotoSlide(2)
    shape = deck.Slides(2).Shapes("DE component plot")
    shape.Select()
    chart = shape.Chart
    chart.ChartData.Activate()
    workbook = chart.ChartData.Workbook
    try:
        sheet = workbook.Worksheets(1)
        sheet.Range("B3").Select()
        hwnd = workbook.Application.Hwnd
        title = win32gui.GetWindowText(hwnd)
        shell = win32com.client.Dispatch("WScript.Shell")
        if (not title.startswith("Chart in Microsoft PowerPoint") or
                not shell.AppActivate(title) or win32gui.GetForegroundWindow() != hwnd):
            raise RuntimeError("Could not focus the PowerPoint chart-data window")
        shell.SendKeys("105{ENTER}")
        deadline = monotonic() + 8
        while monotonic() < deadline:
            try:
                if sheet.Range("B3").Value == 105 and tuple(chart_values(deck)) == (120, 105, 96):
                    break
            except com_error as error:
                if error.hresult not in (-2147418111, -2147417846):
                    raise
            sleep(0.1)
        else:
            raise AssertionError("Workbook cell and chart did not update together")
        assert [sheet.Range(cell).Value for cell in ("B2", "B4")] == [120, 96]
    finally:
        workbook.Close(True)


def neighboring_content(deck):
    result = []
    for slide in deck.Slides:
        for shape in slide.Shapes:
            text = shape.TextFrame.TextRange.Text if shape.HasTextFrame == -1 else None
            cells = None
            if shape.HasTable == -1:
                table = shape.Table
                cells = [[table.Cell(row, column).Shape.TextFrame.TextRange.Text
                          for column in range(1, table.Columns.Count + 1)]
                         for row in range(1, table.Rows.Count + 1)]
            result.append((slide.SlideIndex, shape.Id, shape.Name, text, cells))
    return result


def verify(app, source, output):
    saved = output / "edited-analytical.pptx"
    if saved.exists():
        raise FileExistsError(saved)
    copyfile(source, saved)
    source_hash = sha256(source.read_bytes()).hexdigest()
    deck = app.Presentations.Open(str(saved), 0, 0, -1)
    try:
        assert tuple(chart_values(deck)) == (120, 104, 96)
        before_content = neighboring_content(deck)
        workbook_edit(deck)
        assert tuple(chart_values(deck)) == (120, 105, 96)
        deck.Save()
    finally:
        deck.Close()
    deck = app.Presentations.Open(str(saved), -1, 0, 0)
    try:
        assert deck.Slides.Count == 4
        assert tuple(chart_values(deck)) == (120, 105, 96)
        table = deck.Slides(3).Shapes("DE component table").Table
        assert table.Cell(2, 1).Shape.TextFrame.TextRange.Text == "ingest"
        assert table.Cell(2, 3).Shape.TextFrame.TextRange.Text == "1.0000000000000002"
        assert table.Cell(3, 3).Shape.TextFrame.TextRange.Text == "-0.0"
        assert neighboring_content(deck) == before_content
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
            assert values is not None and "$B$2:$B$4" in values.text
        return {"office": app.Version, "chart": list(chart_values(deck)),
                "table_cell": "ingest", "unrelated_shape_names_and_cell_text_unchanged": True,
                "edited_workbook_value": 105, "workbook_series_link_retained": True,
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
