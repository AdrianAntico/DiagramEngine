"""Prepare a reviewable source tree without exposing repository history or releases."""
import argparse
from hashlib import sha256
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
FILES = set("""
.Rbuildignore .gitattributes .gitignore DESCRIPTION NAMESPACE README.md LICENSE NOTICE
CONTRIBUTING.md CHANGELOG.md SECURITY.md MANIFEST.in package.json package-lock.json pyproject.toml
schema.json scene3d.schema.json tools/build.mjs tools/react-flow-fit.mjs
tools/run_r_regressions.py tools/run_scene3d_checks.mjs tools/prepare_qualification6.py
tools/verify_incremental_reconstruction.py tools/office_process.py tools/check_distribution.py
tools/verify_docs.py tools/check_api.py tools/build_site.py tools/check_site.py tools/requirements-docs.txt
docs/API.md docs/GALLERY.md docs/READER-MODE.md docs/PROFESSIONAL-GALLERY.md docs/SCENE3D.md
docs/CONTRACT.md docs/SLIDES.md docs/images/ls1-v8-native-cutaway.png
docs/images/template-pipeline.png docs/qualification/8.0-assets.json
""".split())
TREES = ("R/", "man/", "python/", "js/", "inst/", "tests/", "examples/",
         "tools/licenses/", ".github/", "docs/images/atlas/", "docs/images/professional-gallery/")
SENSITIVE = re.compile(rb"(?i)Bizon|DESKTOP-AIC2MUB|AnalyticsWorkstation|UoPX|visual-references/|private main|C:[\\/]+Users[\\/]")


def include(path):
    if path.startswith(("examples/reference-", "examples/enterprise-ai-platform")):
        return False
    return (path in FILES or path.startswith(TREES)
            or re.fullmatch(r"docs/images/[\w-]+-80[\w-]*\.png", path))


def export(destination):
    if destination == ROOT or ROOT in destination.parents:
        raise ValueError("Choose a new folder outside the checkout")
    paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    selected = sorted(name for name in paths if name and include(name))
    missing = FILES.difference(selected)
    if missing:
        raise ValueError(f"Missing source files: {sorted(missing)}")
    destination.mkdir(parents=True, exist_ok=False)
    for name in selected:
        source = ROOT / name
        if source.is_symlink() or not source.resolve().is_relative_to(ROOT):
            raise ValueError(name)
        data = source.read_bytes()
        if SENSITIVE.search(data):
            raise ValueError(f"Review before distribution: {name}")
        # Drop internal cross-references, keeping the surrounding technical text.
        if name in {"docs/API.md", "docs/CONTRACT.md", "docs/PROFESSIONAL-GALLERY.md"}:
            def link(match):
                path = match[2].split("#")[0]
                if not path or "://" in path:
                    return match[0]
                to = (source.parent / path).resolve().relative_to(ROOT).as_posix()
                return match[0] if to in selected else match[1]
            data = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", link, data.decode()).encode()
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    (destination / "AGENTS.md").write_text("Read [CONTRIBUTING.md](CONTRIBUTING.md) before making changes.\n", encoding="utf8")
    manifest = destination.with_suffix(".sha256")
    with manifest.open("x", encoding="utf8", newline="\n") as hashes:
        for path in sorted(destination.rglob("*")):
            if path.is_file():
                hashes.write(f"{sha256(path.read_bytes()).hexdigest()}  {path.relative_to(destination).as_posix()}\n")
    print(len(selected) + 1, "files staged for review in", destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    export(parser.parse_args().destination.resolve())
