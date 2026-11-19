from pathlib import Path
from zipfile import ZipFile
import hashlib,json,sys
import diagramengine
root=Path(__file__).resolve().parents[1];installed=Path(diagramengine.__file__).parent;wheel=Path(sys.argv[1]);r=Path(sys.argv[2]);out=Path(sys.argv[3]);records=[]
sha=lambda p:hashlib.sha256(p).hexdigest()
with ZipFile(wheel) as z:
 for file in sorted((root/'python/diagramengine').rglob('*')):
  if not file.is_file() or '__pycache__' in str(file) or file.suffix=='.pyc':continue
  rel=file.relative_to(root/'python/diagramengine');source=file.read_bytes();w=z.read('diagramengine/'+rel.as_posix());actual=(installed/rel).read_bytes();assert source==w==actual,str(rel)
  records.append({'path':rel.as_posix(),'source':sha(source),'wheel':sha(w),'installed':sha(actual)})
assets=[]
for file in sorted((root/'inst/assets').iterdir()):
 if file.is_file():
  source=file.read_bytes();assert source==(root/'python/diagramengine/assets'/file.name).read_bytes()==(r/'DiagramEngine/assets'/file.name).read_bytes()
  assets.append({'name':file.name,'sha256':sha(source)})
template=(root/'inst/pptx/template.json').read_bytes();assert template==(root/'python/diagramengine/assets/pptx/template.json').read_bytes()==(r/'DiagramEngine/pptx/template.json').read_bytes()
stencils=(root/'inst/pptx/stencils.json').read_bytes();assert stencils==(root/'python/diagramengine/assets/pptx/stencils.json').read_bytes()==(r/'DiagramEngine/pptx/stencils.json').read_bytes()
report={'powerPointTemplate':sha(template),'powerPointStencils':sha(stencils),'pythonFiles':records,'count':len(records),'pairedRAndPythonAssets':assets,'schemaTopLevelEqual':(root/'schema.json').read_bytes()==(root/'inst/assets/schema.json').read_bytes(),'publicOperations':diagramengine.Discover()};assert report['schemaTopLevelEqual'];out.write_text(json.dumps(report,indent=2),encoding='utf8');print(len(records),'Python source/wheel/installed bindings and',len(assets),'paired R assets passed')
