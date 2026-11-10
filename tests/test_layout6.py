import unittest, copy, tempfile
from pathlib import Path
from diagramengine import *

class CompoundLayoutTests(unittest.TestCase):
    def fixture(self):
        return Diagram([
            Node('system','Research system',NodeParams=NodeParams(shape='group',x=0,y=0,width=1000,height=700)),
            Node('lane','Prepared observations',NodeParams=NodeParams(shape='group',parent='system',x=30,y=70,width=650,height=360)),
            Node(1,'Prepared input',NodeParams=NodeParams(parent='lane',x=20,y=70),metadata={'supplied':1.0000000000000002}),
            Node('1','Independent review',NodeParams=NodeParams(parent='lane',x=240,y=70)),
            Node('result','Published result',NodeParams=NodeParams(x=1200,y=0))],
            [Edge('a',1,'1','Review',EdgeParams=EdgeParams(routing='orthogonal')),
             Edge('b','1','result','Explicit supplied relationship',EdgeParams=EdgeParams(routing='orthogonal'))],
            id='compound-6',title='Nested technical diagram',LayoutParams=LayoutParams(algorithm='elk-layered'),
            metadata={'quantity':'1.0000000000000002','ulp':1.0000000000000002})
    def test_compound_host(self):
        d=self.fixture();before=copy.deepcopy(d);out=Arrange(d)
        self.assertEqual(d,before);self.assertEqual(out['metadata'],d['metadata'])
        self.assertEqual([n['id'] for n in out['nodes']],[n['id'] for n in d['nodes']])
        self.assertEqual([(e['id'],e['source'],e['target']) for e in out['edges']],[(e['id'],e['source'],e['target']) for e in d['edges']])
        index={type(n['id']).__name__+str(n['id']):n for n in out['nodes']}
        for n in out['nodes']:
            g=n['NodeParams']
            if g['parent'] is None:continue
            parent=index[type(g['parent']).__name__+str(g['parent'])]['NodeParams']
            self.assertGreaterEqual(g['x'],d['LayoutParams']['padding']);self.assertGreaterEqual(g['y'],d['LayoutParams']['padding']+d['LayoutParams']['header'])
            self.assertLessEqual(g['x']+g['width'],parent['width']);self.assertLessEqual(g['y']+g['height'],parent['height'])
        for mode in ['concise','complete']:
            scope={};exec(Code(out,mode=mode),scope);self.assertEqual(scope['diagram'],out)
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'diagram.json';Save(out,path);self.assertEqual(Open(path),out)
    def test_constraints_and_refusals(self):
        d=self.fixture();out=Arrange(d,fixed=[1]);self.assertEqual(out['nodes'][2],d['nodes'][2]);self.assertEqual(out['nodes'][0],d['nodes'][0])
        with self.assertRaisesRegex(ValueError,'siblings'):Arrange(d,fixed=[1,'result'])
        with self.assertRaises(ValueError):Arrange(d,ids=[])
        with self.assertRaisesRegex(ValueError,'Node.js'):Arrange(d,node='missing-diagramengine-node-executable')
        with self.assertRaisesRegex(ValueError,'positive'):Arrange(d,timeout=0)
        with self.assertRaises(ValueError):Arrange(d,LayoutParams=LayoutParams(algorithm='unknown'))
    def test_four_directions_and_existing_algorithms(self):
        for direction in ['LR','RL','TB','BT']:
            d=Arrange(self.fixture(),LayoutParams=LayoutParams(algorithm='elk-layered',direction=direction))
            self.assertEqual(d['LayoutParams']['direction'],direction)
        for algorithm in ['dagre','grid']:
            self.assertEqual(Arrange(self.fixture(),LayoutParams=LayoutParams(algorithm=algorithm))['id'],'compound-6')

if __name__=='__main__':unittest.main()
