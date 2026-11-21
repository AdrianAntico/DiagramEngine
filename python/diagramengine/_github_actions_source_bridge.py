"""Call the installed prepared workflow importer from R."""

from pathlib import Path
import sys

from . import ImportGitHubWorkflow, Save, _read_native


def _main(source, request, output):
    options = _read_native(Path(request))
    Save(ImportGitHubWorkflow(source, **options), output)


if __name__ == "__main__":
    try:
        _main(*sys.argv[1:])
    except ValueError as error:
        print(error, file=sys.stderr)
        sys.exit(2)
