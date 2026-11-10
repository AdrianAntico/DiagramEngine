"""Prepared-table host timing; deliberately distinct from browser completion."""
from pathlib import Path
import sys,json,time,statistics,copy
import polars as pl
import diagramengine as de
base=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(exist_ok=True);results=[]
for size in [50,250,1000,5000]:
 d=de.Open(base/(str(size)+'-1.json'));nodes=pl.DataFrame([{'id':n['id'],'label':n['label'],**n['NodeParams'],**n['NodeContentParams'],'ports':n['ports'],'metadata':n['metadata']} for n in d['nodes']]);edges=pl.DataFrame([{'id':e['id'],'source':e['source'],'target':e['target'],'label':e['label'],**e['EdgeParams'],'metadata':e['metadata']}for e in d['edges']]);configs={name:getattr(de,name)(**d[name])for name in ['ThemeParams','LayoutParams','EditorParams','InteractionParams','ViewportParams']};times=[]
 for repeat in range(3):
  start=time.perf_counter();current=de.Diagram(nodes,edges,id=d['id'],title=d['title'],metadata=d['metadata'],**configs);times.append(time.perf_counter()-start);assert current==d
 start=time.perf_counter()
 for i in range(20):current=de.Update(current,'n25',label='Host edit '+str(i))
 updates=time.perf_counter()-start;restored=copy.deepcopy(current);restored['nodes'][25]['label']=d['nodes'][25]['label'];assert restored==d
 path=out/('python-'+str(size)+'.html');start=time.perf_counter();de.Export(current,path);html=time.perf_counter()-start
 results.append({'nodes':size,'edges':len(d['edges']),'constructFromPolarsSeconds':times,'constructMedianSeconds':statistics.median(times),'hostUpdates20Seconds':updates,'standaloneHTMLSeconds':html,'exactSourceAndCompanions':True,'scope':'Host model/serialization; no browser paint or total authoring-time claim'})
(out/'PYTHON-HOST.json').write_text(json.dumps(results,indent=2),encoding='utf8');print(json.dumps(results))
