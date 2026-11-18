import base64
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from diagramengine import Diagram, Edge, Export, ImageParams, Node, NodeParams


FIXTURES = Path(__file__).parent / "fixtures" / "picture-fit"
CASES = [("landscape.png", "contain"), ("landscape.png", "cover"),
         ("portrait.jpg", "contain"), ("portrait.jpg", "cover")]


def picture_document():
    nodes = []
    for i,(file,fit) in enumerate(CASES):
        mime = "png" if file.endswith(".png") else "jpeg"
        data = base64.b64encode((FIXTURES/file).read_bytes()).decode("ascii")
        nodes.append(Node(f"{mime}-{fit}", NodeParams=NodeParams(x=i*150,y=0,width=120,height=120,shape="image"),
                          ImageParams=ImageParams(src=f"data:image/{mime};base64,{data}",fit=fit,
                                                  alt=f"{mime} calibration disc, {fit}")))
    return Diagram(nodes,[Edge("calibration","png-contain","png-cover")],id="picture-fit",title="Instrument symbols")


class EditablePictures(unittest.TestCase):
    def test_unreadable_dimensions_refused_before_publication(self):
        for kind,raw in (("png",b"invalid"),("jpeg",b"\xff\xd8\xff\xe1\x00\x40short")):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as temp:
                doc = picture_document()
                node = doc["nodes"][0]
                node["ImageParams"]["src"] = "data:image/%s;base64,%s" % (kind,base64.b64encode(raw).decode("ascii"))
                path = Path(temp)/"invalid.pptx"
                with self.assertRaisesRegex(ValueError,"pixel dimensions"):
                    Export(doc,path)
                self.assertFalse(path.exists())

    def test_fit_crop_and_preserved_media(self):
        expected = [(30,60,120,60,{}), (180,30,120,120,{"l":"25000","r":"25000"}),
                    (360,30,60,120,{}), (480,30,120,120,{"t":"25000","b":"25000"})]
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)/"pictures.pptx"
            Export(picture_document(),path)
            with ZipFile(path) as deck:
                slide = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
                pictures = slide.findall(".//{*}pic")
                self.assertEqual(len(pictures),len(expected))
                connector = slide.find(".//{*}cxnSp")
                source_id = connector.find(".//{*}stCxn").get("id")
                backing = next(shape for shape in slide.findall(".//{*}sp")
                               if shape.find(".//{*}cNvPr").get("id")==source_id)
                self.assertEqual(backing.find(".//{*}cNvPr").get("name"),"DE node s:png-contain")
                self.assertEqual(backing.find("./{*}spPr/{*}xfrm/{*}ext").get("cy"),str(120*9525))
                for i,(picture,(x,y,w,h,crop)) in enumerate(zip(pictures,expected)):
                    transform = picture.find("./{*}spPr/{*}xfrm")
                    pos,size = transform.find("{*}off"),transform.find("{*}ext")
                    emus = [int(pos.get("x")), int(pos.get("y")), int(size.get("cx")), int(size.get("cy"))]
                    self.assertEqual(emus,[n*9525 for n in (x,y,w,h)])
                    rect = picture.find("./{*}blipFill/{*}srcRect")
                    self.assertEqual({} if rect is None else rect.attrib,crop)
                    source = FIXTURES/CASES[i][0]
                    suffix = ".jpeg" if source.suffix==".jpg" else source.suffix
                    self.assertEqual(deck.read(f"ppt/media/image{i+1}{suffix}"),source.read_bytes())
