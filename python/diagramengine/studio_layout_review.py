"""Run Studio's bounded candidate list through the native publication renderer."""

import argparse
from base64 import b64encode
import json
from pathlib import Path
import re
from time import monotonic

from .preview import _compare_previews, _destination, _layout_quality
from .reconstruction_render import _installed_channel
from .vision import _bounded, _decode


def _review(request, directory, interrupted):
    if type(request) is not dict or set(request) != {"candidates", "width", "height"}:
        raise ValueError("Supply native layout candidates and one output frame")
    candidates = request["candidates"]
    width, height = request["width"], request["height"]
    if (type(candidates) is not dict or not 2 <= len(candidates) <= 4 or next(iter(candidates)) != "current" or
            any(not re.fullmatch(r"[a-z][a-z0-9-]{0,31}", name) for name in candidates)):
        raise ValueError("Review the current diagram and up to three named alternatives")
    if not all(type(value) is int and 240 <= value <= 900 for value in (width, height)):
        raise ValueError("Use a Studio layout frame of 240 to 900 pixels per dimension")
    for value in candidates.values():
        if (type(value) is not dict or type(value.get("nodes")) is not list or type(value.get("edges")) is not list or
                not 2 <= len(value["nodes"]) <= 75 or len(value["edges"]) > 150):
            raise ValueError("Compare two to 75 native shapes and up to 150 connections per layout")
    start = monotonic()
    channel = _installed_channel()
    destination = _destination(directory, width, height, 12, channel, 18)
    report = _compare_previews(candidates, destination, width, height, 12, channel, 18,
                               interrupted=interrupted)
    entries = []
    for entry in report["candidates"]:
        path = destination / entry["artifacts"]["png"]["path"]
        data = _bounded(path, 512 * 1024)
        entries.append({"id": entry["name"], "quality": _layout_quality(entry),
                        "labels": entry["text"]["labels"], "nativeHash": entry["nativeSha256"],
                        "imageHash": entry["artifacts"]["png"]["sha256"], "image": b64encode(data).decode("ascii")})
    return {"sameTopology": report["sameTopology"], "entries": entries, "frame": report["frame"],
            "elapsed_ms": round((monotonic() - start) * 1000)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input")
    parser.add_argument("output")
    parser.add_argument("--cancel-file")
    args = parser.parse_args()
    canceled = Path(args.cancel_file).exists if args.cancel_file else lambda: False
    try:
        if canceled():
            raise InterruptedError("Layout comparison was canceled")
        output = Path(args.output)
        result = _review(_decode(_bounded(args.input, 5 * 1024 * 1024)), output.parent / "layouts", canceled)
        if canceled():
            raise InterruptedError("Layout comparison was canceled")
        with output.open("x", encoding="utf-8") as handle:
            json.dump(result, handle, ensure_ascii=True, allow_nan=False, separators=(",", ":"))
    except (KeyError, OSError, ValueError, RuntimeError, TypeError, RecursionError) as error:
        parser.exit(1, f"Studio layout review could not finish: {error}\n")


if __name__ == "__main__":
    main()
