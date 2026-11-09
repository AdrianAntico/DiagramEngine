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
assert 'docs/images/architecture-4-editor.png' in readme
assert not re.search(r'!\[[^\]]*\]\([^)]*history/',readme)
for record in json.loads((root/'docs/qualification/4.0-assets.json').read_text()):
    import hashlib
    assert hashlib.sha256((root/record['path']).read_bytes()).hexdigest()==record['sha256'],record['path']
print('Current 4.0 screenshot provenance and gallery checks passed')
