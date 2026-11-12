import unittest,math,tempfile
from pathlib import Path
import diagramengine as de
class Precision8(unittest.TestCase):
 def test_numeric_zero_code_native_and_kernel(self):
  d=de.Diagram([de.Node(1,"Numeric",NodeParams=de.NodeParams(x=-0.0,y=0),metadata={"zero":-0.0,"ulp":1.0000000000000002}),de.Node("1","String")],[de.Edge("e",1,"1")],id="precision8")
  for mode in ["concise","complete"]:
   scope={};exec(de.Code(d,mode=mode),scope);self.assertEqual(math.copysign(1,scope["diagram"]["nodes"][0]["NodeParams"]["x"]),-1)
  with tempfile.TemporaryDirectory() as folder:
   p=Path(folder)/"d.json";de.Save(d,p);back=de.Open(p);self.assertEqual(math.copysign(1,back["nodes"][0]["metadata"]["zero"]),-1)
   for fmt in ["mermaid","dot","drawio"]:
    p=Path(folder)/("d."+fmt);de.Export(d,p);back=de.Import(p);self.assertEqual(math.copysign(1,back["nodes"][0]["metadata"]["zero"]),-1);self.assertEqual(back,d)

 def test_finite_binary64_range_and_exact_integer_boundary(self):
  values=[-0.0,0.0,1.0000000000000002,math.ulp(0.0),-math.ulp(0.0),
          float.fromhex("0x1.0000000000000p-1022"),9007199254740992.0,
          1e100,float.fromhex("0x1.fffffffffffffp+1023"),-1.7976931348623157e308]
  d=de.Diagram([de.Node(1,metadata={"values":values,"literal":"9007199254740993"}),de.Node("1")],
               [de.Edge("e",1,"1")],id="binary64-range")
  def exact(doc):
   node=doc["nodes"][0]
   self.assertEqual([float(v).hex() for v in node["metadata"]["values"]],[v.hex() for v in values])
   self.assertEqual(node["metadata"]["literal"],"9007199254740993")
   self.assertIs(type(doc["edges"][0]["source"]),int)
   self.assertIs(type(doc["edges"][0]["target"]),str)
  with tempfile.TemporaryDirectory() as folder:
   p=Path(folder)/"d.json"
   de.Save(d,p)
   exact(de.Open(p))
   native=p.read_text()
   p.write_text(native.replace("9007199254740992.0","9007199254740993"))
   with self.assertRaisesRegex(ValueError,"exact integer"):
    de.Open(p)
   for fmt in ("mermaid","dot","drawio"):
    p=Path(folder)/("d."+fmt)
    de.Export(d,p)
    exact(de.Import(p))
  exact(de.Arrange(d))
  scope={};exec(de.Code(d),scope);exact(scope["diagram"])
  with self.assertRaisesRegex(ValueError,"exact integer"):
   de.Diagram([de.Node("a",metadata={"bad":9007199254740993})])
  with self.assertRaisesRegex(ValueError,"Identity"):
   de.Node(9007199254740992.0)
if __name__=="__main__":unittest.main()
