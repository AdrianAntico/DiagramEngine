"""Verify and render a real source refresh and an explicit conflicting review."""
from __future__ import annotations

import argparse
from hashlib import sha256
import json
from pathlib import Path
import runpy
from time import perf_counter

from diagramengine import ComposePublication, ExportPublicationReview, NodeStyleParams, Open, RefreshPublication, Save, Update
from playwright.sync_api import expect, sync_playwright


BASE = "eac926bfc5a0735595be5a0b0ac4b37b4947421d"
LATEST = "6967d682aef2bb6702e5e6e6b671b27b81e87ab1"
REVIEWED_ID = "module:js:templates.js"


def build(repo,evidence):
    builder=Path(__file__).resolve().parents[1]/"examples"/"production-module-dependencies.py"
    load=runpy.run_path(str(builder))["build_dependency_diagram"]
    old, incoming = [load(repo,revision) for revision in (BASE,LATEST)]
    previous=ComposePublication(old)
    by_id={node["id"]:node for node in old["nodes"]}
    style=NodeStyleParams(**(by_id[REVIEWED_ID]["NodeStyleParams"]|{"fill":"#e9f3ff"}))
    reviewed=Update(old,REVIEWED_ID,NodeStyleParams=style)
    before=evidence/"before.diagram.json"
    Save(previous,before)
    before_sha=sha256(before.read_bytes()).hexdigest()
    start=perf_counter()
    proposal=RefreshPublication(before,incoming,reviewed=reviewed)
    assert proposal["status"]=="ready"
    value=proposal["publication"]
    elapsed=perf_counter()-start
    assert value["pages"][-1]["edges"]==incoming["edges"]
    assert next(n for n in value["pages"][-1]["nodes"] if n["id"]==REVIEWED_ID)["NodeStyleParams"]["fill"]=="#e9f3ff"
    added=[entry for entry in proposal["sourceChanges"] if entry["change"]=="added" and entry["kind"]=="nodes"]
    assert any(item["id"]=="module:js:publication.js" for item in added)
    assert value["pages"][0]["metadata"]["publicationIndex"]["reusedPages"]
    ready_html=evidence/"ready.html"
    ExportPublicationReview(before,proposal,ready_html)
    Save(value,evidence/"ready.diagram.json")
    conflict_input=Update(incoming,REVIEWED_ID,label="Conflicting input label")
    conflict_reviewed=Update(old,REVIEWED_ID,label="Approved label")
    blocked=RefreshPublication(before,conflict_input,reviewed=conflict_reviewed)
    assert blocked["status"]=="conflict" and blocked["publication"] is None
    assert blocked["conflict"]["operation"]["id"]==REVIEWED_ID
    blocked_html=evidence/"blocked.html"
    ExportPublicationReview(before,blocked,blocked_html)
    assert sha256(before.read_bytes()).hexdigest()==before_sha
    return previous, value, ready_html, blocked_html, {
        "source_commits":[BASE,LATEST], "nodes":[len(old["nodes"]),len(incoming["nodes"])],
        "edges":[len(old["edges"]),len(incoming["edges"])], "changed_pages":len(proposal["changedPages"]),
        "reused_pages":len(value["pages"][0]["metadata"]["publicationIndex"]["reusedPages"]),
        "removed_pages":len(proposal["removedPages"]), "seconds":round(elapsed,3),
        "conflict_on":REVIEWED_ID, "before_archive_sha256":before_sha,
    }


def verify(repo,evidence):
    evidence.mkdir()
    previous, proposed, ready, blocked, data=build(repo,evidence)
    with sync_playwright() as driver, driver.chromium.launch(channel="chrome",headless=True) as browser:
        page=browser.new_page(viewport={"width":1280,"height":840},accept_downloads=True)
        page.set_default_timeout(9000)
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.goto(ready.resolve().as_uri())
        review=page.get_by_role("region",name="Publication review")
        expect(review).to_be_visible()
        review.get_by_text("Source changes",exact=False).first.press("Enter")
        review.get_by_role("combobox",name="Change type").first.select_option("Added")
        review.get_by_text("module:js:publication.js",exact=False).first.click()
        review.get_by_role("button",name='Locate "module:js:publication.js"').press("Enter")
        state=page.evaluate("document.querySelector('[data-de-page]').diagramEngine.Inspect()")
        index=proposed["pages"][0]["metadata"]["publicationIndex"]
        assert state["document"]["id"]==next(n["page"] for n in index["nodes"] if n["id"]=="module:js:publication.js")
        assert state["selection"]["nodes"]==["module:js:publication.js"]
        assert not review.locator(":scope > details").evaluate("(el)=>el.open")
        page.screenshot(path=evidence/"ready.png")
        with page.expect_download() as export:
            page.get_by_role("button",name="Save document").press("Enter")
        save=evidence/"review-save.diagram.json"
        export.value.save_as(save)
        assert Open(save)==proposed

        page.set_viewport_size({"width":390,"height":800})
        page.goto(blocked.resolve().as_uri())
        expect(review.get_by_role("heading",name="Conflict")).to_be_visible()
        expect(review.get_by_text("Approved label",exact=False)).to_be_visible()
        expect(review.get_by_text("Conflicting input label",exact=False)).to_be_visible()
        page.screenshot(path=evidence/"blocked-values-phone.png")
        review.get_by_role("button",name=f'Locate "{REVIEWED_ID}"').press("Enter")
        assert not page.evaluate("document.documentElement.scrollWidth>innerWidth")
        page.screenshot(path=evidence/"blocked-phone.png")
        with page.expect_download() as export:
            page.get_by_role("button",name="Save document").press("Enter")
        prior=evidence/"blocked-previous.diagram.json"
        export.value.save_as(prior)
        assert Open(prior)==previous
        assert not errors, errors
    (evidence/"receipt.json").write_text(json.dumps(data,indent=2)+"\n",encoding="utf8")
    print(json.dumps(data,indent=2))


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination",type=Path)
    parser.add_argument("--repo",type=Path,required=True)
    args=parser.parse_args()
    verify(args.repo,args.destination)
