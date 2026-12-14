"""Optional official MCP adapter. Calls return values and do not keep a document."""
from pathlib import Path
from asyncio import to_thread
from base64 import b64encode
from hashlib import sha256
from collections.abc import Mapping
from dataclasses import MISSING, fields
import json
from typing import Annotated, Any
from importlib.metadata import version
from importlib.resources import files
import diagramengine as de
from .r_package_source import RDependencyField
from .python_project_source import PythonProjectView
from .source_hierarchy import _write_receipt
from .source_workflow import SourceKind
from ._motion_host import evaluate_motion, inspect_motion
from .github_actions_source import _save_workflow_import
from ._source_delivery_bridge import _delivery_paths, _delivery_response, _save_selected_publication


def workspace_path(root, path, *, allow_root=False):
    root=Path(root).resolve(strict=True)
    if not root.is_dir():raise ValueError('DIAGRAMENGINE: workspace must be a directory')
    if not isinstance(path,str) or not path or '\x00' in path:raise ValueError('DIAGRAMENGINE: path must be a relative workspace path')
    from pathlib import PureWindowsPath
    value=Path(path.replace(chr(92), "/"))
    if value.is_absolute() or PureWindowsPath(path).anchor:raise ValueError('DIAGRAMENGINE: absolute file paths are not accepted by the agent adapter')
    target=(root/value).resolve()
    if target==root and allow_root:return target
    if root not in target.parents:raise ValueError('DIAGRAMENGINE: file path escapes the selected workspace')
    return target


def server(workspace):
    """Create an optional stdio server. No hidden document registry or network listener."""
    try:
        from mcp.server import MCPServer
        from mcp.server.mcpserver.exceptions import ToolError
        from mcp.types import CallToolResult,ImageContent,TextContent
        from jsonschema import Draft202012Validator
        from pydantic import BeforeValidator, create_model, ConfigDict, Field, StrictStr, StrictInt, StrictFloat, StrictBool
        from typing import Literal
    except ImportError as e:
        raise RuntimeError('Install diagramengine[agent] with Python3.11+ for the MCP adapter') from e
    root=Path(workspace).resolve(strict=True)
    if not root.is_dir():raise ValueError('Workspace must be a directory')
    schema=json.loads(files('diagramengine').joinpath('assets/schema.json').read_text(encoding='utf8'))
    def bounded_number(minimum,maximum):
        # Attach bounds to each alternative so they appear in JSON Schema as
        # well as in Pydantic's runtime validation.
        return (Annotated[StrictFloat,Field(ge=minimum,le=maximum)] |
                Annotated[StrictInt,Field(ge=minimum,le=maximum)])

    unit=bounded_number(0,1)

    def positional_array(value):
        # JSON arrays arrive as lists. A typed tuple describes heterogeneous
        # positions to the client without coercing the values in those slots.
        return tuple(value) if type(value) is list else value

    stop=Annotated[tuple[unit,StrictStr,unit],BeforeValidator(positional_array)]
    scalar_types={
        'number':StrictFloat, 'integer':StrictInt, 'boolean':StrictBool, 'id':StrictStr|StrictInt,
        'string':StrictStr, 'port':StrictStr, 'color':StrictStr, 'font':StrictStr,
        'vector':StrictStr, 'image':StrictStr,
    }
    models={}
    for name,parameters in schema['params'].items():
        values={}
        for key,spec in parameters.items():
            kind=spec['type']
            bounds={k:spec[v] for k,v in [('ge','min'),('le','max')] if v in spec}
            if kind=='points':
                limit=spec['coordinate_limit']
                coordinate=bounded_number(spec.get('min_coordinate',-limit),limit)
                typ=list[Annotated[list[coordinate],Field(min_length=2,max_length=2)]]
                bounds.update(max_length=spec['max_items'],description=('Ordered [x, y] polygon vertices in the unit square.' if key=='vertices' else 'Ordered [x, y] pairs in diagram coordinates. Empty restores automatic routing.'))
            elif kind=='stops':
                typ=list[stop]
                bounds.update(description='Ordered [offset, six-digit hex color, opacity] rows. Empty uses the ordinary fill fields. Explicit stops increase strictly from 0 to 1, with 2 to 12 rows.')
            else:
                typ=scalar_types[kind]
            if spec.get('choices'):typ=Literal[tuple(spec['choices'])]
            if spec.get('nullable'):typ=typ|None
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

    def config_input(constructor, types=None):
        # These public settings are dataclasses instead of native document
        # records. Reuse their declared fields and defaults at the wire boundary.
        types = types or {}
        return create_model(constructor.__name__ + 'Input',
            __config__=ConfigDict(extra='forbid', strict=True),
            **{item.name: (types.get(item.name, item.type), ... if item.default is MISSING else item.default)
               for item in fields(constructor)})

    TypographyInput = config_input(de.TypographyParams)
    SpacingInput = config_input(de.DesignSpacingParams)
    EditorialInput = config_input(de.PublicationEditorialParams, {
        'heading_style': StyleInput | None, 'context_style': StyleInput | None,
    })
    FrameInput = config_input(de.PublicationParams, {'editorial': EditorialInput | None})
    SourceOptionsInput = config_input(de.SourceDecompositionParams)
    SourceDeliveryInput = config_input(de.SourceDeliveryParams, {
        'max_candidates': Annotated[StrictInt, Field(ge=1, le=5)],
        'refinement_passes': Annotated[StrictInt, Field(ge=0, le=3)],
        'max_review_pages': Annotated[StrictInt, Field(ge=1, le=500)],
        'redesign_trials': Annotated[StrictInt, Field(ge=0, le=4)],
    })
    SourceWorkspaceInput = create_model('SourceWorkspaceInput',
        __config__=ConfigDict(extra='forbid', strict=True),
        document=(dict | StrictStr, ...), component=(StrictStr, ...), boundary=(dict | list, ...), fingerprint=(StrictStr, ...))

    def publication_frame(value):
        if value is None:
            return None
        editorial = value.editorial
        design = None if editorial is None else de.PublicationEditorialParams(
            placement=editorial.placement, context=editorial.context,
            heading_style=params('NodeStyleParams', editorial.heading_style),
            context_style=params('NodeStyleParams', editorial.context_style),
        )
        return de.PublicationParams(**value.model_dump(exclude={'editorial'}), editorial=design)
    DecisionInput = config_input(de.BpmnDecision, {'flows': list[StrictStr]})
    TimingInput = config_input(de.BpmnTaskTime)
    design_roles = {
        'theme': 'ThemeParams', 'node_style': 'NodeStyleParams', 'group_style': 'NodeStyleParams',
        'note_style': 'NodeStyleParams', 'technical_style': 'NodeStyleParams', 'edge_style': 'EdgeStyleParams',
        'section_style': 'NodeStyleParams', 'reference_style': 'NodeStyleParams',
    }
    DesignInput = config_input(de.DesignParams, {
        **{role: models[name] | None for role, name in design_roles.items()},
        'typography': TypographyInput | None, 'spacing': SpacingInput | None,
    })
    PublicationReviewInput = create_model('PublicationReviewInput',
        __config__=ConfigDict(extra='forbid', strict=True),
        status=(Literal['ready','conflict'], ...), publication=(dict|None, ...),
        sourceChanges=(list[dict], ...), reviewedChanges=(list[dict], ...),
        changedPages=(list[StrictStr|StrictInt], ...), removedPages=(list[StrictStr|StrictInt], ...),
        conflict=(dict|None, ...), reviewReceipt=(dict, ...),
        conflicts=(list[dict]|None, None), choiceInputs=(dict|None, None))
    m=MCPServer('DiagramEngine',version=version('diagramengine'),instructions='Create typed nodes and edges, then a native diagram. Inspect before updating. All edits return native values; save explicitly. Arrange is explicit. Scene3D tools create, edit, inspect, render and export a DiagramEngineScene3D value and do not keep it. Render writes HTML through Export. No workflow execution or inferred scientific relationships. File paths are relative to the configured workspace.')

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
    def diagram_rename_port(document: dict, node_id: str|StrictInt, port_id: str, new_id: str)->dict[str,Any]:
        """Rename one attached port and update matching endpoints atomically. The returned diagram is detached."""
        return native_call(de.RenamePort, document, node_id, port_id, new_id)

    @m.tool(structured_output=True)
    def diagram_analyze_dependencies(document: dict, edges: list[str|StrictInt],
                                     targets: list[str|StrictInt]|None=None,
                                     prerequisite_end: Literal['source','target']='source',
                                     structure: StrictBool=False)->dict[str,Any]:
        """Inspect explicitly supplied prerequisite edges and return exact typed witnesses and a deterministic plan."""
        return native_call(de.AnalyzeDependencies, document, edges, targets,
                           prerequisite_end=prerequisite_end, structure=structure)

    @m.tool(structured_output=True)
    def diagram_dependency_view(document: dict, edges: list[str|StrictInt], targets: list[str|StrictInt],
                                id: str|StrictInt, title: str|None=None,
                                direction: Literal['prerequisites','dependents','both']='prerequisites',
                                prerequisite_end: Literal['source','target']='source')->dict[str,Any]:
        """Create a detached editable native view of selected targets and declared relationships, with an exact scope receipt."""
        return native_call(de.DependencyView,document,edges,targets,id=id,title=title,
                           direction=direction,prerequisite_end=prerequisite_end)

    @m.tool(structured_output=True)
    def diagram_compare_revisions(before: dict, after: dict)->dict[str,Any]:
        """Compare detached native revisions by typed identity, including exact field changes and record order."""
        return {'changes': native_call(de.CompareRevisions, before, after)}

    @m.tool(structured_output=True)
    def diagram_reconcile_revisions(base: dict, reviewed: dict, incoming: dict,
                                    decisions: list[dict]|None=None)->dict[str,Any]:
        """Propose a three-way merge. Choose a reported alternative with its current conflict receipt."""
        return native_call(de.ReconcileRevisions, base, reviewed, incoming, decisions=decisions)

    @m.tool(structured_output=True)
    def diagram_restyle(document: dict, design: DesignInput, preserve_nodes: list[str|StrictInt]|None=None,
                        preserve_edges: list[str|StrictInt]|None=None, preserve_original: StrictBool=True)->dict[str,Any]:
        """Apply reusable native typography, theme, spacing and role styles. Keep supplied geometry and protected IDs."""
        roles = {role:params(name, getattr(design, role)) for role,name in design_roles.items()}
        settings = de.DesignParams(**roles, typography=params('TypographyParams', design.typography),
                                   spacing=params('DesignSpacingParams', design.spacing))
        return native_call(de.Restyle, document, settings, preserve_nodes=preserve_nodes or (),
                           preserve_edges=preserve_edges or (), preserve_original=preserve_original)

    @m.tool(structured_output=True)
    def diagram_compose_publication(document: dict, frame: FrameInput|None=None)->dict[str,Any]:
        """Compose editable linked views and an exact original appendix for later native Save or reader/PowerPoint Export."""
        settings = publication_frame(frame)
        if settings is None:
            return native_call(de.ComposePublication, document)
        return native_call(de.ComposePublication, document, settings)

    def source_location(value):
        return native_call(workspace_path, root, value) if isinstance(value, str) else value

    def source_plan(value):
        return native_call(de._read_native, source_location(value)) if isinstance(value, str) else value

    MotionOffset = Annotated[StrictInt, Field(ge=0, le=512)]
    MotionPageSize = Annotated[StrictInt, Field(ge=1, le=32)]
    MotionNumber = StrictFloat | StrictInt

    @m.tool(structured_output=True)
    def diagram_inspect_motion(document: dict|StrictStr,
                               section: Literal['tracks','parameters','signals','events']='tracks',
                               kind: Literal['node','edge']|None=None, target: StrictStr|StrictInt|None=None,
                               offset: MotionOffset=0, limit: MotionPageSize=12)->dict[str,Any]:
        """Inspect typed motion tracks, control settings, sampled signal bounds or declared cues, with paged results."""
        return native_call(inspect_motion, source_location(document), section=section, kind=kind,
                           target=target, offset=offset, limit=limit)

    @m.tool(structured_output=True)
    async def diagram_evaluate_motion(document: dict|StrictStr, time: MotionNumber,
                                      parameters: dict[StrictStr,MotionNumber]|None=None,
                                      signals: dict[StrictStr,MotionNumber]|None=None,
                                      section: Literal['changes','events']='changes',
                                      kind: Literal['node','edge']|None=None, target: StrictStr|StrictInt|None=None,
                                      offset: MotionOffset=0, limit: MotionPageSize=12,
                                      output: StrictStr|None=None)->dict[str,Any]:
        """Sample an exact native reference time. Page changed values or reached cues, or save a complete JSON receipt."""
        result = await to_thread(native_call, evaluate_motion, source_location(document), time,
                                parameters=parameters, signals=signals, section=section, kind=kind,
                                target=target, offset=offset, limit=limit, output=source_location(output))
        return result if output is None else {**result, 'output': output}

    @m.tool(structured_output=True)
    def diagram_source_index(document: dict|str, output: str|None=None)->dict[str,Any]:
        """Read source evidence from a native diagram or workspace file. Optionally save the index as JSON."""
        index = native_call(de.SourceIndex, source_location(document))
        if output is None:
            return index
        _write_receipt(source_location(output), index)
        return {'output':output,'entities':len(index['entities']),'relationships':len(index['relationships'])}

    @m.tool(structured_output=True)
    def diagram_decompose_source(document: dict|str, options: SourceOptionsInput|None=None,
                                 output: str|None=None)->dict[str,Any]:
        """Plan a native hierarchy. Optionally save it as workspace JSON and return its root and status."""
        settings = params('SourceDecompositionParams', options) if options is not None else de.SourceDecompositionParams()
        plan = native_call(de.DecomposeSource, source_location(document), settings)
        if output is None:
            return plan
        _write_receipt(source_location(output), plan)
        return {'output':output,'status':plan['status'],'component':plan['root']['id']}

    @m.tool(structured_output=True)
    def diagram_source_workspace(document: dict|str, plan: dict|str, component: str|None=None,
                                 output: str|None=None)->dict[str,Any]:
        """Extract boundary evidence and a local native diagram, optionally saving the diagram to a workspace file."""
        scope = native_call(de.SourceWorkspace, source_location(document), source_plan(plan), component)
        if output is None:
            return scope
        native_call(de.Save, scope['document'], source_location(output))
        return {**scope,'document':output}

    @m.tool(structured_output=True)
    def diagram_compose_source_publication(document: dict|str, plan: dict|str, frame: FrameInput|None=None,
                                            previous: dict|str|None=None,
                                            workspaces: list[SourceWorkspaceInput]|None=None,
                                            output: str|None=None)->dict[str,Any]:
        """Assemble linked native pages from a plan, optionally saving the book to a workspace file."""
        reviewed = [{**value.model_dump(), 'document':native_call(de.Open, source_location(value.document))}
                    for value in workspaces or ()]
        book = native_call(de.ComposeSourcePublication, source_location(document), source_plan(plan),
                           publication_frame(frame), previous=source_location(previous), workspaces=reviewed)
        if output is None:
            return book
        native_call(de.Save, book, source_location(output))
        return {'output':output,'pages':len(book['pages'])}

    @m.tool(structured_output=True)
    async def diagram_select_source_publication(document: dict|str, frame: FrameInput|None=None,
                                                options: SourceDeliveryInput|None=None,
                                                previous: dict|str|None=None,
                                                reviewed: dict|str|None=None,
                                                decisions: dict|list[dict]|str|None=None,
                                                channel: Literal['chrome','msedge']|None=None,
                                                evidence: str|None=None, output: str|None=None,
                                                review_output: str|None=None,
                                                timeout: bounded_number(0,120)=120)->dict[str,Any]:
        """Compare rendered publications. Save the book and full review to new files for a concise response."""
        destination, review_path = native_call(_delivery_paths, source_location(output), source_location(review_output))
        settings = de.SourceDeliveryParams() if options is None else params('SourceDeliveryParams', options)
        selected = await to_thread(native_call, de.SelectSourcePublication, source_location(document),
                                   publication_frame(frame), settings,
                                   source_location(previous), reviewed=source_location(reviewed),
                                   decisions=decision_input(decisions), channel=channel,
                                   evidence=source_location(evidence), timeout=timeout)
        if destination is None:
            return selected
        native_call(_save_selected_publication, destination, selected['publication'],
                    review_path=review_path, review=selected['review'])
        return _delivery_response(selected, output, review_output)

    def decision_input(value):
        return native_call(de._read_native, source_location(value)) if isinstance(value,str) else value

    @m.tool(structured_output=True)
    async def diagram_publish_source(source: str, output: str, source_kind: SourceKind='auto',
                                     selection: list[StrictStr]|None=None, previous: str|None=None,
                                     reviewed: str|None=None, decisions: dict|list[dict]|str|None=None,
                                     frame: FrameInput|None=None, options: SourceDeliveryInput|None=None,
                                     powerpoint: StrictBool=False, vector: StrictBool=False, code: StrictBool=False,
                                     evidence: StrictBool=False, channel: Literal['chrome','msedge']|None=None,
                                     timeout: bounded_number(0,120)=120)->dict[str,Any]:
        """Import one local technical source, review actual renders and save a linked editable publication.

        With a previous book, open refreshReview to inspect the ready edition's changes.
        A conflict writes review.html and supported choices. Pass the workspace-relative
        choice file as decisions and a fresh output directory to continue.
        """
        result = await to_thread(native_call, de.PublishSource, source_location(source), source_location(output),
                                 publication_frame(frame), params('SourceDeliveryParams', options),
                                 source_kind=source_kind, selection=selection, previous=source_location(previous),
                                 reviewed=source_location(reviewed), decisions=decision_input(decisions),
                                 powerpoint=powerpoint, vector=vector, code=code, evidence=evidence,
                                 channel=channel, timeout=timeout)
        return {**result, 'output':output}

    @m.tool(structured_output=True)
    def diagram_refresh_publication(previous: dict|str, incoming: dict|str, reviewed: dict|str|None=None,
                                    frame: FrameInput|None=None,
                                    decisions: dict|list[dict]|StrictStr|None=None)->dict[str,Any]:
        """Review a source revision with a native decision list, a bound choice object or a workspace choice file."""
        return native_call(de.RefreshPublication, source_location(previous), source_location(incoming),
                           reviewed=source_location(reviewed),
                           PublicationParams=publication_frame(frame),decisions=decision_input(decisions))

    @m.tool(structured_output=True)
    def diagram_export_publication_review(previous: dict|str, proposal: PublicationReviewInput, path: str)->dict[str,Any]:
        """Export a standalone reader showing a publication refresh proposal or its unresolved conflicts."""
        if (proposal.status == 'ready') != (proposal.publication is not None):
            raise ToolError('DIAGRAMENGINE: A ready review requires a detached native publication value')
        native_call(de.ExportPublicationReview, source_location(previous), proposal.model_dump(exclude_unset=True),
                    workspace_path(root, path))
        return {'path':path,'exported':True}

    @m.tool(structured_output=True)
    def diagram_group(document: dict, ids: list[str|StrictInt], id: str|StrictInt,
                      label: str="Group")->dict[str,Any]:
        """Group selected native nodes with a new typed group identity and preserve their existing positions."""
        return native_call(de.Group,document,ids,id,label)

    @m.tool(structured_output=True)
    def diagram_ungroup(document: dict, ids: list[str|StrictInt])->dict[str,Any]:
        """Remove selected group frames. Preserve children and refuse attached group connections."""
        return native_call(de.Ungroup,document,ids)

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
    def diagram_arrange_for_frame(document: dict, width: StrictFloat|StrictInt=1080, height: StrictFloat|StrictInt=608,
                                  reflow: StrictBool=False, minimum_font_size: StrictFloat|StrictInt=0)->dict[str,Any]:
        """Propose fitting a presentation frame. Only explicit reflow may replace authored paths or move group contents."""
        return native_call(de.ArrangeForFrame,document,width,height,reflow=reflow,minimum_font_size=minimum_font_size)

    @m.tool(structured_output=True)
    def diagram_fit_labels(document: dict, ids: list[str|StrictInt]|None=None)->dict[str,Any]:
        """Fit native labels on a detached proposal. Typed IDs are retained and text should be checked by rendering again."""
        return native_call(de.FitLabels,document,ids)

    @m.tool(structured_output=True)
    def diagram_fit_containers(document: dict, ids: list[str|StrictInt]|None=None)->dict[str,Any]:
        """Fit native group bounds around their children using the Studio operation. Verify derived routes in a preview."""
        return native_call(de.FitContainers,document,ids)

    @m.tool(structured_output=True)
    def diagram_review_routes(document: dict)->dict[str,Any]:
        """Inspect the native orthogonal paths, crossings, overlaps and estimated caption conflicts."""
        return native_call(de.ReviewRoutes,document)

    @m.tool(structured_output=True)
    def diagram_separate_captions(document: dict, ids: list[str|StrictInt]|None=None, attach_to_route: bool=False)->dict[str,Any]:
        """Propose targeted caption offsets. Opt in to improve association with existing orthogonal paths."""
        return native_call(de.SeparateCaptions,document,ids,attach_to_route=attach_to_route)

    @m.tool(structured_output=True)
    def diagram_separate_channels(document: dict, ids: list[str|StrictInt])->dict[str,Any]:
        """Propose separated automatic orthogonal attachments on explicitly selected edges. Report guarded route metrics."""
        return native_call(de.SeparateChannels,document,ids)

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
    def diagram_code(document: dict|str,language: Literal['python','r']='python',
                     mode: Literal['concise','complete']='concise',output: str|None=None)->dict[str,Any]:
        """Generate exact public reconstruction code. Supply output to save code without inlining it."""
        code = native_call(de.Code,source_location(document),language,mode)
        if output is None:
            return {'language':language,'code':code}
        try:
            with source_location(output).open('x',encoding='utf-8',newline='\n') as file:
                file.write(code)
        except OSError as error:
            raise ToolError('DIAGRAMENGINE: Choose a new code file under an existing workspace directory') from error
        return {'language':language,'output':output}

    @m.tool(structured_output=True)
    def diagram_save(document: dict,path: str)->dict[str,Any]:
        """Save validated native JSON to an explicit relative workspace file."""
        target=workspace_path(root,path);native_call(de.Save,document,target)
        return {'path':path,'saved':True}

    @m.tool(structured_output=True)
    def diagram_open(path: str)->dict[str,Any]:
        """Open a saved native document from a relative workspace path."""
        return native_call(de.Open,workspace_path(root,path))

    def preview_response(report, destination, include_png):
        content=[TextContent(type='text',text=json.dumps(report,ensure_ascii=False,allow_nan=False))]
        if include_png:
            limit=2*1024*1024
            artifact=report['artifacts']['png']
            with (destination/artifact['path']).open('rb') as preview:
                image=preview.read(limit+1)
            if len(image)>limit:
                content.append(TextContent(type='text',text=f"Open the saved {artifact['path']} in the workspace. It exceeds the 2 MiB response limit."))
            elif sha256(image).hexdigest()!=artifact['sha256']:
                raise ToolError('DIAGRAMENGINE: Saved preview changed before it could be returned')
            else:
                content.append(ImageContent(type='image',mime_type='image/png',data=b64encode(image).decode('ascii')))
        return CallToolResult(content=content,structured_content=report)

    @m.tool(structured_output=True)
    async def diagram_render_preview(document: dict|str, output: str, width: StrictInt=1440, height: StrictInt=900,
                                     minimum_label_size: StrictFloat|StrictInt=12,
                                     channel: Literal['chrome','msedge']|None=None,
                                     pdf: StrictBool=False, include_png: StrictBool=False
                                     )->Annotated[CallToolResult, dict[str,Any]]:
        """Write fitted artwork and findings. Request include_png to receive the actual image in the MCP response."""
        destination=native_call(workspace_path,root,output)
        report=await to_thread(native_call,de.RenderPreview,source_location(document),destination,width=width,height=height,
                               minimum_label_size=minimum_label_size,channel=channel,pdf=pdf)
        return preview_response(report,destination,include_png)

    @m.tool(structured_output=True)
    async def diagram_compare_previews(candidates: Annotated[dict[StrictStr,dict],Field(min_length=1,max_length=4)],
                                        output: str, width: StrictInt=1440, height: StrictInt=900,
                                        minimum_label_size: StrictFloat|StrictInt=12,
                                        channel: Literal['chrome','msedge']|None=None,
                                        include_png: StrictBool=False, reference: str|None=None
                                        )->Annotated[CallToolResult, dict[str,Any]]:
        """Compare actual equal-frame renders of named native candidates. Return their contact sheet on request."""
        destination=native_call(workspace_path,root,output)
        original=None if reference is None else native_call(workspace_path,root,reference)
        report=await to_thread(native_call,de.ComparePreviews,candidates,destination,width=width,height=height,
                               minimum_label_size=minimum_label_size,channel=channel,reference=original)
        return preview_response(report,destination,include_png)

    @m.tool(structured_output=True)
    async def diagram_explore_layouts(document: dict, output: str, width: StrictInt=1440, height: StrictInt=900,
                                      minimum_label_size: StrictFloat|StrictInt=12, reflow: StrictBool=False,
                                      channel: Literal['chrome','msedge']|None=None, include_png: StrictBool=False,
                                      polish: StrictBool=False
                                      )->Annotated[CallToolResult, dict[str,Any]]:
        """Render detached layout options. Opt into polish to test targeted text and caption repairs."""
        destination=native_call(workspace_path,root,output)
        report=await to_thread(native_call,de.ExploreLayouts,document,destination,width=width,height=height,
                               minimum_label_size=minimum_label_size,reflow=reflow,polish=polish,channel=channel)
        return preview_response(report,destination,include_png)

    @m.tool(structured_output=True)
    async def diagram_inspect_preview(review: str, candidate: str|None=None, reference: StrictBool=False,
                                       region: Annotated[list[StrictInt],Field(min_length=4,max_length=4)]|None=None
                                       )->Annotated[CallToolResult,dict[str,Any]]:
        """Read the actual saved render or a pixel-exact [x,y,width,height] region without a browser."""
        path=native_call(workspace_path,root,review)
        inspected=await to_thread(native_call,de.InspectPreview,path,candidate=candidate,reference=reference,region=region)
        image=inspected.pop('png')
        inspected['image']['inline']=len(image)<=2*1024*1024
        content=[TextContent(type='text',text=json.dumps(inspected,ensure_ascii=False,allow_nan=False))]
        if inspected['image']['inline']:
            content.append(ImageContent(type='image',mime_type='image/png',data=b64encode(image).decode('ascii')))
        else:
            content.append(TextContent(type='text',text='This image exceeds 2 MiB. Request a region to read exact pixels.'))
        return CallToolResult(content=content,structured_content=inspected)

    @m.tool(structured_output=True)
    async def diagram_export_reviewed(document: dict|str, review: str, output: str,
                                      expected_png_sha256: str, candidate: str|None=None,
                                      formats: list[Literal['html','pptx','r','python']]|None=None)->dict[str,Any]:
        """Export only a verified native revision and its inspected full PNG into a new workspace directory."""
        source=native_call(workspace_path,root,review)
        destination=native_call(workspace_path,root,output)
        options={} if formats is None else {'formats':formats}
        return await to_thread(native_call,de.ExportReviewedDiagram,source_location(document),source,destination,
                               expected_png_sha256=expected_png_sha256,candidate=candidate,**options)

    @m.tool(structured_output=True)
    def diagram_validate_bpmn(document: dict)->dict[str,Any]:
        """Check the supported BPMN structure without executing or editing it."""
        from . import ValidateBpmn
        return ValidateBpmn(document)

    @m.tool(structured_output=True)
    def diagram_trace_bpmn(document: dict, start: str|None=None, decisions: list[DecisionInput]|None=None,
                           task_times: list[TimingInput]|None=None, max_events: StrictInt=2000,
                           include_path: StrictBool=False)->dict[str,Any]:
        """Trace explicit choices and task times on a logical clock. Never run tasks, evaluate conditions or edit the diagram."""
        return native_call(de.TraceBpmn, document, start=start, max_events=max_events, include_path=include_path,
                           decisions=[params('BpmnDecision', item) for item in decisions or ()],
                           task_times=[params('BpmnTaskTime', item) for item in task_times or ()])

    @m.tool(structured_output=True)
    def diagram_import(path: str,format: Literal['mermaid','dot','drawio','vsdx','bpmn'],preserve: bool=True,page: str|None=None)->dict[str,Any]:
        """Import supported external syntax; stale exact-native companions refuse unless preserve=False explicitly requests structural import."""
        return native_call(de.Import,workspace_path(root,path),format,preserve,page=page)

    @m.tool(structured_output=True)
    def diagram_import_python_source(source_root: str, files: list[str]|None=None,
                                     id: str|StrictInt='python-source-imports', title: str='Python module imports')->dict[str,Any]:
        """Read literal imports beneath one local Python source root. Return a native module graph with exact source evidence."""
        source=native_call(workspace_path,root,source_root,allow_root=True)
        return native_call(de.ImportPythonSource,source,files,id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_import_javascript_source(source_root: str, files: list[str]|None=None,
                                         resolution: Literal["explicit","typescript"]="explicit",
                                         id: str|StrictInt="javascript-source-imports",
                                         title: str="JavaScript and TypeScript declarations")->dict[str,Any]:
        """Read static local import and re-export declarations, keeping unlinked evidence and exact byte ranges."""
        source=native_call(workspace_path,root,source_root,allow_root=True)
        return native_call(de.ImportJavaScriptSource,source,files,resolution=resolution,id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_import_python_project(path: str, view: PythonProjectView='all',
                                      id: str|StrictInt|None=None,
                                      title: str|None=None)->dict[str,Any]:
        """Read literal Python project requirements, groups, and entry points from local TOML."""
        return native_call(de.ImportPythonProject,native_call(workspace_path,root,path),view=view,id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_import_r_package_source(
        source_root: str, files: Annotated[list[StrictStr],Field(min_length=1,max_length=128)]|None=None,
        fields: Annotated[list[RDependencyField],Field(min_length=1,max_length=5)]|None=None,
        include_uninspected: StrictBool=True, id: str|StrictInt='r-package-declarations',
        title: str='R package dependencies',
    )->dict[str,Any]:
        """Read literal local R DESCRIPTION dependency categories, constraints and source locations."""
        source=native_call(workspace_path,root,source_root,allow_root=True)
        return native_call(de.ImportRPackageSource,source,files,fields=fields,include_uninspected=include_uninspected,
                           id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_import_pdf_navigation(
        path: str, mode: Literal['outline','links']='outline',
        pages: Annotated[list[StrictInt],Field(min_length=1,max_length=64)]|None=None,
        id: str|StrictInt='pdf-navigation', title: str|None=None,
    )->dict[str,Any]:
        """Map authored PDF bookmarks or local page links. Page scope uses one-based physical order."""
        return native_call(de.ImportPDFNavigation,native_call(workspace_path,root,path),mode=mode,pages=pages,id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_import_openapi(path: str, operations: Annotated[list[StrictStr],Field(min_length=1,max_length=64)],
                               id: str|StrictInt='openapi-contract', title: str|None=None,
                               include_inline: StrictBool=False, include_parameters: StrictBool=False)->dict[str,Any]:
        """Create native local OpenAPI body contracts, with optional inline media and request parameters."""
        return native_call(de.ImportOpenAPI,native_call(workspace_path,root,path),operations,id=id,title=title,
                           include_inline=include_inline,include_parameters=include_parameters)

    @m.tool(structured_output=True)
    def diagram_import_sqlite_schema(path: str, tables: Annotated[list[StrictStr],Field(min_length=1,max_length=64)]|None=None,
                                     id: str|StrictInt='sqlite-schema', title: str|None=None)->dict[str,Any]:
        """Read declared tables and foreign keys from a prepared local SQLite backup."""
        return native_call(de.ImportSQLiteSchema,native_call(workspace_path,root,path),tables,id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_import_compose(path: str, services: Annotated[list[StrictStr],Field(min_length=1,max_length=128)]|None=None,
                               id: str|StrictInt='compose-services', title: str|None=None)->dict[str,Any]:
        """Read literal Compose service references and source locations from a local file."""
        return native_call(de.ImportCompose,native_call(workspace_path,root,path),services,id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_import_kubernetes(path: str, namespaces: Annotated[list[StrictStr],Field(min_length=1,max_length=64)]|None=None,
                                  id: str|StrictInt='kubernetes-manifests', title: str|None=None)->dict[str,Any]:
        """Read declared resources, selectors and relationships from prepared local Kubernetes manifests."""
        return native_call(de.ImportKubernetes,native_call(workspace_path,root,path),namespaces,id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_import_github_workflow(path: str, jobs: Annotated[list[StrictStr],Field(min_length=1,max_length=256)]|None=None,
                                      id: str|StrictInt|None=None, title: str|None=None,
                                      output: str|None=None)->dict[str,Any]:
        """Read a local Actions workflow with its prerequisites. Set output for a compact native handoff."""
        source = native_call(workspace_path, root, path)
        document = native_call(de.ImportGitHubWorkflow, source, jobs, id=id, title=title)
        if output is None:
            return document
        target = native_call(workspace_path, root, output)
        return native_call(_save_workflow_import, document, source, target, output)

    @m.tool(structured_output=True)
    def diagram_import_npm_lock(path: str, package_paths: Annotated[list[StrictStr],Field(min_length=1,max_length=256)]|None=None,
                                id: str|StrictInt='npm-lock-dependencies', title: str|None=None,
                                include_optional: StrictBool=True, include_dev: StrictBool=False)->dict[str,Any]:
        """Read declared npm v2/v3 relationships from a local file, with exact slots and review observations."""
        return native_call(de.ImportNpmLock,native_call(workspace_path,root,path),package_paths,id=id,title=title,
                           include_optional=include_optional,include_dev=include_dev)

    @m.tool(structured_output=True)
    def diagram_import_go_module(path: str, members: Annotated[list[StrictStr],Field(min_length=1,max_length=64)]|None=None,
                                 include_indirect: StrictBool=True, id: str|StrictInt='go-module-dependencies',
                                 title: str|None=None)->dict[str,Any]:
        """Read local Go manifest declarations and selected workspace members with source evidence."""
        return native_call(de.ImportGoModule,native_call(workspace_path,root,path),members=members,
                           include_indirect=include_indirect,id=id,title=title)

    @m.tool(structured_output=True)
    def diagram_reconstruct_raster(path: str, mode: Literal['faithful','redesign']='faithful',
                                   normalize_lighting: bool=False)->dict[str,Any]:
        """Recover supported raster geometry. Normalize lighting for dark ink photographed on paper or a whiteboard."""
        return native_call(de.ReconstructRaster,native_call(workspace_path,root,path),mode=mode,
                           normalize_lighting=normalize_lighting)

    @m.tool(structured_output=True)
    def diagram_export(document: dict|str,path: str,format: Literal['html','pptx','json','python','r','mermaid','dot','drawio','bpmn'],mode: Literal['author','reader']='author')->dict[str,Any]:
        """Export native editable or presentation artifacts. SVG/PNG require the actual browser renderer; no simulated export."""
        source = source_location(document)
        destination = workspace_path(root,path)
        outputs = [destination]
        if format == 'pptx':
            for suffix in ('.diagram.json', '.slides.json'):
                sidecar = destination.with_suffix(suffix)
                outputs.append(native_call(workspace_path, root, sidecar.relative_to(root).as_posix()))
        if isinstance(source, Path):
            for output in outputs:
                if output == source or (output.exists() and source.exists() and output.samefile(source)):
                    raise ToolError('DIAGRAMENGINE: Use a separate export path so the native input stays intact')
        native_call(de.Export,source,destination,format,mode)
        return {'path':path,'format':format,'exported':True}

    from ._scene3d_agent import create_scene3d, edit_scene3d, scene3d_tool_models
    scene_models = scene3d_tool_models()
    SceneMeta = scene_models['meta']
    SceneMetaPatch = scene_models['meta_patch']
    SceneMaterial = scene_models['material']
    SceneAssembly = scene_models['assembly']
    ScenePart = scene_models['part']
    SceneCamera = scene_models['camera']
    SceneKinematics = scene_models['kinematics']
    SceneView = scene_models['view']
    SceneCounterparts = scene_models['counterpart_map']
    SceneFloor = scene_models['floor']

    def scene_dump(value):
        return value.model_dump(mode='python', by_alias=True, exclude_none=True)

    def scene_record(value):
        opened = native_call(de.Open, source_location(value))
        if type(opened) is not dict or opened.get('format') != 'DiagramEngineScene3D':
            raise ToolError('DIAGRAMENGINE: scene3d tools accept a DiagramEngineScene3D record')
        return opened

    def scene_file(scene, path):
        source = source_location(scene)
        destination = native_call(workspace_path, root, path)
        if isinstance(source, Path) and (destination == source or (destination.exists() and source.exists() and destination.samefile(source))):
            raise ToolError('DIAGRAMENGINE: Use a separate export path so the scene input stays intact')
        if not destination.parent.is_dir():
            raise ToolError('DIAGRAMENGINE: Choose a file in an existing workspace directory')
        return scene_record(scene), destination

    @m.tool(structured_output=True)
    def scene3d_create(meta: SceneMeta, materials: dict[StrictStr, SceneMaterial], assemblies: list[SceneAssembly],
                       parts: list[ScenePart], cameras: dict[StrictStr, SceneCamera],
                       kinematics: SceneKinematics | None = None, views2d: list[SceneView] | None = None,
                       counterpart_map: SceneCounterparts | None = None, floor: SceneFloor | None = None)->dict[str, Any]:
        """Build a DiagramEngineScene3D value with the public constructors. The server does not keep it."""
        scene = native_call(
            create_scene3d, scene_dump(meta),
            {key: scene_dump(item) for key, item in materials.items()},
            [scene_dump(item) for item in assemblies], [scene_dump(item) for item in parts],
            {key: scene_dump(item) for key, item in cameras.items()},
            None if kinematics is None else scene_dump(kinematics),
            None if views2d is None else [scene_dump(item) for item in views2d],
            None if counterpart_map is None else scene_dump(counterpart_map),
            None if floor is None else scene_dump(floor))
        return {'scene': scene, 'validation': de.ValidateScene3D(scene)}

    @m.tool(structured_output=True)
    def scene3d_edit(scene: dict | StrictStr, meta: SceneMetaPatch | None = None,
                     materials: dict[StrictStr, SceneMaterial] | None = None, remove_materials: list[StrictStr] | None = None,
                     assemblies: list[SceneAssembly] | None = None, remove_assemblies: list[StrictStr] | None = None,
                     parts: list[ScenePart] | None = None, remove_parts: list[StrictStr] | None = None,
                     cameras: dict[StrictStr, SceneCamera] | None = None, remove_cameras: list[StrictStr] | None = None,
                     kinematics: SceneKinematics | None = None, clear_kinematics: StrictBool = False,
                     views2d: list[SceneView] | None = None, remove_views: list[StrictStr] | None = None,
                     floor: SceneFloor | None = None, clear_floor: StrictBool = False,
                     counterpart_map: SceneCounterparts | None = None, clear_counterpart_map: StrictBool = False)->dict[str, Any]:
        """Return a new Scene3D value. Omitted arguments stay, and nothing is stored on the server."""
        changes = {}
        if meta is not None:
            changes['meta'] = {name: getattr(meta, name) for name in meta.model_fields_set}
        if materials is not None:
            changes['materials'] = {key: scene_dump(item) for key, item in materials.items()}
        if remove_materials is not None:
            changes['remove_materials'] = remove_materials
        if assemblies is not None:
            changes['assemblies'] = [scene_dump(item) for item in assemblies]
        if remove_assemblies is not None:
            changes['remove_assemblies'] = remove_assemblies
        if parts is not None:
            changes['parts'] = [scene_dump(item) for item in parts]
        if remove_parts is not None:
            changes['remove_parts'] = remove_parts
        if cameras is not None:
            changes['cameras'] = {key: scene_dump(item) for key, item in cameras.items()}
        if remove_cameras is not None:
            changes['remove_cameras'] = remove_cameras
        if kinematics is not None:
            changes['kinematics'] = scene_dump(kinematics)
        if clear_kinematics:
            changes['clear_kinematics'] = True
        if views2d is not None:
            changes['views2d'] = [scene_dump(item) for item in views2d]
        if remove_views is not None:
            changes['remove_views'] = remove_views
        if floor is not None:
            changes['floor'] = scene_dump(floor)
        if clear_floor:
            changes['clear_floor'] = True
        if counterpart_map is not None:
            changes['counterpart_map'] = scene_dump(counterpart_map)
        if clear_counterpart_map:
            changes['clear_counterpart_map'] = True
        updated = native_call(edit_scene3d, scene_record(scene), changes)
        return {'scene': updated, 'validation': de.ValidateScene3D(updated)}

    @m.tool(structured_output=True)
    def scene3d_inspect(scene: dict | StrictStr, language: Literal['python', 'r'] = 'python',
                        mode: Literal['concise', 'complete'] = 'concise')->dict[str, Any]:
        """Validate a Scene3D value and return its inventory. Code() is included when the constructors can express it."""
        opened = scene_record(scene)
        code = None
        code_error = None
        try:
            code = de.Code(opened, language, mode)
        except ValueError as error:
            text = str(error)
            if not text.startswith('DIAGRAMENGINE:'):
                raise
            code_error = text
        def rows(key):
            value = opened.get(key)
            return value if isinstance(value, list) else []
        kinematics = opened.get('kinematics') if isinstance(opened.get('kinematics'), dict) else {}
        joints = kinematics.get('joints') if isinstance(kinematics.get('joints'), list) else []
        cameras = opened.get('cameras') if isinstance(opened.get('cameras'), dict) else {}
        return {
            'meta': opened.get('meta') if isinstance(opened.get('meta'), dict) else None,
            'validation': de.ValidateScene3D(opened),
            'assemblies': [{'id': item.get('id'), 'label': item.get('label'), 'parent': item.get('parent')}
                           for item in rows('assemblies') if isinstance(item, dict)],
            'parts': [{'id': item.get('id'), 'label': item.get('label'), 'parent': item.get('parent'),
                       'material': item.get('material'),
                       'geometry': [row.get('type') for row in item.get('geometry') if isinstance(row, dict)]
                       if isinstance(item.get('geometry'), list) else []}
                      for item in rows('parts') if isinstance(item, dict)],
            'cameras': list(cameras),
            'views2d': [{'id': item.get('id'), 'title': item.get('title'),
                         'elements': len(item.get('elements')) if isinstance(item.get('elements'), list) else 0}
                        for item in rows('views2d') if isinstance(item, dict)],
            'joints': [{'type': item.get('type'), 'id': item.get('id')} for item in joints if isinstance(item, dict)],
            'code': code, 'code_error': code_error,
        }

    @m.tool(structured_output=True)
    def scene3d_render(scene: dict | StrictStr, path: str)->dict[str, Any]:
        """Write the WebGL2 HTML view through Export. Render() does not embed a Scene3D record and is not called."""
        opened, destination = scene_file(scene, path)
        native_call(de.Export, opened, destination, 'html')
        return {'path': path, 'format': 'html', 'bytes': destination.stat().st_size}

    @m.tool(structured_output=True)
    def scene3d_export(scene: dict | StrictStr, path: str, format: Literal['html', 'svg', 'pdf', 'pptx', 'json'])->dict[str, Any]:
        """Export a Scene3D value through Export. svg, pdf and pptx are the 2D sheets. json is the canonical record."""
        opened, destination = scene_file(scene, path)
        native_call(de.Export, opened, destination, format)
        return {'path': path, 'format': format, 'bytes': destination.stat().st_size}

    @m.tool(structured_output=True)
    def scene3d_import(path: str, format: Literal['gltf', 'glb', 'step'] | None = None,
                       scale: StrictFloat | StrictInt = 1,
                       buffers: dict[StrictStr, StrictStr] | None = None)->dict[str, Any]:
        """Import a glTF, GLB, or tessellated STEP mesh from the workspace. The server does not keep it."""
        source = native_call(workspace_path, root, path)
        buffer_files = None
        if buffers is not None:
            buffer_files = {uri: str(native_call(workspace_path, root, item)) for uri, item in buffers.items()}
        imported = native_call(de.ImportScene3DMesh, str(source), format, scale, buffer_files)
        mesh = imported.mesh
        stored = de.Scene3DMesh(path, mesh.format, list(mesh.bounds_min), list(mesh.bounds_max), geometry=mesh.geometry)
        return {
            'mesh': stored.record(),
            'triangles': imported.triangles,
            'unsupported': list(imported.unsupported),
            'source_unit': imported.source_unit,
            'unit_basis': imported.unit_basis,
            'scale': imported.scale,
        }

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
