"""Compare the immutable reference crops and two installed Chrome captures.

Run the published and candidate examples at 1440×980, use reader Fit, and
capture the .de-app element. The input names are python-<study>.png.
"""
import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

STUDIES = ("holographic", "neon", "hud", "isometric")
CAPTURE_BOX = (310, 109, 1131, 633)
CELL = (570, 365)
REFERENCES = Path(__file__).resolve().parents[1] / "docs" / "visual-references"


def compare(previous, current, output, gallery=None, bounds=None, previous_bounds=None):
    sheet = Image.new("RGB", (1770, 1600), "#101522")
    after = Image.new("RGB", (1440, 900), "#101522")
    draw = ImageDraw.Draw(sheet)
    bounds = bounds or {}
    previous_bounds = previous_bounds or {}
    for i, study in enumerate(STUDIES):
        inputs = [REFERENCES / (study + ".png"), previous / ("python-" + study + ".png"),
                  current / ("python-" + study + ".png")]
        for j, (label, path) in enumerate(zip(("Reference", "Previous", "Current"), inputs)):
            image = Image.open(path).convert("RGB")
            if j:
                if image.size != (1440, 740):
                    raise ValueError(f"Unexpected capture dimensions for {path}: {image.size}")
                box = (bounds if j == 2 else previous_bounds).get(study, CAPTURE_BOX)
                image = image.crop((math.floor(box[0]), math.floor(box[1]),
                                    math.ceil(box[2]), math.ceil(box[3])))
            tile = ImageOps.contain(image, CELL)
            left, top = 590 * j, 400 * i
            draw.text((left + 12, top + 10), study.title() + " / " + label, fill="#D6EDFF")
            sheet.paste(tile, (left + (590 - tile.width) // 2, top + 28))
            if j == 2:
                large = ImageOps.contain(image, (700, 434))
                after.paste(large, (720 * (i % 2) + (720 - large.width) // 2, 450 * (i // 2) + 8))
    sheet.save(output)
    if gallery:
        after.save(gallery)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path)
    parser.add_argument("current", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--gallery", type=Path)
    parser.add_argument("--bounds", type=Path, help="JSON mapping from study to measured artwork bounds")
    parser.add_argument("--previous-bounds", type=Path, help="JSON mapping from study to prior artwork bounds")
    options = parser.parse_args()
    bounds = json.loads(options.bounds.read_text(encoding="utf-8")) if options.bounds else None
    previous_bounds = json.loads(options.previous_bounds.read_text(encoding="utf-8")) if options.previous_bounds else None
    compare(options.previous, options.current, options.output, options.gallery, bounds, previous_bounds)
