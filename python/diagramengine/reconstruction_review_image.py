"""Make a bounded, source-aligned comparison of already rendered repair regions."""

from io import BytesIO
from math import ceil, floor, isfinite
import re


_INPUT_BYTES = 8 * 1024 * 1024
_OUTPUT_BYTES = 2_500_000
_PIXELS = 4_000_000
_SIDE = 4000
_TILE_WIDTH = 300
_TILE_HEIGHT = 132
_CANDIDATES = 6
_ID = re.compile(r"P[1-6]")


def _decode(data, Image):
    if type(data) is not bytes or not 0 < len(data) <= _INPUT_BYTES:
        return None
    with Image.open(BytesIO(data), formats=("PNG", "JPEG", "WEBP")) as image:
        width, height = image.size
        if (max(width, height) > _SIDE or width * height > _PIXELS
                or getattr(image, "n_frames", 1) != 1):
            return None
        # Use the same unrotated pixel frame and white transparency backing
        # that the native raster reader uses.
        canvas = Image.new("RGBA", image.size, "white")
        canvas.alpha_composite(image.convert("RGBA"))
        return canvas.convert("RGB")


def _crop(bounds, size):
    if (not isinstance(bounds, (list, tuple)) or len(bounds) != 4
            or any(type(n) not in (int, float) or not -2 * _SIDE <= n <= 2 * _SIDE or not isfinite(n)
                   for n in bounds)):
        return None
    x, y, width, height = bounds
    if width < 0 or height < 0 or max(width, height) < 2:
        return None
    source_width, source_height = size
    if x >= source_width or y >= source_height or x + width < 0 or y + height < 0:
        return None
    padding = max(12, min(32, round(max(width, height) * .12)))
    crop = (max(0, floor(x - padding)), max(0, floor(y - padding)),
            min(source_width, ceil(x + width + padding)), min(source_height, ceil(y + height + padding)))
    cropped_width, cropped_height = crop[2] - crop[0], crop[3] - crop[1]
    if cropped_width < 2 or cropped_height < 2:
        return None
    factor = min(2, _TILE_WIDTH / cropped_width, _TILE_HEIGHT / cropped_height)
    dimensions = (max(1, round(cropped_width * factor)), max(1, round(cropped_height * factor)))
    return crop, dimensions


def paired_review_image(source: bytes, rendered: bytes, menu: list[dict]) -> tuple[bytes, tuple[str, ...]] | None:
    """Return the two-column PNG and the candidate IDs it shows."""
    if not isinstance(menu, list) or not menu:
        return None
    try:
        from PIL import Image, ImageDraw, ImageFont

        reference = _decode(source, Image)
        current = _decode(rendered, Image)
    except ImportError:
        return None
    except (OSError, ValueError, Image.DecompressionBombError):
        return None
    if reference is None or current is None or reference.size != current.size:
        return None
    rows = []
    seen = set()
    for item in menu[:_CANDIDATES]:
        identity = item.get("id") if isinstance(item, dict) else None
        if not isinstance(identity, str) or not _ID.fullmatch(identity) or identity in seen:
            continue
        measured = _crop(item.get("source_bounds"), reference.size)
        if measured is None:
            continue
        rows.append((identity, *measured))
        seen.add(identity)
    if not rows:
        return None

    margin, gap, labels, heading = 10, 8, 34, 28
    columns = (margin + labels, margin + labels + _TILE_WIDTH + gap)
    row_heights = [max(34, size[1]) + gap for _, _, size in rows]
    sheet = Image.new("RGB", (columns[-1] + _TILE_WIDTH + margin, heading + sum(row_heights) + 2), "#101c29")
    use = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()
    for left, title in zip(columns, ("Reference", "Current")):
        use.text((left + 2, 8), title, font=font, fill="#ecf3f9")
    y = heading
    for (identity, crop, size), allocated in zip(rows, row_heights):
        height = allocated - gap
        gap_y = (height - size[1]) // 2
        use.text((margin + 1, y + (height - 10) // 2), identity, font=font, fill="#ecf3f9")
        for image, left in zip((reference, current), columns):
            use.rectangle((left, y, left + _TILE_WIDTH - 1, y + height - 1), fill="#253647")
            tile = image.crop(crop).resize(size, Image.Resampling.LANCZOS)
            sheet.paste(tile, (left + (_TILE_WIDTH - size[0]) // 2, y + gap_y))
        y += allocated
    with BytesIO() as output:
        sheet.save(output, format="PNG", compress_level=3)
        if output.tell() > _OUTPUT_BYTES:
            return None
        return output.getvalue(), tuple(identity for identity, _, _ in rows)
