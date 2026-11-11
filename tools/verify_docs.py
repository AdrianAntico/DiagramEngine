"""Check maintained local Markdown references and emit runnable README programs."""
from pathlib import Path
from urllib.parse import unquote
import re,sys,json
root=Path(__file__).resolve().parents[1];errors=[];checked=0
for file in [root/'README.md',*sorted((root/'docs').rglob('*.md')),root/'AGENTS.md']:
    for target in re.findall(r'!?\[[^\]]*\]\(([^)]+)\)',file.read_text(encoding='utf8')):
        if '://' in target or target.startswith('#'):continue
        path=unquote(target.split('#')[0]);checked+=1
        if not (file.parent/path).exists():errors.append(str(file.relative_to(root))+': '+target)
readme=(root/'README.md').read_text(encoding='utf8');assert readme.count('<details')==readme.count('</details>')
if errors:raise SystemExit('Broken local references: '+repr(errors))
if len(sys.argv)>1:
    out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
    for i,(language,source)in enumerate(re.findall(r'```(python|r)\n(.*?)```',readme,re.S)):
        folder=out/str(i);folder.mkdir(exist_ok=True);(folder/('example.py'if language=='python'else'example.R')).write_text(source,encoding='utf8')
print(json.dumps({'localMarkdownReferences':checked,'broken':errors,'readmePrograms':len(re.findall(r'```(?:python|r)\n',readme))}))

# Current-product visuals must not silently regress to a historical gallery.
version='.'.join(json.loads((root/'package.json').read_text(encoding='utf8'))['version'].split('.')[:2]);tag=version.replace('.','')
assert f'docs/images/architecture-{tag}-reader.png' in readme
assert not re.search(r'!\[[^\]]*\]\([^)]*history/',readme)
records=json.loads((root/f'docs/qualification/{version}-assets.json').read_text(encoding='utf8'))
current_images={p.relative_to(root).as_posix() for p in (root/'docs/images').glob(f'*{tag}*.png')}
assert current_images <= {record['path'] for record in records}, 'Unbound current gallery image'
for record in records:
    import hashlib
    assert hashlib.sha256((root/record['path']).read_bytes()).hexdigest()==record['sha256'],record['path']
assert 'mode="reader"' in readme and 'docs/READER-MODE.md' in readme
print(f'Current {version} screenshot provenance and reader gallery checks passed')

api=(root/"docs/API.md").read_text(encoding="utf8")
for name in ["NodeContentParams","Arrange","InsertStep","ReplaceShape","ReorderStep","MoveStep","MoveSection","Template","CopySection","PasteSection","RemoveStep","Import"]:
    assert "## "+name+"\n" in api, "Missing installed API operation: "+name
assert "elk-layered" in api and "preserve=False" in api
assert version in readme and "NodeContentParams" in readme
assert "value_type" in readme and "max_connections" in readme
assert "## Port\n" in api and "max_connections" in api
print("Technical API and current workflow documentation checks passed")
