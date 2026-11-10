"""Scoped identical public workloads; run once per installed package and label."""
from pathlib import Path
import argparse,time,json,hashlib
import diagramengine as de
parser=argparse.ArgumentParser();parser.add_argument('output');args=parser.parse_args();out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
results=[]
for n in [50,250,1000]:
 start=time.perf_counter()
 d=de.Diagram([de.Node('n'+str(i),'Supplied node '+str(i),NodeParams=de.NodeParams(x=(i%20)*220,y=(i//20)*110),metadata={'value':1.0000000000000002,'quantity':'-0'}) for i in range(n)], [de.Edge('e'+str(i),'n'+str(i),'n'+str(i+1)) for i in range(n-1) if (i+1)%20],id='benchmark-'+str(n),EditorParams=de.EditorParams(inspector=False,height=700))
 construct=time.perf_counter()-start;before=json.dumps(d,sort_keys=True)
 start=time.perf_counter();de.Export(d,out/(str(n)+'.html'));html=time.perf_counter()-start
 start=time.perf_counter();z=d
 for i in range(20):z=de.Update(z,target='n25',label='Updated '+str(i))
 updates=time.perf_counter()-start
 start=time.perf_counter();de.Save(z,out/(str(n)+'.json'));save=time.perf_counter()-start
 start=time.perf_counter();back=de.Open(out/(str(n)+'.json'));opened=time.perf_counter()-start
 assert back==z and json.dumps(d,sort_keys=True)==before and z['edges']==d['edges']
 assert all(a==b for a,b in zip(z['nodes'],d['nodes']) if a['id']!='n25')
 results.append({'nodes':n,'edges':len(d['edges']),'construct':construct,'html':html,'updates20':updates,'save':save,'open':opened,'nativeExact':True,'sourceSha256':hashlib.sha256(before.encode()).hexdigest()})
(out/'timing.json').write_text(json.dumps(results,indent=2));print(json.dumps(results))
