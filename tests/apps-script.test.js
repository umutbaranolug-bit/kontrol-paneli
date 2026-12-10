// Mock-Drive test of apps-script/Code.gs inbox functions
const fs=require('fs'); const src=fs.readFileSync(require('path').join(__dirname,'..','apps-script','Code.gs'),'utf8');
const mk=(id,owner,extra={})=>Object.assign({id,owner,trashed:false},extra);
const me='me@x';
const files=[mk('f1',me,{name:'a.json',text:'[1]'}),mk('f2','evil@x',{name:'b.json',text:'[2]'}),mk('f3',me,{name:'c.json',text:'[3]',trashed:true})];
const evilFiles=[mk('e1','evil@x',{name:'e.json',text:'[9]'})];
const iter=a=>{let i=0;return{hasNext:()=>i<a.length,next:()=>a[i++]}};
const fileObj=f=>({getId:()=>f.id,getName:()=>f.name,isTrashed:()=>f.trashed,setTrashed:v=>f.trashed=v,getOwner:()=>({getEmail:()=>f.owner}),getSize:()=>f.text.length,getDateCreated:()=>new Date('2026-12-10'),getBlob:()=>({getDataAsString:()=>f.text})});
const folder=(owner,fs_)=>({isTrashed:()=>false,getOwner:()=>({getEmail:()=>owner}),getFiles:()=>iter(fs_.map(fileObj))});
const env={DriveApp:{getFoldersByName:n=>iter(n==='kontrol-paneli-inbox'?[folder(me,files),folder('evil@x',evilFiles)]:[])},Session:{getEffectiveUser:()=>({getEmail:()=>me})},
 ContentService:{createTextOutput:t=>({t,setMimeType(){return this}}),MimeType:{JSON:'json'}},PropertiesService:{},LockService:{},SpreadsheetApp:{},MimeType:{},Logger:{log(){}}};
const fn=new Function(...Object.keys(env),src+';return {inbox_,inboxCleanup_,doGet};');
const g=fn(...Object.values(env));
const assert=require('assert');
const r=g.inbox_();
assert.strictEqual(r.kind,'claude-inbox'); assert.deepStrictEqual(r.items.map(x=>x.id),['f1']);   // başkasının dosyası/klasörü ve çöptekiler okunmaz
assert.strictEqual(JSON.parse(g.doGet({parameter:{inbox:'1'}}).t).items.length,1);
g.inboxCleanup_(JSON.stringify({data:{inboxDone:[{id:'f1',t:1},{id:'e1',t:1}]}}));
assert.deepStrictEqual(files.map(f=>f.trashed),[true,false,true]); assert.strictEqual(evilFiles[0].trashed,false);
g.inboxCleanup_(JSON.stringify({data:{}}));
console.log('apps-script: 5 ok');
