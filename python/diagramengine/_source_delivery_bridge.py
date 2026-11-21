"""Native file boundary for the R source delivery adapter."""

import argparse
from contextlib import ExitStack
import json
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


def _delivery_paths(path, review_path):
    if path is None and review_path is not None:
        _fail("Review output requires a native publication output")
    if path is not None:
        _new_publication_path(path)
    if review_path is not None:
        if path == review_path:
            _fail("Choose separate native publication and review files")
        if not review_path.parent.is_dir() or review_path.exists() or review_path.is_symlink():
            _fail("Use a new review file under an existing directory")
    return path, review_path


def _unlink_owned(path, temporary):
    try:
        if path.samefile(temporary):
            path.unlink()
    except FileNotFoundError:
        pass


def _save_selected_publication(path, document, *, review_path=None, review=None):
    files = [(path, _native_json(Open(document)).encode("utf-8"), "publication")]
    if review_path is not None:
        raw = (json.dumps(review, ensure_ascii=True, allow_nan=False) + "\n").encode("ascii")
        files.insert(0, (review_path, raw, "review"))
    with ExitStack() as temporaries, ExitStack() as rollback:
        for destination, contents, kind in files:
            with NamedTemporaryFile(dir=destination.parent, prefix=".diagramengine-delivery-", delete=False) as stream:
                temporary = Path(stream.name)
                temporaries.callback(temporary.unlink)
                stream.write(contents)
            try:
                os.link(temporary, destination)
            except FileExistsError:
                _fail(f"The {kind} output already exists")
            except OSError as error:
                _fail(f"Could not publish the new {kind} file: {error}")
            rollback.callback(_unlink_owned, destination, temporary)
        rollback.pop_all()


def _delivery_response(selected, output, review_output):
    result = {"output": output, "pages": len(selected["publication"]["pages"]), "review": selected["review"]}
    if review_output is None:
        return result
    review = selected["review"]
    rendered = next(record for record in review["candidates"] if record["id"] == review["selected"])
    result["review"] = {key: review[key] for key in ("format", "version", "selected", "selectionComplete",
                        "selectionStatus", "objective", "findings", "uniquePageMeasurements", "elapsedSeconds")}
    result["review"].update(selectedMetrics=rendered["summary"],
                            candidates=[{key: record[key] for key in ("id", "status", "reason") if key in record}
                                        for record in review["candidates"]])
    return {**result, "reviewOutput": review_output}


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
