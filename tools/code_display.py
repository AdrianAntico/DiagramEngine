"""Generate static, copyable TextEngine code during the offline site build."""
from collections import Counter
from html import unescape
import json
from pathlib import Path
import re
import tempfile

from bs4 import BeautifulSoup
from playwright.sync_api import sync_playwright
import textengine as tx


def renderer(page):
    runtime = tx.Assets(AssetParams=tx.AssetParams(fonts="none"))
    page.set_content("<!doctype html>" + str(runtime))
    specs = {}
    for language in ("r", "python"):
        document = tx.Text(tx.Code("source", language=language, id="source"), id="recipe")
        fragment = BeautifulSoup(str(tx.Render(document, assets=False)), "html.parser")
        specs[language] = fragment.select_one("[data-te-value]").string
    page.add_script_tag(content="const codeSpecs = " + json.dumps(specs) + ";")
    page.add_script_tag(path=Path(__file__).with_name("code.js"))


# Match only the escaped source emitted by superfences with Pygments disabled.
FENCE = re.compile(r'<pre class="highlight"><code class="language-(python|py|r|rscript)">(.*?)</code></pre>', re.I | re.S)


INLINE = re.compile(r'<code>([^<\n]+)</code>')
HOST_CALL = re.compile(r'^(?:[A-Za-z_][\w.:]*\s*(?:\(|=(?!=)|<-)|[a-z]+::|inspect\.|[a-z]+\.[A-Z])')


def render(site):
    counts = Counter()
    programs = {}
    pages = {}
    for path in sorted(site.rglob("*.html")):
        if path.relative_to(site).parts[0] == "live":
            continue  # Standalone product exports, outside the documentation template.
        source = path.read_text("utf8")
        if "<pre" not in source and "<code>" not in source:
            continue
        replacements = []
        for match in FENCE.finditer(source):
            lang, code = ("r" if match[1].lower().startswith("r") else "python"), match[2]
            if "<" in code:
                raise ValueError(f"Unexpected markup inside {path} code")
            key = (lang, unescape(code))
            programs[key] = None
            counts[lang] += 1
            replacements.append((match, key))
        # Inline calls have no fence language. Keep browser API examples and
        # plain identifiers alone. Shared syntax defaults to the Python spelling.
        occupied = [m.span() for m, _ in replacements]
        for match in INLINE.finditer(source):
            if any(start <= match.start() < stop for start, stop in occupied):
                continue
            text = unescape(match[1])
            if not HOST_CALL.match(text) or text.startswith(("JSON.", "Math.", "Object.", "Array.")):
                continue
            lang = "r" if re.search(r"::|^(?:formals|library|install\.packages|list|c)\(|=c\(|\b(?:TRUE|FALSE|NULL)\b", text) else "python"
            key = (lang, text)
            programs[key] = None
            counts["inline-" + lang] += 1
            replacements.append((match, key))
        if replacements:
            pages[path] = (source, replacements)

    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        # A local file supplies the secure context TextEngine requires, even offline.
        blank = Path(tmp) / "render.html"
        blank.write_text("<!doctype html><title>Code</title>", "utf8")
        browser = pw.chromium.launch()
        page = browser.new_page(offline=True)
        page.goto(blank.as_uri())
        renderer(page)
        keys = list(programs)
        for start in range(0, len(keys), 32):
            batch = keys[start:start + 32]
            rendered = page.evaluate(
                "items=>items.map(([lang,text])=>renderCode(text,lang).outerHTML)", batch
            )
            programs.update(zip(batch, rendered, strict=True))
        browser.close()

    for path, (source, replacements) in pages.items():
        for match, key in sorted(replacements, key=lambda pair: pair[0].start(), reverse=True):
            block = programs[key]
            if match.re == INLINE:
                block = block.replace("<code ", '<code data-inline="true" ', 1)
            else:
                block = '<div class="highlight"><pre>' + block + '</pre></div>'
            source = source[:match.start()] + block + source[match.end():]
        path.write_text(source, "utf8")
    print("TextEngine", dict(counts), len(programs), "distinct programs on", len(pages), "pages")

def verify(site):
    counts = Counter()
    for path in site.rglob("*.html"):
        if path.relative_to(site).parts[0] == "live":
            continue  # Standalone product exports, outside the documentation template.
        source = path.read_text("utf8")
        for raw in INLINE.findall(source):
            if HOST_CALL.match(unescape(raw)) and not raw.startswith(("JSON.", "Math.", "Object.", "Array.")):
                raise ValueError(f"{path}: inline call bypassed TextEngine: {raw[:50]}")
        if "<pre" not in source:
            continue
        for match in re.finditer(r'<pre[^>]*>\s*(?:<span></span>)?<code([^>]*)>', source):
            attrs = match[1]
            if not re.search(r'language-(sh|bash|text|json|sql|javascript|js|shell|console|yaml|plaintext)"', attrs):
                if 'data-renderer="TextEngine"' not in attrs:
                    raise ValueError(f"{path}: code bypassed TextEngine: {attrs}")
        counts.update(re.findall(r'<code class="language-(r|python)" data-renderer="TextEngine"', source))
    if counts["python"] < 317 or counts["r"] < 230:
        raise ValueError("Expected both Python and R code")
    print("Verified TextEngine blocks", dict(counts))
