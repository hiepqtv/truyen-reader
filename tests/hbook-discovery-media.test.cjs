'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
function titleApp(stored=[]){
 const sent=[],events=[],timers=new Map(),saved=new Map([['hbook-title-ai-cache-v1',JSON.stringify(stored)]]);let n=0;
 const window={webkit:{messageHandlers:{hbookTitleAI:{postMessage:p=>sent.push(p)}}},dispatchEvent:e=>events.push(e)};
 const c={window,localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},TextDecoder,Uint8Array,atob,CustomEvent:class{constructor(type){this.type=type;}},setTimeout:f=>{timers.set(++n,f);return n;},clearTimeout:i=>timers.delete(i)};
 vm.runInNewContext(read('hbook-title-ai.js'),c);const api=window.HbookTitleAI;
 const receive=p=>api.receive(Buffer.from(JSON.stringify(p)).toString('base64'));
 receive({action:'status',ready:true});return {api,sent,receive,events,timers,saved};
}
test('Title AI batches, de-duplicates and caches without any Gemini call or source mutation',()=>{
 const a=titleApp(),titles=['我在末日升级物资','我在末日升级物资','Tên tiếng Việt'];a.api.translate(titles);
 const p=a.sent.at(-1);assert.equal(p.action,'titles');assert.deepEqual(Array.from(p.entries),[titles[0]]);
 a.api.translate(titles);assert.equal(a.sent.filter(x=>x.action==='titles').length,1);
 a.receive({action:'title',requestId:p.requestId,source:titles[0],text:'Tôi nâng cấp vật tư trong ngày tận thế',neural:1,fallback:0});
 a.receive({action:'titles',requestId:p.requestId});
 assert.equal(a.api.get(titles[0]),'Tôi nâng cấp vật tư trong ngày tận thế');
 a.api.translate(titles);assert.equal(a.sent.filter(x=>x.action==='titles').length,1);assert.equal(titles.length,3);
 assert.doesNotMatch(read('hbook-title-ai.js'),/hbookGemini|fetch\(|epubEdits|aiPrompt/);
 const next=titleApp(JSON.parse(a.saved.get('hbook-title-ai-cache-v1')));assert.equal(next.api.get(titles[0]),a.api.get(titles[0]));
});
test('Cancelled title batches cannot overwrite current titles; unsafe or truncated results fall back',()=>{
 const a=titleApp(),s='寒门枭士天下第一',next='机甲时代我觉醒系统';a.api.translate([s]);const old=a.sent.at(-1);
 a.api.translate([next]);const p=a.sent.at(-1);assert.ok(a.sent.some(x=>x.action==='cancel'&&x.requestId===old.requestId));
 a.receive({action:'title',requestId:old.requestId,source:s,text:'Tên từ trang cũ không được áp dụng',neural:1,fallback:0});assert.equal(a.api.get(s),'');
 for(const text of ['Hàn','Tên còn sót 汉','<script>alert(1)</script>','Tên [N1] chưa khôi phục','H H H H H H H H H H','T học Trảm Thần ở bệnh viện tâm thần'])a.receive({action:'title',requestId:p.requestId,source:next,text,neural:1,fallback:0});
 a.receive({action:'titles',requestId:p.requestId});assert.equal(a.api.get(next),'');
 const numbered='机甲LY2-01我升级了99次';a.api.translate([numbered]);const q=a.sent.at(-1);
 a.receive({action:'title',requestId:q.requestId,source:numbered,text:'Tôi nâng cấp cơ giáp LY2-01 tới 98 lần',neural:1,fallback:0});
 a.receive({action:'titles',requestId:q.requestId});assert.equal(a.api.get(numbered),'');
});
test('Unavailable model uses dictionary immediately and never auto-downloads',()=>{
 const a=titleApp();a.receive({action:'status',ready:false});a.api.translate(['我在末日升级物资']);
 assert.equal(a.sent.filter(x=>x.action==='titles'||x.action==='install').length,0);
 a.api.install();assert.equal(a.sent.at(-1).action,'install');
 const service=read('ios/qt/HbookTitleAIService.swift'),patch=read('ios/patch_title_ai_runtime.rb');
 assert.match(service,/entries\.count <= 24/);assert.match(service,/\$0\.count <= 240/);
 assert.match(service,/message\.frameInfo\.isMainFrame/);assert.match(service,/hash\(zip\) == item\.1/);
 assert.doesNotMatch(patch,/PRODUCT_BUNDLE_IDENTIFIER|HbookAI|HBOOK_QT_AI/);
 assert.match(read('ios/qt/HbookQTNative.mm'),/localizedCaseInsensitiveContainsString/);
});
test('Legacy cover normalization upgrades HTTPS without broadening script scope',()=>{
 const ext=read('hbook-extensions.js'),a=ext.indexOf('function coverURL('),z=ext.indexOf('function bookRows(',a);
 const cover=vm.runInNewContext(ext.slice(a,z)+'\ncoverURL',{publicURL:(s,b)=>{try{const u=new URL(s,b);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:'';}catch{return '';}},URL});
 assert.equal(cover('http://p6-novel.byteimg.com/origin/cover.jpg?a=1&amp;b=2','https://fanqienovel.com/'),'https://p6-novel.byteimg.com/origin/cover.jpg?a=1&b=2');
 assert.equal(cover('//cdn.example.com/cover.jpg','https://example.com/'),'https://cdn.example.com/cover.jpg');
 assert.equal(cover('javascript:alert(1)','https://example.com/'),'');assert.equal(cover({},'https://example.com/'),'');
});
test('Cover requests coalesce, cap concurrency, reject bad payloads and cache JPEG thumbnails',async()=>{
 const sent=[],window={webkit:{messageHandlers:{hbookCovers:{postMessage:p=>sent.push(p)}}}};
 vm.runInNewContext(read('hbook-covers.js'),{window,TextDecoder,Uint8Array,atob,setTimeout,clearTimeout});
 const api=window.HbookCovers,one=api.get('https://cdn.example.com/a','https://fanqienovel.com/');
 assert.equal(one,api.get('https://cdn.example.com/a','https://fanqienovel.com/'));
 const requests=[one,...['b','c','d','e'].map(x=>api.get('https://cdn.example.com/'+x))];assert.equal(sent.length,3);
 const respond=(p,data)=>api.receive(Buffer.from(JSON.stringify({requestId:p.requestId,data})).toString('base64'));
 respond(sent[0],'data:image/jpeg;base64,YWJj');assert.equal(await one,'data:image/jpeg;base64,YWJj');assert.equal(sent.length,4);
 assert.equal(await api.get('https://cdn.example.com/a'),'data:image/jpeg;base64,YWJj');
 respond(sent[1],'data:text/html;base64,YWJj');assert.equal(sent.length,5);
 for(const p of sent.slice(2))respond(p,'');await Promise.all(requests);
 assert.equal(await api.get('https://cdn.example.com/b'),'');assert.equal(sent.length,5);
 const native=read('ios/HbookCoverService.swift');assert.match(native,/totalBytesWritten > 4_000_000/);assert.match(native,/CGImageSourceCreateThumbnailAtIndex/);
 assert.match(native,/message\.frameInfo\.isMainFrame/);assert.match(native,/c\.httpCookieStorage = nil/);
});
test('Discovery applies AI display names and the settings toggle preserves raw extension rows',async()=>{
 const {parseHTML}=require('../build/epub-deps/node_modules/linkedom');
 const {window}=parseHTML(read('index.html'));
 Object.defineProperty(window.HTMLSelectElement.prototype,'value',{get(){return this.getAttribute('value')||'';},set(v){this.setAttribute('value',v);},configurable:true});
 const document=window.document,original='我在精神病院学斩神';
 const p={id:'source',name:'Nguồn thử',source:'https://example.com/',script:{gen:'gen.js'}},rows=[{url:'https://example.com/book/1',title:original,author:'作者'}],sent=[],settings={theme:'dark'};
 window.HbookShellAPI={settings:()=>({...settings}),setAppearance:x=>Object.assign(settings,x),title:b=>b.libraryTitle||b.title,cover:()=>document.createElement('span'),renderLibrary(){},show:page=>window.HbookShell.screenChanged(page)};
 window.HbookExtensions={list:()=>[p],selected:()=>p,compatibilityIssue:()=>'',categories:async()=>[{label:'推荐',input:'all',script:'gen.js'}],run:async()=>({data:rows}),bookRows:()=>rows};
 window.HbookQT={ready:()=>true,translate:s=>s,title:s=>'Từ điển: '+s,author:s=>s};
 window.webkit={messageHandlers:{hbookTitleAI:{postMessage:x=>sent.push(x)}}};
 const context={window,document,localStorage:{getItem:()=>null,setItem(){}},TextDecoder,Uint8Array,atob,CustomEvent:window.CustomEvent,setTimeout,clearTimeout,URL,crypto:globalThis.crypto};
 vm.runInNewContext(read('hbook-title-ai.js'),context);vm.runInNewContext(read('hbook-shell.js'),context);
 const receive=x=>window.HbookTitleAI.receive(Buffer.from(JSON.stringify(x)).toString('base64'));
 receive({action:'status',ready:true});window.HbookShell.screenChanged('discover');
 await new Promise(r=>setImmediate(r));
 assert.equal(document.querySelector('.hb-card-title').textContent,'Từ điển: '+original);
 const request=sent.findLast(x=>x.action==='titles');assert.ok(request);
 receive({action:'title',requestId:request.requestId,source:original,text:'Tôi học Trảm Thần ở bệnh viện tâm thần',neural:1,fallback:0});receive({action:'titles',requestId:request.requestId});
 assert.equal(document.querySelector('.hb-card-title').textContent,'Tôi học Trảm Thần ở bệnh viện tâm thần');assert.equal(rows[0].title,original);
 window.HbookShell.screenChanged('settingsHub');assert.equal(sent.at(-1).action,'release');
 assert.match(document.getElementById('hbSettingsBody').textContent,/QT AI tên truyện/);
 const toggle=document.querySelector('#hbSettingsBody input[type=checkbox]');toggle.checked=false;toggle.onchange();
 assert.deepEqual(settings,{theme:'dark',qtTitleAI:false});window.HbookShell.screenChanged('discover');
 assert.equal(document.querySelector('.hb-card-title').textContent,'Từ điển: '+original);assert.equal(rows[0].title,original);
});
