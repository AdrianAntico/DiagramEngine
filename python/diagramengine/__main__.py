"""Explicit workspace CLI and optional official MCP stdio adapter."""
import argparse,json,sys
from pathlib import Path
from typing import get_args
from . import (Open,Inspect,Arrange,LayoutParams,Import,Export,Code,RenderPreview,ComparePreviews,ExploreLayouts,
               InspectPreview,ExportReviewedDiagram,FitLabels,
               ImportOpenAPI,ImportPDFNavigation,ImportPythonSource,ImportJavaScriptSource,ImportPythonProject,ImportRPackageSource,ImportSQLiteSchema,ImportCompose,ImportKubernetes,ImportNpmLock,ImportGoModule,ReconstructRaster,ReviewRoutes,
               SeparateCaptions,SeparateChannels,DependencyView,
               ComposeSourcePublication,DecomposeSource,PublicationEditorialParams,PublicationParams,
               PublishSource,SelectSourcePublication,SourceDeliveryParams,
               SourceDecompositionParams,SourceIndex,SourceWorkspace,_read_native)
from .agent import workspace_path
from .r_package_source import RDependencyField
from .python_project_source import PythonProjectView
from .source_hierarchy import SourceStrategy, _write_receipt
from .source_workflow import SourceKind
from ._motion_host import evaluate_motion, inspect_motion
from .github_actions_source import ImportGitHubWorkflow, _save_workflow_import
from ._source_delivery_bridge import _delivery_paths, _delivery_response, _save_selected_publication


def _source_publication_options(args):
    settings = {name: getattr(args, name) for name in ('width', 'height', 'minimum_label', 'max_pages')
                if getattr(args, name) is not None}
    if args.editorial is not None or args.context is not None:
        settings['editorial'] = PublicationEditorialParams(args.editorial or 'banner', args.context)
    return PublicationParams(**settings) if settings else None


def main():
    p=argparse.ArgumentParser(prog='python -m diagramengine');p.add_argument('--workspace',required=True,type=Path)
    commands=p.add_subparsers(dest='command',required=True)
    commands.add_parser('mcp',help='Run the optional official MCP stdio adapter')
    for name in ['inspect','validate','code']:
        c=commands.add_parser(name);c.add_argument('input')
        if name=='code':c.add_argument('--language',choices=['r','python'],default='python');c.add_argument('--mode',choices=['concise','complete'],default='concise')
    for name in ['arrange','import','export']:
        c=commands.add_parser(name);c.add_argument('input');c.add_argument('output')
        if name=='arrange':c.add_argument('--algorithm',choices=['dagre','grid','elk-layered','elk-radial'],default='elk-layered');c.add_argument('--direction',choices=['LR','RL','TB','BT'],default='LR')
        else:c.add_argument('--format',required=True)
        if name=='import':c.add_argument('--page',help='Select one named VSDX page')
    motion_info=commands.add_parser('inspect-motion',help='Read paged metadata from a native motion timeline')
    motion_info.add_argument('--section',choices=['tracks','parameters','signals','events'],default='tracks')
    motion=commands.add_parser('evaluate-motion',help='Sample an exact native reference time')
    motion.add_argument('--time',type=float,required=True,help='Authored reference time in seconds')
    motion.add_argument('--parameters',type=json.loads,help='JSON object of named control values')
    motion.add_argument('--signals',type=json.loads,help='JSON object of named prepared signal overrides')
    motion.add_argument('--section',choices=['changes','events'],default='changes')
    motion.add_argument('--output',help='New workspace JSON file for the complete sample, with a compact stdout receipt')
    for parser in (motion_info,motion):
        parser.add_argument('input')
        parser.add_argument('--kind',choices=['node','edge'])
        parser.add_argument('--target',type=json.loads,help='Original JSON integer or quoted string identity, with --kind')
        parser.add_argument('--offset',type=int,default=0)
        parser.add_argument('--limit',type=int,default=12)
    preview=commands.add_parser('preview',help='Write an actual headless SVG, PNG and visual review')
    preview.add_argument('input');preview.add_argument('output',help='New workspace directory')
    preview.add_argument('--width',type=int,default=1440);preview.add_argument('--height',type=int,default=900)
    preview.add_argument('--minimum-label-size',type=float,default=12)
    preview.add_argument('--channel',choices=['chrome','msedge'])
    preview.add_argument('--pdf',action='store_true',help='Also publish a vector PDF page at the chosen frame')
    compare=commands.add_parser('compare-previews',help='Compare two to four named native diagram renders')
    compare.add_argument('output',help='New workspace directory')
    compare.add_argument('--candidate',nargs=2,action='append',required=True,metavar=('NAME','FILE'))
    compare.add_argument('--width',type=int,default=1440);compare.add_argument('--height',type=int,default=900)
    compare.add_argument('--minimum-label-size',type=float,default=12)
    compare.add_argument('--channel',choices=['chrome','msedge'])
    compare.add_argument('--reference',help='Optional local original raster to show beside the candidates')
    explore=commands.add_parser('explore-layouts',help='Generate and compare editable layout proposals in a new directory')
    explore.add_argument('input');explore.add_argument('output')
    explore.add_argument('--width',type=int,default=1440);explore.add_argument('--height',type=int,default=900)
    explore.add_argument('--minimum-label-size',type=float,default=12)
    explore.add_argument('--channel',choices=['chrome','msedge'])
    explore.add_argument('--reflow',action='store_true',help='Also try moving contents, rebuilding routes and an alternate direction')
    explore.add_argument('--polish',action='store_true',help='Render and verify targeted contrast and caption repairs')
    inspect_preview=commands.add_parser('inspect-preview',help='Read a saved fitted render or exact image region')
    inspect_preview.add_argument('review');inspect_preview.add_argument('--candidate')
    inspect_preview.add_argument('--reference',action='store_true')
    inspect_preview.add_argument('--region',nargs=4,type=int,metavar=('X','Y','WIDTH','HEIGHT'))
    inspect_preview.add_argument('--image',help='Optional new path to write the exact PNG or region')
    reviewed=commands.add_parser('export-reviewed',help='Export a native diagram matching its reviewed PNG')
    reviewed.add_argument('input');reviewed.add_argument('review');reviewed.add_argument('output')
    reviewed.add_argument('--png-sha256',required=True);reviewed.add_argument('--candidate')
    reviewed.add_argument('--format',choices=['html','pptx','r','python'],action='append',dest='formats')
    fit=commands.add_parser('fit-labels',help='Fit native label geometry and save a detached proposal')
    fit.add_argument('input');fit.add_argument('output')
    fit.add_argument('--ids',type=json.loads,help='JSON array of typed identities; omit to fit all labels')
    review=commands.add_parser('review-routes',help='Read native routes and estimated caption conflicts')
    review.add_argument('input')
    separate=commands.add_parser('separate-captions',help='Save a detached caption-offset proposal')
    separate.add_argument('input');separate.add_argument('output')
    separate.add_argument('--ids',type=json.loads,help='JSON array of typed connector identities')
    separate.add_argument('--attach-to-route',action='store_true',help='Bring distant orthogonal captions nearer their own route')
    channels=commands.add_parser('separate-channels',help='Save a guarded proposal for selected automatic connectors')
    channels.add_argument('input');channels.add_argument('output')
    channels.add_argument('--ids',required=True,type=json.loads,help='JSON array of typed connector identities')
    python_source=commands.add_parser('import-python-source',help='Recover declared local imports without running code')
    python_source.add_argument('input',help='Directory on the Python import path')
    python_source.add_argument('output');python_source.add_argument('--file',action='append',dest='files')
    python_source.add_argument('--id',default='python-source-imports')
    python_source.add_argument('--title',default='Python module imports')
    javascript_source=commands.add_parser('import-javascript-source', help='Read local import and re-export declarations')
    javascript_source.add_argument('input');javascript_source.add_argument('output')
    javascript_source.add_argument('--file',action='append',dest='files',help='Relative source file (repeatable)')
    javascript_source.add_argument('--resolution',choices=['explicit','typescript'],default='explicit')
    javascript_source.add_argument('--id',default='javascript-source-imports')
    javascript_source.add_argument('--title',default='JavaScript and TypeScript declarations')
    python_project=commands.add_parser('import-python-project',help='Read literal local pyproject.toml declarations')
    python_project.add_argument('input');python_project.add_argument('output')
    python_project.add_argument('--view',choices=get_args(PythonProjectView),default='all')
    python_project.add_argument('--id');python_project.add_argument('--title')
    r_source=commands.add_parser('import-r-package-source',help='Read declared dependencies from local R DESCRIPTION files')
    r_source.add_argument('input');r_source.add_argument('output')
    r_source.add_argument('--file',action='append',dest='files',help='Relative DESCRIPTION path (repeatable)')
    r_source.add_argument('--field',action='append',dest='fields',choices=get_args(RDependencyField))
    r_source.add_argument('--selected-only',action='store_true',help='Hold uninspected targets in metadata')
    r_source.add_argument('--id',default='r-package-declarations')
    r_source.add_argument('--title',default='R package dependencies')
    pdf=commands.add_parser('import-pdf-navigation',help='Map declared bookmarks or internal links from a local PDF')
    pdf.add_argument('input');pdf.add_argument('output')
    pdf.add_argument('--mode',choices=['outline','links'],default='outline')
    pdf.add_argument('--page',action='append',dest='pages',type=int,help='One-based physical page (repeatable)')
    pdf.add_argument('--id',default='pdf-navigation');pdf.add_argument('--title')
    openapi=commands.add_parser('import-openapi',help='Map selected request and response contracts from local OpenAPI JSON')
    openapi.add_argument('input');openapi.add_argument('output')
    openapi.add_argument('--operation',action='append',required=True,dest='operations',help='Exact operationId (repeatable)')
    openapi.add_argument('--id',default='openapi-contract')
    openapi.add_argument('--title')
    openapi.add_argument('--include-inline',action='store_true',help='Add inline request and response payloads')
    openapi.add_argument('--include-parameters',action='store_true',help='Add operation and inherited request parameters')
    sqlite_schema=commands.add_parser('import-sqlite-schema',help='Read declared tables and foreign keys from a prepared SQLite snapshot')
    sqlite_schema.add_argument('input');sqlite_schema.add_argument('output')
    sqlite_schema.add_argument('--table',action='append',dest='tables',help='Select a table by name (repeatable)')
    sqlite_schema.add_argument('--id',default='sqlite-schema')
    sqlite_schema.add_argument('--title')
    compose=commands.add_parser('import-compose',help='Read declared service references from a local Compose file')
    compose.add_argument('input');compose.add_argument('output')
    compose.add_argument('--service',action='append',dest='services',help='Choose a service by name (repeatable)')
    compose.add_argument('--id',default='compose-services');compose.add_argument('--title')
    kubernetes=commands.add_parser('import-kubernetes',help='Read local Kubernetes manifest declarations')
    kubernetes.add_argument('input');kubernetes.add_argument('output')
    kubernetes.add_argument('--namespace',dest='namespaces',action='append',help='Limit to this literal namespace. Repeat to include several.')
    kubernetes.add_argument('--id',default='kubernetes-manifests');kubernetes.add_argument('--title')
    github_workflow=commands.add_parser('import-github-workflow',help='Read local GitHub Actions job prerequisites and reusable calls')
    github_workflow.add_argument('input');github_workflow.add_argument('output')
    github_workflow.add_argument('--job',dest='jobs',action='append',help='Select an exact job with its prerequisites (repeatable)')
    github_workflow.add_argument('--id');github_workflow.add_argument('--title')
    npm=commands.add_parser('import-npm-lock',help='Read declared package relationships from a local npm lockfile')
    npm.add_argument('input');npm.add_argument('output')
    npm.add_argument('--package-path',action='append',dest='packages',help='Exact packages-map location (repeatable)')
    npm.add_argument('--exclude-optional',action='store_true',help='Hold recorded optional declarations for review')
    npm.add_argument('--include-dev',action='store_true',help='Include recorded development dependencies')
    npm.add_argument('--id',default='npm-lock-dependencies');npm.add_argument('--title')
    go_module=commands.add_parser('import-go-module',help='Read observed relationships from a local go.mod or go.work')
    go_module.add_argument('input');go_module.add_argument('output')
    go_module.add_argument('--member',action='append',dest='members',help='Select a declared go.work directory (repeatable)')
    go_module.add_argument('--exclude-indirect',action='store_true',help='Keep indirect declarations in review metadata')
    go_module.add_argument('--id',default='go-module-dependencies');go_module.add_argument('--title')
    raster=commands.add_parser('reconstruct-raster',help='Save a native diagram from a prepared local raster')
    raster.add_argument('input');raster.add_argument('output')
    raster.add_argument('--mode',choices=['faithful','redesign'],default='faithful')
    raster.add_argument('--normalize-lighting',action='store_true',
                        help='Normalize photographed dark ink on light paper or whiteboard')
    view=commands.add_parser('dependency-view',help='Save an editable scope derived from declared dependency links')
    view.add_argument('input');view.add_argument('output');view.add_argument('--id',required=True)
    view.add_argument('--edges',required=True,type=json.loads,help='JSON array of declared edge identities')
    view.add_argument('--targets',required=True,type=json.loads,help='JSON array of chosen target identities')
    view.add_argument('--direction',choices=['prerequisites','dependents','both'],default='prerequisites')
    view.add_argument('--prerequisite-end',choices=['source','target'],default='source')
    view.add_argument('--title')
    source_index=commands.add_parser('source-index',help='Inspect source entities and declared boundaries')
    source_index.add_argument('input')
    decompose=commands.add_parser('decompose-source',help='Save a source-bound recursive partition plan')
    decompose.add_argument('input');decompose.add_argument('output',help='Workspace JSON plan file')
    decompose.add_argument('--strategy',choices=get_args(SourceStrategy),default='adaptive')
    decompose.add_argument('--max-leaf-nodes',type=int,default=24)
    decompose.add_argument('--max-depth',type=int,default=4)
    workspace=commands.add_parser('source-workspace',help='Save one editable component and its boundary evidence')
    workspace.add_argument('input');workspace.add_argument('plan');workspace.add_argument('output')
    workspace.add_argument('--component')
    workspace.add_argument('--receipt',help='Optional receipt JSON for the reviewed native diagram')
    composition=commands.add_parser('compose-source-publication',help='Assemble an editable source publication')
    composition.add_argument('input');composition.add_argument('plan');composition.add_argument('output')
    composition.add_argument('--previous',help='Optional prior native publication')
    composition.add_argument('--review',action='append',nargs=2,metavar=('RECEIPT','EDITED_DIAGRAM'))
    composition.add_argument('--width',type=int);composition.add_argument('--height',type=int)
    composition.add_argument('--minimum-label',type=int);composition.add_argument('--max-pages',type=int)
    composition.add_argument('--editorial',choices=('banner','rail'));composition.add_argument('--context')
    delivery=commands.add_parser('select-source-publication',help='Review rendered source publications and save the selected native book')
    delivery.add_argument('input');delivery.add_argument('output',help='New native publication file')
    delivery.add_argument('--evidence',help='New directory for rendered review artifacts')
    delivery.add_argument('--review-output',help='Save full page receipts to a new file and print a concise result')
    publish=commands.add_parser('publish-source',help='Publish a local technical source as an editable book and linked reader')
    publish.add_argument('input');publish.add_argument('output',help='New workspace directory')
    publish.add_argument('--source-kind',choices=get_args(SourceKind),default='auto')
    publish.add_argument('--select',action='append',help='Exact source name to include. Repeat to include several.')
    publish.add_argument('--powerpoint',action='store_true',help='Export an editable native PowerPoint deck')
    publish.add_argument('--vector',action='store_true',help='Export the linked PDF and editable-vector SVG pages')
    publish.add_argument('--code',action='store_true',help='Export exact reconstruction programs in Python and R')
    publish.add_argument('--evidence',action='store_true',help='Save rendered candidate artwork')
    for parser in (delivery, publish):
        parser.add_argument('--decisions',help='Workspace file of current reconciliation choices')
        parser.add_argument('--previous',help='Preserve compatible review work and the strategy of a prior native book')
        parser.add_argument('--reviewed',help='Edited native source diagram for reconciliation with --previous')
        parser.add_argument('--max-candidates',type=int,default=4)
        parser.add_argument('--refinement-passes',type=int,default=1)
        parser.add_argument('--max-review-pages',type=int,default=200)
        parser.add_argument('--redesign-trials',type=int,default=4,help='Limit structural redesign attempts after rendered review')
        parser.add_argument('--objective',choices=('balanced','briefing','trace','flow'),default='balanced',
                            help='Balance review, favor the opening view, shorten navigation, or explain ordered flow')
        parser.add_argument('--timeout',type=float,default=120)
        parser.add_argument('--channel',choices=['chrome','msedge'])
        parser.add_argument('--width',type=int);parser.add_argument('--height',type=int)
        parser.add_argument('--minimum-label',type=int);parser.add_argument('--max-pages',type=int)
        parser.add_argument('--editorial',choices=('banner','rail'));parser.add_argument('--context')
    args=p.parse_args()
    try:
        if args.command=='mcp':
            from .agent import server
            server(args.workspace).run(transport='stdio');return
        if args.command=='compare-previews':
            names=dict(args.candidate)
            if len(names)!=len(args.candidate):
                raise ValueError('DIAGRAMENGINE: Candidate names must be distinct')
            values={name: Open(workspace_path(args.workspace,path)) for name,path in names.items()}
            result=ComparePreviews(values,workspace_path(args.workspace,args.output),width=args.width,height=args.height,
                                   minimum_label_size=args.minimum_label_size,channel=args.channel,
                                   reference=workspace_path(args.workspace,args.reference) if args.reference is not None else None)
            print(json.dumps(result,ensure_ascii=True,allow_nan=False));return
        if args.command=='inspect-preview':
            result=InspectPreview(workspace_path(args.workspace,args.review),candidate=args.candidate,
                                  reference=args.reference,region=args.region)
            png=result.pop('png')
            if args.image is not None:
                with workspace_path(args.workspace,args.image).open('xb') as file:
                    file.write(png)
            print(json.dumps(result,ensure_ascii=True,allow_nan=False));return
        source=workspace_path(args.workspace,args.input,
                              allow_root=args.command in ('import-python-source','import-javascript-source','import-r-package-source'))
        if args.command=='inspect-motion':
            result=inspect_motion(source,section=args.section,kind=args.kind,target=args.target,
                                  offset=args.offset,limit=args.limit)
        elif args.command=='evaluate-motion':
            destination=None if args.output is None else workspace_path(args.workspace,args.output)
            result=evaluate_motion(source,args.time,parameters=args.parameters,signals=args.signals,
                                   section=args.section,kind=args.kind,target=args.target,offset=args.offset,
                                   limit=args.limit,output=destination)
            if args.output is not None:
                result['output']=args.output
        elif args.command=='publish-source':
            destination=workspace_path(args.workspace,args.output)
            previous=None if args.previous is None else workspace_path(args.workspace,args.previous)
            settings=SourceDeliveryParams(args.max_candidates,args.refinement_passes,args.max_review_pages,args.redesign_trials,
                                          objective=args.objective)
            reviewed=None if args.reviewed is None else workspace_path(args.workspace,args.reviewed)
            decisions=None if args.decisions is None else _read_native(workspace_path(args.workspace,args.decisions))
            result=PublishSource(source,destination,_source_publication_options(args),settings,
                                 source_kind=args.source_kind,selection=args.select,previous=previous,reviewed=reviewed,
                                 decisions=decisions,powerpoint=args.powerpoint,vector=args.vector,code=args.code,evidence=args.evidence,
                                 channel=args.channel,timeout=args.timeout)
            print(json.dumps({**result,'output':args.output},ensure_ascii=True,allow_nan=False))
            if result['status']=='conflict':raise SystemExit(2)
            return
        elif args.command=='import':
            value=Import(source,args.format,page=args.page);Export(value,workspace_path(args.workspace,args.output),'json');result={'imported':True,'output':args.output}
        elif args.command=='import-python-source':
            value=ImportPythonSource(source,args.files,id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['source']}
        elif args.command=='import-javascript-source':
            value=ImportJavaScriptSource(source,args.files,resolution=args.resolution,id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['source']}
        elif args.command=='import-python-project':
            value=ImportPythonProject(source,view=args.view,id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['source']}
        elif args.command=='import-r-package-source':
            value=ImportRPackageSource(source,args.files,fields=args.fields,include_uninspected=not args.selected_only,
                                       id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['source']}
        elif args.command=='import-pdf-navigation':
            value=ImportPDFNavigation(source,mode=args.mode,pages=args.pages,id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['source']}
        elif args.command=='import-openapi':
            value=ImportOpenAPI(source,args.operations,id=args.id,title=args.title,include_inline=args.include_inline,
                                include_parameters=args.include_parameters)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['source']}
        elif args.command=='import-sqlite-schema':
            value=ImportSQLiteSchema(source,args.tables,id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['source']}
        elif args.command=='import-compose':
            value=ImportCompose(source,args.services,id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['source']}
        elif args.command=='import-kubernetes':
            value=ImportKubernetes(source,args.namespaces,id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            metadata=value['metadata']['source']
            result={'imported':True,'output':args.output,'source':{k:v for k,v in metadata.items() if k!='observations'},
                    'observations':len(metadata['observations'])}
        elif args.command=='import-npm-lock':
            value=ImportNpmLock(source,args.packages,id=args.id,title=args.title,
                                include_optional=not args.exclude_optional,include_dev=args.include_dev)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['npm_lock_source']}
        elif args.command=='import-github-workflow':
            value=ImportGitHubWorkflow(source,args.jobs,id=args.id,title=args.title)
            result=_save_workflow_import(value,source,workspace_path(args.workspace,args.output),args.output)
        elif args.command=='import-go-module':
            value=ImportGoModule(source,members=args.members,include_indirect=not args.exclude_indirect,
                                 id=args.id,title=args.title)
            Export(value,workspace_path(args.workspace,args.output),'json')
            result={'imported':True,'output':args.output,'source':value['metadata']['go_source']}
        elif args.command=='reconstruct-raster':
            result=ReconstructRaster(source,mode=args.mode,normalize_lighting=args.normalize_lighting)
            Export(result.pop('document'),workspace_path(args.workspace,args.output),'json')
            result['output']=args.output
        else:
            d=Open(source)
            if args.command=='inspect':result=Inspect(d)
            elif args.command=='validate':result={'valid':True,'nodes':len(d['nodes']),'edges':len(d['edges'])}
            elif args.command=='code':result={'code':Code(d,args.language,args.mode)}
            elif args.command=='preview':
                result=RenderPreview(d,workspace_path(args.workspace,args.output),width=args.width,height=args.height,
                                     minimum_label_size=args.minimum_label_size,channel=args.channel,pdf=args.pdf)
            elif args.command=='explore-layouts':
                result=ExploreLayouts(d,workspace_path(args.workspace,args.output),width=args.width,height=args.height,
                                      minimum_label_size=args.minimum_label_size,channel=args.channel,
                                      reflow=args.reflow,polish=args.polish)
            elif args.command=='export-reviewed':
                options={} if args.formats is None else {'formats':args.formats}
                result=ExportReviewedDiagram(d,workspace_path(args.workspace,args.review),
                                             workspace_path(args.workspace,args.output),
                                             expected_png_sha256=args.png_sha256,candidate=args.candidate,**options)
            elif args.command=='fit-labels':
                Export(FitLabels(d,args.ids),workspace_path(args.workspace,args.output),'json')
                result={'fitted':True,'output':args.output}
            elif args.command=='review-routes':
                result=ReviewRoutes(d)
            elif args.command=='separate-captions':
                result=SeparateCaptions(d,args.ids,attach_to_route=args.attach_to_route)
                Export(result.pop('document'),workspace_path(args.workspace,args.output),'json')
                result['output']=args.output
            elif args.command=='separate-channels':
                result=SeparateChannels(d,args.ids)
                Export(result.pop('document'),workspace_path(args.workspace,args.output),'json')
                result['output']=args.output
            elif args.command=='dependency-view':
                result=DependencyView(d,args.edges,args.targets,id=args.id,title=args.title,direction=args.direction,
                                      prerequisite_end=args.prerequisite_end)
                Export(result.pop('document'),workspace_path(args.workspace,args.output),'json')
                result['output']=args.output
            elif args.command=='source-index':
                result=SourceIndex(d)
            elif args.command=='decompose-source':
                settings=SourceDecompositionParams(args.strategy,args.max_leaf_nodes,args.max_depth)
                plan=DecomposeSource(d,settings)
                _write_receipt(workspace_path(args.workspace,args.output),plan)
                result={'status':plan['status'],'output':args.output,'component':plan['root']['id']}
            elif args.command=='source-workspace':
                plan=_read_native(workspace_path(args.workspace,args.plan))
                result=SourceWorkspace(d,plan,args.component)
                native=result.pop('document')
                if args.receipt is not None:
                    _write_receipt(workspace_path(args.workspace,args.receipt),result)
                Export(native,workspace_path(args.workspace,args.output),'json')
                result['output']=args.output
            elif args.command=='compose-source-publication':
                plan=_read_native(workspace_path(args.workspace,args.plan))
                previous=None if args.previous is None else workspace_path(args.workspace,args.previous)
                workspaces=[{**_read_native(workspace_path(args.workspace,receipt)),
                             'document':Open(workspace_path(args.workspace,edited))} for receipt,edited in args.review or ()]
                publication=ComposeSourcePublication(d,plan,_source_publication_options(args),previous=previous,
                                                     workspaces=workspaces)
                Export(publication,workspace_path(args.workspace,args.output),'json')
                result={'output':args.output,'pages':len(publication['pages'])}
            elif args.command=='select-source-publication':
                destination,review_path=_delivery_paths(workspace_path(args.workspace,args.output),
                    None if args.review_output is None else workspace_path(args.workspace,args.review_output))
                previous=None if args.previous is None else workspace_path(args.workspace,args.previous)
                evidence=None if args.evidence is None else workspace_path(args.workspace,args.evidence)
                settings=SourceDeliveryParams(args.max_candidates,args.refinement_passes,args.max_review_pages,args.redesign_trials,
                                              objective=args.objective)
                reviewed=None if args.reviewed is None else workspace_path(args.workspace,args.reviewed)
                decisions=None if args.decisions is None else _read_native(workspace_path(args.workspace,args.decisions))
                selected=SelectSourcePublication(d,_source_publication_options(args),settings,previous,
                                                 reviewed=reviewed,decisions=decisions,channel=args.channel,evidence=evidence,timeout=args.timeout)
                _save_selected_publication(destination,selected['publication'],
                    review_path=review_path,review=selected['review'])
                result=_delivery_response(selected,args.output,args.review_output)
            elif args.command=='arrange':
                value=Arrange(d,LayoutParams=LayoutParams(algorithm=args.algorithm,direction=args.direction));Export(value,workspace_path(args.workspace,args.output),'json');result={'arranged':True,'output':args.output}
            else:Export(d,workspace_path(args.workspace,args.output),args.format);result={'exported':True,'output':args.output}
        print(json.dumps(result,ensure_ascii=True,allow_nan=False))
    except Exception as e:
        print(json.dumps({'error':str(e)},ensure_ascii=True),file=sys.stderr);raise SystemExit(1)

if __name__=='__main__':main()
