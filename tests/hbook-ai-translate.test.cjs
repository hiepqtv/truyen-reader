'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const src=fs.readFileSync('epub.js','utf8');
const native=fs.readFileSync('ios/ReaderViewController.swift','utf8');
const html=fs.readFileSync('index.html','utf8');
const workflow=fs.readFileSync('.github/workflows/build-safari-extension.yml','utf8');
const start=src.indexOf('function aiThinkingLevel('),end=src.indexOf('let aiBook=null',start);
const f=vm.runInNewContext(src.slice(start,end)+'\n({aiIsChinese,aiBookTerms,aiLocalBookTerms,aiBuildTranslationParts,aiDecodeTranslation,aiAssemble,aiTranslationInstructions,aiFingerprint,aiPromptFor,aiInspectTranslation,aiPlanRepair,aiMergeRepair,aiProtectCodes,aiRestoreCodes,aiCheckCodes,aiRestoreWork,aiRestoreLayout,aiSplitLongPart,aiHanRepairPlan,aiApplyHanRepair,aiEchoRepairPlan,aiApplyEchoRepair,aiSelectPromptRules,aiCompactSystem,aiCompactStyle,aiThinkingLevel,aiDialogueReviewPlan,aiApplyDialogueReview,aiFailureReport})');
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
    aiGlossaryEnabled:()=>true,aiThinkingLevel:f.aiThinkingLevel,aiHanRepairPlan:f.aiHanRepairPlan,aiEchoRepairPlan:f.aiEchoRepairPlan,aiApplyEchoRepair:f.aiApplyEchoRepair,aiFailureReport:f.aiFailureReport,aiPromptFor:()=>({system:'same system',prompt:'same remaining part'})};
  const begin=src.indexOf('function aiSetBusy('),end=src.indexOf('function aiStart(',begin);
  const receive=src.slice(src.indexOf('function aiReceive('),src.indexOf('async function aiOpen('));
  const h=vm.runInNewContext('let aiJob=null,aiTicker=1,aiPending=null,aiPrefetchEpoch=0,aiBlock="",aiQuotaBlockedUntil=0;\n'+src.slice(begin,end)+receive+'\n({set:j=>aiJob=j,job:()=>aiJob,send:aiSendPart,aiQueueCapacityRetry,aiResumeCapacityRetry,aiProgress,aiCancel,aiHandleVisibility,aiReceive,aiRenderFailure,aiCopyFailure})',context);
  h.set(job);
  return {h,clock,posts,book,job,prefs,context,elements,receive:d=>h.aiReceive(Buffer.from(JSON.stringify(d)).toString('base64'))};
}

function settingsHarness(){
  const ids=['epubAIScreen','epubAISave','epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary','epubAIUseGlossary','epubAIDictionaryStatus','epubAIConfigBook','epubAIModel','epubAITranslationSpeed','epubAITransport','epubAIAuto','epubAIPrefetch'];
  const fields=Object.fromEntries(ids.map(id=>[id,{value:'',checked:true,disabled:false,classList:{hidden:false,contains(){return this.hidden;},add(){this.hidden=true;}}}]));
  const prefs={model:'gemini-3.5-flash-lite',translationSpeed:'quality',translationTransport:'stream',glossary:true};
  const book={id:'settings-book',type:'epub',epubIndex:0,aiPrompt:'Keep prompt',aiDictionary:'名=Tên'};
  const events=[];
  const ctx={aiBook:book,aiJob:{prefetch:true,capacityWaitingUntil:123},aiEl:id=>fields[id],aiPrefs:()=>prefs,aiDefaultTranslation:'Default',aiDefaultModel:'gemini-3.6-flash',
    aiStopPaste(){},aiTextFields:{},aiBookTerms:f.aiBookTerms,aiThinkingLevel:f.aiThinkingLevel,aiGlossaryEnabled:b=>(b.aiGlossaryEnabled??prefs.glossary)!==false,
    aiStatus:s=>events.push({status:s}),aiCancel:()=>{events.push({cancel:true});ctx.aiJob=null;},aiPost:p=>events.push({post:p}),
    document:{activeElement:{blur(){}}},confirm:()=>false,
    window:{hbookAISetPrefs:change=>{events.push({shared:change});Object.assign(prefs,change);},hbookAISaveBooks:()=>events.push({book:true})}};
  const a=src.indexOf('function aiConfigVisible('),b=src.indexOf('let aiKeySnapshot',a);
  const h=vm.runInNewContext(src.slice(a,b)+'\n({aiLoadSharedConfig,aiLoadBookConfig,aiConfigChanged,aiConfigHasChanges,aiFlushConfig,aiCloseConfig})',ctx);
  h.aiLoadBookConfig(book);h.aiLoadSharedConfig();h.aiConfigChanged();
  return {h,ctx,prefs,book,fields,events};
}

test('Save enables only for real edits, reverting disables it, and typing does not mutate saved settings or a running job',()=>{
  const {h,ctx,prefs,book,fields,events}=settingsHarness();
  const saved=JSON.stringify({prefs,book}),job=ctx.aiJob;
  assert.equal(fields.epubAISave.disabled,true);
  for(const [id,key,value] of [['epubAISystemPrompt','value','New system'],['epubAIStylePrompt','value','New style'],['epubAIBookPrompt','value','New book prompt'],['epubAIBookDictionary','value','新=Mới'],['epubAIModel','value','gemini-3.8-flash'],['epubAITranslationSpeed','value','low'],['epubAITransport','value','full'],['epubAIAuto','checked',false],['epubAIPrefetch','checked',false],['epubAIUseGlossary','checked',false]]){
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
  assert.match(html,/<button id="epubAISave" type="button" disabled>Lưu cài đặt<\/button>/);
  assert.match(html,/<button id="epubAIClose" type="button" aria-label="Đóng cài đặt">×<\/button>/);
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
      const ctx={aiBook:book,aiPrefs:()=>prefs,aiEl:id=>fields[id],aiDefaultTranslation:'Default',aiDefaultModel:'gemini-3.5-flash-lite',aiStopPaste(){},aiTextFields:{},aiBookTerms:f.aiBookTerms,aiThinkingLevel:f.aiThinkingLevel,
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
  assert.match(native,/"thinkingLevel": selectedThinkingLevel\.uppercased\(\)/);assert.match(native,/let levels = \["minimal", "low", "medium", "high", "default"\]/);
  assert.match(src,/function aiSchedulePrefetch/);assert.match(src,/originalChapter\(book,index\+1\)/);assert.match(src,/aiJob\.prefetch=false/);
  assert.match(src,/action:'translate'/);assert.match(src,/action:'cancel'/);assert.match(src,/epubAIWork/);
  assert.match(html,/id="epubAIPrefetch"/);assert.match(workflow,/Hbook-Build\$\{GITHUB_RUN_NUMBER\}\.ipa/);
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
    assert.ok(html.includes('data-ai-select="'+id+'"'),id+' select all');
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
  assert.match(src,/if\(aiBook!==book\)\{\s*aiBook=book;aiLoadSharedConfig\(\);\s*if\(book\.type==='epub'\)aiLoadBookConfig\(book\)/);
  assert.match(src,/window\.addEventListener\('pagehide',aiStopPaste\)/);
  const a=src.indexOf('function aiConfigVisible('),b=src.indexOf('function aiRenderKeyPool(',a);
  let prefs={translationSystem:'Hệ thống đã lưu',translationStyle:'Phong cách đã lưu',glossary:true},writes=0;
  const fields=Object.fromEntries(['epubAIModel','epubAITranslationSpeed','epubAITransport','epubAIAuto','epubAIPrefetch','epubAIScreen','epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary','epubAIUseGlossary','epubAIDictionaryStatus','epubAIConfigBook'].map(id=>[id,{value:'',checked:true,textContent:'',classList:{contains:()=>false}}]));
  const ctx={aiEl:id=>fields[id],aiPrefs:()=>prefs,aiDefaultTranslation:'Mặc định',aiDefaultModel:'gemini-3.5-flash-lite',aiJob:null,aiStatus:()=>{},aiBook:null,aiStopPaste:()=>{},aiTextFields:{},aiFieldFeedback:()=>{},aiBookTerms:f.aiBookTerms,aiThinkingLevel:f.aiThinkingLevel,aiGlossaryEnabled:(book)=>(book.aiGlossaryEnabled??prefs.glossary)!==false,window:{hbookAISetPrefs:change=>{prefs={...prefs,...change}},hbookAISaveBooks:()=>{writes++}}};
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
  assert.match(src,/add\('calls',d\.apiCalls\?\?\(d\.error\?0:1\)\)/);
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
  assert.match(native,/let body: \[String: Any\] = sample\s*\? \["contents":/);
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
  const a=native.indexOf('let body: [String: Any] = sample'),b=native.indexOf('guard let bodyData',a);
  assert.ok(a>=0&&b>a);
  assert.match(native.slice(a,b),/\? \["contents":[\s\S]*?"generationConfig": generation\]/);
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
  const choices=ui.match(/<select id="epubAITranslationSpeed">([\s\S]*?)<\/select>/)?.[1]||'';
  assert.deepEqual([...choices.matchAll(/<option value="([^"]+)"(?: selected)?>([^<]+)<\/option>/g)].map(m=>[m[1],m[2]]),[
    ['minimal','Minimal'],['low','Low'],['medium','Medium'],['high','High'],['default','Default']
  ]);
  assert.match(choices,/<option value="low" selected>Low<\/option>/);
  assert.doesNotMatch(ui,/id="epubAIBaseline"|>Dịch mặc định<\/button>/);
  assert.match(ui,/Hbook Build __HBOOK_BUILD__/);
  assert.doesNotMatch(ui,/hiện ký tự đang nhận|mặc định model|Áp dụng cho mọi truyện|Các truyện khác có thiết lập riêng|Bản dịch được lưu để đọc offline/);
  for(const id of ['epubAIModel','epubAITranslationSpeed','epubAITransport','epubAIAuto','epubAIPrefetch','epubAIRun','epubAICancel','epubAIKeyList','epubAIKeyInfo','epubAITest','epubAIProbe','epubAIStatus','epubAIMetrics','epubAIConfigBook','epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary']){
    assert.ok(ui.includes('id="'+id+'"'),id+' retained');
  }
  assert.match(src,/translationTransport:aiEl\('epubAITransport'\)\.value/);
  assert.match(src,/j\.sample\?'stream':j\.prefs\.translationTransport==='full'\|\|\(j\.repair&&j\.repairAttempts>=2\)\|\|j\.plainRepair\?'full':'stream'/);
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
  // Verify the checkpoint behavior instead of its old literal object shape.
  // The V18 pipeline also persists split layout and reported token totals.
  const a=src.indexOf('function aiPersistWork('),b=src.indexOf('function aiQueueCapacityRetry(',a);
  let writes=0;
  const persist=vm.runInNewContext(src.slice(a,b)+'\naiPersistWork',{window:{hbookAISaveBooks:()=>writes++}});
  const book={},metrics={calls:2,tokens:1400,input:750,output:540,thoughts:110,cached:0,reports:2};
  persist({book,index:0,signature:'same',parts:[g],partNo:0,results:[null],repair:plan,prose:true,splitRetries:0,metrics});
  const saved=JSON.parse(JSON.stringify(book.epubAIWork));
  assert.equal(writes,1);
  assert.equal(saved.partial.partNo,0);
  assert.equal(saved.partial.accepted.length,2);
  assert.equal(saved.layout.join(','),String(g.entries.length));
  assert.deepEqual(saved.metrics,metrics);
  const restoredParts=f.aiRestoreLayout([g],saved,0,'same');
  const restored=f.aiRestoreWork(restoredParts,saved,0,'same');
  assert.equal(restored.repair.accepted.length,2);
  assert.equal(restored.repair.group.entries[0].id,1);
  persist({book,index:0,signature:'baseline',results:[],baseline:true});
  assert.equal(writes,1);
  assert.equal(book.epubAIWork.signature,'same');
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


test('Select all targets each editable field without changing or saving its text',()=>{
  const ids=['epubAISystemPrompt','epubAIStylePrompt','epubAIBookPrompt','epubAIBookDictionary'];
  const fields=Object.fromEntries(ids.map((id,i)=>[id,{
    value:('Đoạn '+i+'：中文 🌙\n').repeat(i===3?20000:4),
    selectionStart:0,selectionEnd:0,focusCalls:0,selectCalls:0,
    focus(){this.focusCalls++;},
    select(){this.selectCalls++;},
    setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;}
  }]));
  const buttons=Object.fromEntries(ids.flatMap(id=>['select','clear','paste','import'].map(action=>['[data-ai-'+action+'="'+id+'"]',{}])));
  const a=src.indexOf('const aiTextFields='),b=src.indexOf('function aiValidateReplacement(',a);
  const c=src.indexOf('function aiSelectAllText('),d=src.indexOf('// Shared prompts are persisted',c);
  const before=ids.map(id=>fields[id].value);
  const ctx={aiEl:id=>fields[id],aiImportFileId:id=>id+'File',document:{querySelector:q=>buttons[q]},aiConfigChanged:()=>assert.fail('Selection must not save settings'),aiPost:()=>assert.fail('Selection must not read the clipboard')};
  const h=vm.runInNewContext(src.slice(a,b)+src.slice(c,d)+'\n({aiSelectAllText,aiSetupTextActions})',ctx);
  h.aiSetupTextActions();
  for(const [i,id] of ids.entries()){
    const el=fields[id];
    buttons['[data-ai-select="'+id+'"]'].onclick();
    assert.equal(el.selectionStart,0);
    assert.equal(el.selectionEnd,before[i].length);
    assert.equal(el.focusCalls,1);
    assert.equal(el.selectCalls,1);
    assert.equal(el.value,before[i]);
    for(const next of ids.slice(i+1))assert.equal(fields[next].focusCalls,0);
  }
  assert.equal(h.aiSelectAllText('epubAIKey'),false);
  assert.equal(h.aiSelectAllText('__proto__'),false);
  fields[ids[0]].value='';
  assert.equal(h.aiSelectAllText(ids[0]),false);
  assert.equal(fields[ids[0]].focusCalls,1);
});


test('A resumed single invalid paragraph gets a focused bounded retry with full transport, preserving all 44 accepted paragraphs',()=>{
  const entries=Array.from({length:45},(_,id)=>({id,text:id===0?'第12章 测试':'测试段落'+id,title:id===0}));
  const group={entries,source:entries.map(e=>e.text).join('\n\n')};
  const raw=JSON.stringify({translations:entries.map(e=>({id:e.id,text:e.id===0?'Chương 12: Thử nghiệm':e.id===26?'Miêu nhân 猫人.':'Bản dịch '+e.id+'.'}))});
  const plan=f.aiPlanRepair(group,f.aiInspectTranslation(raw,group,'STOP',true));
  assert.equal(plan.accepted.length,44);
  const checkpoint=JSON.parse(JSON.stringify({index:1,signature:'same',results:[null],partial:{partNo:0,accepted:plan.accepted,invalid:plan.invalid}}));
  const restored=f.aiRestoreWork([group],checkpoint,1,'same');
  assert.match(restored.repair.issues,/Đoạn 26 còn chữ Hán/);
  const {h,job,context,receive,posts,book}=capacityHarness();
  Object.assign(job,{index:1,prefetch:false,parts:[group],partNo:0,results:[null],repair:restored.repair,repairResumed:true,repairAttempts:1});
  job.prefs.translationSystem='Dịch đầy đủ.';job.prefs.translationTransport='stream';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair,aiPromptFor:(j,n)=>f.aiPromptFor(j,n)});
  let completed;
  context.aiComplete=()=>{completed=f.aiAssemble(job.parts,job.results);h.set(null);};
  const bad='{"translations":[{"id":26,"text":"猫人"}]}';
  receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:bad});
  assert.equal(h.job(),job);assert.equal(job.repairAttempts,2);assert.equal(posts.length,1);
  assert.equal(book.epubAIWork.partial.accepted.length,44);
  assert.equal(posts[0].transport,'full');assert.equal(job.prefs.translationTransport,'stream');
  assert.equal(posts[0].structured,false);assert.match(posts[0].prompt,/NGUYÊN TÁC DUY NHẤT CẦN DỊCH:\n测试段落26/);assert.doesNotMatch(posts[0].prompt,/测试段落25|测试段落27/);assert.match(posts[0].prompt,/猫人/);
  assert.match(posts[0].system,/không còn ký tự Hán/);assert.match(posts[0].system,/không xóa chữ Hán để che lỗi/);
  receive({action:'translated',requestId:posts[0].requestId,finishReason:'STOP',text:'Miêu nhân.'});
  assert.equal(h.job(),null);assert.equal(posts.length,1);
  assert.equal(completed.body.split('\n\n').length,44);
  assert.equal(completed.body.split('\n\n')[25],'Miêu nhân.');
});

test('Repeated malformed repair responses stop after a single extra full response attempt',()=>{
  const {group,plan}=missingRepairFixture(),{h,job,context,receive,book,posts}=capacityHarness();
  Object.assign(job,{index:2,prefetch:false,parts:[group],partNo:0,results:[null],repair:plan,repairAttempts:1});
  job.prefs.translationTransport='stream';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair});
  const invalid='{"translations":[]}';
  receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:invalid});
  assert.equal(job.repairAttempts,2);assert.equal(posts.length,1);assert.equal(posts[0].transport,'full');
  receive({action:'translated',requestId:posts[0].requestId,finishReason:'STOP',text:invalid});
  assert.equal(h.job(),null);assert.equal(posts.length,1);
  assert.equal(book.epubAIWork.partial.accepted.length,81);
});


test('Malformed inline paragraph markers cannot leak into saved prose or checkpoints',()=>{
  const group={entries:[{id:0,text:'第21章 防线崩溃',title:true},{id:1,text:'他大吼出声。',title:false},{id:2,text:'“是钢甲蟑！”',title:false}],source:'测试'};
  for(const marker of ['[P002]','[P2]','[P0002]','[p02]','[ P 0 0 2 ]','［Ｐ００２］','[END]','[ end ]']){
    const bad='Hắn gầm lên. '+marker+' “Là gián giáp thép!”';
    const items=[{id:0,text:'Chương 21: Tuyến phòng thủ sụp đổ'},{id:1,text:bad},{id:2,text:'“Là gián giáp thép!”'}];
    const inspected=f.aiInspectTranslation(JSON.stringify({translations:items}),group,'STOP',true);
    assert.deepEqual(Array.from(inspected.accepted,e=>e.id),[0,2]);
    assert.equal(inspected.invalid[0].id,1);assert.match(inspected.invalid[0].reason,/sai mốc/);
    const plan=f.aiPlanRepair(group,inspected);
    assert.deepEqual(Array.from(plan.group.entries,e=>e.id),[1]);
    assert.throws(()=>f.aiAssemble([group],[items]),/chưa hợp lệ/);
    const work={index:20,signature:'same',results:[items]};
    const restored=f.aiRestoreWork([group],work,20,'same');
    assert.equal(restored.repair.accepted.length,2);
    const repaired=f.aiDecodeTranslation('{"translations":[{"id":1,"text":"Hắn gầm lên."}]}',plan.group,'STOP',true);
    const merged=f.aiMergeRepair(group,plan.accepted,repaired);
    assert.equal(f.aiAssemble([group],[merged]).body,'Hắn gầm lên.\n\n“Là gián giáp thép!”');
  }
  const plain='[P0000] Chương 21: Tuyến phòng thủ sụp đổ\n[P0001] Hắn gầm lên. [P002] “Là gián giáp thép!”\n[P0002] “Là gián giáp thép!”';
  const checked=f.aiInspectTranslation(plain,group,'STOP');
  assert.deepEqual(Array.from(checked.accepted,e=>e.id),[0,2]);
  assert.match(checked.invalid[0].reason,/sai mốc/);
  const shortened='[P0000] Chương 21: Tuyến phòng thủ sụp đổ\n[P0001] Hắn gầm lên.\n[P002] “Là gián giáp thép!”';
  assert.throws(()=>f.aiDecodeTranslation(shortened,group,'STOP'));
  assert.doesNotThrow(()=>f.aiDecodeTranslation('[P0000] Chương 21: Tuyến phòng thủ sụp đổ\n[P0001] Hắn gầm lên.\n[P0002] “Là gián giáp thép!”',group,'STOP'));
});


test('Public source retries transient gateway errors only once and respects server Retry-After',async()=>{
  const a=src.indexOf('const fanqieRequests='),b=src.indexOf('// Numbered chapters use actual ranges',a);
  const calls=[],waits=[],clock={now:100000},replies=[];
  const ctx={Date:{now:()=>clock.now},setTimeout:(fn,ms)=>{waits.push(ms);clock.now+=ms;fn();},
    onlineURL:v=>v,window:{},fanqiePlainText:v=>v,onlineParseChapter:v=>v};
  const h=vm.runInNewContext(src.slice(a,b)+'\n({fanqieFetch,fanqieRead,setFetcher:fn=>fanqieFetchOnce=fn})',ctx);
  const err=(status,retryAt=0)=>Object.assign(Error('HTTP '+status),{httpStatus:status,retryAt});
  h.setFetcher(async url=>{calls.push(url);const reply=replies.shift();if(reply instanceof Error)throw reply;return reply;});
  const url='https://ixdzs.tw/read/123/p35.html';
  replies.push(err(502), '原文');
  assert.equal(await h.fanqieFetch(url),'原文');
  assert.deepEqual(calls,[url,url]);assert.deepEqual(waits,[1000]);
  for(const status of [401,403,404,429]){
    const count=calls.length;replies.push(err(status));
    await assert.rejects(h.fanqieFetch(url),new RegExp('HTTP '+status));assert.equal(calls.length,count+1);
  }
  replies.push(err(503,clock.now+60000));
  const before=calls.length;await assert.rejects(h.fanqieFetch(url),/503/);assert.equal(calls.length,before+1);
  replies.push(err(502),err(502));
  const prev=calls.length;await assert.rejects(h.fanqieFetch(url),/502/);assert.equal(calls.length,prev+2);
  replies.push(err(503,clock.now+3000),'原文');
  assert.equal(await h.fanqieFetch(url),'原文');assert.equal(waits.at(-1),3000);
});

test('Failed chapter cooldown expires, manual retry preserves server wait, and existing originals stay intact',async()=>{
  const a=src.indexOf('const fanqieRequests='),b=src.indexOf('// Numbered chapters use actual ranges',a);
  const clock={now:100000},calls=[],replies=[],writes=[];
  const ctx={Date:{now:()=>clock.now},setTimeout:(fn,ms)=>{clock.now+=ms;fn();},onlineURL:v=>v,
    window:{hbookAISaveBooks:()=>writes.push(1)},fanqiePlainText:v=>v,onlineParseChapter:v=>v};
  const h=vm.runInNewContext(src.slice(a,b)+'\n({fanqieRead,setFetcher:fn=>fanqieFetchOnce=fn})',ctx);
  h.setFetcher(async url=>{calls.push(url);const reply=replies.shift();if(reply instanceof Error)throw reply;return reply;});
  const err=(status,retryAt=0)=>Object.assign(Error('HTTP '+status),{httpStatus:status,retryAt});
  const book={id:'book',epubIndex:0,epubChapters:[{id:'34',title:'第34章',path:'https://ixdzs.tw/read/123/p34.html'},{id:'35',title:'第35章',path:'https://ixdzs.tw/read/123/p35.html'}],fanqieOriginals:{34:'原文34'},epubEdits:{0:{translated:true,body:'Đã dịch'}},position:5,aiPrompt:'KEEP'};
  const before=JSON.stringify(book);
  assert.equal((await h.fanqieRead(book,0)).body,'原文34');assert.equal(calls.length,0);
  replies.push(err(502),err(502));
  await assert.rejects(h.fanqieRead(book,1),/502/);assert.equal(calls.length,2);
  await assert.rejects(h.fanqieRead(book,1),/502/);assert.equal(calls.length,2);
  assert.equal(JSON.stringify(book),before);
  clock.now+=15001;replies.push(err(429,clock.now+60000));
  await assert.rejects(h.fanqieRead(book,1),/429/);assert.equal(calls.length,3);
  await assert.rejects(h.fanqieRead(book,1,true),/429/);assert.equal(calls.length,3);
  clock.now+=60001;replies.push('原文35');
  const results=await Promise.all([h.fanqieRead(book,1),h.fanqieRead(book,1,true)]);
  assert.equal(calls.length,4);assert.equal(results[0].body,'原文35');assert.equal(results[1].index,1);
  assert.equal(writes.length,1);assert.equal(book.epubIndex,0);assert.equal(book.position,5);
  assert.equal(book.epubEdits[0].body,'Đã dịch');assert.equal(book.aiPrompt,'KEEP');assert.equal(book.fanqieOriginals[34],'原文34');
  assert.equal((await h.fanqieRead(book,1)).body,'原文35');assert.equal(calls.length,4);
  assert.match(native,/http\.value\(forHTTPHeaderField: "Retry-After"\)/);
  assert.match(native,/config\.httpShouldSetCookies = false/);
  assert.match(native,/completionHandler\(nil\)/);
});


test('Single Han repair resumes in plain mode with local instructions and preserves 75 accepted paragraphs',()=>{
  const entries=Array.from({length:76},(_,id)=>({id,text:id===0?'第5章 试验':id===56?'猫人走向AB-12。':'测试段落'+id,title:id===0}));
  const group={entries,source:entries.map(e=>e.text).join('\n\n')};
  const raw=JSON.stringify({translations:entries.map(e=>({id:e.id,text:e.id===0?'Chương 5: Thử nghiệm':e.id===56?'Miêu nhân 猫人 đi tới AB-12.':'Bản dịch '+e.id+'.'}))});
  const plan=f.aiPlanRepair(group,f.aiInspectTranslation(raw,group,'STOP',true));
  assert.equal(plan.accepted.length,75);
  const checkpoint=JSON.parse(JSON.stringify({index:4,signature:'same',results:[null],partial:{partNo:0,accepted:plan.accepted,invalid:plan.invalid}}));
  const restored=f.aiRestoreWork([group],checkpoint,4,'same');
  assert.equal(restored.repair.invalid[0].han,'猫人');
  const job={book:{aiPrompt:'Quy ước riêng của truyện.',aiDictionary:'猫人=miêu nhân\n走向=走向\n其他=khác'},prefs:{translationSystem:'FULL_SYSTEM_SENTINEL',translationStyle:'Văn phong tự nhiên.'},index:4,parts:[group],repair:restored.repair,repairResumed:true,repairAttempts:1};
  const p=f.aiPromptFor(job,0);
  assert.equal(p.plainRepair,true);
  assert.match(p.system,/Quy ước riêng của truyện/);
  assert.match(p.system,/Văn phong tự nhiên/);
  assert.match(p.system,/猫人 = miêu nhân/);
  assert.doesNotMatch(p.system,/走向 = 走向|其他 = khác|FULL_SYSTEM_SENTINEL/);
  assert.match(p.prompt,/猫人走向\[\[HBC56_0\|AB-12\]\]。/);
  assert.doesNotMatch(p.prompt,/测试段落55|测试段落57/);
  const repaired=f.aiInspectTranslation('Miêu nhân tiến về phía [[HBC56_0|AB-12]].',restored.repair.group,'STOP','plain-repair');
  assert.equal(repaired.invalid.length,0);
  const merged=f.aiMergeRepair(group,restored.repair.accepted,repaired.accepted);
  assert.equal(merged.length,76);
  assert.equal(merged[56].text,'Miêu nhân tiến về phía AB-12.');
  assert.equal(merged[55].text,'Bản dịch 55.');
  assert.equal(merged[57].text,'Bản dịch 57.');
  assert.equal(f.aiAssemble([group],[merged]).body.split('\n\n').length,75);
  for(const bad of ['猫人 tới AB-12.', '[P0056] Miêu nhân tới AB-12.', 'Miêu nhân tới nơi.'])assert.equal(f.aiInspectTranslation(bad,restored.repair.group,'STOP','plain-repair').invalid.length,1);
  assert.throws(()=>f.aiInspectTranslation('{"translations":[{"id":56,"text":"Miêu nhân tới AB-12."}]}',restored.repair.group,'STOP','plain-repair'));
  assert.throws(()=>f.aiInspectTranslation('Miêu nhân tới AB-12.',restored.repair.group,'MAX_TOKENS','plain-repair'));
  assert.throws(()=>f.aiInspectTranslation('Miêu nhân tới AB-12.',group,'STOP','plain-repair'));
});


test('iXdzs sparse catalog never skips 51 to 86 and follows only a verified public neighbor',async()=>{
  const a=src.indexOf('function fanqieURL('),b=src.indexOf('// Numbered chapters use actual ranges',a);
  const root='https://ixdzs.tw/read/644826/',path=id=>root+'p'+id+'.html';
  const ch=(id,n)=>({id:String(id),path:path(id),title:'第'+n+'章 測試'});
  const anchor=(href,label,attrs={})=>({textContent:label,getAttribute:k=>k==='href'?href:attrs[k]||null});
  const doc=(n,links=[])=>({querySelector:k=>k==='h1'?{textContent:'第'+n+'章 測試'}:null,querySelectorAll:()=>links});
  const book={id:'sparse',type:'epub',source:'ixdzs',url:root,epubIndex:0,epubChapters:[ch(51,51),ch(86,86)],fanqieOriginals:{51:'原文51'},epubEdits:{0:{translated:true,body:'Bản dịch 51'},1:{translated:true,body:'Bản dịch 86'}},epubAIWork:{index:1,partial:{accepted:[{id:3,text:'Bản dịch đã lưu'}]}},position:7,aiPrompt:'KEEP'};
  const calls=[],writes=[],clock={now:100000};
  const ctx={URL,Date:{now:()=>clock.now},setTimeout:(fn,ms)=>{clock.now+=ms;fn();},aiIsChinese:f.aiIsChinese,window:{hbookFanqieUpdated:()=>writes.push(1)},aiJob:null,aiPending:null,aiPrefetchEpoch:0,aiCancel:()=>assert.fail('No job to cancel')};
  const h=vm.runInNewContext(src.slice(a,b)+'\n({ixdzsMissingNeighbor,ixdzsNeighborLink,ixdzsDiscoverNeighbor,ixdzsApplyNeighbor,onlineParseCatalog,setFetcher:fn=>fanqieFetchOnce=fn,setParser:fn=>onlineParseChapter=fn})',ctx);
  const links=[anchor('/read/644826/p86.html','快速跳章：第86章'),anchor('/read/644826/p900.html','第52章',{rel:'prev'}),anchor('https://other.example/read/644826/p52.html','下一章：第52章'),anchor('/read/999999/p52.html','下一章：第52章'),anchor('/read/644826/p5102.html','下一章：第52章'),anchor('/read/644826/p5102.html','下一章',{rel:'next'})];
  assert.equal(h.ixdzsMissingNeighbor(book,0,1),52);
  assert.equal(h.ixdzsMissingNeighbor(book,1,-1),85);
  assert.equal(h.ixdzsMissingNeighbor({...book,source:'fanqie'},0,1),null);
  assert.equal(h.ixdzsNeighborLink(doc(51,links),book,book.epubChapters[0],1).id,'5102');
  assert.equal(h.ixdzsNeighborLink(doc(51,[links[0]]),book,book.epubChapters[0],1),null);
  assert.equal(h.ixdzsNeighborLink(doc(50,links),book,book.epubChapters[0],1),null);
  assert.equal(h.ixdzsNeighborLink(doc(51,[anchor(path(9),'下一章'),anchor(path(10),'下一章')]),book,book.epubChapters[0],1),null);
  assert.equal(h.onlineParseCatalog(doc(51,[links[4]]),book).chapters[0].title,'第52章');
  const pages=new Map([[path(51),doc(51,links)],[path(5102),doc(52,[anchor(path(5103),'下一章：第53章')])],[path(5103),doc(53)]]);
  h.setFetcher(async url=>{calls.push(url);if(!pages.has(url))throw Error('Unexpected URL');return pages.get(url);});
  h.setParser((page,title)=>'陳平淵走向遠方。'.repeat(20));
  const before=JSON.stringify(book);
  const [found,same]=await Promise.all([h.ixdzsDiscoverNeighbor(book,0,1),h.ixdzsDiscoverNeighbor(book,0,1)]);
  assert.equal(found.chapter.id,'5102');assert.equal(same.chapter.id,'5102');
  assert.deepEqual(calls,[path(51),path(5102)]);assert.equal(JSON.stringify(book),before);
  const next=h.ixdzsApplyNeighbor(book,found);
  assert.equal(next.index,1);assert.equal(book.epubIndex,0);assert.equal(book.position,7);
  assert.equal(book.epubEdits[0].body,'Bản dịch 51');assert.equal(book.epubEdits[2].body,'Bản dịch 86');assert.equal(book.epubAIWork.index,2);assert.equal(book.aiPrompt,'KEEP');
  assert.equal(h.ixdzsMissingNeighbor(book,0,1),null);
  assert.equal(h.ixdzsApplyNeighbor(book,same).index,1);assert.equal(writes.length,1);
  const following=await h.ixdzsDiscoverNeighbor(book,1,1);
  assert.equal(following.chapter.id,'5103');
  assert.deepEqual(calls,[path(51),path(5102),path(5103)]);
  assert.equal(h.ixdzsApplyNeighbor(book,following).index,2);
  assert.equal(book.epubEdits[3].body,'Bản dịch 86');assert.equal(book.epubAIWork.index,3);
  const snapshot=JSON.stringify(book);
  pages.set(path(5103),doc(53,[anchor(path(999),'下一章：第54章')]));
  pages.set(path(999),doc(86));
  await assert.rejects(h.ixdzsDiscoverNeighbor(book,2,1),/không xác nhận đúng chương 54/);
  assert.equal(JSON.stringify(book),snapshot);
  assert.ok(!calls.includes(path(86)));
  assert.match(src,/const missing=ixdzsMissingNeighbor\(book,index,1\)/);
  assert.match(src,/if\(stillHere\(\)\)fanqieActivate\(book,ixdzsApplyNeighbor/);
});


test('Switching settings tabs preserves the unsaved translation draft, job and explicit Save contract',()=>{
  const {h,ctx,prefs,book,fields,events}=settingsHarness();
  const a=src.indexOf('function aiSuspendConfig('),b=src.indexOf('let aiKeySnapshot',a);
  ctx.aiConfigVisible=()=>!fields.epubAIScreen.classList.hidden;
  ctx.aiCloseConfig=h.aiCloseConfig;
  const tabs=vm.runInNewContext(src.slice(a,b)+'\n({aiSuspendConfig,aiFinishConfig})',ctx);
  const before=JSON.stringify({prefs,book}),job=ctx.aiJob;
  fields.epubAIBookPrompt.value='Unsaved draft';h.aiConfigChanged();
  tabs.aiSuspendConfig();assert.equal(fields.epubAIScreen.classList.hidden,true);
  assert.equal(fields.epubAIBookPrompt.value,'Unsaved draft');assert.equal(ctx.aiBook,book);assert.equal(ctx.aiJob,job);
  assert.equal(JSON.stringify({prefs,book}),before);assert.equal(events.length,0);
  assert.equal(tabs.aiFinishConfig(),false);assert.equal(fields.epubAIBookPrompt.value,'Unsaved draft');
  ctx.confirm=()=>true;assert.equal(tabs.aiFinishConfig(),true);
  assert.equal(fields.epubAIBookPrompt.value,book.aiPrompt);assert.equal(ctx.aiJob,job);
  assert.equal(events.length,0);assert.equal(JSON.stringify({prefs,book}),before);
});

test('All reader settings sheets share three tabs, with font import in the selector and Save in a fixed footer',()=>{
  const app=fs.readFileSync('app.js','utf8'),css=fs.readFileSync('style.css','utf8');
  const ids=Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1]);assert.equal(new Set(ids).size,ids.length);
  for(const id of ['readerMenu','epubToc','fanqieScreen','epubAIScreen']){
    const start=html.indexOf('id="'+id+'"'),end=html.indexOf('</nav>',start);
    const nav=html.slice(start,end);
    assert.deepEqual(Array.from(nav.matchAll(/data-settings-tab="([^"]+)"/g),m=>m[1]),['toc','appearance','translate']);
    assert.equal((nav.match(/aria-pressed="true"/g)||[]).length,1);
  }
  const header=html.slice(html.indexOf('id="readerHeader"'),html.indexOf('</header>',html.indexOf('id="readerHeader"')));
  assert.doesNotMatch(header,/epubTocBtn/);
  assert.match(header,/id="readerEdit"/);
  assert.match(html,/<footer class="reader-settings-save" id="aiSettingsSave"><button id="epubAISave"/);
  assert.match(html,/<select id="fontBtn">[^]*?<option value="import">/);
  assert.doesNotMatch(html,/id="editBtn"|id="sourceBtn"|id="personalFontBtn"|Font Bookerly bạn chọn|Chạm mép trái hoặc phải/);
  assert.match(app,/data-reader-step/);
  assert.match(app,/if\(value==='import'\).*personalFontFile/);
  assert.match(css,/#readerHeader #readerCaption\{text-align:left;overflow:hidden;text-overflow:ellipsis/);
  assert.match(css,/#epubAIScreen #epubAICancel\{[^}]*border:1px solid var\(--sheet-border\)/);
  assert.match(css,/\.reader-settings-save\{flex:0 0 auto/);
});


test('V18 comparison sends contiguous source, ignores all saved customization, and preserves settings',()=>{
  const book={aiPrompt:'CUSTOM_SENTINEL',aiDictionary:'秦铮=DICTIONARY_SENTINEL',aiGlossaryEnabled:true,epubEdits:{0:{body:'PREVIOUS_SENTINEL'}}};
  const prefs={translationSystem:'SYSTEM_SENTINEL',translationStyle:'STYLE_SENTINEL',glossary:true};
  const parts=f.aiBuildTranslationParts({...data,index:1});
  const before=JSON.stringify({book,prefs});
  const job={book,prefs,parts,index:1,baseline:true};
  const p=f.aiPromptFor(job,0);
  assert.equal(p.plainChapter,true);assert.equal(p.prompt,parts[0].source);
  assert.doesNotMatch(p.system+p.prompt,/CUSTOM_SENTINEL|DICTIONARY_SENTINEL|SYSTEM_SENTINEL|STYLE_SENTINEL|PREVIOUS_SENTINEL|\[P0000\]|\[\[HBC/);
  assert.match(p.system,/lỗi nhận dạng âm thanh/);
  assert.equal(JSON.stringify({book,prefs}),before);
  assert.doesNotMatch(html,/id="epubAIBaseline"/);
  assert.doesNotMatch(src,/aiEl\('epubAIBaseline'\)/);
  assert.match(native,/"temperature": fragment \? 0\.0 : 0\.2/);
});

test('Plain chapter mode accepts complete translations and rejects missing paragraphs, numbers, codes and Han',()=>{
  const parts=f.aiBuildTranslationParts(data),g=parts[0];
  const plain='Chương 1: Bắt đầu từ hành tinh mỏ\n\nTần Tranh nhìn cỗ cơ giáp Hi Huy LY2-01.\n\n“Bắt đầu!”';
  assert.equal(f.aiAssemble(parts,[f.aiDecodeTranslation(plain,g,'STOP','plain-chapter')]).body,'Tần Tranh nhìn cỗ cơ giáp Hi Huy LY2-01.\n\n“Bắt đầu!”');
  for(const bad of [plain.replace('\n\n“Bắt đầu!”',''),plain+'\n\nThừa',plain.replace('Chương 1:','Chương 2:'),plain.replace('Chương 1: ',''),
    plain.replace('LY2-01','LY201'),plain.replace('Tần Tranh','秦铮'),plain.replace('“Bắt đầu!”','[P0002] “Bắt đầu!”')]){
    assert.throws(()=>f.aiDecodeTranslation(bad,g,'STOP','plain-chapter'));
  }
  assert.throws(()=>f.aiDecodeTranslation(plain,g,'MAX_TOKENS','plain-chapter'));
});

test('Baseline retry uses the normal protected paragraph protocol without custom dictionary or overwriting checkpoints',()=>{
  const book={aiPrompt:'CUSTOM_SENTINEL',aiDictionary:'秦铮=DICTIONARY_SENTINEL',aiGlossaryEnabled:true,epubAIWork:{index:0,signature:'old',results:[]}};
  const prefs={translationSystem:'Dịch Trung Việt tự nhiên',translationStyle:'',glossary:false};
  const parts=f.aiBuildTranslationParts(data),job={book,prefs,parts,index:0,baseline:true,baselineMarked:true};
  const p=f.aiPromptFor(job,0);
  assert.match(p.prompt,/\[P0000\]/);assert.match(p.prompt,/\[\[HBC/);
  assert.doesNotMatch(p.system+p.prompt,/CUSTOM_SENTINEL|DICTIONARY_SENTINEL/);
  const original=book.epubAIWork;
  const a=src.indexOf('function aiPersistWork('),b=src.indexOf('function aiQueueCapacityRetry(',a);
  let writes=0;
  const persist=vm.runInNewContext(src.slice(a,b)+'\naiPersistWork',{window:{hbookAISaveBooks:()=>writes++}});
  persist(job);assert.equal(book.epubAIWork,original);assert.equal(writes,0);
  assert.match(src,/j\.baseline&&j\.plainChapter\)\{j\.baselineMarked=true;j\.usedMarkedFallback=true/);
  assert.match(src,/if\(active&&!j\.baseline\)aiSchedulePrefetch/);
});


test('V18 main translation uses plain source and only 80 matched glossary terms without changing saved instructions',()=>{
  const names=Array.from({length:100},(_,i)=>'角色'+i+'=Nhân vật '+i);
  const book={aiPrompt:'KEEP_CUSTOM',aiDictionary:names.concat(['未出现=Không xuất hiện','角色=角色']).join('\n')};
  const prefs={translationSystem:'Dịch văn học. {custom_instruction}',translationStyle:'KEEP_STYLE',glossary:true};
  const source={index:0,chapter:'第1章 测试',body:names.map(x=>x.split('=')[0]).join('，')};
  const parts=f.aiBuildTranslationParts(source),before=JSON.stringify({book,prefs});
  const p=f.aiPromptFor({parts,book,prefs,index:0,prose:true},0);
  assert.equal(p.plainChapter,true);assert.equal(p.prompt,parts[0].source);
  assert.match(p.system,/KEEP_CUSTOM/);assert.match(p.system,/KEEP_STYLE/);
  assert.equal(f.aiLocalBookTerms(book.aiDictionary,parts[0].source).split('\n').length,80);
  assert.doesNotMatch(p.system,/未出现 =|角色 = 角色|\[P0000\]/);
  assert.equal(JSON.stringify({book,prefs}),before);
  assert.match(native,/packet\["thinkingLevel"\] as\? String/);
});

test('Long prose groups follow V18 limits and MAX_TOKENS subdivision can restore the exact layout',()=>{
  const source={index:5,chapter:'第6章 测试',body:Array.from({length:70},(_,i)=>('一段内容'+i).repeat(50)).join('\n\n')};
  const parts=f.aiBuildTranslationParts(source);
  assert.ok(parts.every(p=>p.source.length<=12000&&p.entries.length<=200));
  assert.ok(parts[0].source.length>6500);
  const job={parts:parts.slice(),partNo:0,results:parts.map(()=>null)};
  const ids=parts.flatMap(p=>p.entries.map(e=>e.id)).join(',');
  assert.equal(f.aiSplitLongPart(job),true);assert.equal(job.parts.length,parts.length+1);
  assert.equal(job.parts.flatMap(p=>p.entries.map(e=>e.id)).join(','),ids);
  const work={index:5,signature:'s',layout:job.parts.map(p=>p.entries.length)};
  const restored=f.aiRestoreLayout(parts,work,5,'s');
  assert.equal(restored.map(p=>p.source).join('|'),job.parts.map(p=>p.source).join('|'));
  assert.equal(f.aiRestoreLayout(parts,{...work,layout:[1]},5,'s'),parts);
  assert.equal(f.aiRestoreLayout(parts,work,5,'different'),parts);
});

test('Plain translation repairs each remaining Han occurrence with context and never drops accepted paragraphs',()=>{
  const group={entries:[{id:0,title:true,text:'第1章 测试'},{id:1,text:'猫人走向AB-12。'},{id:2,text:'他和猫人说话。'}]};
  group.source=group.entries.map(e=>e.text).join('\n\n');
  const draft='Chương 1: Thử nghiệm\n\nNgười lính 猫人 đi về phía AB-12.\n\nHắn trò chuyện với 猫人.';
  const checked=f.aiInspectTranslation(draft,group,'STOP','plain-prose');
  assert.equal(checked.invalid.length,2);
  const plan=f.aiHanRepairPlan(group,checked);
  assert.equal(plan.fragments.length,2);
  assert.notEqual(plan.fragments[0].id,plan.fragments[1].id);
  const job={parts:[group],book:{aiDictionary:'猫人=Miêu nhân'},prefs:{translationSystem:'FULL_SENTINEL'},index:0,prose:true,fragmentRepair:plan};
  const prompt=f.aiPromptFor(job,0);
  assert.equal(prompt.fragmentRepair,true);assert.doesNotMatch(prompt.system,/FULL_SENTINEL/);
  assert.match(prompt.system,/猫人 = Miêu nhân/);
  const fixed=f.aiApplyHanRepair(plan,JSON.stringify({translations:[{id:0,text:'miêu nhân'},{id:1,text:'người mèo'}]}),group,'STOP');
  assert.equal(fixed.invalid.length,0);
  assert.equal(fixed.accepted[1].text,'Người lính miêu nhân đi về phía AB-12.');
  assert.equal(fixed.accepted[2].text,'Hắn trò chuyện với người mèo.');
  const partial=f.aiApplyHanRepair(plan,'{"translations":[{"id":0,"text":"miêu nhân"}]}',group,'STOP');
  assert.equal(partial.accepted.length,2);assert.equal(partial.invalid.length,1);
  assert.throws(()=>f.aiApplyHanRepair(plan,'{"translations":[{"id":0,"text":"mèo"},{"id":0,"text":"trùng"}]}',group,'STOP'));
  assert.throws(()=>f.aiApplyHanRepair(plan,'{"translations":[{"id":0,"text":"猫人"}]}',group,'STOP'));
  assert.equal(f.aiHanRepairPlan(group,f.aiInspectTranslation('Chương 1: Thử nghiệm\n\n猫人走向AB-12。\n\nHắn trò chuyện với người mèo.',group,'STOP','plain-prose')),null);
  const single='Chương 1: Thử nghiệm\nNgười lính miêu nhân đi về phía AB-12.\nHắn trò chuyện với người mèo.';
  assert.equal(f.aiInspectTranslation(single,group,'STOP','plain-prose').accepted.length,3);
});

test('Token reporting uses provider metadata before the STOP guard and counts errors without double-counting successful responses',()=>{
  const a=native.indexOf('if let usage = json["usageMetadata"]'),b=native.indexOf('guard reason == "STOP"',a);
  assert.ok(a>=0&&b>a);
  for(const k of ['promptTokenCount','candidatesTokenCount','thoughtsTokenCount','cachedContentTokenCount','totalTokenCount'])assert.ok(native.slice(a,b).includes(k));
  assert.match(native,/payload\["apiCalls"\] = requestCalls/);
  assert.match(native,/payload\["inputTokens"\] = requestInputTokens/);
  assert.match(native,/payload\["outputTokens"\] = requestOutputTokens/);
  assert.match(native,/guard !responseHandled else/);
  assert.equal((native.match(/geminiDailyUsage\(credential, adding: tokens\)/g)||[]).length,1);
  assert.match(src,/add\('tokens',d\.tokens\)/);
  assert.match(src,/add\('input',d\.inputTokens\)/);
  assert.match(src,/d\.finishReason==='MAX_TOKENS'/);
});

test('V18 fragment-only repair uses one small request, then stores validated paragraphs in the same job',()=>{
  const group={entries:[{id:0,title:true,text:'第1章 测试'},{id:1,text:'猫人走向AB-12。'},{id:2,text:'他回来了。'}]};
  group.source=group.entries.map(e=>e.text).join('\n\n');
  const {h,job,context,receive,posts,book}=capacityHarness();
  Object.assign(job,{index:1,prose:true,prefetch:false,parts:[group],partNo:0,results:[null],repair:null,repairAttempts:0,plainChapter:true});
  job.prefs.translationSystem='Dịch đầy đủ.';job.prefs.translationTransport='stream';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair,
    aiHanRepairPlan:f.aiHanRepairPlan,aiApplyHanRepair:f.aiApplyHanRepair,aiPromptFor:(j,n)=>f.aiPromptFor(j,n)});
  let completed;context.aiComplete=()=>{completed=f.aiAssemble(job.parts,job.results);h.set(null);};
  receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:'Chương 1: Thử nghiệm\n\nNgười lính 猫人 đi tới AB-12.\n\nHắn đã trở về.',tokens:1200,inputTokens:600,outputTokens:500,thoughtTokens:100,apiCalls:1,usageReports:1});
  assert.equal(posts.length,1);assert.equal(posts[0].fragment,true);assert.equal(posts[0].structured,true);assert.equal(posts[0].transport,'full');
  assert.equal(book.epubAIWork.partial.accepted.length,2);assert.doesNotMatch(posts[0].prompt,/他回来了|第1章/);
  receive({action:'translated',requestId:posts[0].requestId,finishReason:'STOP',text:'{"translations":[{"id":0,"text":"miêu nhân"}]}',tokens:200,inputTokens:150,outputTokens:40,thoughtTokens:10,apiCalls:1,usageReports:1});
  assert.equal(h.job(),null);assert.equal(posts.length,1);
  assert.equal(job.metrics.tokens,1400);assert.equal(job.metrics.input,750);assert.equal(job.metrics.output,540);assert.equal(job.metrics.thoughts,110);
  assert.equal(completed.body,'Người lính miêu nhân đi tới AB-12.\n\nHắn đã trở về.');
});


test('Compact preset fills only shared draft fields and does not mutate saved configuration or book rules',()=>{
  const {ctx,prefs,book,fields,events}=settingsHarness();
  const before=JSON.stringify({prefs,book});
  const a=src.indexOf('function aiUseCompactPreset('),b=src.indexOf('function aiConfigHasChanges(',a);
  const run=vm.runInNewContext(src.slice(a,b)+'\naiUseCompactPreset',{
    aiStopPaste(){},aiEl:id=>fields[id],aiCompactSystem:f.aiCompactSystem,aiCompactStyle:f.aiCompactStyle,
    aiConfigChanged(){},aiStatus(){}
  });
  const bookPrompt=fields.epubAIBookPrompt.value,dict=fields.epubAIBookDictionary.value;
  run();
  assert.equal(JSON.stringify({prefs,book}),before);
  assert.equal(fields.epubAIBookPrompt.value,bookPrompt);
  assert.equal(fields.epubAIBookDictionary.value,dict);
  assert.equal(fields.epubAISystemPrompt.value,f.aiCompactSystem());
  assert.equal(fields.epubAIStylePrompt.value,f.aiCompactStyle());
  assert.ok(html.includes('id="epubAICompactPreset"'));
  assert.ok(f.aiCompactSystem().length<650&&f.aiCompactStyle().length<500);
});

test('Conditional prompt blocks are filtered locally; ordinary and malformed rules remain intact',()=>{
  const value='Global rule.\n\n@KHI 秦铮|秦錚\nKeep Tần Tranh.\n@HET\n\n@KHI 曦族\nKeep Hi tộc.\n@HET';
  assert.equal(f.aiSelectPromptRules(value,'秦铮看着机甲。'),'Global rule.\n\nKeep Tần Tranh.');
  assert.equal(f.aiSelectPromptRules(value,'其他人。'),'Global rule.');
  for(const broken of ['@KHI 秦铮\nmissing end','@HET\nGlobal','@KHI 秦铮\n@KHI 曦族\nnested\n@HET','@KHI \nempty\n@HET']){
    assert.equal(f.aiSelectPromptRules(broken,'其他'),broken);
  }
  const parts=f.aiBuildTranslationParts(data);
  const book={aiPrompt:value,aiDictionary:'秦铮=Tần Tranh'};
  const prefs={translationSystem:f.aiCompactSystem(),translationStyle:f.aiCompactStyle()};
  const before=JSON.stringify({book,prefs});
  const p=f.aiPromptFor({parts,book,prefs,index:0,prose:true},0);
  assert.match(p.system,/Keep Tần Tranh/);assert.doesNotMatch(p.system,/Keep Hi tộc|@KHI|@HET/);
  assert.match(p.system,/Số đoạn đầu ra bắt buộc: 3/);
  assert.equal(JSON.stringify({book,prefs}),before);
});

test('First repair of a single failed paragraph in the live prose pipeline is plain and keeps relevant book rules',()=>{
  const parts=f.aiBuildTranslationParts(data),group=parts[0];
  const checked=f.aiInspectTranslation('[P0000] Chương 1: Thử\n[P0001] 秦铮 LY2-01\n[P0002] “Bắt đầu!”',group,'STOP');
  const repair=f.aiPlanRepair(group,checked);
  const book={aiPrompt:'Giữ tên.\n\n@KHI 秦铮\nGọi hắn.\n@HET\n\n@KHI 其他\nOTHER_SENTINEL\n@HET',aiDictionary:'秦铮=Tần Tranh'};
  const job={parts,index:0,book,prefs:{translationSystem:'LONG_SYSTEM_SENTINEL',translationStyle:'Văn phong hiện đại.'},repair,repairAttempts:1,prose:true};
  const out=f.aiPromptFor(job,0);
  assert.equal(out.plainRepair,true);
  assert.match(out.system,/Giữ tên|Gọi hắn/);assert.match(out.system,/Văn phong hiện đại/);
  assert.doesNotMatch(out.system,/LONG_SYSTEM_SENTINEL|OTHER_SENTINEL/);
  assert.match(out.prompt,/秦铮看着曦辉/);
  assert.match(out.prompt,/\[\[HBC1_0\|LY2-01\]\]/);
});

test('Usage trace records each returned provider attempt and validation outcome without storing prompts or credentials',()=>{
  const {h,job,context,receive,elements}=capacityHarness();
  const a=src.indexOf('function aiRenderTrace('),b=src.indexOf('function aiPersistWork(',a);
  const trace=vm.runInNewContext(src.slice(a,b)+'\n({aiRecordTrace,aiMarkTrace})',context);
  job.index=0;job.requestKind='Dịch liền mạch';job.requestSystemChars=500;job.requestDataChars=1200;
  const d={apiCalls:2,tokens:300,inputTokens:180,outputTokens:100,thoughtTokens:20,cachedTokens:50,
    attempts:[{keyLabel:'API 5',httpStatus:503,usageKnown:false,apiKey:'SECRET_KEY'},
    {keyLabel:'API 6',httpStatus:200,finishReason:'STOP',usageKnown:true,tokens:300,inputTokens:180,outputTokens:100,thoughtTokens:20,cachedTokens:50,elapsedMs:1000}],text:'SECRET_RESPONSE'};
  trace.aiRecordTrace(job,d);trace.aiMarkTrace(job,'Thiếu 1 đoạn; chỉ dịch bổ sung.');
  assert.equal(job.trace.length,1);assert.equal(job.trace[0].attempts.length,2);
  assert.equal(job.trace[0].systemChars,500);assert.equal(job.trace[0].tokens,300);
  assert.match(elements.epubAITrace.textContent,/HTTP 503/);
  assert.match(elements.epubAITrace.textContent,/HTTP 200/);
  assert.match(elements.epubAITrace.textContent,/Thiếu 1 đoạn/);
  assert.doesNotMatch(JSON.stringify(job.trace),/SECRET_KEY|SECRET_RESPONSE/);
  assert.match(native,/payload\["attempts"\] = attemptRows/);
  assert.match(native,/attemptRows\.append\(attemptRow\)/);
});


test('Quality mode starts with JSON IDs and permits literary paragraph breaks, while fast and baseline remain plain',()=>{
  const parts=f.aiBuildTranslationParts(data);
  const book={aiPrompt:'KEEP_BOOK_QUALITY',aiDictionary:'秦铮=Tần Tranh'};
  const prefs={translationSystem:'KEEP_SYSTEM_QUALITY',translationStyle:'KEEP_STYLE_QUALITY',translationSpeed:'quality'};
  const job={parts,book,prefs,index:0,prose:true};
  const before=JSON.stringify({book,prefs});
  const quality=f.aiPromptFor(job,0);
  assert.equal(quality.markedQuality,true);
  assert.equal(quality.qualityJSON,true);
  assert.ok(!quality.plainChapter);
  assert.match(quality.system,/KEEP_BOOK_QUALITY/);
  assert.match(quality.system,/KEEP_SYSTEM_QUALITY/);
  assert.match(quality.system,/KEEP_STYLE_QUALITY/);
  assert.match(quality.system,/秦铮 = Tần Tranh/);
  assert.match(quality.system,/được tách câu và xuống dòng tự nhiên/);
  assert.match(quality.prompt,/"id":0/);
  assert.match(quality.system,/Chỉ xuất JSON/);
  assert.match(quality.prompt,/\[\[HBC/);
  const fast=f.aiPromptFor({...job,prefs:{...prefs,translationSpeed:'fast'}},0);
  assert.equal(fast.plainChapter,true);
  const baseline=f.aiPromptFor({...job,baseline:true},0);
  assert.equal(baseline.plainChapter,true);
  assert.doesNotMatch(baseline.system,/KEEP_BOOK_QUALITY|KEEP_STYLE_QUALITY/);
  assert.equal(JSON.stringify({book,prefs}),before);
});

test('55 source IDs can contain 61 literary paragraph blocks without retranslating or dropping content',()=>{
  const entries=Array.from({length:55},(_,id)=>({id,title:id===0,text:id===0?'第1章 测试':'测试内容。'}));
  const group={entries,source:entries.map(x=>x.text).join('\n\n')};
  const translated=entries.map(({id})=>id===0?'Chương 1: Thử nghiệm':id<=6?'Hắn bước đi.\n\nRồi dừng lại.':'Đoạn văn '+id+'.');
  const plain=translated.join('\n\n');
  assert.equal(plain.split('\n\n').length,61);
  assert.throws(()=>f.aiInspectTranslation(plain,group,'STOP','plain-prose'),/61\/55/);
  const marked=translated.map((x,id)=>'[P'+String(id).padStart(4,'0')+'] '+x).join('\n\n');
  const checked=f.aiInspectTranslation(marked,group,'STOP',false,true);
  assert.equal(checked.invalid.length,0);
  assert.equal(checked.accepted.length,55);
  assert.equal(checked.drafts.length,55);
  const assembled=f.aiAssemble([group],[checked.accepted]);
  assert.equal(assembled.title,'Chương 1: Thử nghiệm');
  assert.equal(assembled.body,translated.slice(1).join('\n\n'));
  assert.equal(assembled.body.split('\n\n').length,60);
  assert.doesNotMatch(assembled.body,/\[P\d+\]/);
  const missing=f.aiInspectTranslation(marked.replace(/\[P0007\] Đoạn văn 7\.\n\n/u,''),group,'STOP',false,true);
  assert.equal(missing.accepted.length,54);
  assert.equal(missing.invalid[0].id,7);
  assert.throws(()=>f.aiInspectTranslation(marked.replace('[P0007]','[P0006]'),group,'STOP',false,true));
  assert.throws(()=>f.aiInspectTranslation(marked.replace('[P0007]','[P0999]'),group,'STOP',false,true));
});

test('Quality ID transport retains drafts for short Han-only repair, preserving the rest of the chapter',()=>{
  const group={entries:[{id:0,title:true,text:'第1章 测试'},{id:1,text:'猫人走向AB-12。'},{id:2,text:'他回来了。'}]};
  group.source=group.entries.map(e=>e.text).join('\n\n');
  const checked=f.aiInspectTranslation('[P0000] Chương 1: Thử nghiệm\n\n[P0001] Người lính 猫人 đi tới AB-12.\n\nRồi dừng lại.\n\n[P0002] Hắn đã trở về.',group,'STOP',false,true);
  const plan=f.aiHanRepairPlan(group,checked);
  assert.equal(plan.fragments.length,1);
  assert.equal(plan.fragments[0].source,'猫人');
  const fixed=f.aiApplyHanRepair(plan,'{"translations":[{"id":0,"text":"miêu nhân"}]}',group,'STOP');
  assert.equal(fixed.invalid.length,0);
  assert.equal(f.aiAssemble([group],[fixed.accepted]).body,'Người lính miêu nhân đi tới AB-12.\n\nRồi dừng lại.\n\nHắn đã trở về.');
});

test('Live quality job accepts additional paragraph breaks from its first JSON request',()=>{
  const group={entries:[{id:0,title:true,text:'第1章 测试'},{id:1,text:'他向前走。'},{id:2,text:'他回来了。'}]};
  group.source=group.entries.map(e=>e.text).join('\n\n');
  const {h,job,context,receive,posts,book}=capacityHarness();
  Object.assign(job,{index:1,prose:true,prefetch:false,parts:[group],partNo:0,results:[null],repair:null,repairAttempts:0,plainChapter:false,markedQuality:true,qualityJSON:true,requestKind:'Dịch chất lượng (JSON)'});
  job.prefs.translationSpeed='quality';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair,aiPromptFor:(j,n)=>f.aiPromptFor(j,n),aiHanRepairPlan:f.aiHanRepairPlan});
  let completed;context.aiComplete=()=>{completed=f.aiAssemble(job.parts,job.results);h.set(null);};
  receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:JSON.stringify({translations:[{id:0,text:'Chương 1: Thử nghiệm'},{id:1,text:'Hắn bước tới.\n\nRồi dừng lại.'},{id:2,text:'Hắn trở về.'}]}),tokens:900,inputTokens:600,outputTokens:300,apiCalls:1,usageReports:1});
  assert.equal(h.job(),null);
  assert.equal(posts.length,0);
  assert.equal(job.metrics.calls,1);
  assert.equal(job.metrics.tokens,900);
  assert.equal(completed.body,'Hắn bước tới.\n\nRồi dừng lại.\n\nHắn trở về.');
  assert.equal(job.trace[0].note,'Đã xác nhận đủ và hợp lệ.');
});


test('Title-only repair keeps dictionary and nearby context without resending literary prompts',()=>{
  const group={entries:[{id:0,title:true,text:'第1章 珈蓝末世'},{id:1,text:'他回来了。'}]};
  group.source=group.entries.map(e=>e.text).join('\n\n');
  const raw=JSON.stringify({translations:[{id:0,text:'Chương 1: 珈蓝末世'},{id:1,text:'Hắn đã trở về.'}]});
  const checked=f.aiInspectTranslation(raw,group,'STOP',true,true);
  const repair=f.aiPlanRepair(group,checked);
  assert.equal(repair.accepted.length,1);
  const book={aiPrompt:'LONG_BOOK_SENTINEL '.repeat(400),aiDictionary:'珈蓝=Già Lam\n末世=Tận thế\n无关=Không liên quan'};
  const prefs={translationSystem:'LONG_SYSTEM_SENTINEL '.repeat(400),translationStyle:'LONG_STYLE_SENTINEL '.repeat(400),translationSpeed:'quality'};
  const job={parts:[group],book,prefs,index:0,prose:true,repair,repairAttempts:1};
  const p=f.aiPromptFor(job,0);
  assert.equal(p.titleRepair,true);assert.equal(p.plainRepair,true);
  assert.ok(p.system.length<900);
  assert.match(p.system,/珈蓝 = Già Lam/);
  assert.match(p.system,/Giữ đúng số chương 1/);
  assert.doesNotMatch(p.system,/LONG_(?:BOOK|SYSTEM|STYLE)_SENTINEL|无关/);
  assert.match(p.prompt,/Hắn đã trở về/);
  assert.match(p.prompt,/第1章 珈蓝末世/);
  const fixed=f.aiDecodeTranslation('Chương 1: Tận thế Già Lam',repair.group,'STOP','plain-repair');
  const merged=f.aiMergeRepair(group,repair.accepted,fixed);
  assert.equal(f.aiAssemble([group],[merged]).title,'Chương 1: Tận thế Già Lam');
  assert.equal(f.aiAssemble([group],[merged]).body,'Hắn đã trở về.');
});

test('Live quality JSON request uses one compact title repair and keeps the valid body',()=>{
  const group={entries:[{id:0,title:true,text:'第1章 珈蓝末世'},{id:1,text:'他回来了。'}]};
  group.source=group.entries.map(e=>e.text).join('\n\n');
  const {h,job,context,receive,posts}=capacityHarness();
  Object.assign(job,{index:1,prose:true,prefetch:false,parts:[group],partNo:0,results:[null],repair:null,repairAttempts:0,plainChapter:false,markedQuality:true,qualityJSON:true,requestKind:'Dịch chất lượng (JSON)'});
  job.prefs.translationSpeed='quality';
  job.book.aiPrompt='LONG_BOOK_SENTINEL '.repeat(400);job.book.aiDictionary='珈蓝=Già Lam';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair,aiPromptFor:(j,n)=>f.aiPromptFor(j,n),aiHanRepairPlan:f.aiHanRepairPlan});
  let completed;context.aiComplete=()=>{completed=f.aiAssemble(job.parts,job.results);h.set(null);};
  receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:JSON.stringify({translations:[{id:0,text:'Chương 1: 珈蓝末世'},{id:1,text:'Hắn đã trở về.'}]}),tokens:900,inputTokens:600,outputTokens:300,apiCalls:1,usageReports:1});
  assert.equal(posts.length,1);assert.equal(posts[0].structured,false);assert.equal(posts[0].transport,'full');
  assert.equal(job.requestKind,'Sửa tiêu đề chương');
  assert.ok(posts[0].system.length<900);
  assert.doesNotMatch(posts[0].system,/LONG_BOOK_SENTINEL/);
  assert.match(posts[0].system,/Già Lam/);
  receive({action:'translated',requestId:posts[0].requestId,finishReason:'STOP',text:'Chương 1: Tận thế Già Lam',tokens:220,inputTokens:210,outputTokens:10,apiCalls:1,usageReports:1});
  assert.equal(h.job(),null);assert.equal(posts.length,1);assert.equal(job.metrics.calls,2);assert.equal(job.metrics.tokens,1120);
  assert.equal(completed.title,'Chương 1: Tận thế Già Lam');assert.equal(completed.body,'Hắn đã trở về.');
});


test('Five explicit reasoning choices preserve all literary rules and the JSON protocol',()=>{
  const parts=f.aiBuildTranslationParts(data),book={aiPrompt:'KEEP_BOOK',aiDictionary:'秦铮=Tần Tranh'};
  const prefs={translationSystem:'KEEP_SYSTEM',translationStyle:'KEEP_STYLE'};
  let standard;
  for(const level of ['minimal','low','medium','high','default']){
    assert.equal(f.aiThinkingLevel(level,'gemini-3.5-flash-lite'),level);
    assert.equal(f.aiThinkingLevel(level,'gemini-3.6-flash'),level);
    assert.match(html,new RegExp('<option value="'+level+'"'));
    const p=f.aiPromptFor({parts,book,prefs:{...prefs,translationSpeed:level},index:0,prose:true},0);
    assert.equal(p.qualityJSON,true);assert.ok(!p.plainChapter);
    assert.match(p.system,/KEEP_BOOK/);assert.match(p.system,/KEEP_STYLE/);assert.match(p.system,/Tần Tranh/);
    if(standard){assert.equal(p.system,standard.system);assert.equal(p.prompt,standard.prompt);}
    standard=p;
  }
  assert.equal(f.aiThinkingLevel('quality','gemini-3.6-flash'),'default');
  assert.equal(f.aiThinkingLevel('fast','gemini-3.6-flash'),'low');
  assert.equal(f.aiThinkingLevel('minimal','gemini-3.8-flash'),'low');
  assert.equal(f.aiThinkingLevel('medium','gemini-3-pro-preview'),'low');
  assert.doesNotMatch(html,/id="epubAIBaseline"/);
  assert.match(native,/if selectedThinkingLevel != "default"/);
  assert.match(native,/"minimal": 0, "low": 1024, "medium": 4096, "high": 8192/);
});

test('Explicit thinking choice saves without changing book-specific settings',()=>{
  const {h,prefs,book,fields}=settingsHarness();
  const original=JSON.stringify(book);
  assert.equal(fields.epubAITranslationSpeed.value,'default');
  fields.epubAITranslationSpeed.value='high';h.aiConfigChanged();
  assert.equal(fields.epubAISave.disabled,false);
  assert.equal(prefs.translationSpeed,'quality');
  h.aiFlushConfig();
  assert.equal(prefs.translationSpeed,'high');
  assert.equal(JSON.stringify(book),original);
  assert.equal(fields.epubAISave.disabled,true);
});

test('Native request carries selected reasoning and structured output for normal translation',()=>{
  for(const level of ['minimal','low','medium','high','default']){
    const {h,job,posts,context,clock}=capacityHarness();
    job.prefs.translationSpeed=level;job.prefs.translationSystem='KEEP_SYSTEM';
    job.book.aiPrompt='KEEP_BOOK';job.book.aiDictionary='秦铮=Tần Tranh';
    job.parts=f.aiBuildTranslationParts(data);job.partNo=0;job.results=job.parts.map(()=>null);job.repair=null;job.prose=true;
    context.aiPromptFor=f.aiPromptFor;
    assert.equal(h.aiQueueCapacityRetry(job,{errorCode:503,retryAt:73}),true);
    clock.now=73250;h.aiProgress();
    assert.equal(posts.length,1);assert.equal(posts[0].thinkingLevel,level);
    assert.equal(posts[0].structured,true);assert.match(posts[0].system,/KEEP_BOOK/);
    assert.match(posts[0].system,/Tần Tranh/);
  }
});


test('Gemini credential selection and reasoning selection have independent Swift names',()=>{
  const start=native.indexOf('guard let selected = geminiSelected(pool)');
  const end=native.indexOf('var selectionBaseline = selected.id',start);
  assert.ok(start>=0&&end>start);
  const scope=native.slice(start,end);
  assert.doesNotMatch(scope,/\bvar selected\s*=/);
  assert.match(scope,/\bvar selectedThinkingLevel\s*=\s*\(packet\["thinkingLevel"\]/);
  assert.match(scope,/budgets\[selectedThinkingLevel\]/);
  assert.match(scope,/"thinkingLevel": selectedThinkingLevel\.uppercased\(\)/);
});


test('Dialogue formatting applies even to unpunctuated sources and saved custom prompts',()=>{
  const parts=f.aiBuildTranslationParts({index:6,chapter:'第7章 意外收获',body:'你先等我准备好。\n\n我会全程录制，后面是长达5秒钟的沉默。'});
  const book={aiPrompt:'Giữ nguyên tên nhân vật.',aiDictionary:'录制=ghi hình'};
  const prefs={translationSystem:'Dịch tự nhiên.',translationStyle:'Văn phong hiện đại.',translationSpeed:'low'};
  const job={parts,book,prefs,index:6,prose:true};
  for(const p of [f.aiPromptFor(job,0),f.aiPromptFor({...job,prefs:{...prefs,translationSpeed:'fast'}},0),f.aiPromptFor({...job,baseline:true},0)]){
    assert.match(p.system,/QUY TẮC LỜI THOẠI BẮT BUỘC/);
    assert.match(p.system,/mất ngoặc kép do chép âm/);
    assert.match(p.system,/kênh chat/);
    assert.match(p.system,/tách phần trần thuật ra ngoài/);
  }
  const group=parts[0],checked=f.aiInspectTranslation(JSON.stringify({translations:[{id:0,text:'Chương 7: Thu hoạch bất ngờ'},{id:1,text:'“Đợi tôi chuẩn bị xong đã.”'}]}),group,'STOP',true);
  const repair=f.aiPlanRepair(group,checked),prompt=f.aiPromptFor({...job,repair,repairAttempts:1},0);
  assert.equal(prompt.plainRepair,true);
  assert.match(prompt.system,/QUY TẮC LỜI THOẠI BẮT BUỘC/);
  assert.equal(book.aiPrompt,'Giữ nguyên tên nhân vật.');
});

test('Local dialogue fallback preserves narration, dashes and existing quotes; repairs missing mixed speech marks',()=>{
  const group={entries:[
    {id:0,title:true,text:'第7章 意外收获'},
    {id:1,text:'“开始！”'},
    {id:2,text:'“等一下！”'},
    {id:3,text:'“好了。”'},
    {id:4,text:'他停了下来。'},
    {id:5,text:'他问道：“准备好了吗？”随后众人沉默。'},
    {id:6,text:'“走吧！”他说。'},
    {id:7,text:'他打开了“设置”。'},
    {id:8,text:'“好！”“走！”'},
    {id:9,text:'我会全程录制，后面是长达5秒钟的沉默。'}
  ]};
  group.source=group.entries.map(e=>e.text).join('\n\n');
  const output=['Chương 7: Thu hoạch bất ngờ','Bắt đầu!','— Đợi một chút!','“Được rồi.','Hắn dừng lại.','Hắn hỏi: Chuẩn bị xong chưa? Sau đó mọi người im lặng.','“Đi thôi!” hắn nói.','Hắn mở cài đặt.','“Được!”\n“Đi!”','“Tôi sẽ ghi hình toàn bộ.”\nSau đó là năm giây im lặng.'];
  const checked=f.aiInspectTranslation(JSON.stringify({translations:output.map((text,id)=>({id,text}))}),group,'STOP',true);
  assert.equal(checked.invalid.length,1);
  assert.equal(checked.invalid[0].id,5);assert.match(checked.invalid[0].reason,/lời thoại/);
  const by=new Map(checked.accepted.map(e=>[e.id,e.text]));
  assert.equal(by.get(1),'“Bắt đầu!”');assert.equal(by.get(2),output[2]);
  assert.equal(by.get(3),'“Được rồi.”');assert.equal(by.get(4),output[4]);
  for(const id of [6,7,8,9])assert.equal(by.get(id),output[id]);
  const repair=f.aiPlanRepair(group,checked);
  const fixed=f.aiDecodeTranslation('Hắn hỏi: “Chuẩn bị xong chưa?” Sau đó mọi người im lặng.',repair.group,'STOP','plain-repair');
  const merged=f.aiMergeRepair(group,repair.accepted,fixed);
  assert.equal(merged.length,group.entries.length);
  assert.equal(merged[5].text,'Hắn hỏi: “Chuẩn bị xong chưa?” Sau đó mọi người im lặng.');
});


test('Unmarked chat is reviewed in context and only quotation punctuation is added',()=>{
  const e=[{id:0,title:true,text:'第7章 意外收获'},{id:1,text:'陆明看着聊天信息。'},{id:2,text:'也不要太过消极。'},{id:3,text:'切，说的头头是道。'},{id:4,text:'我会全程录制，后面是长达5秒钟的沉默。'},{id:5,text:'显然，众人都被陈海的话语触动。'},{id:6,text:'“好！”'}];
  const values=['Chương 7: Thu hoạch bất ngờ','Lục Minh đọc tin nhắn.','Đừng quá bi quan.','Chậc, nói thì hay lắm.','Tôi sẽ ghi hình toàn bộ. Sau đó là năm giây im lặng.','Mọi người đều xúc động trước lời nói của Trần Hải.','“Được!”'];
  const accepted=e.map((v,i)=>({...v,text:values[i]})),group={entries:e,source:e.map(x=>x.text).join('\n\n')};
  const plan=f.aiDialogueReviewPlan(group,accepted);
  assert.ok(plan.ids.includes(2)&&plan.ids.includes(3)&&plan.ids.includes(4));
  assert.ok(!plan.ids.includes(0)&&!plan.ids.includes(6));
  const prompt=f.aiPromptFor({dialogueReview:plan},0);
  assert.match(prompt.system,/CHỈ gồm các mục/);
  const changed=f.aiApplyDialogueReview(plan,accepted,JSON.stringify({translations:[
    {id:2,text:'“Đừng quá bi quan.”'},{id:3,text:'“Chậc, nói thì hay lắm.”'},
    {id:4,text:'“Tôi sẽ ghi hình toàn bộ.”\nSau đó là năm giây im lặng.'}
  ]}),'STOP');
  assert.equal(changed.changed,3);assert.equal(changed.rejected,0);
  assert.equal(changed.items[4].text,'“Tôi sẽ ghi hình toàn bộ.”\nSau đó là năm giây im lặng.');
  assert.equal(changed.items[5].text,values[5]);assert.equal(accepted[4].text,values[4]);
  const bad=f.aiApplyDialogueReview(plan,accepted,JSON.stringify({translations:[{id:2,text:'“Đừng buồn.”'},{id:3,text:'“Chậc, nói thì hay lắm.'},{id:4,text:'“Tôi sẽ ghi hình toàn bộ. Sau đó là 5 giây im lặng.”'}]}),'STOP');
  assert.equal(bad.changed,0);assert.equal(bad.rejected,3);
  assert.throws(()=>f.aiApplyDialogueReview(plan,accepted,JSON.stringify({translations:[{id:0,text:'“Chương 7”'}]}),'STOP'));
  assert.equal(f.aiApplyDialogueReview(plan,accepted,'{"translations":[]}','STOP').changed,0);
  assert.equal(f.aiDialogueReviewPlan({entries:[{id:0,title:true,text:'第1章'},{id:1,text:'他走进房间。'}]},[{id:0,text:'Chương 1'},{id:1,text:'Hắn bước vào phòng.'}]),null);
});

function hanCheckpointFixture(){
  const entries=Array.from({length:79},(_,id)=>({id,title:id===0,text:id===0?'第5章 试验':id===13?'林恩看着门外的猫人。':'其他段落'+id+'。'}));
  const group={entries,source:entries.map(e=>e.text).join('\n\n')};
  const output=entries.map(e=>({id:e.id,text:e.id===0?'Chương 5: Thử nghiệm':e.id===13?'Lâm Ân nhìn 猫人 ngoài cửa.':'Đoạn dịch '+e.id+'.'}));
  const checked=f.aiInspectTranslation(JSON.stringify({translations:output}),group,'STOP',true);
  return {group,output,plan:f.aiPlanRepair(group,checked)};
}

test('A resumed Han-only failure switches to one fragment request and preserves 78 accepted paragraphs',()=>{
  const {group,output,plan}=hanCheckpointFixture(),{h,job,context,receive,posts,book}=capacityHarness();
  Object.assign(job,{index:1,prose:true,parts:[group],partNo:0,results:[null],repair:plan,repairResumed:true,repairAttempts:1,plainRepair:true,prefetch:false});
  Object.assign(job.prefs,{translationTransport:'full',translationSpeed:'default'});
  book.aiDictionary='林恩=Lâm Ân\n猫人=miêu nhân';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair,aiHanRepairPlan:f.aiHanRepairPlan,aiApplyHanRepair:f.aiApplyHanRepair,aiPromptFor:(j,n)=>f.aiPromptFor(j,n)});
  let completed;context.aiComplete=()=>{completed=job.results[0];h.set(null);};
  receive({action:'translated',requestId:job.requestId,finishReason:'STOP',text:output[13].text,apiCalls:1,tokens:300});
  assert.equal(posts.length,1);assert.equal(posts[0].fragment,true);assert.equal(posts[0].transport,'full');
  assert.equal(JSON.parse(posts[0].prompt)[0].source,'猫人');
  assert.equal(book.epubAIWork.partial.accepted.length,78);
  assert.equal(book.epubAIWork.partial.drafts.length,1);assert.equal(book.epubAIWork.partial.drafts[0].id,13);
  const id=posts[0].requestId;
  receive({action:'translated',requestId:id,finishReason:'STOP',text:'{"translations":[{"id":0,"text":"miêu nhân"}]}',apiCalls:1,tokens:100});
  assert.equal(h.job(),null);assert.equal(posts.length,1);assert.equal(completed.length,79);
  assert.equal(completed.find(e=>e.id===13).text,'Lâm Ân nhìn miêu nhân ngoài cửa.');
  for(const e of completed.filter(e=>e.id!==13))assert.equal(e.text,output[e.id].text);
  // A duplicated native reply after completion never sends or counts a request.
  receive({action:'translated',requestId:id,finishReason:'STOP',text:'{"translations":[]}',apiCalls:1,tokens:100});
  assert.equal(job.metrics.calls,2);assert.equal(posts.length,1);
});

function installHanFixture(harness,group,repair){
  const {h,job,context,book}=harness;
  Object.assign(job,{index:1,prose:true,parts:[group],partNo:0,results:[null],repair,repairResumed:true,repairAttempts:1,plainRepair:false,prefetch:false});
  Object.assign(job.prefs,{translationTransport:'full',translationSpeed:'default'});
  book.aiDictionary='林恩=Lâm Ân\n猫人=miêu nhân';
  Object.assign(context,{aiInspectTranslation:f.aiInspectTranslation,aiPlanRepair:f.aiPlanRepair,aiMergeRepair:f.aiMergeRepair,aiHanRepairPlan:f.aiHanRepairPlan,aiApplyHanRepair:f.aiApplyHanRepair,aiPromptFor:(j,n)=>f.aiPromptFor(j,n)});
  return h;
}

test('A serialized checkpoint retains only failed drafts and resumes with a small contextual fragment request',()=>{
  const {group,output}=hanCheckpointFixture();
  const checked=f.aiInspectTranslation(JSON.stringify({translations:output}),group,'STOP',true,true);
  const plan=f.aiPlanRepair(group,checked);
  assert.equal(plan.drafts.length,1);assert.equal(plan.drafts[0].id,13);
  const checkpoint=JSON.parse(JSON.stringify({index:1,signature:'same',results:[null],partial:{partNo:0,accepted:plan.accepted,invalid:plan.invalid,drafts:plan.drafts}}));
  const restored=f.aiRestoreWork([group],checkpoint,1,'same');
  assert.equal(restored.repair.accepted.length,78);assert.equal(restored.repair.drafts.length,1);
  const a=capacityHarness();installHanFixture(a,group,restored.repair);a.h.send();
  assert.equal(a.posts.length,1);assert.equal(a.posts[0].fragment,true);
  const request=JSON.parse(a.posts[0].prompt);
  assert.equal(request.length,1);assert.equal(request[0].source,'猫人');
  assert.equal(request[0].originalContext,group.entries[13].text);
  assert.match(a.posts[0].system,/猫人 = miêu nhân/);
  assert.doesNotMatch(a.posts[0].prompt,/其他段落|Chương 5/);
  assert.equal(a.book.epubEdits,undefined);
  // Checkpoint corruption cannot turn duplicate/foreign draft IDs into results.
  checkpoint.partial.drafts.push({...plan.drafts[0]},{id:999,text:'Chữ lạ 猫人.'});
  const corrupt=f.aiRestoreWork([group],checkpoint,1,'same');
  assert.equal(corrupt.repair.accepted.length,78);assert.equal(corrupt.repair.drafts,undefined);
});

test('Invalid fragment output or a token limit allows bounded paragraph fallback and never discards accepted text',()=>{
  for(const fail of ['malformed','MAX_TOKENS']){
    const {group,output}=hanCheckpointFixture();
    const plan=f.aiPlanRepair(group,f.aiInspectTranslation(JSON.stringify({translations:output}),group,'STOP',true,true));
    const a=capacityHarness();installHanFixture(a,group,plan);a.h.send();
    const id=a.posts[0].requestId;
    a.receive({action:'translated',requestId:id,finishReason:fail==='MAX_TOKENS'?'MAX_TOKENS':'STOP',...(fail==='MAX_TOKENS'?{error:'Token limit'}:{}),text:'broken',apiCalls:1});
    assert.equal(a.posts.length,2);assert.equal(a.posts[1].fragment,false);
    a.receive({action:'translated',requestId:a.posts[1].requestId,finishReason:'STOP',text:output[13].text,apiCalls:1});
    assert.equal(a.posts.length,3);assert.equal(a.posts[2].fragment,false);
    a.receive({action:'translated',requestId:a.posts[2].requestId,finishReason:'STOP',text:output[13].text,apiCalls:1});
    assert.equal(a.h.job(),null);assert.equal(a.posts.length,3);
    assert.equal(a.posts.filter(p=>p.fragment).length,1);
    assert.equal(a.book.epubAIWork.partial.accepted.length,78);
    assert.equal(a.book.epubAIWork.partial.drafts[0].text,output[13].text);
    assert.equal(a.book.epubEdits,undefined);
  }
});

test('Partial fragment progress survives restart without resetting the paragraph retry budget',()=>{
  const {group,output}=hanCheckpointFixture();
  group.entries[13].text='林恩看着猫人，猫人回来了。';
  group.source=group.entries.map(e=>e.text).join('\n\n');
  output[13].text='Lâm Ân nhìn 猫人, 猫人 đã trở về.';
  const plan=f.aiPlanRepair(group,f.aiInspectTranslation(JSON.stringify({translations:output}),group,'STOP',true,true));
  const a=capacityHarness();installHanFixture(a,group,plan);a.job.repairAttempts=2;a.h.send();
  a.receive({action:'translated',requestId:a.posts[0].requestId,finishReason:'STOP',text:'{"translations":[{"id":0,"text":"miêu nhân"}]}',apiCalls:1});
  assert.equal(a.job.repairAttempts,2);assert.equal(a.posts.length,2);assert.equal(a.posts[1].fragment,false);
  const partial=a.book.epubAIWork.partial;
  assert.equal(partial.drafts[0].text,'Lâm Ân nhìn miêu nhân, 猫人 đã trở về.');
  const restored=f.aiRestoreWork([group],JSON.parse(JSON.stringify(a.book.epubAIWork)),1,a.job.signature);
  const b=capacityHarness();installHanFixture(b,group,restored.repair);b.h.send();
  assert.equal(b.posts[0].fragment,true);assert.equal(JSON.parse(b.posts[0].prompt).length,1);
  let result;b.context.aiComplete=()=>{result=b.job.results[0];b.h.set(null);};
  b.receive({action:'translated',requestId:b.posts[0].requestId,finishReason:'STOP',text:'{"translations":[{"id":0,"text":"người mèo"}]}',apiCalls:1});
  assert.equal(b.h.job(),null);assert.equal(b.posts.length,1);
  assert.equal(result.find(e=>e.id===13).text,'Lâm Ân nhìn miêu nhân, người mèo đã trở về.');
  for(const e of result.filter(e=>e.id!==13))assert.equal(e.text,output[e.id].text);
});

test('A stopped repair exposes the failed source and draft locally without resending accepted paragraphs',()=>{
  const {group,output}=hanCheckpointFixture();
  const checked=f.aiInspectTranslation(JSON.stringify({translations:output}),group,'STOP',true,true);
  const a=capacityHarness();installHanFixture(a,group,f.aiPlanRepair(group,checked));a.h.send();
  a.receive({action:'translated',requestId:a.posts[0].requestId,finishReason:'STOP',text:'invalid fragment JSON',apiCalls:1});
  a.receive({action:'translated',requestId:a.posts[1].requestId,finishReason:'STOP',text:output[13].text,apiCalls:1});
  a.receive({action:'translated',requestId:a.posts[2].requestId,finishReason:'STOP',text:output[13].text,apiCalls:1});
  assert.equal(a.h.job(),null);
  const saved=JSON.parse(JSON.stringify(a.book.epubAIWork));
  assert.equal(saved.partial.sources.length,1);assert.equal(saved.partial.sources[0].text,group.entries[13].text);
  const before=JSON.stringify({book:a.book,job:a.job,prefs:a.prefs}),calls=a.posts.length;
  a.h.aiRenderFailure(a.book,1);
  assert.equal(a.posts.length,calls);assert.equal(a.elements.epubAIFailureBox.hidden,false);
  const text=a.elements.epubAIFailureText.value;
  assert.match(text,/Đoạn 13/);assert.match(text,/猫 U\+732B/);assert.match(text,/人 U\+4EBA/);
  assert.match(text,/林恩看着门外的猫人/);assert.match(text,/Lâm Ân nhìn 猫人 ngoài cửa/);
  assert.doesNotMatch(text,/Đoạn dịch 12|其他段落12|same system|same remaining part/);
  assert.equal(JSON.stringify({book:a.book,job:a.job,prefs:a.prefs}),before);
  a.h.aiCopyFailure();
  assert.equal(a.posts.length,calls+1);assert.equal(a.posts.at(-1).action,'copyFailureReport');
  assert.equal(a.posts.at(-1).text,text);
  const requestId=a.posts.at(-1).requestId;
  a.receive({action:'copiedFailureReport',requestId:'old',ok:true});
  assert.equal(a.elements.epubAIFailureFeedback.textContent,'');
  a.receive({action:'copiedFailureReport',requestId,ok:true});
  assert.match(a.elements.epubAIFailureFeedback.textContent,/Đã sao chép/);
  delete a.book.epubAIWork;a.h.aiRenderFailure(a.book,1);
  assert.equal(a.elements.epubAIFailureBox.hidden,true);assert.equal(a.elements.epubAIFailureText.value,'');
  a.h.aiCopyFailure();assert.equal(a.posts.length,calls+1);
});

test('Build335 checkpoints can show their saved Han draft without source retrieval or another API call',()=>{
  const work={index:1,partial:{accepted:[{id:1,text:'ACCEPTED_PRIVATE'}],invalid:[{id:13,reason:'Đoạn 13 còn chữ Hán.',han:'猫人'}],drafts:[{id:13,text:'Hắn nhìn 猫人.'}]},trace:[{kind:'Sửa cụm chữ Hán',note:'Chưa đạt.'}],system:'PRIVATE_PROMPT',apiKey:'PRIVATE_KEY'};
  const original=JSON.stringify(work),text=f.aiFailureReport(work,1);
  assert.match(text,/Hắn nhìn 猫人/);assert.match(text,/Checkpoint cũ chưa kèm nguồn/);
  assert.match(text,/Lượt cuối: Sửa cụm chữ Hán/);
  assert.doesNotMatch(text,/ACCEPTED_PRIVATE|PRIVATE_PROMPT|PRIVATE_KEY/);
  assert.equal(f.aiFailureReport(work,2),'');assert.equal(JSON.stringify(work),original);
  assert.match(f.aiFailureReport(work,1,[{id:13,text:'原文猫人'}]),/原文猫人/);
  const a=capacityHarness(),{group}=hanCheckpointFixture();
  a.book.epubAIWork=work;a.book.epubChapters=[{}, {id:'cached',title:group.entries[0].text}];
  a.book.fanqieOriginals={cached:group.source};
  Object.assign(a.context,{aiBuildTranslationParts:f.aiBuildTranslationParts,fanqiePlainText:x=>x});
  a.h.aiRenderFailure(a.book,1);
  assert.equal(a.posts.length,0);assert.match(a.elements.epubAIFailureText.value,/林恩看着门外的猫人/);
  assert.match(html,/epubAIFailureText[^>]*readonly/);
  assert.match(native,/case "copyFailureReport":[\s\S]*?text\.utf16\.count <= 30000[\s\S]*?UIPasteboard\.general\.string = text/);
});

test('Local failure reports bound size and reject ambiguous drafts, with Han Unicode outside the BMP',()=>{
  const work={index:0,partial:{invalid:Array.from({length:30},(_,id)=>({id,reason:'còn chữ Hán',han:'𠀀'})),drafts:[{id:0,text:'Hắn nhìn 𠀀.'},{id:1,text:'ambiguous A'},{id:1,text:'ambiguous B'}],sources:[{id:0,text:'𠀀'.repeat(40000)}]}};
  const report=f.aiFailureReport(work,0);
  assert.ok(report.length<=30000);assert.match(report,/U\+20000/);
  assert.doesNotMatch(report,/ambiguous A|ambiguous B|Đoạn 8 ·/);
});

const actualChapter11Source='“哟，咱们的华尔街精英终于补完课上线了？”【路过的纯爱战神】吹了个口哨，停下脚步转头看去。';
const actualChapter11Translation=[
  '“Ồ, tinh anh Phố Wall của chúng ta cuối cùng cũng học bù xong để vào game rồi à?”',
  '【Chiến Thần Thuần Ái Đi Ngang Qua】 huýt sáo, dừng bước rồi ngoảnh đầu nhìn lại.'
];
function echoCheckpointFixture(){
  const {group,output}=hanCheckpointFixture();
  group.entries[0].text='第11章 走出教堂安全区！';output[0].text='Chương 11: Rời khỏi vùng an toàn của nhà thờ!';
  group.entries[13].text=actualChapter11Source;output[13].text=actualChapter11Source;
  group.source=group.entries.map(e=>e.text).join('\n\n');
  const checked=f.aiInspectTranslation(JSON.stringify({translations:output}),group,'STOP',true,true);
  return {group,output,plan:f.aiPlanRepair(group,checked)};
}

test('Actual chapter11 source echo resumes through a short sentence JSON request and merges ID13 with 78 accepted paragraphs',()=>{
  const {group,output,plan}=echoCheckpointFixture();
  assert.equal(f.aiHanRepairPlan(group,{invalid:plan.invalid,drafts:[...plan.accepted,...plan.drafts]}),null);
  const work={index:1,signature:'same',results:[null],partial:{partNo:0,accepted:plan.accepted,invalid:plan.invalid,drafts:plan.drafts}};
  const restored=f.aiRestoreWork([group],JSON.parse(JSON.stringify(work)),1,'same');
  const a=capacityHarness();installHanFixture(a,group,restored.repair);
  a.book.aiDictionary='华尔街=Phố Wall\n路过的纯爱战神=Chiến Thần Thuần Ái Đi Ngang Qua\n其他=UNRELATED_TERM';
  a.book.aiPrompt='Giữ biệt danh nhất quán.\n\n@KHI 不匹配\nUNRELATED_RULE\n@HET';
  a.job.prefs.translationStyle='Khẩu ngữ tự nhiên, giữ đúng người nói.';
  a.job.prefs.translationSystem='SAVED_SYSTEM_SENTINEL';
  const before=JSON.stringify({prefs:a.job.prefs,prompt:a.book.aiPrompt,dict:a.book.aiDictionary});
  let result;a.context.aiComplete=()=>{result=a.job.results[0];a.h.set(null);};
  a.h.send();
  assert.equal(a.posts.length,1);const request=a.posts[0],payload=JSON.parse(request.prompt);
  assert.equal(request.structured,true);assert.equal(request.fragment,false);assert.equal(request.transport,'full');
  assert.equal(request.model,'gemini-3.5-flash-lite');assert.equal(request.thinkingLevel,'default');
  assert.equal(payload.context,actualChapter11Source);assert.equal(payload.segments.length,2);
  assert.equal(payload.segments[0].source,'“哟，咱们的华尔街精英终于补完课上线了？”');
  assert.equal(payload.segments[1].source,'【路过的纯爱战神】吹了个口哨，停下脚步转头看去。');
  assert.match(request.system,/华尔街 = Phố Wall/);assert.match(request.system,/Giữ biệt danh nhất quán/);
  assert.match(request.system,/Khẩu ngữ tự nhiên/);assert.match(request.system,/越南语/);
  assert.doesNotMatch(request.system,/UNRELATED_TERM|UNRELATED_RULE/);
  assert.doesNotMatch(request.prompt,/Đoạn dịch 12|其他段落12/);
  const response={action:'translated',requestId:request.requestId,finishReason:'STOP',apiCalls:1,tokens:100,text:JSON.stringify({translations:actualChapter11Translation.map((text,id)=>({id,text}))})};
  a.receive(response);
  assert.equal(a.h.job(),null);assert.equal(a.posts.length,1);assert.equal(result.length,79);
  assert.equal(result[13].text,actualChapter11Translation.join(' '));
  for(const e of result.filter(e=>e.id!==13))assert.equal(e.text,output[e.id].text);
  assert.equal(JSON.stringify({prefs:a.job.prefs,prompt:a.book.aiPrompt,dict:a.book.aiDictionary}),before);
  a.receive(response);assert.equal(a.posts.length,1);assert.equal(a.job.metrics.calls,1);
});

test('Source echo recovery does not loop when JSON is malformed, still Chinese, or exceeds token limit',()=>{
  for(const kind of ['malformed','chinese','MAX_TOKENS']){
    const {group,plan}=echoCheckpointFixture(),a=capacityHarness();installHanFixture(a,group,plan);a.h.send();
    const first={action:'translated',requestId:a.posts[0].requestId,finishReason:'STOP',apiCalls:1,tokens:30};
    if(kind==='MAX_TOKENS')Object.assign(first,{error:'Too long',finishReason:'MAX_TOKENS'});
    else first.text=kind==='malformed'?'bad JSON':JSON.stringify({translations:a.job.echoRepair.segments.map(e=>({id:e.id,text:e.text}))});
    a.receive(first);
    assert.equal(a.posts.length,2);assert.equal(a.job.echoRepair,null);assert.equal(a.job.echoRepairAttempted,true);
    assert.match(a.job.requestKind,/Dịch bổ sung/);
    a.receive({action:'translated',requestId:a.posts[1].requestId,finishReason:'STOP',apiCalls:1,tokens:30,text:actualChapter11Source});
    assert.equal(a.h.job(),null);assert.equal(a.posts.length,2);
    assert.equal(a.book.epubAIWork.partial.accepted.length,78);assert.equal(a.book.epubEdits,undefined);
  }
});

test('A fresh chapter echo is repaired automatically without requiring a manual restart',()=>{
  const {group,output}=echoCheckpointFixture(),a=capacityHarness();installHanFixture(a,group,null);
  Object.assign(a.job,{repairResumed:false,repairAttempts:0,markedQuality:true,qualityJSON:true,plainChapter:false});
  let result;a.context.aiComplete=()=>{result=a.job.results[0];a.h.set(null);};
  a.receive({action:'translated',requestId:a.job.requestId,finishReason:'STOP',apiCalls:1,tokens:100,text:JSON.stringify({translations:output})});
  assert.equal(a.posts.length,1);assert.ok(a.job.echoRepair);assert.equal(a.job.repair.accepted.length,78);
  a.receive({action:'translated',requestId:a.posts[0].requestId,finishReason:'STOP',apiCalls:1,tokens:20,text:JSON.stringify({translations:actualChapter11Translation.map((text,id)=>({id,text}))})});
  assert.equal(a.h.job(),null);assert.equal(result.length,79);assert.equal(a.posts.length,1);
  assert.equal(a.job.metrics.calls,2);assert.equal(result[13].text,actualChapter11Translation.join(' '));
});

test('Sentence recovery preserves codes and rejects missing, reordered or foreign unit IDs and source echoes',()=>{
  const source='“看AB-12，开始！”他转头看去。';
  const group={entries:[{id:13,text:source,title:false}],source};
  const checked={invalid:[{id:13,reason:'còn chữ Hán'}],drafts:[{id:13,text:source}]};
  const plan=f.aiEchoRepairPlan(group,checked);assert.equal(plan.segments.length,2);
  const valid=[{id:0,text:'“Nhìn [[HBC0_0|AB-12]], bắt đầu!”'},{id:1,text:'Hắn ngoảnh đầu nhìn lại.'}];
  const good=f.aiApplyEchoRepair(plan,JSON.stringify({translations:valid}),'STOP');
  assert.equal(good.id,13);assert.match(good.text,/AB-12/);assert.doesNotMatch(good.text,/HBC|\p{Script=Han}/u);
  for(const translations of [valid.slice(0,1),valid.slice().reverse(),[...valid,{id:2,text:'Thêm'}],[valid[0],valid[0]],plan.segments.map(e=>({id:e.id,text:e.text}))]){
    assert.throws(()=>f.aiApplyEchoRepair(plan,JSON.stringify({translations}),'STOP'));
  }
  assert.throws(()=>f.aiApplyEchoRepair(plan,JSON.stringify({translations:[{id:0,text:'“Bắt đầu!”'},valid[1]]}),'STOP'),/mã hiệu/);
  assert.equal(f.aiEchoRepairPlan(group,{...checked,drafts:[...checked.drafts,...checked.drafts]}),null);
  assert.equal(f.aiEchoRepairPlan(group,{...checked,drafts:[{id:13,text:'Hắn nhìn AB-12.'}]}),null);
  assert.ok(f.aiEchoRepairPlan(group,{...checked,drafts:[{id:13,text:f.aiProtectCodes(group.entries[0]).text}]}));
  assert.equal(f.aiEchoRepairPlan(group,{...checked,drafts:[{id:13,text:source.replace('AB-12','[[HBC99_0|AB-12]]')}]}),null);
  assert.equal(f.aiEchoRepairPlan({entries:[{...group.entries[0],title:true}],source},checked),null);
  const nickname='“来啦？”【真的！？路过玩家】停下脚步。';
  const n=f.aiEchoRepairPlan({entries:[{id:13,text:nickname}],source:nickname},{invalid:checked.invalid,drafts:[{id:13,text:nickname}]});
  assert.equal(n.segments.length,2);assert.equal(n.segments[1].text,'【真的！？路过玩家】停下脚步。');
});
