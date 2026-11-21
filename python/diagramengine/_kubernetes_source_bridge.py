"""Call the installed Kubernetes importer from R and save its native result."""

from pathlib import Path
import sys

from . import ImportKubernetes, Save, _read_native


def _main(source, request, output):
    options = _read_native(Path(request))
    Save(ImportKubernetes(source, **options), output)


if __name__ == "__main__":
    try:
        _main(*sys.argv[1:])
    except ValueError as error:
        print(error, file=sys.stderr)
        sys.exit(2)
