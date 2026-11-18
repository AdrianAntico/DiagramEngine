"""Render the perpendicular-port review fixture in hidden PowerPoint and sample its routes.

Usage: python tools/verify_office_perpendicular_routes.py OUT BASELINE.pptx PY.pptx R.pptx
Inputs are the matched review_diagram fixture in tests/test_pptx_perpendicular_ports.py
and its installed R equivalent in tests/pptx_perpendicular_ports.R.
"""
import argparse
import json
from pathlib import Path

from PIL import Image
import win32com.client

from office_process import close_powerpoint, start_powerpoint
from verify_office_editing import attachments, indexed


# Native diagram coordinates (the Office writer adds a 30 px slide margin).
ROUTES = {
    "decision": ([(120,80),(225,80),(225,185),(350,185),(350,240)], (209,39,101)),
    "record": ([(490,110),(490,175),(650,175),(650,240),(685,240)], (18,106,176)),
}


def sample(im, points, color):
    def painted(x, y):
        rgb = im.getpixel((30+round(x), 30+round(y)))
        return max(abs(a-b) for a,b in zip(rgb,color)) < 25

    hits = []
    for a,b in zip(points,points[1:]):
        for t in (.25,.5,.75):
            x = a[0]+t*(b[0]-a[0])
            y = a[1]+t*(b[1]-a[1])
            hits.append(any(painted(x+dx,y+dy) for dx in range(-2,3) for dy in range(-2,3)))
    # Each four-pixel shaft ends in a triangle. Test both shoulders five
    # pixels off the centerline and twelve pixels behind the native target.
    a,b = points[-2:]
    ux = (b[0]>a[0])-(b[0]<a[0])
    uy = (b[1]>a[1])-(b[1]<a[1])
    shoulders = [painted(b[0]-12*ux-k*uy,b[1]-12*uy+k*ux) for k in (-4,4)]
    return {"hits":sum(hits),"total":len(hits),"perSample":hits,"targetArrowShoulders":shoulders}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    parser.add_argument("baseline",type=Path)
    parser.add_argument("candidate",type=Path,nargs="+")
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True,exist_ok=False)
    app,pid = start_powerpoint(win32com.client)
    rows = []
    try:
        for i,path in enumerate([args.baseline,*args.candidate]):
            deck = app.Presentations.Open(str(path.resolve(strict=True)),-1,0,0)
            try:
                assert not deck.Windows.Count and not app.Visible
                slide = deck.Slides.Item(1)
                width,height = [round(n*4/3) for n in (deck.PageSetup.SlideWidth,deck.PageSetup.SlideHeight)]
                assert (width,height)==(880,405)
                image = output / (f"{i}-{path.stem}.png")
                slide.Export(str(image),"PNG",width,height)
                with Image.open(image) as png:
                    rgb = png.convert("RGB")
                    results = {name:sample(rgb,points,color) for name,(points,color) in ROUTES.items()}
                rows.append({"source":path.name,"render":image.name,"routes":results,
                             "nativePairs":attachments(indexed(slide)),"powerpoint":app.Version,
                             "dimensions":[width,height],"visibleWindows":deck.Windows.Count})
            finally:
                deck.Close()
    finally:
        if not close_powerpoint(app,pid):raise RuntimeError("Office ownership changed")
    (output/"measurements.json").write_text(json.dumps(rows,indent=2),encoding="utf8")
    for result in rows[1:]:
        for route in result["routes"].values():
            assert route["hits"]==route["total"] and all(route["targetArrowShoulders"]), result
    print([(r["source"],[v["hits"] for v in r["routes"].values()]) for r in rows])


if __name__=="__main__":
    main()
