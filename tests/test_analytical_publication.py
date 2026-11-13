from hashlib import sha256
from zipfile import ZipFile

import pytest

from diagramengine import (
    ChartSeries, ChartSlideParams, ComponentParams, Composition, Diagram, Node, NodeParams,
    PreparePublication, ExportCompositionSlides, TableSlideParams,
)


def board():
    return Composition(
        Diagram([Node("plot-node", NodeParams=NodeParams(x=0, y=0, width=500, height=300)),
                 Node("table-node", NodeParams=NodeParams(x=520, y=0, width=360, height=300))],
                id="evidence-board"),
        [ComponentParams("plot", "plot-node", "plot", "chart.html", "Records"),
         ComponentParams("table", "table-node", "table", "table.html", "Readings")],
    )


def test_publication_checks_owned_artifacts_and_refuses_overwrite(tmp_path):
    with pytest.raises(ValueError, match="Missing publication artifact"):
        PreparePublication(board(), tmp_path)
    (tmp_path / "chart.html").write_text("chart", encoding="utf-8")
    (tmp_path / "table.html").mkdir()
    (tmp_path / "table.html" / "index.html").write_text("table", encoding="utf-8")
    result = PreparePublication(board(), tmp_path, evidence={"table": ["qualified-1"]})
    assert result["mode"] == "reader"
    assert result["components"][1]["evidence_ids"] == ["qualified-1"]
    for artifact in result["artifacts"]:
        data = (tmp_path / artifact["path"]).read_bytes()
        assert len(data) == artifact["bytes"]
        assert sha256(data).hexdigest() == artifact["sha256"]
    with pytest.raises(ValueError, match="already exists"):
        PreparePublication(board(), tmp_path)


def test_export_native_chart_and_table_with_explicit_precision(tmp_path):
    path = tmp_path / "out.pptx"
    chart = ChartSlideParams("plot", ["A", "B"], [ChartSeries("Counts", [12, 16])])
    table = TableSlideParams("table", ["ID", "Score"],
                             [["9007199254740993", "1.0000000000000002"], ["B", "-0.0"]])
    with pytest.raises(ValueError, match="Every analytical component"):
        ExportCompositionSlides(board(), path, [chart])
    assert not path.exists()
    ExportCompositionSlides(board(), path, [chart, table])
    with ZipFile(path) as deck:
        assert "ppt/charts/chart1.xml" in deck.namelist()
        assert any(name.startswith("ppt/embeddings/") for name in deck.namelist())
        slide = deck.read("ppt/slides/slide3.xml").decode()
        for exact in ("9007199254740993", "1.0000000000000002", "-0.0"):
            assert exact in slide
        assert "a:tbl" in slide
    assert path.with_suffix(".composition.json").exists()
