import unittest, tempfile, json, inspect, pathlib, copy
from diagramengine import *

try:
    import polars as pl
except ImportError:
    pl=None

class NativeTests(unittest.TestCase):
    def setUp(self):
        self.d=Diagram([Node(1,"number"),Node("1","text",metadata={"precision":"1.0000000000000002","tiny":0.0000000000000002})],[Edge("e",1,"1")],id=0)
    def test_authoring2_parameters(self):
        d=Diagram([Node('a',NodeStyleParams=NodeStyleParams(radius=22))],ThemeParams=ThemeParams(node_background='#123456',selection_color='#abcdef'),LayoutParams=LayoutParams(fit_groups=False,padding=36,header=48),EditorParams=EditorParams(palette=False,grid_visible=False,guides=False))
        self.assertEqual(d['version'],2)
        self.assertEqual(Open(d),d)
        ns={};exec(Code(d),ns);self.assertEqual(ns['diagram'],d)
        self.assertIn('radius',Discover('NodeStyleParams')['NodeStyleParams'])
        with self.assertRaises(ValueError):Diagram([Node('a',NodeStyleParams=NodeStyleParams(radius=-1))])
    def test_v1_additive_migration(self):
        old=copy.deepcopy(self.d);old['version']=1
        additions={'NodeStyleParams':['radius'],'ThemeParams':['node_background','selection_color'],'LayoutParams':['fit_groups','padding','header'],'EditorParams':['palette','grid_visible','guides']}
        for name,keys in additions.items():
            for rec in ([n[name] for n in old['nodes']] if name=='NodeStyleParams' else [old[name]]):
                for key in keys:del rec[key]
        original=copy.deepcopy(old);new=Open(old)
        self.assertEqual(old,original);self.assertEqual(new,self.d)
        del old['nodes'][0]['NodeParams']['width']
        with self.assertRaises(ValueError):Open(old)
    def test_typed_identity(self):self.assertEqual(Inspect(self.d)["nodes"],[1,"1"]);self.assertEqual(self.d["id"],0)
    def test_readable_python(self):
        scope={};exec(Code(self.d),scope);self.assertEqual(scope['diagram'],self.d);self.assertNotIn('json.loads',Code(self.d))
    def test_save_open(self):
        with tempfile.TemporaryDirectory() as t:
            p=pathlib.Path(t)/'d.json';Save(self.d,p);self.assertEqual(Open(p),self.d)
    def test_detached(self):
        value=Inspect(self.d);value['document']['nodes'][0]['label']='bad';self.assertEqual(self.d['nodes'][0]['label'],'number')
    def test_target_geometry(self):
        d=Update(self.d,1,label='new');self.assertEqual(d['nodes'][0]['NodeParams'],self.d['nodes'][0]['NodeParams']);self.assertEqual(d['nodes'][1],self.d['nodes'][1])
    def test_rename(self):
        d=Rename(self.d,1,'renamed');self.assertEqual(d['edges'][0]['source'],'renamed');self.assertEqual(d['nodes'][1]['id'],'1')
    def test_reconnect(self):self.assertEqual(Update(self.d,'e',kind='edge',target_id=1)['edges'][0]['target'],1)
    def test_bad_params(self):
        for f in [lambda:Node('n',NodeParams={}),lambda:Diagram([Node('n'),Node('n')]),lambda:Diagram([Node('n')],[Edge('e','n','missing')]),lambda:Diagram([Node('n',NodeParams=NodeParams(x=0))]),lambda:Update(self.d,1,EdgeParams=EdgeParams()),lambda:Update(self.d,source_id=1),lambda:Diagram(metadata=[]),lambda:Diagram([Node('n',NodeStyleParams=NodeStyleParams(fill='red'))])]:
            with self.assertRaises((ValueError,TypeError)):f()
    def test_cascade(self):
        with self.assertRaises(ValueError):Update(self.d,remove_nodes=[1])
        d=Update(self.d,remove_nodes=[1],cascade=True);self.assertEqual(len(d['edges']),0)
    def test_group_cycle(self):
        with self.assertRaises(ValueError):Diagram([Node('g',NodeParams=NodeParams(shape='group',parent='g'))])
    def test_ports(self):
        with self.assertRaises(ValueError):Diagram([Node('a',ports=[Port('p',direction='input')]),Node('b')],[Edge('e','a','b',EdgeParams=EdgeParams(source_port='p'))])
    def test_safe_payload(self):
        d=Diagram([Node('n','</script><script>bad()</script>')]);html=str(Render(d));self.assertIn('\\u003c/script',html)
    def test_signature_schema(self):
        schema=json.loads(pathlib.Path(__import__('diagramengine').__file__).with_name('assets').joinpath('schema.json').read_text());
        for name,fields in schema['params'].items():self.assertEqual(list(inspect.signature(globals()[name]).parameters),list(fields))
    def test_extreme_values_refuse(self):
        for f in [lambda:Node(10**1000),lambda:Diagram(metadata={'value':10**1000}),lambda:Node('n',NodeParams=NodeParams(x=10**1000,y=0))]:
            with self.assertRaises(ValueError):f()
    def test_nonfinite(self):
        with self.assertRaises(ValueError):Diagram(metadata={'bad':float('nan')})
    def test_portable_objects_and_text(self):
        d=Diagram(metadata={'object':{},'array':[],'null':None,'unicode':'\u03bb'})
        self.assertIn('structure(list(), names=character())',Code(d,'r'))
        for value in ['\x00','\ud800']:
            with self.assertRaises(ValueError):Diagram([Node('n',value)])
    @unittest.skipUnless(pl is not None,'optional Polars runtime')
    def test_prepared_polars(self):
        nodes=pl.DataFrame({'id':['a','b'],'label':['A','B'],'x':[10.,240.],'y':[10.,10.],'precise':['1.0000000000000002','-0']})
        d=Diagram(nodes,pl.DataFrame({'id':['e'],'source':['a'],'target':['b']}));self.assertEqual(d['nodes'][0]['metadata']['precise'],'1.0000000000000002');self.assertEqual(d['nodes'][1]['NodeParams']['x'],240.)
    @unittest.skipUnless(pl is not None,'optional Polars runtime')
    def test_prepared_metadata_refusal(self):
        with self.assertRaises(ValueError):Diagram(pl.DataFrame({'id':['n'],'metadata':[0]}))
        with self.assertRaises(ValueError):Diagram(pl.DataFrame({'id':['n'],'mass':[1],'metadata':[{'mass':2}]}))
    def test_unknown(self):
        with self.assertRaises(TypeError):NodeParams(wdith=300)

if __name__=='__main__':unittest.main()
