"""Compare built distributions with the checked-out runtime and legal notices."""
import argparse
from email.parser import BytesParser
from pathlib import Path
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def source(path):
    with tarfile.open(path) as archive:
        return {m.name.split("/", 1)[1]: archive.extractfile(m).read()
                for m in archive if m.isfile()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("wheel", "sdist", "r_source"):
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    with zipfile.ZipFile(args.wheel) as z:
        wheel = {name: z.read(name) for name in z.namelist()}
    py = source(args.sdist)
    r = source(args.r_source)
    info, = [name for name in wheel if name.endswith(".dist-info/METADATA")]
    meta = BytesParser().parsebytes(wheel[info])
    version = BytesParser().parsebytes(r["DESCRIPTION"])["Version"]
    require(version == meta["Version"], "R and Python versions differ")
    require(meta["License-Expression"] == "Apache-2.0", "Unexpected wheel license")
    for name in ("NOTICE", "LICENSE"):
        original = (ROOT / name).read_bytes()
        require(wheel[info.removesuffix("METADATA") + "licenses/" + name]
                == py[name] == r["inst/" + name + ".txt"] == original, name)
    for files in (wheel, py, r):
        for path in files:
            require(not set(path.split("/")) & {"studio", "docs", "node_modules", ".git", "evidence"},
                    "Unexpected distribution content " + path)
            if files is not r:
                require("tests" not in path.split("/"), "Unexpected Python test " + path)
    assets = ROOT / "python/diagramengine/assets"
    for path in assets.rglob("*"):
        if path.is_file():
            name = path.relative_to(assets).as_posix()
            key = "diagramengine/assets/" + name
            require(py["python/" + key] == wheel[key] == path.read_bytes(), key)
    for folder in ("assets", "pptx"):
        for path in (ROOT / "inst" / folder).rglob("*"):
            if path.is_file():
                key = path.relative_to(ROOT).as_posix()
                asset = path.relative_to(ROOT / "inst" / "assets" if folder == "assets"
                                         else ROOT / "inst").as_posix()
                require(r[key] == wheel["diagramengine/assets/" + asset] == path.read_bytes(), key)
    print(f"Verified {version} licenses, contents and shared asset bytes")
    for path, archive in zip(vars(args).values(), (wheel, py, r)):
        print(path.name, path.stat().st_size, "bytes,", len(archive), "files")


if __name__ == "__main__":
    main()
