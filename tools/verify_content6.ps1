param([Parameter(Mandatory=$true)][string]$base)
$ErrorActionPreference='Stop'
$base=(Resolve-Path -LiteralPath $base).Path
$prior=@(Get-Process POWERPNT -ErrorAction SilentlyContinue).Id
$app=New-Object -ComObject PowerPoint.Application
try {
 foreach($language in @('python','r')){
  $stem="technical-$language";$native=Get-Content -LiteralPath "$base/$stem.json" -Raw | ConvertFrom-Json
  $pres=$app.Presentations.Open("$base\$stem.pptx",0,0,0)
  try {
   $pres.Slides.Item(1).Export("$base\$stem-office6.png",'PNG',1600,[int](1600*$pres.PageSetup.SlideHeight/$pres.PageSetup.SlideWidth))
   $result=@{nodes=0;connectors=0;groups=0;bodies=0;attached=$true;bodyEdit=$false;groupEdit=$false}
   function Check-Shapes($shapes){foreach($shape in $shapes){
    if($shape.Type -eq 6){$result.groups++;Check-Shapes $shape.GroupItems;if(!$result.groupEdit){$shape.Left=$shape.Left+4;$result.groupEdit=$true}}
    if($shape.Connector -eq -1){$result.connectors++;if($shape.ConnectorFormat.BeginConnected -ne -1 -or $shape.ConnectorFormat.EndConnected -ne -1){$result.attached=$false}}
    if($shape.Name.StartsWith('DE node ')){$result.nodes++}
    if($shape.Name.StartsWith('DE details ')){$result.bodies++;if(!$result.bodyEdit){if($shape.TextFrame.HasText -ne -1){throw 'Compartment text is not native editable text'};$shape.TextFrame.TextRange.Text=$shape.TextFrame.TextRange.Text+' / Office edit';$result.bodyEdit=$true}}
   }}
   Check-Shapes $pres.Slides.Item(1).Shapes
   if(!$result.attached -or !$result.bodyEdit -or !$result.groupEdit -or $result.connectors -ne $native.edges.Count -or $result.nodes -ne $native.nodes.Count){throw 'Native technical object/attachment/editability mismatch'}
   $pres.SaveAs("$base\$stem-office6-edited.pptx",24)
   $pres.Slides.Item(1).Export("$base\$stem-office6-edited.png",'PNG',1600,[int](1600*$pres.PageSetup.SlideHeight/$pres.PageSetup.SlideWidth))
   $result | ConvertTo-Json | Set-Content -LiteralPath "$base\$stem-office6.json" -Encoding ASCII
  }finally{$pres.Close()}
 }
}finally{if($prior.Count -eq 0 -and $app.Presentations.Count -eq 0){$app.Quit()}}
