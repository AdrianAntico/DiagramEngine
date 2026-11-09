param([Parameter(Mandatory=$true)][string]$base)
$ErrorActionPreference='Stop'
$base=(Resolve-Path -LiteralPath $base).Path
$app=New-Object -ComObject PowerPoint.Application
try {
 foreach($name in @('python','r')) {
  $pres=$app.Presentations.Open("$base\$name.pptx",0,0,0)
  try {
   $pres.Slides.Item(1).Export("$base\$name-powerpoint.png",'PNG',1600,[int](1600*$pres.PageSetup.SlideHeight/$pres.PageSetup.SlideWidth))
   $count=@{shapes=0;groups=0;connectors=0;text=0}
   function Inspect-Shapes($shapes){foreach($shape in $shapes){$count.shapes++;if($shape.Type -eq 6){$count.groups++;Inspect-Shapes $shape.GroupItems};if($shape.Connector -eq -1){$count.connectors++};if($shape.HasTextFrame -eq -1){if($shape.TextFrame.HasText -eq -1){$count.text++}}}}
   Inspect-Shapes $pres.Slides.Item(1).Shapes
   # COM flattens GroupItems enumeration; inspect_pptx.py checks nested XML groups.
   $count | ConvertTo-Json | Write-Output
   if($count.groups -lt 1 -or $count.connectors -ne 3){throw 'Native object counts wrong'}
   $group=$pres.Slides.Item(1).Shapes.Item('DE group s:group')
   $node=$group.GroupItems.Item('DE node n:1')
   $before=$node.TextFrame.TextRange.Text
   $node.TextFrame.TextRange.Text='Edited directly in PowerPoint'
   $node.Left=$node.Left+8
   $node.Fill.ForeColor.RGB=0xBBDDEE
   $cross=$pres.Slides.Item(1).Shapes.Item('DE edge s:e3')
   if($cross.ConnectorFormat.BeginConnected -ne -1 -or $cross.ConnectorFormat.EndConnected -ne -1){throw 'Cross-group connector attachment lost'}
   $count.crossGroupEndpointsAttached=$true
   $count.crossGroupSource=$cross.ConnectorFormat.BeginConnectedShape.Name
   $group.GroupItems.Item('DE node s:out').Left=$group.GroupItems.Item('DE node s:out').Left+8
   $pres.SaveAs("$base\$name-edited.pptx",24)
   $pres.Slides.Item(1).Export("$base\$name-edited-powerpoint.png",'PNG',1600,[int](1600*$pres.PageSetup.SlideHeight/$pres.PageSetup.SlideWidth))
   $count.originalLabel=$before;$count.nativeTextEdit=$node.TextFrame.TextRange.Text;$count.moveAndFillEdited=$true
   $count | ConvertTo-Json | Set-Content "$base\$name-powerpoint-check.json"
  }finally{$pres.Close()}
 }
}finally{$app.Quit()}
