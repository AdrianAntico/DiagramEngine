import React,{useState} from 'react';
import {createPortal} from 'react-dom';
import {compileMotion,replaceMotion,sampleMotion} from './motion';
import {MotionEditor} from './MotionEditor';
import {MotionPlayer} from './MotionPlayer';

export function attachMotionHost(api,{read,revision,edit,copy,commit,fail}) {
 api.EvaluateMotion=(time,parameters={},signals={})=>sampleMotion(compileMotion(read()),time,parameters,signals);
 api.WithMotion=(timeline,expectedRevision=null)=>{
  edit();
  if(expectedRevision!==null&&expectedRevision!==revision())fail('Stale revision; inspect before editing');
  return commit(replaceMotion(read(),timeline===null?null:copy(timeline)));
 };
}

export function MotionExtension({canPlay,canEdit,store,api,Dialog,downloadFrame}) {
 const [active,setActive]=useState(null);
 const open=(kind,event)=>setActive({kind,trigger:event.currentTarget,
  portal:event.currentTarget.closest('.de-app'),snapshot:kind==='edit'?store.snapshot():store.get()});
 const close=()=>{
  const trigger=active?.trigger;
  setActive(null);
  requestAnimationFrame(()=>trigger?.focus({preventScroll:true}));
 };
 return <>
  {canPlay&&<button type="button" data-studio-command="Diagram" onClick={event=>open('play',event)}>Motion</button>}
  {canEdit&&<button type="button" data-studio-command="Diagram" onClick={event=>open('edit',event)}>Edit motion</button>}
  {active&&createPortal(active.kind==='edit'?
   <Dialog label="Edit motion" className="de-motion-dialog" cancel={close}>
    <header><strong>Edit motion</strong></header>
    <MotionEditor document={active.snapshot.doc} selection={active.snapshot.selection} onCancel={close}
     onSave={timeline=>{api.WithMotion(timeline,active.snapshot.revision);close();}}/>
   </Dialog>:
   <Dialog label="Motion preview" className="de-motion-dialog" cancel={close}>
    <header><strong>Motion preview</strong><button type="button" onClick={close}>Close motion</button></header>
    <MotionPlayer document={active.snapshot} api={api} downloadFrame={downloadFrame}/>
   </Dialog>,active.portal)}
 </>;
}
