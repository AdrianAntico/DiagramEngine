"""CPU-only regression checks for Windows Studio. Run from the repository root."""
import json
from pathlib import Path
import cv2
import numpy as np
from local_study import standard
from study_parts import compose, links

cv2.ocl.setUseOpenCL(False)
field = np.zeros((60, 100, 3), dtype=np.uint8)
pair = [('junction', (x, 20, 14, 14), None) for x in (10, 60)]
assert not links(field, pair)
field[27, 24:60] = 255
assert len(links(field, pair)) == 1
split = links(field, pair + [('junction', (40, 20, 10, 14), None)])
assert {(a, b) for a, b, *_ in split} == {(2, 0), (2, 1)}
field[27, 30:54] = 0
assert not links(field, pair)

for name, kind in [('hud', 'disc'), ('isometric', 'prism'), ('neon', 'prism'),
                   ('enterprise-ai-reference', 'panel'), ('holographic', 'disc')]:
    path = Path('docs/visual-references') / (name + '.png')
    rgb = cv2.imread(str(path))[:, :, ::-1]
    scale = 480 / max(rgb.shape)
    small = cv2.resize(rgb, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    recipe = standard(small)
    base, edits, objects, background = compose(rgb, small, recipe)
    assert objects['parts'][0]['kind'] == kind
    assert objects['parts'][0]['children']
    assert json.dumps(objects) == json.dumps(compose(rgb, small, recipe)[2])
    nodes = {e['id'] for e in edits if e['action_type'] == 'add_node'}
    for part in objects['parts']:
        assert set(part['children']) <= nodes
    for edge in objects['links']:
        assert edge['source'] in nodes and edge['target'] in nodes
        assert edge['source'] != edge['target']
    if name == 'enterprise-ai-reference':
        assert sorted(w['label'] for w in objects['words']) == [
            'Architecture', 'Enterprise', 'Governance', 'Health', 'Management',
            'Orchestration', 'Platform', 'Platform', 'Tracing']
    if name in ('hud', 'holographic'):
        assert objects['links']
    print(name, len(objects['parts']), len(objects['words']), len(objects['links']))
