// Run after package-windows.mjs. Enumerate the payload at build time so
// uninstall can leave user-created files and the separate profile alone.
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
if(process.platform!=='win32'||!process.argv[3])throw Error('Use node studio/setup-windows.mjs PORTABLE NEW_SETUP_EXE');
const source=resolve(process.argv[2]),out=resolve(process.argv[3]);
const {version}=JSON.parse(readFileSync(join(source,'resources/app/package.json')));
const runtime=join(source,'resources','runtime');
if(readdirSync(join(source,'resources')).includes('runtime')){
  if(readdirSync(runtime).join(',')!=='python')throw Error('Only the isolated Python runtime is permitted.');
  execFileSync(process.execPath,[fileURLToPath(new URL('./verify-runtime.mjs',import.meta.url)),runtime,join(source,'resources/app/dist/runtime.js')],{stdio:'inherit'});
}
if(version!=='0.3.0')
  throw Error('Expected the 0.3.0 Preview package.');
const label='Diagram Studio 0.3.0 Preview', key='Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\DiagramStudioPreview030';
const safe=s=>{if(/["$\r\n]/.test(s))throw Error('Unsupported path: '+s);return s;};
const add=[],remove=[];
function walk(rel){
  const dest='$INSTDIR'+(rel?'\\'+rel:'');
  add.push('SetOutPath "'+dest+'"');
  remove.unshift('RMDir "'+dest+'"');
  for(const f of readdirSync(join(source,rel),{withFileTypes:true})){
    const path=join(rel,safe(f.name));
    if(f.isDirectory())walk(path);
    else if(f.isFile()){
      add.push('SetOutPath "'+dest+'"','File "'+safe(join(source,path))+'"');
      remove.unshift('Delete "$INSTDIR\\'+path+'"');
    }else throw Error('Unexpected link '+path);
  }
}
walk('');
const script=out+'.nsi';
const lines=[
'Unicode true','RequestExecutionLevel user','SetCompressor /SOLID zlib',
'Name "'+label+'"','OutFile "'+safe(out)+'"',
'InstallDir "$LOCALAPPDATA\\Programs\\'+label+'"',
'Page license','LicenseData "'+safe(join(source,'resources/app/LICENSE'))+'"',
'Page instfiles','UninstPage uninstConfirm','UninstPage instfiles',
'Section','IfFileExists "$INSTDIR\\*.*" 0 newdir',
'MessageBox MB_OK|MB_ICONSTOP "This preview folder exists. Uninstall this preview or choose a new folder." /SD IDOK',
'Abort','newdir:','ClearErrors',...add,'IfErrors 0 copied','Abort "Copy failed. Check free space and write permissions."','copied:',
'WriteUninstaller "$INSTDIR\\Uninstall.exe"',
'IfSilent done',
'CreateShortcut "$SMPROGRAMS\\'+label+'.lnk" "$INSTDIR\\DiagramEngine Studio.exe"',
'WriteRegStr HKCU "'+key+'" "DisplayName" "'+label+'"',
'WriteRegStr HKCU "'+key+'" "DisplayVersion" "0.3.0"',
'WriteRegStr HKCU "'+key+'" "UninstallString" \'\"$INSTDIR\\Uninstall.exe\"\'',
'MessageBox MB_YESNO "Open '+label+'?" IDNO done',
'Exec \'"$INSTDIR\\DiagramEngine Studio.exe"\'',
'done:','SectionEnd','Section "Uninstall"',
'ReadRegStr $0 HKCU "'+key+'" "UninstallString"',
'StrCmp $0 \'"$INSTDIR\\Uninstall.exe"\' 0 keep',
'Delete "$SMPROGRAMS\\'+label+'.lnk"','DeleteRegKey HKCU "'+key+'"','keep:',
'Delete "$INSTDIR\\Uninstall.exe"',...remove,'SectionEnd'];
writeFileSync(script,lines.join('\r\n'),{flag:'wx'});
execFileSync(process.env.MAKENSIS||'makensis.exe',['/V2',script],{stdio:'inherit'});
