// Mock-Drive test of the widget summary file written by doPost
const fs=require('fs'), assert=require('assert');
const src=fs.readFileSync(require('path').join(__dirname,'..','apps-script','Code.gs'),'utf8');
const files={}, props={SYNC_FILE_ID:'s'}; let n=0, writes=0, fail=false;
const mk=(id,text)=>files[id]={text,trashed:false,getId:()=>id,isTrashed(){return this.trashed},setContent(t){this.text=t;writes++},getBlob(){return{getDataAsString:()=>this.text}}};
mk('s','{}');
const env={DriveApp:{getFileById:id=>files[id],createFile:(name,t)=>{if(fail)throw new Error('quota');return mk('w'+(++n),t)},getFoldersByName:()=>({hasNext:()=>false})},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v})},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 Session:{getEffectiveUser:()=>({getEmail:()=>'me'})},ContentService:{createTextOutput:t=>({t,setMimeType(){return this}}),MimeType:{}},SpreadsheetApp:{},MimeType:{},Logger:{log(){}}};
const g=new Function(...Object.keys(env),src+';return {doPost};')(...Object.values(env));
const log={}; for(let i=10;i<30;i++) log['2026-12-'+i]=i;
const body=JSON.stringify({data:{deadlines:[{id:1,title:'A Final',date:'2027-01-07',type:'exam'},{id:2,title:'B',date:'2027-01-01',done:true}],
 triage:{1:[{id:9,topic:'x'.repeat(300),color:'r'}],2:[{topic:'y',color:'r'}]},focusLog:log,mistakes:[{note:'secret'.repeat(50000)}],courses:[{code:'A 1',pri:1.6,comps:[{n:'Final',w:40,date:'',s:'90'}]}],chrono:{phase:'idle',tagLog:1},settings:{planOv:{'2026-12-26':1},other:1}}});
const post=()=>g.doPost({postData:{contents:body}}).t;
fail=true; assert.strictEqual(post(),'{"ok":true}');   // özet yazılamasa da sync başarılı
fail=false; post();
const d=JSON.parse(files[props.WIDGET_FILE_ID].text).data;
assert.deepStrictEqual(d.deadlines.map(x=>x.id),[1]); assert.strictEqual(d.triage[1][0].topic.length,160); assert.ok(!d.triage[2]&&!d.mistakes);
assert.strictEqual(Object.keys(d.focusLog).length,8); assert.ok(files[props.WIDGET_FILE_ID].text.length<2000);
writes=0; post(); assert.strictEqual(writes,1);   // yalnızca sync dosyası; özet değişmedi
files[props.WIDGET_FILE_ID].trashed=true; post(); assert.strictEqual(n,2);
console.log('apps-script widget: ok');
