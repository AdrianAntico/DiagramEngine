"""Installed connected-section relocation and a hand-authored external draw.io file."""
import asyncio
import json
import math
import os
from pathlib import Path
import sys
from diagramengine import Diagram, Edge, Export, Import, MoveSection, MoveStep, Node, NodeParams, Open, Save, Template
from mcp import Client,StdioServerParameters
from product_completion11 import typed_handoff

async def transport(root,original,expected):
    cfg=StdioServerParameters(command=sys.executable,args=['-m','diagramengine','--workspace',str(root),'mcp'],env=dict(os.environ))
    async with Client(cfg) as client:
        r=await client.call_tool('diagram_move_section',{'document':original,'ids':['account','equipment'],'parent':'manager'})
        assert not r.is_error and r.structured_content==expected
        assert str(r.structured_content['nodes'][4]['metadata']['zero'])=='-0.0'

def main(root):
    Export(typed_handoff(),root/'split-merge.html')
    original=Template('onboarding')
    original['nodes'][4]['metadata']={'zero':-0.0,'ulp':1.0000000000000002}
    original['edges'][1]['metadata']={'scope':'internal relationship'}
    moved=MoveSection(original,['account','equipment'],'manager')
    assert original['edges']==moved['edges']
    first,second=moved['nodes'][4:6]
    assert first['NodeParams']['parent']==second['NodeParams']['parent']=='manager'
    assert second['NodeParams']['x']-first['NodeParams']['x']==230
    assert first['NodeParams']['y']==second['NodeParams']['y']
    assert math.copysign(1,first['metadata']['zero'])==-1
    assert first['metadata']['ulp']==1.0000000000000002
    for old,new in zip(original['nodes'],moved['nodes']):
        if old['id'] not in ('account','equipment'):
            assert old==new
    for ids,parent,x,y,message in [
      (['account','offer'],'manager',None,None,'sibling'),
      (['manager'],'manager',None,None,'itself'),
      (['account','equipment'],'manager',815,72,'does not fit')]:
        try:
            MoveSection(original,ids,parent,x,y)
        except ValueError as error:
            assert message in str(error),error
        else:
            raise AssertionError(message)
    for name,d in [('section-before',original),('section-after',moved)]:
        Save(d,root/f'{name}.json')
        assert Open(root/f'{name}.json')==d
        Export(d,root/f'{name}.html')
    sequence=Diagram([Node('step-'+str(i),NodeParams=NodeParams(x=40+250*i,y=60)) for i in range(6)],
                     [Edge('edge-'+str(i),'step-'+str(i),'step-'+str(i+1)) for i in range(5)])
    moved_step=MoveStep(sequence,'step-1','edge-4',make_room=True)
    assert [(e['source'],e['target']) for e in moved_step['edges']]==[
      ('step-0','step-2'),('step-1','step-5'),('step-2','step-3'),('step-3','step-4'),('step-4','step-1')]
    approval=Template('approval')
    branch=MoveStep(approval,'review','flow-3')
    assert branch['edges'][2]['label']=='Yes' and branch['edges'][2]['target']=='review'
    assert branch['edges'][3]==approval['edges'][3]
    Export(approval,root/'approval-before.html')
    Export(branch,root/'approval-after.html')
    fixture=Path(__file__).with_name('external-pipeline.drawio')
    imported=Import(fixture,preserve=False)
    assert [(n['id'],n['label'],n['NodeParams']['shape']) for n in imported['nodes']]==[
      ('queue','Incoming records','database'),('record','Reviewed report','document')]
    assert imported['nodes'][0]['NodeParams']['x']==48 and imported['nodes'][0]['NodeStyleParams']['fill']=='#e4f0f8'
    connection=imported['edges'][0]
    assert (connection['source'],connection['target'],connection['label'])==('queue','record','Approved handoff')
    assert connection['EdgeParams']['routing']=='orthogonal' and connection['EdgeParams']['direction']=='directed'
    bad=root/'custom-cylinder.drawio'
    bad.write_text(fixture.read_text().replace('size=15','size=24'),encoding='utf8')
    try:
        Import(bad,preserve=False)
    except ValueError as error:
        assert 'Unsupported drawio cylinder geometry' in str(error)
    else:
        raise AssertionError('Custom geometry accepted')
    Export(imported,root/'external-pipeline.pptx')
    Save(imported,root/'external-pipeline.json')
    asyncio.run(transport(root,original,moved))
    print(json.dumps({'section':True,'nonadjacent':True,'handAuthoredDrawio':True,'scriptedMcp':True}))

if __name__=='__main__':
    main(Path(sys.argv[1]).resolve())
