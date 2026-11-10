"""Complete installed regression driver; outputs stay in the caller's evidence directory."""
from pathlib import Path
import argparse,os,sys,subprocess,json
p=argparse.ArgumentParser();p.add_argument('--python',required=True);p.add_argument('--rscript',required=True);p.add_argument('--python-library',required=True);p.add_argument('--r-library',required=True);p.add_argument('--evidence',required=True);a=p.parse_args()
root=Path(__file__).resolve().parents[1];out=Path(a.evidence).resolve();out.mkdir(parents=True,exist_ok=True);fixtures=out/'fixtures';fixtures.mkdir(exist_ok=True)
env=dict(os.environ,PYTHONPATH=str(Path(a.python_library).resolve()),DIAGRAMENGINE_R_LIBRARY=str(Path(a.r_library).resolve()),DIAGRAMENGINE_EVIDENCE=str(fixtures));env['R_LIBS_USER']=a.r_library+os.pathsep+env.get('R_LIBS_USER','');results=[]
def run(name,args):
 result=subprocess.run(args,cwd=root,env=env,capture_output=True);(out/(name+'.stdout')).write_bytes(result.stdout);(out/(name+'.stderr')).write_bytes(result.stderr);results.append({'name':name,'command':args,'exit':result.returncode});print(name,result.returncode,flush=True);return result.returncode
run('prepare',[a.python,str(root/'tools/prepare_qualification6.py'),str(fixtures)])
run('python',[a.python,'-m','unittest','discover','-s',str(root/'tests'),'-p','test_*.py'])
for file in sorted((root/'tests').glob('*.R')):run('R-'+file.name,[a.rscript,str(file)])
for name in ['model.mjs','model5.mjs','model51.mjs','model52.mjs','layout6.mjs','interchange6.mjs','retained7.mjs','ports7.mjs','precision8.mjs','partial8.mjs']:run('JS-'+name,['node',str(root/'tests'/name)])
(out/'RESULTS.json').write_text(json.dumps(results,indent=2),encoding='utf8')
raise SystemExit(1 if any(r['exit'] for r in results)else 0)
