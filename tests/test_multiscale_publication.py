from copy import deepcopy
import math

import pytest

import diagramengine as de


def source():
    def group(id, name, parent=None):
        return de.Node(id, name, de.NodeParams(shape='group', width=360, height=380, parent=parent))

    return de.Diagram([
        group('workflow', 'Processing workflow'),
        group('inputs', 'Prepare observations', 'workflow'),
        group('checks', 'Validation and results'),
        de.Node(1, 'Prepare input', de.NodeParams(parent='inputs'), metadata={'tolerance': -0.0}),
        de.Node('1', 'Reconcile observation', de.NodeParams(parent='checks')),
        de.Node('trace', 'Collect audit record', de.NodeParams(parent='checks')),
        de.Node('sink', 'Archive exact results', de.NodeParams(parent='checks')),
    ], [
        de.Edge(1, 1, '1', label='Prepared values'),
        de.Edge('1', '1', 'trace', label='Audit'),
        de.Edge('next', 'trace', 'sink'),
    ], id='calibration', title='Calibration pipeline')


def original_equal(actual, expected):
    assert actual == expected
    assert math.copysign(1, next(n for n in actual['nodes'] if n['id'] == 1)['metadata']['tolerance']) == -1


def test_hierarchy_typed_relationships_and_editable_export(tmp_path):
    d = source()
    book = de.ComposePublication(d)
    original_equal(book['pages'][-1], d)
    assert de.ComposePublication(d) == book
    pages = {page['id']: page for page in book['pages']}
    index = book['pages'][0]['metadata']['publicationIndex']
    assert {entry['id'] for entry in index['nodes']} == {node['id'] for node in d['nodes']}
    homes = {entry['id']: entry['page'] for entry in index['edges']}
    assert homes[1] != homes['1']
    links = [link for page in book['pages'][:-1] for link in page['metadata']['publication']['links']]
    assert all(link['page'] in pages for link in links)
    assert sum(page['metadata']['publication']['kind'] == 'subsystem' for page in book['pages'][:-1]) >= 1
    for edge in d['edges']:
        matched = [value for page in book['pages'][:-1] for value in page['edges'] if value['id'] == edge['id']]
        assert len(matched) == 1
        assert {name: matched[0][name] for name in ('source','target','label','metadata')} == {
            name: edge[name] for name in ('source','target','label','metadata')
        }
        assert matched[0] in pages[homes[edge['id']]]['edges']
    p = tmp_path/'book.diagram.json'
    de.Save(book, p)
    original_equal(de.Open(p)['pages'][-1], d)
    namespace = {}
    exec(de.Code(book), namespace)
    assert namespace['diagram'] == book


def test_refresh_reuses_untouched_views_and_refuses_conflicts():
    d = source()
    book = de.ComposePublication(d)
    original = deepcopy(book)
    index = book['pages'][0]['metadata']['publicationIndex']
    stable = next(item['page'] for item in index['nodes'] if item['id']==1)
    page = next(page for page in book['pages'] if page['id']==stable)
    page['nodes'][0]['NodeParams']['x'] += 13
    incoming = de.Update(d,'sink',label='Archive calibrated results')
    reviewed = de.Update(d,1,NodeStyleParams=de.NodeStyleParams(fill='#2C333B'))
    result = de.RefreshPublication(book, incoming)
    assert result['status'] == 'ready'
    assert any(change.get('id') == 'sink' for change in result['sourceChanges'])
    assert stable in result['publication']['pages'][0]['metadata']['publicationIndex']['reusedPages']
    assert next(page for page in result['publication']['pages'] if page['id']==stable)['nodes'] == page['nodes']
    reconciled = de.RefreshPublication(book, incoming, reviewed=reviewed)
    assert reconciled['status'] == 'ready'
    assert next(node for node in reconciled['publication']['pages'][-1]['nodes']
                if node['id']==1)['NodeStyleParams']['fill'] == '#2C333B'
    conflict = de.RefreshPublication(book, incoming, reviewed=de.Update(d,'sink',label='Archive validated samples'))
    assert conflict['status']=='conflict' and conflict['publication'] is None
    assert conflict['conflict']['operation']['id']=='sink'
    assert book['pages'][-1] == original['pages'][-1]
    with pytest.raises(ValueError, match='max_pages'):
        de.ComposePublication(d,de.PublicationParams(max_pages=2))


def test_publication_roles_keep_source_appearance_and_exact_values():
    d = source()
    book = de.ComposePublication(d)
    design = de.DesignParams(theme=de.ThemeParams(mode='ink'),
        section_style=de.NodeStyleParams(fill='#364C7F',font_size=18),
        reference_style=de.NodeStyleParams(fill='#453C6B',font_size=18))
    styled = de.Restyle(book, design)
    original_equal(styled['pages'][-1], d)
    assert styled['pages'][0]['ThemeParams']['mode']=='ink'
    assert {n['NodeStyleParams']['fill'] for n in styled['pages'][0]['nodes']} >= {'#364C7F','#453C6B'}


def test_explicit_structural_analysis_is_opt_in():
    d = de.Update(source(), nodes=[de.Node('unused', 'Unused sensor')], edges=[de.Edge('shortcut','1','sink')])
    edges = [e['id'] for e in d['edges']]
    assert 'structure' not in de.AnalyzeDependencies(d, edges)
    result = de.AnalyzeDependencies(d, edges, structure=True)['structure']
    assert result['orphans'] == ['unused']
    assert result['cross_subsystem'] == [{
        'id':1,'prerequisite':1,'dependent':'1','prerequisite_group':'workflow','dependent_group':'checks'
    }]
    assert result['critical_edges'] == [1,'1','next']
    assert result['critical_review'] == {'checked':4,'selected':4,'complete':True}


def test_compact_relationship_pages_keep_every_interleaved_connection():
    groups = [de.Node(name, name.title(), de.NodeParams(shape="group", width=420, height=400))
              for name in ("outcomes", "intake")]

    def component(name, group):
        return de.Node(name, name, de.NodeParams(parent=group, width=130, height=70))

    nodes = groups + [component(f"service-{i}", "intake") for i in range(7)] + [
        component(f"report-{i}-{j}", "outcomes") for i in range(7) for j in range(6)
    ]
    edges = [de.Edge(f"link-{i}-{j}", f"service-{i}", f"report-{i}-{j}",
                     metadata={"zero": -0.0}) for j in range(6) for i in range(7)]
    source = de.Diagram(nodes, edges, id="intake-links")
    book = de.ComposePublication(source, de.PublicationParams(max_pages=8))
    details = [page for page in book["pages"][:-1]
               if page["metadata"]["publication"]["kind"] == "relationships"]
    assert len(book["pages"]) == 8 and len(details) == 2
    assert book["pages"][-1] == source
    witnessed = [edge for page in details for edge in page["edges"]]
    assert len(witnessed) == len(edges)
    assert {(edge["id"], edge["source"], edge["target"]) for edge in witnessed} == {
        (edge["id"], edge["source"], edge["target"]) for edge in edges
    }
    assert all(math.copysign(1, edge["metadata"]["zero"]) == -1 for edge in witnessed)
    assert de.ComposePublication(source, de.PublicationParams(max_pages=8)) == book
