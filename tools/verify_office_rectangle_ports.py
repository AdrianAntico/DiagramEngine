"""Exercise native fractional rectangle glue in hidden PowerPoint.

Usage: python tools/verify_office_rectangle_ports.py NEW_DIR BASELINE.pptx CANDIDATE.pptx [...]
Inputs use the controller fixture from tests/test_pptx_rectangle_ports.py.
"""
import argparse
import json
from pathlib import Path
from statistics import median

from PIL import Image
import win32com.client
from office_process import close_powerpoint, start_powerpoint
from verify_office_editing import indexed, attachments, connection_sites, payload


def read_strokes(slide, deck, image, contour_x):
    w,h = (round(value*4/3) for value in (deck.PageSetup.SlideWidth,deck.PageSetup.SlideHeight))
    slide.Export(str(image),"PNG",w,h)
    hub = indexed(slide)["DE node s:controller"]
    end_x = round((hub.Left+contour_x*hub.Width)*4/3)
    with Image.open(image) as raw:
        im = raw.convert("RGB")
        observed = []
        for ink in ((209,39,101),(18,106,176)):
            ys = [y for y in range(h) if max(abs(a-b) for a,b in zip(im.getpixel((end_x+3,y)),ink))<25]
            observed.append(median(ys) if ys else None)
    expected = [round((hub.Top+offset*hub.Height)*4/3) for offset in (.2,.8)]
    return {"sourceY":expected,"paintedY":observed}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out",type=Path)
    parser.add_argument("decks",type=Path,nargs="+")
    parser.add_argument("--polygon", action="store_true", help="Use the controller fixture's sloped polygon.")
    args = parser.parse_args()
    out = args.out.resolve()
    out.mkdir(parents=True,exist_ok=False)
    app,pid = start_powerpoint(win32com.client)
    results = []
    contour_x = .85 if args.polygon else 1
    try:
        for i,file in enumerate(args.decks):
            file = file.resolve(strict=True)
            original = payload(file)
            edited = out/f"{i}-edited.pptx"
            deck = app.Presentations.Open(str(file),-1,0,0)
            try:
                assert not deck.Windows.Count and not app.Visible
                slide = deck.Slides.Item(1)
                items = indexed(slide)
                hub = items["DE node s:controller"]
                links,sites = attachments(items),connection_sites(items)
                row = {"source":file.name,"officeVersion":app.Version,"visibleWindows":deck.Windows.Count,
                       "connectionSiteCount":hub.ConnectionSiteCount,"connectionSites":sites,
                       "beforeEditing":read_strokes(slide,deck,out/f"{i}-before.png",contour_x)}
                # Edit the native object, then explicitly reconnect each output
                # to its saved site (PowerPoint's own connection-site behavior).
                # Keep the full resized object inside the existing slide margin.
                hub.Top += 6
                hub.Height += 12
                hub.TextFrame.TextRange.Text = "Controller revised"
                for name in sites:
                    glue = items[name].ConnectorFormat
                    glue.BeginDisconnect()
                    glue.BeginConnect(hub,sites[name][0])
                assert attachments(items)==links and connection_sites(items)==sites
                deck.SaveAs(str(edited),24)
            finally:
                deck.Close()
            reopened = app.Presentations.Open(str(edited),-1,0,0)
            try:
                assert not reopened.Windows.Count
                slide = reopened.Slides.Item(1)
                items = indexed(slide)
                assert items["DE node s:controller"].TextFrame.TextRange.Text=="Controller revised"
                assert attachments(items)==links and connection_sites(items)==sites
                row["afterReopen"] = read_strokes(slide,reopened,out/f"{i}-reopened.png",contour_x)
            finally:
                reopened.Close()
            assert payload(edited)==original
            row["nativeAttachmentAndOriginalArchiveSurvive"] = True
            results.append(row)
        (out/"measurements.json").write_text(json.dumps(results,indent=2),encoding="utf8")
        print([(r["source"],r["connectionSiteCount"],r["afterReopen"]) for r in results])
        for row in results[1:]:
            assert row["connectionSiteCount"]==7
            for stage in ("beforeEditing","afterReopen"):
                assert all(y is not None and abs(y-expected)<=3 for y,expected in
                           zip(row[stage]["paintedY"],row[stage]["sourceY"])),row
    finally:
        if not close_powerpoint(app,pid):raise RuntimeError("PowerPoint ownership changed")


if __name__=="__main__":
    main()
