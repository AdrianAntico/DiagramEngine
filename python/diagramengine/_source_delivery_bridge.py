"""Native file boundary for the R source delivery adapter."""

import argparse
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

from . import (
    NodeStyleParams, Open, PublicationEditorialParams, PublicationParams, Save,
    SelectSourcePublication, SourceDeliveryParams, _fail, _native_json, _read_native,
)
from .source_hierarchy import _write_receipt


def _new_publication_path(path):
    if not path.parent.is_dir():
        _fail("Use a new publication file under an existing directory")
    if path.exists() or path.is_symlink():
        _fail("The publication output already exists")
    return path


def _save_selected_publication(path, document):
    raw = _native_json(Open(document)).encode("utf-8")
    with NamedTemporaryFile(dir=path.parent, prefix=".diagramengine-delivery-", delete=False) as stream:
        temporary = Path(stream.name)
    try:
        temporary.write_bytes(raw)
        try:
            os.link(temporary, path)
        except FileExistsError:
            _fail("The publication output already exists")
        except OSError as error:
            _fail("Could not publish the new native file: " + str(error))
    finally:
        temporary.unlink()


def _frame(value):
    if value is None:
        return None
    settings = dict(value)
    editorial = settings.pop("editorial", None)
    if editorial is not None:
        editorial = dict(editorial)
        for name in ("heading_style", "context_style"):
            if editorial.get(name) is not None:
                editorial[name] = NodeStyleParams(**editorial[name])
        editorial = PublicationEditorialParams(**editorial)
    return PublicationParams(**settings, editorial=editorial)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("request", type=Path)
    parser.add_argument("publication", type=Path)
    parser.add_argument("review", type=Path)
    args = parser.parse_args()
    request = _read_native(args.request)
    frame = _frame(request.pop("frame"))
    settings = SourceDeliveryParams(**request.pop("options"))
    try:
        selected = SelectSourcePublication(args.source, frame, settings, **request)
    except ValueError as error:
        parser.exit(1, str(error) + "\n")
    Save(selected["publication"], args.publication)
    _write_receipt(args.review, selected["review"])


if __name__ == "__main__":
    main()
