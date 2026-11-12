from pathlib import Path
import math,sys,zipfile,xml.etree.ElementTree as ET
from diagramengine import Code,Diagram,Edge,EdgeParams,EditorParams,Export,Import,Node,NodeParams,Open,Port,Save,ThemeParams,ViewportParams

root=Path(sys.argv[1])
ports=[Port('input',side='left',direction='input',value_type='record'),
       Port('output',side='right',direction='output',value_type='record')]
spec=[('intake','Enter supplied values','manual-input',35),
      ('review','Review observed rows','manual-operation',303),
      ('relay','Cloud boundary','cloud',570),
      ('archive','Store record','database',850)]
nodes=[Node(id,label,NodeParams=NodeParams(shape=shape,x=x,y=135,width=183,height=96),
            ports=ports,metadata={'zero':-0.0,'ulp':1.0000000000000002} if i==0 else {})
       for i,(id,label,shape,x) in enumerate(spec)]
edges=[Edge(i+1,a[0],b[0],EdgeParams=EdgeParams(routing='orthogonal',source_port='output',target_port='input'))
       for i,(a,b) in enumerate(zip(spec,spec[1:]))]
d=Diagram(nodes,edges,id='deployment-standards',title='Prepared records across a cloud boundary',
          ThemeParams=ThemeParams(mode='ink'),EditorParams=EditorParams(height=640,inspector=False),
          ViewportParams=ViewportParams(zoom=.95))
Save(d,root/'deployment.json')
restored={}
exec(Code(d),restored)
assert restored['diagram']==d and math.copysign(1,restored['diagram']['nodes'][0]['metadata']['zero'])==-1
assert Open(root/'deployment.json')==d
for ext in ('drawio','mermaid','dot'):
    file=root/('deployment-python.'+ext)
    Export(d,file)
    assert Import(file)==d
    external=Import(file,preserve=False)
    expected={'drawio':['manual-input','manual-operation','cloud','database'],
              'mermaid':['manual-input','manual-operation','rectangle','database'],
              'dot':['rectangle','manual-operation','rectangle','database']}[ext]
    assert [n['NodeParams']['shape'] for n in external['nodes']]==expected
    assert len(external['edges'])==3
Export(d,root/'deployment-python.html')
Export(d,root/'deployment-python.pptx')
ns={'p':'http://schemas.openxmlformats.org/presentationml/2006/main',
    'a':'http://schemas.openxmlformats.org/drawingml/2006/main'}
with zipfile.ZipFile(root/'deployment-python.pptx') as file:
    slide=ET.fromstring(file.read('ppt/slides/slide1.xml'))
    assert [x.attrib['prst'] for x in slide.findall('.//p:sp/p:spPr/a:prstGeom',ns)][:4]==[
        'flowChartManualInput','flowChartManualOperation','cloud','can']
    connectors=slide.findall('.//p:cxnSp',ns)
    assert len(connectors)==3
    for c in connectors:
        assert c.find('.//a:stCxn',ns) is not None and c.find('.//a:endCxn',ns) is not None
print('Installed Python: literal geometry, exact companions, reconstruction and native PowerPoint attachments passed')
