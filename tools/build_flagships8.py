"""Run maintained self-contained bilingual flagships against specified installed packages."""
from pathlib import Path
import argparse,subprocess,os,json
p=argparse.ArgumentParser();p.add_argument('--python',required=True);p.add_argument('--rscript',required=True);p.add_argument('--python-library',required=True);p.add_argument('--r-library',required=True);p.add_argument('output');a=p.parse_args();root=Path(__file__).resolve().parents[1];out=Path(a.output).resolve();out.mkdir(parents=True,exist_ok=True);env=dict(os.environ,PYTHONPATH=a.python_library,R_LIBS_USER=a.r_library+os.pathsep+os.environ.get('R_LIBS_USER',''));results=[]
for name in ['architecture','process','hierarchy','scientific']:
 for language,suffix,exe in [('python','py',a.python),('r','R',a.rscript)]:
  target=out/language/name;target.mkdir(parents=True,exist_ok=True);command=[exe,str(root/'examples'/(name+'-80.'+suffix)),str(target)];r=subprocess.run(command,cwd=root,env=env,capture_output=True);(target/'build.stdout').write_bytes(r.stdout);(target/'build.stderr').write_bytes(r.stderr);results.append({'name':name,'language':language,'exit':r.returncode,'command':command});assert r.returncode==0,(name,language,r.stderr)
(out/'RESULTS.json').write_text(json.dumps(results,indent=2),encoding='utf8');print('Eight installed current flagships executed')
