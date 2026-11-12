"""Optional official MCP adapter. Native diagrams remain the sole state format."""
from pathlib import Path
from collections.abc import Mapping
import json
from typing import Annotated, Any
from importlib.metadata import version
from importlib.resources import files
import diagramengine as de


def workspace_path(root, path):
    root=Path(root).resolve(strict=True)
    if not root.is_dir():raise ValueError('DIAGRAMENGINE: workspace must be a directory')
    if not isinstance(path,str) or not path or '\x00' in path:raise ValueError('DIAGRAMENGINE: path must be a relative workspace path')
    value=Path(path)
    if value.is_absolute() or value.drive:raise ValueError('DIAGRAMENGINE: absolute file paths are not accepted by the agent adapter')
    target=(root/value).resolve()
    if target==root or root not in target.parents:raise ValueError('DIAGRAMENGINE: file path escapes the selected workspace')
    return target


def server(workspace):
    """Create an optional stdio server. No hidden document registry or network listener."""
    try:
        from mcp.server import MCPServer
        from mcp.server.mcpserver.exceptions import ToolError
        from mcp.types import CallToolResult,TextContent
        from jsonschema import Draft202012Validator
        from pydantic import create_model, ConfigDict, Field, StrictStr, StrictInt, StrictFloat, StrictBool
        from typing import Literal
    except ImportError as e:
        raise RuntimeError('Install diagramengine[agent] with Python3.11+ for the MCP adapter') from e
    root=Path(workspace).resolve(strict=True)
    if not root.is_dir():raise ValueError('Workspace must be a directory')
    schema=json.loads(files('diagramengine').joinpath('assets/schema.json').read_text(encoding='utf8'))
    models={}
    for name,fields in schema['params'].items():
        values={}
        for key,spec in fields.items():
            typ={'number':StrictFloat,'integer':StrictInt,'boolean':StrictBool,'id':StrictStr|StrictInt,'points':list[Annotated[list[StrictFloat|StrictInt],Field(min_length=2,max_length=2)]]}.get(spec['type'],StrictStr)
            if spec.get('choices'):typ=Literal[tuple(spec['choices'])]
            if spec.get('nullable'):typ=typ|None
            bounds={k:spec[v] for k,v in [('ge','min'),('le','max')] if v in spec}
            if spec['type']=='points':
                bounds.update(max_length=spec['max_items'],description=('Ordered [x, y] polygon vertices in the unit square.' if key=='vertices' else 'Ordered [x, y] pairs in diagram coordinates. Empty restores automatic routing.'))
            values[key]=(typ,Field(... if (spec.get('required') or name=='Port' and key=='id') else spec.get('default'),**bounds))
        models[name]=create_model(name+'Input',__config__=ConfigDict(extra='forbid',strict=True),**values)
    def native_call(function,*args,**kwargs):
        # Only anticipated DiagramEngine refusals are model-visible. Unexpected
        # exceptions remain masked by the official transport's crash boundary.
        try:return function(*args,**kwargs)
        except ValueError as error:
            if str(error).startswith('DIAGRAMENGINE:'):raise ToolError(str(error)) from None
            raise
    # Strict transport input schemas derive from the installed canonical schema.
    # Conversion still invokes the public named constructor and native validator.
    def params(name,value):return None if value is None else getattr(de,name)(**value.model_dump())
    NodeInput=models['NodeParams'];StyleInput=models['NodeStyleParams'];ContentInput=models['NodeContentParams'];ImageInput=models['ImageParams'];PortInput=models['Port'];EdgeInput=models['EdgeParams'];EdgeStyleInput=models['EdgeStyleParams'];LayoutInput=models['LayoutParams'];ThemeInput=models['ThemeParams'];BpmnInput=models['BpmnParams']
    m=MCPServer('DiagramEngine',version=version('diagramengine'),instructions='Create typed nodes and edges, then a native diagram. Inspect before updating. All edits return native values; save explicitly. Arrange is explicit. No workflow execution or inferred scientific relationships. File paths are relative to the configured workspace.')

    @m.tool(structured_output=True)
    def diagram_discover(operation: str|None=None)->dict[str,Any]:
        """Inspect actual installed public operations and explicit constructor signatures."""
        return de.Discover(operation)

    @m.tool(structured_output=True)
    def diagram_node(id: str|StrictInt,label: str='',NodeParams: NodeInput|None=None,NodeStyleParams: StyleInput|None=None,NodeContentParams: ContentInput|None=None,ImageParams: ImageInput|None=None,ports: list[PortInput]|None=None,metadata: dict|None=None,BpmnParams: BpmnInput|None=None)->dict[str,Any]:
        """Construct a typed node record; string and integer identities remain distinct."""
        return native_call(de.Node,id,label,NodeParams=params('NodeParams',NodeParams),NodeStyleParams=params('NodeStyleParams',NodeStyleParams),NodeContentParams=params('NodeContentParams',NodeContentParams),ImageParams=params('ImageParams',ImageParams),ports=[params('Port',p) for p in ports or []],metadata=metadata,BpmnParams=params('BpmnParams',BpmnParams))

    @m.tool(structured_output=True)
    def diagram_edge(id: str|StrictInt,source: str|StrictInt,target: str|StrictInt,label: str='',EdgeParams: EdgeInput|None=None,EdgeStyleParams: EdgeStyleInput|None=None,metadata: dict|None=None,BpmnParams: BpmnInput|None=None)->dict[str,Any]:
        """Construct an explicit supplied relationship; no inferred causality."""
        return native_call(de.Edge,id,source,target,label,EdgeParams=params('EdgeParams',EdgeParams),EdgeStyleParams=params('EdgeStyleParams',EdgeStyleParams),metadata=metadata,BpmnParams=params('BpmnParams',BpmnParams))

    @m.tool(structured_output=True)
    def diagram_create(nodes: list[dict],edges: list[dict],id: str|StrictInt,title: str='Untitled diagram',LayoutParams: LayoutInput|None=None,ThemeParams: ThemeInput|None=None,metadata: dict|None=None)->dict[str,Any]:
        """Combine records returned by diagram_node/diagram_edge into a validated native diagram."""
        return native_call(de.Diagram,nodes,edges,id=id,title=title,LayoutParams=params('LayoutParams',LayoutParams),ThemeParams=params('ThemeParams',ThemeParams),metadata=metadata)

    @m.tool(structured_output=True)
    def diagram_document(pages: list[dict], title: str='Untitled document')->dict[str,Any]:
        """Assemble native diagrams into an ordered multi-page document with distinct page identities."""
        return native_call(de.DiagramDocument,pages,title)

    @m.tool(structured_output=True)
    def diagram_inspect(document: dict,target: str|StrictInt|None=None,kind: Literal['node','edge']='node')->dict[str,Any]:
        """Read detached current state or an exact typed component identity."""
        return native_call(de.Inspect,document,target,kind)

    @m.tool(structured_output=True)
    def diagram_update(document: dict,target: str|StrictInt|None=None,kind: Literal['node','edge']='node',ports: list[PortInput]|None=None,label: str|None=None,title: str|None=None,source_id: str|StrictInt|None=None,target_id: str|StrictInt|None=None,NodeParams: NodeInput|None=None,NodeStyleParams: StyleInput|None=None,NodeContentParams: ContentInput|None=None,EdgeParams: EdgeInput|None=None,EdgeStyleParams: EdgeStyleInput|None=None,LayoutParams: LayoutInput|None=None,ThemeParams: ThemeInput|None=None,metadata: dict|None=None,edges: list[dict]|None=None,remove_edges: list[str|StrictInt]|None=None,BpmnParams: BpmnInput|None=None)->dict[str,Any]:
        """Edit through public Update. Append prepared edges and remove explicitly identified connections in one validated graph edit, or target one existing record."""
        values=dict(document=document,target=target,kind=kind,ports=None if ports is None else [params('Port',p) for p in ports],label=label,title=title,source_id=source_id,target_id=target_id,NodeParams=NodeParams,NodeStyleParams=NodeStyleParams,NodeContentParams=NodeContentParams,EdgeParams=EdgeParams,EdgeStyleParams=EdgeStyleParams,LayoutParams=LayoutParams,ThemeParams=ThemeParams,metadata=metadata,edges=edges,remove_edges=remove_edges or [],BpmnParams=BpmnParams)
        for name in ['NodeParams','NodeStyleParams','NodeContentParams','EdgeParams','EdgeStyleParams','LayoutParams','ThemeParams','BpmnParams']:values[name]=params(name,values[name])
        return native_call(de.Update,**values)

    @m.tool(structured_output=True)
    def diagram_validate(document: dict)->dict[str,Any]:
        """Validate actual native semantics and report identity/counts without mutating input."""
        d=native_call(de.Open,document)
        return {'valid':True,'id':d['id'],'nodes':len(d['nodes']),'edges':len(d['edges']),'version':d['version']}

    @m.tool(structured_output=True)
    def diagram_align(document: dict, ids: list[str|StrictInt],
                      mode: Literal['left','right','top','bottom','center-x','center-y','distribute-x','distribute-y'])->dict[str,Any]:
        """Align or distribute typed nodes while respecting their existing group bounds."""
        return native_call(de.Align,document,ids,mode)

    @m.tool(structured_output=True)
    def diagram_arrange(document: dict,ids: list[str|StrictInt]|None=None,fixed: list[str|StrictInt]|None=None,LayoutParams: LayoutInput|None=None)->dict[str,Any]:
        """Explicit compound ELK, Dagre or grid arrangement. Anchors/selection require siblings; no layout on save/open."""
        return native_call(de.Arrange,document,ids,fixed or [],LayoutParams=params('LayoutParams',LayoutParams))

    @m.tool(structured_output=True)
    def diagram_insert_step(document: dict, connection: str|StrictInt, step: dict,
                            next_id: str|StrictInt, input_port: str|None=None,
                            output_port: str|None=None, make_room: StrictBool=False)->dict[str,Any]:
        """Insert a prepared node into a directed connection. Match declared endpoint port types."""
        return native_call(de.InsertStep,document,connection,step,next_id,input_port,output_port,make_room=make_room)

    @m.tool(structured_output=True)
    def diagram_resize_node(document: dict, node_id: str|StrictInt, width: StrictFloat|StrictInt,
                            height: StrictFloat|StrictInt, make_room: StrictBool=False,
                            fixed: list[str|StrictInt]|None=None)->dict[str,Any]:
        """Resize in place. With make_room, move only newly obstructed siblings and honor fixed identities."""
        return native_call(de.ResizeNode,document,node_id,width,height,make_room,fixed or ())

    @m.tool(structured_output=True)
    def diagram_replace_shape(document: dict, node_id: str|StrictInt, shape: Literal['rectangle','roundrect','ellipse','diamond','document','database','terminator','input-output','subprocess','internal-storage','preparation','off-page','cloud','manual-input','manual-operation'])->dict[str,Any]:
        """Change a basic shape without changing its identity, geometry or connections."""
        return native_call(de.ReplaceShape,document,node_id,shape)

    @m.tool(structured_output=True)
    def diagram_copy_section(document: dict, ids: list[str|StrictInt], title: str | None=None)->dict[str,Any]:
        """Copy selected nodes, descendants and internal edges into an optionally named native component."""
        return native_call(de.CopySection,document,ids,title=title)

    @m.tool(structured_output=True)
    def diagram_paste_section(document: dict, section: dict,
                             x: StrictFloat|StrictInt|None=None, y: StrictFloat|StrictInt|None=None)->dict[str,Any]:
        """Paste a section with fresh IDs and optional finite x and y coordinates."""
        return native_call(de.PasteSection,document,section,x,y)

    @m.tool(structured_output=True)
    def diagram_template(name: Literal['approval', 'pipeline', 'experiment', 'incident', 'onboarding', 'organization', 'eligibility', 'service', 'cloud', 'release', 'dependencies', 'handoff', 'purchase-approval', 'parallel-review', 'causal-hypothesis', 'order-erd', 'release-uml', 'strategy-map'], title: str|None=None,
                         ThemeParams: ThemeInput|None=None, id: str|StrictInt|None=None)->dict[str,Any]:
        """Create an editable workflow template with optional title and theme."""
        return native_call(de.Template,name,title,params('ThemeParams',ThemeParams),id)

    @m.tool(structured_output=True)
    def diagram_move_section(document: dict, ids: list[str|StrictInt], parent: str|StrictInt|None=None,
                             x: StrictFloat|StrictInt|None=None, y: StrictFloat|StrictInt|None=None)->dict[str,Any]:
        """Move sibling nodes into a group or to the root, keeping their connectors."""
        return native_call(de.MoveSection,document,ids,parent,x,y)

    @m.tool(structured_output=True)
    def diagram_move_step(document: dict, node_id: str|StrictInt, connection: str|StrictInt,
                          make_room: StrictBool=False, compact_origin: StrictBool=False)->dict[str,Any]:
        """Move a linear step, with optional origin compaction and destination room-making."""
        return native_call(de.MoveStep,document,node_id,connection,make_room,compact_origin=compact_origin)

    @m.tool(structured_output=True)
    def diagram_reorder_step(document: dict, node_id: str|StrictInt,
                             direction: Literal['earlier','later'])->dict[str,Any]:
        """Swap adjacent interior steps while retaining compatible ports and connector slots."""
        return native_call(de.ReorderStep,document,node_id,direction)

    @m.tool(structured_output=True)
    def diagram_remove_step(document: dict, node_id: str|StrictInt, compact: StrictBool=False)->dict[str,Any]:
        """Remove a linear step and reconnect matching typed endpoints, refusing ambiguous rewires."""
        return native_call(de.RemoveStep,document,node_id,compact=compact)

    @m.tool(structured_output=True)
    def diagram_code(document: dict,language: Literal['python','r']='python',mode: Literal['concise','complete']='concise')->dict[str,Any]:
        """Generate readable public source that reconstructs the exact native diagram."""
        return {'language':language,'code':native_call(de.Code,document,language,mode)}

    @m.tool(structured_output=True)
    def diagram_save(document: dict,path: str)->dict[str,Any]:
        """Save validated native JSON to an explicit relative workspace file."""
        target=workspace_path(root,path);native_call(de.Save,document,target)
        return {'path':path,'saved':True}

    @m.tool(structured_output=True)
    def diagram_open(path: str)->dict[str,Any]:
        """Open a saved native document from a relative workspace path."""
        return native_call(de.Open,workspace_path(root,path))

    @m.tool(structured_output=True)
    def diagram_validate_bpmn(document: dict)->dict[str,Any]:
        """Check the supported BPMN structure without executing or editing it."""
        from . import ValidateBpmn
        return ValidateBpmn(document)

    @m.tool(structured_output=True)
    def diagram_import(path: str,format: Literal['mermaid','dot','drawio','vsdx','bpmn'],preserve: bool=True,page: str|None=None)->dict[str,Any]:
        """Import supported external syntax; stale exact-native companions refuse unless preserve=False explicitly requests structural import."""
        return native_call(de.Import,workspace_path(root,path),format,preserve,page=page)

    @m.tool(structured_output=True)
    def diagram_export(document: dict,path: str,format: Literal['html','pptx','json','python','r','mermaid','dot','drawio','bpmn'],mode: Literal['author','reader']='author')->dict[str,Any]:
        """Export native editable or presentation artifacts. SVG/PNG require the actual browser renderer; no simulated export."""
        native_call(de.Export,document,workspace_path(root,path),format,mode)
        return {'path':path,'format':format,'exported':True}
    async def strict_arguments(ctx,call_next):
        # The SDK's default function adapter can coerce or ignore extra arguments.
        # Validate raw wire arguments against its public schema before adaptation.
        if ctx.method=='tools/call' and isinstance(ctx.params,Mapping):
            tool=next((t for t in await m.list_tools() if t.name==ctx.params.get('name')),None)
            if tool is not None:
                schema={**tool.input_schema,'additionalProperties':False}
                error=next(Draft202012Validator(schema).iter_errors(ctx.params.get('arguments') or {}),None)
                if error is not None:
                    location='/'.join(str(v) for v in error.absolute_path) or '<arguments>'
                    return CallToolResult(content=[TextContent(type='text',text='DIAGRAMENGINE: Invalid tool arguments at '+location+' ('+error.validator+'); inspect the declared tool schema')],is_error=True)
        result=await call_next(ctx)
        if ctx.method=='tools/list' and isinstance(result,dict) and 'tools' in result:
            return {**result,'tools':[{**t,'inputSchema':{**t['inputSchema'],'additionalProperties':False}} for t in result['tools']]}
        if ctx.method=='tools/list' and hasattr(result,'tools'):
            return result.model_copy(update={'tools':[t.model_copy(update={'input_schema':{**t.input_schema,'additionalProperties':False}}) for t in result.tools]})
        return result
    m.middleware.append(strict_arguments)
    return m
