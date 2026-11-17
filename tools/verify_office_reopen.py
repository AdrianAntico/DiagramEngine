from pathlib import Path
from hashlib import sha256
import argparse,json
import win32com.client,pythoncom
from verify_office_editing import indexed,attachments,connection_sites,payload
from office_process import start_powerpoint, close_powerpoint
parser=argparse.ArgumentParser(description="Verify native Office edits in a fresh hidden PowerPoint process")
parser.add_argument("evidence",type=Path,help="Output from verify_office_editing.py")
parser.add_argument("output",type=Path,help="A new evidence directory")
args=parser.parse_args()
base=args.evidence.resolve(strict=True)
out=args.output.resolve()
out.mkdir(parents=True,exist_ok=False)
records=json.loads((base/"receipt.json").read_text())
pythoncom.CoInitialize()
try:
 app,pid=start_powerpoint(win32com.client)
except BaseException:
 pythoncom.CoUninitialize()
 raise
try:
 assert app.Presentations.Count==0
 app.AutomationSecurity=3;app.DisplayAlerts=1
 results=[]
 for i,record in enumerate(records,1):
  original=Path(record["source"]);copy=base/f"presentation-{i}"/"office-edited.pptx"
  source=app.Presentations.Open(str(original),-1,0,0)
  try:
   assert source.Windows.Count==0
   shapes=indexed(source.Slides.Item(1))
   text=shapes[record["text"]]
   expected_text=text.TextFrame.TextRange.Text+" / Office edited"
   expected_left=text.Left+6
   expected_top=shapes[record["movedGroup"]].Top+8
   expected_pairs=attachments(shapes)
   changed=record["nativeConnectorReattached"]
   expected_pairs[changed]=(expected_pairs[changed][0],record["reconnectedTarget"])
   expected_sites=connection_sites(shapes)
   expected_sites[changed]=tuple(record["reconnectedSites"])
   names=set(shapes)
  finally:source.Close()
  restored=app.Presentations.Open(str(copy),-1,0,0)
  try:
   assert restored.Windows.Count==0
   shapes=indexed(restored.Slides.Item(1));assert set(shapes)==names
   assert shapes[record["text"]].TextFrame.TextRange.Text==expected_text
   assert shapes[record["text"]].TextFrame.TextRange.Font.Bold==-1
   assert shapes[record["text"]].Fill.ForeColor.RGB==0xDDEEFF
   assert abs(shapes[record["text"]].Left-expected_left)<.1
   assert abs(shapes[record["movedGroup"]].Top-expected_top)<.1
   assert attachments(shapes)==expected_pairs
   assert connection_sites(shapes)==expected_sites
   restored.Slides.Item(1).Export(str(out/f"presentation-{i}.png"),"PNG",1280,720)
  finally:restored.Close()
  assert payload(copy)==payload(original)
  assert sha256(original.read_bytes()).hexdigest()==record["sourceSha256"]
  results.append({"presentation":i,"sourceSha256":record["sourceSha256"],"nativeEditsSurviveIndependentProcess":True,"allConnectorShapesAndSites":True,"archivalPayloadExact":True})
 receipt={"officeVersion":app.Version,"pid":pid,"noExistingOfficeProcess":True,"results":results}
 (out/"receipt.json").write_text(json.dumps(receipt,indent=2));print(json.dumps(receipt))
finally:
 try:
  if not close_powerpoint(app,pid):
   raise RuntimeError("PowerPoint became interactive or ownership changed. The application was retained.")
 finally:
  pythoncom.CoUninitialize()
