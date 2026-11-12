from pathlib import Path
import json
r=Path('.');q=r/'inst/pptx';q.mkdir(parents=True,exist_ok=True)
A='http://schemas.openxmlformats.org/drawingml/2006/main';P='http://schemas.openxmlformats.org/presentationml/2006/main';R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';PK='http://schemas.openxmlformats.org/package/2006/relationships'
xml=lambda s:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'+s
rels=lambda entries:xml(f'<Relationships xmlns="{PK}">'+''.join(f'<Relationship Id="{i}" Type="{R}/{t}" Target="{target}"/>' for i,t,target in entries)+'</Relationships>')
empty='<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
parts={
'_rels/.rels':rels([('rId1','officeDocument','ppt/presentation.xml')]),
'ppt/_rels/presentation.xml.rels':rels([('rId1','slideMaster','slideMasters/slideMaster1.xml'),('rId2','slide','slides/slide1.xml'),('rId3','customXml','../customXml/item1.xml')]),
'customXml/_rels/item1.xml.rels':rels([('rId1','customXmlProps','itemProps1.xml')]),
'customXml/itemProps1.xml':xml('<ds:datastoreItem xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml" ds:itemID="{DB1B7A20-19A5-50D6-A313-ED448D300CDD}"><ds:schemaRefs><ds:schemaRef ds:uri="https://diagramengine.local/pptx/v1"/></ds:schemaRefs></ds:datastoreItem>'),
'ppt/slideMasters/_rels/slideMaster1.xml.rels':rels([('rId1','slideLayout','../slideLayouts/slideLayout1.xml'),('rId2','theme','../theme/theme1.xml')]),
'ppt/slideLayouts/_rels/slideLayout1.xml.rels':rels([('rId1','slideMaster','../slideMasters/slideMaster1.xml')]),
'ppt/slides/_rels/slide1.xml.rels':rels([('rId1','slideLayout','../slideLayouts/slideLayout1.xml')]),
'ppt/slideMasters/slideMaster1.xml':xml(f'<p:sldMaster xmlns:a="{A}" xmlns:r="{R}" xmlns:p="{P}"><p:cSld><p:spTree>{empty}</p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>'),
'ppt/slideLayouts/slideLayout1.xml':xml(f'<p:sldLayout xmlns:a="{A}" xmlns:r="{R}" xmlns:p="{P}" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>{empty}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>')}
colors={'dk1':'203448','lt1':'FFFFFF','dk2':'10212C','lt2':'F4F7FB','accent1':'087F8C','accent2':'67D9DC','accent3':'526B80','accent4':'D6E0EA','accent5':'193441','accent6':'E8F1F7','hlink':'087F8C','folHlink':'526B80'}
fill='<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
parts['ppt/theme/theme1.xml']=xml(f'<a:theme xmlns:a="{A}" name="DiagramEngine"><a:themeElements><a:clrScheme name="DiagramEngine">'+''.join(f'<a:{k}><a:srgbClr val="{v}"/></a:{k}>' for k,v in colors.items())+'</a:clrScheme><a:fontScheme name="DiagramEngine"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="DiagramEngine"><a:fillStyleLst>'+fill*3+'</a:fillStyleLst><a:lnStyleLst>'+('<a:ln w="9525">'+fill+'<a:prstDash val="solid"/></a:ln>')*3+'</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst>'+fill*3+'</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>')
(q/'template.json').write_text(json.dumps(parts,indent=2),encoding='utf8')
p=r/'python/diagramengine/assets/pptx';p.mkdir(exist_ok=True);(p/'template.json').write_bytes((q/'template.json').read_bytes())
