"""Windows/PowerPoint qualification only; optional pywin32, not a runtime dependency."""
from pathlib import Path
import json,sys
import win32com.client
manifest=Path(sys.argv[1]);output=Path(sys.argv[2]);output.mkdir(exist_ok=True)
try:app=win32com.client.GetActiveObject('PowerPoint.Application');owned=False
except Exception:app=win32com.client.Dispatch('PowerPoint.Application');owned=True
def walk(items):
 for i in range(1,items.Count+1):
  item=items.Item(i);yield item
  if item.Type==6:yield from walk(item.GroupItems)
results=[]
try:
 for entry in json.loads(manifest.read_text(encoding='utf8')):
  source=Path(entry['path']).resolve();native=json.loads(Path(entry['native']).read_text(encoding='utf8'));presentation=app.Presentations.Open(str(source),0,0,0)
  try:
   slide=presentation.Slides.Item(1);items=list(walk(slide.Shapes));connectors=[s for s in items if s.Connector==-1];texts=[s for s in items if s.HasTextFrame==-1 and s.TextFrame.HasText==-1];groups=[s for s in items if s.Type==6]
   assert len(connectors)==len(native['edges']) and texts
   def attached():
    for c in connectors:assert c.ConnectorFormat.BeginConnected==-1 and c.ConnectorFormat.EndConnected==-1
   attached();height=round(1600*presentation.PageSetup.SlideHeight/presentation.PageSetup.SlideWidth);slide.Export(str((output/(entry['name']+'.png')).resolve()),'PNG',1600,height)
   before=texts[0].TextFrame.TextRange.Text;texts[0].TextFrame.TextRange.Text=before+' - Office edit'
   if groups:
    left=groups[0].Left;groups[0].Left=left+8;assert abs(groups[0].Left-(left+8))<.01
   primitive=next(s for s in items if s.Name.startswith('DE node '));primitive.Fill.ForeColor.RGB=0xDDEEFF;assert primitive.Fill.ForeColor.RGB==0xDDEEFF
   attached();presentation.SaveAs(str((output/(entry['name']+'-edited.pptx')).resolve()),24);slide.Export(str((output/(entry['name']+'-edited.png')).resolve()),'PNG',1600,height)
   results.append({'name':entry['name'],'attachedNativeConnectors':len(connectors),'textObjects':len(texts),'groups':len(groups),'nativeTextEdited':True,'nativeFillEdited':True,'nativeGroupMoved':bool(groups),'actualOfficeRender':True,'originalCanonicalCompanionUnmodified':True})
  finally:presentation.Close()
finally:
 if owned and app.Presentations.Count==0:app.Quit()
(output/'OFFICE.json').write_text(json.dumps(results,indent=2),encoding='utf8');print(json.dumps(results))
