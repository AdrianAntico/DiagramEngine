param([Parameter(Mandatory=$true)][string]$base)
$ErrorActionPreference='Stop'
$base=(Resolve-Path -LiteralPath $base).Path
$app=New-Object -ComObject PowerPoint.Application
try {
 foreach($name in @('architecture','process','hierarchy','scientific')){foreach($language in @('python','r')){
  $stem="$name-$language";$native=Get-Content -LiteralPath "$base/$name.json" -Raw | ConvertFrom-Json
  $firstLeaf=($native.nodes | Where-Object {$_.NodeParams.shape -ne 'group'} | Select-Object -First 1).id
  $target='DE node '+$(if($firstLeaf -is [string]){'s:'}else{'n:'})+[string]$firstLeaf
  $pres=$app.Presentations.Open("$base\$stem.pptx",0,0,0)
  try {
   $pres.Slides.Item(1).Export("$base\$stem-office.png",'PNG',1600,[int](1600*$pres.PageSetup.SlideHeight/$pres.PageSetup.SlideWidth))
   $result=@{nodes=0;connectors=0;groups=0;captions=0;attached=$true;nativeEdit=$false}
   function Check-Shapes($shapes){foreach($shape in $shapes){
    if($shape.Type -eq 6){$result.groups++;Check-Shapes $shape.GroupItems}
    if($shape.Connector -eq -1){$result.connectors++;if($shape.ConnectorFormat.BeginConnected -ne -1 -or $shape.ConnectorFormat.EndConnected -ne -1){$result.attached=$false}}
    if($shape.Name.StartsWith('DE node ')){$result.nodes++}
    if($shape.Name.StartsWith('DE edge label ')){$result.captions++}
    if($shape.Name -eq $target){$shape.TextFrame.TextRange.Text=$shape.TextFrame.TextRange.Text+' / Office edit';$shape.Left=$shape.Left+4;$shape.Fill.ForeColor.RGB=0xBBDDEE;$result.nativeEdit=$true}
   }}
   Check-Shapes $pres.Slides.Item(1).Shapes
   if(!$result.attached -or !$result.nativeEdit -or $result.connectors -ne $native.edges.Count){throw 'Native object/attachment/editability mismatch'}
   $pres.SaveAs("$base\$stem-office-edited.pptx",24)
   $pres.Slides.Item(1).Export("$base\$stem-office-edited.png",'PNG',1600,[int](1600*$pres.PageSetup.SlideHeight/$pres.PageSetup.SlideWidth))
   $result | ConvertTo-Json | Set-Content -LiteralPath "$base\$stem-office.json" -Encoding ASCII
  }finally{$pres.Close()}
 }}
}finally{$app.Quit()}
