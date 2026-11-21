"""Run the installed headless motion exporter for the R interface."""
import json
from pathlib import Path
import sys

from . import ExportMotion


def main():
    document, request = sys.argv[1:]
    options = json.loads(Path(request).read_text(encoding="utf-8"))
    ExportMotion(document, **options)


if __name__ == "__main__":
    try:
        main()
    except (TypeError, ValueError, OSError) as error:
        sys.stderr.write(str(error) + "\n")
        raise SystemExit(1) from None
