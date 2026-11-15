"""Bounded native PowerPoint representations for composition panels."""
from dataclasses import dataclass
from pathlib import Path
import json
import math

from . import Open, Save, _fail
from .pptx import export_pptx
from .slides import _atomic_save, _require_pptx


@dataclass(frozen=True)
class ChartSeries:
    name: str
    values: list[int | float]


@dataclass(frozen=True)
class ChartSlideParams:
    """An editable category chart with an embedded workbook."""

    id: str
    categories: list[str]
    series: list[ChartSeries]
    kind: str = "bar"
    category_title: str | None = None
    value_title: str | None = None


@dataclass(frozen=True)
class TableSlideParams:
    """An editable native table. Supply formatted cell strings."""

    id: str
    columns: list[str]
    rows: list[list[str]]


@dataclass(frozen=True)
class TextSlideParams:
    """Editable paragraphs with one font size and optional first-line emphasis."""

    id: str
    paragraphs: list[str]
    font_size: int = 15
    bold_first: bool = False


def _record(item, constructor):
    if type(item) is constructor:
        return item
    if type(item) is not dict or set(item) - set(constructor.__dataclass_fields__):
        _fail("Invalid native slide representation")
    try:
        return constructor(**item)
    except TypeError as error:
        _fail(f"Invalid {constructor.__name__}: {error}")


def _texts(values, limit, label):
    if (not isinstance(values, (list, tuple)) or not 1 <= len(values) <= limit
            or any(not isinstance(value, str) for value in values)):
        _fail(f"{label} requires 1 to {limit} text values")


def _representations(composition, representations):
    if not isinstance(representations, (list, tuple)):
        _fail("Provide one native slide representation per component")
    found = {}
    panels = {panel["id"]: panel for panel in composition["components"]}
    classes = {"plot": ChartSlideParams, "table": TableSlideParams, "text": TextSlideParams}
    for item in representations:
        identity = item.get("id") if type(item) is dict else getattr(item, "id", None)
        if not isinstance(identity, str) or identity not in panels or identity in found:
            _fail("Each native slide representation requires a distinct existing component ID")
        value = _record(item, classes[panels[identity]["kind"]])
        if type(value) is ChartSlideParams:
            _texts(value.categories, 100, "Chart categories")
            if len(set(value.categories)) != len(value.categories):
                _fail("Chart categories must be distinct")
            if value.kind not in ("bar", "line") or not isinstance(value.series, (list, tuple)) or not 1 <= len(value.series) <= 12:
                _fail("Use bar or line with 1 to 12 chart series")
            series = [_record(row, ChartSeries) for row in value.series]
            _texts([row.name for row in series], 12, "Chart series names")
            for row in series:
                if (not isinstance(row.values, (list, tuple)) or len(row.values) != len(value.categories)
                        or any(type(n) not in (int, float) or
                               (type(n) is int and abs(n) > 9007199254740991) or
                               (type(n) is float and not math.isfinite(n)) for n in row.values)):
                    _fail("Chart series must match categories and use finite binary64 values or safe integers")
            if any(text is not None and not isinstance(text, str) for text in (value.category_title, value.value_title)):
                _fail("Axis titles must be text")
            found[identity] = (value, series)
        elif type(value) is TableSlideParams:
            _texts(value.columns, 12, "Table headers")
            if not isinstance(value.rows, (list, tuple)) or len(value.rows) > 25:
                _fail("A slide table supports up to 25 rows")
            for row in value.rows:
                _texts(row, len(value.columns), "Table row")
                if len(row) != len(value.columns):
                    _fail("Table rows must match the headers")
            found[identity] = (value, None)
        else:
            _texts(value.paragraphs, 40, "Text paragraphs")
            if type(value.font_size) is not int or not 8 <= value.font_size <= 40 or type(value.bold_first) is not bool:
                _fail("Text uses an 8 to 40 point font and a boolean bold_first")
            found[identity] = (value, None)
    if panels.keys() != found.keys():
        _fail("Every analytical component requires an explicit native representation")
    return found


def ExportCompositionSlides(composition, path, representations):
    """Export the original diagram plus an editable slide for each component."""
    from tempfile import TemporaryDirectory
    value = Open(composition)
    if value["format"] != "DiagramEngineComposition":
        _fail("ExportCompositionSlides requires an analytical composition")
    if Path(path).suffix.lower() != ".pptx":
        _fail("Analytical slide output must be a .pptx file")
    representations = _representations(value, representations)
    pptx = _require_pptx()
    diagram = value["diagram"]
    with TemporaryDirectory() as work:
        original = Path(work) / "diagram.pptx"
        export_pptx(diagram, original)
        deck = pptx.Presentation(original)

    _append_component_slides(deck, value, representations, deck.slides[0].slide_layout)
    _atomic_save(deck, path)
    Save(value, Path(path).with_suffix(".composition.json"))
    return str(path)


def _append_component_slides(deck, value, representations, layout):
    from pptx.chart.data import CategoryChartData
    from pptx.dml.color import RGBColor
    from pptx.enum.chart import XL_CHART_TYPE
    from pptx.util import Pt

    width, height = deck.slide_width, deck.slide_height
    if representations and (width < Pt(320) or height < Pt(220)):
        _fail("Analytical slide export requires diagram bounds of at least 320 by 220 points")
    margin, top = Pt(22), Pt(56)
    content_width, content_height = width - margin * 2, height - top - margin
    for panel in value["components"]:
        rep, series = representations[panel["id"]]
        slide = deck.slides.add_slide(layout)
        slide.name = panel["id"]
        title = slide.shapes.add_textbox(margin, Pt(13), content_width, Pt(36))
        title.name = f"DE component title {panel['id']}"
        title.text_frame.paragraphs[0].text = panel["title"]
        title.text_frame.paragraphs[0].font.size = Pt(23)
        if type(rep) is ChartSlideParams:
            data = CategoryChartData()
            data.categories = rep.categories
            for row in series:
                data.add_series(row.name, row.values)
            kind = XL_CHART_TYPE.COLUMN_CLUSTERED if rep.kind == "bar" else XL_CHART_TYPE.LINE
            shape = slide.shapes.add_chart(kind, margin, top, content_width, content_height, data)
            chart = shape.chart
            chart.has_legend = len(series) > 1
            for axis, label in ((chart.category_axis, rep.category_title), (chart.value_axis, rep.value_title)):
                if label is not None:
                    axis.has_title = True
                    axis.axis_title.text_frame.text = label
        elif type(rep) is TableSlideParams:
            shape = slide.shapes.add_table(len(rep.rows)+1, len(rep.columns), margin,
                                           top, content_width, content_height)
            for i, row in enumerate([rep.columns, *rep.rows]):
                for j, text in enumerate(row):
                    cell = shape.table.cell(i, j)
                    cell.text = text
                    if i == 0:
                        cell.fill.solid()
                        cell.fill.fore_color.rgb = RGBColor(231, 238, 249)
                    for paragraph in cell.text_frame.paragraphs:
                        paragraph.font.size = Pt(12)
                        paragraph.font.bold = i == 0
                        paragraph.font.color.rgb = RGBColor(24, 52, 66)
        else:
            shape = slide.shapes.add_textbox(margin, top, content_width, content_height)
            shape.text_frame.word_wrap = True
            for i, text in enumerate(rep.paragraphs):
                paragraph = shape.text_frame.add_paragraph() if i else shape.text_frame.paragraphs[0]
                paragraph.text = text
                paragraph.font.size = Pt(rep.font_size)
                paragraph.font.bold = rep.bold_first and i == 0
        shape.name = f"DE component {panel['id']}"


def export_book_slides(pages, path):
    """Assemble ordered analytical boards in one widescreen editable deck."""
    from pptx.util import Pt
    from .slides import AddToSlide, ExportParams, FrameParams

    if Path(path).suffix.lower() != ".pptx" or not pages:
        _fail("Choose a PowerPoint path and at least one board page")
    deck = _require_pptx().Presentation()
    deck.slide_width = 12192000
    deck.slide_height = 6858000
    frame = FrameParams(int(Pt(26)), int(Pt(65)), deck.slide_width - Pt(52), deck.slide_height - Pt(91))
    layout = deck.slide_layouts[6]
    archived = []
    for page in pages:
        slide = deck.slides.add_slide(layout)
        slide.name = page["id"]
        title = slide.shapes.add_textbox(Pt(26), Pt(14), frame.width, Pt(37))
        title.text_frame.text = page["title"]
        title.text_frame.paragraphs[0].font.size = Pt(23)
        composition = page["composition"]
        if composition is not None:
            value = Open(composition)
            if value["format"] != "DiagramEngineComposition":
                _fail("Expected native analytical composition for board page")
            representations = _representations(value, page["representations"])
            AddToSlide(value["diagram"], slide, frame, ExportParams(title=False, sidecar=False))
            _append_component_slides(deck, value, representations, layout)
        else:
            value = None
        archived.append({"id": page["id"], "title": page["title"], "composition": value})
    _atomic_save(deck, path)
    Path(path).with_suffix(".book.json").write_text(
        json.dumps(archived, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n", encoding="utf-8")
    return str(path)
