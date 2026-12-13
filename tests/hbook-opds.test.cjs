'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {DOMParser,parseHTML}=require('../build/epub-deps/node_modules/linkedom');
// linkedom's XML mode leaves entity references in attributes, unlike WebKit's
// DOMParser. Normalize this test-DOM discrepancy; Chromium also tests real XML.
class BrowserXMLParser extends DOMParser {
 parseFromString(source,type){const doc=super.parseFromString(source,type);if(type==='application/xml')for(const e of doc.querySelectorAll('*')){const get=e.getAttribute.bind(e);e.getAttribute=name=>{const value=get(name);return value?.includes('&')?new DOMParser().parseFromString('<span>'+value+'</span>','text/html').documentElement.textContent:value;};}return doc;}
}
const code=fs.readFileSync('hbook-opds.js','utf8');
const feed=(entries='',links='')=>`<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Kho EPUB</title>${links}${entries}</feed>`;
const book=(id,title='Sách '+id,url='/books/'+id+'.epub')=>`<entry><id>urn:book:${id}</id><title>${title}</title><author><name>Tác giả</name></author><link rel="http://opds-spec.org/acquisition" type="application/epub+zip" href="${url.replaceAll('&','&amp;')}"/></entry>`;
function harness(initial=null){
 const {document}=parseHTML('<html><body></body></html>'),saved=new Map(),sent=[],backups=[],books=[],imports=[],removed=[];let api,n=0,route=()=>({status:200,data:Buffer.from(feed()).toString('base64')});
 if(initial)saved.set('hbook-opds-v1',JSON.stringify(initial));
 const window={dispatchEvent(){},hbookGetBooks:()=>books,HbookShellAPI:{open:id=>{window.opened=id;}},HbookEpub:{
  async importNative(id,name,origin){imports.push({id,name,origin});const b={id,title:name,position:45,epubIndex:3,opds:origin,aiPrompt:'KEEP_PROMPT',aiDictionary:'KEEP_DICT'};books.unshift(b);return b;},remove:b=>removed.push(b.id)
 },webkit:{messageHandlers:{vibookStorage:{postMessage:p=>backups.push(p)},hbookOpds:{postMessage:p=>{
  sent.push(p);if(p.action==='cancel')return;
  Promise.resolve().then(()=>route(p)).then(r=>api.receive(Buffer.from(JSON.stringify({requestId:p.requestId,...r})).toString('base64')),()=>api.receive(Buffer.from(JSON.stringify({requestId:p.requestId,error:'Lỗi mạng thử nghiệm'})).toString('base64')));
 }}}}};
 vm.runInNewContext(code,{window,document,DOMParser:BrowserXMLParser,URL,crypto:{randomUUID:()=>String(++n)},localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},TextDecoder,Uint8Array,atob,setTimeout,clearTimeout,Event:class{},confirm:()=>true,alert:()=>{}});
 api=window.HbookOPDS;
 return {api,document,window,saved,sent,backups,books,imports,removed,route:f=>route=f};
}
const encoded=xml=>({status:200,url:'https://catalog.example.org/feed',data:Buffer.from(xml).toString('base64')});
test('Atom namespaces, xml:base, relative links and OPDS2 publications resolve EPUB and navigation without HTML execution',()=>{
 const {api}=harness();
 const xml='<a:feed xmlns:a="http://www.w3.org/2005/Atom" xml:base="https://catalog.example.org/root/"><a:title>Kho</a:title><a:link rel="next" href="next"/><a:entry xml:base="../shelf/"><a:id>urn:1</a:id><a:title>&lt;img src=x onerror=alert(1)&gt;</a:title><a:link rel="http://opds-spec.org/acquisition/open-access" type="application/epub+zip" href="one.epub"/></a:entry><a:entry><a:title>Danh mục con</a:title><a:link rel="subsection" type="application/atom+xml;profile=opds-catalog" href="sub"/></a:entry></a:feed>';
 const r=api.parseFeed(xml,'https://redirect.example.org/result');
 assert.equal(r.rows[0].url,'https://catalog.example.org/shelf/one.epub');assert.match(r.rows[0].title,/<img/);
 assert.equal(r.next,'https://catalog.example.org/root/next');assert.equal(r.navigation[0].url,'https://catalog.example.org/root/sub');
 const json=api.parseFeed(JSON.stringify({metadata:{title:'OPDS 2'},publications:[{metadata:{identifier:'urn:2',title:'Hai',author:[{name:'Tác giả 2'}]},links:[{href:'two.epub',rel:['http://opds-spec.org/acquisition'],type:'application/epub+zip'}]}],navigation:[{title:'Nhánh',href:'branch'}],links:[{rel:'next',href:'page2'}]}),'https://catalog.example.org/v2/');
 assert.equal(json.rows[0].author,'Tác giả 2');assert.equal(json.rows[0].url,'https://catalog.example.org/v2/two.epub');assert.equal(json.navigation.length,1);
 for(const bad of ['<html><body>Đăng nhập</body></html>','<!DOCTYPE feed [<!ENTITY e SYSTEM "file:///etc/passwd">]><feed/>','{"error":"denied"}'])assert.throws(()=>api.parseFeed(bad,'https://catalog.example.org/'));
});
test('Sync traverses navigation and pagination once, coalesces repeat taps and preserves old cache on incomplete traversal',async()=>{
 const a=harness(),id=a.api.add('Kho','https://catalog.example.org/');
 a.route(p=>encoded(p.url.endsWith('/child')?feed(book('1'),'<link rel="next" href="/page2"/>'):p.url.endsWith('/page2')?feed(book('1')+book('2'),'<link rel="next" href="/child"/>'):feed('<entry><title>Nhánh</title><link rel="subsection" type="application/atom+xml" href="/child"/></entry>')));
 const first=a.api.sync(id),second=a.api.sync(id);assert.equal(first,second);
 const result=await first;assert.equal(result.total,2);assert.equal(result.added,2);assert.equal(a.sent.length,3);assert.equal(a.imports.length,0);
 const before=JSON.stringify(a.api.get(id).entries);
 a.route(p=>{if(p.url.endsWith('/page2'))throw Error();return encoded(feed(book('3'),'<link rel="next" href="/page2"/>'));});
 await assert.rejects(a.api.sync(id));assert.equal(JSON.stringify(a.api.get(id).entries),before);
 assert.equal(a.api.get(id).lastSync!==null,true);
});
test('Repeated sync adds new books only; existing progress, fonts, dictionary and prompts are not rewritten',async()=>{
 const a=harness(),id=a.api.add('Kho','https://catalog.example.org/');let version=1;
 a.api.configure(id,{autoDownload:true});
 a.route(p=>p.action==='download'?{fileId:'native-'+a.imports.length}:encoded(feed(book('1')+(version===2?book('2'):''))));
 await a.api.sync(id);assert.equal(a.imports.length,1);assert.equal(a.books[0].opds.entryId,'urn:book:1');
 const original=JSON.stringify(a.books[0]);await a.api.sync(id);assert.equal(a.imports.length,1);assert.equal(JSON.stringify(a.books[0]),original);
 version=2;const result=await a.api.sync(id);assert.equal(result.added,1);assert.equal(a.imports.length,2);assert.equal(JSON.stringify(a.books[1]),original);
 a.api.remove(id);assert.equal(a.api.list().length,0);assert.equal(a.books.length,2);
 const restart=harness(JSON.parse(a.saved.get('hbook-opds-v1')));assert.equal(restart.api.list().length,0);
 assert.ok(a.backups.every(x=>x.key==='hbook-opds-v1'));
});
test('Manual downloads coalesce, failed imports clean up archives and failed automatic items can retry next sync',async()=>{
 const a=harness(),id=a.api.add('Kho','https://catalog.example.org/');
 a.route(p=>p.action==='download'?{fileId:'native-file'}:encoded(feed(book('1'))));await a.api.sync(id);
 const b=a.api.download(id,'urn:book:1'),c=a.api.download(id,'urn:book:1');assert.equal(b,c);await b;assert.equal(a.imports.length,1);
 await a.api.download(id,'urn:book:1');assert.equal(a.imports.length,1);
 const other=a.api.add('Khác','https://other.example.org/');await a.api.sync(other);await a.api.download(other,'urn:book:1');assert.equal(a.imports.length,1);
 const original=a.window.HbookEpub.importNative;a.window.HbookEpub.importNative=async()=>{throw Error('EPUB hỏng');};
 a.books.length=0;a.api.configure(id,{autoDownload:true});
 const bad=await a.api.sync(id);assert.equal(bad.failed,1);assert.deepEqual(a.removed,['native-file']);
 a.window.HbookEpub.importNative=original;await a.api.sync(id);assert.equal(a.books.length,1);
});
test('Drive acquisition IDs remain stable across token or URL variations and catalogs',async()=>{
 const a=harness(),id=a.api.add('Drive','https://catalog.example.org/');let href='https://drive.google.com/uc?export=download&id=PUBLIC_TEST_FILE';
 a.route(p=>p.action==='download'?{fileId:'drive-native'}:encoded(feed(book('drive','Drive',href))));
 await a.api.sync(id);await a.api.download(id,'urn:book:drive');
 href='https://drive.usercontent.google.com/download?id=PUBLIC_TEST_FILE&export=download&confirm=t';
 const second=a.api.add('Drive 2','https://second.example.org/');await a.api.sync(second);await a.api.download(second,'urn:book:drive');
 assert.equal(a.imports.length,1);
});
test('Catalog UI opens, adds, synchronizes, downloads and persists across reopening; feed text never becomes HTML',async()=>{
 const a=harness();a.api.open();
 assert.match(a.document.body.textContent,/Danh mục OPDS/);
 const id=a.api.add('Kho thử','https://catalog.example.org/?key=PRIVATE_TEST');
 a.route(p=>p.action==='download'?{fileId:'ui-native'}:encoded(feed(book('1','&lt;img src=x onerror=alert(1)&gt;'))));
 await a.api.sync(id);assert.doesNotMatch(a.document.body.textContent,/PRIVATE_TEST/);
 a.document.querySelector('.hb-opds-name').onclick();
 assert.equal(a.document.querySelector('.hb-opds-books img'),null);
 await a.document.querySelector('.hb-opds-books button').onclick();assert.equal(a.imports.length,1);
 a.api.close();assert.equal(a.document.querySelector('.hb-opds-screen'),null);
 const re=harness(JSON.parse(a.saved.get('hbook-opds-v1')));assert.equal(re.api.list()[0].entries.length,1);
});
test('Native bridge and IPA packaging preserve storage, bounded transfer, redirect checks and EPUB import path',()=>{
 const native=fs.readFileSync('ios/ReaderViewController.swift','utf8'),workflow=fs.readFileSync('.github/workflows/build-safari-extension.yml','utf8'),epub=fs.readFileSync('epub.js','utf8');
 assert.match(native,/"hbook-opds-v1"/);assert.match(native,/redirects <= 5/);assert.match(native,/bytes\.count \+ data\.count <= limit/);
 assert.match(native,/24 \* 1024 \* 1024 : 5_000_000/);assert.match(native,/configuration\.urlCredentialStorage = nil/);
 assert.match(native,/message\.name == "hbookOpds"[\s\S]*?message\.frameInfo\.isMainFrame/);
 assert.match(workflow,/cp epub\.js[^\n]*hbook-opds\.js/);assert.match(epub,/book\.opds=\{catalogId:origin\.catalogId/);
 const {api}=harness();for(const u of ['http://example.org/feed','file:///etc/passwd','https://127.0.0.1/feed','https://u:p@example.org/','https://host.local/feed'])assert.equal(api.url(u),'');
});
