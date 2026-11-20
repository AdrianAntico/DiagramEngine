import tempfile, unittest, json
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
import pytest
from diagramengine import Diagram,Node,Edge,NodeParams,NodeStyleParams,EdgeParams,LayoutParams,Port,Export,Import


@pytest.mark.parametrize("direction,sites", [
    ("LR", ("3", "1")), ("RL", ("1", "3")), ("TB", ("2", "0")), ("BT", ("0", "2")),
])
@pytest.mark.parametrize("blocked", [False, True])
def test_backward_elbow_retains_attachments_and_avoids_intermediate_cards(tmp_path, direction, sites, blocked):
    def card(identity, primary, cross):
        if direction in ("RL", "BT"):
            primary = 500 - primary
        x, y = (primary, cross) if direction in ("LR", "RL") else (cross, primary)
        return Node(identity, str(identity), NodeParams=NodeParams(x=x, y=y, width=100, height=60))

    nodes = [card(1, 500, 240), card("1", 0, 0), card("Intermediate module", 220, 120 if blocked else 500)]
    edge = Edge("dependency", 1, "1", EdgeParams=EdgeParams(routing="orthogonal"),
                metadata={"signed": -0.0, "ulp": 1.0000000000000002})
    doc = Diagram(nodes, [edge], LayoutParams=LayoutParams(direction=direction))
    before = json.dumps(doc, sort_keys=True)
    path = tmp_path / "backward.pptx"
    Export(doc, path)
    with ZipFile(path) as deck:
        slide = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
        connector, = slide.findall(".//{*}cxnSp")
        geometry = connector.find(".//{*}prstGeom")
        assert geometry.get("prst") == "bentConnector5"
        first, middle, last = (int(g.get("fmla").split()[1]) for g in geometry.findall(".//{*}gd"))
        assert first < 0 and last > 100000
        if blocked:
            cross_start = 270 if direction in ("LR", "RL") else 290
            middle_cross = cross_start - 240 * middle / 100000
            obstacle_end = 180 if direction in ("LR", "RL") else 220
            assert middle_cross <= 112 or middle_cross >= obstacle_end + 8
        else:
            assert middle == 50000
        assert tuple(connector.find(".//{*}" + name).get("idx") for name in ("stCxn", "endCxn")) == sites
        assert tuple(connector.find(".//{*}" + name).get("id") for name in ("stCxn", "endCxn")) == ("2", "3")
        assert not slide.findall(".//{*}pic")
        archived = json.loads(ET.fromstring(deck.read("customXml/item1.xml")).text)["document"]
        assert json.dumps(archived, sort_keys=True) == before
    assert json.dumps(doc, sort_keys=True) == before


def test_native_elbow_keeps_attachment_sites_and_clears_two_blocked_leads(tmp_path):
    source = Node(1, "Prepare", NodeParams=NodeParams(x=0, y=0, width=110, height=60),
                  ports=[Port("exit", side="right", offset=.4)])
    blockers = [
        Node("upper", NodeParams=NodeParams(x=200, y=0, width=240, height=70)),
        Node("lower", NodeParams=NodeParams(x=150, y=345, width=230, height=70)),
    ]
    for side, shape, preset, stop in [
        ("left", blockers, "bentConnector5", "4"),
        ("top", blockers[:1], "bentConnector4", "4"),
        ("top", [], "bentConnector2", "4"),
    ]:
        target = Node("1", "Validate", NodeParams=NodeParams(x=500, y=350, width=110, height=60),
                      ports=[Port("enter", side=side, offset=.6)])
        edge = Edge(1, 1, "1", "Reviewed route", EdgeParams=EdgeParams(
            routing="orthogonal", source_port="exit", target_port="enter"),
                    metadata={"signed": -0.0, "ulp": 1.0000000000000002})
        document = Diagram([source, target, *shape], [edge])
        native = json.dumps(document, sort_keys=True)
        filename = tmp_path / f"{preset}.pptx"
        Export(document, filename)
        with ZipFile(filename) as zip_file:
            page = ET.fromstring(zip_file.read("ppt/slides/slide1.xml"))
            route = page.find(".//{*}cxnSp")
            geometry = route.find(".//{*}prstGeom")
            assert geometry.get("prst") == preset
            assert len(geometry.findall(".//{*}gd")) == int(preset[-1]) - 2
            start, end = route.find(".//{*}stCxn"), route.find(".//{*}endCxn")
            assert (start.get("id"), end.get("id")) == ("2", "3")
            assert (start.get("idx"), end.get("idx")) == ("4", stop)
            archive = json.loads(ET.fromstring(zip_file.read("customXml/item1.xml")).text)
            assert json.dumps(archive["document"], sort_keys=True) == native
        assert json.dumps(document, sort_keys=True) == native


def test_native_path_label_uses_editable_break_at_separator(tmp_path):
    label = "github.com/prometheus/client_golang"
    authored = "github.com/prometheus/\nclient_golang"
    style = NodeStyleParams(font_family="Arial", font_size=18, font_weight=700)
    nodes = [
        Node("wrap", label, NodeParams=NodeParams(x=0, y=0, width=318, height=75), NodeStyleParams=style),
        Node("wide", label, NodeParams=NodeParams(x=400, y=0, width=550, height=75), NodeStyleParams=style),
        Node("authored", authored, NodeParams=NodeParams(x=0, y=100, width=318, height=75), NodeStyleParams=style),
    ]
    document = Diagram(nodes)
    original = json.dumps(document, sort_keys=True)
    target = tmp_path / "editable-path-name.pptx"
    Export(document, target)
    with ZipFile(target) as deck:
        slide = ET.fromstring(deck.read("ppt/slides/slide1.xml"))
        frames = slide.findall(".//{*}txBody")
        assert [len(frame.findall(".//{*}br")) for frame in frames] == [1, 0, 0]
        assert [len(frame.findall("{*}p")) for frame in frames] == [1, 1, 2]
        assert [run.text for run in frames[0].findall(".//{*}t")] == ["github.com/prometheus/", "client_golang"]
        archived = json.loads(ET.fromstring(deck.read("customXml/item1.xml")).text)["document"]
        assert json.dumps(archived, sort_keys=True) == original
    assert json.dumps(document, sort_keys=True) == original


def test_automatic_elbow_preserves_preexisting_slide_limit(tmp_path):
    right = [Port("right", side="right")]
    nodes = [
        Node("source", NodeParams=NodeParams(x=5216, y=0, width=100, height=60), ports=right),
        Node("target", NodeParams=NodeParams(x=5200, y=140, width=100, height=60), ports=right),
        Node("context", NodeParams=NodeParams(x=0, y=0, width=100, height=60)),
    ]
    edge = Edge("loop-back", "source", "target", EdgeParams=EdgeParams(
        routing="orthogonal", source_port="right", target_port="right"))
    path = tmp_path / "maximum-native-frame.pptx"
    Export(Diagram(nodes, [edge]), path)
    with ZipFile(path) as deck:
        frame = ET.fromstring(deck.read("ppt/presentation.xml")).find(".//{*}sldSz")
        assert int(frame.get("cx")) == 5376 * 9525
        connector = ET.fromstring(deck.read("ppt/slides/slide1.xml")).find(".//{*}cxnSp")
        assert connector.find(".//{*}stCxn").get("idx") == connector.find(".//{*}endCxn").get("idx") == "3"


@pytest.mark.parametrize("vertical", [False, True])
def test_authored_elbow_returns_to_its_endpoint_baseline(tmp_path, vertical):
    def project(x, y):
        return (y, x) if vertical else (x, y)

    def card(identity, x, y, side):
        nx, ny = project(x, y)
        return Node(identity, str(identity), NodeParams=NodeParams(x=nx, y=ny, width=100, height=100),
                    ports=[Port("terminal", side=side, offset=.4)])

    nodes = [card(1, 0, 0, "bottom" if vertical else "right"),
             card("1", 680, 0, "top" if vertical else "left")]
    pins = [project(x, y) for x, y in [(190, 40), (190, -82), (590, -82), (590, 40)]]
    edge = Edge("review", 1, "1", "Approved route", EdgeParams=EdgeParams(
        routing="straight", source_port="terminal", target_port="terminal", waypoints=pins),
        metadata={"signed": -0.0, "ulp": 1.0000000000000002})
    document = Diagram(nodes, [edge])
    initial = json.dumps(document, sort_keys=True)
    path = tmp_path / "authored-baseline-elbow.pptx"
    Export(document, path)
    with ZipFile(path) as deck:
        connector = ET.fromstring(deck.read("ppt/slides/slide1.xml")).find(".//{*}cxnSp")
        geometry = connector.find(".//{*}prstGeom")
        guides = {g.get("name"): int(g.get("fmla").split()[1]) for g in geometry.findall(".//{*}gd")}
        assert geometry.get("prst") == "bentConnector5"
        assert guides == {"adj1": 15517, "adj2": -48800000, "adj3": 84483}
        transform = connector.find(".//{*}xfrm")
        assert transform.get("rot") == ("5400000" if vertical else None)
        assert transform.find("{*}ext").get("cy") == "2381"
        assert connector.find(".//{*}stCxn").get("idx") == connector.find(".//{*}endCxn").get("idx") == "4"
        archived = json.loads(ET.fromstring(deck.read("customXml/item1.xml")).text)["document"]
        assert json.dumps(archived, sort_keys=True) == initial
    assert json.dumps(document, sort_keys=True) == initial

class NativeRoutes(unittest.TestCase):
 def test_radial_implicit_ports_face_each_other_without_changing_native_records(self):
  nodes = [Node('a', NodeParams=NodeParams(x=300, y=100, width=100, height=60),
                ports=[Port('up', side='top')]),
           Node('b', NodeParams=NodeParams(x=30, y=110, width=100, height=60))]
  cases = [
      (EdgeParams(routing='straight'), ('1', '3')),
      (EdgeParams(routing='straight', source_port='up'), ('0', '3')),
      (EdgeParams(routing='straight', waypoints=[(200, 220)]), ('3', '1')),
  ]
  with tempfile.TemporaryDirectory() as folder:
   for index, (params, sites) in enumerate(cases):
    with self.subTest(sites=sites):
     document = Diagram(nodes, [Edge('e', 'a', 'b', EdgeParams=params)],
                        LayoutParams=LayoutParams(algorithm='elk-radial'))
     path = Path(folder) / f'radial-{index}.pptx'
     Export(document, path)
     with ZipFile(path) as archive:
      slide = ET.fromstring(archive.read('ppt/slides/slide1.xml'))
      drawing = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
      source = slide.find('.//' + drawing + 'stCxn')
      target = slide.find('.//' + drawing + 'endCxn')
      self.assertEqual((source.get('idx'), target.get('idx')), sites)
      self.assertNotEqual(source.get('id'), target.get('id'))
      companion = json.loads(ET.fromstring(archive.read('customXml/item1.xml')).text)
      self.assertEqual(companion['document'], document)

 def test_backward_routes_preserve_ports_and_source(self):
  with tempfile.TemporaryDirectory() as folder:
   for direction,x1,x2 in [('LR',400,20),('RL',20,400)]:
    for routing,preset in [('orthogonal','bentConnector5'),('straight','line'),('curve','curvedConnector5')]:
     d=Diagram([Node('a',NodeParams=NodeParams(x=x1,y=20)),Node('b',NodeParams=NodeParams(x=x2,y=240))],[Edge('e','a','b',EdgeParams=EdgeParams(routing=routing))],LayoutParams=LayoutParams(direction=direction))
     original=json.dumps(d,sort_keys=True);path=Path(folder)/(direction+routing+'.pptx');Export(d,path)
     with ZipFile(path) as z:
      slide=ET.fromstring(z.read('ppt/slides/slide1.xml'));a='{http://schemas.openxmlformats.org/drawingml/2006/main}';p='{http://schemas.openxmlformats.org/presentationml/2006/main}'
      edge=slide.find('.//'+p+'cxnSp');geom=edge.find('.//'+a+'prstGeom');self.assertEqual(geom.get('prst'),preset)
      start=edge.find('.//'+a+'stCxn');end=edge.find('.//'+a+'endCxn');self.assertEqual((start.get('idx'),end.get('idx')),('3','1')if direction=='LR'else('1','3'))
      if routing in ('orthogonal','curve'):
       v={n.get('name'):int(n.get('fmla').split()[1])for n in geom.findall('.//'+a+'gd')};self.assertLess(v['adj1'],0);self.assertGreater(v['adj3'],100000);self.assertEqual(v['adj2'],50000)
      payload=json.loads(ET.fromstring(z.read('customXml/item1.xml')).text);self.assertEqual(payload['document'],d)
     self.assertEqual(json.dumps(d,sort_keys=True),original)

class ExtendedNativeRoutes(unittest.TestCase):
 def test_horizontal_vertical_and_level_routes(self):
  with tempfile.TemporaryDirectory()as folder:
   for direction,first,second in [('LR',(400,20),(20,20)),('RL',(20,20),(400,20)),('TB',(20,400),(20,20)),('BT',(20,20),(20,400)),('TB',(220,400),(20,20)),('BT',(20,20),(220,400))]:
    d=Diagram([Node('a',NodeParams=NodeParams(x=first[0],y=first[1])),Node('b',NodeParams=NodeParams(x=second[0],y=second[1]))],[Edge('e','a','b',EdgeParams=EdgeParams(routing='orthogonal'))],LayoutParams=LayoutParams(direction=direction))
    path=Path(folder)/(direction+str(first[0])+'.pptx');Export(d,path)
    with ZipFile(path)as z:
     root=ET.fromstring(z.read('ppt/slides/slide1.xml'));a='{http://schemas.openxmlformats.org/drawingml/2006/main}';p='{http://schemas.openxmlformats.org/presentationml/2006/main}';edge=root.find('.//'+p+'cxnSp');geom=edge.find('.//'+a+'prstGeom');self.assertEqual(geom.get('prst'),'bentConnector5')
     sites=(edge.find('.//'+a+'stCxn').get('idx'),edge.find('.//'+a+'endCxn').get('idx'));self.assertEqual(sites,{'LR':('3','1'),'RL':('1','3'),'TB':('2','0'),'BT':('0','2')}[direction])
     values={g.get('name'):int(g.get('fmla').split()[1])for g in geom.findall('.//'+a+'gd')};self.assertLess(values['adj1'],0);self.assertGreater(values['adj3'],100000);self.assertTrue(all(abs(v)<2147483647 for v in values.values()))

 def test_literal_nested_route_uses_native_bend_without_changing_document(self):
  d=Import(Path(__file__).parent/'fixtures'/'drawio'/'nested-authored.drawio')
  self.assertEqual(d['edges'][0]['EdgeParams']['routing'],'straight')
  self.assertEqual(d['edges'][0]['EdgeParams']['waypoints'],[[200,74],[200,175]])
  with tempfile.TemporaryDirectory() as folder:
   self.assert_literal_preset(d,Path(folder)/'nested.pptx','bentConnector3',{'adj1':47059},False)

 def test_vertical_literal_route_and_diagonal_fallback(self):
  nodes=[Node('a',NodeParams=NodeParams(x=20,y=20,width=100,height=80)),
         Node('b',NodeParams=NodeParams(x=160,y=300,width=100,height=80))]
  with tempfile.TemporaryDirectory() as folder:
   for pins,preset,values,rotated in (
       ([(70,200),(210,200)],'bentConnector3',{'adj1':50000},True),
       ([(90,200),(210,200)],'line',{},False)):
    with self.subTest(preset=preset):
     d=Diagram(nodes,[Edge('e','a','b',EdgeParams=EdgeParams(routing='straight',waypoints=pins))],
               LayoutParams=LayoutParams(direction='TB'))
     self.assert_literal_preset(d,Path(folder)/(preset+'.pptx'),preset,values,rotated)

 def assert_literal_preset(self,d,path,preset,values,rotated):
  original=json.dumps(d,sort_keys=True)
  Export(d,path)
  a='{http://schemas.openxmlformats.org/drawingml/2006/main}'
  p='{http://schemas.openxmlformats.org/presentationml/2006/main}'
  with ZipFile(path) as z:
   edge=ET.fromstring(z.read('ppt/slides/slide1.xml')).find('.//'+p+'cxnSp')
   geom=edge.find('.//'+a+'prstGeom')
   self.assertEqual(geom.get('prst'),preset)
   self.assertEqual({g.get('name'):int(g.get('fmla').split()[1]) for g in geom.findall('.//'+a+'gd')},values)
   self.assertEqual(edge.find('.//'+a+'xfrm').get('rot'),'5400000' if rotated else None)
   self.assertIsNotNone(edge.find('.//'+a+'stCxn'))
   self.assertIsNotNone(edge.find('.//'+a+'endCxn'))
   payload=json.loads(ET.fromstring(z.read('customXml/item1.xml')).text)
   self.assertEqual(payload['document'],d)
   mapped=next(record for record in payload['objects'] if record['kind']=='edge')
   self.assertEqual(mapped['waypointGeometry'],'native-orthogonal' if values else 'companion-only')
  self.assertEqual(json.dumps(d,sort_keys=True),original)
