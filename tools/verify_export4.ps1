param([Parameter(Mandatory=$true)][string]$base,[switch]$IncludeParent)
$ErrorActionPreference='Stop'
$base=$base.Replace('/','\')
$app=New-Object -ComObject PowerPoint.Application
$names=@('python','r');if($IncludeParent){$names+='parent/python'}
try{foreach($name in $names){
 $pres=$app.Presentations.Open("$base\$($name.Replace('/','\')).pptx",0,0,0)
 try{
  $pres.Slides.Item(1).Export("$base\$($name.Replace('/','-'))-powerpoint.png",'PNG',1600,[int](1600*$pres.PageSetup.SlideHeight/$pres.PageSetup.SlideWidth))
  $result=@{groups=0;connectors=0;captions=0;offSlideCaptions=0;editable=$false;attachments=$true}
  function Check-Shapes($shapes,$ox=0,$oy=0){foreach($shape in $shapes){
   if($shape.Type -eq 6){$result.groups++;Check-Shapes $shape.GroupItems}
   if($shape.Connector -eq -1){$result.connectors++;if($shape.ConnectorFormat.BeginConnected -ne -1 -or $shape.ConnectorFormat.EndConnected -ne -1){$result.attachments=$false}}
   if($shape.Name.StartsWith('DE edge label ')){$result.captions++;if($shape.Left -lt 0 -or $shape.Top -lt 0 -or $shape.Left+$shape.Width -gt $pres.PageSetup.SlideWidth+0.1 -or $shape.Top+$shape.Height -gt $pres.PageSetup.SlideHeight+0.1){$result.offSlideCaptions++};$shape.TextFrame.TextRange.Text=$shape.TextFrame.TextRange.Text+' / editable';$result.editable=$true}
  }}
  Check-Shapes $pres.Slides.Item(1).Shapes
  $result.slideWidth=$pres.PageSetup.SlideWidth;$result.slideHeight=$pres.PageSetup.SlideHeight
  $result | ConvertTo-Json | Set-Content "$base\$($name.Replace('/','-'))-office.json"
  if($name -notlike 'parent/*'){
   if(!$result.attachments -or !$result.editable -or $result.connectors -ne 2 -or $result.offSlideCaptions -ne 0){throw 'Native editability/geometry failed'}
   $group=$pres.Slides.Item(1).Shapes.Item('DE group s:group')
   $node=$group.GroupItems.Item('DE node n:1');$node.Left=$node.Left+8;$node.Fill.ForeColor.RGB=0xBBDDEE
   $pres.SaveAs("$base\$name-office-edited.pptx",24)
   $pres.Slides.Item(1).Export("$base\$name-office-edited.png",'PNG',1600,[int](1600*$pres.PageSetup.SlideHeight/$pres.PageSetup.SlideWidth))
  }
 }finally{$pres.Close()}
}}finally{$app.Quit()}
