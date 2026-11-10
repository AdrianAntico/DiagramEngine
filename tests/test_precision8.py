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
if __name__=="__main__":unittest.main()
