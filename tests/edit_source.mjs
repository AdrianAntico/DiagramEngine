import assert from 'node:assert/strict';
import {matchesEditSource} from '../js/edit-source';
const source={id:'diagram',nodes:[{id:1,label:'Start',metadata:{zero:-0}}],edges:[],
 ThemeParams:{background:'#ffffff'},ViewportParams:{x:0,y:0,zoom:1}};
const preview={source,revision:4,openVersion:2};
const state=(doc=source,revision=5,openVersion=2)=>({doc,revision,openVersion});
assert.ok(matchesEditSource(preview,state(source,4)));
assert.ok(matchesEditSource(preview,state({...source,ViewportParams:{x:25,y:30,zoom:.8}})));
for(const doc of [
 {...source,title:'Changed'},
 {...source,id:'other'},
 {...source,nodes:[{...source.nodes[0],NodeParams:{parent:'container'}}]},
 {...source,nodes:[{...source.nodes[0],ports:[{id:'port',side:'left'}]}]},
 {...source,nodes:[{...source.nodes[0],NodeParams:{x:1}}]},
 {...source,edges:[{id:'link',source:1,target:'other'}]},
 {...source,LayoutParams:{direction:'TB'}},
 {...source,metadata:{note:'changed'}},
 {...source,nodes:[{...source.nodes[0],label:'Changed'}]},
 {...source,ThemeParams:{background:'#000000'}},
 {...source,nodes:[{...source.nodes[0],metadata:{zero:0}}]},
]){
 assert.equal(matchesEditSource(preview,state(doc)),false);
 assert.equal(matchesEditSource(preview,state(doc,4)),false);
}
assert.equal(matchesEditSource(preview,state(source,4,3)),false);
console.log('25 staged edit source guards passed');
