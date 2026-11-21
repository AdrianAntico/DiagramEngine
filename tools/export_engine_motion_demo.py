"""Render a deterministic playback study of the editable LS1 in headless Chrome."""
import argparse
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
from time import monotonic

from diagramengine import ExportMotion, MotionPlaybackSegment


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--ffmpeg", required=True)
    parser.add_argument("--channel", default="chrome", choices=("chrome", "msedge"))
    parser.add_argument("--width", default=1920, type=int)
    parser.add_argument("--height", default=1080, type=int)
    parser.add_argument("--fps", default=60, type=int)
    parser.add_argument("--timeout", default=210, type=float)
    args = parser.parse_args()
    example = Path(__file__).resolve().parents[1] / "examples" / "engine-motion.py"
    spec = spec_from_file_location("engine_motion_example", example)
    engine = module_from_spec(spec)
    spec.loader.exec_module(engine)
    playback = [
        MotionPlaybackSegment(5, parameters={"rpm": 120}),
        MotionPlaybackSegment(4, parameters={"rpm": 650}),
        MotionPlaybackSegment(7, rate=.025, parameters={"rpm": 650}),
        MotionPlaybackSegment(6, rate=.025, parameters={"rpm": 2400}),
    ]
    start = monotonic()
    ExportMotion(engine.ls1_v8(), args.output, playback=playback, width=args.width, height=args.height,
                 fps=args.fps, channel=args.channel, ffmpeg=args.ffmpeg, timeout=args.timeout)
    print(f"{args.output} | {args.width} × {args.height} at {args.fps} fps | {monotonic()-start:.2f} s export")


if __name__ == "__main__":
    main()
