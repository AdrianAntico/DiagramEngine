import {createHash} from 'node:crypto';
import {stringifyData} from './model';

// Object key order varies across hosts. Array order and exact native
// binary64 values still participate in receipts.
export function nativeFingerprint(document) {
 const canonical=value=>{
  if(Array.isArray(value)) return value.map(canonical);
  if(value!==null&&typeof value==='object')
   return Object.fromEntries(Object.keys(value).sort().map(field=>[field,canonical(value[field])]));
  return value;
 };
 return createHash('sha256').update(stringifyData(canonical(document))).digest('hex');
}
