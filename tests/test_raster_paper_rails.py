"""The photo reader must verify a broken boundary against the unmodified paper ink."""

from io import BytesIO

import pytest

from diagramengine.raster_reconstruction import observe_image


def paper_image(points, *, breaks=True, open_side=False, reflected=False):
    Image = pytest.importorskip("PIL.Image")
    draw = pytest.importorskip("PIL.ImageDraw")
    image = Image.new("RGB", (450, 310), "#fffdf7")
    pen = draw.Draw(image)
    ink = "#182030"
    # An established object gives the abstention cases a valid native draft.
    pen.rectangle((324, 202, 402, 259), outline=ink, width=2)
    if reflected:
        points = [(306-x,y) for x,y in points]
    for index, (a, b) in enumerate(zip(points, (*points[1:], points[0]))):
        if open_side and index == 1:
            continue
        pen.line((a, b), fill=ink, width=2)
        if breaks:
            # Short, asymmetric breaks of several pixels on all four sides.
            t = [.56, .43, .34, .72][index]
            x, y = (a[0]*(1-t)+b[0]*t, a[1]*(1-t)+b[1]*t)
            pen.rectangle((round(x)-2, round(y)-2, round(x)+2, round(y)+2), fill="#fffdf7")
    pen.text((124, 112), "Reserve", fill=ink)
    encoded = BytesIO()
    image.save(encoded, format="PNG")
    return encoded.getvalue()


@pytest.mark.parametrize(("points", "reflected"), [
    ([(95,72), (272,64), (218,157), (39,164)], False),
    ([(95,72), (272,64), (218,157), (39,164)], True),
    ([(82,73), (224,57), (270,163), (41,152)], False),
])
def test_four_measured_rails_support_slanted_and_convergent_sides(points, reflected):
    pytest.importorskip("numpy")
    pixels = paper_image(points, reflected=reflected)
    observed, draft = observe_image(pixels, normalize_lighting=True, read_text=False)
    matches = [r for r in observed["regions"] if r.get("outline_fit", {}).get("method") == "original-ink-rails"]
    assert len(matches) == 1
    assert min(matches[0]["outline_fit"]["side_support"]) >= .82
    polygon, = [n for n in draft["nodes"] if n["id"] == matches[0]["id"]]
    assert len(polygon["vertices"]) == 4 and polygon["shape"] == "polygon"
    target = [(306-x,y) if reflected else (x,y) for x,y in points]
    vertices = [(polygon["x"] + x*polygon["width"], polygon["y"] + y*polygon["height"])
                for x,y in polygon["vertices"]]
    assert max(min((x-u)**2+(y-v)**2 for u,v in target) for x,y in vertices) < 5**2
    assert draft["connections"] == []


def test_open_three_sided_region_stays_unattached():
    pytest.importorskip("numpy")
    observed, draft = observe_image(paper_image([(84,64),(251,57),(212,155),(53,160)], open_side=True),
                                    normalize_lighting=True, read_text=False)
    assert not any(r.get("outline_fit",{}).get("method")=="original-ink-rails" for r in observed["regions"])
    assert len(draft["nodes"]) == 1
    assert draft["connections"] == []
