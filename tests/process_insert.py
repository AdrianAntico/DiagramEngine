import json
import math
import sys
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as XML

from diagramengine import (Code, Diagram, Discover, Edge, EdgeParams, Export,
                           InsertStep, Node, NodeParams, Open, Port, Save)

def main(out):
    def typed(id, x, direction):
        return Node(id, str(id), NodeParams(x=x, y=80),
                    ports=[Port(direction, direction=direction, value_type='MW', max_connections=1)])
    source, target = typed(1, 40, 'output'), typed('1', 690, 'input')
    upstream = Edge(2, 1, '1', 'Review gate',
                    EdgeParams(source_port='output', target_port='input', routing='orthogonal', label_offset_y=-12),
                    metadata={'negative_zero': -0.0, 'ulp': 1.0000000000000002})
    companion = Node('untouched', 'Unrelated', NodeParams(x=40, y=320), metadata={'exact': 1.0000000000000002})
    original = Diagram([source, target, companion], [upstream])
    step = Node('review', 'V?rifier ? ??', ports=[Port('in', direction='input', value_type='MW'),
                                                  Port('out', direction='output', value_type='MW')])
    result = InsertStep(original, 2, step, '2', 'in', 'out')
    assert len(original['nodes']) == 3 and original['edges'] == [upstream]
    assert result['nodes'][:3] == original['nodes'] and step['NodeParams']['x'] is None
    first, second = result['edges']
    assert (first['id'], first['source'], first['target']) == (2, 1, 'review')
    assert (second['id'], second['source'], second['target']) == ('2', 'review', '1')
    assert first['label'] == 'Review gate' and first['EdgeParams']['label_offset_y'] == -12
    assert first['metadata']['ulp'] == 1.0000000000000002
    assert math.copysign(1, first['metadata']['negative_zero']) == -1
    assert [first['EdgeParams']['source_port'], first['EdgeParams']['target_port'],
            second['EdgeParams']['source_port'], second['EdgeParams']['target_port']] == ['output','in','out','input']
    assert second['label'] == '' and second['metadata'] == {} and second['EdgeParams']['label_offset_y'] == 0
    for item, new_id, expected in [(step, 2, 'Duplicate edge'), (step, 'x', 'input port'),
                                   ({**step, 'id':'untouched'},
                                    'x', 'Duplicate node')]:
        try:
            InsertStep(original, 2, item, new_id, None if expected=='input port' else 'in', 'out')
        except ValueError as error:
            assert expected in str(error), error
        else:
            raise AssertionError('Invalid insert accepted')
        assert original['edges'] == [upstream]
    group = Node('null', 'Review', NodeParams(x=700,y=30,width=950,height=460,shape='group'))
    nested = Diagram([group,Node('start',NodeParams=NodeParams(x=40,y=120,parent='null')),
                     Node('end',NodeParams=NodeParams(x=650,y=120,parent='null'))],[Edge('e','start','end')])
    assert InsertStep(nested,'e',Node('n'),'f')['nodes'][-1]['NodeParams']['parent']=='null'
    manual = InsertStep(nested,'e',Node('n',NodeParams=NodeParams(x=-0.0,y=123)),'f')
    assert manual['nodes'][-1]['NodeParams']['parent'] is None
    assert math.copysign(1,manual['nodes'][-1]['NodeParams']['x']) == -1
    assert 'input_port' in Discover('InsertStep')['InsertStep']
    Save(result,out/'insert-python.json')
    reopened = Open(out/'insert-python.json')
    assert reopened == result and math.copysign(1,reopened['edges'][0]['metadata']['negative_zero']) == -1
    code = Code(reopened)
    scope={}
    exec(code,scope)
    assert any(isinstance(value,dict) and value==result for value in scope.values())
    Export(reopened,out/'insert-python.pptx')
    with ZipFile(out/'insert-python.pptx') as pptx:
        root = XML.fromstring(pptx.read('ppt/slides/slide1.xml'))
    connectors = root.findall('.//{*}cxnSp')
    assert len(connectors)==2
    assert all(len(item.findall('.//{*}stCxn'))==1 and len(item.findall('.//{*}endCxn'))==1 for item in connectors)
    Export(original,out/'insert-before.html')
    print(json.dumps({'exact':True,'typed_ids':True,'invalid_edits_refuse':3,'nested':True,'attached_connectors':2}))

if __name__ == '__main__':
    main(Path(sys.argv[1]))
