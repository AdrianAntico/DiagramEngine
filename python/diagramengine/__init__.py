"""Typed diagrams with one renderer-independent native model."""
from __future__ import annotations
from dataclasses import asdict
from copy import deepcopy
from importlib.resources import files
from pathlib import Path
from uuid import uuid4
import inspect,json,math,re,html
from .params import *
from .polar import PolarPlacement, PolarReadingParams, PolarScaleParams
from .projection import CircuitParams, EquipmentParams, InstrumentParams, ProjectedRoute, ProjectionEmitterParams, ProjectionLightParams, ProjectionMaterialParams, ProjectionParams, ProjectionShadowParams, SpatialPart, SurfaceParams, SurfacePort, SurfaceWaypoint
_SCHEMA=json.loads(files(__package__).joinpath('assets/schema.json').read_text(encoding='utf8'))
_PARAMS=tuple(_SCHEMA['params'])
_LIMIT=9007199254740991
_GRAPH_LIMITS=_SCHEMA['limits']

_PORT_ID_PATTERN = r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}"

def _fail(message):raise ValueError('DIAGRAMENGINE: '+message)
def _key(x):return ('s',x) if isinstance(x,str) else ('n',x)
def _id(x):
    if isinstance(x,str) and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.:-]{0,95}',x):return
    if type(x) in (int,float) and abs(x)<=_LIMIT and math.isfinite(x) and int(x)==x:return
    _fail('Identity must be a nonempty ASCII identifier or safe integer; strings and numbers stay distinct')
def _data(x,depth=0,detach=False):
    if depth>30:_fail('Metadata nesting exceeds 30')
    kind=type(x)
    if x is None or kind is bool:return x
    if kind is int:
        if abs(x)>_LIMIT:_fail('Use a string for an exact integer outside the safe range')
        return x
    if kind is float:
        if not math.isfinite(x):_fail('Use finite binary64 metadata or exact strings')
        return x
    if isinstance(x,str):
        if "\x00" in x:_fail('NUL text is not portable to R')
        if kind is not str or not x.isascii():
            try:x.encode('utf8')
            except UnicodeEncodeError:_fail('Use well-formed Unicode text')
        return deepcopy(x) if detach and kind is not str else x
    if detach and kind not in (list,dict):
        return _data(deepcopy(x),depth)
    if isinstance(x,list):
        if detach:return [_data(item,depth+1,True) for item in x]
        for item in x:_data(item,depth+1)
        return x
    if isinstance(x,dict):
        result={} if detach else x
        for key,item in x.items():
            if not isinstance(key,str):break
            if depth>=30 or type(key) is not str or not key.isascii() or "\x00" in key:
                _data(key,depth+1)
            value=_data(item,depth+1,detach)
            if detach:result[key if type(key) is str else deepcopy(key)]=value
        else:return result
    _fail('Metadata must be finite JSON data; scientific precision stays in supplied strings')
def _vector(value):
    if not isinstance(value,str) or len(value)>24000:
        return False
    if value=="":
        return True
    current=False
    drawn=False
    words=value.split()
    i=0
    while i<len(words):
        op=words[i]; i+=1
        if op=='Z':
            if not current or not drawn:
                return False
            current=False
            continue
        size={'M':2,'L':2,'C':6}.get(op)
        if size is None or (op!='M' and not current) or (op=='M' and current and not drawn):
            return False
        args=words[i:i+size]; i+=size
        if len(args)!=size or not all(re.fullmatch(r'(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?', x) and 0<=float(x)<=1 for x in args):
            return False
        current=True
        drawn=op!='M'
    return bool(words) and (not current or drawn)

def _stops(value):
    return (type(value) is list and (not value or 2<=len(value)<=12)
            and all(type(row) is list and len(row)==3 and type(row[0]) in (int,float)
                    and 0<=row[0]<=1 and type(row[1]) is str and re.fullmatch(r'#[0-9A-Fa-f]{6}',row[1])
                    and type(row[2]) in (int,float) and 0<=row[2]<=1 for row in value)
            and (not value or (value[0][0]==0 and value[-1][0]==1
                 and all(a[0]<b[0] for a,b in zip(value,value[1:])))))

def _scalar(v,s):
    if v is None and s.get('nullable'):return
    t=s['type'];ok=False
    if t=='id':_id(v);return
    if t in ('string','port'):ok=isinstance(v,str) and (t!='port' or bool(re.fullmatch(_PORT_ID_PATTERN,v)))
    elif t=='boolean':ok=type(v) is bool
    elif t in ('number','integer'):ok=type(v) in (int,float) and s.get('min',-_LIMIT)<=v<=s.get('max',_LIMIT) and math.isfinite(v) and (t!='integer' or int(v)==v)
    elif t=='vector':ok=_vector(v)
    elif t=='stops':ok=_stops(v)
    elif t=='points':
        limit=s['coordinate_limit']
        ok=type(v) is list and len(v)<=s['max_items'] and all(
            type(pair) is list and len(pair)==2 and
            all(type(x) in (int,float) and s.get('min_coordinate',-limit)<=x<=limit for x in pair)
            for pair in v)
    elif t=='color':ok=isinstance(v,str) and bool(re.fullmatch('#[0-9a-fA-F]{6}',v))
    elif t=='font':ok=isinstance(v,str) and bool(re.fullmatch(r"[A-Za-z0-9 ,_'-]{1,120}",v))
    elif t=='image':ok=isinstance(v,str) and (not v or bool(re.fullmatch(r'https://[^\s<>"\x00-\x20]+|data:image/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}',v)))
    if not ok or ('choices' in s and v not in s['choices']):_fail('Invalid '+t+' value '+repr(v))
def _record(v,name):
    spec=_SCHEMA['params'][name]
    if not isinstance(v,dict) or set(v)!=set(spec):_fail('Use complete '+name+'; unknown or missing fields refuse')
    for key,field in spec.items():_scalar(v[key],field)
    return v
def _config(v,name):
    if not isinstance(v,globals()[name]):_fail('Use named '+name+' constructor')
    record=asdict(v)
    for key, spec in _SCHEMA['params'][name].items():
        if spec['type'] in ('points','stops') and type(record[key]) in (tuple,list):
            record[key]=[list(pair) if type(pair) in (tuple,list) else pair for pair in record[key]]
    return _record(record,name)
def _content_header(content,label):
    tag=content['stereotype'] or ('component' if content['kind']=='uml-component' else '')
    return (chr(171)+tag+chr(187)+'\n' if tag else '')+label

def _bpmn_metadata(metadata, config, kind):
    if config is None:return metadata
    values={k:v for k,v in _config(config,'BpmnParams').items() if v is not None}
    allowed={'role','gateway_direction','default_flow','documentation','duration'} if kind=='node' else {'condition','documentation'}
    if not values or values.keys()-allowed:_fail('Supply applicable BPMN properties for the '+kind)
    if 'duration' in values:
        import re
        if re.fullmatch(_SCHEMA['params']['BpmnParams']['duration']['pattern'],values['duration']) is None:
            _fail('BPMN timer requires a positive literal day/time duration')
    data=deepcopy({} if metadata is None else metadata)
    if type(data) is not dict or type(data.get('bpmn',{})) is not dict:_fail('BPMN metadata must be an object')
    keys={'role':'type','gateway_direction':'gatewayDirection','default_flow':'defaultFlow','duration':'timerDuration'}
    data.setdefault('bpmn',{}).update({keys.get(k,k):v for k,v in values.items()})
    return data


def Node(id,label='',NodeParams=None,NodeStyleParams=None,ImageParams=None,NodeContentParams=None,ports=(),metadata=None,BpmnParams: BpmnParams | None=None):
    """A stable typed node; omitted coordinates receive a starting grid in Diagram."""
    _id(id)
    metadata=_bpmn_metadata(metadata,BpmnParams,'node')
    if type(label) is not str:_fail('Node label must be text. Supply a single string such as Review')
    if NodeParams is None and NodeContentParams is not None:
        c=_config(NodeContentParams,'NodeContentParams');shape={'bpmn-start':'ellipse','bpmn-end':'ellipse','bpmn-timer-catch':'ellipse','bpmn-gateway':'diamond','bpmn-parallel-gateway':'diamond','bpmn-inclusive-gateway':'diamond'}.get(c['kind'],'rectangle' if c['kind'] in ('uml-class','uml-component','erd-entity') else 'roundrect')
        if c['kind']!='plain':
            style=_config(NodeStyleParams if NodeStyleParams is not None else globals()['NodeStyleParams'](),'NodeStyleParams');size=style['font_size']
            texts=[('header',_content_header(c,label))]+[(k,c[k]) for k in ('details','footer') if c[k]]
            longest=max(len(line) for _,text in texts for line in text.split('\n'));width=90 if shape=='ellipse' else math.ceil(min(280,max(180,longest*size*.6+24)))
            if shape=='diamond':width=math.ceil(max(100,min(180,longest*size*.6/.7+32)))
            height=sum(max(40 if role=='header' else 0,sum(max(1,math.ceil(len(line)*size*.65/(width-24))) for line in text.split('\n'))*size*1.4+16) for role,text in texts)
            NodeParams=globals()['NodeParams'](shape=shape,width=width,height=90 if shape=='ellipse' else width if shape=='diamond' else max(100,math.ceil(height)))
    return {'id':id,'label':label,'NodeParams':_config(NodeParams if NodeParams is not None else globals()['NodeParams'](),'NodeParams'),'NodeStyleParams':_config(NodeStyleParams if NodeStyleParams is not None else globals()['NodeStyleParams'](),'NodeStyleParams'),'ImageParams':_config(ImageParams if ImageParams is not None else globals()['ImageParams'](),'ImageParams'),'NodeContentParams':_config(NodeContentParams if NodeContentParams is not None else globals()['NodeContentParams'](),'NodeContentParams'),'ports':_port_configs(ports),'metadata':deepcopy({} if metadata is None else metadata)}
def Edge(id,source,target,label='',EdgeParams=None,EdgeStyleParams=None,metadata=None,BpmnParams: BpmnParams | None=None):
    """A declared relationship, never inferred causality or workflow execution."""
    for x in (id,source,target):_id(x)
    metadata=_bpmn_metadata(metadata,BpmnParams,'edge')
    return {'id':id,'source':source,'target':target,'label':label,'EdgeParams':_config(EdgeParams if EdgeParams is not None else globals()['EdgeParams'](),'EdgeParams'),'EdgeStyleParams':_config(EdgeStyleParams if EdgeStyleParams is not None else globals()['EdgeStyleParams'](),'EdgeStyleParams'),'metadata':deepcopy({} if metadata is None else metadata)}
def _port_configs(ports):
    """Expand typed columns once, keeping scalar Port validation authoritative."""
    if not isinstance(ports, Port):
        return [_config(port, 'Port') for port in ports]
    fields = vars(ports)
    if not isinstance(ports.id, (list, tuple)):
        return [_config(ports, 'Port')]
    count = len(ports.id)
    if not count:
        _fail("Port id must be nonempty. Omit ports for no attachments.")
    columns = {}
    for key, value in fields.items():
        column = value if isinstance(value, (list, tuple)) else [value] * count
        if len(column) != count:
            _fail(f"Port {key} needs one value per id or a scalar")
        columns[key] = column
    return [_record(dict(zip(columns, row)), 'Port') for row in zip(*columns.values())]


def _prepared_ports(value):
    if value is None:return []
    if not isinstance(value,(list,tuple)):_fail('Prepared ports must be a list of Port records')
    out=[]
    for p in value:
        if isinstance(p,globals()['Port']):out.append(p)
        elif type(p) is dict:
            if 'id' not in p or set(p)-set(_SCHEMA['params']['Port']):_fail('Prepared ports require id and supported named Port fields')
            out.append(globals()['Port'](**p))
        else:_fail('Prepared ports must contain Port records')
    return out

def _table(values,kind):
    if hasattr(values,'to_dicts') and type(values).__module__.startswith('polars'):
        schema = _SCHEMA['params']
        fields = set(values.columns)
        geometry_fields = fields.intersection(schema['NodeParams'])
        content_fields = fields.intersection(schema['NodeContentParams'])
        edge_fields = fields.intersection(schema['EdgeParams'])
        known = {'id', 'label', 'metadata'}
        known.update(geometry_fields | content_fields | {'ports'} if kind == 'node'
                     else edge_fields | {'source', 'target'})
        out = []
        for row in values.iter_rows(named=True):
            data={k:v for k,v in row.items() if k not in known}
            metadata=row.get('metadata')
            if metadata is not None:
                if not isinstance(metadata,dict):_fail('Prepared metadata column must contain objects or null')
                if set(data)&set(metadata):_fail('Metadata keys conflict with supplied extra columns')
                data.update(metadata)
            if kind=='node':
                geometry={k:row[k] for k in geometry_fields};content={k:row[k] for k in content_fields}
                out.append(Node(row['id'],row.get('label',''),NodeParams=globals()['NodeParams'](**geometry) if geometry else None,NodeContentParams=globals()['NodeContentParams'](**content) if content else None,ports=_prepared_ports(row.get('ports')),metadata=data))
            else:
                edge_config={k:row[k] for k in edge_fields}
                out.append(Edge(row['id'],row['source'],row['target'],row.get('label',''),EdgeParams=globals()['EdgeParams'](**edge_config) if edge_config else None,metadata=data))
        return out
    if values is None:return []
    if not isinstance(values,(tuple,list)):_fail('Use typed nodes/edges or prepared Polars tables')
    return deepcopy(list(values))
def _positions(d,old=None):
    old={_key(n['id']):n for n in (old or {}).get('nodes',[])}
    for i,n in enumerate(d['nodes']):
        g=n['NodeParams']
        if (g['x'] is None)!=(g['y'] is None):_fail('Supply both x and y, or omit both')
        if g['x'] is None:
            previous=old.get(_key(n['id']))
            if previous:g['x'],g['y']=previous['NodeParams']['x'],previous['NodeParams']['y']
            else:g['x'],g['y']=(i%d['LayoutParams']['columns'])*220,(i//d['LayoutParams']['columns'])*150
    return d
def _validate_port_connections(d,index):
    if not any(p['value_type'] or p['max_connections'] is not None for n in d['nodes'] for p in n['ports']):return
    ports={(_key(n['id']),p['id']):p for n in d['nodes'] for p in n['ports']};used={}
    for e in d['edges']:
        touched=set();chosen=[]
        for role in ['source','target']:
            name=e['EdgeParams'][role+'_port'];k=(_key(e[role]),name);p=ports.get(k) if name is not None else None;chosen.append(p)
            if p is not None:touched.add(k)
        if chosen[0] is not None and chosen[1] is not None and chosen[0]['value_type'] and chosen[1]['value_type'] and chosen[0]['value_type']!=chosen[1]['value_type']:_fail('Declared port value types must match')
        for k in touched:
            used[k]=used.get(k,0)+1
            if ports[k]['max_connections'] is not None and used[k]>ports[k]['max_connections']:_fail('Port capacity exceeded: '+k[1])

def _check_native_size(size):
    if size>_GRAPH_LIMITS['native_json_units']:
        _fail(f"Native diagram exceeds {_GRAPH_LIMITS['native_json_units']//1_000_000} MB")

def _validate(d):
    return _validate_and_measure(d)[0]

_VISUAL_FIELDS = {'NodeStyleParams': ['fill_end', 'fill_middle', 'fill_middle_position', 'fill_angle', 'fill_opacity', 'fill_end_opacity', 'glow_color', 'glow_radius', 'fill_kind', 'fill_stops',"pattern_path","pattern_size","pattern_color","pattern_opacity","mask_path","halo_color","halo_radius","shadow_x","shadow_y","shadow_radius","shadow_color","stroke_end","label_angle"], 'EdgeStyleParams': ['glow_color', 'glow_radius',"halo_color","halo_radius","stroke_end","label_color"]}


def _validate_and_measure(d,detach=False):
    if not isinstance(d,dict) or set(d)!={'format','version','id','title','nodes','edges','metadata',*['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams']} or d['format']!='DiagramEngine' or type(d['version']) is not int or d['version']!=6:_fail('Invalid native diagram envelope')
    d=_data(d,detach=detach);_id(d['id'])
    if not isinstance(d['metadata'],dict):_fail('Diagram metadata must be an object')
    if not isinstance(d['title'],str):_fail('Title must be text')
    for name in ['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams']:_record(d[name],name)
    if not d['InteractionParams']['min_zoom']<=d['ViewportParams']['zoom']<=d['InteractionParams']['max_zoom']:_fail('Viewport zoom must be inside declared interaction range')
    if not isinstance(d['nodes'],list) or not isinstance(d['edges'],list) or len(d['nodes'])>_GRAPH_LIMITS['nodes'] or len(d['edges'])>_GRAPH_LIMITS['edges']:
        _fail(f"Diagram supports up to {_GRAPH_LIMITS['nodes']} nodes and {_GRAPH_LIMITS['edges']} edges")
    for n in d['nodes']:
        if isinstance(n,dict) and isinstance(n.get('NodeParams'),dict):
            n['NodeParams'].setdefault('vertices',[])
            for field in ('sector_start','sector_sweep','sector_inner','path','clip_path'):
                n['NodeParams'].setdefault(field,_SCHEMA['params']['NodeParams'][field]['default'])
    for collection, name in (('nodes','NodeStyleParams'),('edges','EdgeStyleParams')):
        for item in d[collection]:
            if isinstance(item,dict) and isinstance(item.get(name),dict):
                for field in _VISUAL_FIELDS[name]:
                    item[name].setdefault(field,_SCHEMA['params'][name][field]['default'])
    # json.dumps escapes non-ASCII, so text length is also encoded byte length.
    wire_size=len(json.dumps(d,allow_nan=False))
    _check_native_size(wire_size)
    checked_records={}
    def check_record(value,name):
        previous=checked_records.get(name)
        if (type(value) is dict and previous is not None and value==previous
                and all(type(item) is type(previous[key]) for key,item in value.items())):
            return
        _record(value,name)
        # Only the validated empty waypoint array can join the scalar cache.
        # Nonempty points always go through the coordinate and type checks.
        if type(value) is dict and all(
                type(key) is str and (type(item) in (str,int,float,bool,type(None)) or
                    (key in ('waypoints','vertices') and type(item) is list and not item))
                for key,item in value.items()):
            checked_records[name]=value

    index={}
    for n in d['nodes']:
        if not isinstance(n,dict) or set(n)!={'id','label','NodeParams','NodeStyleParams','ImageParams','NodeContentParams','ports','metadata'}:_fail('Invalid native node')
        _id(n['id']);k=_key(n['id'])
        if k in index:_fail(f"Duplicate node identity {json.dumps(n['id'])}. Give each node a unique id.")
        index[k]=n
        if not isinstance(n['label'],str) or not isinstance(n['metadata'],dict) or not isinstance(n['ports'],list):_fail('Invalid node label, ports or metadata')
        for name in ['NodeParams','NodeStyleParams','ImageParams','NodeContentParams']:check_record(n[name],name)
        _semantic_node(n)
        if n['NodeParams']['x'] is None or n['NodeParams']['y'] is None:_fail('Persisted coordinates must be resolved')
        seen=set()
        for p in n['ports']:
            _record(p,'Port')
            if p['id'] in seen:_fail('Duplicate port identity')
            seen.add(p['id'])
    for n in d['nodes']:
        seen={_key(n['id'])};parent=n['NodeParams']['parent']
        while parent is not None:
            k=_key(parent)
            if k not in index or index[k]['NodeParams']['shape']!='group':_fail('Parent must identify a group node')
            if k in seen:_fail('Container cycle')
            seen.add(k);parent=index[k]['NodeParams']['parent']
    edges=set()
    for edge in d['edges']:
        if not isinstance(edge,dict) or set(edge)!={'id','source','target','label','EdgeParams','EdgeStyleParams','metadata'}:_fail('Invalid native edge')
        for x in ['id','source','target']:_id(edge[x])
        k=_key(edge['id'])
        if k in edges:_fail(f"Duplicate edge identity {json.dumps(edge['id'])}. Give each edge a unique id.")
        edges.add(k)
        if not isinstance(edge['label'],str) or not isinstance(edge['metadata'],dict):_fail('Invalid edge label or metadata')
        for name in ['EdgeParams','EdgeStyleParams']:check_record(edge[name],name)
        for role in ['source','target']:
            if _key(edge[role]) not in index:
                _fail(f"Dangling edge endpoint: edge {json.dumps(edge['id'])} {role} {json.dumps(edge[role])} does not identify a node. Add that node or use an existing id with the same type.")
            port=edge['EdgeParams'][role+'_port']
            if port is not None:
                p=next((p for p in index[_key(edge[role])]['ports'] if p['id']==port),None)
                if p is None or p['direction']==('input' if role=='source' else 'output'):_fail('Unknown or incompatible endpoint port')
    _validate_port_connections(d,index)
    _semantic_edges(d)
    return d,wire_size

def Diagram(nodes=(),edges=(),id=None,title='Untitled diagram',ThemeParams=None,LayoutParams=None,EditorParams=None,InteractionParams=None,ViewportParams=None,metadata=None):
    """Create from typed elements or prepared Polars tables. No layout is rerun implicitly."""
    d={'format':'DiagramEngine','version':6,'id':id if id is not None else 'diagram-'+uuid4().hex,'title':title,'nodes':_table(nodes,'node'),'edges':_table(edges,'edge'),'metadata':deepcopy({} if metadata is None else metadata)}
    for name,value in [('ThemeParams',ThemeParams),('LayoutParams',LayoutParams),('EditorParams',EditorParams),('InteractionParams',InteractionParams),('ViewportParams',ViewportParams)]:d[name]=_config(value if value is not None else globals()[name](),name)
    return _validate(_positions(d))
def Inspect(document,target=None,kind='node'):
    """Detached native readback; typed identities are not converted into strings."""
    d=Open(document)
    if d['format']=='DiagramEngineDocument':
        if target is not None:_fail('Inspect a node or edge on an individual document page')
        return {'pages':[page['id'] for page in d['pages']],'document':d}
    if target is None:return {'id':d['id'],'nodes':[n['id'] for n in d['nodes']],'edges':[e['id'] for e in d['edges']],'document':d}
    if kind not in ('node','edge'):_fail('kind is node or edge')
    found=next((n for n in d[kind+'s'] if _key(n['id'])==_key(target)),None)
    if found is None:_fail('Unknown '+kind+' target')
    return found

def Update(document,target=None,kind='node',label=None,title=None,source_id=None,target_id=None,NodeParams=None,NodeStyleParams=None,ImageParams=None,NodeContentParams=None,ports=None,EdgeParams=None,EdgeStyleParams=None,metadata=None,nodes=None,edges=None,remove_nodes=(),remove_edges=(),cascade=False,ThemeParams=None,LayoutParams=None,EditorParams=None,InteractionParams=None,ViewportParams=None,BpmnParams: BpmnParams | None=None):
    """Targeted immutable edit; label-only changes preserve manual geometry and ports."""
    configs=dict(NodeParams=NodeParams,NodeStyleParams=NodeStyleParams,ImageParams=ImageParams,NodeContentParams=NodeContentParams,EdgeParams=EdgeParams,EdgeStyleParams=EdgeStyleParams)
    globalsup=dict(ThemeParams=ThemeParams,LayoutParams=LayoutParams,EditorParams=EditorParams,InteractionParams=InteractionParams,ViewportParams=ViewportParams)
    label_only=target is not None and label is not None and all(value is None for value in (ports,metadata,BpmnParams,source_id,target_id,*configs.values()))
    if label_only:
        d,wire_size=_open_and_measure(document)
    else:
        d=Open(document)
    if d['format']=='DiagramEngineDocument':_fail('Update an individual document page')
    if type(cascade) is not bool:_fail('cascade must be boolean')
    if target is not None:
        if kind not in ('node','edge'):_fail('kind is node or edge')
        if title is not None or nodes is not None or edges is not None or remove_nodes or remove_edges or any(v is not None for v in globalsup.values()):_fail('Target edits cannot contain diagram operations')
        item=next((n for n in d[kind+'s'] if _key(n['id'])==_key(target)),None)
        if item is None:_fail('Unknown target')
        if label_only:
            # Open already validated and detached the entire document. A label
            # has no effect on coordinates, topology or typed port invariants.
            _data(label)
            if not isinstance(label,str):_fail('Invalid '+kind+' label or metadata')
            _check_native_size(wire_size+len(json.dumps(label))-len(json.dumps(item['label'])))
            item['label']=label
            return d
        before={'nodes':[dict(item)]} if kind=='node' and NodeParams is not None else None
        allowed=['NodeParams','NodeStyleParams','ImageParams','NodeContentParams'] if kind=='node' else ['EdgeParams','EdgeStyleParams']
        for name,value in configs.items():
            if value is not None:
                if name not in allowed:_fail(name+' is incompatible with '+kind)
                item[name]=_config(value,name)
        if ports is not None:
            if kind!='node':_fail('Only nodes own ports')
            item['ports']=_port_configs(ports)
        if source_id is not None or target_id is not None:
            if kind!='edge':_fail('Endpoints belong to edges')
            if source_id is not None:item['source']=source_id
            if target_id is not None:item['target']=target_id
        if label is not None:item['label']=label
        if metadata is not None:item['metadata']=deepcopy(metadata)
        if BpmnParams is not None:item['metadata']=_bpmn_metadata(item['metadata'],BpmnParams,kind)
        if not any(v is not None for v in [label,ports,metadata,BpmnParams,source_id,target_id,*configs.values()]):_fail('Specify a targeted property')
    else:
        if any(v is not None for v in [label,ports,BpmnParams,source_id,target_id,*configs.values()]):_fail('Specify a target for node/edge properties')
        before=None
        if title is not None:d['title']=title
        for name,value in globalsup.items():
            if value is not None:d[name]=_config(value,name)
        if metadata is not None:d['metadata']=deepcopy(metadata)
        for name,values in [('nodes',nodes),('edges',edges)]:
            for item in _table(values,name[:-1]):
                if any(_key(x['id'])==_key(item['id']) for x in d[name]):_fail('Use target to edit an existing identity')
                d[name].append(item)
        removed={_key(x) for x in remove_nodes};removededges={_key(x) for x in remove_edges}
        if not removed<={_key(n['id']) for n in d['nodes']} or not removededges<={_key(n['id']) for n in d['edges']}:_fail('Unknown removal target')
        if cascade:
            while True:
                more={_key(n['id']) for n in d['nodes'] if n['NodeParams']['parent'] is not None and _key(n['NodeParams']['parent']) in removed}-removed
                if not more:break
                removed|=more
            removededges|={_key(x['id']) for x in d['edges'] if _key(x['source']) in removed or _key(x['target']) in removed}
        d['nodes']=[n for n in d['nodes'] if _key(n['id']) not in removed];d['edges']=[n for n in d['edges'] if _key(n['id']) not in removededges]
        motion = d["metadata"].get("diagramEngineMotion")
        if motion is not None and (removed or removededges):
            dropped = {"node": removed, "edge": removededges}
            motion["tracks"] = [track for track in motion["tracks"]
                                if _key(track["target"]) not in dropped[track["kind"]]]
            if not motion["tracks"] and not motion["events"]:
                del d["metadata"]["diagramEngineMotion"]
    return _validate(_positions(d,before))

def RenamePort(document, node_id, port_id: str, new_id: str, *, node: str = "node", timeout: float = 60):
    """Rename one named port and preserve all attachments on its typed owner."""
    value = Open(document)
    if value["format"] != "DiagramEngine":
        _fail("Supply one native diagram to RenamePort")
    _id(node_id)
    return Open(_kernel(dict(operation="renamePort", document=value, node_id=node_id,
                             port_id=port_id, new_id=new_id), node, timeout))


def Rename(document,target,new_id,kind='node'):
    """Explicit identity change, updating dependent endpoint/container references atomically."""
    d=Open(document);_id(new_id)
    if d['format']=='DiagramEngineDocument':_fail('Rename an identity on an individual document page')
    if kind not in ('node','edge'):_fail('kind is node or edge')
    old=next((x for x in d[kind+'s'] if _key(x['id'])==_key(target)),None)
    if old is None:_fail('Unknown target')
    old['id']=new_id
    if kind=='node':
        for n in d['nodes']:
            if n['NodeParams']['parent'] is not None and _key(n['NodeParams']['parent'])==_key(target):n['NodeParams']['parent']=new_id
        for edge in d['edges']:
            for role in ['source','target']:
                if _key(edge[role])==_key(target):edge[role]=new_id
    motion = d["metadata"].get("diagramEngineMotion")
    if motion is not None:
        for track in motion["tracks"]:
            if track["kind"] == kind and _key(track["target"]) == _key(target):
                track["target"] = new_id
    return _validate(d)
def _native_json(value):
    if isinstance(value, dict) and value.get('format') == 'DiagramEngineScene3D':
        return scene3d_canonical_json(value)
    return json.dumps(value,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n'

# Retain one small 2-D archive. Its private snapshot is reconstructed from
# validated wire text, so none of its containers alias the caller's graph.
_last_save = None
_SAVE_CACHE_LIMIT = 1024 * 1024


def _same_native_value(value, snapshot):
    kind = type(value)
    if kind is not type(snapshot):
        return False
    if kind is dict:
        if len(value) != len(snapshot):
            return False
        for (key, item), (saved_key, saved_item) in zip(value.items(), snapshot.items()):
            if type(key) is not str or key != saved_key or not _same_native_value(item, saved_item):
                return False
        return True
    if kind is list:
        return len(value) == len(snapshot) and all(
            _same_native_value(item, saved) for item, saved in zip(value, snapshot))
    if kind is float and value == 0.0:
        return snapshot == 0.0 and math.copysign(1.0, value) == math.copysign(1.0, snapshot)
    return value == snapshot


def Save(document,path):
    global _last_save
    scene = False
    previous = _last_save
    if previous is not None and type(document) is dict and id(document) == previous[0] and _same_native_value(document, previous[1]):
        wire = previous[2]
    else:
        validated = Open(document)
        scene = validated.get("format") == "DiagramEngineScene3D"
        wire = _native_json(validated)
        if type(document) is dict and validated.get('format') == 'DiagramEngine' and len(wire) <= _SAVE_CACHE_LIMIT:
            _last_save = (id(document), json.loads(wire), wire)
    # Preserve the canonical fixture terminator independently of the OS.
    newline = '\r\n' if scene else None
    Path(path).write_text(wire, encoding='utf8', newline=newline)
    return str(path)

def _upgrade(d):
    if isinstance(d,dict) and d.get('format')=='DiagramEngine' and d.get('version')==1:
        fields={'NodeStyleParams': ['radius'], 'ThemeParams': ['node_background', 'selection_color'], 'LayoutParams': ['fit_groups', 'padding', 'header'], 'EditorParams': ['palette', 'grid_visible', 'guides']}
        for name,keys in fields.items():
            records=[n.get(name) for n in d.get('nodes',[]) if isinstance(n,dict)] if name=='NodeStyleParams' else [d.get(name)]
            for value in records:
                if isinstance(value,dict):
                    for key in keys:value.setdefault(key,deepcopy(_SCHEMA['params'][name][key]['default']))
        d['version']=2
    if isinstance(d,dict) and d.get('format')=='DiagramEngine' and d.get('version')==2:
        for e in (d.get('edges') if isinstance(d.get('edges'),list) else []):
            if isinstance(e,dict) and isinstance(e.get('EdgeParams'),dict):
                for k in ['label_offset_x','label_offset_y']:e['EdgeParams'].setdefault(k,0)
        d['version']=3
    if isinstance(d,dict) and d.get('format')=='DiagramEngine' and d.get('version')==3:
        for n in d.get('nodes',[]):
            if isinstance(n,dict):n.setdefault('NodeContentParams',asdict(globals()['NodeContentParams']()))
        d['version']=4
    if isinstance(d,dict) and d.get('format')=='DiagramEngine' and d.get('version')==4:
        for n in d.get('nodes',[]):
            if isinstance(n,dict):
                for p in n.get('ports',[]) if isinstance(n.get('ports'),list) else []:
                    if isinstance(p,dict):
                        for k in ['value_type','max_connections']:p.setdefault(k,deepcopy(_SCHEMA['params']['Port'][k]['default']))
        d['version']=5
    if isinstance(d,dict) and d.get('format')=='DiagramEngine' and d.get('version')==5:
        for edge in d.get('edges',[]) if isinstance(d.get('edges'),list) else []:
            if isinstance(edge,dict) and isinstance(edge.get('EdgeParams'),dict):
                edge['EdgeParams'].setdefault('waypoints',[])
        d['version']=6
    return d

def _read_native(source):
    if isinstance(source,dict):return _upgrade(deepcopy(source))
    def pairs(items):
        out={}
        for k,v in items:
            if k in out:_fail('Duplicate JSON key')
            out[k]=v
        return out
    return json.loads(Path(source).read_text(encoding='utf8'),object_pairs_hook=pairs,parse_constant=lambda x:_fail('Nonfinite JSON'))

def _open_and_measure(source):
    if type(source) is dict and source.get('format')=='DiagramEngine' and type(source.get('version')) is int and source['version']==6:
        return _validate_and_measure(source,detach=True)
    return _validate_and_measure(_upgrade(_read_native(source)))

def DiagramDocument(pages, title="Untitled document"):
    """Create an ordered document from native Diagram values with distinct typed IDs."""
    if type(title) is not str or not title.strip():
        _fail("Document title must be nonblank text")
    _data(title)
    if not isinstance(pages, (list, tuple)) or not pages:
        _fail("A document requires at least one diagram page")
    if any(type(page) is not dict or page.get("format") != "DiagramEngine" for page in pages):
        _fail("Each document page must be a native diagram")
    pages = [Open(page) for page in pages]
    if len({_key(page["id"]) for page in pages}) != len(pages):
        _fail("Document page identities must be distinct")
    return {"format": "DiagramEngineDocument", "version": 1, "title": title, "pages": pages}


def Open(source):
    value = source if type(source) is dict else _read_native(source)
    if type(value) is dict and value.get("format") == "DiagramEngineScene3D":
        if value.get("version") != 1:
            _fail("Unsupported DiagramEngine scene3d")
        return deepcopy(value)
    if type(value) is dict and value.get("format") == "DiagramEngineComposition":
        return _open_composition(value)
    if type(value) is dict and value.get("format") == "DiagramEngineDocument":
        if set(value) != {"format", "version", "title", "pages"} or type(value["version"]) is not int or value["version"] != 1:
            _fail("Unsupported DiagramEngine document")
        return DiagramDocument(value["pages"], title=value["title"])
    return _open_and_measure(value)[0]

def _literal(v,language):
    if language=='python':return repr(v)
    if v is None:return 'NULL'
    if type(v) is bool:return 'TRUE' if v else 'FALSE'
    if isinstance(v,str):
        raw=json.dumps(v,ensure_ascii=False)
        return ''.join(c if ord(c)<128 else chr(92)+('u'+format(ord(c),'04x') if ord(c)<=65535 else 'U'+format(ord(c),'08x')) for c in raw)
    if type(v) in (int,float):return repr(v)
    if isinstance(v,dict) and not v:return 'structure(list(), names=character())'
    if isinstance(v,list):return 'list('+', '.join(_literal(x,language) for x in v)+')'
    return 'list('+', '.join(_literal(k,language)+' = '+_literal(x,language) for k,x in v.items())+')'
def Code(document,language='python',mode='concise'):
    """Generate executable public constructors; concise omits equal defaults, complete lists all fields."""
    d=Open(document)
    if d.get("format")=="DiagramEngineScene3D":
        if language not in ('python','r'):_fail('Code language is python or r')
        if mode not in ('concise','complete'):_fail('Code mode is concise or complete')
        # scene_json stays text so the shared emitter keeps the canonical number lexemes.
        text=scene3d_canonical_json(d)
        if text.endswith('\n'):text=text[:-1]
        return _kernel({'operation':'codeScene3D','scene_json':text,'language':language,'mode':mode})
    if d["format"]=="DiagramEngineComposition":_fail("Use Save for compositions and Code for the contained diagram")
    if language not in ('python','r'):_fail('Code language is python or r')
    if mode not in ('concise','complete'):_fail('Code mode is concise or complete')
    if d['format']=='DiagramEngineDocument':
        prelude='from diagramengine import *' if language=='python' else 'library(DiagramEngine)'
        operator=' = ' if language=='python' else ' <- '
        programs=[prelude]
        names=[]
        for i,page in enumerate(d['pages'],1):
            name=f'page_{i}'
            source=Code(page,language,mode).split('diagram'+operator,1)
            programs.append(source[0].split('\n',1)[1].strip()+'\n'+name+operator+source[1].strip())
            names.append(name)
        pages='['+', '.join(names)+']' if language=='python' else 'list('+', '.join(names)+')'
        programs.append('diagram'+operator+'DiagramDocument('+pages+', title='+_literal(d['title'],language)+')')
        return '\n\n'.join(programs)+'\n'
    full=mode=='complete';eq='=' if language=='python' else ' = '
    lit=lambda v:_literal(v,language)
    pair=lambda k,v:k+eq+lit(v)
    def param(name,value):
        fields=[pair(k,v) for k,v in value.items() if full or _SCHEMA['params'][name][k].get('required') or v!=_SCHEMA['params'][name][k]['default'] or (type(v) is float and v==0 and math.copysign(1,v)<0)]
        return name+'('+', '.join(fields)+')' if fields else None
    def config(fields,names,value):
        for name in names:
            rendered=param(name,value[name])
            if rendered is not None:fields.append(name+eq+rendered)
    def seq(values):
        return ('[' if language=='python' else 'list(')+('\n    '+',\n    '.join(values)+'\n  ' if values else '')+(']' if language=='python' else ')')
    def call(name,fields):
        line=name+'('+', '.join(fields)+')'
        return line if len(line)<=110 else name+'(\n      '+',\n      '.join(fields)+'\n    )'
    nodes=[]
    for n in d['nodes']:
        fields=[pair('id',n['id'])]
        if full or n['label']:fields.append(pair('label',n['label']))
        config(fields,['NodeParams','NodeStyleParams','ImageParams','NodeContentParams'],n)
        if full or n['ports']:fields.append('ports'+eq+('[' if language=='python' else 'list(')+', '.join(param('Port',p) for p in n['ports'])+(']' if language=='python' else ')'))
        if full or n['metadata']:fields.append(pair('metadata',n['metadata']))
        nodes.append(call('Node',fields))
    edges=[]
    for n in d['edges']:
        fields=[pair(k,n[k]) for k in ['id','source','target']]
        if full or n['label']:fields.append(pair('label',n['label']))
        config(fields,['EdgeParams','EdgeStyleParams'],n)
        if full or n['metadata']:fields.append(pair('metadata',n['metadata']))
        edges.append(call('Edge',fields))
    incremental=language=='r' and len(nodes)+len(edges)>128
    prelude=('diagram_nodes <- vector("list", '+str(len(nodes))+')\n'+'\n'.join('diagram_nodes[['+str(i+1)+']] <- '+n for i,n in enumerate(nodes))+'\ndiagram_edges <- vector("list", '+str(len(edges))+')\n'+'\n'.join('diagram_edges[['+str(i+1)+']] <- '+e for i,e in enumerate(edges))+'\n\n') if incremental else ''
    args=['nodes'+eq+('diagram_nodes' if incremental else seq(nodes)),'edges'+eq+('diagram_edges' if incremental else seq(edges)),pair('id',d['id']),pair('title',d['title'])]
    config(args,['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams'],d)
    if full or d['metadata']:args.append(pair('metadata',d['metadata']))
    return ('from diagramengine import *\n\ndiagram = ' if language=='python' else 'library(DiagramEngine)\n\n'+prelude+'diagram <- ')+'Diagram(\n  '+',\n  '.join(args)+'\n)\n'
class ComponentHTML:
    def __init__(self,html):self.html=html
    def __str__(self):return self.html
    def _repr_html_(self):return self.html

def ValidateAppearance(ThemeParams, node_styles=(), edge_styles=()):
    """Validate typed settings or complete records without rendering."""
    def check(value, name):
        if isinstance(value, dict):
            _data(value)
            _record(value, name)
        else:
            _config(value, name)
    check(ThemeParams, 'ThemeParams')
    for records, name in ((node_styles, 'NodeStyleParams'), (edge_styles, 'EdgeStyleParams')):
        if not isinstance(records, (list, tuple)):
            _fail('Supply a list of '+name+' records')
        for item in records:
            check(item, name)
    return True


def AssetParts():
    """Return the separate style, script and HTML attributes for embedding."""
    asset=files(__package__).joinpath('assets')
    script=asset.joinpath('runtime.js').read_text(encoding='utf8')
    script=script.replace('</script','<'+chr(92)+'/script')
    # Keep the embedded HTML template's delimiters inside the JS literal.
    script=script.replace('</style><script','<'+chr(92)+'/style><script')
    return dict(style=asset.joinpath('style.css').read_text(encoding='utf8'),
                script=script, style_attr=' data-diagramengine-assets="style"',
                script_attr=' data-diagramengine-assets="runtime"')


def Assets():
    parts = AssetParts()
    return ComponentHTML('<style'+parts['style_attr']+'>'+parts['style']+
                         '</style><script'+parts['script_attr']+'>'+parts['script']+'</script>')


def _render_native(document,assets,mode,standalone=False,review=None):
    book=document['format']=='DiagramEngineDocument'
    raw=json.dumps(document,ensure_ascii=True,allow_nan=False,separators=(',',':') if standalone else None)
    packed=False
    if standalone and not book and len(raw)>=256*1024:
        from base64 import b64encode
        from zlib import compress
        encoded=b64encode(compress(raw.encode('ascii'),level=1)).decode('ascii')
        if len(encoded)<len(raw):
            raw=encoded
            packed=True
    payload_type='application/octet-stream' if packed else 'application/json'
    payload=raw if packed else raw.replace('<','\\u003c')
    operation='mountDocument' if book else 'mountPacked' if packed else 'mount'
    review_payload = '' if review is None else (
        '<script type="application/json" data-de-review>'
        + json.dumps(review,ensure_ascii=True,allow_nan=False).replace('<','\\u003c') + '</script>')
    review_option = '' if review is None else ',review:w.querySelector("[data-de-review]").textContent'
    return ComponentHTML('<section class="diagramengine-embed">'+(str(Assets()) if assets else '')
        +'<div data-de-mount></div><script type="'+payload_type+'" data-de-value>'+payload+'</script>'
        +review_payload+'<script>(()=>{const w=document.currentScript.closest(".diagramengine-embed");'
        +'if(!globalThis.DiagramEngineRuntime)throw Error("Load DiagramEngine Assets first");'
        +'DiagramEngineRuntime.'+operation+'(w.querySelector("[data-de-mount]"),'
        +'w.querySelector("[data-de-value]").textContent,{mode:'+json.dumps(mode)+review_option+'});})();</script></section>')

def Render(document,assets=True,mode="author"):
    """Embed the same document in author or non-editing reader presentation."""
    if mode not in ("author","reader"):_fail("mode must be author or reader")
    if type(assets) is not bool:_fail('assets must be boolean')
    value=Open(document)
    if value.get("format")=="DiagramEngineScene3D":_fail("Render does not embed scene3d; Export HTML for the WebGL2 view")
    if value["format"]=="DiagramEngineComposition":return _render_composition(value,assets,mode)
    return _render_native(value,assets,mode)

def _composition_html(value, mode):
    return ('<!doctype html><html lang="en"><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1">'
            '<title>Analytical composition</title><body>'
            + str(_render_composition(value, True, mode)) + '</body></html>')


def Export(document,path,format=None,mode="author",node="node",timeout=60,PptxFrameParams=None,SlideExportParams=None):
    """Export json, html, pptx, python/r, mermaid/mmd, dot, drawio/xml or bpmn.

    Extension inference is supported. Only host external-format export requires
    Node.js18+. SVG/PNG of a native diagram require the actual browser, never a
    simulated render. mode applies only to HTML and preserves the native document.
    A Scene3D record also exports svg, pdf, and editable pptx of its 2D sheets.
    """
    if mode not in ('author','reader'):_fail('mode must be author or reader')
    d=Open(document);fmt=Path(path).suffix.lower().lstrip('.') if format is None else format
    if mode!='author' and fmt!='html':_fail('mode applies only to HTML presentation; native/code exports preserve the canonical document')
    if fmt=='json':return Save(d,path)
    if d.get('format')=='DiagramEngineScene3D':
        if PptxFrameParams is not None or SlideExportParams is not None:
            _fail('Scene3D sheet export fits each view to the page. Slide frame options apply to native diagrams')
        if fmt=='html':
            raw=_kernel({'operation':'compileScene3D','scene':d},node,timeout)
            Path(path).write_text(raw,encoding='utf8',newline='\n')
            return str(path)
        if fmt not in ('svg','pdf','pptx'):_fail('Scene3D exports html, svg, pdf or pptx')
        # scene_json stays text so both hosts hand the kernel the same canonical bytes.
        text=scene3d_canonical_json(d)
        if text.endswith('\n'):text=text[:-1]
        result=_kernel({'operation':'exportScene3D','scene_json':text,'format':fmt},node,timeout)
        if result.get('encoding')=='base64':
            from base64 import b64decode
            data=b64decode(result['body'])
        elif result.get('encoding')=='utf8':
            data=result['body'].encode('utf-8')
        else:_fail('Scene3D export encoding is utf8 or base64')
        Path(path).write_bytes(data)
        return str(path)
    if d['format']=='DiagramEngineComposition':
        if fmt!='html':_fail('Analytical compositions export HTML or JSON. Export the contained diagram separately for static or editable output')
        Path(path).write_text(_composition_html(d,mode),encoding='utf8')
        return str(path)
    if d['format']=='DiagramEngineDocument':
        if fmt=='pptx':
            if PptxFrameParams is not None or SlideExportParams is not None:
                _fail('Document PowerPoint uses a common widescreen frame; export an individual page for custom slide options')
            from .slides import export_document_deck
            result=export_document_deck(d,path)
            Save(d,Path(path).with_suffix('.diagram.json'))
            return result
        if fmt not in ('html','python','py','r'):
            _fail('Export this format from an individual document page')
    if fmt in ('mermaid','mmd','dot','drawio','xml','bpmn'):
        fmt={'mmd':'mermaid','xml':'drawio'}.get(fmt,fmt)
        raw=_kernel({'operation':'export','document':d,'format':fmt},node,timeout)
        Path(path).write_text(raw,encoding='utf8');return str(path)
    if fmt=='pptx':
        if PptxFrameParams is not None or SlideExportParams is not None:
            from .slides import export_deck
            result=export_deck(d,path,PptxFrameParams,SlideExportParams)
            Save(d,Path(path).with_suffix(".diagram.json"))
            return result
        from .pptx import export_pptx
        result=export_pptx(d,path)
        Save(d,Path(path).with_suffix(".diagram.json"))
        return result
    if fmt in ('python','py','r'):raw=Code(d,'python' if fmt in ('python','py') else 'r')
    elif fmt=='html':raw='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+html.escape(d['title'])+'</title><body style="margin:0">'+str(_render_native(d,True,mode,standalone=True))+'</body></html>'
    elif fmt=='svg':_fail('SVG is a browser export: Render, then Export > svg or component.Export(\'svg\')')
    else:_fail('Export format is json, html, pptx, svg, python, r, mermaid, dot, drawio or bpmn. Use a file extension such as .html. PNG is a browser operation')
    Path(path).write_text(raw,encoding='utf8');return str(path)
def _kernel(request, node="node", timeout=60):
    import os, subprocess, shutil
    if type(node) is not str or not node:_fail('node must name a Node.js18+ executable')
    if type(timeout) not in (int,float) or not math.isfinite(timeout) or timeout<=0:_fail('timeout must be positive seconds')
    studio_node = os.environ.get("DIAGRAMENGINE_STUDIO_NODE") if node == "node" else None
    executable=shutil.which(studio_node or node)
    if executable is None:_fail('This operation requires Node.js18+; set node to its executable path')
    options = {}
    if studio_node:
        options["env"] = {**os.environ, "ELECTRON_RUN_AS_NODE": "1"}
        if os.name == "nt":
            options["creationflags"] = subprocess.CREATE_NO_WINDOW
    payload=json.dumps(request,allow_nan=False)
    try:
        result=subprocess.run([executable,str(files(__package__).joinpath('assets/kernel.mjs'))],input=payload,capture_output=True,text=True,encoding='utf8',timeout=timeout,**options)
    except (OSError,subprocess.TimeoutExpired) as e:_fail('Native process failed: '+str(e))
    if result.returncode:_fail('Native operation refused: '+result.stderr[:2000])
    return json.loads(result.stdout)

def CompareRevisions(before, after, *, node: str = "node", timeout: float = 60):
    """List native field changes between two revisions of the same diagram."""
    return _kernel(dict(operation="compareRevisions", before=Open(before), after=Open(after)), node, timeout)


def ReconcileRevisions(base, reviewed, incoming, *, decisions: tuple[dict, ...] | list[dict] | None = None,
                       node: str = "node", timeout: float = 60):
    """Propose a detached merge. Supply current conflict receipts to choose between values."""
    if decisions is not None and not isinstance(decisions, (list, tuple)):
        _fail("decisions must be a sequence of current conflict choices")
    result = _kernel(dict(operation="reconcileRevisions", base=Open(base),
                          reviewed=Open(reviewed), incoming=Open(incoming),
                          decisions=[] if decisions is None else decisions), node, timeout)
    if result["status"] == "ready":
        result["document"] = Open(result["document"])
    return result


def RadialInstrument(id: str, x: float, y: float, diameter: float = 360, segments: int = 24,
                     rings: int = 3, gap: float = 2, start: float = 0, inner: float = .35,
                     colors: tuple[str, ...] | list[str] = ('#3D897F','#72BBA9','#ADDCC9'),
                     border: str = '#427970', glow: float = 0, z_index: int = 0,
                     node: str = 'node', timeout: float = 60, *,
                     scales: tuple[PolarScaleParams, ...] = (),
                     readings: tuple[PolarReadingParams, ...] = (),
                     placements: tuple[PolarPlacement, ...] = ()):
    """Compose editable sectors, scales, supplied readings, and polar placements."""
    params = {k:v for k,v in locals().items() if k not in ('node','timeout','scales','readings','placements')}
    for key, values, cls in (('scales', scales, PolarScaleParams), ('readings', readings, PolarReadingParams),
                             ('placements', placements, PolarPlacement)):
        if not isinstance(values, (tuple, list)) or not all(isinstance(value, cls) for value in values):
            _fail(key + ' require ' + cls.__name__)
        params[key] = [asdict(value) for value in values]
    return _kernel(dict(operation='radialInstrument', **params),node,timeout)


def ProjectScene(parts: list[SpatialPart] | tuple[SpatialPart, ...], projection: ProjectionParams = ProjectionParams(), document=None, node="node", timeout=60, *, routes: list[ProjectedRoute] | tuple[ProjectedRoute, ...] | None = None):
    """Project explicit 3D parts into ordinary editable nodes, or reproject a native diagram."""
    if not isinstance(parts,(list,tuple)) or not all(isinstance(p,SpatialPart) and all(isinstance(a,SurfaceParams) for a in p.attachments) and (p.equipment is None or isinstance(p.equipment,EquipmentParams)) for p in parts) or not isinstance(projection,ProjectionParams):
        _fail("ProjectScene requires SpatialPart, SurfaceParams and ProjectionParams")
    if projection.lighting is not None and not isinstance(projection.lighting, ProjectionLightParams):
        _fail("lighting requires ProjectionLightParams")
    if projection.lighting and projection.lighting.shadow is not None and not isinstance(projection.lighting.shadow, ProjectionShadowParams):
        _fail("shadow requires ProjectionShadowParams")
    if any(p.finish is not None and not isinstance(p.finish, ProjectionMaterialParams) for p in parts):
        _fail("finish requires ProjectionMaterialParams")
    if projection.lighting and not all(isinstance(e, ProjectionEmitterParams) for e in projection.lighting.emitters):
        _fail("emitters require ProjectionEmitterParams")
    if any(not all(isinstance(circuit, CircuitParams) for circuit in p.circuits) for p in parts):
        _fail("circuits require CircuitParams")
    if any(p.equipment and not all(isinstance(d, InstrumentParams) for d in p.equipment.displays) for p in parts):
        _fail("displays require InstrumentParams")
    if any(not all(isinstance(port, SurfacePort) for port in part.surface_ports) for part in parts):
        _fail("surface_ports require SurfacePort")
    if routes is not None and (not isinstance(routes,(list,tuple)) or not all(isinstance(r,ProjectedRoute) for r in routes)):
        _fail("routes require ProjectedRoute")
    if routes and any(not all(isinstance(w, SurfaceWaypoint) for w in route.surface_points) for route in routes):
        _fail("surface_points require SurfaceWaypoint")
    request=dict(operation="projectScene",parts=[asdict(p) for p in parts],camera=asdict(projection),document=None if document is None else Open(document),routes=None if routes is None else [asdict(r) for r in routes])
    result=_kernel(request,node,timeout)
    return result if document is None else Open(result)

def IsometricBlock(id: str, x: float, y: float, width: float = 180, depth: float = 84,
                   height: float = 64, label: str = '', top: str = '#416997',
                   left: str = '#234469', right: str = '#172F52', border: str = '#7ACDFF',
                   glow: float = 6, z_index: int = 0, slots: int = 0,
                   detail: Literal['plain', 'equipment'] = 'plain', tiers: int = 1,
                   bevel: float = 0, grouped: bool = False, node: str = 'node', timeout: float = 60):
    """Return independent shaded faces and optional editable rack slots."""
    params = {k:v for k,v in locals().items() if k not in ('node','timeout')}
    return _kernel(dict(operation='isometricBlock', **params),node,timeout)


def SignalBundle(id: str, source: str | int, target: str | int,
                 waypoints: list[tuple[float, float]] | tuple[tuple[float, float], ...],
                 colors: tuple[str, ...] | list[str] = ('#50DEFF','#B587FF'),
                 spacing: float = 6, width: float = 2, glow: float = 7, z_index: int = 0,
                 node: str = 'node', timeout: float = 60):
    """Return one attached native connector per color along an authored route."""
    params = {k:v for k,v in locals().items() if k not in ('node','timeout')}
    return _kernel(dict(operation='signalBundle', **params),node,timeout)



def Group(document, ids: list[str | int] | tuple[str | int, ...], id: str | int,
          label: str = "Group", *, node: str = "node", timeout: float = 60):
    """Group selected nodes while preserving their world positions and connections."""
    if not isinstance(ids, (list, tuple)):
        _fail("ids must be an explicit sequence")
    return Open(_kernel({"operation": "group", "document": Open(document), "ids": ids,
                         "id": id, "label": label}, node, timeout))


def Ungroup(document, ids: list[str | int] | tuple[str | int, ...], *,
            node: str = "node", timeout: float = 60):
    """Remove selected containers while preserving children and their connections."""
    if not isinstance(ids, (list, tuple)):
        _fail("ids must be an explicit sequence")
    return Open(_kernel({"operation": "ungroup", "document": Open(document), "ids": ids}, node, timeout))


def Align(document, ids: list[str | int] | tuple[str | int, ...],
          mode: Literal['left', 'right', 'top', 'bottom', 'center-x', 'center-y', 'distribute-x', 'distribute-y'],
          node="node", timeout=60):
    """Align or distribute explicit typed node IDs while respecting parent bounds."""
    if not isinstance(ids,(list,tuple)):_fail('ids must be an explicit sequence')
    return Open(_kernel({'operation':'align','document':Open(document),'ids':list(ids),'mode':mode},node,timeout))


def Arrange(document, ids=None, fixed=(), LayoutParams=None, node="node", timeout=60):
    """Explicit compound/Dagre/grid layout; return a detached native diagram.

    elk-layered includes nested groups and cross-hierarchy connections.
    elk-radial arranges a directed tree of sibling shapes around its root. Selected
    and fixed IDs must be siblings. Node.js18+ is needed only for host Arrange.
    Save/Open never arrange. Browser Layout runs the same solver directly.
    """
    d=Open(document)
    if LayoutParams is not None:d['LayoutParams']=_config(LayoutParams,'LayoutParams')
    if ids is not None and not isinstance(ids,(list,tuple)):_fail('ids must be an explicit sequence')
    if not isinstance(fixed,(list,tuple)):_fail('fixed must be an explicit sequence')
    radial=d['LayoutParams']['algorithm']=='elk-radial'
    result=_kernel({'operation':'arrange','document':d,'ids':ids,'fixed':list(fixed),
                    'geometry_only':radial},node,timeout)
    if not radial:return Open(result)
    if type(result) is not list or len(result)!=len(d['nodes']):_fail('Invalid radial geometry result')
    for record,point in zip(d['nodes'],result):
        if type(point) is not list or len(point)!=2 or any(type(value) not in (int,float) for value in point):
            _fail('Invalid radial geometry result')
        record['NodeParams']['x'],record['NodeParams']['y']=point
    return _validate(d)

def ArrangeForFrame(document, width: float = 1080, height: float = 608, *,
                    reflow: bool = False, minimum_font_size: float = 0,
                    node: str = "node", timeout: float = 60):
    """Propose a detached native composition for a viewing frame.

    Protected packing keeps the layout within authored sections. Set reflow
    explicitly to allow moving their contents and rebuilding eligible routes.
    Use minimum_font_size with reflow to enlarge existing labels. Frame size
    guides the proposal and leaves the dimensions of subsequent exports to Export.
    """
    frame = {"width": width, "height": height, "reflow": reflow, "minimumFontSize": minimum_font_size}
    return Open(_kernel({"operation": "arrangeForFrame", "document": Open(document), "frame": frame}, node, timeout))


def FitLabels(document, ids: list[str | int] | tuple[str | int, ...] | None = None, *,
              node: str = "node", timeout: float = 60):
    """Grow native shapes to fit their labels without moving them.

    Detached sizing estimates font metrics. Verify the result at the intended
    output dimensions, especially where exact typefaces matter.
    """
    if ids is not None and not isinstance(ids, (list, tuple)):
        _fail("ids must be an explicit sequence")
    return Open(_kernel({"operation": "fitLabels", "document": Open(document), "ids": ids}, node, timeout))


def FitContainers(document, ids: list[str | int] | tuple[str | int, ...] | None = None, *,
                  node: str = "node", timeout: float = 60):
    """Fit group bounds around their children without rearranging the diagram."""
    if ids is not None and not isinstance(ids, (list, tuple)):
        _fail("ids must be an explicit sequence")
    return Open(_kernel({"operation": "fitContainers", "document": Open(document), "ids": ids}, node, timeout))


def ReviewRoutes(document, *, node: str = "node", timeout: float = 60):
    """Inspect canonical orthogonal routes and estimated caption conflicts."""
    return _kernel(dict(operation="reviewRoutes", document=Open(document)), node, timeout)


def SeparateCaptions(document, ids: list[str | int] | tuple[str | int, ...] | None = None, *,
                     attach_to_route: bool = False, node: str = "node", timeout: float = 60):
    """Propose caption offsets. Opt in to bring distant captions closer to their orthogonal routes."""
    result = _kernel(dict(operation="separateCaptions", document=Open(document), ids=ids,
                          attach_to_route=attach_to_route), node, timeout)
    result["document"] = Open(result["document"])
    return result


def SeparateChannels(document, ids: list[str | int] | tuple[str | int, ...], *,
                     node: str = "node", timeout: float = 60):
    """Propose separated automatic attachments when native route evidence improves."""
    result = _kernel(dict(operation="separateChannels", document=Open(document), ids=ids), node, timeout)
    result["document"] = Open(result["document"])
    return result


def InsertStep(document, connection, step, next_id, input_port=None, output_port=None, node="node", timeout=60, *, make_room=False):
    """Insert a Node into a directed connection as one edit (Node.js 18+).

    The original connection retains its identity, caption and metadata upstream.
    The downstream connection receives next_id. Match any declared endpoint
    types with explicit ports on the new node. Supply both coordinates for
    manual placement or omit both for bounded placement in the shared parent.
    """
    return Open(_kernel({'operation':'insertStep','document':Open(document),
                         'connection':connection,'step':step,'next_id':next_id,
                         'input_port':input_port,'output_port':output_port,'make_room':make_room},node,timeout))

def ResizeNode(document, node_id, width: float, height: float, make_room: bool = False,
               fixed=(), node="node", timeout=60):
    """Resize a shape in place and optionally move only newly obstructed siblings."""
    if not isinstance(fixed,(list,tuple)):_fail('fixed must be a sequence')
    return Open(_kernel({'operation':'resizeNode','document':Open(document),'node_id':node_id,
                         'width':width,'height':height,'make_room':make_room,'fixed':list(fixed)},node,timeout))


def ReplaceShape(document, node_id, shape, node="node", timeout=60):
    """Change a basic shape while retaining its identity, geometry, ports and connections."""
    return Open(_kernel({'operation':'replaceShape','document':Open(document),
                         'node_id':node_id,'shape':shape},node,timeout))

def CopySection(document, ids, node="node", timeout=60, *, title: str | None = None):
    """Copy nodes, their descendants and internal edges into an optionally named native component."""
    if not isinstance(ids,(list,tuple)):_fail('ids must be a sequence')
    return Open(_kernel({'operation':'copySection','document':Open(document),'ids':list(ids),'title':title},node,timeout))

def PasteSection(document, section, x=None, y=None, node="node", timeout=60):
    """Paste a copied native section with new IDs and an optional top-left position."""
    return Open(_kernel({'operation':'pasteSection','document':Open(document),'section':Open(section),
                         'x':x,'y':y},node,timeout))

def Template(name, title=None, ThemeParams=None, id=None, node="node", timeout=60):
    """Create one of the editable workflow, architecture or analysis starters."""
    appearance=None if ThemeParams is None else _config(ThemeParams,'ThemeParams')
    return Open(_kernel({'operation':'template','name':name,'title':title,
                         'appearance':appearance,'id':id},node,timeout))

def MoveSection(document, ids, parent=None, x=None, y=None, node="node", timeout=60):
    """Move sibling nodes as a section, retaining internal and external connections."""
    if not isinstance(ids,(list,tuple)):_fail('ids must be a sequence')
    return Open(_kernel({'operation':'moveSection','document':Open(document),'ids':list(ids),
                         'parent':parent,'x':x,'y':y},node,timeout))

def MoveStep(document, node_id, connection, make_room=False, node="node", timeout=60, *, compact_origin: bool = False):
    """Move a linear step, optionally closing the gap left in its original lane."""
    return Open(_kernel({'operation':'moveStep','document':Open(document),'node_id':node_id,
                         'connection':connection,'make_room':make_room,'compact_origin':compact_origin},node,timeout))

def ReorderStep(document, node_id, direction, node="node", timeout=60):
    """Swap two adjacent interior steps on a typed linear path."""
    return Open(_kernel({'operation':'reorderStep','document':Open(document),
                         'node_id':node_id,'direction':direction},node,timeout))

def RemoveStep(document, node_id, node="node", timeout=60, *, compact: bool = False):
    """Remove a linear process step and reconnect its neighbors in one edit.

    Refuses ambiguous, cross-container, or type-changing reconnections.
    Retains the upstream edge ID and merges compatible captions and metadata.
    The document is unchanged on refusal. Requires Node.js 18+.
    """
    return Open(_kernel({'operation':'removeStep','document':Open(document),
                         'node_id':node_id,'compact':compact},node,timeout))

def ValidateBpmn(document, node="node", timeout=60):
    """Check the supported BPMN process structure without editing or executing it."""
    return _kernel({'operation':'validateBpmn','document':Open(document)},node,timeout)


def Import(path, format=None, preserve=True, node="node", timeout=60, page=None):
    """Import a supported literal Mermaid flowchart, directed DOT or single-page
    drawio file, bounded VSDX drawing or BPMN process with Diagram Interchange. Choose a named page for multi-page VSDX.
    Unknown syntax refuses. Node.js18+ is required.

    Exact native companions restore all identities/values only while the external
    body hash still matches. preserve=False explicitly imports supported external
    structure instead, with string identities and no inferred scientific metadata.
    """
    if type(preserve) is not bool:_fail('preserve must be boolean')
    path=Path(path)
    fmt=format or {'.mmd':'mermaid','.mermaid':'mermaid','.dot':'dot','.drawio':'drawio','.xml':'drawio','.vsdx':'vsdx','.bpmn':'bpmn'}.get(path.suffix.lower())
    if page is not None and (fmt!='vsdx' or not isinstance(page,str) or not page):
        _fail('page must be one nonempty name for VSDX import')
    if fmt=='vsdx':
        from base64 import b64encode
        with path.open('rb') as source:
            data=source.read(10_000_001)
        if len(data)>10_000_000:
            _fail('VSDX input exceeds the 10 MB limit')
        text=b64encode(data).decode('ascii')
    else:
        text=path.read_text(encoding='utf8')
    return Open(_kernel({'operation':'import','text':text,'format':fmt,'preserve':preserve,'page':page},node,timeout))

def __getattr__(name):
    if name == 'AddToSlide':
        from .slides import AddToSlide
        globals()['AddToSlide'] = AddToSlide
        return AddToSlide
    raise AttributeError(name)

def ReconstructRaster(path: str | Path, mode: str = "faithful", *, node: str = "node",
                      normalize_lighting: bool = False):
    """Read a local raster into an editable native diagram.

    Select normalize_lighting for dark ink photographed on light paper or a
    whiteboard. Larger photos use a bounded working frame. The result records
    the original dimensions, source hash, and any working-frame preparation.
    """
    from .raster_reconstruction import observe_image
    from .reconstruction import reconstruct
    from .reconstruction_scene import build_source_scene
    from .vision import _image

    if mode not in ("faithful", "redesign"):
        _fail("Raster reconstruction mode must be faithful or redesign")
    try:
        observations, proposal = observe_image(_image(path), normalize_lighting=normalize_lighting)
        document = reconstruct(proposal, mode, node=node)
    except ImportError:
        _fail("Install diagramengine[reconstruction] for local raster evidence")
    except OSError:
        _fail("Cannot read the supplied raster file")
    except ValueError as error:
        if str(error).startswith("DIAGRAMENGINE:"):
            raise
        _fail(str(error))
    reconstruction = document["metadata"]["reconstruction"]
    reconstruction["reference"] = observations["reference"]
    if "rectification" in observations:
        reconstruction["rectification"] = observations["rectification"]
    analysis = observations.get("analysis", {})
    if normalize_lighting or "native_units_per_pixel" in analysis:
        reconstruction["analysis"] = analysis
    return {"document": Open(document), "observations": observations,
            "source_scene": build_source_scene(observations, proposal)}


from .composition import ComponentParams, SelectionBinding, CompositionParams, Composition, UpdateComponent, _open_composition, _render_composition


from .dependencies import AnalyzeDependencies, DependencyView
from .openapi_source import ImportOpenAPI
from .python_source import ImportPythonSource
from .javascript_source import ImportJavaScriptSource
from .python_project_source import ImportPythonProject
from .r_package_source import ImportRPackageSource
from .pdf_source import ImportPDFNavigation
from .sqlite_source import ImportSQLiteSchema
from .compose_source import ImportCompose
from .kubernetes_source import ImportKubernetes
from .github_actions_source import ImportGitHubWorkflow
from .npm_lock_source import ImportNpmLock
from .go_module_source import ImportGoModule
from .bpmn_trace import BpmnDecision, BpmnTaskTime, TraceBpmn
from .multiscale import ComposePublication, ExportPublicationReview, PublicationEditorialParams, PublicationParams, RefreshPublication
from .source_hierarchy import (
    ComposeSourcePublication, DecomposeSource, SourceDecompositionParams, SourceIndex, SourceWorkspace,
)
from .design import DesignParams, DesignSpacingParams, Restyle, TypographyParams
from .preview import RenderPreview, ComparePreviews, ExploreLayouts
from .source_delivery import SelectSourcePublication, SourceDeliveryParams
from .source_workflow import PublishSource
from .visual_delivery import InspectPreview, ExportReviewedDiagram
from .publication import PreparePublication
from .analytical_slides import ChartSeries, ChartSlideParams, TableSlideParams, TextSlideParams, ExportCompositionSlides
from .motion import (CamLift, MotionClock, MotionPlaybackSegment, MotionExposure, EvaluateMotion, ExportMotion, FixedJoint, FourBar, MotionEvent,
                     MotionExpression, MotionKeyframe, MotionSignal, MotionTimeline, MotionTrack,
                     MotionVariable, PrismaticJoint, RevoluteJoint, SampleMotionSignal, SliderCrank,
                     WithMotion, motion_exports)
from .scene3d import SCENE3D_NAMES, scene3d_canonical_json
from . import scene3d as _scene3d
for _scene3d_name in SCENE3D_NAMES:
    globals()[_scene3d_name] = getattr(_scene3d, _scene3d_name)
del _scene3d_name


def Discover(operation=None):
    if 'AddToSlide' not in globals():
        from .slides import AddToSlide
        globals()['AddToSlide'] = AddToSlide
    names=[*list(_PARAMS),'PptxFrameParams','SlideExportParams','SlideTargetParams','Node','Edge','Diagram','DiagramDocument','ComponentParams','SelectionBinding','CompositionParams','Composition','UpdateComponent','PreparePublication','ChartSeries','ChartSlideParams','TableSlideParams','TextSlideParams','ExportCompositionSlides','TypographyParams','DesignSpacingParams','DesignParams','Restyle','PublicationParams','PublicationEditorialParams','ComposePublication','RefreshPublication','ExportPublicationReview','SourceIndex','SourceDecompositionParams','DecomposeSource','SourceWorkspace','ComposeSourcePublication','SourceDeliveryParams','SelectSourcePublication','PublishSource','Update','Rename','RenamePort','Inspect','CompareRevisions','ReconcileRevisions','Save','Open','Code','Render','RenderPreview','ComparePreviews','ExploreLayouts','InspectPreview','ExportReviewedDiagram','Assets','Export','Group','Ungroup','Align','Arrange','ArrangeForFrame','FitLabels','FitContainers','ReviewRoutes','SeparateCaptions','SeparateChannels','InsertStep','ResizeNode','ReplaceShape','ReorderStep','MoveStep','MoveSection','Template','RadialInstrument','PolarPlacement','PolarReadingParams','PolarScaleParams','IsometricBlock','ProjectScene','ProjectionEmitterParams','ProjectionLightParams','ProjectionMaterialParams','ProjectionShadowParams','ProjectionParams','SpatialPart','SurfaceParams','EquipmentParams','CircuitParams','InstrumentParams','SurfacePort','SurfaceWaypoint','ProjectedRoute','SignalBundle','CopySection','PasteSection','RemoveStep','AddToSlide','Import','ValidateBpmn','BpmnDecision','BpmnTaskTime','TraceBpmn','AnalyzeDependencies','DependencyView','ImportPythonSource','ImportJavaScriptSource','ImportPythonProject','ImportRPackageSource','ImportPDFNavigation','ImportOpenAPI','ImportSQLiteSchema','ImportCompose','ImportKubernetes','ImportGitHubWorkflow','ImportNpmLock','ImportGoModule','ReconstructRaster','AssetParts','ValidateAppearance']
    names.extend(motion_exports)
    names.extend(SCENE3D_NAMES)
    if operation is not None and operation not in names:_fail('Unknown public operation')
    return {n:str(inspect.signature(globals()[n])) for n in names if operation is None or n==operation}
__all__=[*list(_PARAMS),'PptxFrameParams','SlideExportParams','SlideTargetParams','Node','Edge','Diagram','DiagramDocument','ComponentParams','SelectionBinding','CompositionParams','Composition','UpdateComponent','PreparePublication','ChartSeries','ChartSlideParams','TableSlideParams','TextSlideParams','ExportCompositionSlides','TypographyParams','DesignSpacingParams','DesignParams','Restyle','PublicationParams','PublicationEditorialParams','ComposePublication','RefreshPublication','ExportPublicationReview','SourceIndex','SourceDecompositionParams','DecomposeSource','SourceWorkspace','ComposeSourcePublication','SourceDeliveryParams','SelectSourcePublication','PublishSource','Update','Rename','RenamePort','Inspect','CompareRevisions','ReconcileRevisions','Save','Open','Code','Render','RenderPreview','ComparePreviews','ExploreLayouts','InspectPreview','ExportReviewedDiagram','Assets','Export','Group','Ungroup','Align','Arrange','ArrangeForFrame','FitLabels','FitContainers','ReviewRoutes','SeparateCaptions','SeparateChannels','InsertStep','ResizeNode','ReplaceShape','ReorderStep','MoveStep','MoveSection','Template','RadialInstrument','PolarPlacement','PolarReadingParams','PolarScaleParams','IsometricBlock','ProjectScene','ProjectionEmitterParams','ProjectionLightParams','ProjectionMaterialParams','ProjectionShadowParams','ProjectionParams','SpatialPart','SurfaceParams','EquipmentParams','CircuitParams','InstrumentParams','SurfacePort','SurfaceWaypoint','ProjectedRoute','SignalBundle','CopySection','PasteSection','RemoveStep','AddToSlide','Import','ValidateBpmn','BpmnDecision','BpmnTaskTime','TraceBpmn','AnalyzeDependencies','DependencyView','ImportPythonSource','ImportJavaScriptSource','ImportPythonProject','ImportRPackageSource','ImportPDFNavigation','ImportOpenAPI','ImportSQLiteSchema','ImportCompose','ImportKubernetes','ImportGitHubWorkflow','ImportNpmLock','ImportGoModule','ReconstructRaster','AssetParts','ValidateAppearance','Discover']

__all__.extend(motion_exports)
__all__.extend(SCENE3D_NAMES)

# Semantic kinds add explicit, bounded structural meaning; no workflow execution.
def _semantic_node(n):
    geometry=n['NodeParams']; vertices=geometry['vertices']
    if (geometry['shape']=='path') != bool(geometry['path']):_fail('Path shapes require path commands; other shapes must leave path empty')
    if geometry['shape']=='polygon':
        area=sum(x*b-y*a for (x,y),(a,b) in zip(vertices,vertices[1:]+vertices[:1]))
        if len(vertices)<3 or abs(area)<1e-8:_fail('Polygon requires at least three vertices and nonzero area')
    elif vertices:_fail('Vertices require polygon shape')
    c=n['NodeContentParams'];kind=c['kind'];shape=n['NodeParams']['shape']
    bpmn=n['metadata'].get('bpmn')
    if isinstance(bpmn,dict) and 'timerDuration' in bpmn:
        import re
        duration=bpmn['timerDuration']
        if kind!='bpmn-timer-catch' or type(duration) is not str or re.fullmatch(_SCHEMA['params']['BpmnParams']['duration']['pattern'],duration) is None:
            _fail('BPMN timer requires a positive literal day/time duration')
    if kind=='plain' and any(c[k] for k in ['details','footer','stereotype']):_fail('Technical content requires an explicit semantic kind')
    if kind!='plain':
        wanted='ellipse' if kind in ('bpmn-start','bpmn-end','bpmn-timer-catch') else 'diamond' if kind in ('bpmn-gateway','bpmn-parallel-gateway','bpmn-inclusive-gateway') else None
        if wanted and shape!=wanted or not wanted and shape not in ('rectangle','roundrect'):_fail('Semantic kind is incompatible with node shape')
        if wanted and any(c[k] for k in ['details','footer','stereotype']):_fail('Event and gateway bodies cannot contain compartments')
        if kind in ('bpmn-start','bpmn-end','bpmn-timer-catch') and n['NodeParams']['width']!=n['NodeParams']['height']:_fail('BPMN events require equal width and height')
def _semantic_edges(d):
    starts=set();ends=set()
    for n in d['nodes']:
        kind=n['NodeContentParams']['kind']
        if kind=='bpmn-start':starts.add(_key(n['id']))
        elif kind=='bpmn-end':ends.add(_key(n['id']))
    if not starts and not ends:return
    for e in d['edges']:
        a,b=_key(e['source']),_key(e['target'])
        if a in ends or b in starts or (a in starts or b in ends) and e['EdgeParams']['direction']!='directed':_fail('BPMN end cannot have outgoing links; start cannot have incoming links')
