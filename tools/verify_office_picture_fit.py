"""Compare native picture fit on the matched test_pptx_picture_fit fixture in hidden Office.

Usage: python tools/verify_office_picture_fit.py NEW_DIR BASELINE.pptx PYTHON.pptx R.pptx
"""
import argparse
import json
import posixpath
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from PIL import Image
import win32com.client

from office_process import start_powerpoint, close_powerpoint
from verify_office_editing import indexed, attachments, connection_sites, payload


def measure(slide, path, deck):
    width,height = (round(value*4/3) for value in (deck.PageSetup.SlideWidth,deck.PageSetup.SlideHeight))
    slide.Export(str(path),"PNG",width,height)
    assert (width,height)==(630,180)
    boxes = []
    with Image.open(path) as raw:
        im = raw.convert("RGB")
        for i in range(4):
            left = 30+150*i
            teal = [(x,y) for y in range(30,150) for x in range(left,left+120)
                    if max(abs(c-d) for c,d in zip(im.getpixel((x,y)),(20,162,150))) < 25]
            xs,ys = zip(*teal)
            boxes.append([max(xs)-min(xs)+1,max(ys)-min(ys)+1])
    return boxes


def media(path):
    with ZipFile(path) as deck:
        rels = ET.fromstring(deck.read("ppt/slides/_rels/slide1.xml.rels"))
        by_id = {r.get("Id"):r.get("Target") for r in rels}
        slide = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
        result = {}
        for picture in slide.findall(".//{*}pic"):
            name = picture.find(".//{*}cNvPr").get("name")
            rid = picture.find(".//{*}blip").get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}embed")
            part = posixpath.normpath(posixpath.join("ppt/slides",by_id[rid])).lstrip("/")
            result[name] = deck.read(part)
        return result


def edit_crop(presentation, items, edited):
    image_name = "DE image s:png-cover"
    image = items[image_name]
    old_crop = image.PictureFormat.CropRight
    image.PictureFormat.CropRight = old_crop + 3
    new_crop = image.PictureFormat.CropRight
    assert abs(new_crop-old_crop)>2.9
    image.AlternativeText = "Revised calibration instrument"
    presentation.SaveAs(str(edited),24)
    return new_crop


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output",type=Path)
    parser.add_argument("baseline",type=Path)
    parser.add_argument("candidates",type=Path,nargs="+")
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True,exist_ok=False)
    app,pid = start_powerpoint(win32com.client)
    rows = []
    try:
        for i,source in enumerate([args.baseline,*args.candidates]):
            source = source.resolve(strict=True)
            deck = app.Presentations.Open(str(source),-1,0,0)
            edited = out/f"{i}-office-edited.pptx"
            try:
                assert not deck.Windows.Count and not app.Visible
                slide = deck.Slides.Item(1)
                items = indexed(slide)
                pairs = attachments(items)
                sites = connection_sites(items)
                assert pairs == {"DE edge s:calibration":("DE node s:png-contain","DE node s:png-cover")}
                backing = items["DE node s:png-contain"]
                assert abs(backing.Height-90)<.001 and abs(backing.Width-90)<.001
                assert sum(shape.Type==13 for shape in items.values())==4
                boxes = measure(slide,out/f"{i}-{source.stem}.png",deck)
                row = {"source":source.name,"discPixels":boxes,"nativePictures":4,"powerpoint":app.Version,
                       "backingSizePoints":[backing.Width,backing.Height],"connectorSites":sites,
                       "windowCount":deck.Windows.Count}
                rows.append(row)
                if i:
                    assert all(max(abs(w-size),abs(h-size))<=2 for (w,h),size in zip(boxes,(30,60,30,60))), boxes
                    assert all(abs(w-h)<=2 for w,h in boxes), boxes
                    new_crop = edit_crop(deck,items,edited)
            finally:
                deck.Close()
            if i:
                saved = app.Presentations.Open(str(edited),-1,0,0)
                try:
                    assert saved.Windows.Count==0
                    items = indexed(saved.Slides.Item(1))
                    picture = items["DE image s:png-cover"]
                    assert picture.AlternativeText=="Revised calibration instrument"
                    assert abs(picture.PictureFormat.CropRight-new_crop)<.1
                    assert attachments(items)==pairs and connection_sites(items)==sites
                    assert abs(items["DE node s:png-contain"].Height-90)<.001
                finally:
                    saved.Close()
                assert media(edited)==media(source) and payload(edited)==payload(source)
                row["nativeCropEditSurvivedCloseReopen"] = True
                row["mediaBytesSourceDocumentAndAttachmentsPreserved"] = True
        (out/"measurements.json").write_text(json.dumps(rows,indent=2),encoding="utf8")
        print([(r["source"],r["discPixels"]) for r in rows])
    finally:
        if not close_powerpoint(app,pid):raise RuntimeError("PowerPoint ownership changed")


if __name__=="__main__":
    main()
