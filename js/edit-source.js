import {equalNative} from './model';

export function matchesEditSource(baseline,snapshot){
 if(baseline.openVersion!==snapshot.openVersion)return false;
 if(baseline.source===snapshot.doc)return true;
 // Navigation can settle while an edit is staged. It does not change the edit source.
 const {ViewportParams:beforeView,...before}=baseline.source;
 const {ViewportParams:currentView,...current}=snapshot.doc;
 return equalNative(before,current);
}

