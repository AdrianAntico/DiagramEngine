"""Replay automatic and pinned layouts on installed professional templates."""
import json
from pathlib import Path
import sys
from time import perf_counter
from diagramengine import Arrange, Export, LayoutParams, Template

FAMILIES={'linear':'pipeline','branching':'release','decision':'eligibility',
          'hierarchy':'organization','swimlane':'onboarding','nested':'cloud',
          'architecture':'service','data':'dependencies'}

def metrics(doc):
    boxes=[n['NodeParams'] for n in doc['nodes']]
    overlaps=0
    for i,a in enumerate(boxes):
        for b in boxes[i+1:]:
            if a['parent']==b['parent'] and a['x']<b['x']+b['width'] and a['x']+a['width']>b['x'] and a['y']<b['y']+b['height'] and a['y']+a['height']>b['y']:
                overlaps+=1
    return overlaps

def main(root):
    rows=[]
    for family,name in FAMILIES.items():
        before=Template(name)
        declared=[(e['id'],e['source'],e['target'],e['metadata']) for e in before['edges']]
        params=LayoutParams(algorithm='elk-layered',direction=before['LayoutParams']['direction'])
        start=perf_counter()
        arranged=Arrange(before,LayoutParams=params)
        elapsed=(perf_counter()-start)*1000
        assert [(e['id'],e['source'],e['target'],e['metadata']) for e in arranged['edges']]==declared
        assert [n['id'] for n in arranged['nodes']]==[n['id'] for n in before['nodes']]
        rows.append(dict(family=family,name=name,hostMs=elapsed,
                         overlapsBefore=metrics(before),overlapsAfter=metrics(arranged)))
        if family in ('architecture','swimlane'):
            Export(arranged,root/(name+'-arranged.html'))
    before=Template('pipeline')
    pinned=Arrange(before,ids=['source','validate','archive','report'],fixed=['source'],
                   LayoutParams=LayoutParams(algorithm='elk-layered'))
    assert pinned['nodes'][0]['NodeParams']==before['nodes'][0]['NodeParams']
    (root/'layout-families.json').write_text(json.dumps(dict(rows=rows,explicitAnchorExact=True),indent=2),encoding='utf8')
    print(json.dumps(rows))

if __name__=='__main__':
    main(Path(sys.argv[1]))
