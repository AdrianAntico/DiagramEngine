"""Installed reusable sections across files, hosts and MCP."""
import asyncio
import math
import os
from pathlib import Path
import sys
from diagramengine import CopySection, Export, Open, PasteSection, Save, Template

def verify(destination, pasted):
    count=len(destination['nodes'])
    assert pasted['nodes'][:count]==destination['nodes']
    assert pasted['edges'][:len(destination['edges'])]==destination['edges']
    group,first,second=pasted['nodes'][count:]
    assert (group['NodeParams']['x'],group['NodeParams']['y'])==(1200,350)
    assert first['NodeParams']['parent']==second['NodeParams']['parent']==group['id']
    assert [first['NodeParams']['x'],second['NodeParams']['x']]==[35,255]
    assert math.copysign(1,first['metadata']['zero'])==-1
    assert first['metadata']['ulp']==1.0000000000000002
    edge=pasted['edges'][-1]
    assert (edge['source'],edge['target'])==(first['id'],second['id'])
    assert edge['metadata']['scope']=='internal'
    assert len({n['id'] for n in pasted['nodes']})==len(pasted['nodes'])

async def transport(out, source, destination):
    from mcp import Client, StdioServerParameters
    cfg=StdioServerParameters(command=sys.executable,args=['-m','diagramengine','--workspace',str(out),'mcp'],
                              env=dict(os.environ))
    async with Client(cfg) as client:
        copied=await client.call_tool('diagram_copy_section',{'document':source,'ids':['collection']})
        assert not copied.is_error,copied.model_dump_json()
        pasted=await client.call_tool('diagram_paste_section',{'document':destination,'section':copied.structured_content,
                                                                'x':1200,'y':350})
        assert not pasted.is_error,pasted.model_dump_json()
        verify(destination,pasted.structured_content)

def main(out):
    source=Template('experiment')
    source['nodes'][2]['metadata']={'zero':-0.0,'ulp':1.0000000000000002}
    source['edges'][0]['metadata']={'scope':'internal'}
    destination=Template('approval')
    section=CopySection(source,['collection'])
    assert [n['id'] for n in section['nodes']]==['collection','input','store']
    assert [(e['source'],e['target']) for e in section['edges']]==[('input','store')]
    for name,doc in [('section-source',source),('section-destination',destination),('section',section)]:
        Save(doc,out/(name+'.json'))
    pasted=PasteSection(destination,Open(out/'section.json'),x=1200,y=350)
    verify(destination,pasted)
    try:
        PasteSection(destination,section,x=10)
    except ValueError as error:
        assert 'two finite' in str(error)
    else:
        raise AssertionError('Incomplete coordinates accepted')
    Export(source,out/'section-source.html')
    Export(pasted,out/'section-pasted.html')
    asyncio.run(transport(out,source,destination))
    print('Installed copy, persisted section, paste, two MCP calls and exact geometry passed')

if __name__=='__main__':
    main(Path(sys.argv[1]).resolve())
