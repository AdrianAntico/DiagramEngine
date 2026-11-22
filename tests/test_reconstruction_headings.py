from io import BytesIO
from pathlib import Path
import os

import pytest

from diagramengine.raster_reconstruction import observe_image
from diagramengine.reconstruction_headings import match_heading, observe_headings


Image = pytest.importorskip("PIL.Image")
ImageDraw = pytest.importorskip("PIL.ImageDraw")
ImageFont = pytest.importorskip("PIL.ImageFont")
np = pytest.importorskip("numpy")


def _pixels():
    image = Image.new("RGB", (590, 260), "#091320")
    artist = ImageDraw.Draw(image)
    path = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts/arialbd.ttf"
    if not path.is_file():
        pytest.skip("Windows Arial fixture font unavailable")
    artist.text((22, 10), "RELIABILITY OVERVIEW", fill="#fabc74", font=ImageFont.truetype(str(path), 26))
    artist.rectangle((44, 82, 231, 135), outline="#f5f5f5", width=2)
    artist.rectangle((320, 82, 510, 135), outline="#f5f5f5", width=2)
    return image


def _observations():
    return {"regions": [{"id": "domain", "bounds": [44, 82, 187, 53]},
                        {"id": "agent", "bounds": [320, 82, 190, 53]}],
            "text": [{"region": None, "line": 2, "text": "RELIABILITY", "bounds": [24, 15, 151, 19]},
                     {"region": None, "line": 2, "text": "OVERVIEW", "bounds": [183, 15, 132, 19]}]}


def test_headline_needs_both_local_readings_and_independent_render_evidence(monkeypatch):
    obs = _observations()
    function = "diagramengine.reconstruction_headings._read_heading_rows"
    monkeypatch.setattr(function, lambda images: ["RELIABILITY OVERVIEW", "RELIABILI TY OVERVIEW"])
    image = np.asarray(_pixels())
    assert observe_headings(image, obs, [], lambda: False) == []
    monkeypatch.setattr(function, lambda images: ["RELIABILITY OVERVIEW"] * 2)
    heading, = observe_headings(image, obs, [], lambda: False)
    assert heading["kind"] == "heading"
    assert heading["evidence"]["text"] == obs["text"]
    assert heading["style"]["fill_opacity"] == 0
    assert heading["style"]["border_width"] == 0
    assert match_heading(heading, obs["text"])["bounds"] == [24, 15, 291, 19]
    assert not match_heading(heading, obs["text"][:1])
    assert not match_heading(heading, [{**word, "bounds": [*word["bounds"][:2], 20, 10]} for word in obs["text"]])
    assert observe_headings(image, obs, [{"bounds": [10, 8, 370, 100]}], lambda: False) == []


@pytest.mark.skipif(os.environ.get("DIAGRAMENGINE_TEST_WINDOWS_OCR") != "1", reason="requires Windows OCR")
def test_heading_recovery_uses_observed_windows_ocr_and_source_pixels():
    source = _pixels()
    buffer = BytesIO()
    source.save(buffer, format="PNG")
    observed, _ = observe_image(buffer.getvalue())
    heading, = observe_headings(np.asarray(source), observed, [], lambda: False)
    assert heading["label"] == "RELIABILITY OVERVIEW"
    assert heading["style"]["text_color"].startswith("#")
    assert 12 <= heading["evidence"]["glyph_bounds"][3] <= 22
