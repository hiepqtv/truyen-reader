'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function harness(native=true){
  const posts=[],timers=new Map(),elements={};let timerID=0;
  const context={Map,Object,Promise,Date,JSON,Error,TextDecoder,Uint8Array,atob,
    setTimeout(fn){timers.set(++timerID,fn);return timerID;},clearTimeout(id){timers.delete(id);},
    document:{getElementById:id=>elements[id]||=(id==='epubQTInstall'?{disabled:false,textContent:''}:{})}};
  if(native)context.webkit={messageHandlers:{hbookQT:{postMessage:p=>posts.push(p)}}};
  vm.runInNewContext(fs.readFileSync('qt/qt-bridge.js','utf8'),context);
  const receive=p=>context.HbookQT.receive(Buffer.from(JSON.stringify(p)).toString('base64'));
  return {api:context.HbookQT,posts,timers,elements,receive};
}
test('QT bridge correlates progress/results and ignores stale or duplicate native packets',async()=>{
  const x=harness(),progress=[];
  const request=x.api.request({entries:[{id:7,text:'原文'}],style:'hd',onProgress:d=>progress.push(d.done)});
  assert.equal(x.posts[0].action,'draft');assert.equal(x.posts[0].requestId,request.id);
  x.receive({action:'progress',requestId:'stale',done:99});
  x.receive({action:'progress',requestId:request.id,done:1});assert.deepEqual(progress,[1]);
  const data={action:'draft',requestId:request.id,version:x.api.version,translations:[{id:7,text:'Bản nháp'}]};
  x.receive(data);assert.deepEqual((await request.promise).translations,data.translations);assert.equal(x.timers.size,0);
  x.receive({action:'draft',requestId:request.id,error:'late'});assert.equal(x.posts.length,1);
});
test('QT cancellation and timeout release pending work and notify only the local service',async()=>{
  const x=harness(),first=x.api.request({entries:[{id:1,text:'原文'}]});
  const rejected=assert.rejects(first.promise,/hủy/);x.api.cancel(first.id);await rejected;
  assert.equal(x.posts.at(-1).action,'cancel');assert.equal(x.timers.size,0);
  const next=x.api.request({entries:[{id:2,text:'原文'}]});const timeout=assert.rejects(next.promise,/hủy/);
  [...x.timers.values()][0]();await timeout;assert.equal(x.timers.size,0);
  assert.equal(x.posts.some(p=>p.action==='translate'),false);
});
test('QT assets install only on explicit action and do not mutate reading or prompt settings',async()=>{
  const x=harness();assert.equal(x.posts.length,0);x.api.status();assert.equal(x.posts.at(-1).action,'status');
  x.receive({action:'status',ready:false,installing:false});assert.equal(x.api.ready,false);
  assert.equal(x.posts.filter(p=>p.action==='install').length,0);
  x.api.install();assert.equal(x.posts.at(-1).action,'install');
  x.receive({action:'status',ready:false,installing:true,message:'Tải…'});assert.equal(x.elements.epubQTInstall.disabled,true);
  x.receive({action:'status',ready:true,installing:false});assert.equal(x.api.ready,true);assert.equal(x.elements.epubQTInstall.disabled,false);
  const unsupported=harness(false).api;await assert.rejects(unsupported.request({entries:[]}).promise,/runtime/);
});
test('Dictionary-only status and lookup do not require a model or accept draft packets as reference results',async()=>{
  const x=harness();x.receive({action:'status',ready:false,dictionaryReady:true,installing:false});
  assert.equal(x.api.ready,false);assert.equal(x.api.dictionaryReady,true);assert.match(x.elements.epubQTDataStatus.textContent,/Từ điển QT/);
  const request=x.api.lookup({text:'机甲',terms:[{source:'机甲'}]});assert.equal(x.posts.at(-1).action,'lookup');
  x.receive({action:'draft',requestId:request.id,translations:[]});assert.equal(x.timers.size,1);
  x.receive({action:'lookup',requestId:request.id,terms:[],version:x.api.referenceVersion});
  assert.equal((await request.promise).version,x.api.referenceVersion);assert.equal(x.timers.size,0);
  x.api.installDictionary();assert.equal(x.posts.at(-1).action,'installDictionary');
  const missing=harness(false);await assert.rejects(missing.api.lookup({text:'机甲'}).promise,/tra từ/);
});
