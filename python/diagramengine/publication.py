"""Prepare an integrity-checked, reader-only handoff for a publication host."""
from hashlib import sha256
from pathlib import Path
from os import linesep
import re

from . import Open, _composition_html, _fail, _id, _native_json


def _artifact(root, name):
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9_-]+(?:[.][A-Za-z0-9_-]+)*(?:/[A-Za-z0-9_-]+(?:[.][A-Za-z0-9_-]+)*)*", name):
        _fail("Publication artifacts must be relative file paths")
    path = root / name
    try:
        resolved = path.resolve(strict=True)
    except FileNotFoundError:
        _fail(f"Missing publication artifact: {name}")
    if resolved != path or not resolved.is_file():
        _fail("Publication artifacts must be ordinary files inside the publication directory")
    with resolved.open("rb") as stream:
        return {"path": name, "bytes": resolved.stat().st_size,
                "sha256": sha256_stream(stream)}


def sha256_stream(stream):
    digest = sha256()
    for chunk in iter(lambda: stream.read(1048576), b""):
        digest.update(chunk)
    return digest.hexdigest()


def _write_artifact(root, name, text):
    # Hash the same bytes written to disk without reopening the generated file.
    data = text.replace("\n", linesep).encode("utf-8")
    with (root / name).open("xb") as stream:
        stream.write(data)
    return {"path": name, "bytes": len(data), "sha256": sha256(data).hexdigest()}


def PreparePublication(composition, directory, files=(), evidence=None):
    """Write a reader page and its native manifest beside explicit owner artifacts.

    Return a data-only handoff. The caller supplies ancillary owner assets and
    evidence IDs. A publication host should verify all hashes before serving.
    """
    value = Open(composition)
    if value["format"] != "DiagramEngineComposition":
        _fail("PreparePublication requires an analytical composition")
    root = Path(directory).resolve(strict=True)
    if not root.is_dir():
        _fail("Publication requires an existing directory")
    if not isinstance(files, (list, tuple)) or any(not isinstance(item, str) for item in files):
        _fail("files must be a sequence of relative file names")
    if evidence is None:
        evidence = {}
    ids = {panel["id"] for panel in value["components"]}
    if type(evidence) is not dict or evidence.keys() - ids:
        _fail("Evidence references must be keyed by component ID")
    for keys in evidence.values():
        if not isinstance(keys, (list, tuple)) or not all(isinstance(key, str) for key in keys):
            _fail("Evidence references must be lists of string identifiers")
        for key in keys:
            _id(key)
        if len(set(keys)) != len(keys):
            _fail("Evidence references must be distinct within each component")
    names = list(files)
    for panel in value["components"]:
        # R PlotEngine exports some charts as directories with an index.html.
        source = panel["source"]
        names.append(source + "/index.html" if (root / source).is_dir() else source)
    outputs = ("composition-reader.html", "composition-native.json")
    if any(name.casefold() in {item.casefold() for item in outputs} for name in names):
        _fail("Reserved publication output path")
    if any((root / name).exists() or (root / name).is_symlink() for name in outputs):
        _fail("Publication output already exists. Choose unused publication output paths")
    artifacts = [_artifact(root, name) for name in sorted(set(names))]
    artifacts.append(_write_artifact(root, outputs[0], _composition_html(value, "reader")))
    artifacts.append(_write_artifact(root, outputs[1], _native_json(value)))
    return {
        "contract": "DiagramEnginePublication", "version": 1,
        "component_id": value["diagram"]["id"], "mode": "reader",
        "entry": outputs[0], "native": outputs[1],
        "browser_policy": "trusted-separate-origin",
        "components": [{**panel, "evidence_ids": list(evidence.get(panel["id"], ()))}
                       for panel in value["components"]],
        "artifacts": artifacts,
    }
