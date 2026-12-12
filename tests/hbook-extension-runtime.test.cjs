'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {TextDecoder,TextEncoder}=require('node:util');
const JSZip=require('../build/epub-deps/node_modules/jszip');
const code=fs.readFileSync('build/extension-runtime/worker.js','utf8');
function worker(packet){
 let result;const self={postMessage:x=>{result=x;}};
 vm.runInNewContext(code,{self,URL,URLSearchParams,TextDecoder,TextEncoder,atob,btoa,console,setTimeout,clearTimeout});
 self.onmessage({data:packet});return result;
}
const source='https://ixdzs.tw/',files={
 'home.js':"function execute(){return Response.success([{title:'Mới cập nhật',input:'/new/',script:'gen.js'}]);}",
 'utils.js':"function txt(n,s){return n.select(s).first().text();}",
 'gen.js':"load('utils.js');function execute(url,page){var doc=fetch(url).html('utf-8');return Response.success(doc.select('.book').map(function(el){return {name:txt(el,'a'),link:el.select('a').attr('abs:href')};}),'2');}",
 'detail.js':"function execute(url){return Response.success({name:fetch(url).html().select('h1').text()});}",
 'toc.js':"function execute(url){return Response.success(fetch('/novel/clist/',{method:'POST',body:'bid=1'}).json().data);}",
 'chap.js':"function execute(url){var n=fetch(url).html().select('.content');n.select('script,style').remove();return Response.success(n.html());}"
};
const packet=(script,args=[])=>({source,files,script,args,replies:[]});
function respond(p,body){const req=worker(p);assert.equal(req.kind,'request',req.error);p.replies.push({key:req.key,response:{status:200,url:req.req.url,data:Buffer.from(body).toString('base64')}});return {req,result:worker(p)};}
test('Home, helper load, selectors, public fetch replay and pagination',()=>{
 let r=worker(packet('home.js'));assert.equal(r.kind,'result',r.error);assert.equal(r.value.data[0].title,'Mới cập nhật');
 r=respond(packet('gen.js',['/new/','1']),'<html><body><div class="book"><a href="/read/1/">測試小說</a></div></body></html>').result;
 assert.equal(r.kind,'result',r.error);assert.equal(r.value.data[0].name,'測試小說');assert.equal(r.value.data[0].link,'https://ixdzs.tw/read/1/');assert.equal(r.value.next,'2');
});
test('Detail, POST catalog and chapter extraction',()=>{
 let x=respond(packet('detail.js',['/read/1/']),'<html><body><h1>測試</h1></body></html>');assert.equal(x.result.kind,'result',x.result.error);assert.equal(x.result.value.data.name,'測試');
 x=respond(packet('toc.js',['/read/1/']),JSON.stringify({data:[{name:'第一章',url:'/read/1/p1.html'}]}));assert.equal(x.req.req.method,'POST');assert.equal(x.req.req.body,'bid=1');assert.equal(x.result.kind,'result',x.result.error);assert.equal(x.result.value.data[0].name,'第一章');
 x=respond(packet('chap.js',['/read/1/p1.html']),'<html><body><div class="content"><p>原文第一段。</p><script>evil()</script><p>原文第二段。</p></div></body></html>');assert.equal(x.result.kind,'result',x.result.error);assert.match(x.result.value.data,/原文第一段/);assert.doesNotMatch(x.result.value.data,/evil/);
});
test('Import archive and persist separate extension store',async()=>{
 let persisted='';
 const window={dispatchEvent(){},webkit:{messageHandlers:{vibookStorage:{postMessage:p=>{persisted=p.value;}}}}};
 const ctx={window,URL,JSZip,Uint8Array,TextDecoder,atob,localStorage:{getItem:()=>null,setItem(){}},confirm:()=>true,Event:class{}};
 vm.runInNewContext(fs.readFileSync('hbook-extensions.js','utf8'),ctx);
 const E=window.HbookExtensions,z=new JSZip(),metadata={name:'iXdzs fixture',source,version:1,type:'chinese_novel'};
 z.file('plugin.json',JSON.stringify({metadata,script:{home:'home.js',gen:'gen.js',detail:'detail.js',toc:'toc.js',chap:'chap.js'}}));
 for(const [n,s] of Object.entries(files))z.file('src/'+n,s);
 const p=await E.importBytes(await z.generateAsync({type:'uint8array'}));
 assert.equal(p.name,metadata.name);assert.equal(E.selected().id,p.id);assert.equal(JSON.parse(persisted).plugins.length,1);
 E.pin(p.id);assert.equal(E.selected().pinned,true);E.remove(p.id);assert.equal(E.list().length,0);
 await assert.rejects(E.importBytes(Uint8Array.from([1,2,3])));
});


test('Encrypted VBook packages and old opaque imports are reported without execution',async()=>{
 let writes=0,confirmed=0,network=0;
 const window={dispatchEvent(){},webkit:{messageHandlers:{vibookStorage:{postMessage:()=>writes++},hbookExtension:{postMessage:()=>network++}}}};
 const legacy={id:'legacy',name:'Legacy encrypted plugin',source,script:{home:'home.js',detail:'detail.js',toc:'toc.js',chap:'chap.js'},files:{...files,'home.js':'x'.repeat(300)}};
 const ctx={window,URL,JSZip,Uint8Array,TextDecoder,atob,localStorage:{getItem:()=>JSON.stringify({plugins:[legacy],repos:[],selected:legacy.id}),setItem(){}},confirm:()=>{confirmed++;return true;},Event:class{}};
 vm.runInNewContext(fs.readFileSync('hbook-extensions.js','utf8'),ctx);
 const E=window.HbookExtensions,z=new JSZip(),metadata={name:'Encrypted fixture',source,version:1,type:'novel'};
 const script={home:'home.js',detail:'detail.js',toc:'toc.js',chap:'chap.js'};
 for(const [n,s] of Object.entries(files))z.file('src/'+n,s);
 for(const encrypt of [true,1,'true']){
   z.file('plugin.json',JSON.stringify({metadata:{...metadata,encrypt},script}));
   await assert.rejects(E.importBytes(await z.generateAsync({type:'uint8array'})),/mã hóa cho VBook/);
 }
 z.file('plugin.json',JSON.stringify({metadata,script}));z.file('src/home.js','A'.repeat(500));
 await assert.rejects(E.importBytes(await z.generateAsync({type:'uint8array'})),/mã hóa cho VBook/);
 assert.match(E.compatibilityIssue(E.selected()),/mã hóa cho VBook/);
 await assert.rejects(E.run(E.selected(),'home'),/mã hóa cho VBook/);
 assert.equal(E.list().length,1);assert.equal(writes,0);assert.equal(confirmed,0);assert.equal(network,0);
 z.file('src/home.js',files['home.js']);
 z.file('plugin.json',JSON.stringify({metadata:{...metadata,encrypt:false},script}));
 const p=await E.importBytes(await z.generateAsync({type:'uint8array'}));
 assert.equal(E.compatibilityIssue(p),'');assert.equal(confirmed,1);assert.equal(writes,1);
});
