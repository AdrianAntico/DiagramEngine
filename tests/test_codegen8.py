import unittest,math
import diagramengine as de
class Codegen8(unittest.TestCase):
 def test_large_programs_are_explicit_and_exact(self):
  d=de.Diagram([de.Node('n'+str(i),metadata={'zero':-0.0,'ulp':1.0000000000000002}) for i in range(150)],id='codegen8')
  for mode in ['concise','complete']:
   r=de.Code(d,language='r',mode=mode);self.assertIn('diagram_nodes <- vector("list", 150)',r);self.assertEqual(r.count(']] <- Node('),150);self.assertNotIn('fromJSON',r)
   scope={};exec(de.Code(d,mode=mode),scope);self.assertEqual(scope['diagram'],d);self.assertLess(math.copysign(1,scope['diagram']['nodes'][0]['metadata']['zero']),0)
if __name__=='__main__':unittest.main()
