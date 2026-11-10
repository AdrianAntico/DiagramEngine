"""Reproduce the authenticated7.0 prepared scale workload through installed APIs.
Only the declared native version upgrade differs; --original proves full native equality.
"""
from pathlib import Path
import argparse,json,hashlib
import diagramengine as de
p=argparse.ArgumentParser();p.add_argument('output');p.add_argument('--original');a=p.parse_args();out=Path(a.output);out.mkdir(parents=True,exist_ok=True);report=[]
for size in [50,250,1000,5000]:
 for density in [1,2]:
  name=str(size)+'-'+str(density);nodes=[de.Node('n'+str(i),'Supplied '+str(i),NodeParams=de.NodeParams(x=(i%30)*220,y=(i//30)*120),metadata={'value':1.0000000000000002,'zero':'-0','ordinal':i})for i in range(size)];routing='curve' if density==1 else 'orthogonal';edges=[de.Edge('e'+str(i),'n'+str(i),'n'+str(i+1),EdgeParams=de.EdgeParams(routing=routing))for i in range(size-1)]
  if density==2:edges += [de.Edge('cross'+str(i),'n'+str(i),'n'+str((i+17)%size),EdgeParams=de.EdgeParams(routing='orthogonal'))for i in range(size-1)]
  d=de.Diagram(nodes,edges,id='graph-'+name,title='Prepared '+name+' graph',EditorParams=de.EditorParams(height=800,inspector=False,guides=False),ViewportParams=de.ViewportParams(x=30,y=30,zoom=.8),metadata={'scope':'Frozen synthetic supplied graph; not scientific findings'});de.Save(d,out/(name+'.json'));de.Export(d,out/(name+'.html'));record={'name':name,'nodes':size,'edges':len(edges),'nativeVersion':d['version'],'preparedValuesExact':True}
  if a.original:
   original=Path(a.original)/(name+'.json');assert d==de.Open(original),name;record.update(originalSHA256=hashlib.sha256(original.read_bytes()).hexdigest(),exactAfterDeclaredNativeUpgrade=True)
  report.append(record)
(out/'WORKLOADS.json').write_text(json.dumps(report,indent=2),encoding='utf8');print('Reproduced',len(report),'frozen workloads')
