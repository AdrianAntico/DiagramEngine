"""Exercise chosen source conflicts and repeated publication refresh on a real module graph."""

from argparse import ArgumentParser
import asyncio
from hashlib import sha256
import json
import os
from pathlib import Path
from runpy import run_path
import sys

import diagramengine as de
from mcp import Client, StdioServerParameters
from playwright.async_api import async_playwright


REPO = Path(__file__).resolve().parents[1]
BASE = "71ff4c364f2b14d5c9763f18fbfb285e4e4d3593"
INCOMING = "0f054f38c635829e17dd9fef7f2e7554b72fd787"
FOLLOWING = "8d0442966e54602e4c4b4efc5ff08887d952f398"
KERNEL = "module:js:kernel.js"
REVIEWED_LABEL = "Native command dispatch"
SOURCE_LABEL = "Kernel operation entry point"
REVIEW_FIELD = "publication_note"


async def render_reviews(output):
    async with async_playwright() as driver:
        browser = await driver.chromium.launch(channel="chrome", headless=True)
        try:
            checks = {"conflict": ["Unresolved conflict", REVIEWED_LABEL, SOURCE_LABEL],
                      "metadata-conflict": ["Unresolved conflict", "Absent", "Editor review", "null"],
                      "accepted": ["Proposed publication", "Replayed review edits"]}
            for name, expected in checks.items():
                page = await browser.new_page(viewport={"width": 1280, "height": 880})
                page.set_default_timeout(12000)
                await page.goto((output / f"{name}.html").as_uri())
                panel = page.get_by_role("region", name="Publication review", exact=True)
                for text in expected:
                    await panel.get_by_text(text, exact=text in ("Absent", "null")).first.wait_for(state="visible")
                await page.screenshot(path=output / f"{name}.png", animations="disabled")
                await page.close()
        finally:
            await browser.close()


async def verify(repo, output):
    build = run_path(str(REPO / "examples/production-module-dependencies.py"))["build_dependency_diagram"]
    base, incoming, following = [build(repo, revision) for revision in (BASE, INCOMING, FOLLOWING)]
    def source_with_note(document, label, note):
        metadata = de.Inspect(document, KERNEL)["metadata"]
        return de.Update(document, KERNEL, label=label, metadata=metadata | {REVIEW_FIELD: note})

    draft = source_with_note(base, REVIEWED_LABEL, "Editor review")
    incoming = source_with_note(incoming, SOURCE_LABEL, None)
    assert (len(base["edges"]), len(incoming["edges"]), len(following["edges"])) == (84, 85, 117)
    output.mkdir()
    for name, doc in (("base", base), ("reviewed", draft), ("incoming", incoming), ("following", following)):
        de.Save(doc, output / f"{name}.diagram.json")
    saved_inputs = {path: sha256(path.read_bytes()).hexdigest() for path in output.glob("*.json")}

    settings = StdioServerParameters(command=sys.executable,
        args=["-m", "diagramengine", "--workspace", str(output), "mcp"], env=dict(os.environ))
    async with Client(settings) as client:
        async def call(name, **arguments):
            result = await client.call_tool(name, arguments)
            assert not result.is_error, (name, result.content)
            return result.structured_content

        book = await call("diagram_compose_publication", document=base)
        abandoned = await call("diagram_refresh_publication", previous=book, incoming=incoming, reviewed=draft)
        assert abandoned["status"] == "conflict" and abandoned["publication"] is None
        conflict = abandoned["conflict"]
        assert conflict["operation"]["id"] == KERNEL
        assert conflict["choices"] == ["visual", "source"]
        decision = [{"conflict": conflict, "choice": "visual"}]
        await call("diagram_export_publication_review", previous=book, proposal=abandoned, path="conflict.html")
        pending = await call("diagram_refresh_publication", previous=book, incoming=incoming, reviewed=draft,
                             decisions=decision)
        assert pending["status"] == "conflict" and pending["conflict"]["metadata_key"] == REVIEW_FIELD
        await call("diagram_export_publication_review", previous=book, proposal=pending,
                   path="metadata-conflict.html")
        decision.append({"conflict": pending["conflict"], "choice": "source"})
        proposal = await call("diagram_refresh_publication", previous=book, incoming=incoming, reviewed=draft,
                              decisions=decision)
        assert proposal["status"] == "ready", proposal["conflict"]
        edited = proposal["publication"]["pages"][-1]
        assert de.CompareRevisions(edited, de.Update(incoming, KERNEL, label=REVIEWED_LABEL)) == []
        await call("diagram_export_publication_review", previous=book, proposal=proposal, path="accepted.html")
        await call("diagram_save", document=proposal["publication"], path="accepted.diagram.json")
        reopened = await call("diagram_open", path="accepted.diagram.json")
        expected_following = source_with_note(following, SOURCE_LABEL, None)
        resumed = await call("diagram_refresh_publication", previous=reopened, incoming=expected_following)
        assert resumed["status"] == "ready", resumed["conflict"]
        advanced = resumed["publication"]["pages"][-1]
        assert de.CompareRevisions(advanced, source_with_note(following, REVIEWED_LABEL, None)) == []
        stale = await call("diagram_refresh_publication", previous=book, reviewed=draft, decisions=decision,
                           incoming=de.Update(incoming, KERNEL, label="Different incoming review value"))
        assert stale["status"] == "conflict" and stale["publication"] is None

    assert all(sha256(path.read_bytes()).hexdigest() == digest for path, digest in saved_inputs.items())
    await render_reviews(output)
    de.Save(resumed["publication"], output / "following-publication.diagram.json")
    de.Export(advanced, output / "following.R", format="r")
    de.Export(advanced, output / "following.py", format="python")
    assert de.CompareRevisions(advanced, run_path(str(output / "following.py"))["diagram"]) == []
    receipt = {"sourceCommits": [BASE, INCOMING, FOLLOWING],
               "exactSourceLinks": [84, 85, 117], "reviewedLabel": REVIEWED_LABEL,
               "changedViews": len(proposal["changedPages"]), "followingChangedViews": len(resumed["changedPages"]),
               "staleRefused": True, "renderedConflictAndAcceptance": True,
               "inputs": {path.name: digest for path, digest in saved_inputs.items()}}
    (output / "qualification.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt))


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--repo", type=Path, default=REPO)
    arguments = parser.parse_args()
    asyncio.run(verify(arguments.repo.resolve(), arguments.output.resolve()))
