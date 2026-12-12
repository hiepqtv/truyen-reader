'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(p,'utf8');
const app=read('app.js'),html=read('index.html'),css=read('style.css'),shell=read('hbook-shell.js'),ext=read('hbook-extensions.js'),epub=read('epub.js'),native=read('ios/ReaderViewController.swift');
test('Library is the default screen, with exactly three navigation tabs and no Home page',()=>{
 assert.doesNotMatch(html,/<section id="home"/);
 assert.match(html,/<section id="library" class="screen">/);
 assert.equal((html.match(/id="addBtn"/g)||[]).length,1);
 assert.match(shell,/\[\['library','library','Thư viện'\],\['discover','discover','Khám phá'\],\['settingsHub','settings','Cài đặt'\]\]/);
 assert.doesNotMatch(shell,/\['home','home'|renderHome\(/);
 assert.doesNotMatch(app,/\$\('home'\)|show\('home'\)/);
 assert.match(shell,/if\(S\.page!==page\)api\.show\(page\)/);
 assert.match(app,/let lastBrowseScreen='library'/);
 assert.match(app,/show\('library'\);\s*receiveChapterFromHash/);
});
test('Book grid and source chooser follow approved design',()=>{
 assert.match(css,/\.hb-book-card \.cover,[^}]*#books \.cover\{[^}]*aspect-ratio:2\/3/);
 assert.match(css,/\.hb-card-title,#books \.book-title\{[^}]*-webkit-line-clamp:2[^}]*height:2\.8em;min-height:2\.8em;max-height:2\.8em/);
 const chooser=shell.slice(shell.indexOf('function sourcePicker('),shell.indexOf('function setDiscoverStatus'));
 assert.match(chooser,/E\.list\(\)/);assert.doesNotMatch(chooser,/Nhập extension|Thêm kho extension|Cập nhật tiện ích/);
 assert.match(shell,/iconButton\('more','Quản lý extension',manageMenu\)/);
 assert.match(shell,/const cats=await E\.categories\(p\)/);
});
test('Extension isolation and HTTPS source scoping',()=>{
 assert.match(ext,/setAttribute\('sandbox','allow-scripts'\)/);
 assert.match(ext,/connect-src 'none'/);
 assert.match(native,/if message\.webView === reader && !message\.frameInfo\.isMainFrame \{ return \}/);
 assert.match(native,/"hbook-extensions-v1"/);
 const ctx={URL,window:{},localStorage:{getItem:()=>null}};
 vm.runInNewContext(ext,ctx);
 const E=ctx.window.HbookExtensions,p={source:'https://ixdzs.tw/'};
 assert.equal(E.scoped(p,'/read/1/'),'https://ixdzs.tw/read/1/');
 for(const url of ['http://ixdzs.tw/a','https://example.com/a','https://127.0.0.1/a','https://test.local/a','https://user:pass@ixdzs.tw/','https://ixdzs.tw:8443/a','file:///etc/passwd'])assert.equal(E.scoped(p,url),'',url);
});
test('Extension catalog keeps declared order and stable translation IDs',()=>{
 const a=epub.indexOf('function fanqieMergeCatalog('),z=epub.indexOf('const fanqieRequests=',a);
 const h=vm.runInNewContext(epub.slice(a,z)+'\n({onlineApplyCatalog,isOnlineBook})',{URL});
 const c=(id,title)=>({id,path:'https://ixdzs.tw/'+id,title}),x=c('x','番外'),m=c('a','第10章'),n=c('b','第1章');
 const b={type:'epub',source:'extension',epubIndex:1,epubChapters:[m,n],epubEdits:{1:{body:'Bản dịch cũ'}},epubAIWork:{index:1}};
 assert.equal(h.isOnlineBook(b),true);
 assert.equal(h.onlineApplyCatalog(b,[x,m,n],'b'),2);
 assert.deepEqual(Array.from(b.epubChapters,c=>c.id),['x','a','b']);
 assert.equal(b.epubIndex,2);assert.equal(b.epubEdits[2].body,'Bản dịch cũ');assert.equal(b.epubAIWork.index,2);
});


test('Native confirmation labels distinguish extension installation from destructive actions',()=>{
 const start=native.indexOf('runJavaScriptConfirmPanelWithMessage');
 const end=native.indexOf('createWebViewWith configuration',start);
 assert.ok(start>=0&&end>start);
 const body=native.slice(start,end);
 assert.match(body,/if prompt\.hasPrefix\("Cài "\) \{\s*actionTitle = "Cài đặt"\s*actionStyle = \.default/);
 assert.match(body,/else if prompt\.hasPrefix\("Xóa "\) \{\s*actionTitle = "Xóa"\s*actionStyle = \.destructive/);
 assert.match(body,/actionTitle = "Bỏ thay đổi"/);
 assert.match(body,/actionTitle = "Đồng ý"/);
 assert.match(body,/UIAlertAction\(title: actionTitle, style: actionStyle\)/);
 assert.match(ext,/confirm\('Cài extension /);
 assert.match(ext,/confirm\('Cài /);
 assert.doesNotMatch(body,/UIAlertAction\(title: "Xóa", style: \.destructive/);
});


test('Read previews and offline downloads do not add extension books to the shelf',()=>{
 const a=app.indexOf('  addExtensionBook(p,row,toShelf=false){'),z=app.indexOf('\n  async jump',a);
 assert.ok(a>=0&&z>a);
 const books=[];let writes=0,renders=0;
 const ctx={books,crypto:{randomUUID:()=>String(books.length+1)},window:{HbookExtensions:{scoped:(p,url)=>new URL(url,p.source).href}},URL,validCoverUrl:u=>u||null,save:()=>writes++,renderBooks:()=>renders++};
 const api=vm.runInNewContext('({'+app.slice(a,z)+'})',ctx);
 const p={id:'ixdzs',name:'iXdzs',source:'https://ixdzs.tw/'},row={url:'/read/1/',title:'Test'};
 const preview=api.addExtensionBook(p,row,false);
 assert.equal(preview.inLibrary,false);assert.equal(books.length,1);assert.equal(renders,0);
 preview.epubIndex=3;preview.epubEdits={3:{body:'Bản dịch giữ lại'}};
 preview.lastReadAt=123;
 const again=api.addExtensionBook(p,{...row,url:'https://ixdzs.tw/read/1/'},false);
 assert.equal(again,preview);assert.equal(again.inLibrary,false);
 const saved=api.addExtensionBook(p,row,true);
 assert.equal(saved,preview);assert.equal(saved.inLibrary,true);assert.equal(books.length,1);assert.equal(saved.epubIndex,3);assert.equal(saved.epubEdits[3].body,'Bản dịch giữ lại');assert.equal(saved.lastReadAt,123);
 assert.equal(api.addExtensionBook(p,row,false).inLibrary,true);assert.equal(renders,1);assert.equal(writes,2);
 books.push({id:'legacy',source:'extension',extensionId:p.id,url:'https://ixdzs.tw/read/2/'});
 assert.equal(api.addExtensionBook(p,{url:'/read/2/'},false).inLibrary,undefined);
 assert.equal(api.addExtensionBook(p,{url:'/read/3/'},true).inLibrary,true);
 const read=shell.slice(shell.indexOf('async function readDetail('),shell.indexOf('function renderDetail('));
 const detail=shell.slice(shell.indexOf('function renderDetail('),shell.indexOf('async function openDetail('));
 const download=shell.slice(shell.indexOf('function downloadSheet('),shell.indexOf('function renderSettings('));
 assert.match(read,/getBook\(d,false\)/);assert.match(download,/getBook\(d,false\)/);
 assert.match(detail,/getBook\(d,true\)/);assert.match(detail,/current\.inLibrary!==false/);
 assert.match(app,/const shelf=books\.filter\(b=>b\.inLibrary!==false\)/);
 assert.match(app,/recent:\(\)=>sortRecentLibrary\(books\)/);
});

test('Three-tab dock selects Library at launch and hides while reading',()=>{
 const a=shell.indexOf("const nav=$('hbookDock')"),z=shell.indexOf('const overlay=',a);
 assert.ok(a>=0&&z>a);
 const nav={children:[],append(b){this.children.push(b);},classList:{toggle(k,v){nav.hidden=v;}}};
 const S={page:'library',sourceId:'',cats:[],loading:true};
 const calls=[];
 const api={show:p=>calls.push(p),renderLibrary(){}};
 const ctx={S,api,T:null,$:()=>nav,button:(label,fn)=>({onclick:fn,dataset:{},append(){},setAttribute(k,v){this[k]=v;}}),node:()=>({}),icon:()=>({}),renderSettings(){},renderDiscover(){},loadSource(){},E:{selected:()=>null}};
 const screen=vm.runInNewContext(shell.slice(a,z)+'\nscreenChanged',ctx);
 assert.deepEqual(nav.children.map(b=>b.dataset.page),['library','discover','settingsHub']);
 screen('library');assert.equal(nav.children[0]['aria-pressed'],'true');assert.equal(nav.hidden,false);
 nav.children[0].onclick();assert.equal(calls.length,0);
 nav.children[1].onclick();assert.equal(calls.at(-1),'discover');
 screen('discover');assert.equal(nav.children[1]['aria-pressed'],'true');assert.equal(nav.children[0]['aria-pressed'],'false');
 nav.children[2].onclick();assert.equal(calls.at(-1),'settingsHub');
 screen('settingsHub');assert.equal(nav.children[2]['aria-pressed'],'true');
 nav.children[0].onclick();assert.equal(calls.at(-1),'library');
 screen('reader');assert.equal(nav.hidden,true);
 screen('extensionDetail');assert.equal(nav.hidden,true);
 screen('library');assert.equal(nav.hidden,false);
});
