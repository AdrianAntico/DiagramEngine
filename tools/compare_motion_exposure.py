"""Compare a point-sampled V8 film with a time-exposed film at the same operating speed."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import shutil
import subprocess
from time import monotonic

from diagramengine import ExportMotion, MotionExposure, MotionPlaybackSegment, Open


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("native", type=Path, help="Run examples/engine-motion.py to produce ls1-v8.diagram.json")
    parser.add_argument("output", type=Path)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    parser.add_argument("--channel", default="chrome", choices=("chrome", "msedge"))
    args = parser.parse_args()
    encoder = shutil.which(args.ffmpeg)
    if encoder is None:
        parser.error("The comparison needs FFmpeg with libx264")
    args.output.mkdir(parents=True, exist_ok=True)
    document = Open(args.native)
    normal, exposure = args.output / "point-sampled.mp4", args.output / "time-exposed.mp4"
    options = {"width": 800, "height": 450, "fps": 60, "start": 2.25,
               "playback": [MotionPlaybackSegment(3, parameters={"rpm": 650})],
               "channel": args.channel, "ffmpeg": encoder, "timeout": 110}
    receipt = {"width": 800, "height": 450, "fps": 60, "duration": 3, "rpm": 650,
               "native_sha256": sha256(args.native.read_bytes()).hexdigest()}
    for label, path, aperture in (("point", normal, None), ("exposed", exposure, MotionExposure(.65, 5))):
        start = monotonic()
        ExportMotion(document, path, exposure=aperture, **options)
        receipt[label] = {"export_seconds": round(monotonic()-start, 3),
                          "sha256": sha256(path.read_bytes()).hexdigest()}
    comparison = args.output / "point-left-exposure-right.mp4"
    subprocess.run([encoder, "-hide_banner", "-loglevel", "error", "-nostdin",
                    "-threads", "1", "-i", str(normal), "-threads", "1", "-i", str(exposure),
                    "-filter_complex_threads", "1", "-filter_complex", "hstack=inputs=2",
                    "-an", "-c:v", "libx264", "-threads", "1", "-preset", "veryfast",
                    "-crf", "17", "-movflags", "+faststart", "-y", str(comparison)], check=True,
                   timeout=25, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    (args.output / "receipt.json").write_text(json.dumps(receipt, indent=2)+"\n", encoding="utf-8")
    print(json.dumps(receipt, indent=2))


if __name__ == "__main__":
    main()
