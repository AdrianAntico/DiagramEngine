"""Verify the local site, including links to scripts and every live reader."""
from pathlib import Path
import sys
import subprocess
from urllib.parse import unquote, urlsplit
from bs4 import BeautifulSoup

root = Path(sys.argv[1]).resolve(strict=True)
from code_display import verify
verify(root)
pages = {file: BeautifulSoup(file.read_text("utf8"), "html.parser")
         for file in root.glob("*.html") if file.name != "404.html"}
errors = []
checked = 0
for page, doc in pages.items():
    for tag in doc.select("[href], [src]"):
        url = urlsplit(tag.get("href") or tag.get("src") or "")
        if url.scheme or url.netloc:
            continue
        dest = (page.parent / unquote(url.path)).resolve() if url.path else page
        if dest.is_dir():
            dest /= "index.html"
        checked += 1
        if not dest.is_relative_to(root) or not dest.is_file():
            errors.append((page.name, str(dest)))
        elif url.fragment and dest in pages and not pages[dest].find(id=unquote(url.fragment)):
            errors.append((page.name, url.fragment))
for name, count in {"index":1, "playground":1, "gallery":8, "scene":1, "slides":0, "reader":0, "api":0, "license":0}.items():
    doc = pages[root / (name + ".html")]
    frames = {frame["src"] for frame in doc.select("iframe[title]")}
    if len(frames) != count or any((root / src).stat().st_size < 10000 for src in frames):
        errors.append((name, frames))
gallery = pages[root / "gallery.html"]
cards = gallery.select(".tiles a[href]")
if len(cards) != 25 or len({card["href"] for card in cards}) != 25:
    errors.append("Expected 25 different gallery examples")
for card in cards:
    page = pages.get(root / card["href"])
    if not card.img or not page or not page.select_one("a[href$='.py']"):
        errors.append(("Missing preview or source",card["href"]))
        continue
    if not page.select_one(".inventory .doc-grid .te-grid-host") or not page.select_one(".inventory tbody tr") or len(page.select(".tabbed-set[data-tabs='1:3'] .tabbed-block pre code")) != 2:
        errors.append(("Incomplete Atlas inventory or source tabs", card["href"]))
    for suffix in (".R", ".py", ".json"):
        if not page.select_one(f'a[href$="{suffix}"]'):
            errors.append(("Missing model download", card["href"], suffix))
    frame = page.select_one("iframe[title][src]")
    if not frame or (root/frame["src"]).stat().st_size < 10000:
        errors.append(("Missing interactive reader",card["href"]))
for key in ("python", "r"):
    reference = pages[root/(key+".html")]
    if len(reference.select("main h2")) != 194:
        errors.append(("Incomplete API", key))
embeds = sum(len(doc.select("iframe[title]")) for doc in pages.values())
if errors:
    raise SystemExit(str(errors))
subprocess.run([sys.executable, str(Path(__file__).with_name("check_api_design.py")),
                    "--site", str(root)], check=True)
print(f"{len(pages)} pages, {checked} local references, {embeds} live embeds, no broken targets")
