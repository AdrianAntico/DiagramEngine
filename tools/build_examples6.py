"""Generate four self-contained bilingual flagships through an installed package."""
from pathlib import Path
import diagramengine as de
import json
root=Path(__file__).resolve().parents[1]

def node(id,label,kind='service',details='',footer='',parent=None,stereotype=''):
    content=de.NodeContentParams(kind=kind,details=details,footer=footer,stereotype=stereotype)
    initial=de.Node(id,label,NodeContentParams=content)['NodeParams']
    geometry=de.NodeParams(shape=initial['shape'],width=initial['width'],height=initial['height'],parent=parent)
    return de.Node(id,label,NodeParams=geometry,NodeContentParams=content,metadata={'supplied_id':str(id)})

def group(id,label,parent=None):return de.Node(id,label,NodeParams=de.NodeParams(shape='group',width=80,height=120,parent=parent))
def edge(id,a,b,label='',dashed=False):return de.Edge(id,a,b,label,EdgeParams=de.EdgeParams(routing='orthogonal'),EdgeStyleParams=de.EdgeStyleParams(dash='dashed' if dashed else 'solid'))
def diagram(name,nodes,edges,direction='LR',ink=False):return de.Diagram(nodes,edges,id=name+'-60',title={'architecture':'Explicit technical architecture','process':'Review and publication process','hierarchy':'UML classes and declared dependencies','scientific':'Prepared scientific observation schema'}[name],LayoutParams=de.LayoutParams(algorithm='elk-layered',direction=direction,gap=48,rank_gap=100),ThemeParams=de.ThemeParams(mode='ink' if ink else 'paper'),EditorParams=de.EditorParams(inspector=False,height=900),metadata={'scope':'Illustrative supplied technical structure, not analytical findings or executable workflow','precision':'Exact supplied values and identities; no inferred relationships'})
fixtures={
'architecture':diagram('architecture',[group('platform','Research platform'),group('inputs','Prepared inputs','platform'),group('analysis','Explicit review','platform'),node('source','Observation store',details='Prepared records\nStable supplied IDs',parent='inputs',stereotype='data source'),node('manifest','Source manifest',details='Literal provenance\nNo inferred confidence',parent='inputs'),node('api','Typed public API',details='Inspect / Update / Save\nExplicit execution only',parent='analysis',stereotype='service'),node('review','Independent review',details='Source-specific contracts\nPreserved evidence',parent='analysis'),node('artifact','Editable artifact',details='Native JSON / readable code\nSVG / editable PowerPoint',parent='analysis'),node('reader','Report reader',details='Pan / zoom / inspect\nNo visual mutation')],[edge('read','source','api','supplied observations'),edge('provenance','manifest','review','declared provenance',True),edge('verify','api','review','review'),edge('publish','review','artifact','approved artifact'),edge('embed','artifact','reader','public embedding')],ink=True),
'process':diagram('process',[group('prepare','Preparation'),group('approve','Review'),node('start','Start','bpmn-start',parent='prepare'),node('collect','Collect supplied rows','bpmn-task','Prepare identifiers\nRetain numeric values',parent='prepare'),node('check','Check the contract','bpmn-task','Inspect source-specific claims\nDo not infer missing facts',parent='approve'),node('decision','Approved?','bpmn-gateway',parent='approve'),node('revise','Revise presentation','bpmn-task','Preserve scientific meaning',parent='prepare'),node('publish','Publish artifact','bpmn-task','Save native source\nExport editable objects',parent='approve'),node('end','End','bpmn-end',parent='approve')],[edge('s','start','collect'),edge('c','collect','check','prepared input'),edge('d','check','decision'),edge('yes','decision','publish','yes'),edge('no','decision','revise','no'),edge('again','revise','check','explicit review cycle'),edge('finish','publish','end')],direction='TB'),
'hierarchy':diagram('hierarchy',[group('domain','Authored domain model'),node('document','Diagram','uml-class','+ id: supplied identity\n+ metadata: finite JSON','+ inspect()\n+ save()',parent='domain',stereotype='aggregate'),node('component','Component','uml-class','+ id: integer | string\n+ position: binary64','+ update()',parent='domain'),node('node','Node','uml-class','+ parent: group identity\n+ ports: supplied declarations','+ move() / resize()',parent='domain'),node('edge','Connection','uml-class','+ source: stable identity\n+ target: stable identity','+ reconnect()',parent='domain'),node('source','Code artifact','uml-class','+ language: R | Python\n+ source: literal text','+ reconstruct()')],[edge('owns','document','component','owns supplied components'),edge('node-type','component','node','declared node role',True),edge('edge-type','component','edge','declared connection role',True),edge('code','document','source','readable reconstruction')],direction='TB'),
'scientific':diagram('scientific',[group('schema','Supplied observation schema'),node(1,'Observation','erd-entity','PK observation_id: string\nFK sample_id: string','value: supplied binary64',parent='schema'),node('1','Sample','erd-entity','PK sample_id: string\nlabel: supplied text','No inferred population',parent='schema'),node('method','Method','erd-entity','PK method_id: string\nversion: supplied string','No estimator executed',parent='schema'),node('result','Result','erd-entity','PK result_id: string\nFK observation_id: string','quantity: supplied decimal string',parent='schema'),node('provenance','Provenance','service','Exact typed identities\nFinite supplied metadata','No confidence claim')],[edge('sample-ref',1,'1','supplied FK sample_id'),edge('method-ref',1,'method','supplied method_id'),edge('result-ref','result',1,'supplied observation_id'),edge('audit','result','provenance','source-specific evidence',True)],ink=True)}
fixtures['scientific']['nodes'][1]['metadata'].update({'quantity':'12345678901234567890.123456789','ulp':1.0000000000000002,'tiny':2e-16,'negative_zero':'-0'})
# Current flagships use explicit prepared interfaces, not inferred relationships.
for family in ['architecture','process']:
 d=fixtures[family];vertical=d['LayoutParams']['direction']=='TB'
 for n in list(d['nodes']):
  if n['NodeParams']['shape']=='group':continue
  incoming=sum(e['target']==n['id'] for e in d['edges']);outgoing=sum(e['source']==n['id'] for e in d['edges']);ports=[]
  if incoming:ports.append(de.Port('in',side='top' if vertical else 'left',direction='input',value_type='Control' if family=='process' else 'PreparedArtifact',max_connections=incoming))
  if outgoing:ports.append(de.Port('out',side='bottom' if vertical else 'right',direction='output',value_type='Control' if family=='process' else 'PreparedArtifact',max_connections=outgoing))
  d=de.Update(d,n['id'],ports=ports)
  if family=='architecture' and n['NodeContentParams']['kind']=='service':
   content=de.NodeContentParams(**{**n['NodeContentParams'],'kind':'uml-component'})
   sizing=de.Node(n['id'],n['label'],NodeContentParams=content,NodeStyleParams=de.NodeStyleParams(**n['NodeStyleParams']))['NodeParams']
   d=de.Update(d,n['id'],NodeContentParams=content,NodeParams=de.NodeParams(**{**n['NodeParams'],'width':max(n['NodeParams']['width'],sizing['width']),'height':max(n['NodeParams']['height'],sizing['height'])}))
 for e in list(d['edges']):d=de.Update(d,e['id'],kind='edge',EdgeParams=de.EdgeParams(**{**e['EdgeParams'],'source_port':'out','target_port':'in'}))
 fixtures[family]=d
version=json.loads((root/'package.json').read_text(encoding='utf8'))['version'];tag=''.join(version.split('.')[:2])
for name,d in fixtures.items():
 for language,suffix in [('python','py'),('r','R')]:
  code=de.Code(d,language)
  if language=='python':tail="""
import sys
from pathlib import Path
output=Path(sys.argv[1]) if len(sys.argv)>1 else Path('.')
output.mkdir(parents=True,exist_ok=True)
diagram=Arrange(diagram)
print(Inspect(diagram)['nodes'])
Save(diagram,output/'NAME.json')
Export(diagram,output/'NAME.html',mode='reader')
Export(diagram,output/'NAME-author.html')
Export(diagram,output/'NAME.pptx')
Export(diagram,output/'NAME.drawio')
Export(diagram,output/'NAME.mmd')
Export(diagram,output/'NAME.dot')
"""
  else:tail="""
args <- commandArgs(TRUE)
output <- if(length(args))args[[1]] else "."
dir.create(output,recursive=TRUE,showWarnings=FALSE)
diagram <- Arrange(diagram)
print(Inspect(diagram)$nodes)
Save(diagram,file.path(output,"NAME.json"))
Export(diagram,file.path(output,"NAME.html"),mode="reader")
Export(diagram,file.path(output,"NAME-author.html"))
Export(diagram,file.path(output,"NAME.pptx"))
Export(diagram,file.path(output,"NAME.drawio"))
Export(diagram,file.path(output,"NAME.mmd"))
Export(diagram,file.path(output,"NAME.dot"))
"""
  (root/'examples'/f'{name}-{tag}.{suffix}').write_text(code+tail.replace('NAME',name),encoding='utf8')
print('Generated four bilingual installed-API examples; no renderer or demo HTML was authored.')
