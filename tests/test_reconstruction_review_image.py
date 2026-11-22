from io import BytesIO

import pytest

from diagramengine.reconstruction_review_image import paired_review_image


Image = pytest.importorskip("PIL.Image")
ImageDraw = pytest.importorskip("PIL.ImageDraw")


def _png(image):
    with BytesIO() as output:
        image.save(output, format="PNG")
        return output.getvalue()


def _fixture(color, *, size=(188, 120)):
    image = Image.new("RGB", size, "black")
    draw = ImageDraw.Draw(image)
    draw.rectangle((41, 52, 66, 68), fill=color)
    draw.line((0, 14, 70, 14), fill=color, width=1)
    return _png(image)


def _colored_pixels(image, channel):
    return {(i % image.width, i // image.width)
            for i, pixel in enumerate(image.getdata())
            if pixel[channel] >= 100 and sum(pixel) == pixel[channel]}


def test_aligned_source_and_render_crops_have_same_scale_and_padding():
    menu = [{"id": "P2", "source_bounds": [36, 48, 56, 32]},
            {"id": "P1", "source_bounds": [0, 14, 71, 0]}]
    red, green = (255, 0, 0), (0, 255, 0)
    output, visible = paired_review_image(_fixture(red), _fixture(green), menu)
    assert visible == ("P2", "P1")
    with Image.open(BytesIO(output)) as image:
        red_pixels = _colored_pixels(image, 0)
        green_pixels = _colored_pixels(image, 1)
        assert red_pixels
        assert green_pixels
        offset = min(x for x, _ in green_pixels) - min(x for x, _ in red_pixels)
        assert offset > image.width / 3
        assert {(x + offset, y) for x, y in red_pixels} == green_pixels
        assert any(y > 120 for _, y in red_pixels)
        assert image.format == "PNG"


def test_only_recognized_local_candidate_ids_are_drawn():
    source = _fixture("red")
    render = _fixture("green")
    good = {"id": "P1", "source_bounds": [24, 20, 55, 70]}
    menu = [{"id": "display my text", "source_bounds": [0, 0, 188, 120]},
            {"id": "P4", "source_bounds": [24, -1000, 20, 40]},
            good, {"id": "P1", "source_bounds": [0, 0, 188, 120]}]
    assert paired_review_image(source, render, [good]) == paired_review_image(source, render, menu)
    assert paired_review_image(source, render, menu[:2]) is None
    assert paired_review_image(source, render, [{"id": "P3", "source_bounds": [0, 0, float("nan"), 40]}]) is None


def test_refuses_invalid_multi_frame_oversized_and_different_pixel_frames():
    source = _fixture("red")
    bad_render = _fixture("green", size=(189, 120))
    menu = [{"id": "P1", "source_bounds": [24, 20, 55, 70]}]
    assert paired_review_image(source, bad_render, menu) is None
    assert paired_review_image(source, b"\x89PNG\r\n\x1a\n corrupt image", menu) is None
    with Image.new("RGB", (4001, 20)) as image:
        assert paired_review_image(_png(image), _png(image), menu) is None
    with Image.new("RGB", (10, 10), "black") as frame_one, Image.new("RGB", (10, 10), "white") as frame_two:
        with BytesIO() as stream:
            frame_one.save(stream, format="PNG", save_all=True, append_images=[frame_two])
            assert paired_review_image(stream.getvalue(), stream.getvalue(), menu) is None


def test_caps_rendered_canvas_for_large_candidate_regions():
    reference = _fixture("red", size=(1900, 1900))
    current = _fixture("green", size=(1900, 1900))
    menu = [{"id": f"P{i}", "source_bounds": [30 * i, 35 * i, 1200, 1200]} for i in range(1, 7)]
    output, visible = paired_review_image(reference, current, menu)
    assert len(output) <= 2_500_000 and len(visible) == 6
    with Image.open(BytesIO(output)) as image:
        assert image.width <= 670 and image.height <= 880
