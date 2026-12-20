"""Fail qualification on hidden or positional example settings. Never execute snippets."""

import argparse
import ast
import re
import subprocess
import tempfile
import textwrap
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

ROOT = next(p for p in Path(__file__).resolve().parents if (p / "DESCRIPTION").exists())
ENGINE = re.search(r"(?m)^Package:\s*(\w+)", (ROOT / "DESCRIPTION").read_text("utf8"))[
    1
]
LIMIT = (
    {
        "Metric": 0,
        "Reference": 0,
        "Disclosure": 0,
        "Citation": 0,
        "Footnote": 0,
        "Image": 0,
        "Link": 0,
        "Code": 0,
    }
    if ENGINE == "TextEngine"
    else {}
)
if ENGINE == "DiagramEngine":
    LIMIT.update(Scene3D=0, Node=2, Edge=4)


def name(node):
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        return node.attr
    return ""


def direct(node, key):
    if isinstance(node, ast.IfExp):
        return direct(node.body, key) and direct(node.orelse, key)
    if isinstance(node, ast.Constant) and node.value is None:
        return True
    if not isinstance(node, ast.Call):
        return False
    if (
        key != "ComponentsParams"
        and name(node.func) == "ComponentsParams"
        and ENGINE == "PlotEngine"
    ):
        return bool(node.args) and all(
            isinstance(item, ast.Starred)
            and isinstance(item.value, ast.Name)
            or direct(
                item.value.elt
                if isinstance(item, ast.Starred)
                and isinstance(item.value, ast.GeneratorExp)
                else item,
                key,
            )
            for item in node.args
        )
    if name(node.func) == "NamedComponentsParams" and ENGINE == "PlotEngine":
        return any(
            arg.arg == "ComponentsParams" and direct(arg.value, key)
            for arg in node.keywords
        )
    if key == "ComponentsParams" and name(node.func) == key:
        return True
    return name(node.func) == key


VECTOR_ROLES = ('Port', 'SelectionBinding')


def repeated_constructor(call):
    if not isinstance(call, ast.Call):
        return False
    if name(call.func) == "Paragraph":
        return "Paragraph" in VECTOR_ROLES and len(call.args) == 1 and not call.keywords
    return name(call.func) in VECTOR_ROLES


def python_errors(source):
    try:
        tree = ast.parse(source)
    except SyntaxError as exc:
        yield exc.lineno or 1, exc.msg
        return
    for call in ast.walk(tree):
        if isinstance(call, (ast.ListComp, ast.GeneratorExp)) and repeated_constructor(call.elt):
            yield call.lineno, f"use aligned columns for {name(call.elt.func)}"
        if isinstance(call, ast.For):
            for statement in call.body:
                if isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call):
                    append = statement.value
                    if name(append.func) == "append" and append.args and repeated_constructor(append.args[0]):
                        yield call.lineno, "pass a column instead of appending constructors"
        if not isinstance(call, ast.Call):
            continue
        op = name(call.func)
        if op.endswith("Params") and any(isinstance(v, ast.Call) and name(v.func) == op
                                         for v in [*call.args, *(kw.value for kw in call.keywords)]):
            yield call.lineno, f"remove redundant {op} constructor"
        limit = LIMIT.get(op)
        if op.endswith("Params") and op != "ComponentsParams":
            limit = 0
        if limit is not None and len(call.args) > limit:
            yield call.lineno, f"name the arguments to {op}"
        for arg in call.keywords:
            if arg.arg and (
                (op[:1].isupper() and arg.arg.endswith("_params"))
                or (
                    arg.arg.endswith("Params")
                    and not re.fullmatch(r"[A-Z][a-zA-Z0-9]*Params", arg.arg)
                )
            ):
                yield arg.lineno, f"use a PascalCase Params name instead of {arg.arg}"
            elif (
                arg.arg
                and arg.arg.endswith("Params")
                and not direct(arg.value, arg.arg)
            ):
                yield arg.lineno, f"use {arg.arg}={arg.arg}(...) directly"


class Blocks(HTMLParser):
    """Material strips language classes. Preserve the actual highlighted text."""

    def __init__(self):
        super().__init__()
        self.blocks = []
        self.pre = False
        self.buf = None

    def handle_starttag(self, tag, attrs):
        if tag == "pre":
            self.pre = True
        if tag == "code" and self.pre:
            self.buf = []
            self.line = self.getpos()[0]

    def handle_data(self, data):
        if self.buf is not None:
            self.buf.append(data)

    def handle_endtag(self, tag):
        if tag == "code" and self.buf is not None:
            self.blocks.append((self.line, "".join(self.buf)))
            self.buf = None
        if tag == "pre":
            self.pre = False


FENCE = re.compile(r"(?im)^[ \t]*([\x60~]{3,})([^\n]*)\n([\s\S]*?)^[ \t]*\1[ \t]*$")
RELEVANT = re.compile(
    r"\b\w+(?:Params|_params)\b|\b(?:" + "|".join(LIMIT or ["Scene3D"]) + r")\s*\("
)


def blocks(path):
    text = path.read_text("utf-8-sig")
    suffix = path.suffix.lower()
    if suffix in (".py", ".r"):
        yield 1, suffix[1:], text
    elif suffix == ".fragment":
        parser = Blocks()
        parser.feed("<pre>" + text + "</pre>")
        if len(parser.blocks) != 1:
            raise ValueError(f"{path}: expected a highlighted code fragment")
        yield 1, path.with_suffix("").suffix.lower()[1:], parser.blocks[0][1]
    elif suffix == ".rd":
        for m in re.finditer(
            r"\\examples\s*\{(.*?)^\}(?=\s*(?:\\|\Z))", text, re.MULTILINE | re.DOTALL
        ):
            yield (
                text.count("\n", 0, m.start(1)) + 1,
                "r",
                re.sub(r"\\(?:dontrun|donttest|dontshow)\{", "{", m[1]),
            )
    elif suffix == ".html":
        parser = Blocks()
        parser.feed(text)
        for line, code in parser.blocks:
            yield line, "", code
    else:
        for m in FENCE.finditer(text):
            lang = m[2].strip().strip("{}").lstrip(".").lower().split(" ")[0]
            if lang not in ("python", "py", "r", "rscript"):
                continue
            yield text.count("\n", 0, m.start(3)) + 1, lang, m[3]


def sources():
    files = (
        subprocess.check_output(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"],
            cwd=ROOT,
        )
        .decode()
        .split("\0")
    )
    for rel in files:
        if not rel:
            continue
        path = ROOT / rel
        if not path.is_file():
            continue
        if path.suffix.lower() in (".md", ".rmd", ".qmd", ".rd"):
            if rel.startswith(
                (
                    "docs/",
                    "docs-site/",
                    "man/",
                    "skills/",
                    "examples/",
                    "inst/examples/",
                    "README",
                    "python/README",
                    "python/examples/",
                )
            ):
                yield path
        elif path.suffix.lower() in (".py", ".r") and rel.startswith(
            (
                "inst/examples/",
                "examples/",
                "python/examples/",
                "docs-site/examples/",
                "docs-site/atlas-components/",
                "docs-site/real-world-gallery/",
                "dev/examples/",
                "dev/tools/readme_examples/",
                "docs/examples/",
            )
        ):
            yield path


def published(site):
    for path in site.rglob("*"):
        if (
            path.suffix.lower() in (".r", ".py")
            or path.name.endswith((".R.fragment", ".py.fragment"))
            or path.suffix == ".html"
            and b"<pre" in path.read_bytes()
        ):
            yield path


def examples(paths, root):
    for path in paths:
        rel = path.relative_to(root).as_posix()
        for line, lang, code in blocks(path):
            code = textwrap.dedent(code)
            if not RELEVANT.search(code) and path.suffix.lower() not in (
                ".py",
                ".r",
                ".fragment",
            ):
                continue
            if (
                path.suffix.lower() in (".md", ".html")
                and (
                    "reference/" in rel.lower()
                    or "/api/" in rel.lower()
                    or path.name.lower()
                    in ("api.md", "api.html", "agent-api.md", "python.html", "r.html")
                )
                and re.match(r"^\w+\s*\(", code.strip())
                and (
                    "Params:" in code
                    or not re.search(
                        r"\w+Params\s*=\s*(?!(?:list\(\)|NULL|None|UNSET)\s*[,\)])\w",
                        code,
                    )
                )
            ):
                continue  # generated usage signatures
            if not lang and not re.search(
                r"(?m)^(?:from |import |library\(|[\w.]+\s*(?:<-|=|\())", code
            ):
                continue
            if rel.lower().endswith(
                ("/documents.md", "/slides.md", "/documents.html", "/slides.html")
            ) and code.startswith(
                ("DocumentParams(path, index,", "PptxFrameParams(left, top,")
            ):
                continue
            if lang in ("", "python", "rscript", "r"):
                if (
                    path.suffix.lower() in (".md", ".html")
                    and re.match(r"^\w+\(.*\) -> ", code, re.DOTALL)
                    and "import " not in code
                ):
                    continue  # type signature
                if not lang:
                    lang = (
                        "py"
                        if re.search(r"(?m)^(?:from |import |def )", code)
                        else (
                            "r"
                            if re.search(
                                r"<-|library\(|::|\b(?:TRUE|FALSE|NULL)\b", code
                            )
                            else "py"
                        )
                    )
                elif lang == "python":
                    lang = "py"
                elif lang == "rscript":
                    lang = "r"
            yield rel, line, lang, code


def regression_tests():
    # Exercise extraction as well as call inspection. A change to highlighting,
    # wrappers or indentation must not turn the negative controls into empty input.
    with tempfile.TemporaryDirectory() as directory:
        sample = Path(directory)
        markdown = sample / "README.md"
        markdown.write_text(
            '=== "R"\n\n    ~~~r\n    Table(InteractionParams = quiet)\n    ~~~\n'
            '=== "Python"\n\n    ~~~python\n    Chart(TitleParams=heading("title"))\n    ~~~\n',
            encoding="utf8",
        )
        html = sample / "index.html"
        html.write_text(
            "<pre><code>chart &lt;- Table(InteractionParams = <span>quiet</span>)</code></pre>"
            '<pre><code>chart = Chart(TitleParams=<span>heading</span>("title"))</code></pre>',
            encoding="utf8",
        )
        for page in (markdown, html):
            parsed = list(examples([page], sample))
            if (
                [entry[2] for entry in parsed] != ["r", "py"]
                or "quiet" not in parsed[0][3]
                or "heading" not in parsed[1][3]
            ):
                raise SystemExit(f"Missing example regression control in {page.name}")
    # Negative controls mirror the errors seen in the public galleries.
    cases = [
        ("[Port(x) for x in inputs]", False),
        ("Port(id=sides, side=sides)", True),
        ("StyleParams(StyleParams=StyleParams())", False),
        ("Chart(TitleParams=heading('Title'))", False),
        ("Table(InteractionParams=quiet)", False),
        ("Table(interaction_params=quiet)", False),
        ("Chart(GridParams=TitleParams(text='x'))", False),
        ("Chart(GridParams={'top': 20})", False),
        ("Chart(TitleParams=pe.TitleParams('Title'))", False),
        (
            "Chart(DisplayParams=DisplayParams(breakpoints=DisplayBreakpointParams(700, layout)))",
            False,
        ),
        ("Chart(data, TitleParams=pe.TitleParams(text='x'))", True),
        ("rk_items(dist_params=data)", True),
        ("Table(data, InteractionParams=InteractionParams(search=False))", True),
    ]
    if ENGINE == "TextEngine":
        cases += [
            ("Metric('Rate', '42')", False),
            ("Metric(label='Rate', value='42')", True),
        ]
    if ENGINE == "DiagramEngine":
        cases += [
            ("Node('id', 'label', NodeParams(x=1))", False),
            ("Node('id', 'label', NodeParams=NodeParams(x=1))", True),
        ]
    for snippet, valid in cases:
        if (not list(python_errors(snippet))) != valid:
            raise SystemExit(f"Python regression control failed: {snippet}")


def check(paths, root, stage):
    counts = Counter()
    failures = []
    jobs = {}
    for rel, start, lang, code in examples(paths, root):
        counts[lang] += 1
        jobs.setdefault((lang, code), []).append((rel, start))
    with tempfile.TemporaryDirectory() as tmp:
        batch = Path(tmp) / "batch"
        with batch.open("w", encoding="utf8", newline="\n") as stream:
            for (lang, code), locations in jobs.items():
                rel, start = locations[0]
                if lang == "r":
                    stream.write(f"{rel}\t{start}\t{len(code.splitlines())}\n")
                    stream.write("\n".join(code.splitlines()) + "\n")
                else:
                    for offset, message in python_errors(code):
                        failures.append(f"{rel}:{start + offset - 1}: {message}")
        result = subprocess.run(
            [
                "Rscript",
                "--vanilla",
                str(Path(__file__).with_suffix(".R")),
                str(batch),
                ENGINE,
            ],
            check=False,
        )
        if result.returncode:
            failures.append("R checks failed")
    print(stage, dict(counts), "distinct programs or snippets", len(jobs))
    if not counts["r"] or not counts["py"]:
        failures.append("missing R or Python coverage")
    if failures:
        raise SystemExit("\n".join(failures))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--site", type=Path)
    args = cli.parse_args()
    regression_tests()
    check(sources(), ROOT, "source")
    if args.site:
        if not (args.site / "index.html").is_file():
            raise SystemExit("Build the documentation site first.")
        check(published(args.site), args.site, "built site")
