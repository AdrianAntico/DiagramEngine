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
        self.assertEqual(d['version'],5)
        self.assertEqual(Open(d),d)
        ns={};exec(Code(d),ns);self.assertEqual(ns['diagram'],d)
        self.assertIn('radius',Discover('NodeStyleParams')['NodeStyleParams'])
        with self.assertRaises(ValueError):Diagram([Node('a',NodeStyleParams=NodeStyleParams(radius=-1))])
    def test_v3_content_migration_preserves_values(self):
        old=copy.deepcopy(self.d);old['version']=3
        for node in old['nodes']:del node['NodeContentParams']
        before=copy.deepcopy(old)
        self.assertEqual(Open(old),self.d);self.assertEqual(old,before)
        invalid=copy.deepcopy(self.d);del invalid['nodes'][0]['NodeContentParams']['kind']
        with self.assertRaises(ValueError):Open(invalid)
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
    def test_codegen_modes_exact_and_geometry(self):
        d=Diagram([Node('a','',NodeParams=NodeParams(x=0,y=0),NodeStyleParams=NodeStyleParams(fill='#ffffff')),Node('b','λ',metadata={'ulp':1.0000000000000002,'object':{},'array':[]})],[Edge('e','a','b','caption',EdgeParams=EdgeParams(label_offset_x=13.25,label_offset_y=-7.5))],ThemeParams=ThemeParams(mode='ink'))
        for mode in ['concise','complete']:
            scope={};exec(Code(d,mode=mode),scope);self.assertEqual(scope['diagram'],d)
        concise=Code(d);self.assertNotIn('ImageParams',concise);self.assertIn("fill='#ffffff'",concise);self.assertIn('x=0',concise)
        self.assertLess(len(concise),len(Code(d,mode='complete')))
        with self.assertRaisesRegex(ValueError,'Code mode'):Code(d,mode='invalid')
    def test_v2_caption_migration(self):
        old=copy.deepcopy(self.d);old['version']=2
        for e in old['edges']:
            del e['EdgeParams']['label_offset_x'];del e['EdgeParams']['label_offset_y']
        prior=copy.deepcopy(old);self.assertEqual(Open(old),self.d);self.assertEqual(old,prior)
    def test_discovery_exposes_enum_choices(self):
        self.assertIn('orthogonal',Discover('EdgeParams')['EdgeParams'])
        self.assertIn('diamond',Discover('NodeParams')['NodeParams'])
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
    def test_repeated_style_still_checks_scalar_types(self):
        invalid=copy.deepcopy(self.d)
        invalid['nodes'][1]['NodeStyleParams']['shadow']=1
        with self.assertRaisesRegex(ValueError,'Invalid boolean'):
            Open(invalid)

    def test_target_geometry_defaults_keep_previous_position(self):
        prior=self.d['nodes'][1]['NodeParams']
        updated=Update(self.d,'1',NodeParams=NodeParams(width=250))
        geometry=updated['nodes'][1]['NodeParams']
        self.assertEqual((geometry['x'],geometry['y']),(prior['x'],prior['y']))
        self.assertEqual(geometry['width'],250)
        self.assertEqual(updated['nodes'][0],self.d['nodes'][0])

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
