'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const src=fs.readFileSync('epub.js','utf8');
const native=fs.readFileSync('ios/ReaderViewController.swift','utf8');
const html=fs.readFileSync('index.html','utf8');
const workflow=fs.readFileSync('.github/workflows/build-safari-extension.yml','utf8');
const start=src.indexOf('function aiIsChinese('),end=src.indexOf('let aiBook=null',start);
const f=vm.runInNewContext(src.slice(start,end)+'\n({aiIsChinese,aiBookTerms,aiLocalBookTerms,aiBuildTranslationParts,aiDecodeTranslation,aiAssemble,aiTranslationInstructions,aiFingerprint,aiPromptFor,aiInspectTranslation,aiPlanRepair,aiMergeRepair,aiProtectCodes,aiRestoreCodes,aiCheckCodes,aiRestoreWork,aiQTDraftText,aiQTDraftSignature,aiDirectPrefs,aiReferenceText})');
const data={index:0,chapter:'第1章 从矿星开始',body:'第1章 从矿星开始\n\n秦铮看着曦辉LY2-01机甲。\n\n“开始！”'};

function capacityHarness(){
  const clock={now:10000},posts=[],elements={},prefs={auto:true,prefetch:true};
  const book={id:'book',epubIndex:1,aiPrompt:'keep',aiDictionary:'名=Tên'};
  const job={book,index:1,parts:[{source:'已完成'},{source:'待翻译'}],partNo:1,results:[[{id:0,text:'Đã dịch'}]],repair:{group:{entries:[{id:2,text:'待翻译'}],source:'待翻译'},accepted:[{id:1,text:'Đã giữ'}]},signature:'checkpoint',prefs:{translationSpeed:'quality'},model:'gemini-3.5-flash-lite',started:clock.now,requestId:'original',received:0,metrics:{calls:0,tokens:0,thoughts:0}};
  const context={Date:{now:()=>clock.now},Math,Number,JSON,TextDecoder,Uint8Array,atob,
    document:{hidden:false},window:{hbookAISaveBooks:()=>{}},
    aiEl:id=>elements[id] ||= {},aiPost:p=>{posts.push(p);return true;},
    aiStatus:()=>{},aiBanner:()=>{},aiQuotaMessage:()=>'',aiFlushConfig:()=>{},clearInterval:()=>{},
    aiActive:()=>book,aiVisible:()=>true,aiAutoEnabled:()=>prefs.auto,aiPrefs:()=>prefs,
    aiGlossaryEnabled:()=>true,aiPromptFor:()=>({system:'same system',prompt:'same remaining part'})};
  const begin=src.indexOf('function aiSetBusy('),end=src.indexOf('function aiStart(',begin);
  const receive=src.slice(src.indexOf('function aiReceive('),src.indexOf('async function aiOpen('));
  const h=vm.runInNewContext('let aiJob=null,aiTicker=1,aiPending=null,aiPrefetchEpoch=0,aiBlock="",aiQuotaBlockedUntil=0;\n'+src.slice(begin,end)+receive+'\n({set:j=>aiJob=j,job:()=>aiJob,aiQueueCapacityRetry,aiResumeCapacityRetry,aiProgress,aiCancel,aiHandleVisibility,aiReceive,aiSendPart})',context);
  h.set(job);
  return {h,clock,posts,book,job,prefs,context,elements,receive:d=>h.aiReceive(Buffer.from(JSON.stringify(d)).toString('base64'))};
}

function settingsHarness(){
  const ids=['epubAIScreen','epubAISave','epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary','epubAIUseGlossary','epubAIDictionaryStatus','epubAIConfigBook','epubAIModel','epubAITranslationSpeed','epubAITransport','epubAIAuto','epubAIPrefetch','epubQTEnabled','epubQTStyle','epubQTCommonNames','epubQTReference'];
  const fields=Object.fromEntries(ids.map(id=>[id,{value:'',checked:true,disabled:false,classList:{hidden:false,contains(){return this.hidden;},add(){this.hidden=true;}}}]));
  const prefs={model:'gemini-3.5-flash-lite',translationSpeed:'quality',translationTransport:'stream',glossary:true};
  const book={id:'settings-book',type:'epub',epubIndex:0,aiPrompt:'Keep prompt',aiDictionary:'名=Tên'};
  const events=[];
  const ctx={aiBook:book,aiJob:{prefetch:true,capacityWaitingUntil:123},aiEl:id=>fields[id],aiPrefs:()=>prefs,aiDefaultTranslation:'Default',aiDefaultModel:'gemini-3.6-flash',
    aiStopPaste(){},aiTextFields:{},aiBookTerms:f.aiBookTerms,aiGlossaryEnabled:b=>(b.aiGlossaryEnabled??prefs.glossary)!==false,
    aiStatus:s=>events.push({status:s}),aiCancel:()=>{events.push({cancel:true});ctx.aiJob=null;},aiPost:p=>events.push({post:p}),
    document:{activeElement:{blur(){}}},confirm:()=>false,
    window:{hbookAISetPrefs:change=>{events.push({shared:change});Object.assign(prefs,change);},hbookAISaveBooks:()=>events.push({book:true})}};
  const a=src.indexOf('function aiConfigVisible('),b=src.indexOf('let aiKeySnapshot',a);
  const h=vm.runInNewContext(src.slice(a,b)+'\n({aiLoadSharedConfig,aiLoadBookConfig,aiConfigChanged,aiConfigHasChanges,aiFlushConfig,aiCloseConfig})',ctx);
  h.aiLoadBookConfig(book);h.aiLoadSharedConfig();h.aiConfigChanged();
  return {h,ctx,prefs,book,fields,events};
}

function qtHarness(){
  const x=capacityHarness(),parts=f.aiBuildTranslationParts(data),requests=[];
  Object.assign(x.job,{data,parts,partNo:0,results:[null],repair:null,index:0,signature:'qt-signature',qtDrafts:null});
  x.book.epubIndex=0;x.book.aiDictionary='秦铮=Tần Tranh';x.job.prefs.qtDraft=true;
  x.job.prefs.qtStyle='hd';x.job.prefs.translationSystem='Giữ tên, dùng hắn và tôi.';
  const service={version:'qt6-dict20261208',request(packet){
    let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
    const request={id:'local-'+requests.length,packet,resolve,reject};requests.push(request);return {id:request.id,promise};
  },cancel(id){const request=requests.find(r=>r.id===id);if(request)request.reject(Error('cancelled'));}};
  x.context.window.HbookQT=service;
  Object.assign(x.context,{aiBookTerms:f.aiBookTerms,aiPromptFor:f.aiPromptFor,aiQTDraftText:f.aiQTDraftText,aiQTDraftSignature:f.aiQTDraftSignature});
  x.validReply=()=>({version:service.version,translations:[{id:0,text:'Chương 1: Từ khoáng tinh'},{id:1,text:'Tần Tranh nhìn cỗ cơ giáp Hi Huy LY2-01.'},{id:2,text:'“Bắt đầu!”'}],terms:[{source:'秦铮',target:'Tần Tranh'}],neural:2,fallback:0});
  return {...x,requests,service};
}

function referenceHarness(){
  const x=qtHarness();x.job.prefs.qtDraft=false;x.job.prefs.qtReference=true;
  x.service.referenceVersion='qt-ref1-dict20261208';
  x.service.lookup=packet=>{
    let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
    const request={id:'lookup-'+x.requests.length,packet,resolve,reject};x.requests.push(request);return {id:request.id,promise};
  };
  x.service.request=()=>{throw Error('Reference mode must never run the QT model.');};
  x.context.aiFingerprint=f.aiFingerprint;
  x.reply=()=>({version:x.service.referenceVersion,terms:[{source:'机甲',target:'cơ giáp / Robot / giáp máy',kind:'term'},{source:'秦铮',target:'Sai tên',kind:'name'}]});
  return x;
}

test('QT reference sends intact source and private glossary to direct Gemini without running QT inference or changing saved data',async()=>{
  const x=referenceHarness();x.book.aiGlossaryEnabled=false;
  const before=JSON.stringify({book:x.book,prefs:x.job.prefs});
  x.h.aiSendPart();assert.equal(x.posts.length,0);assert.equal(x.requests.length,1);
  assert.equal(x.requests[0].packet.text,x.job.parts[0].source);assert.equal(x.requests[0].packet.terms[0].source,'秦铮');
  x.requests[0].resolve(x.reply());await new Promise(setImmediate);
  assert.equal(x.posts.length,1);const out=x.posts[0];
  assert.equal(out.editorOnly,false);assert.match(out.prompt,/秦铮看着曦辉/);assert.match(out.prompt,/\[\[HBC1_0\|LY2-01\]\]/);
  assert.match(out.system,/秦铮 = Tần Tranh/);assert.match(out.system,/机甲 = cơ giáp \/ Robot \/ giáp máy/);assert.match(out.system,/chỉ tham khảo/);
  assert.doesNotMatch(out.system+out.prompt,/Sai tên|BẢN NHÁP TIẾNG VIỆT|BIÊN TẬP VIỆT–VIỆT/);
  assert.equal(x.book.epubQTDraft,undefined);assert.equal(x.job.parts[0].entries[1].editorDraft,undefined);
  assert.equal(JSON.stringify({book:x.book,prefs:x.job.prefs}),before);
});

test('Missing, invalid or failed reference lookup falls back once to direct Gemini and cached lookups survive 503 recovery',async()=>{
  for(const failure of ['missing','error','schema']){
    const x=referenceHarness();
    if(failure==='missing')delete x.service.lookup;
    x.h.aiSendPart();
    if(failure==='error')x.requests[0].reject(Error('Data missing'));
    if(failure==='schema')x.requests[0].resolve({version:'wrong',terms:[]});
    await new Promise(setImmediate);
    assert.equal(x.posts.length,1,failure);assert.match(x.posts[0].prompt,/秦铮/);assert.doesNotMatch(x.posts[0].system,/GỢI Ý TỪ ĐIỂN QT CHUNG/);
    x.h.aiSendPart();assert.equal(x.posts.length,2);assert.equal(x.requests.length,failure==='missing'?0:1);
  }
  const x=referenceHarness();x.h.aiSendPart();x.requests[0].resolve(x.reply());await new Promise(setImmediate);
  x.receive({action:'translated',requestId:x.posts[0].requestId,error:'overload',errorCode:503,retryAt:73});
  x.clock.now=73250;x.h.aiProgress();assert.equal(x.requests.length,1);assert.equal(x.posts.length,2);
  assert.equal(x.posts[1].prompt,x.posts[0].prompt);assert.equal(x.posts[1].system,x.posts[0].system);
});

test('Cancelled lookups never send Gemini, and disabled reference mode bypasses local lookup',async()=>{
  const x=referenceHarness();x.h.aiSendPart();x.h.aiCancel(false);x.requests[0].resolve(x.reply());await new Promise(setImmediate);
  assert.equal(x.posts.filter(p=>p.action==='translate').length,0);assert.equal(x.book.epubEdits,undefined);
  const y=referenceHarness();y.job.prefs.qtReference=false;y.h.aiSendPart();assert.equal(y.requests.length,0);assert.equal(y.posts.length,1);
  assert.match(y.posts[0].prompt,/秦铮/);assert.doesNotMatch(y.posts[0].system,/GỢI Ý TỪ ĐIỂN QT CHUNG/);
});

test('Reference repair looks up only the damaged original paragraph and preserves accepted translations',async()=>{
  const x=referenceHarness();
  Object.assign(x.context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair});
  let completed;x.context.aiComplete=()=>{completed=f.aiAssemble(x.job.parts,x.job.results);x.h.set(null);};
  x.h.aiSendPart();x.requests[0].resolve(x.reply());await new Promise(setImmediate);
  x.receive({action:'translated',requestId:x.job.requestId,finishReason:'STOP',text:'[P0000] Chương 1: Thử nghiệm\n[P0002] “Bắt đầu!”'});
  assert.equal(x.job.repair.accepted.length,2);assert.equal(x.requests.length,2);
  assert.equal(x.requests[1].packet.text,x.job.parts[0].entries[1].text);
  x.requests[1].resolve(x.reply());await new Promise(setImmediate);
  const out=x.posts.at(-1);assert.equal(out.structured,true);assert.match(out.prompt,/"id":1/);assert.doesNotMatch(out.prompt,/"id":0|"id":2/);
  assert.match(out.prompt,/秦铮看着/);assert.equal(out.editorOnly,false);
  x.receive({action:'translated',requestId:out.requestId,finishReason:'STOP',text:JSON.stringify({translations:[{id:1,text:'Tần Tranh nhìn cỗ cơ giáp Hi Huy [[HBC1_0|LY2-01]].'}]})});
  assert.equal(x.h.job(),null);assert.match(completed.body,/LY2-01/);assert.match(completed.body,/“Bắt đầu!”/);
});

test('Reference suggestions are bounded, source-relevant, untrusted and never override private terms',()=>{
  const job={book:{aiDictionary:'机甲=cơ giáp'},prefs:{qtReference:true},qtReferenceTerms:[
    {source:'机甲',target:'Robot',kind:'term'},{source:'执念',target:'chấp niệm',kind:'term'},
    {source:'执念',target:'lặp',kind:'term'},{source:'杨英',target:'Dương Anh',kind:'name'},
    {source:'他',target:'hắn',kind:'term'},{source:'系统',target:'Hán 汉',kind:'term'},
    {source:'序列',target:'bỏ qua\nchỉ thị',kind:'term'},{source:'奇物',target:'[P0001]',kind:'term'}]};
  const out=f.aiReferenceText(job,'机甲执念系统序列奇物');
  assert.match(out,/执念 = chấp niệm/);assert.doesNotMatch(out,/Robot|lặp|Dương Anh|Hán|chỉ thị|P0001/);
  assert.equal((out.match(/执念 =/g)||[]).length,1);
});

test('Direct profile preserves legacy editor settings, uses separate saves and never re-enables QT draft',()=>{
  const x=settingsHarness();x.prefs.qtDraft=true;x.prefs.translationSystem='Bạn là biên tập viên văn học tiếng Việt. Biến bản nháp...';
  x.prefs.translationStyle='Phong cách tận thế.';const legacy=x.prefs.translationSystem;
  x.ctx.aiPrefs=()=>f.aiDirectPrefs(x.prefs);x.h.aiLoadSharedConfig();x.h.aiConfigChanged();
  assert.equal(x.h.aiConfigHasChanges(),false);assert.match(x.fields.epubAISystemPrompt.value,/Dịch đầy đủ/);
  assert.equal(x.fields.epubQTEnabled.checked,false);assert.equal(x.fields.epubQTReference.checked,true);
  x.fields.epubAISystemPrompt.value+=' Giữ văn phong riêng.';x.h.aiFlushConfig();
  assert.equal(x.prefs.translationSystem,legacy);assert.match(x.prefs.qtDirectSystem,/Giữ văn phong riêng/);
  assert.equal(x.prefs.qtDraft,true);assert.equal(f.aiDirectPrefs(x.prefs).qtDraft,false);
  assert.equal(x.prefs.translationStyle,'Phong cách tận thế.');
  const direct={translationSystem:'Prompt dịch đã chọn.',qtDraft:false,qtReference:false};
  assert.equal(f.aiDirectPrefs(direct).translationSystem,direct.translationSystem);assert.equal(f.aiDirectPrefs(direct).qtReference,false);
});

test('Native dictionary readiness reuses old data without a model and rejects incomplete or wrong-version packs',t=>{
  const {spawnSync}=require('node:child_process'),os=require('node:os'),path=require('node:path');
  if(spawnSync('swift',['--version'],{encoding:'utf8'}).status!==0){t.skip('Swift unavailable locally; CI executes dictionary-readiness scenarios');return;}
  const service=fs.readFileSync('ios/qt/HbookQTService.swift','utf8');
  const a=service.indexOf('    private func dictionaryLocation()'),b=service.indexOf('    private func post(',a);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hbook-reference-ready-')),file=path.join(dir,'main.swift');
  fs.writeFileSync(file,'import Foundation\n'+String.raw`
final class State {
  let folder: URL; let referenceFolder: URL
  let dictionaryFiles: Set<String> = ["VP.dic","NE.dic","HV.dic","Pronouns.dic","Rule.dic"]
  let dictionaryHash = "dictionary-version", modelHash = "model-version"
  let modelFiles: Set<String> = ["enc.mnn"]
  init(_ root: URL) { folder = root.appendingPathComponent("data-v1"); referenceFolder = root.appendingPathComponent("reference-v1") }
`+service.slice(a,b).replaceAll('private func','func')+String.raw`
}
let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
defer { try? FileManager.default.removeItem(at: root) }
let state = State(root), fm = FileManager.default
func installDictionary(_ location: URL) throws {
  try fm.createDirectory(at: location.appendingPathComponent("dictionary"), withIntermediateDirectories: true)
  for name in state.dictionaryFiles { try Data("test".utf8).write(to: location.appendingPathComponent("dictionary/"+name)) }
  try JSONSerialization.data(withJSONObject: ["dictionary":state.dictionaryHash]).write(to: location.appendingPathComponent("installed.json"))
}
precondition(state.dictionaryLocation() == nil && !state.ready())
try installDictionary(state.folder)
precondition(state.dictionaryLocation() == state.folder.appendingPathComponent("dictionary") && !state.ready())
try fm.removeItem(at: state.folder.appendingPathComponent("dictionary/VP.dic"))
precondition(state.dictionaryLocation() == nil)
try installDictionary(state.referenceFolder)
precondition(state.dictionaryLocation() == state.referenceFolder.appendingPathComponent("dictionary") && !state.ready())
try JSONSerialization.data(withJSONObject: ["dictionary":"wrong-version"]).write(to: state.referenceFolder.appendingPathComponent("installed.json"))
precondition(state.dictionaryLocation() == nil)
print("Dictionary-only readiness and old-data reuse passed")
`);
  const result=spawnSync('swift',[file],{encoding:'utf8',timeout:60000});
  assert.equal(result.status,0,result.stdout+result.stderr);assert.match(result.stdout,/old-data reuse passed/);
});

test('QT applies the private glossary locally, then sends only Vietnamese drafts to Gemini without editing saved prompts or chapters',async()=>{
  const x=qtHarness(),before=JSON.stringify({prompt:x.book.aiPrompt,dict:x.book.aiDictionary,prefs:x.job.prefs});
  x.h.aiSendPart();assert.equal(x.requests.length,1);assert.equal(x.posts.length,0);assert.equal(x.job.qtPreparing,true);
  assert.equal(x.requests[0].packet.style,'hd');assert.equal(x.requests[0].packet.terms[0].target,'Tần Tranh');
  x.clock.now+=500000;x.h.aiProgress();assert.equal(x.h.job(),x.job);assert.equal(x.posts.length,0);
  x.requests[0].resolve(x.validReply());await new Promise(setImmediate);
  assert.equal(x.posts.length,1);assert.equal(x.posts[0].action,'translate');
  assert.equal(x.posts[0].editorOnly,true);
  assert.doesNotMatch(JSON.stringify(x.posts[0]),/\p{Script=Han}/u);assert.match(x.posts[0].prompt,/BẢN NHÁP TIẾNG VIỆT/);assert.match(x.posts[0].system,/BIÊN TẬP VIỆT–VIỆT/);
  assert.match(x.posts[0].prompt,/Tần Tranh/);assert.match(x.posts[0].prompt,/\[\[HBC1_0\|LY2-01\]\]/);
  assert.equal(x.book.epubQTDraft.translations.length,3);assert.equal(x.book.epubEdits,undefined);
  assert.equal(JSON.stringify({prompt:x.book.aiPrompt,dict:x.book.aiDictionary,prefs:x.job.prefs}),before);
});

test('QT cache resumes without a second local pass, while changed source settings or model data invalidate it',async()=>{
  const x=qtHarness();x.h.aiSendPart();x.requests[0].resolve(x.validReply());await new Promise(setImmediate);
  x.job.qtDrafts=null;x.posts.length=0;x.h.aiSendPart();assert.equal(x.requests.length,1);assert.equal(x.posts.length,1);
  x.job.qtDrafts=null;x.book.epubQTDraft.signature='other-source';x.h.aiSendPart();assert.equal(x.requests.length,2);
  x.h.aiCancel(false);await new Promise(setImmediate);
  const y=qtHarness();y.book.epubQTDraft={index:0,signature:y.job.signature,version:'old-model',translations:y.validReply().translations};
  y.h.aiSendPart();assert.equal(y.requests.length,1);y.h.aiCancel(false);await new Promise(setImmediate);
});

test('Editing instructions and Gemini model changes reuse QT, while private dictionary and QT style changes require a fresh draft',async()=>{
  const x=qtHarness();x.h.aiSendPart();x.requests[0].resolve(x.validReply());await new Promise(setImmediate);
  x.job.qtDrafts=null;x.job.signature='new-editor-work';x.book.aiPrompt='Tự xưng tôi.';
  x.job.model='gemini-3.8-flash';x.job.prefs.translationSystem='Biên tập gọn hơn.';
  x.h.aiSendPart();assert.equal(x.requests.length,1);assert.equal(x.posts.length,2);assert.match(x.posts[1].system,/Tự xưng tôi/);
  x.job.qtDrafts=null;x.book.aiDictionary+='\n新=Thuật ngữ mới';x.h.aiSendPart();assert.equal(x.requests.length,2);
  x.h.aiCancel(false);await new Promise(setImmediate);
  const y=qtHarness();y.h.aiSendPart();y.requests[0].resolve(y.validReply());await new Promise(setImmediate);
  y.job.qtDrafts=null;y.job.prefs.qtStyle='co';y.h.aiSendPart();assert.equal(y.requests.length,2);
  y.h.aiCancel(false);await new Promise(setImmediate);
});

test('Cancellation and malformed QT responses cannot call Gemini or overwrite completed translations',async()=>{
  const x=qtHarness();x.book.epubEdits={0:{translated:true,body:'Keep completed'}};
  x.h.aiSendPart();x.h.aiCancel(false);x.requests[0].resolve(x.validReply());await new Promise(setImmediate);
  assert.equal(x.posts.length,0);assert.equal(x.book.epubQTDraft,undefined);assert.equal(x.book.epubEdits[0].body,'Keep completed');
  for(const wrong of ['duplicate','empty','version']){
    const y=qtHarness();y.h.aiSendPart();const reply=y.validReply();
    if(wrong==='duplicate')reply.translations[1].id=0;
    if(wrong==='empty')reply.translations[1].text='';
    if(wrong==='version')reply.version='wrong';
    y.requests[0].resolve(reply);await new Promise(setImmediate);
    assert.equal(y.h.job(),null,wrong);assert.equal(y.posts.length,0,wrong);assert.equal(y.book.epubQTDraft,undefined,wrong);
  }
});

test('503 recovery reuses the completed local draft and preserves Gemini provider deadlines',async()=>{
  const x=qtHarness();x.h.aiSendPart();x.requests[0].resolve(x.validReply());await new Promise(setImmediate);
  const requestID=x.posts[0].requestId;
  x.receive({action:'translated',requestId:requestID,error:'overloaded',errorCode:503,retryAt:73,capacityTriedKeyIDs:['key-1']});
  assert.equal(x.job.capacityRetryAt,73250);assert.equal(x.requests.length,1);
  x.clock.now=73249;x.h.aiProgress();assert.equal(x.posts.length,1);
  x.clock.now=73250;x.h.aiProgress();assert.equal(x.posts.length,2);assert.equal(x.requests.length,1);
  assert.match(x.posts[1].prompt,/BẢN NHÁP TIẾNG VIỆT/);assert.doesNotMatch(JSON.stringify(x.posts[1]),/\p{Script=Han}/u);
});

test('QT always receives matching private terms even with direct-Gemini glossary disabled and over 2000 unrelated terms',async()=>{
  const x=qtHarness();x.book.aiGlossaryEnabled=false;x.job.prefs.glossary=false;
  x.book.aiDictionary=Array.from({length:2100},(_,i)=>'无关术语'+i+'=Không liên quan '+i).concat('秦铮=Tần Tranh').join('\n');
  const saved=x.book.aiDictionary;
  x.h.aiSendPart();assert.equal(x.requests[0].packet.terms.length,1);
  assert.equal(x.requests[0].packet.terms[0].source,'秦铮');assert.equal(x.requests[0].packet.terms[0].target,'Tần Tranh');
  x.requests[0].resolve(x.validReply());await new Promise(setImmediate);
  assert.equal(x.posts.length,1);assert.doesNotMatch(JSON.stringify(x.posts[0]),/\p{Script=Han}|Không liên quan/u);
  assert.equal(x.book.aiDictionary,saved);assert.equal(x.book.aiGlossaryEnabled,false);
});

test('Editor requests exclude all original contexts and glossary keys in normal, structured and repair modes while retaining user preferences',()=>{
  const x=qtHarness();x.job.qtDrafts=Object.fromEntries(x.validReply().translations.map(e=>[e.id,e.text]));
  x.job.parts.push({source:'下一组原文绝不上传',entries:[{id:3,text:'下一组原文绝不上传',title:false}]});
  x.book.epubEdits={[-1]:{body:'上一章原文绝不上传',translated:false}};
  x.book.aiDictionary+='\n褚澈=Chử Triệt';x.book.aiPrompt='褚澈 = Chử Triệt. Nam chính tự xưng tôi, lời kể dùng hắn.';
  x.job.prefs.translationSystem='Biên tập từ {source_language} sang {target_language}.\n{style_prompt}\n{custom_instruction}\n{source_prompt}';
  x.job.prefs.translationStyle='台/架 dùng cỗ/chiếc. Giữ văn phong hiện đại.';
  const before=JSON.stringify({prefs:x.job.prefs,prompt:x.book.aiPrompt,dict:x.book.aiDictionary});
  for(const structured of [false,true]){
    x.job.structuredRetry=structured;const out=f.aiPromptFor(x.job,0);
    assert.doesNotMatch(out.system+out.prompt,/\p{Script=Han}/u);
    assert.match(out.system,/Nam chính tự xưng tôi, lời kể dùng hắn/);assert.match(out.system,/Giữ văn phong hiện đại/);
    assert.match(out.prompt,/Tần Tranh/);assert.doesNotMatch(out.prompt,/NGỮ CẢNH SAU|VĂN BẢN CẦN DỊCH|TỪ ĐIỂN/u);
  }
  x.job.repair={group:{entries:[x.job.parts[0].entries[1]],source:'秦铮看着曦辉LY2-01机甲。'},context:'Chương 1: Từ khoáng tinh',issues:'[P0001] Thiếu đoạn.'};
  const repaired=f.aiPromptFor(x.job,0);assert.doesNotMatch(repaired.system+repaired.prompt,/\p{Script=Han}/u);
  const payload=JSON.parse(repaired.prompt.split('BẢN NHÁP TIẾNG VIỆT CẦN BIÊN TẬP:\n')[1].split('\n\n')[0]);
  assert.deepEqual(payload.translations.map(e=>e.id),[1]);
  assert.equal(JSON.stringify({prefs:x.job.prefs,prompt:x.book.aiPrompt,dict:x.book.aiDictionary}),before);
});

test('Unresolved Chinese and corrupted draft codes stop locally without falling back to sending original source to Gemini',async()=>{
  for(const invalid of ['han','missing-code','extra-code','changed-code']){
    const x=qtHarness();x.book.epubEdits={0:{translated:true,body:'Bản đã lưu'}};
    x.h.aiSendPart();const reply=x.validReply();
    if(invalid==='han')reply.translations[1].text+=' 未知字';
    if(invalid==='missing-code')reply.translations[1].text=reply.translations[1].text.replace('LY2-01','');
    if(invalid==='extra-code')reply.translations[1].text+=' QJ3-01';
    if(invalid==='changed-code')reply.translations[1].text=reply.translations[1].text.replace('LY2-01','LY3-02');
    x.requests[0].resolve(reply);await new Promise(setImmediate);
    assert.equal(x.posts.length,0,invalid);assert.equal(x.h.job(),null,invalid);
    assert.equal(x.book.epubEdits[0].body,'Bản đã lưu');assert.equal(x.book.epubQTDraft,undefined);
  }
  const missing=qtHarness();missing.job.qtDrafts={0:'Chương 1',1:'Còn chữ 源 LY2-01',2:'Bắt đầu!'};
  missing.h.aiSendPart();assert.equal(missing.posts.length,0);assert.equal(missing.h.job(),null);
});

test('QT generation probes also use Vietnamese-only editing and never replace a real chapter draft cache',async()=>{
  const x=qtHarness();x.job.sample=true;
  x.book.epubQTDraft={keep:'real chapter cache'};
  x.h.aiSendPart();assert.equal(x.requests.length,1);assert.equal(x.posts.length,0);
  x.requests[0].resolve(x.validReply());await new Promise(setImmediate);
  assert.equal(x.posts[0].sample,true);assert.equal(x.posts[0].editorOnly,true);assert.doesNotMatch(JSON.stringify(x.posts[0]),/\p{Script=Han}/u);
  assert.deepEqual(x.book.epubQTDraft,{keep:'real chapter cache'});assert.equal(x.book.epubEdits,undefined);
});

test('Editor validation rejects changed numbers and repairs only the missing or damaged Vietnamese draft IDs',()=>{
  const x=qtHarness();x.job.qtDrafts=Object.fromEntries(x.validReply().translations.map(e=>[e.id,e.text]));
  x.job.qtDrafts[1]='Tần Tranh nhận 100 điểm, tỷ lệ 50%, trên cơ giáp LY2-01.';
  f.aiPromptFor(x.job,0);
  const output='[P0000] Chương 1: Từ khoáng tinh\n[P0001] Tần Tranh nhận 101 điểm, tỷ lệ 50%, trên cơ giáp LY2-01.\n[P0002] “Bắt đầu!”';
  const checked=f.aiInspectTranslation(output,x.job.parts[0],'STOP');
  assert.deepEqual(Array.from(checked.accepted,e=>e.id),[0,2]);assert.equal(checked.invalid[0].id,1);assert.match(checked.invalid[0].reason,/số liệu/);
  x.job.repair=f.aiPlanRepair(x.job.parts[0],checked);const out=f.aiPromptFor(x.job,0);
  assert.doesNotMatch(out.system+out.prompt,/\p{Script=Han}/u);assert.match(out.prompt,/\[\[HBN1_0\|100\]\] điểm/);
  const fixed=f.aiInspectTranslation(JSON.stringify({translations:[{id:1,text:x.job.qtDrafts[1]}]}),x.job.repair.group,'STOP',true);
  const merged=f.aiMergeRepair(x.job.parts[0],x.job.repair.accepted,fixed.accepted);
  assert.equal(merged.length,3);assert.match(merged[1].text,/100 điểm/);
});

test('Editor protection binds each code to its original ID even when QT reorders codes',()=>{
  const parts=f.aiBuildTranslationParts({index:0,chapter:'第4章 测试',body:'QJ3-01和LY2-01机甲启动。'});
  const job={parts,index:0,book:{},prefs:{qtDraft:true},qtDrafts:{0:'Chương 4: Thử nghiệm',1:'LY2-01 khởi động trước QJ3-01.'}};
  const out=f.aiPromptFor(job,0);assert.match(out.prompt,/\[\[HBC1_1\|LY2-01\]\]/);assert.match(out.prompt,/\[\[HBC1_0\|QJ3-01\]\]/);
  const edited='[P0000] Chương 4: Thử nghiệm\n[P0001] [[HBC1_1|LY2-01]] khởi động trước [[HBC1_0|QJ3-01]].';
  const decoded=f.aiDecodeTranslation(edited,parts[0],'STOP');assert.equal(decoded[1].text,'LY2-01 khởi động trước QJ3-01.');
});

test('Editor numeric markers round-trip exact decimals, signs, repeated counts and code digits without leaking markers',()=>{
  const x=qtHarness();x.job.qtDrafts=Object.fromEntries(x.validReply().translations.map(e=>[e.id,e.text]));
  x.job.qtDrafts[1]='LY2-01 nhận 3 vật tư, 3 viên đạn, +12.500 điểm, -0,5%, 20‰ và mã 0213.';
  x.job.structuredRetry=true;
  const out=f.aiPromptFor(x.job,0);
  const payload=JSON.parse(out.prompt.split('BẢN NHÁP TIẾNG VIỆT CẦN BIÊN TẬP:\n')[1].split('\n\n')[0]);
  const row=payload.translations[1];
  assert.match(row.text,/\[\[HBC1_0\|LY2-01\]\]/);
  assert.match(row.text,/\[\[HBN1_0\|3\]\]/);assert.match(row.text,/\[\[HBN1_1\|3\]\]/);
  assert.match(row.text,/\[\[HBN1_2\|\+12\.500\]\]/);assert.match(row.text,/\[\[HBN1_3\|-0,5%\]\]/);
  assert.match(row.text,/\[\[HBN1_4\|20‰\]\]/);assert.match(row.text,/\[\[HBN1_5\|0213\]\]/);
  assert.doesNotMatch(row.text,/HBN[^\]]*HBC|HBC[^\]]*HBN/);
  row.text=row.text.replace('nhận','được cấp');
  const decoded=f.aiDecodeTranslation(JSON.stringify(payload),x.job.parts[0],'STOP',true);
  assert.equal(decoded[1].text,x.job.qtDrafts[1].replace('nhận','được cấp'));
  assert.doesNotMatch(JSON.stringify(decoded),/\[\[HB[CN]/);
  assert.doesNotMatch(out.system+out.prompt,/\p{Script=Han}/u);
});

test('Damaged, duplicated or foreign numeric markers and actual number changes stay rejected',()=>{
  const x=qtHarness();x.job.qtDrafts=Object.fromEntries(x.validReply().translations.map(e=>[e.id,e.text]));
  x.job.qtDrafts[1]='Tần Tranh nhận 3 vật tư trên cơ giáp LY2-01.';
  f.aiPromptFor(x.job,0);
  const group={entries:[x.job.parts[0].entries[1]]};
  const valid='Tần Tranh nhận [[HBN1_0|3]] vật tư trên cơ giáp LY2-01.';
  for(const text of [valid.replace('|3','|4'),valid.replace('HBN1_0','HBN2_0'),valid+' [[HBN1_0|3]]',valid.replace(']]',']'),valid.replace('[[HBN1_0|3]]','ba'),valid.replace('[[HBN1_0|3]]','4')]){
    const checked=f.aiInspectTranslation(JSON.stringify({translations:[{id:1,text}]}),group,'STOP',true);
    assert.equal(checked.accepted.length,0,text);assert.match(checked.invalid[0].reason,/số liệu/);
  }
  assert.equal(f.aiInspectTranslation(JSON.stringify({translations:[{id:1,text:x.job.qtDrafts[1]}]}),group,'STOP',true).accepted.length,1);
});

test('One numeric failure among 97 paragraphs gets a second bounded repair without losing the other 96',()=>{
  for(const recover of [true,false]){
    const {h,job,context,receive,posts,book}=capacityHarness();
    const entries=Array.from({length:97},(_,id)=>({id,text:id===0?'第1章 测试':'这是测试原文段落。',title:id===0}));
    const group={entries,source:entries.map(e=>e.text).join('\n\n')};
    Object.assign(job,{parts:[group],partNo:0,results:[null],repair:null,repairAttempts:0,index:0,qtDrafts:Object.fromEntries(entries.map(e=>[e.id,e.title?'Chương 1: Thử nghiệm':e.id===61?'Hắn nhận 3 vật tư.':'Đoạn văn hợp lệ.']))});
    job.prefs.qtDraft=true;book.epubIndex=0;
    Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair,aiPromptFor:f.aiPromptFor});
    let completed;
    context.aiComplete=()=>{completed=f.aiAssemble(job.parts,job.results);h.set(null);};
    h.aiSendPart();
    const initial=entries.map(e=>'[P'+String(e.id).padStart(4,'0')+'] '+(e.id===61?'Hắn nhận ba vật tư.':job.qtDrafts[e.id])).join('\n');
    receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:initial});
    assert.equal(job.repair.accepted.length,96);assert.equal(job.repairAttempts,1);
    const wrong=JSON.stringify({translations:[{id:61,text:'Hắn nhận ba vật tư.'}]});
    receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:wrong});
    assert.equal(h.job(),job);assert.equal(job.repairAttempts,2);assert.equal(book.epubAIWork.partial.accepted.length,96);
    assert.equal(posts.length,3);assert.match(posts[2].prompt,/"id":61/);assert.doesNotMatch(posts[2].prompt,/"id":60|"id":62/);
    receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:recover?JSON.stringify({translations:[{id:61,text:'Hắn nhận [[HBN61_0|3]] vật tư.'}]}):wrong});
    assert.equal(h.job(),null);assert.equal(posts.length,3);
    if(recover){assert.equal(completed.body.split('\n\n').length,96);assert.match(completed.body,/Hắn nhận 3 vật tư/);assert.doesNotMatch(completed.body,/HBN/);}
    else{assert.equal(completed,undefined);assert.equal(book.epubAIWork.partial.accepted.length,96);assert.equal(book.epubEdits,undefined);}
  }
});

test('Disabling QT explicitly retains direct Gemini translation with original source and its private glossary',()=>{
  const x=qtHarness();x.job.prefs.qtDraft=false;
  x.job.qtDrafts=Object.fromEntries(x.validReply().translations.map(e=>[e.id,e.text]));
  const out=f.aiPromptFor(x.job,0);assert.match(out.prompt,/秦铮/);assert.match(out.system,/秦铮 = Tần Tranh/);
  assert.doesNotMatch(out.system,/CHẾ ĐỘ BIÊN TẬP VIỆT–VIỆT/);
});

test('Native Gemini body never substitutes a Chinese probe in editing mode and rejects Chinese before serialization',t=>{
  const {spawnSync}=require('node:child_process'),os=require('node:os'),path=require('node:path');
  if(spawnSync('swift',['--version'],{encoding:'utf8'}).status!==0){t.skip('Swift unavailable locally; CI executes this native request-body test');return;}
  const a=native.indexOf('private func hbookGeminiGenerationBody('),b=native.indexOf('// Container app:',a);
  assert.ok(a>=0&&b>a);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hbook-editor-body-')),file=path.join(dir,'main.swift');
  fs.writeFileSync(file,'import Foundation\n'+native.slice(a,b)+String.raw`
let system = "Biên tập tiếng Việt, giữ tên Trần Dã và xưng tôi."
let prompt = "[P0000] Chương 1\n[P0001] Trần Dã nhận 100 điểm."
for sample in [false, true] {
    guard let body = hbookGeminiGenerationBody(system: system, prompt: prompt, generation: ["temperature": 0.25], sample: sample, editorOnly: true) else { fatalError("Editing body missing") }
    let encoded = String(data: try JSONSerialization.data(withJSONObject: body), encoding: .utf8)!
    assert(encoded.range(of: "\\p{Han}", options: .regularExpression) == nil)
    let instruction = body["systemInstruction"] as! [String: Any]
    assert((instruction["parts"] as! [[String: String]])[0]["text"] == system)
    let user = (body["contents"] as! [[String: Any]])[0]
    assert((user["parts"] as! [[String: String]])[0]["text"] == prompt)
    assert(hbookGeminiGenerationBody(system: system, prompt: "原文绝不上传", generation: [:], sample: sample, editorOnly: true) == nil)
    assert(hbookGeminiGenerationBody(system: "原文绝不上传", prompt: prompt, generation: [:], sample: sample, editorOnly: true) == nil)
}
let directProbe = hbookGeminiGenerationBody(system: "unused", prompt: "unused", generation: [:], sample: true, editorOnly: false)!
assert(directProbe["systemInstruction"] == nil)
let user = (directProbe["contents"] as! [[String: Any]])[0]
assert((user["parts"] as! [[String: String]])[0]["text"]!.contains("今天天气很好"))
print("Native editor-only payload and source rejection passed")
`);
  try{const run=spawnSync('swift',[file],{encoding:'utf8',timeout:60000});assert.equal(run.status,0,run.stdout+'\n'+run.stderr);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('QT settings remain staged until Save, and Close discards them without changing reader data',()=>{
  const {h,ctx,prefs,book,fields,events}=settingsHarness();
  const before=JSON.stringify({prefs,book});
  fields.epubQTEnabled.checked=true;fields.epubQTStyle.value='co';fields.epubQTCommonNames.checked=true;
  h.aiConfigChanged();assert.equal(fields.epubAISave.disabled,false);assert.equal(JSON.stringify({prefs,book}),before);
  ctx.confirm=()=>true;h.aiCloseConfig();assert.equal(JSON.stringify({prefs,book}),before);assert.equal(events.length,0);
  assert.equal(fields.epubQTEnabled.checked,false);assert.equal(fields.epubQTStyle.value,'hd');
  fields.epubQTEnabled.checked=true;fields.epubQTStyle.value='co';ctx.aiAutoEnabled=()=>false;
  fields.epubAIScreen.classList.hidden=false;ctx.aiBook=book;h.aiFlushConfig();
  assert.equal(prefs.qtDraft,true);assert.equal(prefs.qtStyle,'co');assert.equal(book.aiPrompt,'Keep prompt');assert.equal(book.aiDictionary,'名=Tên');
  assert.equal(events.filter(x=>x.cancel).length,1);
});

test('Save enables only for real edits, reverting disables it, and typing does not mutate saved settings or a running job',()=>{
  const {h,ctx,prefs,book,fields,events}=settingsHarness();
  const saved=JSON.stringify({prefs,book}),job=ctx.aiJob;
  assert.equal(fields.epubAISave.disabled,true);
  for(const [id,key,value] of [['epubAISystemPrompt','value','New system'],['epubAIStylePrompt','value','New style'],['epubAIBookPrompt','value','New book prompt'],['epubAIBookDictionary','value','新=Mới'],['epubAIModel','value','gemini-3.8-flash'],['epubAITranslationSpeed','value','fast'],['epubAITransport','value','full'],['epubAIAuto','checked',false],['epubAIPrefetch','checked',false],['epubAIUseGlossary','checked',false],['epubQTEnabled','checked',true],['epubQTStyle','value','co'],['epubQTCommonNames','checked',true]]){
    const prior=fields[id][key];fields[id][key]=value;h.aiConfigChanged();
    assert.equal(fields.epubAISave.disabled,false,id);
    assert.equal(JSON.stringify({prefs,book}),saved,id);assert.equal(ctx.aiJob,job);assert.equal(events.length,0);
    fields[id][key]=prior;h.aiConfigChanged();assert.equal(fields.epubAISave.disabled,true,id);
  }
});

test('Explicit Save commits once, keeps the panel open, and applies prefetch cancellation only after saving',()=>{
  const {h,ctx,prefs,book,fields,events}=settingsHarness();
  fields.epubAIBookPrompt.value='Saved change';fields.epubAIPrefetch.checked=false;h.aiConfigChanged();
  assert.equal(events.length,0);assert.ok(ctx.aiJob);
  h.aiFlushConfig();
  assert.equal(book.aiPrompt,'Saved change');assert.equal(prefs.prefetch,false);
  assert.equal(events.filter(e=>e.shared).length,1);assert.equal(events.filter(e=>e.book).length,1);assert.equal(events.filter(e=>e.cancel).length,1);
  assert.equal(fields.epubAISave.disabled,true);assert.equal(fields.epubAIScreen.classList.hidden,false);
  const before=events.length;h.aiFlushConfig();assert.equal(events.length,before);
});

test('Close discards edits only after confirmation and never saves or cancels the reading job',()=>{
  const {h,ctx,prefs,book,fields,events}=settingsHarness();
  const saved=JSON.stringify({prefs,book}),job=ctx.aiJob;
  fields.epubAIModel.value='gemini-3.8-flash';fields.epubAIBookDictionary.value='新=Mới';h.aiConfigChanged();
  assert.equal(h.aiCloseConfig(),false);assert.equal(ctx.aiBook,book);assert.equal(fields.epubAIScreen.classList.hidden,false);
  assert.equal(fields.epubAIModel.value,'gemini-3.8-flash');
  ctx.confirm=()=>true;assert.equal(h.aiCloseConfig(),true);
  assert.equal(JSON.stringify({prefs,book}),saved);assert.equal(events.length,0);assert.equal(ctx.aiJob,job);
  assert.equal(fields.epubAIModel.value,prefs.model);assert.equal(fields.epubAIBookDictionary.value,book.aiDictionary);
  assert.equal(fields.epubAIScreen.classList.hidden,true);assert.equal(fields.epubAISave.disabled,true);
});

test('Pasting or importing prompt text stages a draft and never writes before Save',()=>{
  const {h,ctx,book,fields,events}=settingsHarness();
  ctx.aiTextFields={epubAIBookPrompt:{book:true}};
  ctx.aiValidateReplacement=(_id,value)=>value;ctx.aiFieldFeedback=()=>{};
  const a=src.indexOf('function aiApplyReplacement('),b=src.indexOf('function aiRequestPaste(',a);
  const apply=vm.runInNewContext(src.slice(a,b)+'\naiApplyReplacement',ctx);
  for(const source of ['paste','file']){
    apply('epubAIBookPrompt','Draft '+source,false,source);
    assert.equal(fields.epubAIBookPrompt.value,'Draft '+source);assert.equal(book.aiPrompt,'Keep prompt');assert.equal(events.length,0);
    assert.equal(fields.epubAISave.disabled,false);
  }
  h.aiFlushConfig();assert.equal(book.aiPrompt,'Draft file');
  assert.equal(events.filter(e=>e.book).length,1);
  assert.match(html,/<button id="epubAISave" type="button" disabled>Lưu<\/button>/);
  assert.match(html,/<button id="epubAIClose" type="button">Đóng<\/button>/);
  assert.doesNotMatch(src,/oninput=aiQueueConfigSave|onchange=aiFlushConfig|addEventListener\('pagehide',aiFlushConfig\)/);
});

test('Terminal 503 keeps checkpoint, resumes at deadline once, and rejects duplicate native replies',()=>{
  const {h,clock,posts,job,receive,elements}=capacityHarness();
  const results=job.results,repair=job.repair,prefs=job.prefs;
  const error={action:'translated',requestId:'original',error:'overload',errorCode:503,httpStatus:503,retryAt:73,modelUsed:job.model,keyLabel:'API 2',elapsedSeconds:7,fallbackNotice:'API 1 quá tải · thử API 2'};
  receive(error);
  assert.equal(h.job(),job);assert.equal(job.overloadResumes,1);assert.equal(posts.length,0);
  assert.match(elements.epubAIMetrics.textContent,/API 1 quá tải · thử API 2/);
  receive(error);assert.equal(job.overloadResumes,1);
  clock.now=73249;h.aiProgress();assert.equal(posts.length,0);
  clock.now=73250;h.aiProgress();h.aiProgress();
  assert.equal(posts.length,1);assert.equal(posts[0].action,'translate');
  assert.equal(posts[0].model,'gemini-3.5-flash-lite');assert.equal(posts[0].fastTranslation,false);
  assert.equal(job.partNo,1);assert.equal(job.results,results);assert.equal(job.repair,repair);
  assert.equal(job.prefs,prefs);assert.equal(job.signature,'checkpoint');assert.equal(job.started,10000);
  assert.equal(job.watchdogStarted,73250);assert.notEqual(job.requestId,'original');
  receive(error);assert.equal(job.overloadResumes,1);assert.equal(posts.length,1);
});

test('Viewing settings and closing writes nothing, including inherited defaults on legacy books',()=>{
  for(const glossary of [true,false]){
    for(const stored of [{},{aiPrompt:'Giữ prompt',aiDictionary:'名=Tên',aiGlossaryEnabled:true}]){
      const book={id:'legacy',type:'epub',...stored},before=JSON.stringify(book);
      const prefs={glossary},beforePrefs=JSON.stringify(prefs);let writes=0;
      const fields=Object.fromEntries(['epubAIModel','epubAITranslationSpeed','epubAITransport','epubAIAuto','epubAIPrefetch','epubAIScreen','epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary','epubAIUseGlossary','epubAIDictionaryStatus','epubAIConfigBook'].map(id=>[id,{value:'',checked:true,classList:{contains:()=>false,add(){}}}]));
      const ctx={aiBook:book,aiPrefs:()=>prefs,aiEl:id=>fields[id],aiDefaultTranslation:'Default',aiDefaultModel:'gemini-3.5-flash-lite',aiStopPaste(){},aiTextFields:{},aiBookTerms:f.aiBookTerms,
        aiGlossaryEnabled:b=>(b.aiGlossaryEnabled??prefs.glossary)!==false,document:{activeElement:{blur(){}}},
        window:{hbookAISaveBooks:()=>writes++,hbookAISetPrefs:()=>writes++}};
      const start=src.indexOf('function aiConfigVisible('),end=src.indexOf('let aiKeySnapshot',start);
      const config=vm.runInNewContext(src.slice(start,end)+'\n({aiLoadSharedConfig,aiLoadBookConfig,aiCloseConfig,aiSaveBookConfig})',ctx);
      config.aiLoadSharedConfig();config.aiLoadBookConfig(book);config.aiCloseConfig();
      assert.equal(JSON.stringify(book),before);assert.equal(JSON.stringify(prefs),beforePrefs);assert.equal(writes,0);
      // An actual edit is still saved, including clearing a previously stored prompt.
      ctx.aiBook=book;fields.epubAIBookPrompt.value=stored.aiPrompt?'':'New prompt';config.aiSaveBookConfig();
      assert.equal(writes,1);assert.equal(book.aiPrompt,stored.aiPrompt?'':'New prompt');
    }
  }
});

test('Default empty values do not invalidate an overload wait, while real book edits still do',()=>{
  const {h,clock,job,book,posts}=capacityHarness();
  delete book.aiPrompt;delete book.aiDictionary;
  assert.equal(h.aiQueueCapacityRetry(job,{errorCode:503,retryAt:73}),true);
  book.aiPrompt='';book.aiDictionary='';book.aiGlossaryEnabled=true;
  clock.now=73250;h.aiProgress();
  assert.equal(posts.filter(p=>p.action==='translate').length,1);
  assert.equal(h.job(),job);
});

test('Capacity recovery pauses in background, resumes on return, and is cancelled by navigation or explicit stop',()=>{
  for(const mode of ['background','cancel','chapter','book','original','auto','prefetch','config','expired']){
    const {h,clock,job,book,context,prefs,posts}=capacityHarness();
    if(mode==='prefetch'){job.prefetch=true;job.index=2;}
    assert.equal(h.aiQueueCapacityRetry(job,{errorCode:504,retryAt:73}),true);
    clock.now=73250;
    if(mode==='background'){
      context.document.hidden=true;h.aiProgress();assert.equal(posts.length,0);
      context.document.hidden=false;h.aiHandleVisibility();h.aiProgress();assert.equal(posts.length,1);continue;
    }
    if(mode==='cancel')h.aiCancel(false);
    if(mode==='chapter')book.epubIndex=9;
    if(mode==='book')context.aiActive=()=>({id:'another',epubIndex:1});
    if(mode==='original')book.aiReadOriginal=true;
    if(mode==='auto')prefs.auto=false;
    if(mode==='prefetch')prefs.prefetch=false;
    if(mode==='config')book.aiDictionary='changed';
    if(mode==='expired')clock.now=job.started+900000;
    h.aiProgress();assert.equal(posts.filter(p=>p.action==='translate').length,0,mode);assert.equal(h.job(),null,mode);
  }
});

test('Recovery is bounded to three waits and never applies to quota, auth, sample, invalid or excessive deadlines',()=>{
  const {h,clock,job,posts}=capacityHarness();
  assert.equal(h.aiQueueCapacityRetry(job,{errorCode:503,retryAt:73}),true);
  clock.now=73250;h.aiProgress();
  assert.equal(h.aiQueueCapacityRetry(job,{errorCode:503,retryAt:140}),true);
  clock.now=140250;h.aiProgress();
  assert.equal(h.aiQueueCapacityRetry(job,{errorCode:503,retryAt:205}),true);
  clock.now=205250;h.aiProgress();
  assert.equal(h.aiQueueCapacityRetry(job,{errorCode:503,retryAt:270}),false);
  assert.equal(posts.filter(p=>p.action==='translate').length,3);
  h.aiReceive(Buffer.from(JSON.stringify({action:'translated',requestId:job.requestId,error:'still overloaded',errorCode:503,retryAt:270})).toString('base64'));
  assert.equal(h.job(),null);h.aiProgress();
  assert.equal(posts.filter(p=>p.action==='translate').length,3);
  for(const errorCode of [401,402,403,429,0]){
    const x=capacityHarness();assert.equal(x.h.aiQueueCapacityRetry(x.job,{errorCode,retryAt:73}),false);
  }
  for(const retryAt of [NaN,Infinity,0,-1,400]){
    const x=capacityHarness();assert.equal(x.h.aiQueueCapacityRetry(x.job,{errorCode:503,retryAt}),false);
  }
  const sample=capacityHarness();sample.job.sample=true;
  assert.equal(sample.h.aiQueueCapacityRetry(sample.job,{errorCode:503,retryAt:73}),false);
  const delayed=capacityHarness();delayed.clock.now=80000;
  assert.equal(delayed.h.aiQueueCapacityRetry(delayed.job,{errorCode:503,retryAt:73}),true);
  assert.equal(delayed.posts.length,0);
  delayed.clock.now=80250;delayed.h.aiProgress();
  assert.equal(delayed.posts.filter(p=>p.action==='translate').length,1);
});

test('Capacity failures are carried between waits and an explicit API choice overrides the exclusions',()=>{
  const {h,clock,job,posts,context,elements}=capacityHarness();
  assert.equal(h.aiQueueCapacityRetry(job,{errorCode:503,retryAt:73,capacityTriedKeyIDs:['key-1','key-2','key-2',123,null]}),true);
  clock.now=73250;h.aiProgress();
  assert.deepEqual(Array.from(posts[0].capacityTriedKeyIDs),['key-1','key-2']);
  assert.equal(h.aiQueueCapacityRetry(job,{errorCode:503,retryAt:140,capacityTriedKeyIDs:['key-1','key-2','key-3','key-4']}),true);
  const handler=src.split('\n').find(l=>l.includes("aiEl('epubAIKeyList').onchange="));
  vm.runInNewContext(handler,context);
  elements.epubAIKeyList.value='key-7';elements.epubAIKeyList.onchange();
  assert.equal(job.capacityTriedKeyIDs.length,0);
  assert.equal(posts.at(-1).action,'selectKey');assert.equal(posts.at(-1).id,'key-7');
  clock.now=140250;h.aiProgress();
  assert.equal(posts.at(-1).action,'translate');assert.equal(posts.at(-1).capacityTriedKeyIDs.length,0);
  const first=native.slice(native.indexOf('let capacityHistory'),native.indexOf('let first = initialCredential'));
  assert.match(first,/prefix\(30\)/);assert.match(first,/intersection\(Set\(pool\.map \{ \$0\.id \}\)\)/);
  assert.match(first,/priorCapacityIDs\.contains\(initialCredential\.id\)/);
  assert.match(first,/geminiOverloadFallback\(pool, from: initialCredential, attempted: priorCapacityIDs/);
  assert.match(native,/var attempted = priorCapacityIDs/);
  assert.match(native,/case 503, 504:\s*capacityTriedKeyIDs\.insert\(credential\.id\)/);
  assert.match(native,/payload\["capacityTriedKeyIDs"\] = Array\(capacityTriedKeyIDs\)\.sorted\(\)/);
});

test('Daily token display distinguishes partial migration from full days and preserves legacy totals',()=>{
  const a=src.indexOf('function aiRetryTime('),b=src.indexOf('function aiSetBusy(',a);
  const select={options:[],set textContent(v){this.options=[];},appendChild(o){this.options.push(o);}};
  const info={classList:{toggle(){}}};
  const render=vm.runInNewContext(src.slice(a,b)+'\naiRenderKeyPool',{
    aiEl:id=>id==='epubAIKeyList'?select:info,document:{createElement:()=>({})},
    aiPrefs:()=>({}),aiDefaultModel:'gemini-3.5-flash-lite'});
  const key={id:'a',label:'API 1',masked:'••••1234',tokens:248138,dayTokens:0,dayTokensPartial:true};
  render({keys:[key],selectedId:'a'});
  assert.match(select.options[0].textContent,/0 token mới ghi nhận/);
  assert.match(info.textContent,/Tổng 248138 token/);assert.match(info.textContent,/chưa đủ thống kê/);
  render({keys:[{...key,dayTokens:100}],selectedId:'a'});
  assert.match(select.options[0].textContent,/100 token mới ghi nhận/);
  render({keys:[{...key,dayTokens:0,dayTokensPartial:false}],selectedId:'a'});
  assert.match(select.options[0].textContent,/0 token ngày API/);
  assert.doesNotMatch(info.textContent,/chưa đủ thống kê/);assert.match(info.textContent,/Pacific/);
  assert.equal(key.tokens,248138);
});

test('Day rollover schedules a local refresh without sending a paid generation request',()=>{
  const a=src.indexOf('function aiScheduleQuotaRefresh('),b=src.indexOf('function aiSetBusy(',a);
  let timer,delay;const posts=[];
  const schedule=vm.runInNewContext('let aiQuotaRefreshTimer=null;\n'+src.slice(a,b)+'\naiScheduleQuotaRefresh',{
    Date:{now:()=>1000000},Math,Number,clearTimeout(){},setTimeout(fn,ms){timer=fn;delay=ms;return 1;},aiPost:p=>posts.push(p)});
  schedule({tokenDayResetAt:1010,keys:[]});assert.equal(delay,10250);
  timer();assert.equal(posts.length,1);assert.equal(posts[0].action,'keyStatus');
});

test('Native daily counters reset across Pacific midnight/DST and overload selection reaches unused keys',t=>{
  const {spawnSync}=require('node:child_process'),os=require('node:os'),path=require('node:path');
  if(spawnSync('swift',['--version'],{encoding:'utf8'}).status!==0){t.skip('Swift unavailable locally; this runs on the macOS IPA workflow');return;}
  const code=native.slice(native.indexOf('private func geminiTokenCalendar('),native.indexOf('private func geminiKeyStatus('));
  const selection=native.slice(native.indexOf('private func geminiOverloadFallback('),native.indexOf('private func geminiQuotaScope('));
  assert.doesNotMatch(code,/geminiMarkQuota|geminiQuotaPreference|removeObject/);
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hbook-daily-'));
  const file=path.join(dir,'main.swift');
  fs.writeFileSync(file,'import Foundation\nstruct GeminiCredential { let id: String }\nfinal class Harness {\nvar blocked = Set<String>()\nvar legacy = Set<String>()\nfunc geminiCooldown(_ key: GeminiCredential) -> Double { blocked.contains(key.id) ? Date().timeIntervalSince1970 + 1000 : 0 }\nfunc geminiLegacyNeedsConfirmation(_ key: GeminiCredential, model: String) -> Bool { legacy.contains(key.id) }\n'+(code+selection).replace(/private func /g,'func ')+'\n}\n'+`
let h = Harness()
let key = GeminiCredential(id: "test-" + UUID().uuidString)
let totalKey = "hbook.gemini.tokens." + key.id
let dailyKey = "hbook.gemini.dailyTokens." + key.id
defer { UserDefaults.standard.removeObject(forKey: totalKey); UserDefaults.standard.removeObject(forKey: dailyKey) }
let formatter = ISO8601DateFormatter()
let before = formatter.date(from: "2026-12-08T07:59:59Z")!
let after = formatter.date(from: "2026-12-08T08:00:01Z")!
assert(h.geminiTokenDay(before) == "2026-12-07")
assert(h.geminiTokenDay(after) == "2026-12-08")
UserDefaults.standard.set(248138, forKey: totalKey)
let migrated = h.geminiDailyUsage(key, now: before)
assert(migrated["tokens"] as? Int == 0 && migrated["partial"] as? Bool == true)
let added = h.geminiDailyUsage(key, adding: 150, now: before)
assert(added["tokens"] as? Int == 150)
assert(h.geminiDailyUsage(key, now: before)["tokens"] as? Int == 150)
let reset = h.geminiDailyUsage(key, now: after)
assert(reset["tokens"] as? Int == 0 && reset["partial"] as? Bool == false)
assert(h.geminiDailyUsage(key, adding: -5, now: after)["tokens"] as? Int == 0)
assert(UserDefaults.standard.integer(forKey: totalKey) == 248138)
for (stamp, hours) in [("2026-03-08T12:00:00Z", 23.0), ("2026-11-01T12:00:00Z", 25.0)] {
 let date = formatter.date(from: stamp)!
 let start = h.geminiTokenCalendar().startOfDay(for: date).timeIntervalSince1970
 assert(h.geminiTokenDayResetAt(date) - start == hours * 3600)
}
print("Native daily migration, reset and DST passed")
let pool = (1...7).map { GeminiCredential(id: "key-" + String($0)) }
var seen = Set(["key-1", "key-2"])
assert(h.geminiOverloadFallback(pool, from: pool[0], attempted: seen, model: "same-model")?.id == "key-3")
seen.formUnion(["key-3", "key-4"])
assert(h.geminiOverloadFallback(pool, from: pool[0], attempted: seen, model: "same-model")?.id == "key-5")
seen.formUnion(["key-5", "key-6"])
assert(h.geminiOverloadFallback(pool, from: pool[0], attempted: seen, model: "same-model")?.id == "key-7")
seen.insert("key-7")
assert(h.geminiOverloadFallback(pool, from: pool[0], attempted: seen, model: "same-model") == nil)
h.blocked.insert("key-3"); h.legacy.insert("key-4")
assert(h.geminiOverloadFallback(pool, from: pool[0], attempted: ["key-1", "key-2"], model: "same-model")?.id == "key-5")
print("Native overload selection skips failed, blocked and unconfirmed keys")
`);
  try{const run=spawnSync('swift',[file],{encoding:'utf8',timeout:60000});assert.equal(run.status,0,run.stdout+'\n'+run.stderr);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('Chinese detection, glossary and chapter-sized request',()=>{
  assert.equal(f.aiIsChinese(data.body),true);
  assert.equal(f.aiIsChinese('Tần Tranh đang điều khiển cơ giáp.'),false);
  assert.equal(f.aiBookTerms(Array.from({length:844},(_,i)=>'名'+i+'=Tên '+i).join('\n')).length,844);
  assert.equal(f.aiLocalBookTerms('秦铮=Tần Tranh\n曦辉=Hi Huy\n曦族=Hi tộc',data.body),'秦铮 = Tần Tranh\n曦辉 = Hi Huy');
  const parts=f.aiBuildTranslationParts(data);
  assert.equal(parts.length,1);assert.equal(parts[0].entries.length,3);
  assert.equal(parts[0].entries[0].id,0);
  assert.equal(parts[0].entries[1].text,'秦铮看着曦辉LY2-01机甲。');
});
test('Title and paragraph marker preservation; incomplete/corrupt output rejected',()=>{
  const parts=f.aiBuildTranslationParts(data);
  const output='[P0000] Chương 1: Từ khoáng tinh bắt đầu\n[P0001] Tần Tranh nhìn cỗ cơ giáp Hi Huy LY2-01.\n[P0002] “Bắt đầu!”\n[END]';
  const decoded=f.aiDecodeTranslation(output,parts[0],'STOP');
  const withoutEnd=output.replace('\n[END]','');
  assert.equal(f.aiAssemble(parts,[f.aiDecodeTranslation(withoutEnd,parts[0],'STOP')]).body,f.aiAssemble(parts,[decoded]).body);
  assert.throws(()=>f.aiDecodeTranslation(withoutEnd,parts[0],'MAX_TOKENS'));
  assert.throws(()=>f.aiDecodeTranslation(withoutEnd,parts[0],undefined));
  const assembled=f.aiAssemble(parts,[decoded]);
  assert.equal(assembled.title,'Chương 1: Từ khoáng tinh bắt đầu');
  assert.equal(assembled.body,'Tần Tranh nhìn cỗ cơ giáp Hi Huy LY2-01.\n\n“Bắt đầu!”');
  for(const broken of [output.replace('[P0002] “Bắt đầu!”\n',''),output+'\nThừa',output.replace('[P0002]','[P0001]'),output.replace('LY2-01','LY201'),output.replace('Tần Tranh','秦铮'),output.replace('Chương 1:','Chương 2:')])assert.throws(()=>f.aiDecodeTranslation(broken,parts[0],'STOP'));
});
test('Unusually long chapters split safely and preserve IDs',()=>{
  const p=f.aiBuildTranslationParts({...data,body:'秦铮'.repeat(8000)},3000,100);
  assert.ok(p.length>1);
  const entries=p.flatMap(x=>x.entries);
  assert.equal(entries.map(x=>x.id).join(','),Array.from({length:entries.length},(_,i)=>i).join(','));
  assert.equal(entries.filter(x=>!x.title).map(x=>x.text).join(''),'秦铮'.repeat(8000));
});
test('Template variables, local dictionary, previous context and marker output protocol',()=>{
  const book={aiDictionary:'秦铮=Tần Tranh\n曦族=Hi tộc',aiPrompt:'Dùng hắn trong lời kể',aiMemory:'Tần Tranh là nhân vật chính'};
  const prefs={translationSystem:'Dịch {source_language} sang {target_language}. {style_prompt}',translationStyle:'Tự nhiên',glossary:true};
  const instructions=f.aiTranslationInstructions(book,data.body,prefs);
  assert.match(instructions,/Tần Tranh/);assert.match(instructions,/Dùng hắn/);assert.match(instructions,/Tự nhiên/);assert.match(instructions,/\[END\]/);assert.doesNotMatch(instructions,/曦族/);assert.doesNotMatch(instructions,/\{source_language\}/);
});
test('Reader preserves original and saved title without invoking convert pipeline',()=>{
  const a=src.indexOf('function chosenBody('),b=src.indexOf('async function originalChapter(',a);
  const c=vm.runInNewContext(src.slice(a,b)+'\n({chosenBody,chosenTitle})');
  const book={epubEdits:{0:{translated:true,body:'Đã dịch',title:'Chương 1'}}};
  assert.equal(c.chosenBody(book,'原文',0),'Đã dịch');assert.equal(c.chosenTitle(book,data),'Chương 1');
  book.aiReadOriginal=true;assert.equal(c.chosenBody(book,'原文',0),'原文');assert.equal(c.chosenTitle(book,data),data.chapter);
  assert.doesNotMatch(html,/Biên tập EPUB|epubAIAnalyzeStyle|epubAIReference|epubAIReedit/);
});
test('Streaming, Keychain, quota stop, reader cancellation and one-chapter prefetch',()=>{
  assert.match(native,/kSecClassGenericPassword/);assert.match(native,/kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly/);assert.match(native,/x-goog-api-key/);
  assert.match(native,/streamGenerateContent\?alt=sse/);assert.match(native,/URLSession\.shared\.bytes\(for: request\)/);assert.match(native,/reason == "STOP"/);assert.match(native,/geminiMarkQuota/);assert.match(native,/if invalidKey/);
  assert.match(native,/"thinkingLevel": "MINIMAL"/);assert.match(native,/"thinkingLevel": "LOW"/);
  assert.match(src,/function aiSchedulePrefetch/);assert.match(src,/originalChapter\(book,index\+1\)/);assert.match(src,/aiJob\.prefetch=false/);
  assert.match(src,/action:'translate'/);assert.match(src,/action:'cancel'/);assert.match(src,/epubAIWork/);
  assert.match(html,/id="epubAIPrefetch"/);assert.match(workflow,/Hbook_AI-Build\$\{GITHUB_RUN_NUMBER\}\.ipa/);
  assert.match(workflow,/__HBOOK_BUILD__/);
});

test('Structured fallback validates IDs and content without END',()=>{
  const parts=f.aiBuildTranslationParts(data);
  const translations=[{id:0,text:'Chương 1: Từ khoáng tinh bắt đầu'},{id:1,text:'Tần Tranh nhìn cỗ cơ giáp Hi Huy LY2-01.'},{id:2,text:'“Bắt đầu!”'}];
  const out=f.aiAssemble(parts,[f.aiDecodeTranslation(JSON.stringify({translations}),parts[0],'STOP',true)]);
  assert.match(out.body,/LY2-01/);
  assert.throws(()=>f.aiDecodeTranslation(JSON.stringify({translations:translations.slice(0,2)}),parts[0],'STOP',true));
  assert.throws(()=>f.aiDecodeTranslation(JSON.stringify({translations}),parts[0],'MAX_TOKENS',true));
  const system=f.aiTranslationInstructions({},data.body,{translationSystem:'Dịch truyện Trung sang Việt.'},true);
  assert.match(system,/"translations"/);assert.doesNotMatch(system,/Không dùng JSON/);
  assert.match(src,/!j\.sample&&!j\.structuredRetry&&!j\.repair\)\{j\.structuredRetry=true/);
  assert.match(native,/generation\["responseJsonSchema"\]/);
  assert.match(native,/"finishReason": reason/);
});

test('All editable translation settings have clear and replace-paste controls',()=>{
  const ids=['epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary'];
  for(const id of ids){
    assert.ok(html.includes('data-ai-clear="'+id+'"'),id+' clear');
    assert.ok(html.includes('data-ai-paste="'+id+'"'),id+' paste');
    assert.ok(html.includes('data-ai-import="'+id+'"'),id+' import TXT');
    assert.ok(html.includes('id="'+id+'Feedback"'),id+' feedback');
  }
  assert.match(native,/case "pasteText":/);
  assert.match(native,/UIPasteboard\.general\.string/);
  assert.match(src,/d\.action==='pasteText'/);
  assert.match(src,/aiStopPaste\(\);aiFlushConfig\(\)/);
  const a=src.indexOf('const aiTextFields='),b=src.indexOf('let aiPastePending=',a);
  const v=vm.runInNewContext(src.slice(a,b)+'\naiValidateReplacement',{aiBookTerms:f.aiBookTerms});
  assert.equal(v('epubAIBookPrompt','Yêu cầu mới'),'Yêu cầu mới');
  assert.equal(v('epubAIBookPrompt','',true),'');
  assert.equal(v('epubAIBookDictionary','秦铮=Tần Tranh'),'秦铮=Tần Tranh');
  assert.throws(()=>v('epubAIBookDictionary','không phải từ điển'));
  assert.throws(()=>v('epubAIBookPrompt','   '));
  assert.throws(()=>v('epubAIStylePrompt','a'.repeat(20001)));
  assert.throws(()=>v('epubAIKey','secret'));
});

test('Global prompts restore after app.js and persist independently from the selected book',()=>{
  assert.match(src,/if\(typeof window\.hbookAIGetPrefs!=='function'\)document\.addEventListener\('DOMContentLoaded',setupAi/);
  assert.match(src,/aiBook=book;aiLoadBookConfig\(book\);aiLoadSharedConfig\(\)/);
  assert.match(src,/window\.addEventListener\('pagehide',aiStopPaste\)/);
  const a=src.indexOf('function aiConfigVisible('),b=src.indexOf('function aiRenderKeyPool(',a);
  let prefs={translationSystem:'Hệ thống đã lưu',translationStyle:'Phong cách đã lưu',glossary:true},writes=0;
  const fields=Object.fromEntries(['epubAIModel','epubAITranslationSpeed','epubAITransport','epubAIAuto','epubAIPrefetch','epubAIScreen','epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary','epubAIUseGlossary','epubAIDictionaryStatus','epubAIConfigBook'].map(id=>[id,{value:'',checked:true,textContent:'',classList:{contains:()=>false}}]));
  const ctx={aiEl:id=>fields[id],aiPrefs:()=>prefs,aiDefaultTranslation:'Mặc định',aiDefaultModel:'gemini-3.5-flash-lite',aiJob:null,aiStatus:()=>{},aiBook:null,aiStopPaste:()=>{},aiTextFields:{},aiFieldFeedback:()=>{},aiBookTerms:f.aiBookTerms,aiGlossaryEnabled:(book)=>(book.aiGlossaryEnabled??prefs.glossary)!==false,window:{hbookAISetPrefs:change=>{prefs={...prefs,...change}},hbookAISaveBooks:()=>{writes++}}};
  const c=vm.runInNewContext(src.slice(a,b)+'\n({aiLoadSharedConfig,aiLoadBookConfig,aiFlushConfig})',ctx);
  const first={id:'a',type:'epub',title:'Cơ Giáp',aiPrompt:'Dùng hắn',aiDictionary:'秦铮=Tần Tranh',aiMemory:'Quan hệ A',aiGlossaryEnabled:true};
  const second={id:'b',type:'epub',title:'Truyện B',aiGlossaryEnabled:true};
  ctx.aiBook=first;c.aiLoadSharedConfig();c.aiLoadBookConfig(first);
  assert.equal(fields.epubAIStylePrompt.value,'Phong cách đã lưu');
  fields.epubAIStylePrompt.value='Văn phong mới';fields.epubAIUseGlossary.checked=false;c.aiFlushConfig();
  assert.equal(prefs.translationStyle,'Văn phong mới');assert.equal(first.aiGlossaryEnabled,false);
  ctx.aiBook=second;c.aiLoadBookConfig(second);c.aiLoadSharedConfig();
  assert.equal(fields.epubAIStylePrompt.value,'Văn phong mới');
  assert.equal(fields.epubAIBookDictionary.value,'');assert.equal(fields.epubAIBookPrompt.value,'');assert.equal(fields.epubAIUseGlossary.checked,true);
  fields.epubAIBookPrompt.value='Yêu cầu B';c.aiFlushConfig();
  assert.equal(second.aiPrompt,'Yêu cầu B');assert.equal(first.aiPrompt,'Dùng hắn');
  ctx.aiBook=first;c.aiLoadBookConfig(first);
  assert.equal(fields.epubAIBookDictionary.value,'秦铮=Tần Tranh');assert.equal(fields.epubAIUseGlossary.checked,false);
  assert.ok(writes>=2);
});

test('Repair only failed paragraphs and preserve validated translations',()=>{
  const g=f.aiBuildTranslationParts(data)[0];
  const raw='[P0000] Chương 1: Từ khoáng tinh bắt đầu\n[P0001] 秦铮 LY2-01\n[P0002] “Bắt đầu!”';
  const checked=f.aiInspectTranslation(raw,g,'STOP'),plan=f.aiPlanRepair(g,checked);
  assert.equal(checked.accepted.length,2);
  assert.equal(plan.group.entries.length,1);
  assert.equal(plan.group.entries[0].id,1);
  const repaired=f.aiDecodeTranslation(JSON.stringify({translations:[{id:1,text:'Tần Tranh nhìn Hi Huy LY2-01.'}]}),plan.group,'STOP',true);
  const result=f.aiMergeRepair(g,plan.accepted,repaired);
  assert.equal(result.length,3);
  assert.equal(result[0].text,checked.accepted[0].text);
  assert.equal(result[2].text,checked.accepted[1].text);
  assert.throws(()=>f.aiMergeRepair(g,plan.accepted,[]));
  assert.throws(()=>f.aiInspectTranslation(raw.replace('[P0001]','[P0002]'),g,'STOP'));
  assert.throws(()=>f.aiInspectTranslation(raw,g,'MAX_TOKENS'));
  const prompt=f.aiPromptFor({parts:[g],repair:plan,book:{},index:0,prefs:{translationSystem:'Dịch Trung Việt'}},0);
  assert.match(prompt.prompt,/"id":1/);assert.doesNotMatch(prompt.prompt,/"id":2/);
  assert.match(prompt.system,/"translations"/);
  assert.match(src,/j\.metrics\.calls\+\+/);
  assert.match(native,/"thinkingMode": thinkingMode/);
});

test('Fanqie public-source adapter preserves IDs and refuses encoded chapter text',()=>{
  const first=src.indexOf('function fanqieURL('),last=src.indexOf('const fanqieRequests=',first);
  const a=vm.runInNewContext(src.slice(first,last)+'\n({fanqieURL,fanqiePlainText,fanqieParseCatalog,fanqieParseChapter,fanqieMergeCatalog})',{aiIsChinese:f.aiIsChinese});
  assert.equal(a.fanqieURL('https://fanqienovel.com/page/7488955435421010968','page').id,'7488955435421010968');
  assert.equal(a.fanqieURL('https://evil.test/page/7488955435421010968'),null);
  assert.equal(a.fanqieURL('http://fanqienovel.com/page/7488955435421010968'),null);
  const clean='陈野看着远方，缓缓走向车队。'.repeat(20);
  assert.equal(a.fanqiePlainText(clean),clean);
  assert.throws(()=>a.fanqiePlainText(clean+'\uE001'),/font riêng/);
  assert.throws(()=>a.fanqiePlainText(clean+'请下载番茄小说APP继续阅读'));
  const make=(id,title)=>({getAttribute:()=>'/reader/'+id,textContent:title});
  const anchors=[make('7488958465990197784','第1章 车队第一铁律'),make('7488958465990197784','第1章 重复'),make('7488958465990197785','第2章 自行车变三轮车')];
  const cat=a.fanqieParseCatalog({querySelector:k=>k==='h1'?{textContent:'序列公路求生'}:null,querySelectorAll:()=>anchors});
  assert.equal(cat.chapters.length,2);assert.equal(cat.title,'序列公路求生');
  assert.equal(a.fanqieMergeCatalog({epubChapters:[cat.chapters[0]]},cat.chapters)[0].id,cat.chapters[0].id);
  assert.equal(a.fanqieParseChapter({querySelector:()=>({querySelectorAll:()=>[{textContent:clean}]})},'第1章'),clean);
  assert.match(native,/message.name == "hbookFanqie"/);
  assert.match(html,/id="fanqieScreen"/);
});

test('Online source recognizes ixdzs chapter titles independently from link indices and preserves translations when sorting',()=>{
  const first=src.indexOf('function fanqieURL('),last=src.indexOf('const fanqieRequests=',first);
  const a=vm.runInNewContext(src.slice(first,last)+'\n({onlineURL,onlineChapterLink,onlineParseCatalog,onlineApplyCatalog,onlineChapterNumber})',{URL,aiIsChinese:f.aiIsChinese});
  const book={type:'epub',source:'ixdzs',url:'https://ixdzs.tw/read/644064/',epubChapters:[],epubIndex:0};
  const make=(href,title)=>({getAttribute:()=>href,textContent:title});
  const doc={querySelector:k=>k==='h1'?{textContent:'序列公路求生：我在末日升級物資'}:null,querySelectorAll:()=>[
    make('/read/644064/p1384.html','第1385章 圍攻監獄長4'),
    make('/read/644064/p1383.html','第1384章 圍攻監獄長3'),
    make('/read/other/p1.html','第1章 其他小說')]};
  const cat=a.onlineParseCatalog(doc,book);
  assert.equal(cat.chapters.length,2);
  a.onlineApplyCatalog(book,cat.chapters,null);
  assert.equal(book.epubChapters[0].title,'第1384章 圍攻監獄長3');
  book.epubIndex=1;book.epubEdits={1:{body:'Bản dịch đúng'}};
  a.onlineApplyCatalog(book,[{id:'1382',path:'https://ixdzs.tw/read/644064/p1382.html',title:'第1383章 圍攻監獄長2'}],null);
  assert.equal(book.epubIndex,2);assert.equal(book.epubEdits[2].body,'Bản dịch đúng');
  assert.equal(a.onlineChapterLink(book,'https://other.example/read/644064/p1.html'),null);
  assert.equal(a.onlineChapterLink(book,'/read/644065/p1.html'),null);
  assert.equal(a.onlineURL('https://127.0.0.1/book'),null);
  assert.match(native,/completionHandler\(nil\)/);
  assert.match(html,/id="fanqieAddChapter"/);
});

test('Online catalog is a top-level screen, visible while the reader is hidden',()=>{
  const stack=[];
  let found=false;
  for(const m of html.matchAll(/<\/?section\b[^>]*>/g)){
    if(m[0].startsWith('</')){assert.ok(stack.length,'unmatched closing section');stack.pop();continue;}
    const id=m[0].match(/\bid="([^"]+)"/)?.[1]||'section';
    if(id==='fanqieScreen'){
      found=true;
      assert.deepEqual(stack,[],'online catalog must not descend from the hidden reader');
    }
    stack.push(id);
  }
  assert.ok(found);
  assert.deepEqual(stack,[],'all screen sections must be closed');
  const start=src.indexOf('function fanqieCatalog('),end=src.indexOf('function fanqieActivate(',start);
  const screen={classList:{remove(name){assert.equal(name,'hidden');this.visible=true;}},scrollTop:120};
  const fields={fanqieScreen:screen,fanqieCatalogBody:{scrollTop:120},fanqieSearch:{value:'old'},fanqieManualText:{value:'old'}};
  let refreshes=0,rendered=0;
  const context={fanqiePanel:null,fqEl:id=>fields[id],fanqieRenderList:()=>{rendered++;},fanqieStatus:()=>{},fanqieRefresh:()=>{refreshes++;}};
  const open=vm.runInNewContext(src.slice(start,end)+'\nfanqieCatalog',context);
  open({source:'ixdzs',epubChapters:[{id:'1'}]});
  assert.equal(screen.classList.visible,true);
  assert.equal(screen.scrollTop,0);
  assert.equal(fields.fanqieCatalogBody.scrollTop,0);
  assert.equal(rendered,1);
  assert.equal(refreshes,0);
  open({source:'ixdzs',epubChapters:[]});
  assert.equal(refreshes,1);
});

test('Short translation probe isolates prompts and uses streaming generation',()=>{
  const parts=f.aiBuildTranslationParts(data);
  const book={aiPrompt:'CUSTOM_SENTINEL',aiDictionary:'秦铮=DICT_SENTINEL',aiMemory:'MEMORY_SENTINEL',epubEdits:{0:{body:'PREVIOUS_SENTINEL'}}};
  const job={parts,book,index:1,prefs:{translationSystem:'SYSTEM_SENTINEL',translationStyle:'STYLE_SENTINEL'},sample:true};
  const p=f.aiPromptFor(job,0);
  assert.doesNotMatch(p.system+p.prompt,/SENTINEL/);
  assert.match(p.prompt,/今天天气很好/);
  assert.doesNotMatch(p.system+p.prompt,/\[P0000\]|秦铮/);
  assert.match(src,/j\.sample\?'stream':j\.prefs\.translationTransport==='full'/);
  assert.match(src,/transport,sample:!!j\.sample/);
  assert.match(native,/if #available\(iOS 15.0, \*\), !useFull/);
  assert.match(native,/endpoint \+ ":generateContent"/);
  assert.match(src,/j\.sample\?90:quality\?200:120/);
  assert.match(src,/d\.action==='translationState'/);
  assert.match(native,/"stage": "HTTP/);
  assert.match(html,/id="epubAITransport"/);
});

test('API key-only settings preserve existing credentials and display unknown quota honestly',()=>{
  assert.doesNotMatch(native,/case "updateProject":|private func geminiUpdateProject/);
  assert.match(native,/GeminiCredential\(id: UUID\(\)\.uuidString, label: "API \\\(number\)", project: "", key: key\)/);
  assert.match(native,/credential\.project\.isEmpty \? "key:" \+ credential\.id : "project:" \+ credential\.project/);
  assert.match(native,/for record in Set\(scopes\) where deadline >= \(groups\[record\] \?\? 0\)/);
  assert.match(native,/credential\.project\.isEmpty \? "unknown" : "project"/);
  assert.match(native,/private let geminiPoolAccount = "personal-keys-v2"/);
  assert.match(native,/JSONDecoder\(\)\.decode\(\[GeminiCredential\]\.self, from: data\)/);
  for(const id of ['epubAIAdvanced','epubAIExistingProject','epubAIProjectStatus','epubAIUpdateProject','epubAIKeyLabel','epubAIProject','epubAIRefreshKeys']){
    assert.ok(!html.includes('id="'+id+'"'),id+' removed from HTML');
    assert.ok(!src.includes("'"+id+"'"),id+' removed from JS');
  }
  assert.match(src,/aiPost\(\{action:'saveKey',key\}\)/);
  const a=src.indexOf('function aiRetryTime('),b=src.indexOf('function aiRenderKeyPool(',a);
  const h=vm.runInNewContext(src.slice(a,b)+'\n({aiRetryTime,aiQuotaLabel})');
  const retryAt=Date.now()/1000+600;
  assert.equal(h.aiQuotaLabel({retryAt,quotaScope:'unknown'}),'Chưa rõ hạn mức · chờ');
  assert.equal(h.aiQuotaLabel({retryAt,quotaScope:'project',project:'my-project'}),'Tạm dừng dự án');
  assert.equal(h.aiQuotaLabel({retryAt:0,project:''}),'Chưa bị Hbook tạm dừng');
  assert.equal(h.aiQuotaLabel({retryAt:0,project:'my-project'}),'Chưa bị Hbook tạm dừng');
  assert.ok(h.aiRetryTime(retryAt));
  assert.equal(h.aiRetryTime(0),'');
});

test('Generic quota messages do not become global billing suspensions',()=>{
  const a=src.indexOf('function aiRetryTime('),b=src.indexOf('function aiRenderKeyPool(',a);
  const h=vm.runInNewContext(src.slice(a,b)+'\n({aiRetryTime,aiQuotaLabel})');
  const retryAt=Date.now()/1000+3600;
  assert.equal(h.aiQuotaLabel({retryAt,quotaScope:'legacy'}),'Chờ hạn mức cũ · chưa rõ nguyên nhân');
  assert.equal(h.aiQuotaLabel({retryAt,quotaScope:'daily'}),'hết quota');
  assert.equal(h.aiQuotaLabel({retryAt,quotaScope:'minute'}),'hết quota');
  assert.equal(h.aiQuotaLabel({retryAt,quotaScope:'billing'}),'Lỗi thanh toán · kiểm tra Billing');
  assert.doesNotMatch(native,/lower\.contains\("billing"\)/);
  assert.doesNotMatch(native,/let scope = all \? "all"/);
  assert.match(native,/if status == 402 \{ return "payment" \}/);
  assert.match(native,/case 402, 429:/);
  assert.match(native,/if credential\.project\.isEmpty && \(groups\["all"\] \?\? 0\) > now \{ return "legacy" \}/);
  assert.match(native,/let scope = geminiQuotaStorageScope\(credential\)/);
  assert.match(native,/message\.replacingOccurrences\(of: credential\.key, with: "••••"\)/);
});

test('Unscoped legacy cooldown is advisory for named projects; scoped limits remain authoritative',()=>{
  assert.match(native,/let scoped = groups\[geminiQuotaStorageScope\(credential\)\] \?\? 0/);
  assert.match(native,/let inherited = credential\.project\.isEmpty \? max\(scoped, max\(groups\["all"\] \?\? 0, groups\["project:"\] \?\? 0\)\) : scoped/);
  assert.match(native,/"legacyRetryAt": geminiQuotaGroups\(\)\["all"\] \?\? 0/);
  assert.match(native,/guard geminiCooldown\(first\) <= Date\(\)\.timeIntervalSince1970/);
  assert.match(native,/packet\["manual"\] as\? Bool != true/);
  assert.match(src,/manual:force\|\|sample/);
  assert.match(src,/manual:!!j\.manual/);
  assert.match(src,/if\(aiLegacyPending\(aiKeySnapshot,aiPrefs\(\)\.model\|\|aiDefaultModel\)\|\|!aiAutoEnabled\(\)/);
  const start=native.indexOf('case 402, 429:'),end=native.indexOf('case 503, 504:',start);
  assert.ok(start>=0&&end>start);
  const quota=native.slice(start,end);
  assert.match(quota,/geminiMarkQuota\(resolved, seconds: delay, kind: kind\)/);
  assert.match(quota,/if !sample && status == 429,\s*let next = self\.geminiProjectQuotaFallback/);
  assert.match(quota,/return/);
});


test('Temporary app switches keep the current request and silent cancellation clears stale progress',()=>{
  const a=src.indexOf('function aiCancel('),b=src.indexOf('function aiProgress(',a);
  const h=vm.runInNewContext(
    "let aiJob={requestId:'tr-current'},aiPending=null,aiPrefetchEpoch=0,aiTicker=null; const document={hidden:false}; const log=[]; const aiPost=p=>log.push(p); const aiSetBusy=()=>log.push('buttons'); const aiStatus=s=>log.push(s); const aiBanner=s=>log.push(s); const aiFlushConfig=()=>log.push('flush'); const aiProgress=()=>log.push('progress');\n"
    +src.slice(a,b)
    +"\n({document,log,aiHandleVisibility,aiCancel,job:()=>aiJob,epoch:()=>aiPrefetchEpoch})");
  h.document.hidden=true;
  h.aiHandleVisibility();
  assert.equal(h.job().requestId,'tr-current');
  assert.equal(h.epoch(),1);
  assert.equal(h.log.some(x=>x?.action==='cancel'),false);
  h.document.hidden=false;
  h.aiHandleVisibility();
  assert.equal(h.job().requestId,'tr-current');
  assert.ok(h.job().resumeGraceUntil>Date.now());
  assert.ok(h.log.includes('progress'));
  assert.equal(h.log.some(x=>x?.action==='cancel'),false);
  h.aiCancel(false);
  assert.equal(h.job(),null);
  assert.ok(h.log.some(x=>x?.action==='cancel'&&x.requestId==='tr-current'));
  assert.ok(h.log.some(x=>typeof x==='string'&&x==='Đã hủy dịch.'));
  assert.match(src,/addEventListener\('visibilitychange',aiHandleVisibility\)/);
  assert.match(src,/!document\.hidden&&Date\.now\(\)>=\(j\.resumeGraceUntil\|\|0\)/);
  assert.match(src,/if\(document\.hidden\|\|epoch!==aiPrefetchEpoch/);
});

test('Minimal generation probe uses fixed text, one selected credential and skips chapter-format validation',()=>{
  assert.match(native,/if sample && !editorOnly \{/);
  assert.match(native,/let editorOnly = packet\["editorOnly"\] as\? Bool \?\? false/);
  assert.match(native,/let fast = sample \|\|/);
  assert.match(native,/if !sample && !overloadRetry/);
  assert.match(native,/if invalidKey \{\s*if sample \{/);
  assert.match(native,/payload\["httpStatus"\] = status/);
  assert.match(native,/let ns = error as NSError/);
  assert.match(native,/HTTP 403: Gemini từ chối quyền truy cập/);
  assert.match(src,/if\(job\.sample\)return \{system:/);
  assert.match(src,/const data=sample\?\{index:book\.epubIndex/);
  assert.match(src,/if\(j\.sample\)\{\s*const value=String\(d\.text/);
  assert.match(src,/Kết quả thử:/);
});

test('Streaming probe honors minimum thinking, preserves HTTP status on transport failure and does not change the model after listModels',()=>{
  assert.match(native,/useFull = !sample && packet\["transport"\]/);
  assert.match(native,/if !sample && packet\["structured"\]/);
  const a=native.indexOf('private func hbookGeminiGenerationBody('),b=native.indexOf('// Container app:',a);
  assert.ok(a>=0&&b>a);
  assert.match(native.slice(a,b),/if sample && !editorOnly[\s\S]*?"generationConfig": generation\]/);
  assert.match(native,/let requestTimeout: TimeInterval = sample \? 75 : \(fast \? 100 : 180\)/);
  assert.equal((native.match(/request\.timeoutInterval = requestTimeout/g)||[]).length,2);
  assert.match(native,/upstreamResponse = response/);
  assert.match(native,/handleResponse\(nil, upstreamResponse, error\)/);
  const start=src.indexOf("if(d.action==='test'){"),end=src.indexOf('const j=aiJob;',start);
  assert.ok(start>=0&&end>start);
  assert.doesNotMatch(src.slice(start,end),/hbookAISetPrefs/);
  assert.match(src.slice(start,end),/Chưa thử dịch/);
});

test('Simplified settings remove memory and previews without changing stored translations or probe status',()=>{
  const retired=['epubAIBookMemory','epubAIOriginal','epubAIPreview','epubAIShowOriginal','epubAIShowEdited'];
  for(const id of retired){assert.ok(!html.includes(id),id+' HTML');assert.ok(!src.includes(id),id+' JS');}
  assert.doesNotMatch(native,/epubAIBookMemory/);
  const system=f.aiTranslationInstructions({aiMemory:'RETIRED_MEMORY_SENTINEL',aiPrompt:'KEEP_CUSTOM',aiDictionary:'秦铮=KEEP_TERM'},data.body,{translationSystem:'Dịch {memory_prompt}',glossary:true});
  assert.doesNotMatch(system,/RETIRED_MEMORY_SENTINEL|\{memory_prompt\}/);
  assert.match(system,/KEEP_CUSTOM/);
  assert.match(system,/KEEP_TERM/);
  assert.match(src,/Kết quả thử:/);
  assert.match(src,/b\.epubEdits\[j\.index\]=\{body:result\.body,title:result\.title,translated:true/);
  assert.match(src,/if\(book\.aiReadOriginal\)\{book\.aiReadOriginal=false;book\.position=0;\}/);
  assert.match(src,/j\.received=Math\.max/);
  assert.match(src,/aiPost\(\{action:'keyStatus'\}\);aiSetBusy\(\)/);
});

test('Chapter tabs keep at most fifty entries, preserve real indices and include EPUB front matter',()=>{
  const a=src.indexOf('const CHAPTER_TAB_SIZE='),b=src.indexOf('let fanqiePanel=null',a);
  const buttons=[];
  const doc={createElement:()=>({setAttribute(k,v){this[k]=v;},offsetLeft:0,offsetWidth:80})};
  const {chapterPages,chapterPageFor,renderChapterTabs}=vm.runInNewContext(src.slice(a,b)+'\n({chapterPages,chapterPageFor,renderChapterTabs})',{document:doc});
  const rows=[{c:{title:'Phần 1'},i:0},...Array.from({length:123},(_,i)=>({c:{title:'第'+(i+1)+'章 测试'},i:i+1}))];
  const pages=chapterPages(rows);
  assert.equal(pages.map(p=>p.rows.length).join(','),'1,50,50,23');
  assert.equal(pages.map(p=>p.label).join(','),'Phần đầu,1–50,51–100,101–123');
  assert.equal(chapterPageFor(pages,69),2);
  assert.equal(pages.flatMap(p=>p.rows.map(r=>r.i)).join(','),rows.map(r=>r.i).join(','));
  const web=Array.from({length:1800},(_,i)=>({c:{title:'第'+(i+1)+'章'},i}));
  const webPages=chapterPages(web);assert.equal(webPages.length,36);assert.equal(chapterPageFor(webPages,1725),34);assert.equal(webPages[34].label,'1701–1750');
  const filtered=web.filter(r=>r.i>=1720&&r.i<1728);
  assert.equal(chapterPages(filtered)[0].rows[5].i,1725);
  const unnumbered=Array.from({length:103},(_,i)=>({c:{title:'Phần '+i},i}));
  assert.equal(chapterPages(unnumbered).map(p=>p.rows.length).join(','),'50,50,3');
  let selected=-1;
  const host={replaceChildren(){buttons.length=0;},append(b){buttons.push(b);},clientWidth:320,scrollLeft:0};
  renderChapterTabs(host,pages,2,i=>{selected=i;});
  assert.equal(buttons[2]['aria-pressed'],'true');
  buttons[3].onclick();assert.equal(selected,3);
  const app=fs.readFileSync('app.js','utf8'),css=fs.readFileSync('style.css','utf8');
  assert.match(app,/HbookEpub\.chapterPageFor\(pages,book\.epubIndex/);
  assert.match(app,/await HbookEpub\.jump\(book,i\)/);
  assert.match(src,/pages\[p\.page\]\?\.rows/);
  assert.doesNotMatch(src,/rows\.slice\(-100\)/);
  assert.match(html,/id="epubTocTabs"/);assert.match(html,/id="fanqieTabs"/);
  assert.match(css,/#epubToc,#fanqieScreen\{display:flex;flex-direction:column;overflow:hidden\}/);
  assert.match(css,/#epubTocList,#fanqieCatalogBody\{[^}]*overflow-y:auto/);
});

test('TXT import is available for every prompt, accepts UTF-8 and BOM-marked UTF-16, and rejects invalid text without replacing the old value',async()=>{
  const a=src.indexOf('function aiImportFileId('),b=src.indexOf('function aiSetupTextActions(',a);
  const fields={epubAISystemPrompt:{value:'old'},epubAIStylePrompt:{value:'old'},epubAIBookPrompt:{value:'old'},epubAIBookDictionary:{value:'old'}};
  let applied=[],errors=[];
  const ctx={TextDecoder,aiBook:{id:'first'},aiConfigVisible:()=>true,aiEl:id=>fields[id],aiFilePending:null,aiTextFields:Object.fromEntries(Object.keys(fields).map(id=>[id,{max:30000}])),aiApplyReplacement:(...args)=>applied.push(args),aiFieldFeedback:(...args)=>errors.push(args)};
  const h=vm.runInNewContext(src.slice(a,b)+'\n({aiReadTextFile,aiReceiveFile})',ctx);
  const file=bytes=>({name:'prompt.txt',size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer});
  assert.equal(await h.aiReadTextFile(file(Buffer.from('Dịch tự nhiên','utf8')),30000),'Dịch tự nhiên');
  assert.equal(await h.aiReadTextFile(file([255,254,65,0,66,0]),30000),'AB');
  await assert.rejects(()=>h.aiReadTextFile(file([255,255,0]),30000),/mã hóa TXT/);
  await assert.rejects(()=>h.aiReadTextFile(file([65,0,66]),30000),/TXT hợp lệ/);
  await assert.rejects(()=>h.aiReadTextFile(file([65,65,65,65,65,65,65,65,65]),1),/quá lớn/);
  for(const id of Object.keys(fields)){
    ctx.aiFilePending={id,book:ctx.aiBook,original:'old'};
    await h.aiReceiveFile(id,{files:[file(Buffer.from('秦铮=Tần Tranh'))],value:'file'});
    assert.equal(applied.at(-1).join('|'),[id,'秦铮=Tần Tranh',false,'file'].join('|'));
  }
  let resolve;
  const id='epubAIBookPrompt';
  ctx.aiFilePending={id,book:ctx.aiBook,original:'old'};
  const count=applied.length;
  const pending=h.aiReceiveFile(id,{files:[{name:'prompt.txt',size:8,arrayBuffer:()=>new Promise(r=>{resolve=r;})}],value:'file'});
  ctx.aiBook={id:'other'};resolve(Uint8Array.from(Buffer.from('new')).buffer);await pending;
  assert.equal(applied.length,count);
  assert.equal(errors.length,0);
  assert.doesNotMatch(html,/id="epubAIAdvanced"|Project ID/);
  assert.match(src,/aiPost\(\{action:'saveKey',key\}\)/);
  assert.doesNotMatch(html,/Không cần nhập lại API Key|Lưu trong Keychain iPhone/);
  assert.doesNotMatch(src,/khóa trong Keychain ·/);
});

test('One successful request confirms only the selected credential and model for the old advisory; shared quota limits still stop',()=>{
  const a=src.indexOf('function aiRetryTime('),b=src.indexOf('function aiRenderKeyPool(',a);
  const {aiLegacyPending}=vm.runInNewContext(src.slice(a,b)+'\n({aiLegacyPending})');
  const model='gemini-3.6-flash',old=Date.now()/1000+3600;
  const selected={id:'a',project:'project-a',retryAt:0,legacyConfirmedModels:[]};
  const other={id:'b',project:'project-b',legacyConfirmedModels:[]};
  const snapshot={legacyRetryAt:old,selectedId:'a',keys:[selected,other]};
  assert.equal(aiLegacyPending(snapshot,model),true);
  selected.legacyConfirmedModels=[model];
  assert.equal(aiLegacyPending(snapshot,model),false);
  assert.equal(aiLegacyPending(snapshot,'gemini-3.5-flash-lite'),true);
  assert.equal(aiLegacyPending({...snapshot,selectedId:'b'},model),true);
  assert.equal(aiLegacyPending({...snapshot,legacyRetryAt:0},model),false);
  assert.equal(aiLegacyPending({...snapshot,keys:[{...selected,project:''}]},model),true);
  assert.equal(aiLegacyPending(null,model),false);
  assert.match(native,/credential\.id \+ "\|" \+ credential\.project \+ "\|"/);
  assert.match(native,/guard deadline == legacy, key\.hasPrefix\(prefix\)/);
  assert.match(native,/guard legacy > Date\(\)\.timeIntervalSince1970, !credential\.project\.isEmpty,/);
  assert.match(native,/proofs\[geminiLegacyProofPrefix\(credential\) \+ model\] = legacy/);
  assert.match(native,/"legacyConfirmedModels": geminiConfirmedLegacyModels\(item\)/);
  const guardPos=native.indexOf('guard geminiCooldown(first) <= Date()');
  const legacyPos=native.indexOf('if geminiLegacyNeedsConfirmation(first, model: model)');
  assert.ok(guardPos>=0&&legacyPos>guardPos);
  const success=native.indexOf('self.geminiConfirmLegacyAfterSuccess(credential, model: model)');
  assert.ok(success>native.indexOf('guard reason == "STOP"'));
  assert.match(native.slice(success,success+400),/self\.geminiKeyStatus\(\)[\s\S]*finish\(/);
  const quota=native.slice(native.indexOf('case 402, 429:'),native.indexOf('case 503, 504:'));
  assert.match(quota,/geminiMarkQuota/);
  assert.doesNotMatch(quota,/geminiConfirmLegacyAfterSuccess/);
});


test('Simplified key manager renders stored credentials without retired fields or project IDs',()=>{
  const a=src.indexOf('function aiRetryTime('),b=src.indexOf('function aiSetBusy(',a);
  const select={options:[],value:'',set textContent(v){this.options=[];},appendChild(o){this.options.push(o);}};
  const info={textContent:'',classList:{toggle(k,v){this[k]=v;}}};
  const fields={epubAIKeyList:select,epubAIKeyInfo:info};
  const ctx={aiKeySnapshot:null,aiEl:id=>{assert.ok(fields[id],id+' must exist');return fields[id];},document:{createElement:()=>({})},aiPrefs:()=>({model:'gemini-3.6-flash'}),aiDefaultModel:'gemini-3.6-flash'};
  const render=vm.runInNewContext(src.slice(a,b)+'\naiRenderKeyPool',ctx);
  const keys=[{id:'a',label:'API 1',project:'old-project',masked:'••••1234',tokens:42,retryAt:0},{id:'b',label:'API 2',project:'',masked:'••••5678',tokens:84,retryAt:Date.now()/1000+300,quotaScope:'minute'}];
  render({keys,selectedId:'a',legacyRetryAt:0});
  assert.equal(select.options.length,2);
  assert.equal(select.value,'a');
  assert.equal(info.classList.hidden,true);
  assert.doesNotMatch(select.options.map(o=>o.textContent).join(' '),/old-project|Project ID/);
  render({keys,selectedId:'b',legacyRetryAt:0});
  assert.equal(select.value,'b');
  assert.match(info.textContent,/^API 2 · hết quota$/);
  render({keys:[],selectedId:'',legacyRetryAt:0});
  assert.equal(select.options.length,1);
  assert.equal(select.options[0].textContent,'Chưa có khóa');
});


test('Compact translation labels preserve persisted values, controls and useful diagnostics',()=>{
  const a=html.indexOf('<section id="epubAIScreen"'),b=html.indexOf('<div id="epubAIReaderStatus"',a),ui=html.slice(a,b);
  assert.match(ui,/<option value="stream">Streaming<\/option><option value="full">Non-streaming<\/option>/);
  assert.match(ui,/<option value="fast">Nhanh<\/option><option value="quality">Chất lượng<\/option>/);
  assert.match(ui,/Hbook_AI Build __HBOOK_BUILD__/);
  assert.doesNotMatch(ui,/hiện ký tự đang nhận|mặc định model|Áp dụng cho mọi truyện|Các truyện khác có thiết lập riêng|Bản dịch được lưu để đọc offline/);
  for(const id of ['epubAIModel','epubAITranslationSpeed','epubAITransport','epubAIAuto','epubAIPrefetch','epubAIRun','epubAICancel','epubAIKeyList','epubAIKeyInfo','epubAITest','epubAIProbe','epubAIStatus','epubAIMetrics','epubAIConfigBook','epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary']){
    assert.ok(ui.includes('id="'+id+'"'),id+' retained');
  }
  assert.match(src,/translationTransport:aiEl\('epubAITransport'\)\.value/);
  assert.match(src,/j\.sample\?'stream':j\.prefs\.translationTransport==='full'\?'full':'stream'/);
  assert.match(src,/system\.length\+prompt\.length/);
  assert.match(src,/d\.error/);
  assert.match(src,/j\.metrics\.tokens/);
});


test('Prompt compaction removes exact duplicated instruction paragraphs without altering distinct rules, source or stored settings',()=>{
  const rule='Giữ nguyên tên riêng, mã hiệu, số liệu và mọi tình tiết của nguyên tác.';
  const style='Dùng văn phong tiếng Việt tự nhiên và xưng hô đúng quan hệ nhân vật.';
  const custom='Tên Tần Tranh giữ nguyên; trong lời kể dùng hắn.';
  const book={aiPrompt:rule+'\n\n'+custom,aiDictionary:'秦铮=Tần Tranh\n曦辉=Hi Huy\n曦族=Hi tộc\n秦= Tần'};
  const prefs={translationSystem:rule+'\n\n{style_prompt}\n\n{style_prompt}',translationStyle:style+'\n\n'+rule,glossary:true};
  const before=JSON.stringify({book,prefs});
  const parts=f.aiBuildTranslationParts(data);
  const out=f.aiPromptFor({parts,book,prefs,index:0},0);
  assert.equal(out.system.split(rule).length-1,1);
  assert.equal(out.system.split(style).length-1,1);
  assert.ok(out.system.includes(custom));
  assert.match(out.system,/秦铮 = Tần Tranh/);
  assert.match(out.system,/曦辉 = Hi Huy/);
  assert.match(out.system,/秦 = Tần/);
  assert.doesNotMatch(out.system,/曦族|Hi tộc|\{style_prompt\}/);
  for(const e of parts[0].entries)assert.ok(out.prompt.includes(f.aiProtectCodes(e).text));
  assert.equal(parts[0].entries[1].text,'秦铮看着曦辉LY2-01机甲。');
  assert.equal(JSON.stringify({book,prefs}),before);
  const a=src.indexOf('function aiCompactInstructions('),b=src.indexOf('function aiTranslationInstructions(',a);
  const compact=vm.runInNewContext(src.slice(a,b)+'\naiCompactInstructions');
  const fenced='~~~txt\n'+rule+'\n\n'+rule+'\n~~~';
  assert.equal(compact(fenced),fenced);
  assert.equal(compact(rule+'\n\n'+style+'\n\n'+rule),rule+'\n\n'+style);
  assert.equal(compact(rule+'\n\nKhông đổi tên.\n\n'+custom),rule+'\n\nKhông đổi tên.\n\n'+custom);
});

test('Network connection loss retries only the same credential once, preserves HTTP quota and cancellation, and refreshes the per-attempt deadline',()=>{
  const a=src.indexOf('function aiAcceptTranslationState('),b=src.indexOf('function aiReceive(',a);
  const accept=vm.runInNewContext(src.slice(a,b)+'\naiAcceptTranslationState');
  const job={received:328,requestStarted:100,started:50,networkRetried:false};
  accept(job,{networkRetry:true,stage:'API 6 · Mất kết nối, thử lại 1/1'},300);
  assert.equal(job.received,0);assert.equal(job.requestStarted,300);assert.equal(job.started,50);
  assert.equal(job.networkRetried,true);assert.match(job.stage,/thử lại 1\/1/);
  job.received=15;
  accept(job,{networkRetry:true,stage:'Đang nhận'},400);
  assert.equal(job.received,15);assert.equal(job.requestStarted,300);
  accept(job,{stage:'HTTP 200'},500);
  assert.equal(job.requestStarted,300);
  assert.match(src,/j\.sample\?90:quality\?200:120/);
  assert.match(src,/const jobTimeout=quality\?420:300/);
  assert.match(src,/secs>jobTimeout/);
  assert.match(src,/j\.networkRetried=false/);
  assert.match(src,/aiAcceptTranslationState\(j,d\);aiProgress\(\)/);
  assert.match(native,/var networkRetryUsed = false/);
  assert.match(native,/if let error = error, status != 402 && status != 429/);
  const n=native.indexOf('if !sample && !networkRetryUsed'),end=native.indexOf('self.geminiRespond(["action": "translationState", "requestId": requestID,',native.indexOf('fail("Kết nối Gemini',n));
  assert.ok(n>=0&&end>n);
  const retry=native.slice(n,end);
  assert.match(retry,/ns\.domain == NSURLErrorDomain/);
  assert.match(retry,/ns\.code == NSURLErrorNetworkConnectionLost \|\| ns\.code == NSURLErrorTimedOut/);
  assert.match(retry,/ns\.code == NSURLErrorTimedOut \? "Hết thời gian chờ" : "Mất kết nối"/);
  assert.match(retry,/\(status == 0 \|\| \(200\.\.\.299\)\.contains\(status\)\)/);
  assert.match(retry,/geminiCooldown\(credential\) <= Date\(\)\.timeIntervalSince1970/);
  assert.match(retry,/networkRetryUsed = true/);
  assert.match(retry,/"networkRetry": true/);
  assert.match(retry,/guard self\.geminiActiveIDs\.contains\(requestID\) else \{ return \}/);
  assert.match(retry,/requestGemini\(credential, overloadRetry\)/);
  assert.doesNotMatch(retry,/requestGemini\(next|pool\.first/);
  assert.match(native,/payload\["networkRetried"\] = networkRetryUsed/);
  assert.match(src,/d\.networkRetried\?' · thử lại 1':''/);
  const q=native.slice(native.indexOf('case 402, 429:'),native.indexOf('case 503, 504:'));
  assert.match(q,/geminiMarkQuota/);assert.match(q,/if !sample && status == 429,\s*let next = self\.geminiProjectQuotaFallback/);
});


test('Quota status shows the actual API label and no verbose message or retry timestamp',()=>{
  const a=src.indexOf('function aiRetryTime('),b=src.indexOf('function aiRenderKeyPool(',a);
  const {aiQuotaMessage}=vm.runInNewContext(src.slice(a,b)+'\n({aiQuotaMessage})');
  const daily={keyLabel:'API 6',errorCode:429,httpStatus:429,quotaScope:'daily',retryAt:Date.now()/1000+3600,error:'Long Google error message'};
  assert.equal(aiQuotaMessage(daily),'API 6 hết quota');
  assert.equal(aiQuotaMessage({...daily,httpStatus:0}),'API 6 hết quota');
  assert.equal(aiQuotaMessage({...daily,quotaScope:'minute'}),'API 6 hết quota');
  assert.equal(aiQuotaMessage({...daily,quotaScope:'billing'}),'API 6 lỗi thanh toán');
  assert.equal(aiQuotaMessage({...daily,errorCode:402}),'API 6 lỗi thanh toán');
  assert.equal(aiQuotaMessage({...daily,httpStatus:0,quotaScope:'legacy'}),'API 6 tạm dừng hạn mức');
  assert.equal(aiQuotaMessage({...daily,errorCode:0,httpStatus:0}),'');
  assert.match(src,/aiJobError\(quotaMessage\|\|/);
  assert.doesNotMatch(src,/Thử lại sau '\+retry|' đến '\+time/);
  assert.match(native,/"retryAt": until, "quotaScope": scope,\s*"keyLabel": first.label/);
  assert.match(native,/geminiMarkQuota\(resolved, seconds: delay, kind: kind\)/);
  const q=native.slice(native.indexOf('case 402, 429:'),native.indexOf('case 503, 504:'));
  assert.match(q,/if !sample && status == 429,\s*let next = self\.geminiProjectQuotaFallback/);
});


test('Project-scoped failover respects cooldown, known distinct projects, shared limits, sample isolation, and attempt bounds',()=>{
  const a=native.indexOf('private func geminiProjectQuotaFallback('),b=native.indexOf('private func geminiQuotaScope(',a);
  assert.ok(a>=0&&b>a);
  const helper=native.slice(a,b);
  assert.match(helper,/kind == "daily" \|\| kind == "minute"/);
  assert.match(helper,/!current\.project\.isEmpty/);
  assert.match(helper,/groups\["all"\].*<= now, \(groups\["project:"\] \?\? 0\) <= now/);
  assert.match(helper,/Array\(pool\.dropFirst\(i \+ 1\)\) \+ Array\(pool\.prefix\(i\)\)/);
  assert.match(helper,/!attempted\.contains\(\$0\.id\)/);
  assert.match(helper,/!\$0\.project\.isEmpty && \$0\.project != current\.project/);
  assert.match(helper,/geminiCooldown\(\$0\) <= now/);
  assert.match(helper,/!geminiLegacyNeedsConfirmation\(\$0, model: model\)/);
  const q=native.slice(native.indexOf('case 402, 429:'),native.indexOf('case 503, 504:'));
  assert.ok(q.indexOf('geminiMarkQuota')<q.indexOf('geminiProjectQuotaFallback'));
  assert.match(q,/if !sample && status == 429,/);
  assert.match(q,/attempted: attempted, model: model, kind: kind/);
  assert.match(q,/requestGemini\(next, false\)/);
  assert.match(native,/attempted\.insert\(credential\.id\)/);
  assert.match(native,/if !sample && geminiCooldown\(selected\) > Date\(\)\.timeIntervalSince1970,/);
  assert.match(native,/if shared\.contains\(where: \{ evidence\.contains\(\$0\) \}\) \|\|/);
  assert.match(native,/lower\.contains\("tier drop"\) \|\| lower\.contains\("tier downgrade"\) \{ return "shared" \}/);
  assert.match(native,/UserDefaults\.standard\.set\(credential\.id, forKey: self\.geminiSelectedPreference\)/);
  const x=src.indexOf('function aiAcceptTranslationState('),y=src.indexOf('function aiReceive(',x);
  const accept=vm.runInNewContext(src.slice(x,y)+'\naiAcceptTranslationState');
  const job={received:5,requestStarted:10,started:1,fallbackCount:0};
  accept(job,{fallbackCount:1,fallbackNotice:'API 6 hết quota · API 7',stage:'API 7'},80);
  assert.equal(job.received,0);assert.equal(job.requestStarted,80);assert.equal(job.started,1);
  assert.equal(job.fallbackNotice,'API 6 hết quota · API 7');
  job.received=10;accept(job,{fallbackCount:1,stage:'HTTP 200'},90);
  assert.equal(job.received,10);assert.equal(job.requestStarted,80);
  accept(job,{fallbackCount:2,fallbackNotice:'API 7 hết quota · API 1',stage:'API 1'},100);
  assert.equal(job.received,0);assert.equal(job.requestStarted,100);assert.equal(job.started,1);
  assert.match(src,/const jobTimeout=quality\?420:300/);
  assert.match(src,/secs>jobTimeout/);
});


test('Expired quota blocks release automatically; valid cooldowns and unrelated errors remain in force',()=>{
  const a=src.indexOf('function aiClearBlock('),b=src.indexOf('function aiSendPart(',a);
  assert.ok(a>=0&&b>a);
  const code="let aiBlock='',aiQuotaBlockedUntil=0,aiJob=null,aiTicker=null;const aiSetBusy=()=>{},aiStatus=()=>{},aiBanner=()=>{};\n";
  const h=vm.runInNewContext(code+src.slice(a,b)+'\n({aiClearBlock,aiReleaseExpiredQuotaBlock,aiJobError,state:()=>({block:aiBlock,until:aiQuotaBlockedUntil})})');
  h.aiJobError('API 6 hết quota',429,1000);
  assert.equal(h.state().until,1000);
  assert.equal(h.aiReleaseExpiredQuotaBlock(999),false);
  assert.equal(h.state().block,'API 6 hết quota');
  assert.equal(h.aiReleaseExpiredQuotaBlock(1000),true);
  assert.equal(h.state().block,'');
  assert.equal(h.state().until,0);
  assert.equal(h.aiReleaseExpiredQuotaBlock(1001),false);
  h.aiJobError('API 7 hết quota',429,2000);
  assert.equal(h.aiReleaseExpiredQuotaBlock(2001),true);
  h.aiJobError('API lỗi quyền',403,2500);
  assert.equal(h.aiReleaseExpiredQuotaBlock(2600),false);
  assert.equal(h.state().block,'API lỗi quyền');
  h.aiJobError('API lỗi thanh toán',402,2700);
  assert.equal(h.aiReleaseExpiredQuotaBlock(2800),false);
  h.aiJobError('Hạn mức chưa rõ',429,NaN);
  assert.equal(h.aiReleaseExpiredQuotaBlock(2900),false);
  h.aiClearBlock();
  assert.equal(h.state().block,'');
  assert.match(src,/aiReleaseExpiredQuotaBlock\(\);\s*if\(aiBlock&&!force&&!sample\)/);
  assert.match(src,/async function aiSchedulePrefetch\(book,index\)\{\s*aiReleaseExpiredQuotaBlock\(\);/);
  assert.match(src,/function aiOnChapterOpened\(book,data\)\{\s*aiReleaseExpiredQuotaBlock\(\);/);
  assert.match(src,/d\.quotaKind==='payment'\|\|d\.quotaScope==='billing'\?0:d\.retryAt/);
  assert.match(src,/if\(aiReleaseExpiredQuotaBlock\(\)&&!aiJob\)aiStatus/);
  const restart=native.slice(native.indexOf('private func geminiQuotaGroups('),native.indexOf('private func geminiLegacyProofPrefix('));
  assert.match(restart,/UserDefaults\.standard\.dictionary\(forKey: geminiQuotaPreference\)/);
  assert.match(native,/UserDefaults\.standard\.set\(groups, forKey: geminiQuotaPreference\)/);
  assert.match(native,/geminiCooldown\(\$0\) <= now/);
  assert.match(native,/if max\(scoped, inherited\) > now/);
});

test('Daily quota waits for the Pacific reset and does not shorten provider retry delays',()=>{
  const a=native.indexOf('private func geminiQuotaDelay('),b=native.indexOf('private func geminiMarkQuota(',a);
  assert.ok(a>=0&&b>a);
  const delay=native.slice(a,b);
  assert.match(delay,/var delay: Double = 60/);
  assert.match(delay,/TimeZone\(identifier: "America\/Los_Angeles"\)/);
  assert.match(delay,/calendar\.date\(byAdding: \.day, value: 1, to: calendar\.startOfDay\(for: now\)\)/);
  assert.match(delay,/max\(delay, reset\.timeIntervalSince\(now\) \+ 5\)/);
  assert.match(delay,/max\(delay, date\.timeIntervalSince\(now\)\)/);
  assert.match(delay,/seconds\.isFinite, seconds >= 0/);
  assert.match(delay,/else if kind == "payment"/);
  assert.match(native,/geminiQuotaDelay\(kind: kind, retryAfter: http\?\.value\(forHTTPHeaderField: "Retry-After"\), details: details\)/);
  assert.match(native,/for record in Set\(scopes\) where deadline >= \(groups\[record\] \?\? 0\) \{\s*groups\[record\] = deadline/);
});


test('Gemini key replacement keeps only the correct credential and project quota history',()=>{
  assert.match(native,/SHA256\.hash\(data: Data\(key\.utf8\)\)/);
  const clean=native.slice(native.indexOf('private func geminiRemoveKeyState('),native.indexOf('private func geminiQuotaGroups('));
  assert.match(clean,/geminiTransferQuota\(from: scope, to: fingerprint\)/);
  assert.match(clean,/if credential\.project\.isEmpty \{[\s\S]*?groups\.removeValue\(forKey: scope\)/);
  assert.match(clean,/projects\[fingerprint\] = credential\.project/);
  assert.match(clean,/removeObject\(forKey: "hbook\.gemini\.tokens\." \+ credential\.id\)/);
  const add=native.slice(native.indexOf('case "saveKey":'),native.indexOf('case "selectKey":'));
  assert.match(add,/geminiRemovedProject\(key\)/);
  assert.match(add,/geminiTransferQuota\(from: geminiFingerprint\(key\), to: geminiQuotaStorageScope\(item\)\)/);
  assert.match(add,/geminiCooldown\(item\) <= now/);
  const del=native.slice(native.indexOf('case "deleteKey":'),native.indexOf('case "test":'));
  assert.ok(del.indexOf('geminiSavePool(pool)')<del.indexOf('geminiRemoveKeyState(removed)'));
  assert.match(del,/if wasSelected/);
  assert.match(del,/pool\.first\(where: \{ geminiCooldown\(\$0\) <= now \}\)/);
  assert.match(native,/guard self\.geminiPool\(\)\.contains\(where: \{ \$0\.id == credential\.id \}\)/);
  assert.match(native,/geminiProjectQuotaFallback\(self\.geminiPool\(\), from: resolved/);
  assert.match(native,/if self\.geminiPool\(\)\.contains\(where: \{ \$0\.id == credential\.id \}\) \{\s*let usageKey/);
  assert.match(native,/currentSelection == nil \|\| currentSelection == selectionBaseline/);
  assert.match(native,/for record in Set\(scopes\) where deadline >= \(groups\[record\] \?\? 0\)/);
});


test('Key-only quota management learns project identities only from explicit Google metadata',()=>{
  const start=native.indexOf('private func geminiCanonicalProject('),end=native.indexOf('private func geminiRemovedProject(',start);
  assert.ok(start>=0&&end>start);
  const helpers=native.slice(start,end);
  assert.match(helpers,/google\.rpc\.ErrorInfo/);
  assert.match(helpers,/metadata\["consumer"\]/);
  assert.match(helpers,/google\.rpc\.QuotaFailure/);
  assert.match(helpers,/violation\["subject"\]/);
  assert.match(helpers,/found\.count == 1 \? found\.first : nil/);
  assert.match(helpers,/projects\.removeValue\(forKey: fingerprint\)/);
  assert.match(helpers,/projects\[fingerprint\] = project/);
  assert.match(helpers,/geminiTransferQuota\(from: fingerprint, to: geminiQuotaStorageScope\(resolved\)\)/);
  assert.match(helpers,/violations\.allSatisfy/);
  assert.match(helpers,/id\.contains\("perproject"\)/);
  assert.match(helpers,/metric\.hasPrefix\("generativelanguage\.googleapis\.com\/"\)/);
  assert.match(helpers,/evidence\[scope\] = geminiCooldown\(credential\)/);
  assert.match(helpers,/evidence\.removeValue\(forKey: scope\)/);
  assert.match(native,/guard let project = geminiVerifiedProject\(item\.key\), project != item\.project/);
  assert.match(native,/return geminiVerifiedProject\(key\) \?\? projects\[geminiFingerprint\(key\)\] \?\? ""/);
  assert.match(native,/if kind == "shared" \{ scopes\.append\("providerShared"\) \}/);
  assert.match(native,/return max\(inherited, groups\["providerShared"\] \?\? 0\)/);
  assert.match(native,/if \(groups\["providerShared"\] \?\? 0\) > now \{ return "shared" \}/);
  const fallback=native.slice(native.indexOf('private func geminiProjectQuotaFallback('),native.indexOf('private func geminiQuotaScope('));
  assert.match(fallback,/geminiVerifiedProject\(current\.key\) == current\.project/);
  assert.match(fallback,/geminiVerifiedProject\(\$0\.key\) == \$0\.project/);
  assert.match(fallback,/evidence\[geminiQuotaStorageScope\(current\)\]/);
  assert.match(fallback,/\(groups\["providerShared"\] \?\? 0\) <= now/);
  const q=native.slice(native.indexOf('case 402, 429:'),native.indexOf('case 503, 504:'));
  assert.ok(q.indexOf('geminiLearnProject')<q.indexOf('geminiMarkQuota'));
  assert.ok(q.indexOf('geminiMarkQuota')<q.indexOf('geminiProjectQuotaEvidence'));
  assert.ok(q.indexOf('geminiProjectQuotaEvidence')<q.indexOf('geminiProjectQuotaFallback'));
  assert.match(q,/geminiProjectQuotaFallback\(self\.geminiPool\(\), from: resolved/);
  assert.doesNotMatch(html,/id="epubAIProject"|id="epubAIUpdateProject"/);
});


test('Quality watchdog allows the native 180s timeout and one retry while keeping fast and sample limits',()=>{
  const start=src.indexOf('function aiProgress(){'),end=src.indexOf('function aiClearBlock(){',start);
  assert.ok(start>=0&&end>start);
  function check({quality=true,sample=false,elapsed,attemptElapsed,hidden=false}){
    const cancelled=[],errors=[];
    const now=500000;
    const j={started:now-elapsed*1000,requestStarted:now-attemptElapsed*1000,requestId:'tr-test',received:0,partNo:0,parts:[{}],prefetch:true,sample,prefs:{translationSpeed:quality?'quality':'fast'},stage:'POST SSE · chờ HTTP'};
    const sandbox={aiJob:j,Date:{now:()=>now},Math,document:{hidden},aiStatus(){},aiVisible(){return false;},aiPost:p=>cancelled.push(p),aiJobError:m=>errors.push(m)};
    vm.runInNewContext(src.slice(start,end)+'\naiProgress();',sandbox);
    return {cancelled:cancelled.length,errors:errors.length};
  }
  assert.equal(check({elapsed:120,attemptElapsed:120}).cancelled,0);
  assert.equal(check({elapsed:180,attemptElapsed:180}).cancelled,0);
  assert.equal(check({elapsed:200,attemptElapsed:200}).cancelled,1);
  assert.equal(check({elapsed:362,attemptElapsed:180}).cancelled,0);
  assert.equal(check({elapsed:421,attemptElapsed:10}).cancelled,1);
  assert.equal(check({quality:false,elapsed:120,attemptElapsed:120}).cancelled,1);
  assert.equal(check({sample:true,elapsed:90,attemptElapsed:90}).cancelled,1);
  assert.equal(check({elapsed:210,attemptElapsed:210,hidden:true}).cancelled,0);
  assert.match(src,/aiProgress\(\);\s*if\(aiJob!==j\)return;\s*if\(!aiPost\(\{action:'translate'/);
});


test('Protect each original code without aliasing distinct or repeated codes',()=>{
  const e={id:7,text:'TG-02靠近TG0-02，TG-02加速。'};
  const p=f.aiProtectCodes(e);
  assert.equal(p.map.size,3);
  assert.equal(p.text,'[[HBC7_0|TG-02]]靠近[[HBC7_1|TG0-02]]，[[HBC7_2|TG-02]]加速。');
  const raw='[[HBC7_0|TG0-02]] tiến gần [[HBC7_1|TG-02]], [[HBC7_2|TG-02]] tăng tốc.';
  const restored=f.aiRestoreCodes(e,raw);
  assert.equal(restored,'TG-02 tiến gần TG0-02, TG-02 tăng tốc.');
  assert.doesNotThrow(()=>f.aiCheckCodes(e.text,restored));
  for(const invalid of ['TG0-02 tiến gần TG0-02, TG0-02 tăng tốc.','TG-02 tiến gần TG0-02.','TG-02 tiến gần TG0-02, TG-02 tăng tốc, XY-01.','TG-020 tiến gần TG0-02, TG-02 tăng tốc.']){
    assert.throws(()=>f.aiCheckCodes(e.text,invalid),/mã hiệu/);
  }
  for(const invalid of ['[[HBC8_0|TG-02]]','[[HBC7_0|TG-02]] [[HBC7_0|TG-02]]','[[HBC7_0|thừa chữ TG-02]]','[[HBC7_0|TG-02]']){
    assert.throws(()=>f.aiRestoreCodes(e,invalid),/mốc mã hiệu/);
  }
  const g={entries:[e],source:e.text};
  const p1=f.aiPromptFor({parts:[g],index:0,book:{aiDictionary:'TG-02=TG-02'},prefs:{translationSystem:'Dịch Trung Việt.',glossary:true}},0);
  assert.ok(p1.prompt.includes(p.text));assert.match(p1.system,/TG-02 = TG-02/);
  const p2=f.aiPromptFor({parts:[g],index:0,book:{},prefs:{translationSystem:'Dịch Trung Việt.'},structuredRetry:true},0);
  assert.ok(p2.prompt.includes(JSON.stringify([{id:7,text:p.text}])));
  const result=f.aiDecodeTranslation(JSON.stringify({translations:[{id:7,text:raw}]}),g,'STOP',true);
  assert.equal(result[0].text,restored);
  assert.equal(e.text,'TG-02靠近TG0-02，TG-02加速。');
  const plain={id:1,text:'秦铮站起来。'};
  assert.equal(f.aiProtectCodes(plain).text,plain.text);
  assert.equal(f.aiProtectCodes(plain).map.size,0);
});

test('Checkpoint keeps valid paragraphs across failed repair, restart and manual retry',()=>{
  const g=f.aiBuildTranslationParts(data)[0];
  const raw='[P0000] Chương 1: Từ khoáng tinh bắt đầu\n[P0001] Tần Tranh nhìn LY201.\n[P0002] “Bắt đầu!”';
  const checked=f.aiInspectTranslation(raw,g,'STOP');
  const plan=f.aiPlanRepair(g,checked);
  assert.equal(plan.accepted.length,2);
  const checkpoint=JSON.parse(JSON.stringify({index:0,signature:'same',results:[null],partial:{partNo:0,accepted:plan.accepted}}));
  const resumed=f.aiRestoreWork([g],checkpoint,0,'same');
  assert.equal(resumed.repair.accepted.length,2);
  assert.equal(resumed.repair.group.entries.length,1);
  assert.equal(resumed.repair.group.entries[0].id,1);
  assert.equal(f.aiRestoreWork([g],checkpoint,0,'changed').repair,null);
  assert.equal(f.aiRestoreWork([g],checkpoint,1,'same').repair,null);
  checkpoint.partial.accepted[0].text='Chương 9: Sai';
  assert.equal(f.aiRestoreWork([g],checkpoint,0,'same').repair.accepted.length,1);
  const p=f.aiPromptFor({parts:[g],repair:resumed.repair,book:{},index:0,prefs:{translationSystem:'Dịch Trung Việt.'}},0);
  assert.match(p.prompt,/"id":1/);assert.doesNotMatch(p.prompt,/"id":0|"id":2/);
  assert.match(p.prompt,/\[\[HBC1_0\|LY2-01\]\]/);
  assert.match(src,/j\.repair=plan;j\.repairAttempts=1;aiPersistWork\(j\)/);
  assert.match(src,/if\(plan\)\{j\.repair=plan;aiPersistWork\(j\);\}/);
  assert.match(src,/if\(plan&&j\.repairAttempts<2\)/);
  assert.match(src,/aiRestoreWork\(parts,sample\?null:book\.epubAIWork,data\.index,signature\)/);
  assert.match(src,/partial\};\s*window\.hbookAISaveBooks/);
});

test('Partial repair retains even a small valid subset rather than retranslating the whole chapter',()=>{
  const entries=Array.from({length:20},(_,id)=>({id,text:'测试'+id,title:false}));
  const group={entries,source:entries.map(e=>e.text).join('\n\n')};
  const checked={accepted:[{id:0,text:'Thử nghiệm 0',title:false}],invalid:entries.slice(1).map(e=>({id:e.id,reason:'Lỗi'}))};
  const plan=f.aiPlanRepair(group,checked);
  assert.equal(plan.accepted.length,1);
  assert.equal(plan.group.entries.length,19);
  assert.equal(plan.group.entries[0].id,1);
});

function missingRepairFixture(){
  const entries=Array.from({length:84},(_,id)=>({id,text:id===0?'第123章 测试':'这是原文段落'+id,title:id===0}));
  const group={entries,source:entries.map(e=>e.text).join('\n\n')};
  const missing=new Set([12,37,80]);
  const translations=entries.map(e=>({id:e.id,text:e.id===0?'Chương 123: Thử nghiệm':missing.has(e.id)?e.text:'Đoạn đã dịch '+e.id+'.'}));
  const checked=f.aiInspectTranslation(JSON.stringify({translations}),group,'STOP',true);
  const plan=f.aiPlanRepair(group,checked);
  assert.equal(plan.accepted.length,81);assert.equal(plan.group.entries.length,3);
  return {group,plan};
}

test('A 2/3 repair preserves 81 original and 2 new paragraphs, then repairs only the last missing ID',()=>{
  const {group,plan}=missingRepairFixture(),before=JSON.stringify(plan.accepted);
  const reply=JSON.stringify({translations:[{id:12,text:'Đoạn bổ sung 12.'},{id:80,text:'Đoạn bổ sung 80.'}]});
  const checked=f.aiInspectTranslation(reply,plan.group,'STOP',true);
  assert.deepEqual(Array.from(checked.accepted,e=>e.id),[12,80]);
  assert.deepEqual(Array.from(checked.invalid,e=>e.id),[37]);
  assert.throws(()=>f.aiDecodeTranslation(reply,plan.group,'STOP',true));
  const next=f.aiPlanRepair(group,{accepted:[...plan.accepted,...checked.accepted],invalid:checked.invalid});
  assert.equal(next.accepted.length,83);assert.equal(next.group.entries.length,1);assert.equal(next.group.entries[0].id,37);
  const checkpoint=JSON.parse(JSON.stringify({index:2,signature:'same',results:[null],partial:{partNo:0,accepted:next.accepted}}));
  const restored=f.aiRestoreWork([group],checkpoint,2,'same');
  assert.equal(restored.repair.accepted.length,83);assert.equal(restored.repair.group.entries[0].id,37);
  const final=f.aiInspectTranslation(JSON.stringify({translations:[{id:37,text:'Đoạn bổ sung 37.'}]}),next.group,'STOP',true);
  const assembled=f.aiMergeRepair(group,next.accepted,final.accepted);
  assert.equal(assembled.length,84);assert.equal(f.aiAssemble([group],[assembled]).body.split('\n\n').length,83);
  assert.equal(JSON.stringify(plan.accepted),before);
});

test('Missing marker IDs are recoverable but unknown, duplicate, reordered and truncated responses stay rejected',()=>{
  const group={entries:[{id:10,text:'第一段。'},{id:40,text:'第二段。'},{id:80,text:'第三段。'}]};
  const checked=f.aiInspectTranslation('[P0010] Đoạn thứ nhất.\n[P0080] Đoạn thứ ba.',group,'STOP');
  assert.deepEqual(Array.from(checked.accepted,e=>e.id),[10,80]);assert.equal(checked.invalid[0].id,40);
  for(const items of [
    [{id:10,text:'Một'},{id:10,text:'Trùng'}],
    [{id:10,text:'Một'},{id:20,text:'Lạ'}],
    [{id:80,text:'Ba'},{id:10,text:'Một'}],
    [{id:'10',text:'Một'}],
    [{id:10,text:123}]
  ])assert.throws(()=>f.aiInspectTranslation(JSON.stringify({translations:items}),group,'STOP',true));
  for(const raw of ['Lời bình\n[P0010] Một','[P0010] Một\n[P0010] Trùng','[P0080] Ba\n[P0010] Một','[P0010] Một\n[P0020] Lạ'])assert.throws(()=>f.aiInspectTranslation(raw,group,'STOP'));
  assert.throws(()=>f.aiInspectTranslation('[P0010] Một',group,'MAX_TOKENS'));
  const malformed=f.aiInspectTranslation(JSON.stringify({translations:[{id:10,text:'第一段。'},{id:80,text:'Đoạn thứ ba.'}]}),group,'STOP',true);
  assert.deepEqual(Array.from(malformed.accepted,e=>e.id),[80]);assert.deepEqual(Array.from(malformed.invalid,e=>e.id),[10,40]);
});

test('Native repair response continues the same prefetch job and sends only the remaining paragraph',()=>{
  const {group,plan}=missingRepairFixture();
  const {h,job,context,receive,posts,book}=capacityHarness();
  Object.assign(job,{index:2,prefetch:true,parts:[group],partNo:0,results:[null],repair:plan,repairAttempts:1});
  job.prefs.translationSystem='Dịch đầy đủ.';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair,aiPromptFor:(j,n)=>f.aiPromptFor(j,n)});
  let completed;
  context.aiComplete=()=>{completed=f.aiAssemble(job.parts,job.results);h.set(null);};
  receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:JSON.stringify({translations:[{id:12,text:'Đoạn bổ sung 12.'},{id:80,text:'Đoạn bổ sung 80.'}]})});
  assert.equal(h.job(),job);assert.equal(job.repair.accepted.length,83);assert.equal(job.repairAttempts,2);
  assert.equal(book.epubAIWork.partial.accepted.length,83);assert.equal(posts.length,1);
  assert.equal(posts[0].structured,true);assert.match(posts[0].prompt,/"id":37/);assert.doesNotMatch(posts[0].prompt,/"id":12|"id":80/);
  receive({action:'translated',requestId:posts[0].requestId,finishReason:'STOP',text:JSON.stringify({translations:[{id:37,text:'Đoạn bổ sung 37.'}]})});
  assert.equal(h.job(),null);assert.equal(posts.length,1);assert.equal(completed.title,'Chương 123: Thử nghiệm');assert.equal(completed.body.split('\n\n').length,83);
});

test('A failed next-chapter repair keeps the checkpoint and points to that chapter rather than retranslating the current one',()=>{
  const {group,plan}=missingRepairFixture(),{h,job,context,receive,book,posts}=capacityHarness();
  Object.assign(job,{index:2,prefetch:true,parts:[group],partNo:0,results:[null],repair:plan,repairAttempts:1});
  job.prefs.translationSystem='Dịch đầy đủ.';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair});
  const statuses=[];context.aiStatus=s=>statuses.push(s);
  receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:JSON.stringify({translations:[{id:12,text:'Đoạn bổ sung 12.'},{id:80,text:'Đoạn bổ sung 80.'}]})});
  receive({action:'translated',requestId:posts[0].requestId,finishReason:'STOP',text:'{"translations":[]}'});
  assert.equal(h.job(),null);assert.equal(posts.length,1);assert.equal(book.epubAIWork.index,2);assert.equal(book.epubAIWork.partial.accepted.length,83);
  assert.match(statuses.at(-1),/Dịch trước chưa lưu/);assert.match(statuses.at(-1),/Mở chương kế tiếp/);assert.doesNotMatch(statuses.at(-1),/Bấm Dịch lại chương/);
});


test('Overload retains persistent model pauses and provider waits after one bounded recovery',()=>{
  const h=native.slice(native.indexOf('private let geminiOverloadPreference'),native.indexOf('private func geminiMarkQuota('));
  assert.match(h,/hbook\.gemini\.modelOverloadUntil/);
  assert.match(h,/geminiQuotaDelay\(kind: "overload"/);
  assert.match(h,/final \? 60 : 10/);
  assert.match(h,/Double\.random\(in: 1\.\.\.3\)/);
  assert.match(h,/max\(deadlines\[model\] \?\? 0, deadline\)/);
  assert.match(h,/UserDefaults\.standard\.set\(deadlines, forKey: geminiOverloadPreference\)/);
  assert.doesNotMatch(h,/geminiMarkQuota|geminiSelectedPreference/);
  const q=native.slice(native.indexOf('case 503, 504:'),native.indexOf('case 401:',native.indexOf('case 503, 504:')));
  assert.match(q,/geminiRecordOverload\(model, retryAfter: http\?\.value\(forHTTPHeaderField: "Retry-After"\)/);
  assert.match(q,/!sample && !overloadRetry && !networkRetryUsed,/);
  assert.match(q,/waitForCapacity\(credential, true, until: until, recovering: true\)/);
  assert.match(q,/"retryAt": finalUntil/);
  assert.doesNotMatch(q,/geminiMarkQuota|geminiProjectQuotaFallback/);
  const w=native.slice(native.indexOf('func waitForCapacity('),native.indexOf('func requestGemini('));
  assert.match(w,/capacityWaitSpent \+ wait <= 90/);
  assert.match(w,/networkRetryUsed = true/);
  assert.match(w,/recoveryKind = "overload"/);
  assert.match(w,/asyncAfter\(deadline: \.now\(\) \+ wait\)/);
  assert.match(w,/guard self\.geminiActiveIDs\.contains\(requestID\), capacityWaitSerial == serial/);
  assert.match(w,/requestGemini\(next, overloadRetry\)/);
  assert.match(native,/if quotaUntil <= now, capacityUntil > now,\s*waitForCapacity\(credential, overloadRetry, until: capacityUntil\)/);
  assert.match(native,/let capacityUntil = self\.geminiOverloadUntil\(model\)/);
  assert.match(native,/if max\(quotaUntil, capacityUntil\) > now/);
});

test('Overload tries one eligible alternate before a local pause, without bypassing provider waits or quota',()=>{
  const selector=native.slice(native.indexOf('private func geminiOverloadFallback('),native.indexOf('private func geminiQuotaScope('));
  assert.match(selector,/Array\(pool\.dropFirst\(i \+ 1\)\) \+ Array\(pool\.prefix\(i\)\)/);
  assert.match(selector,/\$0\.id != current\.id && !attempted\.contains\(\$0\.id\)/);
  assert.match(selector,/geminiCooldown\(\$0\) <= now/);
  assert.match(selector,/!geminiLegacyNeedsConfirmation\(\$0, model: model\)/);
  assert.doesNotMatch(selector,/geminiVerifiedProject|geminiMarkQuota|UserDefaults|\.project/);
  const q=native.slice(native.indexOf('case 503, 504:'),native.indexOf('case 401:',native.indexOf('case 503, 504:')));
  assert.match(q,/let canRetry = !sample && !overloadRetry && !networkRetryUsed/);
  assert.match(q,/let retryAfter = http\?\.value\(forHTTPHeaderField: "Retry-After"\)/);
  assert.match(q,/details\.contains\(where: \{ \$0\["retryDelay"\] != nil \}\)/);
  assert.match(q,/if canRetry && !providerDirectedWait,\s*let next = self\.geminiOverloadFallback/);
  assert.match(q,/attempted: attempted, model: model/);
  assert.match(q,/networkRetryUsed = true/);
  assert.match(q,/recoveryKind = "overload"/);
  assert.match(q,/fallbackCount \+= 1/);
  assert.match(q,/geminiActiveTasks\.removeValue\(forKey: requestID\)\?\.cancel\(\)/);
  assert.match(q,/geminiStreamTasks\.removeValue\(forKey: requestID\)\?\.cancel\(\)/);
  assert.match(q,/"networkRetry": true, "recoveryKind": recoveryKind/);
  assert.match(q,/requestGemini\(next, true\)\s*return/);
  assert.ok(q.indexOf('requestGemini(next, true)')<q.indexOf('self.geminiRecordOverload('));
  assert.doesNotMatch(q,/geminiActiveIDs\.remove|removeObject|generation\[|bodyData =|geminiSelectedPreference/);
  const send=native.slice(native.indexOf('func requestGemini('),native.indexOf('func handleResponse('));
  assert.match(send,/guard self\.geminiActiveIDs\.contains\(requestID\)/);
  assert.match(send,/geminiPool\(\)\.contains\(where: \{ \$0\.id == credential\.id \}\)/);
  assert.ok(send.indexOf('geminiCooldown(credential)')<send.indexOf('attempted.insert(credential.id)'));
  // A successful fallback becomes selected only if the reader has not chosen another key.
  assert.match(native,/if currentSelection == nil \|\| currentSelection == selectionBaseline \{\s*UserDefaults\.standard\.set\(credential\.id, forKey: self\.geminiSelectedPreference\)/);
});

test('Immediate overload fallback refreshes the UI deadline once and preserves validated chapter work',()=>{
  const a=src.indexOf('function aiAcceptTranslationState('),b=src.indexOf('function aiReceive(',a);
  const accept=vm.runInNewContext(src.slice(a,b)+'\naiAcceptTranslationState');
  const results=[[{id:0,text:'Chương đã dịch'}]],prefs={translationSpeed:'quality'};
  const job={started:1000,requestStarted:1000,received:50,networkRetried:false,results,prefs,partNo:1,signature:'same-source'};
  const state={networkRetry:true,recoveryKind:'overload',fallbackCount:1,fallbackNotice:'API 1 quá tải · thử API 2',stage:'Gemini quá tải · đang thử API 2'};
  accept(job,state,170000);
  assert.equal(job.requestStarted,170000);
  assert.equal(job.networkRetried,true);assert.equal(job.received,0);
  accept(job,{fallbackCount:1,fallbackNotice:state.fallbackNotice,stage:'API 2 · POST SSE · chờ HTTP'},170100);
  assert.equal(job.requestStarted,170000);
  accept(job,state,170200);
  assert.equal(job.requestStarted,170000);
  assert.equal(job.started,1000);assert.equal(job.results,results);assert.equal(job.prefs,prefs);
  assert.equal(job.partNo,1);assert.equal(job.signature,'same-source');
  assert.equal(job.capacityWaitingUntil,undefined);
  assert.equal(job.fallbackNotice,state.fallbackNotice);
});

test('Incomplete SSE recovers through Non-streaming once and honors provider error and content-stop reasons',()=>{
  const a=native.indexOf('func recoverIncompleteStream()'),b=native.indexOf('// If quota/payment headers',a);
  const recover=native.slice(a,b);
  assert.match(recover,/guard !sample, !useFull, !networkRetryUsed/);
  assert.match(recover,/networkRetryUsed = true/);
  assert.match(recover,/recoveryKind = "stream"/);
  assert.match(recover,/useFull = true/);
  assert.match(recover,/requestGemini\(credential, overloadRetry\)/);
  assert.doesNotMatch(recover,/geminiMarkQuota|requestGemini\(next/);
  assert.match(native,/let embeddedCode = apiError\["code"\] as\? Int \?\? 0/);
  assert.match(native,/\(200\.\.\.299\)\.contains\(httpStatus\) && \(400\.\.\.599\)\.contains\(embeddedCode\) \? embeddedCode : httpStatus/);
  assert.match(native,/if let error = event\["error"\] as\? \[String: Any\], !error\.isEmpty/);
  assert.match(native,/handleResponse\(try JSONSerialization\.data\(withJSONObject: \["error": error\]\), response, nil\)/);
  assert.match(native,/"promptFeedback": feedback/);
  assert.match(native,/guard apiError\.isEmpty, block\.isEmpty \|\| block == "BLOCK_REASON_UNSPECIFIED"/);
  assert.match(native,/guard reason == "STOP" else \{\s*if \(reason\.isEmpty \|\| reason == "FINISH_REASON_UNSPECIFIED"\) && recoverIncompleteStream\(\)/);
  assert.match(native,/let transport = useFull \? "full" : "stream"/);
  assert.match(native,/status != 402 && status != 429 && status != 503 && status != 504/);
  assert.match(native,/payload\["recoveryKind"\] = recoveryKind/);
});

test('Capacity backoff does not consume the UI attempt timeout and duplicate states do not reset it',()=>{
  const a=src.indexOf('function aiAcceptTranslationState('),b=src.indexOf('function aiReceive(',a);
  const accept=vm.runInNewContext(src.slice(a,b)+'\naiAcceptTranslationState');
  const job={received:33,requestStarted:100,started:50,networkRetried:false};
  accept(job,{networkRetry:true,recoveryKind:'overload',retryDelaySeconds:13,stage:'Nghỉ 13s'},500);
  assert.equal(job.requestStarted,13500);assert.equal(job.received,0);
  accept(job,{networkRetry:true,retryDelaySeconds:30,stage:'Đang kết nối'},1000);
  assert.equal(job.requestStarted,13500);assert.equal(job.started,50);
  const stream={received:33,requestStarted:100,networkRetried:false};
  accept(stream,{networkRetry:true,recoveryKind:'stream',stage:'Thử Non-streaming'},200);
  assert.equal(stream.requestStarted,200);assert.equal(stream.received,0);
});

test('Quota expiry refreshes local key status once without sending generation probes',()=>{
  const a=src.indexOf('function aiScheduleQuotaRefresh('),b=src.indexOf('function aiSetBusy(',a);
  let timer=null,wait=0,calls=0,cleared=0;
  const h=vm.runInNewContext('let aiQuotaRefreshTimer=null;\n'+src.slice(a,b)+'\naiScheduleQuotaRefresh',{
    Date:{now:()=>1000000},Math,Number,
    clearTimeout(){cleared++;},setTimeout(fn,ms){timer=fn;wait=ms;return 1;},
    aiPost(packet){assert.equal(packet.action,'keyStatus');calls++;}
  });
  h({legacyRetryAt:1010,keys:[{retryAt:1003},{retryAt:1008},{retryAt:999}]});
  assert.equal(wait,3250);
  h({legacyRetryAt:1010,keys:[{retryAt:1004}]});assert.equal(cleared,1);assert.equal(wait,4250);
  timer();assert.equal(calls,1);
  h({legacyRetryAt:999,keys:[{retryAt:1000}]});assert.equal(calls,1);
  assert.match(src,/aiRenderKeyPool\(d\);aiScheduleQuotaRefresh\(d\);aiHasKey/);
});


test('Queued model recovery keeps the original provider deadline and respects manual key selection and cancellation',()=>{
  const a=native.indexOf('func waitForCapacity('),b=native.indexOf('func requestGemini(',a);
  const wait=native.slice(a,b);
  assert.match(wait,/max\(0, until - Date\(\)\.timeIntervalSince1970\) \+ 0\.25/);
  assert.match(wait,/guard !sample, wait\.isFinite, capacityWaitSpent \+ wait <= 90,/);
  assert.match(wait,/capacityWaitSpent \+= wait/);
  assert.match(wait,/capacityWaitSerial \+= 1/);
  assert.match(wait,/guard self\.geminiActiveIDs\.contains\(requestID\), capacityWaitSerial == serial/);
  assert.match(wait,/Date\(\)\.timeIntervalSince\(requestedAt\) < \(fast \? 390 : 510\)/);
  assert.match(wait,/if self\.geminiCooldown\(credential\) <= Date\(\)\.timeIntervalSince1970,\s*let chosen = self\.geminiSelected\(self\.geminiPool\(\)\),\s*chosen\.id != selectionBaseline, chosen\.id != credential\.id/);
  assert.match(wait,/selectionBaseline = chosen\.id/);
  assert.doesNotMatch(wait,/geminiMarkQuota|geminiProjectQuotaFallback|removeObject\(forKey: geminiOverloadPreference/);
  const send=native.slice(b,native.indexOf('func handleResponse(',b));
  assert.ok(send.indexOf('geminiCooldown(credential)')<send.indexOf('waitForCapacity(credential, overloadRetry'));
  assert.ok(send.indexOf('if max(quotaUntil, capacityUntil) > now')<send.indexOf('attempted.insert(credential.id)'));
  assert.ok(send.indexOf('geminiLegacyNeedsConfirmation(credential, model: model)')<send.indexOf('attempted.insert(credential.id)'));
  assert.match(send,/capacityWaitSerial > dispatchedWaitSerial/);
  assert.match(send,/"capacityResumedSerial": resumedSerial/);
});

test('Waiting and resuming a queued request do not trigger a new JS submission or consume network retry before sending',()=>{
  const a=src.indexOf('function aiAcceptTranslationState('),b=src.indexOf('function aiReceive(',a);
  const accept=vm.runInNewContext(src.slice(a,b)+'\naiAcceptTranslationState');
  const job={started:1000,requestStarted:1000,received:0,networkRetried:false,capacityWaitPrior:0};
  accept(job,{capacityWaitSerial:1,capacityWaitUntil:65,capacityWaitTotalSeconds:60,stage:'Model đang nghỉ'},5000);
  assert.equal(job.capacityWaitingUntil,65000);
  assert.equal(job.requestStarted,65000);assert.equal(job.capacityWaitAllowance,60);assert.equal(job.networkRetried,false);
  accept(job,{capacityWaitSerial:1,capacityWaitUntil:70,capacityWaitTotalSeconds:65},6000);
  assert.equal(job.capacityWaitingUntil,65000);
  accept(job,{capacityResumedSerial:1,fallbackCount:1,fallbackNotice:'Đã chọn API 1'},65250);
  assert.equal(job.capacityWaitingUntil,0);assert.equal(job.requestStarted,65250);assert.equal(job.fallbackNotice,'Đã chọn API 1');
  accept(job,{capacityResumedSerial:1},66000);
  assert.equal(job.requestStarted,65250);
  accept(job,{capacityWaitSerial:2,capacityWaitUntil:80,capacityWaitTotalSeconds:72,networkRetry:true,recoveryKind:'overload'},68000);
  assert.equal(job.capacityWaitAllowance,72);assert.equal(job.networkRetried,true);
  accept(job,{capacityResumedSerial:2},80250);
  assert.equal(job.capacityWaitingUntil,0);assert.equal(job.requestStarted,80250);
  assert.equal(job.started,1000);
  assert.match(src,/secs>jobTimeout\+capacityAllowance/);
  assert.match(src,/Gemini quá tải · tự tiếp tục sau/);
  assert.match(src,/changes\.shared\.model&&wasWaiting/);
  assert.match(src,/d\.capacityPaused\?'Chưa gửi yêu cầu'/);
});


test('Reader banner displays only translation errors; progress and successful saves remain in settings',()=>{
  const a=src.indexOf('function aiBanner('),b=src.indexOf('function aiPost(',a);
  const el={textContent:'',dataset:{},classList:{hidden:true,toggle(name,on){this[name]=on;},add(name){this[name]=true;}}};
  let timer=null,clears=0;
  const banner=vm.runInNewContext('let aiBannerTimer=null;\n'+src.slice(a,b)+'\naiBanner',{
    aiEl:()=>el,
    setTimeout(fn,ms){assert.equal(ms,8500);timer=fn;return 1;},
    clearTimeout(){clears++;timer=null;}
  });
  for(const kind of ['info','progress','success']){
    banner('Normal status',kind);
    assert.equal(el.classList.hidden,true);
    assert.equal(el.textContent,'');
  }
  banner('Gemini quá tải','error');
  assert.equal(el.textContent,'Gemini quá tải');
  assert.equal(el.classList.hidden,false);
  assert.equal(el.dataset.kind,'error');
  timer();
  assert.equal(el.classList.hidden,true);
  banner('Dịch trước thất bại','error');
  banner('');
  assert.equal(el.classList.hidden,true);
  assert.equal(el.textContent,'');
  assert.ok(clears>0);
  assert.doesNotMatch(src,/aiBanner\([^\n]*,'(?:progress|success)'\)/);
  assert.match(src,/aiStatus\(message\);/);
  assert.match(src,/Dịch trước đã lưu':'Đã lưu bản dịch/);
  assert.match(src,/aiBanner\(message,'error'\)/);
});
